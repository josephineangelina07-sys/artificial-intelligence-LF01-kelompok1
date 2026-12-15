import type { Quota } from "./api/types.ts";

// DailyQuota display. Developer accounts have no daily limit: the API marks
// them `unlimited: true` (with `remaining` equal to `limit`). Older responses
// omit the field, so anything other than `true` means a regular, limited quota.

/** Short label shown instead of numbers for an unlimited quota. */
export const UNLIMITED_QUOTA_LABEL = "Tanpa batas";

/** Quiet line shown in place of a cost line for an unlimited quota. */
export const UNLIMITED_QUOTA_NOTE = "Tanpa batas kuota (akun developer)";

/** The quota fields these helpers read; `unlimited` may be missing. */
type QuotaFlags = Partial<Pick<Quota, "unlimited">>;

/** True only when the API explicitly marks the quota unlimited. */
export function isQuotaUnlimited(
  quota: QuotaFlags | null | undefined,
): boolean {
  return quota?.unlimited === true;
}

/**
 * Whether a known quota can pay `cost` units (at least 1). Unlimited quotas
 * always can.
 */
export function hasQuotaFor(
  quota: Pick<Quota, "remaining"> & QuotaFlags,
  cost = 1,
): boolean {
  return isQuotaUnlimited(quota) || quota.remaining >= Math.max(1, cost);
}

/** Badge text: "Tanpa batas", or "Sisa 9/10". */
export function formatQuotaBadgeText(
  quota: Pick<Quota, "remaining" | "limit"> & QuotaFlags,
): string {
  return isQuotaUnlimited(quota)
    ? UNLIMITED_QUOTA_LABEL
    : `Sisa ${quota.remaining}/${quota.limit}`;
}

/** Account page headline: "Tanpa batas", or "1 / 10 terpakai · Sisa 9 pertanyaan". */
export function formatQuotaUsageText(
  quota: Pick<Quota, "used" | "remaining" | "limit"> & QuotaFlags,
): string {
  return isQuotaUnlimited(quota)
    ? UNLIMITED_QUOTA_LABEL
    : `${quota.used} / ${quota.limit} terpakai · Sisa ${quota.remaining} pertanyaan`;
}
