import { storyDateOf, visibleStoryWhere } from "../lib/storyCard.js";
import { randomUUID } from "node:crypto";
import { Router, type RequestHandler, type Response } from "express";
import { z } from "zod";
import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import {
  capSourceArticlesForContext,
  CHAT_SYSTEM_INSTRUCTION,
  MAX_CHAT_HISTORY_MESSAGES,
  normalizeCitations,
  type ChatCitation,
  type ChatStoryContext,
  type StoryChatAgent,
} from "../lib/chat/openrouter.js";
import { parseStoredStoryBrief } from "../lib/ingest/synthesizer.js";
import { AppError, ok } from "../lib/envelope.js";
import type { Logger } from "../lib/logger.js";
import {
  getUserQuotaStatus,
  hasUnlimitedQuota,
  refundDailyQuota,
  reserveDailyQuota,
} from "../lib/quota.js";

export interface StoryChatRouterDeps {
  prisma: PrismaClient;
  requireAuth: RequestHandler;
  dailyQuotaLimit: number;
  unlimitedQuotaEmails: ReadonlySet<string>;
  now: () => Date;
  storyChatAgent: StoryChatAgent;
  logger: Logger;
}

const createChatMessageSchema = z.object({
  content: z.string().trim().min(1).max(2000),
});

const STORY_CHAT_CONTEXT_SELECT = {
  id: true,
  title: true,
  summary: true,
  keyPoints: true,
  brief: true,
  perspectiveComparison: true,
  whatsNew: true,
  updatedAt: true,
  digest: { select: { digestDate: true } },
  customDigest: { select: { dateWib: true, subject: true } },
  subject: { select: { id: true, title: true } },
  topic: { select: { slug: true, name: true } },
  previousStory: {
    select: {
      title: true,
      summary: true,
      digest: { select: { digestDate: true } },
    },
  },
  sourceArticles: {
    select: {
      id: true,
      sourceName: true,
      title: true,
      canonicalUrl: true,
      extractedText: true,
      isExcerptOnly: true,
      publishedAt: true,
    },
    orderBy: [{ publishedAt: "desc" }, { id: "asc" }],
  },
} satisfies Prisma.StorySelect;

type StoryWithChatContext = Prisma.StoryGetPayload<{
  select: typeof STORY_CHAT_CONTEXT_SELECT;
}>;

function isPrismaUniqueViolation(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    err.code === "P2002"
  );
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string");
}

function asPerspectiveComparison(
  value: unknown,
): Array<{ sourceName: string; angle: string }> {
  if (!Array.isArray(value)) {
    return [];
  }
  const items: Array<{ sourceName: string; angle: string }> = [];
  for (const entry of value as unknown[]) {
    if (
      typeof entry === "object" &&
      entry !== null &&
      "sourceName" in entry &&
      "angle" in entry &&
      typeof entry.sourceName === "string" &&
      typeof entry.angle === "string"
    ) {
      items.push({ sourceName: entry.sourceName, angle: entry.angle });
    }
  }
  return items;
}

function buildChatStoryContext(story: StoryWithChatContext): ChatStoryContext {
  const cappedArticles = capSourceArticlesForContext(
    story.sourceArticles.map((article) => ({
      id: article.id,
      sourceName: article.sourceName,
      title: article.title,
      url: article.canonicalUrl,
      extractedText: article.extractedText,
      isExcerptOnly: article.isExcerptOnly,
      publishedAt: article.publishedAt,
    })),
  );

  return {
    id: story.id,
    digestDate: storyDateOf(story),
    topicSlug: story.topic?.slug ?? (story.subject ? "subject" : "custom"),
    topicName:
      story.topic?.name ??
      story.subject?.title ??
      story.customDigest?.subject ??
      "",
    title: story.title,
    summary: story.summary,
    keyPoints: asStringArray(story.keyPoints),
    brief: parseStoredStoryBrief(story.brief),
    perspectiveComparison: asPerspectiveComparison(story.perspectiveComparison),
    whatsNew: story.whatsNew,
    previousStory: story.previousStory
      ? {
          digestDate: storyDateOf(story.previousStory),
          title: story.previousStory.title,
          summary: story.previousStory.summary,
        }
      : null,
    sourceArticles: cappedArticles,
  };
}

async function findOrCreateChatThread(
  prisma: PrismaClient,
  userId: string,
  storyId: string,
): Promise<{ id: string }> {
  try {
    return await prisma.chatThread.upsert({
      where: { userId_storyId: { userId, storyId } },
      create: { userId, storyId },
      update: {},
      select: { id: true },
    });
  } catch (err: unknown) {
    if (!isPrismaUniqueViolation(err)) {
      throw err;
    }
    return prisma.chatThread.findUniqueOrThrow({
      where: { userId_storyId: { userId, storyId } },
      select: { id: true },
    });
  }
}

function parseStoryIdParam(rawId: unknown): string {
  if (typeof rawId !== "string" || rawId.trim() === "") {
    throw new AppError(404, "NOT_FOUND", "Story not found");
  }
  return rawId;
}

function writeSseEvent(res: Response, event: string, data: unknown): boolean {
  if (res.writableEnded || res.destroyed) {
    return false;
  }
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  return true;
}

export function createStoryChatRouter(deps: StoryChatRouterDeps): Router {
  const router = Router();

  router.get("/:id/chat", deps.requireAuth, async (req, res) => {
    const authUser = req.authUser!;
    const storyId = parseStoryIdParam(req.params["id"]);

    const story = await deps.prisma.story.findFirst({
      where: { id: storyId, ...visibleStoryWhere(authUser.id, deps.now()) },
      select: { id: true },
    });
    if (!story) {
      throw new AppError(404, "NOT_FOUND", "Story not found");
    }

    const [thread, quota] = await Promise.all([
      deps.prisma.chatThread.findUnique({
        where: { userId_storyId: { userId: authUser.id, storyId: story.id } },
        select: {
          id: true,
          messages: {
            orderBy: [{ createdAt: "asc" }, { sequence: "asc" }],
            select: {
              id: true,
              role: true,
              content: true,
              citations: true,
              createdAt: true,
            },
          },
        },
      }),
      getUserQuotaStatus(
        deps.prisma,
        authUser.id,
        deps.dailyQuotaLimit,
        deps.now(),
        hasUnlimitedQuota(deps.unlimitedQuotaEmails, authUser.email),
      ),
    ]);

    res.status(200).json(
      ok({
        threadId: thread?.id ?? null,
        messages: (thread?.messages ?? []).map((message) => ({
          id: message.id,
          role: message.role,
          content: message.content,
          citations: message.citations ?? null,
          isPinned: false,
          createdAt: message.createdAt,
        })),
        quota,
      }),
    );
  });

  router.post("/:id/chat/messages", deps.requireAuth, async (req, res) => {
    const authUser = req.authUser!;
    const parsed = createChatMessageSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        "Invalid chat message",
        z.flattenError(parsed.error),
      );
    }

    const storyId = parseStoryIdParam(req.params["id"]);

    const story = await deps.prisma.story.findFirst({
      where: { id: storyId, ...visibleStoryWhere(authUser.id, deps.now()) },
      select: STORY_CHAT_CONTEXT_SELECT,
    });
    if (!story) {
      throw new AppError(404, "NOT_FOUND", "Story not found");
    }

    // An unlimited User is never charged, so there is nothing to refund.
    const unlimited = hasUnlimitedQuota(
      deps.unlimitedQuotaEmails,
      authUser.email,
    );
    let reservedDateWib: string | null = null;
    if (unlimited) {
      deps.logger.info("Unlimited DailyQuota used", {
        userId: authUser.id,
        storyId: story.id,
        feature: "chat",
      });
    } else {
      const reservation = await reserveDailyQuota(
        deps.prisma,
        authUser.id,
        deps.dailyQuotaLimit,
        deps.now(),
      );
      if (!reservation.reserved) {
        throw new AppError(
          429,
          "RATE_LIMITED",
          "Daily AI chat quota exceeded",
          reservation.quota,
        );
      }
      reservedDateWib = reservation.dateWib;
    }

    let refunded = false;
    const tryRefundQuota = async (): Promise<void> => {
      if (refunded || reservedDateWib === null) {
        return;
      }
      refunded = true;
      try {
        await refundDailyQuota(deps.prisma, authUser.id, reservedDateWib);
      } catch (refundErr: unknown) {
        deps.logger.error("Failed to refund DailyQuota", {
          storyId: story.id,
          dateWib: reservedDateWib,
          errorName:
            refundErr instanceof Error ? refundErr.name : "UnknownError",
        });
      }
    };

    let thread: { id: string };
    let history: Array<{ role: "USER" | "ASSISTANT"; content: string }>;

    try {
      thread = await findOrCreateChatThread(deps.prisma, authUser.id, story.id);

      const recentMessagesDesc = await deps.prisma.chatMessage.findMany({
        where: { threadId: thread.id },
        orderBy: [{ createdAt: "desc" }, { sequence: "desc" }],
        take: MAX_CHAT_HISTORY_MESSAGES,
        select: { role: true, content: true },
      });
      history = recentMessagesDesc.reverse();
    } catch (preStreamErr: unknown) {
      await tryRefundQuota();
      throw preStreamErr;
    }

    // Both turns are written only after the stream succeeds, so a failed AI
    // call leaves no unanswered USER message behind in the thread.
    const userMessageId = randomUUID();
    const assistantMessageId = randomUUID();

    res.status(200);
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();

    const abortController = new AbortController();
    const markClientAborted = () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    };
    res.once("close", markClientAborted);
    if (res.destroyed || res.closed) {
      markClientAborted();
    }

    writeSseEvent(res, "message_start", {
      userMessageId,
      assistantMessageId,
    });

    let messagesPersisted = false;
    let firstDeltaEmitted = false;
    const shouldRefundQuota = (): boolean =>
      !messagesPersisted &&
      !(abortController.signal.aborted && firstDeltaEmitted);

    try {
      let fullText = "";
      const rawCitations: ChatCitation[] = [];

      const stream = deps.storyChatAgent.streamReply({
        story: buildChatStoryContext(story),
        history,
        userMessage: parsed.data.content,
        systemInstruction: CHAT_SYSTEM_INSTRUCTION,
        signal: abortController.signal,
      });

      for await (const chunk of stream) {
        if (abortController.signal.aborted) {
          break;
        }
        if (chunk.type === "searching") {
          writeSseEvent(res, "searching", { query: chunk.query });
        } else if (chunk.type === "delta" && chunk.text.length > 0) {
          if (writeSseEvent(res, "delta", { text: chunk.text })) {
            firstDeltaEmitted = true;
            fullText += chunk.text;
          }
        } else if (chunk.type === "citations") {
          rawCitations.push(...chunk.citations);
        }
      }

      if (abortController.signal.aborted) {
        if (shouldRefundQuota()) {
          await tryRefundQuota();
        }
        return;
      }

      if (fullText.trim().length === 0) {
        throw new Error("Empty AI response");
      }

      const citations = normalizeCitations(rawCitations);
      writeSseEvent(res, "sources", { citations });

      const assistantMessage = await deps.prisma.$transaction(async (tx) => {
        await tx.chatMessage.create({
          data: {
            id: userMessageId,
            threadId: thread.id,
            role: "USER",
            content: parsed.data.content,
          },
          select: { id: true },
        });

        const created = await tx.chatMessage.create({
          data: {
            id: assistantMessageId,
            threadId: thread.id,
            role: "ASSISTANT",
            content: fullText,
            citations: citations as unknown as Prisma.InputJsonValue,
          },
          select: { id: true, createdAt: true },
        });

        await tx.chatThread.update({
          where: { id: thread.id },
          data: { updatedAt: new Date() },
        });

        return created;
      });
      messagesPersisted = true;

      const quota = await getUserQuotaStatus(
        deps.prisma,
        authUser.id,
        deps.dailyQuotaLimit,
        deps.now(),
        unlimited,
      );

      writeSseEvent(res, "message_end", {
        messageId: assistantMessage.id,
        createdAt: assistantMessage.createdAt.toISOString(),
        quota,
      });
      res.end();
    } catch (err: unknown) {
      deps.logger.error("Story chat stream failed", {
        storyId: story.id,
        threadId: thread.id,
        errorName: err instanceof Error ? err.name : "UnknownError",
      });

      if (shouldRefundQuota()) {
        await tryRefundQuota();
      }

      if (!res.writableEnded && !res.destroyed) {
        writeSseEvent(res, "error", {
          code: "AI_PROVIDER_ERROR",
          message: "Failed to generate AI response",
        });
        res.end();
      }
    }
  });

  return router;
}
