import { sanitizeChatText } from "../chat/openrouter.js";
import type { Logger } from "../logger.js";
import { FACT_CHECK_NO_EVIDENCE_EXPLANATION } from "./config.js";
import type {
  FactChecker,
  FactCheckLlmUsage,
  FactCheckStoryInput,
  FactCheckVerdictValue,
} from "./openrouter.js";
import type { WebSearcher, WebSearchResult } from "./tavily.js";

export interface FactCheckEvidenceItem {
  title: string;
  url: string;
  siteName: string;
}

export interface FactCheckPipelineResult {
  claim: string;
  verdict: FactCheckVerdictValue;
  explanation: string;
  evidence: FactCheckEvidenceItem[];
  model: string | null;
  webResultCount: number;
  droppedOwnSourceCount: number;
  usage: FactCheckLlmUsage | null;
}

export interface FactCheckPipelineInput {
  storyId: string;
  story: FactCheckStoryInput;
  ownSourceUrls: readonly string[];
  factChecker: FactChecker;
  webSearcher: WebSearcher;
  maxWebResults: number;
  logger: Logger;
  signal: AbortSignal;
}

const IGNORED_QUERY_PARAMS = new Set([
  "fbclid",
  "gclid",
  "mc_cid",
  "mc_eid",
  "ref",
  "igshid",
]);

/**
 * Comparison key for "is this the same page": scheme, `www.`, fragment,
 * tracking parameters, parameter order and trailing slashes are ignored.
 */
export function normalizeUrlForComparison(rawUrl: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  const params = [...parsed.searchParams.entries()]
    .filter(
      ([key]) =>
        !key.toLowerCase().startsWith("utm_") &&
        !IGNORED_QUERY_PARAMS.has(key.toLowerCase()),
    )
    .sort(([aKey, aVal], [bKey, bVal]) =>
      aKey === bKey ? aVal.localeCompare(bVal) : aKey.localeCompare(bKey),
    )
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
  const path = parsed.pathname.replace(/\/+$/, "") || "/";

  return `${host}${parsed.port ? `:${parsed.port}` : ""}${path}${params ? `?${params}` : ""}`;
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

export async function runFactCheckPipeline(
  input: FactCheckPipelineInput,
): Promise<FactCheckPipelineResult> {
  const { signal } = input;

  const stated = await input.factChecker.stateClaim(input.story, { signal });
  const searched = await input.webSearcher.search(stated.query, { signal });

  const ownSources = new Set(
    input.ownSourceUrls
      .map((url) => normalizeUrlForComparison(url))
      .filter((url): url is string => url !== null),
  );
  const independent = searched.filter((result) => {
    const normalized = normalizeUrlForComparison(result.url);
    return normalized === null || !ownSources.has(normalized);
  });
  const droppedOwnSourceCount = searched.length - independent.length;
  const candidates = independent.slice(0, input.maxWebResults);

  const base = {
    claim: stated.claim,
    webResultCount: searched.length,
    droppedOwnSourceCount,
  };

  if (candidates.length === 0) {
    return {
      ...base,
      verdict: "UNVERIFIED",
      explanation: FACT_CHECK_NO_EVIDENCE_EXPLANATION,
      evidence: [],
      model: stated.model ?? null,
      usage: sumUsage([stated.usage]),
    };
  }

  const judged = await input.factChecker.judge(
    { claim: stated.claim, evidence: candidates },
    { signal },
  );

  const validIndices: number[] = [];
  let outOfRangeCount = 0;
  for (const index of judged.citedIndices) {
    if (index < 1 || index > candidates.length) {
      outOfRangeCount += 1;
    } else if (!validIndices.includes(index)) {
      validIndices.push(index);
    }
  }
  if (outOfRangeCount > 0) {
    input.logger.warn("Fact-check judge cited out-of-range evidence", {
      storyId: input.storyId,
      outOfRangeCount,
      evidenceCount: candidates.length,
    });
  }

  const cited: WebSearchResult[] = validIndices.map(
    (index) => candidates[index - 1],
  );
  const verdict: FactCheckVerdictValue =
    judged.verdict !== "UNVERIFIED" && cited.length === 0
      ? "UNVERIFIED"
      : judged.verdict;

  const explanation = sanitizeChatText(judged.explanation).trim();
  if (explanation.length === 0) {
    throw new Error("Empty fact-check explanation");
  }

  return {
    ...base,
    verdict,
    explanation,
    evidence: cited.map(({ title, url, siteName }) => ({
      title,
      url,
      siteName,
    })),
    model: judged.model ?? stated.model ?? null,
    usage: sumUsage([stated.usage, judged.usage]),
  };
}
