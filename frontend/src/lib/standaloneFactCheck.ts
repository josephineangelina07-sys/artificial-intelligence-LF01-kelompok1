import type {
  CustomFactCheckFailureReason,
  CustomFactCheckInput,
  CustomFactCheckStatus,
  CustomFactCheckSummary,
  Quota,
} from "./api/types.ts";
import {
  hasQuotaFor,
  isQuotaUnlimited,
  UNLIMITED_QUOTA_NOTE,
} from "./quota.ts";

/** How often the page re-reads a Custom FactCheck while it is running. */
export const STANDALONE_FACT_CHECK_POLL_INTERVAL_MS = 3_000;
/** Mirrors the server: shorter text is not worth checking. */
export const STANDALONE_FACT_CHECK_MIN_TEXT_CHARS = 200;
/** Used until the list tells the page the server's limit. */
export const DEFAULT_STANDALONE_FACT_CHECK_MAX_TEXT_CHARS = 15_000;
export const STANDALONE_FACT_CHECK_MAX_URL_CHARS = 2_048;

export type CheckMode = "URL" | "TEXT";

/** Said before the User spends units (ADR-0016). */
export const STANDALONE_FACT_CHECK_DISCLOSURE =
  "Tautan atau teksmu, dan klaim yang diambil darinya, dikirim ke layanan pencarian web dan model AI pihak ketiga. Hasilnya hanya bisa kamu lihat dan disimpan selama 30 hari.";

/** A hint that never blocks: pasted text that is really just one link. */
export function looksLikeUrl(raw: string): boolean {
  const trimmed = raw.trim();
  return /^https?:\/\/\S+$/i.test(trimmed);
}

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;
const FORBIDDEN_HOST_SUFFIXES = [".local", ".localhost", ".internal", ".lan"];

/** A message when the link can't be sent, or null when it can (mirrors the server). */
export function validateCheckUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return "Tempel tautan yang ingin dicek.";
  }
  if (trimmed.length > STANDALONE_FACT_CHECK_MAX_URL_CHARS) {
    return "Tautan terlalu panjang.";
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return "Tautan tidak valid. Awali dengan http:// atau https://.";
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return "Hanya tautan http:// atau https:// yang bisa dicek.";
  }
  if (parsed.username !== "" || parsed.password !== "") {
    return "Tautan tidak boleh memuat nama pengguna atau kata sandi.";
  }
  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, "");
  if (
    IPV4.test(hostname) ||
    hostname.includes(":") ||
    hostname === "localhost" ||
    !hostname.includes(".") ||
    FORBIDDEN_HOST_SUFFIXES.some((suffix) => hostname.endsWith(suffix))
  ) {
    return "Tautan harus mengarah ke situs publik.";
  }
  return null;
}

/** Control characters except tab and newline; the server drops them too. */
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/** Line breaks unified, control characters dropped, runs of spaces and blank lines collapsed; as the server counts. */
export function cleanCheckText(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(CONTROL_CHARS, "")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** A message when the text can't be sent, or null when it can. */
export function validateCheckText(
  raw: string,
  maxChars: number = DEFAULT_STANDALONE_FACT_CHECK_MAX_TEXT_CHARS,
): string | null {
  const length = cleanCheckText(raw).length;
  if (length < STANDALONE_FACT_CHECK_MIN_TEXT_CHARS) {
    return `Teks terlalu pendek. Tulis minimal ${STANDALONE_FACT_CHECK_MIN_TEXT_CHARS} karakter.`;
  }
  if (length > maxChars) {
    return `Teks terlalu panjang. Maksimal ${maxChars.toLocaleString("id-ID")} karakter.`;
  }
  return null;
}

/** The first message that stops a send, or null. */
export function validateCheckInput(
  mode: CheckMode,
  raw: string,
  maxTextChars?: number,
): string | null {
  return mode === "URL"
    ? validateCheckUrl(raw)
    : validateCheckText(raw, maxTextChars);
}

/** The request body for a valid input. */
export function buildCheckRequest(
  mode: CheckMode,
  raw: string,
): CustomFactCheckInput {
  return mode === "URL"
    ? { kind: "URL", url: raw.trim() }
    : { kind: "TEXT", text: cleanCheckText(raw) };
}

export function isCustomFactCheckInProgress(
  status: CustomFactCheckStatus,
): boolean {
  return status === "PENDING";
}

export type CustomFactCheckTone = "progress" | "ready" | "failed";

export interface CustomFactCheckStatusDisplay {
  label: string;
  tone: CustomFactCheckTone;
}

export function describeCustomFactCheckStatus(check: {
  status: CustomFactCheckStatus;
}): CustomFactCheckStatusDisplay {
  switch (check.status) {
    case "PENDING":
      return { label: "Sedang dicek", tone: "progress" };
    case "COMPLETED":
      return { label: "Selesai", tone: "ready" };
    case "FAILED":
      return { label: "Gagal", tone: "failed" };
  }
}

const FAILURE_TEXT: Record<CustomFactCheckFailureReason, string> = {
  PAGE_UNREADABLE:
    "Halaman ini tidak bisa dibaca. Mungkin berbayar, diblokir, atau butuh login. Coba tempel teksnya langsung.",
  CHECK_FAILED: "Pengecekan gagal dijalankan.",
  ABANDONED: "Permintaan terhenti sebelum selesai.",
};

/** Why a check failed, whether its units came back, and when to paste text instead. */
export function describeCustomFactCheckFailure(check: {
  failureReason: CustomFactCheckFailureReason | null;
  refunded: boolean;
  unitsCharged: number;
}): string {
  const reason = check.failureReason
    ? FAILURE_TEXT[check.failureReason]
    : "Pengecekan gagal.";
  if (check.refunded && check.unitsCharged > 0) {
    return `${reason} ${check.unitsCharged} kuota sudah dikembalikan.`;
  }
  return reason;
}

/**
 * Why the check button is disabled, or null when a check can be sent. Checked
 * in order: feature off, links off in URL mode, a check already running, not
 * enough units.
 */
export function resolveCheckBlock(input: {
  available: boolean;
  urlAvailable: boolean;
  mode: CheckMode;
  hasInProgress: boolean;
  quota: Pick<Quota, "remaining"> & Partial<Pick<Quota, "unlimited">>;
  quotaCost: number;
}): string | null {
  if (!input.available) {
    return "Cek Fakta sedang tidak tersedia.";
  }
  if (input.mode === "URL" && !input.urlAvailable) {
    return "Membaca tautan sedang tidak tersedia. Tempel teksnya saja.";
  }
  if (input.hasInProgress) {
    return "Tunggu pengecekan sebelumnya selesai.";
  }
  if (!hasQuotaFor(input.quota, input.quotaCost)) {
    return `Kuota harianmu tidak cukup: butuh ${input.quotaCost}, sisa ${input.quota.remaining}.`;
  }
  return null;
}

/** "Biaya 4 kuota · sisa 11", or the unlimited note for developer accounts. */
export function formatCheckCost(
  quotaCost: number,
  quota: Pick<Quota, "remaining"> & Partial<Pick<Quota, "unlimited">>,
): string {
  if (isQuotaUnlimited(quota)) {
    return UNLIMITED_QUOTA_NOTE;
  }
  return `Biaya ${quotaCost} kuota · sisa ${quota.remaining}`;
}

/** The "Ya, cek" confirmation line, stating the cost before it is spent. */
export function formatCheckConfirmText(
  quotaCost: number,
  quota: Pick<Quota, "remaining"> & Partial<Pick<Quota, "unlimited">>,
): string {
  return isQuotaUnlimited(quota)
    ? "Akun developer: pengecekan ini tidak memakai kuota."
    : `Pengecekan ini memakai ${quotaCost} kuota harianmu. Kuota dikembalikan jika gagal.`;
}

/** "kompas.com/read/…" for a link, trimmed for a list row. */
export function formatCheckedLink(url: string, maxChars = 60): string {
  let shown = url.trim();
  try {
    const parsed = new URL(shown);
    shown = `${parsed.hostname.replace(/^www\./, "")}${parsed.pathname === "/" ? "" : parsed.pathname}`;
  } catch {
    // Not a URL after all: show it as typed.
  }
  return shown.length <= maxChars
    ? shown
    : `${shown.slice(0, maxChars - 1).trimEnd()}…`;
}

/** What a row calls the thing that was checked. */
export function describeCheckedItem(check: {
  inputKind: CustomFactCheckSummary["inputKind"];
  sourceUrl: string | null;
  title: string | null;
}): string {
  if (check.title) {
    return check.title;
  }
  if (check.inputKind === "URL" && check.sourceUrl) {
    return formatCheckedLink(check.sourceUrl);
  }
  return "Teks yang kamu tempel";
}

const DAY_MS = 24 * 60 * 60_000;

/**
 * Quiet countdown for the list: "kedaluwarsa dalam 30 hari", "kedaluwarsa
 * besok" in its last two days, "kedaluwarsa hari ini" in its last day.
 */
export function formatCustomFactCheckExpiry(
  expiresAt: string,
  now: Date,
): string {
  const msLeft = new Date(expiresAt).getTime() - now.getTime();
  if (!Number.isFinite(msLeft) || msLeft <= DAY_MS) {
    return "kedaluwarsa hari ini";
  }
  const days = Math.ceil(msLeft / DAY_MS);
  return days <= 2 ? "kedaluwarsa besok" : `kedaluwarsa dalam ${days} hari`;
}
