export const DEFAULT_FACT_CHECK_MAX_WEB_RESULTS = 5;
export const DEFAULT_FACT_CHECK_MAX_TOKENS = 1_024;

/** Total time one FactCheck run may take, claim to stored result. */
export const FACT_CHECK_TOTAL_BUDGET_MS = 60_000;
/** How long a PENDING FactCheck belongs to its runner. */
export const FACT_CHECK_LEASE_MS = 2 * 60_000;

/** Shown for a **Checker** with no display name or a removed account. */
export const FACT_CHECK_FALLBACK_CHECKER_NAME = "Pembaca NewsBit";

export const FACT_CHECK_NO_EVIDENCE_EXPLANATION =
  "Belum ada sumber web independen yang secara langsung membahas klaim ini, sehingga klaim tersebut belum dapat diverifikasi.";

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

export function parseFactCheckMaxWebResults(raw: string | undefined): number {
  return parsePositiveIntEnv(
    raw,
    DEFAULT_FACT_CHECK_MAX_WEB_RESULTS,
    "FACT_CHECK_MAX_WEB_RESULTS",
  );
}

export function parseFactCheckMaxTokens(raw: string | undefined): number {
  return parsePositiveIntEnv(
    raw,
    DEFAULT_FACT_CHECK_MAX_TOKENS,
    "FACT_CHECK_MAX_TOKENS",
  );
}

/** `undefined` when the key is unset or blank: the feature is switched off. */
export function parseTavilyApiKey(raw: string | undefined): string | undefined {
  const trimmed = raw?.trim();
  return trimmed ? trimmed : undefined;
}
