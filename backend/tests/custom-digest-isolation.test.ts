import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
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

// Custom Digests (ADR-0015) must never leak into the shared reads: the
// Digest, its dates, search and Storylines. Per-Story routes open a custom
// Story to its owner only; everyone else gets 404.

const testDatabaseUrl = getTestDatabaseUrl();
const ownerId = "11111111-1111-4111-8111-111111111111";
const otherId = "22222222-2222-4222-8222-222222222222";
const fixedNow = new Date("2026-12-16T03:00:00.000Z");
const SHARED_URL = "https://news.detik.com/berita/banjir-jakarta";

const silentLogger: Logger = {
  info: () => {},
  warn: () => {},
  error: () => {},
};

const authVerifier: AuthVerifier = {
  async verifyToken(token: string): Promise<AuthVerifyResult> {
    if (token === "token-owner") {
      return {
        ok: true,
        user: { id: ownerId, email: "owner@example.com", displayName: "Owner" },
      };
    }
    if (token === "token-other") {
      return {
        ok: true,
        user: { id: otherId, email: "other@example.com", displayName: "B" },
      };
    }
    return { ok: false, reason: "invalid" };
  },
};

describe("Custom Digest isolation from shared reads", () => {
  let prisma: PrismaClient;

  beforeAll(async () => {
    await ensureTestDatabaseReady(testDatabaseUrl);
    prisma = createPrismaClient(testDatabaseUrl);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await seedCanonicalTopics(prisma);
  });

  afterAll(async () => {
    await resetDatabase(prisma);
    await prisma.$disconnect();
  });

  function buildApp() {
    return createApp({
      prisma,
      logger: silentLogger,
      authVerifier,
      now: () => fixedNow,
      // Present so a FactCheck run reaches the Story lookup, not a 503.
      webSearcher: { search: async () => [] },
    });
  }

  async function seed() {
    const topic = await prisma.topic.findUniqueOrThrow({
      where: { slug: "nasional" },
    });
    await prisma.user.create({
      data: { id: ownerId, email: "owner@example.com" },
    });
    const digest = await prisma.digest.create({
      data: { digestDate: "2026-12-16" },
    });
    const digestStory = await prisma.story.create({
      data: {
        digestId: digest.id,
        topicId: topic.id,
        title: "Banjir Jakarta rendam ribuan rumah",
        summary: "Ringkasan Digest",
        keyPoints: [],
        perspectiveComparison: [],
        sourceArticles: {
          create: {
            digestId: digest.id,
            sourceName: "Detik",
            canonicalUrl: SHARED_URL,
            title: "Banjir",
            publishedAt: fixedNow,
          },
        },
      },
    });
    const customDigest = await prisma.customDigest.create({
      data: {
        userId: ownerId,
        subject: "banjir jakarta",
        dateWib: "2026-12-16",
        requestedAt: fixedNow,
        status: "READY",
        unitsCharged: 5,
        leaseExpiresAt: fixedNow,
        expiresAt: new Date("2027-01-15T03:00:00.000Z"),
      },
    });
    const customStory = await prisma.story.create({
      data: {
        customDigestId: customDigest.id,
        title: "Banjir Jakarta versi kustom",
        summary: "Ringkasan kustom",
        keyPoints: [],
        perspectiveComparison: [],
        sourceArticles: {
          create: {
            customDigestId: customDigest.id,
            sourceName: "Detik",
            canonicalUrl: SHARED_URL,
            title: "Banjir",
            publishedAt: fixedNow,
          },
        },
      },
    });
    return { topic, digest, digestStory, customDigest, customStory };
  }

  it("keeps custom Stories out of the Digest, its dates and search", async () => {
    const { digestStory } = await seed();
    const app = buildApp();

    const digestRes = await request(app).get("/api/v1/digest");
    expect(digestRes.status).toBe(200);
    expect(digestRes.body.data.items.map((s: { id: string }) => s.id)).toEqual([
      digestStory.id,
    ]);

    const datesRes = await request(app).get("/api/v1/digest/dates");
    expect(datesRes.status).toBe(200);
    expect(JSON.stringify(datesRes.body)).toContain("2026-12-16");

    const searchRes = await request(app)
      .get("/api/v1/stories")
      .query({ q: "banjir" })
      .set("Authorization", "Bearer token-owner");
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.items.map((s: { id: string }) => s.id)).toEqual([
      digestStory.id,
    ]);
    expect(searchRes.body.data.items[0].customTopic).toBeNull();
  });

  it("opens a custom Story to its owner only", async () => {
    const { customStory } = await seed();
    const app = buildApp();
    const owner = { Authorization: "Bearer token-owner" };
    const other = { Authorization: "Bearer token-other" };
    const id = customStory.id;

    const hidden = await Promise.all([
      request(app).get(`/api/v1/stories/${id}`),
      request(app).get(`/api/v1/stories/${id}`).set(other),
      request(app).get(`/api/v1/stories/${id}/timeline`),
      request(app).get(`/api/v1/stories/${id}/timeline`).set(other),
      request(app).get(`/api/v1/stories/${id}/chat`).set(other),
      request(app)
        .post(`/api/v1/stories/${id}/chat/messages`)
        .set(other)
        .send({ content: "Apa dampaknya?" }),
      request(app).get(`/api/v1/stories/${id}/fact-check`),
      request(app).get(`/api/v1/stories/${id}/fact-check`).set(other),
      request(app).post(`/api/v1/stories/${id}/fact-check`).set(other),
      request(app).post(`/api/v1/bookmarks/${id}`).set(other),
    ]);
    for (const res of hidden) {
      expect(res.status).toBe(404);
    }
    expect(await prisma.readingHistory.count()).toBe(0);
    expect(await prisma.bookmark.count()).toBe(0);
    expect(await prisma.dailyQuota.count()).toBe(0);

    const detail = await request(app).get(`/api/v1/stories/${id}`).set(owner);
    expect(detail.status).toBe(200);
    expect(detail.body.data).toMatchObject({
      id,
      topic: null,
      customTopic: "banjir jakarta",
      digestDate: "2026-12-16",
    });
    expect(
      (await request(app).get(`/api/v1/stories/${id}/chat`).set(owner)).status,
    ).toBe(200);
    expect(
      (await request(app).get(`/api/v1/stories/${id}/fact-check`).set(owner))
        .status,
    ).toBe(200);
    const bookmarked = await request(app)
      .post(`/api/v1/bookmarks/${id}`)
      .set(owner);
    expect(bookmarked.status).toBeLessThan(300);

    const bookmarks = await request(app).get("/api/v1/bookmarks").set(owner);
    expect(bookmarks.body.data.items.map((s: { id: string }) => s.id)).toEqual([
      id,
    ]);
    expect(bookmarks.body.data.items[0].customTopic).toBe("banjir jakarta");
    const history = await request(app).get("/api/v1/history").set(owner);
    expect(history.body.data.items.map((s: { id: string }) => s.id)).toEqual([
      id,
    ]);
    const otherBookmarks = await request(app)
      .get("/api/v1/bookmarks")
      .set(other);
    expect(otherBookmarks.body.data.items).toEqual([]);
  });

  it("enforces exactly-one ownership and per-owner URL uniqueness", async () => {
    const { topic, digest, customDigest } = await seed();

    // A Story with both owners, or a Digest Story without a Topic, is refused.
    await expect(
      prisma.story.create({
        data: {
          digestId: digest.id,
          customDigestId: customDigest.id,
          title: "x",
          summary: "x",
          keyPoints: [],
          perspectiveComparison: [],
        },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.story.create({
        data: {
          digestId: digest.id,
          title: "x",
          summary: "x",
          keyPoints: [],
          perspectiveComparison: [],
        },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.story.create({
        data: {
          customDigestId: customDigest.id,
          topicId: topic.id,
          title: "x",
          summary: "x",
          keyPoints: [],
          perspectiveComparison: [],
        },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.sourceArticle.create({
        data: {
          sourceName: "Detik",
          canonicalUrl: "https://news.detik.com/orphan",
          title: "x",
          publishedAt: fixedNow,
        },
      }),
    ).rejects.toThrow();

    // The URL stays unique across Digest articles, and within one Custom Digest.
    const otherDigest = await prisma.digest.create({
      data: { digestDate: "2026-12-15" },
    });
    await expect(
      prisma.sourceArticle.create({
        data: {
          digestId: otherDigest.id,
          sourceName: "Detik",
          canonicalUrl: SHARED_URL,
          title: "x",
          publishedAt: fixedNow,
        },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.sourceArticle.create({
        data: {
          customDigestId: customDigest.id,
          sourceName: "Detik",
          canonicalUrl: SHARED_URL,
          title: "x",
          publishedAt: fixedNow,
        },
      }),
    ).rejects.toThrow();
  });

  it("deletes a Custom Digest's Stories, articles and attachments with it", async () => {
    const { customDigest, customStory, digestStory } = await seed();
    await prisma.bookmark.create({
      data: { userId: ownerId, storyId: customStory.id },
    });
    await prisma.readingHistory.create({
      data: { userId: ownerId, storyId: customStory.id },
    });
    await prisma.chatThread.create({
      data: {
        userId: ownerId,
        storyId: customStory.id,
        messages: { create: { role: "USER", content: "Apa dampaknya?" } },
      },
    });

    await prisma.customDigest.delete({ where: { id: customDigest.id } });

    expect(await prisma.story.findMany({ select: { id: true } })).toEqual([
      { id: digestStory.id },
    ]);
    expect(await prisma.sourceArticle.count()).toBe(1);
    expect(await prisma.bookmark.count()).toBe(0);
    expect(await prisma.readingHistory.count()).toBe(0);
    expect(await prisma.chatThread.count()).toBe(0);
    expect(await prisma.chatMessage.count()).toBe(0);
  });
});
