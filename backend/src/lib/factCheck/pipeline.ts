import { sanitizeChatText } from "../chat/openrouter.js";
import { normalizeUrlForComparison, registrableDomainOfUrl } from "../urls.js";
import type { Logger } from "../logger.js";
import {
  FACT_CHECK_NO_EVIDENCE_EXPLANATION,
  FACT_CHECK_SCORING,
} from "./config.js";
import type {
  ExplainResult,
  FactChecker,
  FactCheckLlmUsage,
  FactCheckStoryInput,
} from "./openrouter.js";
import {
  scoreFactCheck,
  type CountedSite,
  type CountedStance,
  type FactCheckAssessmentValue,
  type FactCheckConfidenceValue,
  type ScoredSite,
} from "./scoring.js";
import {
  FACT_CHECKER_SEARCH_DOMAINS,
  SOURCE_TIERS,
  sourceTierOfUrl,
  type SourceTier,
} from "./sourceTiers.js";
import type { SourceStance, StanceLabeller } from "./stanceLabeller.js";
import type { WebSearcher, WebSearchResult } from "./tavily.js";

/** One counted Independent Source as stored and returned. */
export interface FactCheckEvidenceItem {
  title: string;
  url: string;
  siteName: string;
  stance: CountedStance;
  tier: SourceTier;
  isFactChecker: boolean;
}

/** Labelled sites per stance and Source Tier, for tuning the rule from logs. */
export type FactCheckSiteCounts = Record<
  SourceStance,
  Record<SourceTier, number>
>;

export interface FactCheckPipelineResult {
  claim: string;
  assessment: FactCheckAssessmentValue;
  confidence: FactCheckConfidenceValue | null;
  explanation: string;
  evidence: FactCheckEvidenceItem[];
  models: {
    claim: string | null;
    labeller: string | null;
    explainer: string | null;
  };
  /** Results from the general search, which excludes the Publisher sites. */
  generalResultCount: number;
  /** Results from the fact-checker search; `null` when it failed. */
  factCheckerResultCount: number | null;
  droppedOwnSourceCount: number;
  droppedPublisherSiteCount: number;
  siteCounts: FactCheckSiteCounts;
  usage: FactCheckLlmUsage | null;
}

export interface FactCheckPipelineInput {
  storyId: string;
  story: FactCheckStoryInput;
  ownSourceUrls: readonly string[];
  factChecker: FactChecker;
  stanceLabeller: StanceLabeller;
  webSearcher: WebSearcher;
  logger: Logger;
  signal: AbortSignal;
}

function sumUsage(
  usages: ReadonlyArray<FactCheckLlmUsage | undefined>,
): FactCheckLlmUsage | null {
  const present = usages.filter(
    (usage): usage is FactCheckLlmUsage => usage !== undefined,
  );
  if (present.length === 0) {
    return null;
  }
  const total: FactCheckLlmUsage = {
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
  };
  for (const usage of present) {
    total.promptTokens += usage.promptTokens;
    total.completionTokens += usage.completionTokens;
    total.totalTokens += usage.totalTokens;
    if (usage.cost !== undefined) {
      total.cost = (total.cost ?? 0) + usage.cost;
    }
  }
  return total;
}

function emptySiteCounts(): FactCheckSiteCounts {
  const perTier = () =>
    Object.fromEntries(SOURCE_TIERS.map((tier) => [tier, 0])) as Record<
      SourceTier,
      number
    >;
  return { SUPPORTS: perTier(), CONTRADICTS: perTier(), IRRELEVANT: perTier() };
}

function bestTier(tiers: readonly SourceTier[]): SourceTier {
  return SOURCE_TIERS.find((tier) => tiers.includes(tier)) ?? "UNKNOWN";
}

/** Search results de-duplicated by normalised URL, in rank order. */
function dedupeByUrl(results: readonly WebSearchResult[]): WebSearchResult[] {
  const seen = new Set<string>();
  return results.filter((result) => {
    const key = normalizeUrlForComparison(result.url) ?? result.url;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

/**
 * The search restricted to fact-checker sites. It only adds evidence, so a
 * failure or an empty result is logged and the run goes on without it.
 */
async function searchFactCheckers(
  input: FactCheckPipelineInput,
  query: string,
): Promise<WebSearchResult[] | null> {
  let results: WebSearchResult[];
  try {
    results = await input.webSearcher.search(query, {
      signal: input.signal,
      includeDomains: FACT_CHECKER_SEARCH_DOMAINS,
    });
  } catch (err: unknown) {
    input.logger.warn("Fact-checker search failed", {
      storyId: input.storyId,
      errorName: err instanceof Error ? err.name : "UnknownError",
    });
    return null;
  }
  if (results.length === 0) {
    input.logger.warn("Fact-checker search returned no results", {
      storyId: input.storyId,
    });
  }
  return results;
}

/**
 * Every page of one site counts once: results are de-duplicated, the
 * Publisher sites dropped, and the rest grouped by registrable domain (so
 * subdomains, and blogs on a shared host such as blogspot.com, are one
 * site), keeping the first `maxSites` sites in rank order.
 */
function groupIndependentSites(
  searched: readonly WebSearchResult[],
  publisherDomains: readonly string[],
): {
  sites: Array<[string, WebSearchResult[]]>;
  droppedOwnSourceCount: number;
  droppedPublisherSiteCount: number;
} {
  const pagesBySite = new Map<string, WebSearchResult[]>();
  let droppedOwnSourceCount = 0;
  const droppedPublisherSites = new Set<string>();
  for (const result of dedupeByUrl(searched)) {
    const site = registrableDomainOfUrl(result.url);
    if (site === null) {
      continue;
    }
    if (publisherDomains.includes(site)) {
      droppedOwnSourceCount += 1;
      droppedPublisherSites.add(site);
      continue;
    }
    const pages = pagesBySite.get(site);
    if (pages) {
      pages.push(result);
    } else {
      pagesBySite.set(site, [result]);
    }
  }
  return {
    sites: [...pagesBySite].slice(0, FACT_CHECK_SCORING.maxSites),
    droppedOwnSourceCount,
    droppedPublisherSiteCount: droppedPublisherSites.size,
  };
}

/** Sites per stance and tier; an uncounted site is IRRELEVANT at its best tier. */
function countSites(
  scoredSites: readonly ScoredSite[],
  countedSites: readonly CountedSite[],
): FactCheckSiteCounts {
  const siteCounts = emptySiteCounts();
  const countedBySite = new Map(countedSites.map((s) => [s.site, s]));
  for (const site of scoredSites) {
    const counted = countedBySite.get(site.site);
    if (counted) {
      siteCounts[counted.stance][counted.tier] += 1;
    } else {
      siteCounts.IRRELEVANT[bestTier(site.pages.map((p) => p.tier))] += 1;
    }
  }
  return siteCounts;
}

export async function runFactCheckPipeline(
  input: FactCheckPipelineInput,
): Promise<FactCheckPipelineResult> {
  const { signal } = input;

  // A Story is never confirmed by its own Publishers: every site covering it
  // is excluded from the search, and dropped again in case the search ignores
  // the exclusion.
  const publisherDomains = [
    ...new Set(
      input.ownSourceUrls
        .map((url) => registrableDomainOfUrl(url))
        .filter((domain): domain is string => domain !== null),
    ),
  ];

  const stated = await input.factChecker.stateClaim(input.story, { signal });
  // Fact-checker articles often rank low in a general search, so a second
  // search covers only fact-checker sites. Its results go first, so they
  // survive the site cap and win de-duplication.
  const [generalResults, factCheckerResults] = await Promise.all([
    input.webSearcher.search(stated.query, {
      signal,
      excludeDomains: publisherDomains,
    }),
    searchFactCheckers(input, stated.query),
  ]);

  const { sites, droppedOwnSourceCount, droppedPublisherSiteCount } =
    groupIndependentSites(
      [...(factCheckerResults ?? []), ...generalResults],
      publisherDomains,
    );
  const candidates = sites.flatMap(([, pages]) => pages);

  const stances: SourceStance[] = [];
  let labellerModel: string | null = null;
  let labellerUsage: FactCheckLlmUsage | undefined;
  if (candidates.length > 0) {
    const labelled = await input.stanceLabeller.label(
      { claim: stated.claim, sources: candidates },
      { signal },
    );
    if (labelled.stances.length !== candidates.length) {
      input.logger.warn(
        "Stance labeller returned the wrong number of stances",
        {
          storyId: input.storyId,
          stanceCount: labelled.stances.length,
          sourceCount: candidates.length,
        },
      );
    }
    stances.push(...labelled.stances);
    labellerModel = labelled.model ?? null;
    labellerUsage = labelled.usage;
  }

  let position = 0;
  const scoredSites: ScoredSite[] = sites.map(([site, pages]) => ({
    site,
    pages: pages.map((page) => {
      const stance: SourceStance =
        position < stances.length ? stances[position] : "IRRELEVANT";
      position += 1;
      return { ...page, stance, ...sourceTierOfUrl(page.url) };
    }),
  }));
  const score = scoreFactCheck(scoredSites);

  const siteCounts = countSites(scoredSites, score.countedSites);

  let explained: ExplainResult | null = null;
  if (score.countedSites.length > 0) {
    explained = await input.factChecker.explain(
      {
        claim: stated.claim,
        assessment: score.assessment,
        confidence: score.confidence,
        sources: score.countedSites,
      },
      { signal },
    );
  }
  const explanation = explained
    ? sanitizeChatText(explained.explanation).trim()
    : FACT_CHECK_NO_EVIDENCE_EXPLANATION;
  if (explanation.length === 0) {
    throw new Error("Empty fact-check explanation");
  }

  return {
    claim: stated.claim,
    assessment: score.assessment,
    confidence: score.confidence,
    explanation,
    evidence: score.countedSites.map(
      ({ title, url, siteName, stance, tier, isFactChecker }) => ({
        title,
        url,
        siteName,
        stance,
        tier,
        isFactChecker,
      }),
    ),
    models: {
      claim: stated.model ?? null,
      labeller: labellerModel,
      explainer: explained?.model ?? null,
    },
    generalResultCount: generalResults.length,
    factCheckerResultCount: factCheckerResults?.length ?? null,
    droppedOwnSourceCount,
    droppedPublisherSiteCount,
    siteCounts,
    usage: sumUsage([stated.usage, labellerUsage, explained?.usage]),
  };
}
