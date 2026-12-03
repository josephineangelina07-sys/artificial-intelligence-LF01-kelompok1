import "dotenv/config";
import { createApp } from "./app.js";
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

const corsOrigin = process.env["CORS_ORIGIN"] || "http://localhost:3005";

const prisma = createPrismaClient(databaseUrl);
const app = createApp({ prisma, corsOrigin, logger });

const server = app.listen(port, () => {
  logger.info("NewsBit backend listening", { port, corsOrigin });
});

async function shutdown(signal: string): Promise<void> {
  logger.info("Shutting down server", { signal });
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});

process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});
