import type {
  CustomDigestFailureReason,
  CustomDigestStatus,
  Quota,
} from "./api/types.ts";
import {
  hasQuotaFor,
  isQuotaUnlimited,
  UNLIMITED_QUOTA_NOTE,
} from "./quota.ts";

/** How often the page re-reads a Custom Digest while it is in progress. */
export const CUSTOM_DIGEST_POLL_INTERVAL_MS = 3_000;
export const CUSTOM_TOPIC_MIN_LENGTH = 2;
export const CUSTOM_TOPIC_MAX_LENGTH = 60;

/** Mirrors the server: trims and collapses whitespace. */
export function normalizeCustomTopicInput(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

/** A message when the subject can't be sent, or null when it can. */
export function validateCustomTopicInput(raw: string): string | null {
  const subject = normalizeCustomTopicInput(raw);
  if (subject.length < CUSTOM_TOPIC_MIN_LENGTH) {
    return `Tulis topik minimal ${CUSTOM_TOPIC_MIN_LENGTH} karakter.`;
  }
  if (subject.length > CUSTOM_TOPIC_MAX_LENGTH) {
    return `Topik maksimal ${CUSTOM_TOPIC_MAX_LENGTH} karakter.`;
  }
  return null;
}

export function isCustomDigestInProgress(status: CustomDigestStatus): boolean {
  return (
    status === "REQUESTED" ||
    status === "COLLECTING" ||
    status === "SYNTHESISING"
  );
}

export type CustomDigestTone = "progress" | "ready" | "failed";

export interface CustomDigestStatusDisplay {
  label: string;
  tone: CustomDigestTone;
}

export function describeCustomDigestStatus(digest: {
  status: CustomDigestStatus;
  storyCount: number;
}): CustomDigestStatusDisplay {
  switch (digest.status) {
    case "REQUESTED":
      return { label: "Menunggu antrean", tone: "progress" };
    case "COLLECTING":
      return { label: "Mencari berita", tone: "progress" };
    case "SYNTHESISING":
      return { label: "Menyusun ringkasan", tone: "progress" };
    case "READY":
      return { label: `${digest.storyCount} berita`, tone: "ready" };
    case "FAILED":
      return { label: "Gagal", tone: "failed" };
  }
}

const FAILURE_TEXT: Record<CustomDigestFailureReason, string> = {
  NO_ARTICLES:
    "Tidak ada berita tentang topik ini dalam 24 jam terakhir dari CNN Indonesia, Detik, atau ANTARA.",
  SEARCH_FAILED: "Pencarian berita sedang bermasalah.",
  SYNTHESIS_FAILED: "Ringkasan berita gagal disusun.",
  ABANDONED: "Permintaan terhenti sebelum selesai.",
};

/** Why a Custom Digest failed, and whether its units came back. */
export function describeCustomDigestFailure(digest: {
  failureReason: CustomDigestFailureReason | null;
  refunded: boolean;
  unitsCharged: number;
}): string {
  const reason = digest.failureReason
    ? FAILURE_TEXT[digest.failureReason]
    : "Permintaan gagal.";
  if (digest.refunded && digest.unitsCharged > 0) {
    return `${reason} ${digest.unitsCharged} kuota sudah dikembalikan.`;
  }
  return reason;
}

/**
 * Why the request button is disabled, or null when a request can be sent.
 * Checked in order: feature off, request already running, not enough units.
 */
export function resolveRequestBlock(input: {
  available: boolean;
  hasInProgress: boolean;
  quota: Pick<Quota, "remaining"> & Partial<Pick<Quota, "unlimited">>;
  quotaCost: number;
}): string | null {
  if (!input.available) {
    return "Topik Kustom sedang tidak tersedia.";
  }
  if (input.hasInProgress) {
    return "Tunggu permintaan sebelumnya selesai.";
  }
  if (!hasQuotaFor(input.quota, input.quotaCost)) {
    return `Kuota harianmu tidak cukup: butuh ${input.quotaCost}, sisa ${input.quota.remaining}.`;
  }
  return null;
}

/** "Biaya 5 kuota · sisa 10", or the unlimited note for developer accounts. */
export function formatCustomTopicCost(
  quotaCost: number,
  quota: Pick<Quota, "remaining"> & Partial<Pick<Quota, "unlimited">>,
): string {
  if (isQuotaUnlimited(quota)) {
    return UNLIMITED_QUOTA_NOTE;
  }
  return `Biaya ${quotaCost} kuota · sisa ${quota.remaining}`;
}

const DAY_MS = 24 * 60 * 60_000;

/**
 * Quiet countdown for the list: "kedaluwarsa dalam 30 hari", "kedaluwarsa
 * besok" in its last two days, "kedaluwarsa hari ini" in its last day.
 */
export function formatCustomDigestExpiry(expiresAt: string, now: Date): string {
  const msLeft = new Date(expiresAt).getTime() - now.getTime();
  if (!Number.isFinite(msLeft) || msLeft <= DAY_MS) {
    return "kedaluwarsa hari ini";
  }
  const days = Math.ceil(msLeft / DAY_MS);
  return days <= 2 ? "kedaluwarsa besok" : `kedaluwarsa dalam ${days} hari`;
}
