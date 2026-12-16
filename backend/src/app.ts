import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import type { PrismaClient } from "./generated/prisma/client.js";
import { createDefaultAuthVerifier, type AuthVerifier } from "./lib/auth.js";
import {
  createDefaultStoryChatAgent,
  parseChatMaxWebSearches,
  type StoryChatAgent,
} from "./lib/chat/openrouter.js";
import { ok } from "./lib/envelope.js";
import {
  parseFactCheckMaxTokens,
  parseFactCheckProviderIgnore,
  parseFactCheckProviderOrder,
  parseFactCheckQuotaCost,
  parseStandaloneFactCheckMaxTextChars,
  parseStandaloneFactCheckQuotaCost,
  parseStandaloneFactCheckRetentionDays,
  parseFactCheckRecheckCooldownHours,
  parseFactCheckStanceBatchSize,
  parseFactCheckStanceMaxTokens,
  parseFactCheckStanceModel,
  parseTavilyApiKey,
  type FactCheckProviderRouting,
} from "./lib/factCheck/config.js";
import {
  createDefaultFactChecker,
  type FactChecker,
} from "./lib/factCheck/openrouter.js";
import {
  createDefaultStanceLabeller,
  type StanceLabeller,
} from "./lib/factCheck/stanceLabeller.js";
import {
  createTavilyWebSearcher,
  type WebSearcher,
} from "./lib/factCheck/tavily.js";
import {
  createTavilyPageExtractor,
  type PageExtractor,
} from "./lib/factCheck/tavilyExtract.js";
import type { CustomFactCheckConfig } from "./lib/factCheck/standalone.js";
import { createCustomFactChecksRouter } from "./routes/customFactChecks.js";
import {
  createPerMinuteRateLimiter,
  DEFAULT_INGEST_RATE_LIMIT_PER_MINUTE,
  DEFAULT_PUBLIC_RATE_LIMIT_PER_MINUTE,
  type RateLimitConfig,
} from "./lib/httpGuards.js";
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
} from "./lib/ingest/openrouter.js";
import {
  parseMaxArticlesPerTopic,
  parseMaxGeneralArticles,
} from "./lib/ingest/synthesizer.js";
import { createLogger, type Logger } from "./lib/logger.js";
import { readOptionalOpenRouterConfigFromEnv } from "./lib/openrouter.js";
import {
  parseDailyQuotaLimit,
  parseUnlimitedQuotaEmails,
} from "./lib/quota.js";
import { createAuthMiddleware } from "./middleware/auth.js";
import {
  createErrorHandler,
  notFoundHandler,
} from "./middleware/errorHandler.js";
import { createBookmarksRouter } from "./routes/bookmarks.js";
import { createStoryChatRouter } from "./routes/chat.js";
import { createStoryFactCheckRouter } from "./routes/factChecks.js";
import { createDigestRouter } from "./routes/digest.js";
import { createInternalRouter } from "./routes/internal.js";
import { createHistoryRouter } from "./routes/history.js";
import { createStoriesRouter } from "./routes/stories.js";
import { createUsersRouter } from "./routes/users.js";
import { createCustomDigestsRouter } from "./routes/customDigests.js";
import {
  readCustomDigestConfigFromEnv,
  type CustomDigestConfig,
} from "./lib/customDigest/config.js";
import {
  createDefaultCustomTopicSynthesizer,
  type CustomTopicSynthesizer,
} from "./lib/ingest/openrouter.js";
import {
  readSubjectConfigFromEnv,
  type SubjectConfig,
} from "./lib/subjects/config.js";
import {
  createDefaultSubjectClassifier,
  createPrismaSubjectLookup,
  createSubjectKeywordGuard,
  type SubjectKeywordGuard,
} from "./lib/subjects/keywordGuard.js";
import { createSubjectsRouter } from "./routes/subjects.js";

export const DEFAULT_CORS_ORIGIN = "http://localhost:3005";

export interface AppDeps {
  prisma: PrismaClient;
  corsOrigin?: string;
  logger?: Logger;
  authVerifier?: AuthVerifier;
  dailyQuotaLimit?: number;
  /**
   * Users whose verified email is listed skip DailyQuota. Build it with
   * `parseUnlimitedQuotaEmails`; unset reads `UNLIMITED_QUOTA_EMAILS`.
   */
  unlimitedQuotaEmails?: ReadonlySet<string>;
  /** Unset reads `FACT_CHECK_RECHECK_COOLDOWN_HOURS`. */
  factCheckRecheckCooldownHours?: number;
  /** Unset reads `FACT_CHECK_QUOTA_COST`. */
  factCheckQuotaCost?: number;
  /**
   * `max_tokens` for the default stance labeller; unset reads
   * `FACT_CHECK_STANCE_MAX_TOKENS`. Ignored when `stanceLabeller` is given.
   */
  factCheckStanceMaxTokens?: number;
  now?: () => Date;
  ingestSecret?: string;
  feedRegistry?: readonly FeedConfig[];
  rssFetcher?: RssFetcher;
  articleExtractor?: ArticleExtractor;
  storySynthesizer?: StorySynthesizer;
  customTopicSynthesizer?: CustomTopicSynthesizer;
  /** Unset reads the `CUSTOM_DIGEST_*` environment variables. */
  customDigestConfig?: CustomDigestConfig;
  /**
   * The Subject keyword guard (ADR-0017). `null` means no LLM is configured,
   * so Subjects cannot be created and search reports them unavailable; unset
   * builds one on the OpenRouter client when `OPENROUTER_API_KEY` is set.
   */
  subjectKeywordGuard?: SubjectKeywordGuard | null;
  /** Unset reads the `SUBJECT_*` environment variables. */
  subjectConfig?: SubjectConfig;
  storyChatAgent?: StoryChatAgent;
  factChecker?: FactChecker;
  stanceLabeller?: StanceLabeller;
  /**
   * `null` switches FactCheck and chat web search off; unset reads
   * `TAVILY_API_KEY`.
   */
  webSearcher?: WebSearcher | null;
  /**
   * `null` switches Custom FactChecks of a URL off (pasted text still works);
   * unset reads `TAVILY_API_KEY`.
   */
  pageExtractor?: PageExtractor | null;
  /** Unset reads the `STANDALONE_FACT_CHECK_*` environment variables. */
  customFactCheckConfig?: CustomFactCheckConfig;
  ingestConfig?: IngestConfig;
  rateLimits?: RateLimitConfig;
  /** Value for Express's `trust proxy` setting; off by default. */
  trustProxy?: boolean | number | string;
}

export function createApp(deps: AppDeps): Express {
  const app = express();
  const corsOrigin = deps.corsOrigin ?? DEFAULT_CORS_ORIGIN;
  const logger = deps.logger ?? createLogger();
  const authVerifier = deps.authVerifier ?? createDefaultAuthVerifier();
  const dailyQuotaLimit =
    deps.dailyQuotaLimit ??
    parseDailyQuotaLimit(process.env["DAILY_QUOTA_LIMIT"]);
  const unlimitedQuotaEmails =
    deps.unlimitedQuotaEmails ??
    parseUnlimitedQuotaEmails(process.env["UNLIMITED_QUOTA_EMAILS"]);
  const resolvedIngestConfig: IngestConfig = {
    ...deps.ingestConfig,
    maxArticlesPerTopic:
      deps.ingestConfig?.maxArticlesPerTopic ??
      parseMaxArticlesPerTopic(process.env["INGEST_MAX_ARTICLES_PER_TOPIC"]),
    maxGeneralArticles:
      deps.ingestConfig?.maxGeneralArticles ??
      parseMaxGeneralArticles(process.env["INGEST_MAX_GENERAL_ARTICLES"]),
  };
  const tavilyApiKey = parseTavilyApiKey(process.env["TAVILY_API_KEY"]);
  const webSearcher =
    deps.webSearcher !== undefined
      ? deps.webSearcher
      : tavilyApiKey
        ? createTavilyWebSearcher(tavilyApiKey)
        : null;
  const pageExtractor =
    deps.pageExtractor !== undefined
      ? deps.pageExtractor
      : tavilyApiKey
        ? createTavilyPageExtractor(tavilyApiKey)
        : null;
  const subjectKeywordGuard =
    deps.subjectKeywordGuard !== undefined
      ? deps.subjectKeywordGuard
      : readOptionalOpenRouterConfigFromEnv()
        ? createSubjectKeywordGuard({
            classifier: createDefaultSubjectClassifier({ logger }),
            subjects: createPrismaSubjectLookup(deps.prisma),
            logger,
          })
        : null;
  const subjectConfig = deps.subjectConfig ?? readSubjectConfigFromEnv();
  const now = deps.now ?? (() => new Date());
  const articleExtractor =
    deps.articleExtractor ?? createReadabilityArticleExtractor();
  const customTopicSynthesizer =
    deps.customTopicSynthesizer ?? createDefaultCustomTopicSynthesizer(logger);
  const { requireAuth, optionalAuth } = createAuthMiddleware({
    prisma: deps.prisma,
    authVerifier,
  });

  const publicRateLimiter = createPerMinuteRateLimiter(
    deps.rateLimits?.publicPerMinute ?? DEFAULT_PUBLIC_RATE_LIMIT_PER_MINUTE,
  );
  const ingestRateLimiter = createPerMinuteRateLimiter(
    deps.rateLimits?.ingestPerMinute ?? DEFAULT_INGEST_RATE_LIMIT_PER_MINUTE,
  );

  app.set("trust proxy", deps.trustProxy ?? false);
  app.use(helmet());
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

  // `/health` is deliberately mounted before and outside every rate limiter.
  app.use("/api/v1/topics", publicRateLimiter);
  app.use("/api/v1/digest", publicRateLimiter);
  app.use("/api/v1/stories", publicRateLimiter);
  app.use("/api/v1/bookmarks", publicRateLimiter);
  app.use("/api/v1/history", publicRateLimiter);
  app.use("/api/v1/users", publicRateLimiter);
  app.use("/api/v1/custom-digests", publicRateLimiter);
  app.use("/api/v1/subjects", publicRateLimiter);
  app.post("/api/v1/internal/ingest", ingestRateLimiter);
  app.get("/api/v1/internal/ingest/:runId", publicRateLimiter);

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
      now,
      logger,
      dailyQuotaLimit,
      unlimitedQuotaEmails,
      subjectConfig,
      subjectsConfigured: webSearcher !== null && subjectKeywordGuard !== null,
    }),
  );

  app.use(
    "/api/v1/stories",
    createStoryChatRouter({
      prisma: deps.prisma,
      requireAuth,
      dailyQuotaLimit,
      unlimitedQuotaEmails,
      now,
      storyChatAgent:
        deps.storyChatAgent ??
        createDefaultStoryChatAgent(logger, {
          webSearcher,
          maxWebSearches: parseChatMaxWebSearches(
            process.env["CHAT_MAX_WEB_SEARCHES"],
          ),
        }),
      logger,
    }),
  );

  // Read only by the default FactCheck adapters below.
  const factCheckProviderRouting = (): FactCheckProviderRouting => ({
    order: parseFactCheckProviderOrder(
      process.env["OPENROUTER_FACT_CHECK_PROVIDER_ORDER"],
    ),
    ignore: parseFactCheckProviderIgnore(
      process.env["OPENROUTER_FACT_CHECK_PROVIDER_IGNORE"],
    ),
  });

  const factChecker =
    deps.factChecker ??
    createDefaultFactChecker({
      maxTokens: parseFactCheckMaxTokens(process.env["FACT_CHECK_MAX_TOKENS"]),
      logger,
      providerRouting: factCheckProviderRouting(),
    });
  const stanceLabeller =
    deps.stanceLabeller ??
    createDefaultStanceLabeller({
      maxTokens:
        deps.factCheckStanceMaxTokens ??
        parseFactCheckStanceMaxTokens(
          process.env["FACT_CHECK_STANCE_MAX_TOKENS"],
        ),
      batchSize: parseFactCheckStanceBatchSize(
        process.env["FACT_CHECK_STANCE_BATCH_SIZE"],
      ),
      model: parseFactCheckStanceModel(process.env["FACT_CHECK_STANCE_MODEL"]),
      logger,
      providerRouting: factCheckProviderRouting(),
    });

  app.use(
    "/api/v1/stories",
    createStoryFactCheckRouter({
      prisma: deps.prisma,
      requireAuth,
      optionalAuth,
      dailyQuotaLimit,
      unlimitedQuotaEmails,
      recheckCooldownHours:
        deps.factCheckRecheckCooldownHours ??
        parseFactCheckRecheckCooldownHours(
          process.env["FACT_CHECK_RECHECK_COOLDOWN_HOURS"],
        ),
      quotaCost:
        deps.factCheckQuotaCost ??
        parseFactCheckQuotaCost(process.env["FACT_CHECK_QUOTA_COST"]),
      now,
      factChecker,
      stanceLabeller,
      webSearcher,
      logger,
    }),
  );

  app.use(
    "/api/v1/bookmarks",
    requireAuth,
    createBookmarksRouter({ prisma: deps.prisma, now }),
  );

  app.use(
    "/api/v1/history",
    requireAuth,
    createHistoryRouter({ prisma: deps.prisma, now }),
  );

  app.use(
    "/api/v1/users",
    requireAuth,
    createUsersRouter({
      prisma: deps.prisma,
      dailyQuotaLimit,
      unlimitedQuotaEmails,
      now,
    }),
  );

  app.use(
    "/api/v1/fact-checks",
    createCustomFactChecksRouter({
      prisma: deps.prisma,
      logger,
      requireAuth,
      dailyQuotaLimit,
      unlimitedQuotaEmails,
      webSearcher,
      pageExtractor,
      factChecker,
      stanceLabeller,
      now,
      config: deps.customFactCheckConfig ?? {
        quotaCost: parseStandaloneFactCheckQuotaCost(
          process.env["STANDALONE_FACT_CHECK_QUOTA_COST"],
        ),
        maxTextChars: parseStandaloneFactCheckMaxTextChars(
          process.env["STANDALONE_FACT_CHECK_MAX_TEXT_CHARS"],
        ),
        retentionDays: parseStandaloneFactCheckRetentionDays(
          process.env["STANDALONE_FACT_CHECK_RETENTION_DAYS"],
        ),
      },
    }),
  );

  app.use(
    "/api/v1/custom-digests",
    createCustomDigestsRouter({
      prisma: deps.prisma,
      logger,
      requireAuth,
      dailyQuotaLimit,
      unlimitedQuotaEmails,
      webSearcher,
      articleExtractor,
      customTopicSynthesizer,
      now,
      config: deps.customDigestConfig ?? readCustomDigestConfigFromEnv(),
    }),
  );

  app.use(
    "/api/v1/subjects",
    createSubjectsRouter({
      prisma: deps.prisma,
      logger,
      requireAuth,
      optionalAuth,
      dailyQuotaLimit,
      unlimitedQuotaEmails,
      webSearcher,
      keywordGuard: subjectKeywordGuard,
      articleExtractor,
      customTopicSynthesizer,
      now,
      config: subjectConfig,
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
      articleExtractor,
      storySynthesizer:
        deps.storySynthesizer ?? createDefaultStorySynthesizer(logger),
      now,
      ingestConfig: resolvedIngestConfig,
      subjectConfig,
    }),
  );

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return app;
}
