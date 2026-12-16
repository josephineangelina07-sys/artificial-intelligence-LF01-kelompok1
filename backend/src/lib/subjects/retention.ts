import type { PrismaClient } from "../../generated/prisma/client.js";
import type { Logger } from "../logger.js";

const DAY_MS = 24 * 60 * 60_000;

export interface SubjectRetentionDeps {
  prisma: PrismaClient;
  now: () => Date;
  retentionDays: number;
}

/**
 * Deletes Subjects nobody has opened for `retentionDays`, cascading to their
 * Stories and everything attached. A Subject whose job holds a live lease is
 * kept, so a running refresh never writes into a deleted Subject.
 */
export async function deleteIdleSubjects(
  deps: SubjectRetentionDeps,
): Promise<number> {
  const now = deps.now();
  const cutoff = new Date(now.getTime() - deps.retentionDays * DAY_MS);
  const deleted = await deps.prisma.subject.deleteMany({
    where: {
      lastOpenedAt: { lt: cutoff },
      OR: [{ leaseExpiresAt: null }, { leaseExpiresAt: { lte: now } }],
    },
  });
  return deleted.count;
}

/**
 * Housekeeping run by the internal ingest trigger (ADR-0017). Logs counts
 * only and swallows any failure, so it never fails the ingest.
 */
export async function runSubjectHousekeeping(
  deps: SubjectRetentionDeps & { logger: Logger },
): Promise<void> {
  try {
    const deleted = await deleteIdleSubjects(deps);
    deps.logger.info("Subject housekeeping finished", { deleted });
  } catch (err: unknown) {
    deps.logger.error("Subject housekeeping failed", {
      errorName: err instanceof Error ? err.name : "UnknownError",
    });
  }
}
