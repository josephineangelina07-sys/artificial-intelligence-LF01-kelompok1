import { FACT_CHECK_SCORING } from "./config.js";
import type { SourceTier } from "./sourceTiers.js";
import type { SourceStance } from "./stanceLabeller.js";
import type { WebSearchResult } from "./tavily.js";

export const FACT_CHECK_ASSESSMENTS = [
  "SUPPORTED",
  "DISPUTED",
  "CONTRADICTED",
  "UNCLEAR",
] as const;

export type FactCheckAssessmentValue = (typeof FACT_CHECK_ASSESSMENTS)[number];

export const FACT_CHECK_CONFIDENCES = ["HIGH", "MEDIUM", "LOW"] as const;

export type FactCheckConfidenceValue = (typeof FACT_CHECK_CONFIDENCES)[number];

/** The stance of a site that counts: IRRELEVANT-only sites never do. */
export type CountedStance = Exclude<SourceStance, "IRRELEVANT">;

/** One labelled candidate page. */
export interface ScoredPage extends WebSearchResult {
  stance: SourceStance;
  tier: SourceTier;
  isFactChecker: boolean;
}

/** All candidate pages of one Independent Source, in search order. */
export interface ScoredSite {
  site: string;
  pages: readonly ScoredPage[];
}

/** A counted site, represented by its most relevant page. */
export interface CountedSite extends WebSearchResult {
  site: string;
  stance: CountedStance;
  tier: SourceTier;
  isFactChecker: boolean;
}

export interface FactCheckScore {
  assessment: FactCheckAssessmentValue;
  /** `null` exactly when the Assessment is UNCLEAR. */
  confidence: FactCheckConfidenceValue | null;
  /** Contradicting sites first, then by Source Tier, then search order. */
  countedSites: CountedSite[];
}

const TIER_RANK: Record<SourceTier, number> = {
  TIER_1: 0,
  TIER_2: 1,
  UNKNOWN: 2,
};

const CONFIDENCE_RANK: Record<FactCheckConfidenceValue, number> = {
  LOW: 0,
  MEDIUM: 1,
  HIGH: 2,
};

function countSite(site: ScoredSite): CountedSite | null {
  const relevant = site.pages.filter((page) => page.stance !== "IRRELEVANT");
  if (relevant.length === 0) {
    return null;
  }
  // A site with pages on both sides counts as contradicting, in line with
  // the dissent cap.
  const stance: CountedStance = relevant.some(
    (page) => page.stance === "CONTRADICTS",
  )
    ? "CONTRADICTS"
    : "SUPPORTS";
  // The most relevant page: the best-tier page taking the site's stance,
  // earliest in search order on a tie.
  const representative = relevant
    .filter((page) => page.stance === stance)
    .reduce((best, page) =>
      TIER_RANK[page.tier] < TIER_RANK[best.tier] ? page : best,
    );
  return {
    site: site.site,
    title: representative.title,
    url: representative.url,
    snippet: representative.snippet,
    siteName: representative.siteName,
    stance,
    tier: representative.tier,
    isFactChecker: representative.isFactChecker,
  };
}

function totalWeight(sites: readonly CountedSite[]): number {
  return sites.reduce(
    (sum, site) => sum + FACT_CHECK_SCORING.tierWeights[site.tier],
    0,
  );
}

function confidenceOf(
  agreeing: readonly CountedSite[],
  dissenting: readonly CountedSite[],
): FactCheckConfidenceValue {
  const { high, medium } = FACT_CHECK_SCORING;
  const tier1Count = agreeing.filter((site) => site.tier === "TIER_1").length;
  const tier1Or2Count = agreeing.filter(
    (site) => site.tier !== "UNKNOWN",
  ).length;

  const meetsHigh =
    agreeing.length >= high.minAgreeingSites &&
    tier1Count >= high.minTier1Sites;
  if (meetsHigh && dissenting.length === 0) {
    return "HIGH";
  }
  // The dissent cap: any dissenting site, whatever its tier, rules out HIGH.
  if (
    meetsHigh ||
    (agreeing.length >= medium.minAgreeingSites &&
      tier1Or2Count >= medium.minTier1OrTier2Sites)
  ) {
    return "MEDIUM";
  }
  return "LOW";
}

/**
 * The fixed rule behind every Assessment and Confidence (ADR-0014). A model
 * only labels stances; this function alone decides the result.
 */
export function scoreFactCheck(sites: readonly ScoredSite[]): FactCheckScore {
  const countedSites = sites
    .map(countSite)
    .filter((site): site is CountedSite => site !== null)
    .sort(
      (a, b) =>
        Number(b.stance === "CONTRADICTS") -
          Number(a.stance === "CONTRADICTS") ||
        TIER_RANK[a.tier] - TIER_RANK[b.tier],
    );

  const supporting = countedSites.filter((site) => site.stance === "SUPPORTS");
  const contradicting = countedSites.filter(
    (site) => site.stance === "CONTRADICTS",
  );
  if (countedSites.length === 0) {
    return { assessment: "UNCLEAR", confidence: null, countedSites };
  }

  const supportingWeight = totalWeight(supporting);
  const contradictingWeight = totalWeight(contradicting);
  const isTier1Or2 = (site: CountedSite) => site.tier !== "UNKNOWN";

  if (supporting.some(isTier1Or2) && contradicting.some(isTier1Or2)) {
    const supportingConfidence = confidenceOf(supporting, contradicting);
    const contradictingConfidence = confidenceOf(contradicting, supporting);
    // Scored on the heavier side; on equal weight, the weaker of the two.
    const confidence =
      supportingWeight > contradictingWeight
        ? supportingConfidence
        : contradictingWeight > supportingWeight
          ? contradictingConfidence
          : CONFIDENCE_RANK[supportingConfidence] <=
              CONFIDENCE_RANK[contradictingConfidence]
            ? supportingConfidence
            : contradictingConfidence;
    return { assessment: "DISPUTED", confidence, countedSites };
  }

  // Unknown-tier sites never outvote a Tier 1 or 2 site: when only one side
  // has one, that side sets the direction. The other side still counts as
  // dissent, so it stays visible and caps the Confidence.
  if (supporting.some(isTier1Or2)) {
    return {
      assessment: "SUPPORTED",
      confidence: confidenceOf(supporting, contradicting),
      countedSites,
    };
  }
  if (contradicting.some(isTier1Or2)) {
    return {
      assessment: "CONTRADICTED",
      confidence: confidenceOf(contradicting, supporting),
      countedSites,
    };
  }

  // Neither side has a Tier 1 or 2 site: weight decides, and Confidence
  // can only be LOW.
  if (supportingWeight > contradictingWeight) {
    return {
      assessment: "SUPPORTED",
      confidence: confidenceOf(supporting, contradicting),
      countedSites,
    };
  }
  if (contradictingWeight > supportingWeight) {
    return {
      assessment: "CONTRADICTED",
      confidence: confidenceOf(contradicting, supporting),
      countedSites,
    };
  }
  return { assessment: "UNCLEAR", confidence: null, countedSites };
}
