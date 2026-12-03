import "dotenv/config";
import { createApp, DEFAULT_CORS_ORIGIN } from "./app.js";
import { createPrismaClient } from "./db/prisma.js";
import { createSupabaseAuthVerifier } from "./lib/auth.js";
import { createLogger } from "./lib/logger.js";
import { parseDailyQuotaLimit } from "./lib/quota.js";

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
    error: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
}

const rawPort = process.env["PORT"];
const port = rawPort ? Number(rawPort) : 3006;
if (!Number.isInteger(port) || port <= 0) {
  logger.error("Invalid PORT environment variable", { port: rawPort });
  process.exit(1);
}

const corsOrigin = process.env["CORS_ORIGIN"] || DEFAULT_CORS_ORIGIN;
const ingestSecret = process.env["INGEST_SECRET"];
if (!ingestSecret) {
  logger.warn(
    "INGEST_SECRET is not set; POST /api/v1/internal/ingest will reject all requests",
  );
}

const prisma = createPrismaClient(databaseUrl);
const authVerifier = createSupabaseAuthVerifier(supabaseUrl, supabaseAnonKey);
const app = createApp({
  prisma,
  corsOrigin,
  logger,
  authVerifier,
  dailyQuotaLimit,
  ingestSecret,
});

const server = app.listen(port, () => {
  logger.info("NewsBit backend listening", { port, corsOrigin });
});

async function shutdown(signal: string): Promise<void> {
  logger.info("Shutting down server", { signal });
  server.close(async () => {
    try {
      await prisma.$disconnect();
    } catch (err: unknown) {
      logger.error("Failed to disconnect Prisma cleanly", {
        error: err instanceof Error ? err.message : String(err),
      });
      process.exit(1);
    }
    process.exit(0);
  });
}

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});

process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});
