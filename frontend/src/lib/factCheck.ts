import type {
  FactCheck,
  FactCheckAssessment,
  FactCheckConfidence,
  FactCheckPendingResult,
  FactCheckRunResult,
  FactCheckSummary,
} from "./api/types.ts";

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

/** Reads `{ factCheck, pending }` out of a 409 CONFLICT `details`. */
export function extractConflictFactCheck(details: unknown): {
  factCheck: FactCheck | null;
  pending: boolean;
} {
  if (!details || typeof details !== "object") {
    return { factCheck: null, pending: false };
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
  };
}
