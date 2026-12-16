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

// Subjects (ADR-0017) widen Story and SourceArticle ownership to a third
// owner. Until the Subject routes ship, a Subject Story must stay out of
// every curated read (Digest, dates, search, Storylines, Topic filters) and
// out of the per-Story routes.

const testDatabaseUrl = getTestDatabaseUrl();
const userId = "11111111-1111-4111-8111-111111111111";
const fixedNow = new Date("2026-12-17T03:00:00.000Z");
const SHARED_URL = "https://news.detik.com/berita/ihsg-menguat";

const silentLogger: Logger = {
  info: () => {},
  warn: () => {},
  error: () => {},
};

const authVerifier: AuthVerifier = {
  async verifyToken(token: string): Promise<AuthVerifyResult> {
    if (token === "token-user") {
      return {
        ok: true,
        user: { id: userId, email: "user@example.com", displayName: "U" },
      };
    }
    return { ok: false, reason: "invalid" };
  },
};

describe("Subject ownership", () => {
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
      webSearcher: { search: async () => [] },
    });
  }

  async function seed() {
    const topic = await prisma.topic.findUniqueOrThrow({
      where: { slug: "ekonomi" },
    });
    await prisma.user.create({
      data: { id: userId, email: "user@example.com" },
    });
    const digest = await prisma.digest.create({
      data: { digestDate: "2026-12-17" },
    });
    const digestStory = await prisma.story.create({
      data: {
        digestId: digest.id,
        topicId: topic.id,
        title: "IHSG menguat di awal pekan",
        summary: "Ringkasan Digest",
        keyPoints: [],
        perspectiveComparison: [],
        sourceArticles: {
          create: {
            digestId: digest.id,
            sourceName: "Detik",
            canonicalUrl: SHARED_URL,
            title: "IHSG",
            publishedAt: fixedNow,
          },
        },
      },
    });
    const subject = await prisma.subject.create({
      data: {
        key: "ihsg",
        title: "IHSG",
        status: "READY",
        creatorId: userId,
        lastCollectedAt: fixedNow,
        lastOpenedAt: fixedNow,
      },
    });
    const subjectStory = await prisma.story.create({
      data: {
        subjectId: subject.id,
        title: "IHSG menguat versi Subject",
        summary: "Ringkasan Subject",
        keyPoints: [],
        perspectiveComparison: [],
        sourceArticles: {
          create: {
            subjectId: subject.id,
            sourceName: "Detik",
            canonicalUrl: SHARED_URL,
            title: "IHSG",
            publishedAt: fixedNow,
          },
        },
      },
    });
    return { topic, digest, digestStory, subject, subjectStory };
  }

  it("keeps Subject Stories out of the Digest, its dates, Topic filters and search", async () => {
    const { digestStory } = await seed();
    const app = buildApp();
    const ids = (res: request.Response) =>
      res.body.data.items.map((s: { id: string }) => s.id);

    const digestRes = await request(app).get("/api/v1/digest");
    expect(digestRes.status).toBe(200);
    expect(ids(digestRes)).toEqual([digestStory.id]);

    const topicRes = await request(app)
      .get("/api/v1/digest")
      .query({ topic: "ekonomi" });
    expect(ids(topicRes)).toEqual([digestStory.id]);

    const datesRes = await request(app).get("/api/v1/digest/dates");
    expect(datesRes.status).toBe(200);
    expect(JSON.stringify(datesRes.body)).toContain("2026-12-17");

    const searchRes = await request(app)
      .get("/api/v1/stories")
      .query({ q: "ihsg" })
      .set("Authorization", "Bearer token-user");
    expect(searchRes.status).toBe(200);
    expect(ids(searchRes)).toEqual([digestStory.id]);
  });

  it("hides a Subject Story from the per-Story routes for now", async () => {
    const { subjectStory } = await seed();
    const app = buildApp();
    const user = { Authorization: "Bearer token-user" };
    const id = subjectStory.id;

    const hidden = await Promise.all([
      request(app).get(`/api/v1/stories/${id}`),
      request(app).get(`/api/v1/stories/${id}`).set(user),
      request(app).get(`/api/v1/stories/${id}/timeline`),
      request(app).get(`/api/v1/stories/${id}/chat`).set(user),
      request(app).get(`/api/v1/stories/${id}/fact-check`),
      request(app).post(`/api/v1/bookmarks/${id}`).set(user),
    ]);
    for (const res of hidden) {
      expect(res.status).toBe(404);
    }
  });

  it("enforces exactly-one ownership and per-owner URL uniqueness", async () => {
    const { topic, digest, subject } = await seed();
    const customDigest = await prisma.customDigest.create({
      data: {
        userId,
        subject: "ihsg",
        dateWib: "2026-12-17",
        requestedAt: fixedNow,
        status: "READY",
        unitsCharged: 5,
        leaseExpiresAt: fixedNow,
        expiresAt: new Date("2027-01-16T03:00:00.000Z"),
      },
    });
    const story = {
      title: "x",
      summary: "x",
      keyPoints: [],
      perspectiveComparison: [],
    };

    // Two owners, or a Subject Story with a Topic, is refused.
    for (const data of [
      {
        ...story,
        digestId: digest.id,
        topicId: topic.id,
        subjectId: subject.id,
      },
      { ...story, customDigestId: customDigest.id, subjectId: subject.id },
      { ...story, subjectId: subject.id, topicId: topic.id },
    ]) {
      await expect(prisma.story.create({ data })).rejects.toThrow();
    }
    const article = {
      sourceName: "Detik",
      title: "x",
      publishedAt: fixedNow,
    };
    await expect(
      prisma.sourceArticle.create({
        data: {
          ...article,
          canonicalUrl: "https://news.detik.com/two-owners",
          digestId: digest.id,
          subjectId: subject.id,
        },
      }),
    ).rejects.toThrow();

    // Unique within one Subject; the same URL may sit in another Subject, a
    // Custom Digest and the Digest at once.
    await expect(
      prisma.sourceArticle.create({
        data: { ...article, canonicalUrl: SHARED_URL, subjectId: subject.id },
      }),
    ).rejects.toThrow();
    const otherSubject = await prisma.subject.create({
      data: { key: "saham", title: "Saham", lastOpenedAt: fixedNow },
    });
    await prisma.sourceArticle.create({
      data: {
        ...article,
        canonicalUrl: SHARED_URL,
        subjectId: otherSubject.id,
      },
    });
    await prisma.sourceArticle.create({
      data: {
        ...article,
        canonicalUrl: SHARED_URL,
        customDigestId: customDigest.id,
      },
    });

    // Still unique across Digest articles.
    const otherDigest = await prisma.digest.create({
      data: { digestDate: "2026-12-16" },
    });
    await expect(
      prisma.sourceArticle.create({
        data: {
          ...article,
          canonicalUrl: SHARED_URL,
          digestId: otherDigest.id,
        },
      }),
    ).rejects.toThrow();
  });

  it("deletes a Subject's Stories, articles and attachments with it", async () => {
    const { subject, subjectStory, digestStory } = await seed();
    await prisma.bookmark.create({
      data: { userId, storyId: subjectStory.id },
    });
    await prisma.readingHistory.create({
      data: { userId, storyId: subjectStory.id },
    });
    await prisma.chatThread.create({
      data: {
        userId,
        storyId: subjectStory.id,
        messages: { create: { role: "USER", content: "Kenapa naik?" } },
      },
    });
    await prisma.factCheck.create({
      data: {
        storyId: subjectStory.id,
        checkerId: userId,
        status: "PENDING",
        leaseExpiresAt: fixedNow,
        storyUpdatedAtChecked: fixedNow,
      },
    });

    await prisma.subject.delete({ where: { id: subject.id } });

    expect(await prisma.story.findMany({ select: { id: true } })).toEqual([
      { id: digestStory.id },
    ]);
    expect(await prisma.sourceArticle.count()).toBe(1);
    expect(await prisma.bookmark.count()).toBe(0);
    expect(await prisma.readingHistory.count()).toBe(0);
    expect(await prisma.chatThread.count()).toBe(0);
    expect(await prisma.chatMessage.count()).toBe(0);
    expect(await prisma.factCheck.count()).toBe(0);
  });

  it("keeps a Subject when its creator is deleted", async () => {
    const { subject } = await seed();

    await prisma.user.delete({ where: { id: userId } });

    const kept = await prisma.subject.findUniqueOrThrow({
      where: { id: subject.id },
    });
    expect(kept.creatorId).toBeNull();
    expect(await prisma.story.count({ where: { subjectId: subject.id } })).toBe(
      1,
    );
  });
});
