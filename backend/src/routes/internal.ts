import crypto from "node:crypto";
import { Router } from "express";
import type { PrismaClient } from "../generated/prisma/client.js";
import { AppError, ok } from "../lib/envelope.js";
import type {
  ArticleExtractor,
  RssFetcher,
} from "../lib/ingest/adapters.js";
import {
  collectDigestArticles,
  type IngestConfig,
} from "../lib/ingest/collector.js";
import type { FeedConfig } from "../lib/ingest/feeds.js";
import type { Logger } from "../lib/logger.js";

export interface InternalRouterDeps {
  prisma: PrismaClient;
  logger: Logger;
  ingestSecret: string | undefined;
  feedRegistry: readonly FeedConfig[];
  rssFetcher: RssFetcher;
  articleExtractor: ArticleExtractor;
  now: () => Date;
  ingestConfig?: IngestConfig;
}

export function verifyIngestSecret(
  provided: string | undefined,
  expected: string | undefined,
): boolean {
  if (
    typeof provided !== "string" ||
    typeof expected !== "string" ||
    provided.length === 0 ||
    expected.length === 0
  ) {
    return false;
  }

  const providedHash = crypto.createHash("sha256").update(provided).digest();
  const expectedHash = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(providedHash, expectedHash);
}

export function createInternalRouter(deps: InternalRouterDeps): Router {
  const router = Router();

  router.post("/ingest", async (req, res) => {
    const providedSecret = req.header("x-ingest-secret");
    if (!verifyIngestSecret(providedSecret, deps.ingestSecret)) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "Invalid or missing ingest secret",
      );
    }

    const result = await collectDigestArticles({
      prisma: deps.prisma,
      logger: deps.logger,
      feedRegistry: deps.feedRegistry,
      rssFetcher: deps.rssFetcher,
      articleExtractor: deps.articleExtractor,
      now: deps.now,
      config: deps.ingestConfig,
    });

    res.status(200).json(
      ok({
        succeededSources: result.succeededSources,
        failedSources: result.failedSources,
        articleCount: result.articleCount,
        storyCount: result.storyCount,
        durationMs: result.durationMs,
      }),
    );
  });

  return router;
}
