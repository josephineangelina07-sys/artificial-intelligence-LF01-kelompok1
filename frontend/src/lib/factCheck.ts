import type {
  FactCheck,
  FactCheckPendingResult,
  FactCheckRunResult,
  FactCheckVerdict,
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
export type FactCheckIcon = "check" | "info" | "alert" | "help";

export interface VerdictDisplay {
  label: string;
  tone: FactCheckTone;
  icon: FactCheckIcon;
}

const VERDICT_DISPLAY: Record<FactCheckVerdict, VerdictDisplay> = {
  VERIFIED: { label: "Terkonfirmasi", tone: "positive", icon: "check" },
  NEEDS_CONTEXT: { label: "Perlu konteks", tone: "caution", icon: "info" },
  MISLEADING: { label: "Menyesatkan", tone: "negative", icon: "alert" },
  UNVERIFIED: { label: "Belum terverifikasi", tone: "neutral", icon: "help" },
};

export function getVerdictDisplay(verdict: FactCheckVerdict): VerdictDisplay {
  return VERDICT_DISPLAY[verdict] ?? VERDICT_DISPLAY.UNVERIFIED;
}

/** Anchor id of the FactCheck section on the Story page. */
export const FACT_CHECK_SECTION_ID = "cek-fakta";

/** Story page URL scrolled to its FactCheck section. */
export function buildFactCheckUrl(storyId: string): string {
  return `/stories/${encodeURIComponent(storyId)}#${FACT_CHECK_SECTION_ID}`;
}

/** Accessible name of a card's verdict badge, e.g. "Cek fakta: Menyesatkan". */
export function formatVerdictBadgeLabel(verdict: FactCheckVerdict): string {
  return `Cek fakta: ${getVerdictDisplay(verdict).label}`;
}

/** Muted Storyline link text, e.g. "Cerita sebelumnya sudah dicek: Terkonfirmasi". */
export function formatPreviousStoryFactCheckText(
  verdict: FactCheckVerdict,
): string {
  return `Cerita sebelumnya sudah dicek: ${getVerdictDisplay(verdict).label}`;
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
    typeof (fc as Record<string, unknown>).verdict === "string";
  return {
    factCheck: valid ? (fc as FactCheck) : null,
    pending: d.pending === true,
  };
}
