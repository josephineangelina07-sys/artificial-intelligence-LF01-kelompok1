import type {
  Quota,
  SubjectFailureReason,
  SubjectStatus,
  SubjectSummary,
} from "./api/types.ts";
import {
  hasQuotaFor,
  isQuotaUnlimited,
  UNLIMITED_QUOTA_NOTE,
} from "./quota.ts";
import { formatWibShortDate, formatWibTime, getTodayWibDate } from "./wib.ts";

// Subjects (ADR-0017): shared, public sets of Stories a signed-in User asks
// for from search. Labels follow `.scratch/subjects/api-contract.md`.

/** How often the Subject page re-reads a Subject while a job runs. */
export const SUBJECT_POLL_INTERVAL_MS = 3_000;
/** A Subject collected longer ago than this is refreshed on a signed-in open. */
export const SUBJECT_FRESHNESS_MS = 6 * 60 * 60_000;
/** Search offers "Cari berita terbaru" when it finds fewer Stories than this. */
export const THIN_SEARCH_RESULT_COUNT = 3;
export const SUBJECT_KEYWORD_MIN_LENGTH = 2;
export const SUBJECT_KEYWORD_MAX_LENGTH = 60;

export function buildSubjectUrl(id: string): string {
  return `/subjek/${encodeURIComponent(id)}`;
}

/** Trims and collapses whitespace; the server also strips punctuation. */
export function normalizeSubjectKeyword(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

/** A message when the keyword can't be sent, or null when it can. */
export function validateSubjectKeyword(raw: string): string | null {
  const keyword = normalizeSubjectKeyword(raw);
  if (keyword.length < SUBJECT_KEYWORD_MIN_LENGTH) {
    return `Kata kunci minimal ${SUBJECT_KEYWORD_MIN_LENGTH} karakter.`;
  }
  if (keyword.length > SUBJECT_KEYWORD_MAX_LENGTH) {
    return `Kata kunci maksimal ${SUBJECT_KEYWORD_MAX_LENGTH} karakter untuk mencari berita terbaru.`;
  }
  return null;
}

/** Fewer than `THIN_SEARCH_RESULT_COUNT` matching Stories, none included. */
export function isThinSearchResult(storyTotal: number): boolean {
  return storyTotal < THIN_SEARCH_RESULT_COUNT;
}

const STATUS_LABEL: Record<SubjectStatus, string> = {
  REQUESTED: "menunggu",
  COLLECTING: "mengumpulkan",
  SYNTHESISING: "merangkum",
  READY: "siap",
  FAILED: "gagal",
};

export type SubjectTone = "progress" | "ready" | "failed";

export interface SubjectStatusDisplay {
  label: string;
  tone: SubjectTone;
}

export function describeSubjectStatus(
  status: SubjectStatus,
): SubjectStatusDisplay {
  return {
    label: STATUS_LABEL[status],
    tone:
      status === "READY"
        ? "ready"
        : status === "FAILED"
          ? "failed"
          : "progress",
  };
}

/** READY and FAILED end a job; anything else is still running. */
export function isSubjectTerminal(status: SubjectStatus): boolean {
  return status === "READY" || status === "FAILED";
}

/** Poll while a job runs, including a background refresh of a READY Subject. */
export function shouldPollSubject(
  subject: Pick<SubjectSummary, "status" | "isRefreshing">,
): boolean {
  return !isSubjectTerminal(subject.status) || subject.isRefreshing;
}

/**
 * Older than the 6-hour freshness window. A Subject never collected is not
 * stale: it has nothing to refresh yet.
 */
export function isSubjectStale(
  lastCollectedAt: string | null,
  now: Date,
  freshnessMs: number = SUBJECT_FRESHNESS_MS,
): boolean {
  if (!lastCollectedAt) return false;
  const collected = new Date(lastCollectedAt).getTime();
  if (Number.isNaN(collected)) return false;
  return now.getTime() - collected > freshnessMs;
}

/** "Diperbarui hari ini, 09:30 WIB", or with a date when not today (WIB). */
export function formatSubjectLastUpdated(
  lastCollectedAt: string | null,
  now: Date,
): string {
  if (!lastCollectedAt) return "Belum pernah diperbarui";
  const collected = new Date(lastCollectedAt);
  if (Number.isNaN(collected.getTime())) return "Belum pernah diperbarui";
  const day = getTodayWibDate(collected);
  const time = formatWibTime(lastCollectedAt);
  return day === getTodayWibDate(now)
    ? `Diperbarui hari ini, ${time}`
    : `Diperbarui ${formatWibShortDate(day)}, ${time}`;
}

const FAILURE_TEXT: Record<SubjectFailureReason, string> = {
  NOT_ENOUGH_COVERAGE: "Belum ada cukup berita terbaru tentang ini.",
  SEARCH_FAILED: "Pencarian berita sedang bermasalah.",
  SYNTHESIS_FAILED: "Ringkasan berita gagal disusun.",
  ABANDONED: "Proses terhenti sebelum selesai.",
};

export function describeSubjectFailure(
  failureReason: SubjectFailureReason | null,
): string {
  return failureReason ? FAILURE_TEXT[failureReason] : "Proses gagal.";
}

type QuotaInput = Pick<Quota, "remaining"> & Partial<Pick<Quota, "unlimited">>;

/**
 * Why "Cari berita terbaru" is disabled for a signed-in User, or null when
 * it can be pressed. Checked in order: feature off, not enough units.
 */
export function resolveSubjectCreationBlock(input: {
  available: boolean;
  quota: QuotaInput;
  quotaCost: number;
}): string | null {
  if (!input.available) {
    return "Pencarian berita terbaru sedang tidak tersedia. Hasil yang ada tetap bisa dibaca.";
  }
  if (!hasQuotaFor(input.quota, input.quotaCost)) {
    return `Kuota harianmu tidak cukup: butuh ${input.quotaCost}, sisa ${input.quota.remaining}.`;
  }
  return null;
}

/** "Biaya 2 kuota · sisa 13", or the unlimited note for developer accounts. */
export function formatSubjectCost(
  quotaCost: number,
  quota: QuotaInput,
): string {
  if (isQuotaUnlimited(quota)) {
    return UNLIMITED_QUOTA_NOTE;
  }
  return `Biaya ${quotaCost} kuota · sisa ${quota.remaining}`;
}

/** The parts of an `ApiError` the messages below read. */
export interface SubjectRequestError {
  status: number;
  code: string;
  details?: unknown;
}

function keywordReason(details: unknown): string | null {
  if (details && typeof details === "object" && "reason" in details) {
    const reason = (details as { reason: unknown }).reason;
    return typeof reason === "string" ? reason : null;
  }
  return null;
}

/**
 * A plain message for a failed create or retry. None of these charge units;
 * the backend refunds or never reserves them.
 */
export function describeSubjectRequestError(
  error: SubjectRequestError,
): string {
  switch (error.code) {
    case "VALIDATION_ERROR": {
      const reason = keywordReason(error.details);
      if (reason === "too_long") {
        return `Kata kunci terlalu panjang. Gunakan paling banyak ${SUBJECT_KEYWORD_MAX_LENGTH} karakter.`;
      }
      return `Kata kunci terlalu pendek. Gunakan minimal ${SUBJECT_KEYWORD_MIN_LENGTH} huruf atau angka.`;
    }
    case "SUBJECT_REFUSED":
      return "Kata kunci ini tidak bisa kami carikan beritanya. Kuotamu tidak terpakai.";
    case "RATE_LIMITED":
      return "Kuota harianmu tidak cukup. Kuota diisi ulang pukul 00:00 WIB.";
    case "SUBJECT_GUARD_FAILED":
      return "Kata kunci gagal diperiksa. Kuotamu tidak terpakai, silakan coba lagi.";
    case "SUBJECT_CEILING_REACHED":
      return "Batas pencarian berita terbaru hari ini sudah tercapai. Coba lagi besok.";
    case "SUBJECTS_UNAVAILABLE":
      return "Pencarian berita terbaru sedang tidak tersedia.";
    case "SUBJECT_NOT_FAILED":
      return "Subjek ini sedang diproses atau sudah siap.";
    case "NOT_FOUND":
      return "Subjek ini tidak ditemukan.";
  }
  if (error.status === 503) {
    return "Pencarian berita terbaru sedang tidak tersedia.";
  }
  return "Permintaan gagal dikirim. Silakan coba lagi.";
}
