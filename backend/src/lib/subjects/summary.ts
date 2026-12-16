import type { Prisma } from "../../generated/prisma/client.js";

/**
 * Public fields of a Subject (`SubjectSummary` in
 * `.scratch/subjects/api-contract.md`). The key, creator, payer, units and
 * lease never leave the server.
 */
export const SUBJECT_SUMMARY_SELECT = {
  id: true,
  title: true,
  status: true,
  failureReason: true,
  lastCollectedAt: true,
  leaseExpiresAt: true,
  _count: { select: { stories: true } },
} satisfies Prisma.SubjectSelect;

export type SubjectSummaryRecord = Prisma.SubjectGetPayload<{
  select: typeof SUBJECT_SUMMARY_SELECT;
}>;

export function toSubjectSummary(subject: SubjectSummaryRecord, now: Date) {
  return {
    id: subject.id,
    title: subject.title,
    status: subject.status,
    failureReason: subject.status === "FAILED" ? subject.failureReason : null,
    lastCollectedAt: subject.lastCollectedAt,
    // A READY Subject whose lease is live is being refreshed in place.
    isRefreshing:
      subject.status === "READY" &&
      subject.leaseExpiresAt !== null &&
      subject.leaseExpiresAt.getTime() > now.getTime(),
    storyCount: subject._count.stories,
  };
}
