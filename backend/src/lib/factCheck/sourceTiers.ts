import { registrableDomainOfUrl } from "../urls.js";

export const SOURCE_TIERS = ["TIER_1", "TIER_2", "UNKNOWN"] as const;

/** How far an Independent Source is trusted to be free of local pressure. */
export type SourceTier = (typeof SOURCE_TIERS)[number];

export interface SourceTierMatch {
  tier: SourceTier;
  isFactChecker: boolean;
}

/**
 * One reviewed entry of the Source Tier list (ADR-0014). `site` matches a
 * registrable domain and every subdomain of it. `host` plus `pathPrefix`
 * matches a desk inside a larger newsroom, such as a Cek Fakta section;
 * a leading `www.` is ignored on both sides.
 */
type SourceTierEntry = SourceTierMatch &
  ({ site: string } | { host: string; pathPrefix: string });

const FACT_CHECKER = { tier: "TIER_1", isFactChecker: true } as const;
const TIER_1 = { tier: "TIER_1", isFactChecker: false } as const;
const TIER_2 = { tier: "TIER_2", isFactChecker: false } as const;

// Changes to who is trusted belong in code review. Everything not listed is
// UNKNOWN, including `.go.id`: the government is an interested party in many
// claims a Story makes about it.
const SOURCE_TIER_ENTRIES: readonly SourceTierEntry[] = [
  // Tier 1: IFCN-audited Indonesian fact-checkers and AFP Fact Check.
  { ...FACT_CHECKER, host: "cekfakta.tempo.co", pathPrefix: "/" },
  { ...FACT_CHECKER, host: "cekfakta.kompas.com", pathPrefix: "/" },
  { ...FACT_CHECKER, host: "liputan6.com", pathPrefix: "/cek-fakta" },
  { ...FACT_CHECKER, site: "turnbackhoax.id" },
  { ...FACT_CHECKER, site: "cekfakta.com" },
  { ...FACT_CHECKER, host: "factcheck.afp.com", pathPrefix: "/" },
  { ...FACT_CHECKER, host: "periksafakta.afp.com", pathPrefix: "/" },
  // Tier 1: foreign wire services and outlets.
  { ...TIER_1, site: "reuters.com" },
  { ...TIER_1, site: "apnews.com" },
  { ...TIER_1, site: "afp.com" },
  { ...TIER_1, host: "bbc.com", pathPrefix: "/indonesia" },
  // Tier 2: Dewan Pers-verified Indonesian newsrooms.
  { ...TIER_2, site: "kompas.com" },
  { ...TIER_2, site: "tempo.co" },
  { ...TIER_2, site: "antaranews.com" },
  { ...TIER_2, site: "cnnindonesia.com" },
  { ...TIER_2, site: "detik.com" },
  { ...TIER_2, site: "liputan6.com" },
  { ...TIER_2, site: "tirto.id" },
  { ...TIER_2, site: "kumparan.com" },
  { ...TIER_2, site: "republika.co.id" },
  { ...TIER_2, site: "bisnis.com" },
  { ...TIER_2, site: "kontan.co.id" },
  { ...TIER_2, site: "katadata.co.id" },
  { ...TIER_2, site: "thejakartapost.com" },
  { ...TIER_2, site: "mediaindonesia.com" },
  { ...TIER_2, site: "suara.com" },
  { ...TIER_2, site: "idntimes.com" },
  { ...TIER_2, site: "okezone.com" },
  { ...TIER_2, site: "sindonews.com" },
  { ...TIER_2, site: "jawapos.com" },
  { ...TIER_2, site: "tribunnews.com" },
];

const UNKNOWN_SOURCE: SourceTierMatch = {
  tier: "UNKNOWN",
  isFactChecker: false,
};

function withoutWww(host: string): string {
  return host.toLowerCase().replace(/^www\./, "");
}

function matchesPathPrefix(pathname: string, prefix: string): boolean {
  if (prefix === "/") {
    return true;
  }
  const path = pathname.toLowerCase();
  return path === prefix || path.startsWith(`${prefix}/`);
}

/**
 * The Source Tier of one web page. A host-and-path entry (a fact-checking
 * desk) wins over the site entry of the newsroom it sits in.
 */
export function sourceTierOfUrl(rawUrl: string): SourceTierMatch {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return UNKNOWN_SOURCE;
  }
  const host = withoutWww(parsed.hostname);
  const site = registrableDomainOfUrl(rawUrl);

  const deskEntry = SOURCE_TIER_ENTRIES.find(
    (entry) =>
      "host" in entry &&
      entry.host === host &&
      matchesPathPrefix(parsed.pathname, entry.pathPrefix),
  );
  const siteEntry = SOURCE_TIER_ENTRIES.find(
    (entry) => "site" in entry && entry.site === site,
  );
  const entry = deskEntry ?? siteEntry;
  return entry
    ? { tier: entry.tier, isFactChecker: entry.isFactChecker }
    : UNKNOWN_SOURCE;
}

/**
 * Hosts for the fact-checker search (Tavily `include_domains` takes domains,
 * not paths). A desk entry contributes its whole host, so this search can
 * also return non-desk pages of that newsroom; `sourceTierOfUrl` decides
 * per result whether it is a fact-checker.
 */
export const FACT_CHECKER_SEARCH_DOMAINS: readonly string[] = [
  ...new Set(
    SOURCE_TIER_ENTRIES.filter((entry) => entry.isFactChecker).map((entry) =>
      "site" in entry ? entry.site : entry.host,
    ),
  ),
];
