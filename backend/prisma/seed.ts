import "dotenv/config";
import { createPrismaClient } from "../src/db/prisma.js";
import { seedCanonicalTopics } from "../src/db/seedTopics.js";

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
  process.stderr.write(
    `${JSON.stringify({
      level: "error",
      message: "Database seed failed",
      error: err instanceof Error ? err.message : String(err),
      timestamp: new Date().toISOString(),
    })}\n`,
  );
  process.exit(1);
});
