import crypto from "node:crypto";
import { Router, type Request } from "express";
import { z } from "zod";
import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import { AppError, ok } from "../lib/envelope.js";
import type { ArticleExtractor, RssFetcher } from "../lib/ingest/adapters.js";
import type { IngestConfig } from "../lib/ingest/collector.js";
import type { FeedConfig } from "../lib/ingest/feeds.js";
import type { StorySynthesizer } from "../lib/ingest/openrouter.js";
import {
  IngestAlreadyRunningError,
  startIngestRun,
} from "../lib/ingest/pipeline.js";
import type { Logger } from "../lib/logger.js";
import { runCustomDigestHousekeeping } from "../lib/customDigest/pipeline.js";
import { runCustomFactCheckHousekeeping } from "../lib/factCheck/standalone.js";
import type { SubjectConfig } from "../lib/subjects/config.js";
import { runSubjectHousekeeping } from "../lib/subjects/retention.js";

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
  subjectConfig: SubjectConfig;
}

const ingestBodySchema = z.object({
  force: z.boolean().optional().default(false),
});

const INGEST_RUN_STATUS_SELECT = {
  id: true,
  status: true,
  digestDate: true,
  force: true,
  startedAt: true,
  finishedAt: true,
  succeededSources: true,
  failedSources: true,
  articleCount: true,
  storyCount: true,
  durationMs: true,
  errorMessage: true,
} satisfies Prisma.IngestRunSelect;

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

function assertIngestSecret(req: Request, expected: string | undefined): void {
  if (!verifyIngestSecret(req.header("x-ingest-secret"), expected)) {
    throw new AppError(403, "FORBIDDEN", "Invalid or missing ingest secret");
  }
}

function requireRunIdParam(raw: unknown): string {
  if (typeof raw !== "string" || raw.trim() === "") {
    throw new AppError(404, "NOT_FOUND", "Ingest run not found");
  }
  return raw;
}

export function createInternalRouter(deps: InternalRouterDeps): Router {
  const router = Router();

  // Note: `{ "force": true }` deletes that day's Stories; downstream Storyline
  // links (`previousStoryId`) are cleared via `SetNull` and relink only if re-synthesized.
  router.post("/ingest", async (req, res) => {
    assertIngestSecret(req, deps.ingestSecret);

    const parsedBody = ingestBodySchema.safeParse(req.body ?? {});
    if (!parsedBody.success) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        "Invalid ingest request body",
        z.flattenError(parsedBody.error),
      );
    }

    // Custom Digest, Custom FactCheck and Subject retention ride on the
    // ingest trigger (ADR-0015, ADR-0016, ADR-0017); none ever fails the ingest.
    await runCustomDigestHousekeeping(deps);
    await runCustomFactCheckHousekeeping(deps);
    await runSubjectHousekeeping({
      prisma: deps.prisma,
      logger: deps.logger,
      now: deps.now,
      retentionDays: deps.subjectConfig.retentionDays,
    });

    let started: Awaited<ReturnType<typeof startIngestRun>>;
    try {
      started = await startIngestRun({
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

    res.status(202).json(
      ok({
        runId: started.runId,
        status: started.status,
        digestDate: started.digestDate,
        force: started.force,
        startedAt: started.startedAt,
      }),
    );
  });

  router.get("/ingest/:runId", async (req, res) => {
    assertIngestSecret(req, deps.ingestSecret);
    const runId = requireRunIdParam(req.params["runId"]);

    const run = await deps.prisma.ingestRun.findUnique({
      where: { id: runId },
      select: INGEST_RUN_STATUS_SELECT,
    });
    if (!run) {
      throw new AppError(404, "NOT_FOUND", "Ingest run not found");
    }

    res.status(200).json(
      ok({
        runId: run.id,
        status: run.status,
        digestDate: run.digestDate,
        force: run.force,
        startedAt: run.startedAt,
        finishedAt: run.finishedAt,
        succeededSources: run.succeededSources,
        failedSources: run.failedSources,
        articleCount: run.articleCount,
        storyCount: run.storyCount,
        durationMs: run.durationMs,
        errorMessage: run.errorMessage,
      }),
    );
  });

  return router;
}
