import cors from "cors";
import express, { type Express } from "express";
import type { PrismaClient } from "./generated/prisma/client.js";
import {
  createDefaultAuthVerifier,
  type AuthVerifier,
} from "./lib/auth.js";
import {
  createDefaultStoryChatAgent,
  type StoryChatAgent,
} from "./lib/chat/gemini.js";
import { ok } from "./lib/envelope.js";
import {
  createDefaultRssFetcher,
  createReadabilityArticleExtractor,
  type ArticleExtractor,
  type RssFetcher,
} from "./lib/ingest/adapters.js";
import type { IngestConfig } from "./lib/ingest/collector.js";
import { loadFeedRegistry, type FeedConfig } from "./lib/ingest/feeds.js";
import {
  createDefaultStorySynthesizer,
  type StorySynthesizer,
} from "./lib/ingest/gemini.js";
import { createLogger, type Logger } from "./lib/logger.js";
import { parseDailyQuotaLimit } from "./lib/quota.js";
import { createAuthMiddleware } from "./middleware/auth.js";
import {
  createErrorHandler,
  notFoundHandler,
} from "./middleware/errorHandler.js";
import { createStoryChatRouter } from "./routes/chat.js";
import { createDigestRouter } from "./routes/digest.js";
import { createInternalRouter } from "./routes/internal.js";
import { createStoriesRouter } from "./routes/stories.js";
import { createUsersRouter } from "./routes/users.js";

export const DEFAULT_CORS_ORIGIN = "http://localhost:3005";

export interface AppDeps {
  prisma: PrismaClient;
  corsOrigin?: string;
  logger?: Logger;
  authVerifier?: AuthVerifier;
  dailyQuotaLimit?: number;
  now?: () => Date;
  ingestSecret?: string;
  feedRegistry?: readonly FeedConfig[];
  rssFetcher?: RssFetcher;
  articleExtractor?: ArticleExtractor;
  storySynthesizer?: StorySynthesizer;
  storyChatAgent?: StoryChatAgent;
  ingestConfig?: IngestConfig;
}

export function createApp(deps: AppDeps): Express {
  const app = express();
  const corsOrigin = deps.corsOrigin ?? DEFAULT_CORS_ORIGIN;
  const logger = deps.logger ?? createLogger();
  const authVerifier = deps.authVerifier ?? createDefaultAuthVerifier();
  const dailyQuotaLimit =
    deps.dailyQuotaLimit ??
    parseDailyQuotaLimit(process.env["DAILY_QUOTA_LIMIT"]);
  const now = deps.now ?? (() => new Date());
  const { requireAuth, optionalAuth } = createAuthMiddleware({
    prisma: deps.prisma,
    authVerifier,
  });

  app.use(cors({ origin: [corsOrigin] }));
  app.use(express.json());

  app.get("/api/v1/health", async (_req, res) => {
    await deps.prisma.$queryRaw`SELECT 1`;
    res.status(200).json(
      ok({
        status: "ok",
        database: "connected",
        timestamp: new Date().toISOString(),
      }),
    );
  });

  app.get("/api/v1/topics", async (_req, res) => {
    const topics = await deps.prisma.topic.findMany({
      where: { isCustom: false },
      orderBy: { slug: "asc" },
      select: {
        id: true,
        slug: true,
        name: true,
        isCustom: true,
        createdAt: true,
      },
    });
    res.status(200).json(ok(topics));
  });

  app.use(
    "/api/v1/digest",
    optionalAuth,
    createDigestRouter({
      prisma: deps.prisma,
      now,
    }),
  );

  app.use(
    "/api/v1/stories",
    createStoriesRouter({
      prisma: deps.prisma,
      optionalAuth,
    }),
  );

  app.use(
    "/api/v1/stories",
    createStoryChatRouter({
      prisma: deps.prisma,
      requireAuth,
      dailyQuotaLimit,
      now,
      storyChatAgent: deps.storyChatAgent ?? createDefaultStoryChatAgent(),
      logger,
    }),
  );

  app.use(
    "/api/v1/users",
    requireAuth,
    createUsersRouter({
      prisma: deps.prisma,
      dailyQuotaLimit,
      now,
    }),
  );

  app.use(
    "/api/v1/internal",
    createInternalRouter({
      prisma: deps.prisma,
      logger,
      ingestSecret: deps.ingestSecret,
      feedRegistry: deps.feedRegistry ?? loadFeedRegistry(),
      rssFetcher: deps.rssFetcher ?? createDefaultRssFetcher(),
      articleExtractor:
        deps.articleExtractor ?? createReadabilityArticleExtractor(),
      storySynthesizer:
        deps.storySynthesizer ?? createDefaultStorySynthesizer(),
      now,
      ingestConfig: deps.ingestConfig,
    }),
  );

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return app;
}
