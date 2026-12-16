import "dotenv/config";
import { createApp, DEFAULT_CORS_ORIGIN } from "./app.js";
import { createPrismaClient } from "./db/prisma.js";
import { createSupabaseAuthVerifier } from "./lib/auth.js";
import {
  createOpenRouterStoryChatAgent,
  parseChatMaxWebSearches,
  type StoryChatAgent,
} from "./lib/chat/openrouter.js";
import {
  createDefaultRssFetcher,
  createReadabilityArticleExtractor,
} from "./lib/ingest/adapters.js";
import {
  parseEnableInProcessCron,
  startInProcessIngestScheduler,
  type InProcessIngestScheduler,
} from "./lib/ingest/cron.js";
import { formatErrorReason } from "./lib/errors.js";
import { loadFeedRegistry } from "./lib/ingest/feeds.js";
import {
  createDefaultStorySynthesizer,
  createOpenRouterStorySynthesizer,
  type StorySynthesizer,
} from "./lib/ingest/openrouter.js";
import {
  parseFactCheckMaxTokens,
  parseFactCheckProviderIgnore,
  parseFactCheckProviderOrder,
  parseFactCheckQuotaCost,
  parseFactCheckRecheckCooldownHours,
  parseFactCheckStanceBatchSize,
  parseFactCheckStanceMaxTokens,
  parseFactCheckStanceModel,
  parseTavilyApiKey,
  type FactCheckProviderRouting,
} from "./lib/factCheck/config.js";
import {
  createOpenRouterFactChecker,
  type FactChecker,
} from "./lib/factCheck/openrouter.js";
import {
  createOpenRouterStanceLabeller,
  type StanceLabeller,
} from "./lib/factCheck/stanceLabeller.js";
import { createTavilyWebSearcher } from "./lib/factCheck/tavily.js";
import { readOptionalOpenRouterConfigFromEnv } from "./lib/openrouter.js";
import { runIngestPipeline } from "./lib/ingest/pipeline.js";
import {
  parseMaxArticlesPerTopic,
  parseMaxGeneralArticles,
} from "./lib/ingest/synthesizer.js";
import { createLogger } from "./lib/logger.js";
import { createGracefulShutdown } from "./lib/shutdown.js";
import {
  parseRateLimitConfig,
  parseTrustProxy,
  type RateLimitConfig,
} from "./lib/httpGuards.js";
import {
  parseDailyQuotaLimit,
  parseUnlimitedQuotaEmails,
} from "./lib/quota.js";
import {
  readSubjectConfigFromEnv,
  type SubjectConfig,
} from "./lib/subjects/config.js";

const logger = createLogger();

const databaseUrl = process.env["DATABASE_URL"];
if (!databaseUrl) {
  logger.error("Missing required DATABASE_URL environment variable");
  process.exit(1);
}

const supabaseUrl = process.env["SUPABASE_URL"];
const supabaseAnonKey = process.env["SUPABASE_ANON_KEY"];
if (!supabaseUrl || !supabaseAnonKey) {
  logger.error(
    "Missing required SUPABASE_URL or SUPABASE_ANON_KEY environment variable",
  );
  process.exit(1);
}

let dailyQuotaLimit: number;
try {
  dailyQuotaLimit = parseDailyQuotaLimit(process.env["DAILY_QUOTA_LIMIT"]);
} catch (err: unknown) {
  logger.error("Invalid DAILY_QUOTA_LIMIT environment variable", {
    error: formatErrorReason(err),
  });
  process.exit(1);
}

const unlimitedQuotaEmails = parseUnlimitedQuotaEmails(
  process.env["UNLIMITED_QUOTA_EMAILS"],
);
if (unlimitedQuotaEmails.size > 0) {
  // Log only the count: the emails themselves are PII.
  logger.info("Unlimited DailyQuota enabled", {
    unlimitedQuotaEmailCount: unlimitedQuotaEmails.size,
  });
}

const rawPort = process.env["PORT"];
const port = rawPort ? Number(rawPort) : 3006;
if (!Number.isInteger(port) || port <= 0) {
  logger.error("Invalid PORT environment variable", { port: rawPort });
  process.exit(1);
}

let rateLimits: RateLimitConfig;
try {
  rateLimits = parseRateLimitConfig(process.env);
} catch (err: unknown) {
  logger.error("Invalid rate limit environment variable", {
    error: formatErrorReason(err),
  });
  process.exit(1);
}
const trustProxy = parseTrustProxy(process.env["TRUST_PROXY"]);

const corsOrigin = process.env["CORS_ORIGIN"] || DEFAULT_CORS_ORIGIN;
const ingestSecret = process.env["INGEST_SECRET"];
if (!ingestSecret) {
  logger.warn(
    "INGEST_SECRET is not set; POST /api/v1/internal/ingest will reject all requests",
  );
}

let enableInProcessCron: boolean;
try {
  enableInProcessCron = parseEnableInProcessCron(
    process.env["ENABLE_IN_PROCESS_CRON"],
  );
} catch (err: unknown) {
  logger.error("Invalid ENABLE_IN_PROCESS_CRON environment variable", {
    error: formatErrorReason(err),
  });
  process.exit(1);
}

function parseEnvOrExit<T>(
  envName: string,
  parser: (raw: string | undefined) => T,
): T {
  try {
    return parser(process.env[envName]);
  } catch (err: unknown) {
    logger.error(`Invalid ${envName} environment variable`, {
      error: formatErrorReason(err),
    });
    process.exit(1);
  }
}

const maxArticlesPerTopic = parseEnvOrExit(
  "INGEST_MAX_ARTICLES_PER_TOPIC",
  parseMaxArticlesPerTopic,
);
const maxGeneralArticles = parseEnvOrExit(
  "INGEST_MAX_GENERAL_ARTICLES",
  parseMaxGeneralArticles,
);
const ingestConfig = { maxArticlesPerTopic, maxGeneralArticles };

const factCheckMaxTokens = parseEnvOrExit(
  "FACT_CHECK_MAX_TOKENS",
  parseFactCheckMaxTokens,
);
const factCheckStanceMaxTokens = parseEnvOrExit(
  "FACT_CHECK_STANCE_MAX_TOKENS",
  parseFactCheckStanceMaxTokens,
);
const factCheckStanceBatchSize = parseEnvOrExit(
  "FACT_CHECK_STANCE_BATCH_SIZE",
  parseFactCheckStanceBatchSize,
);
const factCheckStanceModel = parseEnvOrExit(
  "FACT_CHECK_STANCE_MODEL",
  parseFactCheckStanceModel,
);
const factCheckProviderRouting: FactCheckProviderRouting = {
  order: parseEnvOrExit(
    "OPENROUTER_FACT_CHECK_PROVIDER_ORDER",
    parseFactCheckProviderOrder,
  ),
  ignore: parseEnvOrExit(
    "OPENROUTER_FACT_CHECK_PROVIDER_IGNORE",
    parseFactCheckProviderIgnore,
  ),
};
const factCheckRecheckCooldownHours = parseEnvOrExit(
  "FACT_CHECK_RECHECK_COOLDOWN_HOURS",
  parseFactCheckRecheckCooldownHours,
);
const factCheckQuotaCost = parseEnvOrExit(
  "FACT_CHECK_QUOTA_COST",
  parseFactCheckQuotaCost,
);
const chatMaxWebSearches = parseEnvOrExit(
  "CHAT_MAX_WEB_SEARCHES",
  parseChatMaxWebSearches,
);
let subjectConfig: SubjectConfig;
try {
  subjectConfig = readSubjectConfigFromEnv();
} catch (err: unknown) {
  logger.error("Invalid SUBJECT_* environment variable", {
    error: formatErrorReason(err),
  });
  process.exit(1);
}
const tavilyApiKey = parseTavilyApiKey(process.env["TAVILY_API_KEY"]);
const webSearcher = tavilyApiKey ? createTavilyWebSearcher(tavilyApiKey) : null;
if (!webSearcher) {
  logger.warn(
    "TAVILY_API_KEY is not set; Story fact-checks and chat web search are disabled",
  );
}

const openRouterConfig = readOptionalOpenRouterConfigFromEnv();
let storySynthesizer: StorySynthesizer | undefined;
let storyChatAgent: StoryChatAgent | undefined;
let factChecker: FactChecker | undefined;
let stanceLabeller: StanceLabeller | undefined;
if (!openRouterConfig) {
  logger.warn(
    "OPENROUTER_API_KEY is not set; Story synthesis and chat will fail until configured",
  );
} else {
  storySynthesizer = createOpenRouterStorySynthesizer(
    openRouterConfig.apiKey,
    openRouterConfig.model,
    logger,
  );
  storyChatAgent = createOpenRouterStoryChatAgent(
    openRouterConfig.apiKey,
    openRouterConfig.model,
    logger,
    { webSearcher, maxWebSearches: chatMaxWebSearches },
  );
  factChecker = createOpenRouterFactChecker(
    openRouterConfig.apiKey,
    openRouterConfig.model,
    {
      maxTokens: factCheckMaxTokens,
      logger,
      providerRouting: factCheckProviderRouting,
    },
  );
  stanceLabeller = createOpenRouterStanceLabeller(
    openRouterConfig.apiKey,
    factCheckStanceModel ?? openRouterConfig.model,
    {
      maxTokens: factCheckStanceMaxTokens,
      batchSize: factCheckStanceBatchSize,
      logger,
      providerRouting: factCheckProviderRouting,
    },
  );
}

const feedRegistry = loadFeedRegistry();
const rssFetcher = createDefaultRssFetcher();
const articleExtractor = createReadabilityArticleExtractor();

const prisma = createPrismaClient(databaseUrl);
const authVerifier = createSupabaseAuthVerifier(supabaseUrl, supabaseAnonKey);
const app = createApp({
  prisma,
  corsOrigin,
  logger,
  authVerifier,
  dailyQuotaLimit,
  unlimitedQuotaEmails,
  factCheckRecheckCooldownHours,
  factCheckQuotaCost,
  factCheckStanceMaxTokens,
  ingestSecret,
  feedRegistry,
  rssFetcher,
  articleExtractor,
  storySynthesizer,
  storyChatAgent,
  factChecker,
  stanceLabeller,
  webSearcher,
  ingestConfig,
  subjectConfig,
  rateLimits,
  trustProxy,
});

let ingestScheduler: InProcessIngestScheduler | null = null;
if (enableInProcessCron) {
  if (!storySynthesizer) {
    logger.warn(
      "ENABLE_IN_PROCESS_CRON is true without OPENROUTER_API_KEY; scheduled runs will collect articles without Stories",
    );
  }
  const resolvedSynthesizer: StorySynthesizer =
    storySynthesizer ?? createDefaultStorySynthesizer(logger);
  ingestScheduler = startInProcessIngestScheduler({
    logger,
    runIngest: () =>
      runIngestPipeline({
        prisma,
        logger,
        feedRegistry,
        rssFetcher,
        articleExtractor,
        storySynthesizer: resolvedSynthesizer,
        now: () => new Date(),
        config: ingestConfig,
      }),
  });
}

const server = app.listen(port, () => {
  logger.info("NewsBit backend listening", { port, corsOrigin });
});

const shutdown = createGracefulShutdown({
  server,
  disconnect: () => prisma.$disconnect(),
  stopScheduler: () => ingestScheduler?.stop(),
  logger,
});

process.on("SIGINT", () => {
  shutdown("SIGINT");
});

process.on("SIGTERM", () => {
  shutdown("SIGTERM");
});
