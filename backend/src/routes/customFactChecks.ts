import { Router, type RequestHandler } from "express";
import { z } from "zod";
import type { PrismaClient } from "../generated/prisma/client.js";
import { AppError, ok } from "../lib/envelope.js";
import { STANDALONE_FACT_CHECK_LEASE_MS } from "../lib/factCheck/config.js";
import type { FactChecker } from "../lib/factCheck/openrouter.js";
import type { FactCheckEvidenceItem } from "../lib/factCheck/pipeline.js";
import {
  failAbandonedCustomFactChecks,
  runCustomFactCheck,
  type CustomFactCheckConfig,
  type RunCustomFactCheckDeps,
} from "../lib/factCheck/standalone.js";
import {
  deriveTitle,
  parseCheckText,
  parseCheckUrl,
} from "../lib/factCheck/standaloneInput.js";
import type { StanceLabeller } from "../lib/factCheck/stanceLabeller.js";
import type { WebSearcher } from "../lib/factCheck/tavily.js";
import type { PageExtractor } from "../lib/factCheck/tavilyExtract.js";
import type { Logger } from "../lib/logger.js";
import {
  getUserQuotaStatus,
  getWibDateString,
  hasUnlimitedQuota,
  refundDailyQuota,
  reserveDailyQuota,
} from "../lib/quota.js";

const DAY_MS = 24 * 60 * 60_000;
const MAX_LISTED = 100;
const EXCERPT_CHARS = 280;

function isPrismaUniqueViolation(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    err.code === "P2002"
  );
}

export interface CustomFactChecksRouterDeps {
  prisma: PrismaClient;
  logger: Logger;
  requireAuth: RequestHandler;
  dailyQuotaLimit: number;
  unlimitedQuotaEmails: ReadonlySet<string>;
  /** `null` switches Custom FactChecks off. */
  webSearcher: WebSearcher | null;
  /** `null` switches off URL checks only; pasted text still works. */
  pageExtractor: PageExtractor | null;
  factChecker: FactChecker;
  stanceLabeller: StanceLabeller;
  now: () => Date;
  config: CustomFactCheckConfig;
}

const requestSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("URL"), url: z.string() }),
  z.object({ kind: z.literal("TEXT"), text: z.string() }),
]);

// Never selects `inputText`: it can be long, and only the detail read shows
// an excerpt of it.
const SUMMARY_SELECT = {
  id: true,
  inputKind: true,
  sourceUrl: true,
  title: true,
  status: true,
  failureReason: true,
  unitsCharged: true,
  refunded: true,
  assessment: true,
  confidence: true,
  createdAt: true,
  completedAt: true,
  expiresAt: true,
} as const;

const DETAIL_SELECT = {
  ...SUMMARY_SELECT,
  claim: true,
  explanation: true,
  evidence: true,
  inputText: true,
} as const;

type SummaryRow = {
  id: string;
  inputKind: string;
  sourceUrl: string | null;
  title: string | null;
  status: string;
  failureReason: string | null;
  unitsCharged: number;
  refunded: boolean;
  assessment: string | null;
  confidence: string | null;
  createdAt: Date;
  completedAt: Date | null;
  expiresAt: Date;
};

type DetailRow = SummaryRow & {
  claim: string | null;
  explanation: string | null;
  evidence: unknown;
  inputText: string | null;
};

function toSummary(row: SummaryRow) {
  return {
    id: row.id,
    inputKind: row.inputKind,
    sourceUrl: row.sourceUrl,
    title: row.title,
    status: row.status,
    failureReason: row.failureReason,
    unitsCharged: row.unitsCharged,
    refunded: row.refunded,
    assessment: row.assessment,
    confidence: row.confidence,
    createdAt: row.createdAt,
    completedAt: row.completedAt,
    expiresAt: row.expiresAt,
  };
}

function toDetail(row: DetailRow) {
  const completed = row.status === "COMPLETED";
  return {
    ...toSummary(row),
    excerpt: row.inputText?.slice(0, EXCERPT_CHARS).trim() ?? null,
    claim: completed ? row.claim : null,
    explanation: completed ? row.explanation : null,
    evidence: completed
      ? ((row.evidence ?? []) as FactCheckEvidenceItem[])
      : [],
  };
}

/** Private, paid Custom FactChecks of a URL or pasted text (ADR-0016). */
export function createCustomFactChecksRouter(
  deps: CustomFactChecksRouterDeps,
): Router {
  const router = Router();
  router.use(deps.requireAuth);

  const quotaOf = (userId: string, email: string) =>
    getUserQuotaStatus(
      deps.prisma,
      userId,
      deps.dailyQuotaLimit,
      deps.now(),
      hasUnlimitedQuota(deps.unlimitedQuotaEmails, email),
    );

  // A check whose runner stopped is failed and refunded on the owner's next
  // read, so it never blocks them for longer than its lease.
  const sweep = (userId: string) =>
    failAbandonedCustomFactChecks(
      { prisma: deps.prisma, logger: deps.logger, now: deps.now },
      userId,
    );

  router.get("/", async (req, res) => {
    const authUser = req.authUser!;
    await sweep(authUser.id);
    const [rows, quota] = await Promise.all([
      deps.prisma.customFactCheck.findMany({
        where: { userId: authUser.id, expiresAt: { gt: deps.now() } },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        take: MAX_LISTED,
        select: SUMMARY_SELECT,
      }),
      quotaOf(authUser.id, authUser.email),
    ]);
    res.status(200).json(
      ok({
        items: rows.map(toSummary),
        quotaCost: deps.config.quotaCost,
        maxTextChars: deps.config.maxTextChars,
        available: deps.webSearcher !== null,
        urlAvailable: deps.webSearcher !== null && deps.pageExtractor !== null,
        quota,
      }),
    );
  });

  router.get("/:id", async (req, res) => {
    const authUser = req.authUser!;
    await sweep(authUser.id);
    const row = await deps.prisma.customFactCheck.findFirst({
      where: {
        id: req.params["id"],
        userId: authUser.id,
        expiresAt: { gt: deps.now() },
      },
      select: DETAIL_SELECT,
    });
    if (!row) {
      throw new AppError(404, "NOT_FOUND", "Custom FactCheck not found");
    }
    res.status(200).json(ok(toDetail(row)));
  });

  router.post("/", async (req, res) => {
    const authUser = req.authUser!;
    const webSearcher = deps.webSearcher;
    if (!webSearcher) {
      throw new AppError(
        503,
        "FEATURE_UNAVAILABLE",
        "Custom FactChecks are not available",
      );
    }

    const body = requestSchema.safeParse(req.body);
    if (!body.success) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        "Send either { kind: 'URL', url } or { kind: 'TEXT', text }",
        z.flattenError(body.error),
      );
    }
    let sourceUrl: string | null = null;
    let inputText: string | null = null;
    if (body.data.kind === "URL") {
      if (!deps.pageExtractor) {
        throw new AppError(
          503,
          "FEATURE_UNAVAILABLE",
          "Checking a link is not available; paste the text instead",
        );
      }
      const checked = parseCheckUrl(body.data.url);
      if (!checked.ok) {
        throw new AppError(400, "VALIDATION_ERROR", checked.message);
      }
      sourceUrl = checked.value.url;
    } else {
      const checked = parseCheckText(body.data.text, deps.config.maxTextChars);
      if (!checked.ok) {
        throw new AppError(400, "VALIDATION_ERROR", checked.message);
      }
      inputText = checked.value;
    }
    await sweep(authUser.id);

    const conflict = async () => {
      const running = await deps.prisma.customFactCheck.findFirst({
        where: { userId: authUser.id, status: "PENDING" },
        select: SUMMARY_SELECT,
      });
      return new AppError(
        409,
        "CONFLICT",
        "A Custom FactCheck is already in progress",
        running ? { customFactCheck: toSummary(running) } : undefined,
      );
    };
    const inProgress = await deps.prisma.customFactCheck.count({
      where: { userId: authUser.id, status: "PENDING" },
    });
    if (inProgress > 0) {
      throw await conflict();
    }
    const requestedAt = deps.now();
    const dateWib = getWibDateString(requestedAt);

    const unlimited = hasUnlimitedQuota(
      deps.unlimitedQuotaEmails,
      authUser.email,
    );
    let unitsCharged = 0;
    if (unlimited) {
      deps.logger.info("Unlimited DailyQuota used", {
        userId: authUser.id,
        feature: "customFactCheck",
      });
    } else {
      const reservation = await reserveDailyQuota(
        deps.prisma,
        authUser.id,
        deps.dailyQuotaLimit,
        requestedAt,
        deps.config.quotaCost,
      );
      if (!reservation.reserved) {
        throw new AppError(
          429,
          "RATE_LIMITED",
          "Daily AI quota exceeded",
          reservation.quota,
        );
      }
      unitsCharged = deps.config.quotaCost;
    }

    let created;
    try {
      created = await deps.prisma.customFactCheck.create({
        data: {
          userId: authUser.id,
          dateWib,
          inputKind: body.data.kind,
          sourceUrl,
          inputText,
          title: inputText === null ? null : deriveTitle(inputText),
          unitsCharged,
          createdAt: requestedAt,
          leaseExpiresAt: new Date(
            requestedAt.getTime() + STANDALONE_FACT_CHECK_LEASE_MS,
          ),
          expiresAt: new Date(
            requestedAt.getTime() + deps.config.retentionDays * DAY_MS,
          ),
        },
        select: SUMMARY_SELECT,
      });
    } catch (err: unknown) {
      if (unitsCharged > 0) {
        try {
          await refundDailyQuota(
            deps.prisma,
            authUser.id,
            dateWib,
            unitsCharged,
          );
        } catch (refundErr: unknown) {
          // Keep the original error (or the 409) for the caller.
          deps.logger.error("Failed to refund DailyQuota", {
            userId: authUser.id,
            dateWib,
            errorName:
              refundErr instanceof Error ? refundErr.name : "UnknownError",
          });
        }
      }
      // Lost a race with a simultaneous request (one in progress per User).
      if (isPrismaUniqueViolation(err)) {
        throw await conflict();
      }
      throw err;
    }
    deps.logger.info("Custom FactCheck requested", {
      userId: authUser.id,
      customFactCheckId: created.id,
      inputKind: body.data.kind,
      unitsCharged,
    });

    const runDeps: RunCustomFactCheckDeps = {
      prisma: deps.prisma,
      logger: deps.logger,
      webSearcher,
      pageExtractor: deps.pageExtractor,
      factChecker: deps.factChecker,
      stanceLabeller: deps.stanceLabeller,
      now: deps.now,
      config: deps.config,
    };
    // Read before the run starts, so a failed read never leaves a run going
    // behind a 500. The row is then abandoned, and the sweep refunds it.
    const quota = await quotaOf(authUser.id, authUser.email);
    void runCustomFactCheck(runDeps, created.id);

    res.status(202).json(ok({ customFactCheck: toSummary(created), quota }));
  });

  return router;
}
