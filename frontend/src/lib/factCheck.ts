import type {
  FactCheck,
  FactCheckAssessment,
  FactCheckConfidence,
  FactCheckEvidence,
  FactCheckEvidenceStance,
  FactCheckPendingResult,
  FactCheckRecheckStatus,
  FactCheckRunResult,
  FactCheckSummary,
  Quota,
} from "./api/types.ts";
import {
  hasQuotaFor,
  isQuotaUnlimited,
  UNLIMITED_QUOTA_NOTE,
} from "./quota.ts";
import { formatWibTime } from "./wib.ts";

/** How often the Story page re-reads a FactCheck while it is `pending`. */
export const FACT_CHECK_POLL_INTERVAL_MS = 3_000;

/** True for the `202 { status: "PENDING" }` body of a fact-check POST. */
export function isFactCheckPendingResponse(
  result: FactCheckRunResult | FactCheckPendingResult,
): result is FactCheckPendingResult {
  return "status" in result && result.status === "PENDING";
}

export type FactCheckTone = "positive" | "caution" | "negative" | "neutral";
export type FactCheckIcon = "check" | "scale" | "alert" | "help";

export interface AssessmentDisplay {
  /** Full label, used on the Story page and in accessible names. */
  label: string;
  /** Compact label for the Story card pill. */
  shortLabel: string;
  tone: FactCheckTone;
  icon: FactCheckIcon;
}

const ASSESSMENT_DISPLAY: Record<FactCheckAssessment, AssessmentDisplay> = {
  SUPPORTED: {
    label: "Didukung sumber",
    shortLabel: "Didukung",
    tone: "positive",
    icon: "check",
  },
  DISPUTED: {
    label: "Diperdebatkan",
    shortLabel: "Diperdebatkan",
    tone: "caution",
    icon: "scale",
  },
  CONTRADICTED: {
    label: "Dibantah sumber",
    shortLabel: "Dibantah",
    tone: "negative",
    icon: "alert",
  },
  UNCLEAR: {
    label: "Belum jelas",
    shortLabel: "Belum jelas",
    tone: "neutral",
    icon: "help",
  },
};

export function getAssessmentDisplay(
  assessment: FactCheckAssessment,
): AssessmentDisplay {
  return ASSESSMENT_DISPLAY[assessment] ?? ASSESSMENT_DISPLAY.UNCLEAR;
}

const CONFIDENCE_LABELS: Record<FactCheckConfidence, string> = {
  HIGH: "Tinggi",
  MEDIUM: "Sedang",
  LOW: "Rendah",
};

/** "Tinggi" / "Sedang" / "Rendah"; never a percentage. */
export function getConfidenceLabel(confidence: FactCheckConfidence): string {
  return CONFIDENCE_LABELS[confidence] ?? CONFIDENCE_LABELS.LOW;
}

/**
 * The Confidence to show, or null. An UNCLEAR Assessment never carries one,
 * even if a malformed payload sends it.
 */
function shownConfidence({
  assessment,
  confidence,
}: FactCheckSummary): FactCheckConfidence | null {
  return assessment === "UNCLEAR" ? null : confidence;
}

/** Story page Confidence text, e.g. "Keyakinan tinggi"; null when none. */
export function formatConfidenceText(summary: FactCheckSummary): string | null {
  const confidence = shownConfidence(summary);
  return confidence
    ? `Keyakinan ${getConfidenceLabel(confidence).toLowerCase()}`
    : null;
}

/** Full Assessment and Confidence, e.g. "Didukung sumber, keyakinan tinggi". */
function formatSummaryText(summary: FactCheckSummary): string {
  const label = getAssessmentDisplay(summary.assessment).label;
  const confidence = formatConfidenceText(summary);
  return confidence ? `${label}, ${confidence.toLowerCase()}` : label;
}

/** Card pill text, e.g. "Didukung · Tinggi", or "Belum jelas" on its own. */
export function formatAssessmentPillText(summary: FactCheckSummary): string {
  const short = getAssessmentDisplay(summary.assessment).shortLabel;
  const confidence = shownConfidence(summary);
  return confidence ? `${short} · ${getConfidenceLabel(confidence)}` : short;
}

// ---- Reason line, dissent line and evidence chips ----
//
// Formatted here from `evidence` (one item per counted Independent Source),
// so the wording lives in one place. Counts only, never a percentage.
// Indonesian nouns don't inflect after a numeral ("1 situs", "4 situs").

/** The stance the winning side of an Assessment takes; null when none wins. */
function agreeingStance(
  assessment: FactCheckAssessment,
): FactCheckEvidenceStance | null {
  if (assessment === "SUPPORTED") return "SUPPORTS";
  if (assessment === "CONTRADICTED") return "CONTRADICTS";
  return null;
}

function countStance(
  evidence: readonly FactCheckEvidence[],
  stance: FactCheckEvidenceStance,
): number {
  return evidence.filter((item) => item.stance === stance).length;
}

/** Tier 1 site that isn't a fact-checker: foreign wire services and outlets. */
function isInternationalOutlet(item: FactCheckEvidence): boolean {
  return item.tier === "TIER_1" && !item.isFactChecker;
}

/** What kind of site an Independent Source is, mid-sentence. */
function sourceKind(item: FactCheckEvidence): string {
  if (item.isFactChecker) return "pemeriksa fakta";
  if (item.tier === "TIER_1") return "media internasional";
  if (item.tier === "TIER_2") return "media terverifikasi Dewan Pers";
  return "belum dikenal";
}

/** Tier chip text, e.g. "Pemeriksa fakta" or "Belum dikenal". */
export function getSourceTierLabel(item: FactCheckEvidence): string {
  return capitalize(sourceKind(item));
}

export interface EvidenceStanceDisplay {
  label: string;
  tone: Extract<FactCheckTone, "positive" | "negative">;
  icon: Extract<FactCheckIcon, "check" | "alert">;
}

/** Stance chip: "Mendukung" or "Membantah", with a tone and an icon. */
export function getEvidenceStanceDisplay(
  stance: FactCheckEvidenceStance,
): EvidenceStanceDisplay {
  return stance === "CONTRADICTS"
    ? { label: "Membantah", tone: "negative", icon: "alert" }
    : { label: "Mendukung", tone: "positive", icon: "check" };
}

/** ", termasuk 1 pemeriksa fakta dan 2 media internasional", or "". */
function formatNotableSources(sites: readonly FactCheckEvidence[]): string {
  const factCheckers = sites.filter((item) => item.isFactChecker).length;
  const international = sites.filter(isInternationalOutlet).length;
  const parts = [
    factCheckers > 0 ? `${factCheckers} pemeriksa fakta` : null,
    international > 0 ? `${international} media internasional` : null,
  ].filter((part): part is string => part !== null);
  return parts.length > 0 ? `, termasuk ${parts.join(" dan ")}` : "";
}

/**
 * One-line reason for the Confidence, e.g.
 * "4 situs independen sepakat, termasuk 1 pemeriksa fakta". Null for
 * UNCLEAR (which has no Confidence) and when no site backs the Assessment.
 */
export function formatFactCheckReason(
  assessment: FactCheckAssessment,
  evidence: readonly FactCheckEvidence[],
): string | null {
  if (assessment === "UNCLEAR" || evidence.length === 0) return null;

  if (assessment === "DISPUTED") {
    return `${evidence.length} situs independen berbeda pendapat${formatNotableSources(evidence)}`;
  }

  const stance = agreeingStance(assessment);
  const agreeing = evidence.filter((item) => item.stance === stance);
  if (agreeing.length === 0) return null;
  const verb = assessment === "SUPPORTED" ? "didukung" : "dibantah";

  if (agreeing.every((item) => item.tier === "UNKNOWN")) {
    return `Hanya ${verb} situs yang belum dikenal`;
  }

  if (agreeing.length === 1) {
    return `${capitalize(verb)} 1 situs independen (${sourceKind(agreeing[0])})`;
  }

  const action = assessment === "SUPPORTED" ? "sepakat" : "sepakat membantah";
  return `${agreeing.length} situs independen ${action}${formatNotableSources(agreeing)}`;
}

/**
 * The losing side, e.g. "1 sumber membantah", or "1 sumber mendukung" on a
 * CONTRADICTED result; both sides on DISPUTED. Null when nobody dissents.
 */
export function formatFactCheckDissent(
  assessment: FactCheckAssessment,
  evidence: readonly FactCheckEvidence[],
): string | null {
  const supports = countStance(evidence, "SUPPORTS");
  const contradicts = countStance(evidence, "CONTRADICTS");

  if (assessment === "DISPUTED") {
    if (supports === 0 && contradicts === 0) return null;
    return `${supports} sumber mendukung, ${contradicts} sumber membantah`;
  }
  if (assessment === "SUPPORTED") {
    return contradicts > 0 ? `${contradicts} sumber membantah` : null;
  }
  if (assessment === "CONTRADICTED") {
    return supports > 0 ? `${supports} sumber mendukung` : null;
  }
  return null;
}

/**
 * Evidence cards to show before "show more": every contradicting source
 * (never cut), then supporting ones up to `limit`, in API order.
 */
export function splitShownEvidence(
  evidence: readonly FactCheckEvidence[],
  limit: number,
): { shown: FactCheckEvidence[]; hidden: FactCheckEvidence[] } {
  const contradicting = countStance(evidence, "CONTRADICTS");
  let supportingRoom = Math.max(0, limit - contradicting);
  const shown: FactCheckEvidence[] = [];
  const hidden: FactCheckEvidence[] = [];
  for (const item of evidence) {
    if (item.stance === "CONTRADICTS") {
      shown.push(item);
    } else if (supportingRoom > 0) {
      shown.push(item);
      supportingRoom -= 1;
    } else {
      hidden.push(item);
    }
  }
  return { shown, hidden };
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Anchor id of the FactCheck section on the Story page. */
export const FACT_CHECK_SECTION_ID = "cek-fakta";

/** Story page URL scrolled to its FactCheck section. */
export function buildFactCheckUrl(storyId: string): string {
  return `/stories/${encodeURIComponent(storyId)}#${FACT_CHECK_SECTION_ID}`;
}

/**
 * Accessible name of a card's pill, naming both parts,
 * e.g. "Cek fakta: Didukung sumber, keyakinan tinggi".
 */
export function formatAssessmentPillLabel(summary: FactCheckSummary): string {
  return `Cek fakta: ${formatSummaryText(summary)}`;
}

/**
 * Muted Storyline link text,
 * e.g. "Cerita sebelumnya sudah dicek: Didukung sumber, keyakinan tinggi".
 */
export function formatPreviousStoryFactCheckText(
  summary: FactCheckSummary,
): string {
  return `Cerita sebelumnya sudah dicek: ${formatSummaryText(summary)}`;
}

export const CHECKER_FALLBACK_NAME = "Pembaca NewsBit";

const MONTHS_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

const partsFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Jakarta",
  day: "numeric",
  month: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Formats an ISO timestamp as `14 Des, 09.12` in WIB; "" when invalid. */
export function formatFactCheckTime(isoUtc: string): string {
  const date = new Date(isoUtc);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const parts = Object.fromEntries(
    partsFormatter.formatToParts(date).map((p) => [p.type, p.value]),
  );
  const month = MONTHS_ID[Number(parts.month) - 1];
  return `${Number(parts.day)} ${month}, ${parts.hour}.${parts.minute}`;
}

/** "Diperiksa oleh {displayName} · {d MMM, HH.mm}" (WIB). */
export function formatCheckerLine(
  checker: { displayName: string } | null | undefined,
  completedAt: string,
): string {
  const name = checker?.displayName?.trim() || CHECKER_FALLBACK_NAME;
  const time = formatFactCheckTime(completedAt);
  return time ? `Diperiksa oleh ${name} · ${time}` : `Diperiksa oleh ${name}`;
}

// ---- Re-check (ADR-0014) ----

/** What GET returns while a run is pending, and the safe default. */
export const RECHECK_NOT_ALLOWED: FactCheckRecheckStatus = {
  allowed: false,
  reason: null,
  availableAt: null,
};

/** Reads a `recheck` object defensively; anything malformed is "not allowed". */
export function parseRecheckStatus(value: unknown): FactCheckRecheckStatus {
  if (!value || typeof value !== "object") return RECHECK_NOT_ALLOWED;
  const v = value as Record<string, unknown>;
  const reason =
    v.reason === "STORY_UPDATED" || v.reason === "WEAK_RESULT"
      ? v.reason
      : null;
  return {
    allowed: v.allowed === true,
    reason,
    availableAt: typeof v.availableAt === "string" ? v.availableAt : null,
  };
}

/** Muted note on the card, shown to every reader, Guests included. */
export const STALE_FACT_CHECK_NOTE = "Diperiksa sebelum pembaruan terakhir";

/** True when the Story was updated in place after its FactCheck. */
export function shouldShowStaleNote(recheck: FactCheckRecheckStatus): boolean {
  return recheck.reason === "STORY_UPDATED";
}

/**
 * What a reader is offered under a COMPLETED FactCheck:
 * - `button`: "Periksa ulang" (signed in, re-check allowed);
 * - `sign-in`: a quiet sign-in link (Guest, re-check allowed);
 * - `cooldown`: "Bisa diperiksa ulang mulai …" (weak result, cooldown running);
 * - `none`: nothing (Sedang or Tinggi on an unchanged Story, or a run pending).
 */
export type RecheckOffer = "button" | "sign-in" | "cooldown" | "none";

export function getRecheckOffer(
  recheck: FactCheckRecheckStatus,
  opts: { signedIn: boolean; pending: boolean; now: Date },
): RecheckOffer {
  if (opts.pending) return "none";
  if (recheck.allowed) return opts.signedIn ? "button" : "sign-in";
  if (recheck.availableAt) {
    const at = new Date(recheck.availableAt).getTime();
    if (!Number.isNaN(at) && at > opts.now.getTime()) return "cooldown";
  }
  return "none";
}

/** "Bisa diperiksa ulang mulai 15 Des, 21.12" (WIB); null when invalid. */
export function formatRecheckCooldownHint(availableAt: string): string | null {
  const time = formatFactCheckTime(availableAt);
  return time ? `Bisa diperiksa ulang mulai ${time}` : null;
}

/**
 * Status line above the previous result while a re-check runs. The old
 * result stays visible until the new one lands.
 */
export function formatRecheckProgressText(byOtherReader: boolean): string {
  return byOtherReader
    ? "Sedang diperiksa ulang oleh pembaca lain. Hasil di bawah tetap tampil sampai hasil baru siap."
    : "Sedang diperiksa ulang, biasanya 10–20 detik. Hasil di bawah tetap tampil sampai hasil baru siap.";
}

/**
 * Reads `{ factCheck, pending, recheck, quotaCost }` out of a 409 CONFLICT
 * `details`.
 */
export function extractConflictFactCheck(details: unknown): {
  factCheck: FactCheck | null;
  pending: boolean;
  recheck: FactCheckRecheckStatus;
  quotaCost: number;
} {
  if (!details || typeof details !== "object") {
    return {
      factCheck: null,
      pending: false,
      recheck: RECHECK_NOT_ALLOWED,
      quotaCost: DEFAULT_FACT_CHECK_QUOTA_COST,
    };
  }
  const d = details as Record<string, unknown>;
  const fc = d.factCheck;
  const valid =
    fc !== null &&
    typeof fc === "object" &&
    typeof (fc as Record<string, unknown>).assessment === "string";
  return {
    factCheck: valid ? (fc as FactCheck) : null,
    pending: d.pending === true,
    recheck: parseRecheckStatus(d.recheck),
    quotaCost: parseQuotaCost(d.quotaCost),
  };
}

// ---- Quota cost ----
//
// A run or re-check costs `quotaCost` DailyQuota units (a chat question
// costs 1). The number always comes from the API; never hard-code it.

/** Used when the API omits `quotaCost` or sends something malformed. */
export const DEFAULT_FACT_CHECK_QUOTA_COST = 3;

/** A positive whole number of units, or the default. */
export function parseQuotaCost(value: unknown): number {
  return typeof value === "number" && Number.isInteger(value) && value > 0
    ? value
    : DEFAULT_FACT_CHECK_QUOTA_COST;
}

/** "Memakai 3 kuota harian". */
export function formatQuotaCostText(cost: number): string {
  return `Memakai ${cost} kuota harian`;
}

/**
 * Cost line under the re-check button, without a full stop:
 * "Memakai 3 kuota harian", or "Tanpa batas kuota (akun developer)".
 */
export function formatFactCheckCostLine(
  quota: Pick<Quota, "unlimited"> | null,
  cost: number,
): string {
  return isQuotaUnlimited(quota)
    ? UNLIMITED_QUOTA_NOTE
    : formatQuotaCostText(cost);
}

/**
 * Confirm dialog cost line, e.g. "Pemeriksaan ulang ini memakai 3 kuota
 * harian.", or "Tanpa batas kuota (akun developer)." for an unlimited quota.
 */
export function formatConfirmCostText(
  cost: number,
  recheck: boolean,
  unlimited = false,
): string {
  if (unlimited) return `${UNLIMITED_QUOTA_NOTE}.`;
  return `${recheck ? "Pemeriksaan ulang ini" : "Pemeriksaan ini"} memakai ${cost} kuota harian.`;
}

/**
 * Whether a reader can pay for a run. An unknown quota (not read yet) is
 * treated as affordable: the backend still answers 429 if it isn't. An
 * unlimited quota (developer account) can always pay.
 */
export function canAffordFactCheck(
  quota: (Pick<Quota, "remaining"> & Partial<Pick<Quota, "unlimited">>) | null,
  cost: number,
): boolean {
  return quota === null || hasQuotaFor(quota, cost);
}

/**
 * Why a reader can't run a check now:
 * "Cek fakta butuh 3 kuota. Sisa kuota kamu 2, reset pukul 00:00 WIB.", or
 * "Kuota harian habis. Reset pukul 00:00 WIB." when nothing is left.
 * Null for an unlimited quota, which never falls short.
 */
export function formatQuotaShortfallText(
  quota:
    | (Pick<Quota, "remaining" | "resetsAt"> &
        Partial<Pick<Quota, "unlimited">>)
    | null,
  cost: number,
): string | null {
  if (isQuotaUnlimited(quota)) return null;
  const reset =
    (quota?.resetsAt && formatWibTime(quota.resetsAt)) || "00:00 WIB";
  const remaining = quota?.remaining ?? 0;
  if (remaining <= 0) return `Kuota harian habis. Reset pukul ${reset}.`;
  return `Cek fakta butuh ${cost} kuota. Sisa kuota kamu ${remaining}, reset pukul ${reset}.`;
}
