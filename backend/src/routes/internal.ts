import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import type { PrismaClient } from "../generated/prisma/client.js";
import { AppError, ok } from "../lib/envelope.js";
import type { ArticleExtractor, RssFetcher } from "../lib/ingest/adapters.js";
import type { IngestConfig } from "../lib/ingest/collector.js";
import type { FeedConfig } from "../lib/ingest/feeds.js";
import type { StorySynthesizer } from "../lib/ingest/openrouter.js";
import {
  IngestAlreadyRunningError,
  runIngestPipeline,
} from "../lib/ingest/pipeline.js";
import type { Logger } from "../lib/logger.js";

export interface InternalRouterDeps {
  prisma: PrismaClient;
  logger: Logger;
  ingestSecret: string | undefined;
  feedRegistry: readonly FeedConfig[];
  rssFetcher: RssFetcher;
  articleExtractor: ArticleExtractor;
  storySynthesizer: StorySynthesizer;
  now: () => Date;
  ingestConfig?: IngestConfig;
}

const ingestBodySchema = z.object({
  force: z.boolean().optional().default(false),
});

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

  // Note: `{ "force": true }` deletes that day's Stories; downstream Storyline
  // links (`previousStoryId`) are cleared via `SetNull` and relink only if re-synthesized.
  router.post("/ingest", async (req, res) => {
    const providedSecret = req.header("x-ingest-secret");
    if (!verifyIngestSecret(providedSecret, deps.ingestSecret)) {
      throw new AppError(403, "FORBIDDEN", "Invalid or missing ingest secret");
    }

    const parsedBody = ingestBodySchema.safeParse(req.body ?? {});
    if (!parsedBody.success) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        "Invalid ingest request body",
        z.flattenError(parsedBody.error),
      );
    }

    let result: Awaited<ReturnType<typeof runIngestPipeline>>;
    try {
      result = await runIngestPipeline({
        prisma: deps.prisma,
        logger: deps.logger,
        feedRegistry: deps.feedRegistry,
        rssFetcher: deps.rssFetcher,
        articleExtractor: deps.articleExtractor,
        storySynthesizer: deps.storySynthesizer,
        now: deps.now,
        force: parsedBody.data.force,
        config: deps.ingestConfig,
      });
    } catch (err: unknown) {
      if (err instanceof IngestAlreadyRunningError) {
        throw new AppError(409, "CONFLICT", "Ingest already running");
      }
      throw err;
    }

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
