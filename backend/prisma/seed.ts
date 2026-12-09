import "dotenv/config";
import { createPrismaClient } from "../src/db/prisma.js";
import { seedCanonicalTopics } from "../src/db/seedTopics.js";
import { formatErrorReason } from "../src/lib/errors.js";
import { createLogger } from "../src/lib/logger.js";

const logger = createLogger();

async function main(): Promise<void> {
  const databaseUrl = process.env["DATABASE_URL"];
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required to seed the database");
  }

  const prisma = createPrismaClient(databaseUrl);
  try {
    await seedCanonicalTopics(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  logger.error("Database seed failed", {
    error: formatErrorReason(err),
  });
  process.exit(1);
});
