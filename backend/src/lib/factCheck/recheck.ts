import type {
  FactCheckAssessment,
  FactCheckConfidence,
  FactCheckVerdict,
} from "../../generated/prisma/client.js";

const HOUR_MS = 60 * 60_000;

/**
 * Whether a FactCheck row carries a current result. That is true for a
 * COMPLETED row, and for a row PENDING a re-check, which keeps the previous
 * result readable until the new one lands. A row with a null `assessment`
 * (a first run, or a verdict row from the release before ADR-0014) or with
 * a `verdict` (written by that release) counts as no result.
 */
export function hasFactCheckResult(record: {
  assessment: FactCheckAssessment | null;
  verdict: FactCheckVerdict | null;
}): boolean {
  return record.assessment !== null && record.verdict === null;
}

export type RecheckReason = "STORY_UPDATED" | "WEAK_RESULT";

export interface RecheckStatus {
  allowed: boolean;
  reason: RecheckReason | null;
  /** When a weak (UNCLEAR or LOW) result becomes re-checkable; null otherwise. */
  availableAt: string | null;
}

export const RECHECK_NOT_ALLOWED: RecheckStatus = {
  allowed: false,
  reason: null,
  availableAt: null,
};

/**
 * The re-check rule (ADR-0014): a result may be replaced once its Story was
 * updated in place after the check, or once the cooldown has passed after an
 * UNCLEAR or LOW result. Sedang and Tinggi results on an unchanged Story stay.
 */
export function getRecheckStatus(
  result: {
    assessment: FactCheckAssessment;
    confidence: FactCheckConfidence | null;
    completedAt: Date;
    storyUpdatedAtChecked: Date;
  },
  storyUpdatedAt: Date,
  now: Date,
  cooldownHours: number,
): RecheckStatus {
  const isWeak = result.assessment === "UNCLEAR" || result.confidence === "LOW";
  const weakAvailableAt = isWeak
    ? new Date(result.completedAt.getTime() + cooldownHours * HOUR_MS)
    : null;
  const availableAt = weakAvailableAt?.toISOString() ?? null;

  if (storyUpdatedAt.getTime() > result.storyUpdatedAtChecked.getTime()) {
    return { allowed: true, reason: "STORY_UPDATED", availableAt };
  }
  if (weakAvailableAt && weakAvailableAt.getTime() <= now.getTime()) {
    return { allowed: true, reason: "WEAK_RESULT", availableAt };
  }
  return { allowed: false, reason: null, availableAt };
}
