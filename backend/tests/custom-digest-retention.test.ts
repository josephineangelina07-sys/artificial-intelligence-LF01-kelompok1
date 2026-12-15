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
import type { AuthVerifier, AuthVerifyResult } from "../src/lib/auth.js";
import type { Logger } from "../src/lib/logger.js";
import {
  ensureTestDatabaseReady,
  getTestDatabaseUrl,
  resetDatabase,
} from "./helpers/db.js";

// A Custom Digest disappears 30 days after it was made (ADR-0015): hidden from
// every read once expired, then deleted with everything attached by the
// internal ingest trigger.

const testDatabaseUrl = getTestDatabaseUrl();
const ownerId = "11111111-1111-4111-8111-111111111111";
const fixedNow = new Date("2026-12-16T03:00:00.000Z");
const DAY_MS = 24 * 60 * 60_000;
const OWNER = { Authorization: "Bearer token-owner" };
const SECRET = "secret-123";

const silentLogger: Logger = {
  info: () => {},
  warn: () => {},
  error: () => {},
};

const authVerifier: AuthVerifier = {
  async verifyToken(token: string): Promise<AuthVerifyResult> {
    return token === "token-owner"
      ? {
          ok: true,
          user: { id: ownerId, email: "owner@example.com", displayName: "O" },
        }
      : { ok: false, reason: "invalid" };
  },
};

describe("Custom Digest retention", () => {
  let prisma: PrismaClient;

  beforeAll(async () => {
    await ensureTestDatabaseReady(testDatabaseUrl);
    prisma = createPrismaClient(testDatabaseUrl);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await seedCanonicalTopics(prisma);
    await prisma.user.create({
      data: { id: ownerId, email: "owner@example.com" },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await resetDatabase(prisma);
    await prisma.$disconnect();
  });

  function buildApp(now: Date, overrides: Partial<AppDeps> = {}) {
    return createApp({
      prisma,
      logger: silentLogger,
      authVerifier,
      now: () => now,
      ingestSecret: SECRET,
      feedRegistry: [],
      rssFetcher: { fetchFeed: async () => [] },
      articleExtractor: { extract: async () => null },
      ...overrides,
    });
  }

  /** A READY Custom Digest made `ageDays` before `fixedNow`, kept 30 days. */
  async function seedDigest(subject: string, ageDays: number) {
    const requestedAt = new Date(fixedNow.getTime() - ageDays * DAY_MS);
    const digest = await prisma.customDigest.create({
      data: {
        userId: ownerId,
        subject,
        dateWib: "2026-11-16",
        requestedAt,
        status: "READY",
        unitsCharged: 5,
        leaseExpiresAt: requestedAt,
        expiresAt: new Date(requestedAt.getTime() + 30 * DAY_MS),
      },
    });
    const story = await prisma.story.create({
      data: {
        customDigestId: digest.id,
        title: `Cerita ${subject}`,
        summary: "x",
        keyPoints: [],
        perspectiveComparison: [],
        sourceArticles: {
          create: {
            customDigestId: digest.id,
            sourceName: "Detik",
            canonicalUrl: `https://news.detik.com/berita/${subject}`,
            title: "x",
            publishedAt: requestedAt,
          },
        },
      },
    });
    await prisma.bookmark.create({
      data: { userId: ownerId, storyId: story.id },
    });
    await prisma.readingHistory.create({
      data: { userId: ownerId, storyId: story.id },
    });
    await prisma.chatThread.create({
      data: {
        userId: ownerId,
        storyId: story.id,
        messages: { create: { role: "USER", content: "Apa dampaknya?" } },
      },
    });
    return { digest, story };
  }

  it("hides an expired Custom Digest and its Stories from every read", async () => {
    const expired = await seedDigest("lama", 30);
    const fresh = await seedDigest("baru", 29);
    const app = buildApp(fixedNow);

    const list = await request(app).get("/api/v1/custom-digests").set(OWNER);
    expect(list.body.data.items.map((d: { id: string }) => d.id)).toEqual([
      fresh.digest.id,
    ]);
    expect(
      (
        await request(app)
          .get(`/api/v1/custom-digests/${expired.digest.id}`)
          .set(OWNER)
      ).status,
    ).toBe(404);
    for (const path of [
      `/api/v1/stories/${expired.story.id}`,
      `/api/v1/stories/${expired.story.id}/chat`,
      `/api/v1/stories/${expired.story.id}/fact-check`,
    ]) {
      expect((await request(app).get(path).set(OWNER)).status).toBe(404);
    }
    expect(
      (await request(app).get(`/api/v1/stories/${fresh.story.id}`).set(OWNER))
        .status,
    ).toBe(200);

    const ids = (res: request.Response) =>
      res.body.data.items.map((s: { id: string }) => s.id);
    expect(ids(await request(app).get("/api/v1/bookmarks").set(OWNER))).toEqual(
      [fresh.story.id],
    );
    expect(ids(await request(app).get("/api/v1/history").set(OWNER))).toEqual([
      fresh.story.id,
    ]);

    // A day later the other one is gone too.
    const later = buildApp(new Date(fixedNow.getTime() + DAY_MS));
    const laterList = await request(later)
      .get("/api/v1/custom-digests")
      .set(OWNER);
    expect(laterList.body.data.items).toEqual([]);
  });

  it("deletes expired Custom Digests with everything attached on the ingest trigger", async () => {
    const expired = await seedDigest("lama", 31);
    const fresh = await seedDigest("baru", 1);
    const app = buildApp(fixedNow);

    const res = await request(app)
      .post("/api/v1/internal/ingest")
      .set("X-Ingest-Secret", SECRET)
      .send({});
    expect(res.status).toBe(202);

    expect(
      await prisma.customDigest.findMany({ select: { id: true } }),
    ).toEqual([{ id: fresh.digest.id }]);
    expect(await prisma.story.count({ where: { id: expired.story.id } })).toBe(
      0,
    );
    expect(
      await prisma.sourceArticle.count({
        where: { customDigestId: expired.digest.id },
      }),
    ).toBe(0);
    expect(await prisma.bookmark.count()).toBe(1);
    expect(await prisma.readingHistory.count()).toBe(1);
    expect(await prisma.chatThread.count()).toBe(1);
    expect(await prisma.chatMessage.count()).toBe(1);

    // A wrong secret deletes nothing.
    const bad = buildApp(new Date(fixedNow.getTime() + 40 * DAY_MS));
    await request(bad)
      .post("/api/v1/internal/ingest")
      .set("X-Ingest-Secret", "wrong")
      .send({});
    expect(await prisma.customDigest.count()).toBe(1);
  });

  it("never fails the ingest when cleanup fails", async () => {
    await seedDigest("lama", 31);
    vi.spyOn(prisma.customDigest, "deleteMany").mockRejectedValueOnce(
      new Error("db hiccup"),
    );
    const res = await request(buildApp(fixedNow))
      .post("/api/v1/internal/ingest")
      .set("X-Ingest-Secret", SECRET)
      .send({});
    expect(res.status).toBe(202);
    expect(await prisma.customDigest.count()).toBe(1);
  });

  it("keeps a new Custom Digest for the configured number of days", async () => {
    const app = buildApp(fixedNow, {
      webSearcher: { search: async () => [] },
      customTopicSynthesizer: {
        synthesizeCustomTopic: async () => JSON.stringify({ stories: [] }),
      },
      customDigestConfig: {
        quotaCost: 5,
        maxArticles: 20,
        maxStories: 5,
        retentionDays: 7,
      },
    });
    const post = await request(app)
      .post("/api/v1/custom-digests")
      .set(OWNER)
      .send({ subject: "IHSG" });
    expect(post.status).toBe(202);
    expect(post.body.data.customDigest.expiresAt).toBe(
      new Date(fixedNow.getTime() + 7 * DAY_MS).toISOString(),
    );
    await vi.waitFor(
      async () => {
        const row = await prisma.customDigest.findFirstOrThrow();
        expect(row.status).toBe("FAILED");
      },
      { timeout: 5_000, interval: 25 },
    );
  });
});
