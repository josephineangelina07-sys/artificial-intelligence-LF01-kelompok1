import "dotenv/config";
import { createPrismaClient } from "../src/db/prisma.js";
import {
  extractImageUrlFromHtml,
  fetchAllowedHttpsText,
} from "../src/lib/ingest/adapters.js";
import {
  mapWithConcurrency,
  withTimeout,
} from "../src/lib/ingest/collector.js";

const DEFAULT_LIMIT = 500;
const ARTICLE_TIMEOUT_MS = 8_000;
const CONCURRENCY = 6;

function parseLimitArg(argv: readonly string[]): number {
  const arg = argv.find((item) => item.startsWith("--limit="));
  if (!arg) {
    return DEFAULT_LIMIT;
  }
  const parsed = Number(arg.slice("--limit=".length));
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`Invalid --limit value: ${arg}`);
  }
  return parsed;
}

async function main(): Promise<void> {
  const databaseUrl = process.env["DATABASE_URL"];
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required");
  }

  const limit = parseLimitArg(process.argv.slice(2));
  const prisma = createPrismaClient(databaseUrl);

  try {
    const articles = await prisma.sourceArticle.findMany({
      where: { imageUrl: null, storyId: { not: null } },
      orderBy: { publishedAt: "desc" },
      take: limit,
      select: { id: true, canonicalUrl: true },
    });

    let updated = 0;
    let noImage = 0;
    let failed = 0;

    await mapWithConcurrency(articles, CONCURRENCY, async (article) => {
      try {
        const html = await withTimeout(
          (signal) =>
            fetchAllowedHttpsText(article.canonicalUrl, {
              signal,
              accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
            }),
          ARTICLE_TIMEOUT_MS,
          `Backfill ${article.id}`,
        );
        const imageUrl = extractImageUrlFromHtml(html, article.canonicalUrl);
        if (!imageUrl) {
          noImage += 1;
          return;
        }

        await prisma.sourceArticle.update({
          where: { id: article.id },
          data: { imageUrl },
        });
        updated += 1;
      } catch {
        failed += 1;
      }
    });

    console.info(
      JSON.stringify({
        event: "backfill_article_images_completed",
        total: articles.length,
        updated,
        noImage,
        failed,
      }),
    );
  } finally {
    await prisma.$disconnect();
  }
}

void main();
