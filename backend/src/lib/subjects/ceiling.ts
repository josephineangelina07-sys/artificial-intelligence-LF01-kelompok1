import type { PrismaClient } from "../../generated/prisma/client.js";

/**
 * Subject jobs (creations, retries and refreshes) started on `now`'s WIB day,
 * system-wide, compared against `SubjectConfig.dailyJobCeiling`.
 *
 * TODO(subjects ticket 04): jobs are not counted yet. Ticket 04 owns the
 * per-WIB-day job counter and replaces this body; callers keep the signature.
 */
export function countSubjectJobsToday(
  _prisma: PrismaClient,
  _now: Date,
): Promise<number> {
  return Promise.resolve(0);
}
