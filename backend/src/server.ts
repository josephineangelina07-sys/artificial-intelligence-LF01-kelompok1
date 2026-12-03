import "dotenv/config";
import { createApp, DEFAULT_CORS_ORIGIN } from "./app.js";
import { createPrismaClient } from "./db/prisma.js";
import { createLogger } from "./lib/logger.js";

const logger = createLogger();

const databaseUrl = process.env["DATABASE_URL"];
if (!databaseUrl) {
  logger.error("Missing required DATABASE_URL environment variable");
  process.exit(1);
}

const rawPort = process.env["PORT"];
const port = rawPort ? Number(rawPort) : 3006;
if (!Number.isInteger(port) || port <= 0) {
  logger.error("Invalid PORT environment variable", { port: rawPort });
  process.exit(1);
}

const corsOrigin = process.env["CORS_ORIGIN"] || DEFAULT_CORS_ORIGIN;

const prisma = createPrismaClient(databaseUrl);
const app = createApp({ prisma, corsOrigin, logger });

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
