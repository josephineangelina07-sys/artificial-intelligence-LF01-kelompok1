/** `max_tokens` for the claim and explain calls. */
export const DEFAULT_FACT_CHECK_MAX_TOKENS = 1_024;
/**
 * `max_tokens` for the stance call. It labels up to 12 sites and its hidden
 * reasoning alone can pass 1,024 tokens, so it gets its own budget.
 */
export const DEFAULT_FACT_CHECK_STANCE_MAX_TOKENS = 4_096;
/**
 * Sources per stance-labelling call. Batches run in parallel, and a batch
 * that fails is labelled IRRELEVANT instead of failing the whole run.
 */
export const DEFAULT_FACT_CHECK_STANCE_BATCH_SIZE = 4;

/** Hours after an UNCLEAR or LOW result before it may be re-checked (ADR-0014). */
export const DEFAULT_FACT_CHECK_RECHECK_COOLDOWN_HOURS = 6;

/** DailyQuota units one FactCheck run (first run or re-check) costs. */
export const DEFAULT_FACT_CHECK_QUOTA_COST = 3;

/** Total time one FactCheck run may take, claim to stored result. */
export const FACT_CHECK_TOTAL_BUDGET_MS = 60_000;
/** How long a PENDING FactCheck belongs to its runner. */
export const FACT_CHECK_LEASE_MS = 2 * 60_000;

/** Shown for a **Checker** with no display name or a removed account. */
export const FACT_CHECK_FALLBACK_CHECKER_NAME = "Pembaca NewsBit";

export const FACT_CHECK_NO_EVIDENCE_EXPLANATION =
  "Belum ada sumber web independen yang secara langsung membahas klaim ini, sehingga arah bukti belum jelas.";

/**
 * The scoring rule behind every Assessment and Confidence (ADR-0014). Tune
 * the thresholds and weights here; the scoring code reads nothing else.
 */
export const FACT_CHECK_SCORING = {
  /** Independent Sources (sites) labelled per run; the rest are dropped. */
  maxSites: 12,
  /** Weight of one site per Source Tier when the two sides are compared. */
  tierWeights: { TIER_1: 3, TIER_2: 2, UNKNOWN: 1 },
  /** HIGH also requires no dissenting site at all. */
  high: { minAgreeingSites: 3, minTier1Sites: 1 },
  medium: { minAgreeingSites: 2, minTier1OrTier2Sites: 1 },
} as const;

export function parsePositiveIntEnv(
  raw: string | undefined,
  defaultValue: number,
  envName: string,
): number {
  if (raw === undefined || raw.trim() === "") {
    return defaultValue;
  }

  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`Invalid ${envName} environment variable: ${raw}`);
  }

  return parsed;
}

export function parseFactCheckMaxTokens(raw: string | undefined): number {
  return parsePositiveIntEnv(
    raw,
    DEFAULT_FACT_CHECK_MAX_TOKENS,
    "FACT_CHECK_MAX_TOKENS",
  );
}

export function parseFactCheckStanceMaxTokens(raw: string | undefined): number {
  return parsePositiveIntEnv(
    raw,
    DEFAULT_FACT_CHECK_STANCE_MAX_TOKENS,
    "FACT_CHECK_STANCE_MAX_TOKENS",
  );
}

export function parseFactCheckStanceBatchSize(raw: string | undefined): number {
  return parsePositiveIntEnv(
    raw,
    DEFAULT_FACT_CHECK_STANCE_BATCH_SIZE,
    "FACT_CHECK_STANCE_BATCH_SIZE",
  );
}

/** Model for stance labelling only; `undefined` (unset or blank) means `OPENROUTER_MODEL`. */
export function parseFactCheckStanceModel(
  raw: string | undefined,
): string | undefined {
  const trimmed = raw?.trim();
  return trimmed ? trimmed : undefined;
}

/** OpenRouter provider slug, such as `deepinfra` or `deepinfra/fp4`. */
const OPENROUTER_PROVIDER_NAME = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;

function parseOpenRouterProviderList(
  raw: string | undefined,
  envName: string,
): string[] | undefined {
  if (raw === undefined || raw.trim() === "") {
    return undefined;
  }
  const names = raw.split(",").map((name) => name.trim());
  if (names.some((name) => !OPENROUTER_PROVIDER_NAME.test(name))) {
    throw new Error(`Invalid ${envName} environment variable: ${raw}`);
  }
  return names;
}

/**
 * OpenRouter `provider.order` and `provider.ignore` for the fact-check JSON
 * calls. A list left `undefined` is not sent.
 */
export interface FactCheckProviderRouting {
  order?: string[];
  ignore?: string[];
}

/** `OPENROUTER_FACT_CHECK_PROVIDER_ORDER`; `undefined` when unset or blank. */
export function parseFactCheckProviderOrder(
  raw: string | undefined,
): string[] | undefined {
  return parseOpenRouterProviderList(
    raw,
    "OPENROUTER_FACT_CHECK_PROVIDER_ORDER",
  );
}

/** `OPENROUTER_FACT_CHECK_PROVIDER_IGNORE`; `undefined` when unset or blank. */
export function parseFactCheckProviderIgnore(
  raw: string | undefined,
): string[] | undefined {
  return parseOpenRouterProviderList(
    raw,
    "OPENROUTER_FACT_CHECK_PROVIDER_IGNORE",
  );
}

export function parseFactCheckRecheckCooldownHours(
  raw: string | undefined,
): number {
  return parsePositiveIntEnv(
    raw,
    DEFAULT_FACT_CHECK_RECHECK_COOLDOWN_HOURS,
    "FACT_CHECK_RECHECK_COOLDOWN_HOURS",
  );
}

export function parseFactCheckQuotaCost(raw: string | undefined): number {
  return parsePositiveIntEnv(
    raw,
    DEFAULT_FACT_CHECK_QUOTA_COST,
    "FACT_CHECK_QUOTA_COST",
  );
}

/** `undefined` when the key is unset or blank: the feature is switched off. */
export function parseTavilyApiKey(raw: string | undefined): string | undefined {
  const trimmed = raw?.trim();
  return trimmed ? trimmed : undefined;
}

/**
 * DailyQuota units one Custom FactCheck costs: the pipeline's
 * `FACT_CHECK_QUOTA_COST` plus the page extraction (ADR-0016).
 */
export const DEFAULT_STANDALONE_FACT_CHECK_QUOTA_COST = 4;
/** Most characters of pasted or extracted text kept and checked. */
export const DEFAULT_STANDALONE_FACT_CHECK_MAX_TEXT_CHARS = 15_000;
/** Fewest characters of text worth checking; a page below this is unreadable. */
export const STANDALONE_FACT_CHECK_MIN_TEXT_CHARS = 200;
/** Longest URL accepted. */
export const STANDALONE_FACT_CHECK_MAX_URL_CHARS = 2_048;
/** Days a Custom FactCheck, and the text stored with it, is kept. */
export const DEFAULT_STANDALONE_FACT_CHECK_RETENTION_DAYS = 30;
/**
 * Total time one Custom FactCheck run may take: page extraction plus the
 * pipeline. The run is in the background, so it may exceed a FactCheck's.
 */
export const STANDALONE_FACT_CHECK_TOTAL_BUDGET_MS = 90_000;
/** How long a PENDING Custom FactCheck belongs to its runner. */
export const STANDALONE_FACT_CHECK_LEASE_MS = 3 * 60_000;

export function parseStandaloneFactCheckQuotaCost(
  raw: string | undefined,
): number {
  return parsePositiveIntEnv(
    raw,
    DEFAULT_STANDALONE_FACT_CHECK_QUOTA_COST,
    "STANDALONE_FACT_CHECK_QUOTA_COST",
  );
}

export function parseStandaloneFactCheckMaxTextChars(
  raw: string | undefined,
): number {
  return parsePositiveIntEnv(
    raw,
    DEFAULT_STANDALONE_FACT_CHECK_MAX_TEXT_CHARS,
    "STANDALONE_FACT_CHECK_MAX_TEXT_CHARS",
  );
}

export function parseStandaloneFactCheckRetentionDays(
  raw: string | undefined,
): number {
  return parsePositiveIntEnv(
    raw,
    DEFAULT_STANDALONE_FACT_CHECK_RETENTION_DAYS,
    "STANDALONE_FACT_CHECK_RETENTION_DAYS",
  );
}
