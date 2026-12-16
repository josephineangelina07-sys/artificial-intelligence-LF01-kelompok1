import { z } from "zod";
import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import { hasFactCheckResult } from "./factCheck/recheck.js";
import { getWibDateString } from "./wib.js";

export const DEFAULT_PAGE = 1;
export const DEFAULT_PAGE_LIMIT = 20;
export const MAX_PAGE_LIMIT = 30;

export const positiveIntStringSchema = z
  .string()
  .regex(/^[1-9]\d*$/, "Must be a positive integer")
  .transform((val) => Number(val))
  .refine((val) => Number.isSafeInteger(val), "Integer out of range");

export function resolvePaging(input: { page?: number; limit?: number }): {
  page: number;
  limit: number;
  skip: number;
} {
  const page = input.page ?? DEFAULT_PAGE;
  const limit = Math.min(input.limit ?? DEFAULT_PAGE_LIMIT, MAX_PAGE_LIMIT);
  return { page, limit, skip: (page - 1) * limit };
}

export function buildPagination(page: number, limit: number, total: number) {
  return {
    page,
    limit,
    total,
    totalPages: total === 0 ? 0 : Math.ceil(total / limit),
  };
}

/**
 * The WIB date a Story belongs to: its Digest's date, its Custom Digest's
 * date for a custom Story, or the WIB date it was last updated for a Subject
 * Story (ADR-0017). Every Story has exactly one owner (`Story_owner_check`).
 */
export function storyDateOf(story: {
  digest: { digestDate: string } | null;
  customDigest?: { dateWib: string } | null;
  subject?: { id: string } | null;
  updatedAt?: Date;
}): string {
  const date =
    story.digest?.digestDate ??
    story.customDigest?.dateWib ??
    (story.subject && story.updatedAt
      ? getWibDateString(story.updatedAt)
      : undefined);
  if (date === undefined) {
    throw new Error("Story has no Digest, Custom Digest or Subject date");
  }
  return date;
}

/**
 * Which Stories a reader may open: every Digest Story and every Subject Story
 * (public, ADR-0017), plus the Stories of their own unexpired Custom Digests
 * (ADR-0015). Everyone else gets 404.
 */
export function visibleStoryWhere(
  userId: string | undefined,
  now: Date,
): Prisma.StoryWhereInput {
  const publicStories: Prisma.StoryWhereInput[] = [
    { digestId: { not: null } },
    { subjectId: { not: null } },
  ];
  if (!userId) {
    return { OR: publicStories };
  }
  return {
    OR: [
      ...publicStories,
      { customDigest: { userId, expiresAt: { gt: now } } },
    ],
  };
}

/** Prisma selection for the Story card shown in Digest, bookmark and history lists. */
export const STORY_CARD_SELECT = {
  id: true,
  title: true,
  summary: true,
  sourceCount: true,
  whatsNew: true,
  updatedAt: true,
  digest: { select: { digestDate: true } },
  customDigest: { select: { dateWib: true, subject: true } },
  subject: { select: { id: true, title: true } },
  topic: { select: { id: true, slug: true, name: true } },
  previousStory: {
    select: {
      id: true,
      digest: { select: { digestDate: true } },
    },
  },
  sourceArticles: {
    select: { sourceName: true, imageUrl: true },
    orderBy: [{ publishedAt: "desc" }, { id: "asc" }],
  },
  factCheck: {
    select: { assessment: true, confidence: true },
  },
} satisfies Prisma.StorySelect;

export type StoryCardRecord = Prisma.StoryGetPayload<{
  select: typeof STORY_CARD_SELECT;
}>;

export function toStoryCard(story: StoryCardRecord, isBookmarked: boolean) {
  return {
    id: story.id,
    digestDate: storyDateOf(story),
    title: story.title,
    summary: story.summary,
    whatsNew: story.whatsNew,
    continuesFrom: story.previousStory
      ? {
          id: story.previousStory.id,
          digestDate: storyDateOf(story.previousStory),
        }
      : null,
    topic: story.topic,
    customTopic: story.customDigest?.subject ?? null,
    subject: story.subject,
    sourceCount: story.sourceCount,
    sourceNames: Array.from(
      new Set(story.sourceArticles.map((a) => a.sourceName)),
    ).sort(),
    imageUrl:
      story.sourceArticles.find((a) => a.imageUrl !== null)?.imageUrl ?? null,
    isBookmarked,
    updatedAt: story.updatedAt,
    // Only a current result earns a pill: a COMPLETED FactCheck, or the
    // previous result kept during a re-check. A first run still PENDING, or
    // a corrupt COMPLETED row with no assessment, shows nothing.
    factCheckSummary:
      story.factCheck &&
      story.factCheck.assessment !== null &&
      hasFactCheckResult(story.factCheck)
        ? {
            assessment: story.factCheck.assessment,
            confidence: story.factCheck.confidence,
          }
        : null,
  };
}

/** Returns the subset of `storyIds` the User has bookmarked; empty for guests. */
export async function findBookmarkedStoryIds(
  prisma: PrismaClient,
  userId: string | undefined,
  storyIds: readonly string[],
): Promise<Set<string>> {
  if (!userId || storyIds.length === 0) {
    return new Set();
  }
  const rows = await prisma.bookmark.findMany({
    where: { userId, storyId: { in: [...storyIds] } },
    select: { storyId: true },
  });
  return new Set(rows.map((row) => row.storyId));
}
