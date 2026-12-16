import request from "supertest";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { createApp, type AppDeps } from "../src/app.js";
import { createPrismaClient } from "../src/db/prisma.js";
import { seedCanonicalTopics } from "../src/db/seedTopics.js";
import type { PrismaClient } from "../src/generated/prisma/client.js";
import type { Logger } from "../src/lib/logger.js";
import { DEFAULT_SUBJECT_CONFIG } from "../src/lib/subjects/config.js";
import {
  ensureTestDatabaseReady,
  getTestDatabaseUrl,
  resetDatabase,
} from "./helpers/db.js";

// A Subject nobody opens for the retention period is deleted with everything
// in it by the internal ingest trigger (ADR-0017).

const testDatabaseUrl = getTestDatabaseUrl();
const userId = "11111111-1111-4111-8111-111111111111";
const fixedNow = new Date("2026-12-17T03:00:00.000Z");
const DAY_MS = 24 * 60 * 60_000;
const SECRET = "secret-123";

const silentLogger: Logger = {
  info: () => {},
  warn: () => {},
  error: () => {},
};

describe("Subject retention", () => {
  let prisma: PrismaClient;

  beforeAll(async () => {
    await ensureTestDatabaseReady(testDatabaseUrl);
    prisma = createPrismaClient(testDatabaseUrl);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await seedCanonicalTopics(prisma);
    await prisma.user.create({
      data: { id: userId, email: "user@example.com" },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await resetDatabase(prisma);
    await prisma.$disconnect();
  });

  function buildApp(overrides: Partial<AppDeps> = {}) {
    return createApp({
      prisma,
      logger: silentLogger,
      now: () => fixedNow,
      ingestSecret: SECRET,
      feedRegistry: [],
      rssFetcher: { fetchFeed: async () => [] },
      articleExtractor: { extract: async () => null },
      ...overrides,
    });
  }

  function trigger(app: ReturnType<typeof buildApp>) {
    return request(app)
      .post("/api/v1/internal/ingest")
      .set("X-Ingest-Secret", SECRET)
      .send({});
  }

  /**
   * A READY Subject last opened `idleDays` before `fixedNow`, with one Story
   * carrying a SourceArticle, chat, Bookmark, ReadingHistory and FactCheck.
   */
  async function seedSubject(
    key: string,
    idleDays: number,
    leaseExpiresAt: Date | null = null,
  ) {
    const lastOpenedAt = new Date(fixedNow.getTime() - idleDays * DAY_MS);
    const subject = await prisma.subject.create({
      data: {
        key,
        title: `Judul ${key}`,
        status: "READY",
        creatorId: userId,
        lastCollectedAt: lastOpenedAt,
        lastOpenedAt,
        leaseExpiresAt,
      },
    });
    const story = await prisma.story.create({
      data: {
        subjectId: subject.id,
        title: `Cerita ${key}`,
        summary: "x",
        keyPoints: [],
        perspectiveComparison: [],
        sourceArticles: {
          create: {
            subjectId: subject.id,
            sourceName: "Detik",
            canonicalUrl: `https://news.detik.com/berita/${key}`,
            title: "x",
            publishedAt: lastOpenedAt,
          },
        },
      },
    });
    await prisma.bookmark.create({ data: { userId, storyId: story.id } });
    await prisma.readingHistory.create({ data: { userId, storyId: story.id } });
    await prisma.chatThread.create({
      data: {
        userId,
        storyId: story.id,
        messages: { create: { role: "USER", content: "Apa dampaknya?" } },
      },
    });
    await prisma.factCheck.create({
      data: {
        storyId: story.id,
        checkerId: userId,
        status: "COMPLETED",
        leaseExpiresAt: lastOpenedAt,
        storyUpdatedAtChecked: story.updatedAt,
      },
    });
    return { subject, story };
  }

  it("deletes an idle Subject with everything in it and keeps a recently opened one", async () => {
    const idle = await seedSubject("lama", 31);
    const recent = await seedSubject("baru", 29);

    const res = await trigger(buildApp());
    expect(res.status).toBe(202);

    expect(await prisma.subject.findMany({ select: { id: true } })).toEqual([
      { id: recent.subject.id },
    ]);
    expect(await prisma.story.findMany({ select: { id: true } })).toEqual([
      { id: recent.story.id },
    ]);
    expect(
      await prisma.sourceArticle.count({
        where: { subjectId: idle.subject.id },
      }),
    ).toBe(0);
    expect(await prisma.sourceArticle.count()).toBe(1);
    expect(await prisma.bookmark.count()).toBe(1);
    expect(await prisma.readingHistory.count()).toBe(1);
    expect(await prisma.chatThread.count()).toBe(1);
    expect(await prisma.chatMessage.count()).toBe(1);
    expect(await prisma.factCheck.count()).toBe(1);

    const gone = await request(buildApp()).get(
      `/api/v1/stories/${idle.story.id}`,
    );
    expect(gone.status).toBe(404);
  });

  it("uses the configured retention period", async () => {
    await seedSubject("delapan", 8);
    await seedSubject("enam", 6);

    await trigger(
      buildApp({
        subjectConfig: { ...DEFAULT_SUBJECT_CONFIG, retentionDays: 7 },
      }),
    );

    expect(await prisma.subject.findMany({ select: { key: true } })).toEqual([
      { key: "enam" },
    ]);
  });

  it("keeps an idle Subject whose job holds a live lease", async () => {
    await seedSubject("sibuk", 40, new Date(fixedNow.getTime() + 60_000));
    await seedSubject("macet", 40, new Date(fixedNow.getTime() - 60_000));

    await trigger(buildApp());

    expect(await prisma.subject.findMany({ select: { key: true } })).toEqual([
      { key: "sibuk" },
    ]);
  });

  it("never fails the ingest when cleanup fails", async () => {
    await seedSubject("lama", 31);
    const errors: Array<Record<string, unknown> | undefined> = [];
    vi.spyOn(prisma.subject, "deleteMany").mockRejectedValueOnce(
      new Error("db hiccup"),
    );

    const res = await trigger(
      buildApp({
        logger: {
          ...silentLogger,
          error: (_message, context) => errors.push(context),
        },
      }),
    );

    expect(res.status).toBe(202);
    expect(await prisma.subject.count()).toBe(1);
    expect(errors).toContainEqual({ errorName: "Error" });
  });

  it("logs counts only, never the keyword or title", async () => {
    await seedSubject("rahasia-ihsg", 31);
    const lines: string[] = [];
    const record =
      (level: string) =>
      (message: string, context?: Record<string, unknown>) => {
        lines.push(`${level} ${message} ${JSON.stringify(context ?? {})}`);
      };

    await trigger(
      buildApp({
        logger: {
          info: record("info"),
          warn: record("warn"),
          error: record("error"),
        },
      }),
    );

    expect(await prisma.subject.count()).toBe(0);
    const subjectLines = lines.filter((line) => line.includes("Subject"));
    expect(subjectLines).toContainEqual(expect.stringContaining('"deleted":1'));
    for (const line of lines) {
      expect(line).not.toContain("rahasia");
      expect(line).not.toContain("Judul");
    }
  });
});
