import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createPrismaClient } from "../src/db/prisma.js";
import { seedCanonicalTopics } from "../src/db/seedTopics.js";
import type { PrismaClient } from "../src/generated/prisma/client.js";
import type { AuthVerifier, AuthVerifyResult } from "../src/lib/auth.js";
import type { StoryChatStreamInput } from "../src/lib/chat/openrouter.js";
import type { FactChecker } from "../src/lib/factCheck/openrouter.js";
import type { StanceLabeller } from "../src/lib/factCheck/stanceLabeller.js";
import type { WebSearcher } from "../src/lib/factCheck/tavily.js";
import type { Logger } from "../src/lib/logger.js";
import {
  ensureTestDatabaseReady,
  getTestDatabaseUrl,
  resetDatabase,
} from "./helpers/db.js";

// Subjects (ADR-0017) widen Story and SourceArticle ownership to a third
// owner. A Subject Story is a public Story: every per-Story route works on it
// for Guests and Users as on a Digest Story, while the Digest, its dates,
// Storyline timelines and Topic queries stay curated.

const testDatabaseUrl = getTestDatabaseUrl();
const userId = "11111111-1111-4111-8111-111111111111";
const fixedNow = new Date("2026-12-17T03:00:00.000Z");
// 2026-12-16 18:30 UTC is 2026-12-17 01:30 WIB.
const subjectStoryUpdatedAt = new Date("2026-12-16T18:30:00.000Z");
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

const fakeWebSearcher: WebSearcher = {
  search: async (_query, options) =>
    options.includeDomains
      ? []
      : [
          {
            title: "IHSG ditutup menguat",
            url: "https://www.blog1.org/ihsg",
            snippet: "IHSG menguat",
            siteName: "blog1.org",
          },
        ],
};

const fakeFactChecker: FactChecker = {
  stateClaim: async () => ({
    claim: "IHSG menguat",
    query: "ihsg menguat",
    model: "fake-model",
    usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
  }),
  explain: async () => ({
    explanation: "Sumber independen melaporkan hal yang sama. [1]",
    model: "fake-explainer",
    usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
  }),
};

const fakeStanceLabeller: StanceLabeller = {
  label: async ({ sources }) => ({
    stances: sources.map(() => "SUPPORTS" as const),
    model: "fake-labeller",
    usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
  }),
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

  function buildApp(chatInputs: StoryChatStreamInput[] = []) {
    return createApp({
      prisma,
      logger: silentLogger,
      authVerifier,
      now: () => fixedNow,
      webSearcher: fakeWebSearcher,
      factChecker: fakeFactChecker,
      stanceLabeller: fakeStanceLabeller,
      storyChatAgent: {
        async *streamReply(input) {
          chatInputs.push(input);
          yield { type: "delta", text: "IHSG naik karena aliran dana asing." };
        },
      },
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
        keyPoints: ["Asing masuk"],
        perspectiveComparison: [],
        sourceCount: 1,
        updatedAt: subjectStoryUpdatedAt,
        sourceArticles: {
          create: {
            subjectId: subject.id,
            sourceName: "Detik",
            canonicalUrl: SHARED_URL,
            title: "IHSG",
            extractedText: "IHSG menguat 1 persen.",
            publishedAt: fixedNow,
          },
        },
      },
    });
    return { topic, digest, digestStory, subject, subjectStory };
  }

  it("keeps Subject Stories out of the Digest, its dates, Topic filters and Storyline timelines", async () => {
    const { digestStory, subjectStory } = await seed();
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

    const topicSearchRes = await request(app)
      .get("/api/v1/stories")
      .query({ q: "ihsg", topic: "ekonomi" });
    expect(ids(topicSearchRes)).toEqual([digestStory.id]);

    const timelineRes = await request(app).get(
      `/api/v1/stories/${digestStory.id}/timeline`,
    );
    expect(timelineRes.status).toBe(200);
    expect(
      timelineRes.body.data.map((entry: { id: string }) => entry.id),
    ).toEqual([digestStory.id]);

    // Bookmarks filtered by Topic stay curated too.
    await prisma.bookmark.createMany({
      data: [
        { userId, storyId: digestStory.id },
        { userId, storyId: subjectStory.id },
      ],
    });
    const bookmarkTopicRes = await request(app)
      .get("/api/v1/bookmarks")
      .query({ topic: "ekonomi" })
      .set("Authorization", "Bearer token-user");
    expect(bookmarkTopicRes.status).toBe(200);
    expect(ids(bookmarkTopicRes)).toEqual([digestStory.id]);
  });

  it("lets a Guest read a Subject Story labelled with its Subject", async () => {
    const { subject, subjectStory } = await seed();
    const app = buildApp();
    const id = subjectStory.id;

    const detailRes = await request(app).get(`/api/v1/stories/${id}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data).toMatchObject({
      id,
      digestDate: "2026-12-17",
      title: "IHSG menguat versi Subject",
      topic: null,
      customTopic: null,
      subject: { id: subject.id, title: "IHSG" },
      previousStory: null,
      nextStory: null,
      isBookmarked: false,
    });
    expect(JSON.stringify(detailRes.body)).not.toContain(
      "IHSG menguat 1 persen.",
    );
    expect(JSON.stringify(detailRes.body)).not.toContain(userId);

    // A Subject Story has no Storyline: its timeline is the Story alone.
    const timelineRes = await request(app).get(
      `/api/v1/stories/${id}/timeline`,
    );
    expect(timelineRes.status).toBe(200);
    expect(timelineRes.body.data).toEqual([
      {
        id,
        digestDate: "2026-12-17",
        title: "IHSG menguat versi Subject",
        whatsNew: null,
        sourceCount: 1,
        isCurrent: true,
        isRead: false,
      },
    ]);

    const factCheckRes = await request(app).get(
      `/api/v1/stories/${id}/fact-check`,
    );
    expect(factCheckRes.status).toBe(200);
    expect(factCheckRes.body.data.factCheck).toBeNull();
  });

  it("lets a User chat about, bookmark, read and fact-check a Subject Story", async () => {
    const { subject, subjectStory } = await seed();
    const chatInputs: StoryChatStreamInput[] = [];
    const app = buildApp(chatInputs);
    const user = { Authorization: "Bearer token-user" };
    const id = subjectStory.id;

    const detailRes = await request(app).get(`/api/v1/stories/${id}`).set(user);
    expect(detailRes.status).toBe(200);

    const historyRes = await request(app).get("/api/v1/history").set(user);
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.data.items).toEqual([
      expect.objectContaining({
        id,
        digestDate: "2026-12-17",
        topic: null,
        subject: { id: subject.id, title: "IHSG" },
      }),
    ]);

    const bookmarkRes = await request(app)
      .post(`/api/v1/bookmarks/${id}`)
      .set(user);
    expect(bookmarkRes.status).toBeLessThan(300);
    const bookmarksRes = await request(app).get("/api/v1/bookmarks").set(user);
    expect(bookmarksRes.body.data.items).toEqual([
      expect.objectContaining({
        id,
        isBookmarked: true,
        subject: { id: subject.id, title: "IHSG" },
      }),
    ]);

    const threadRes = await request(app)
      .get(`/api/v1/stories/${id}/chat`)
      .set(user);
    expect(threadRes.status).toBe(200);
    expect(threadRes.body.data.messages).toEqual([]);

    const chatRes = await request(app)
      .post(`/api/v1/stories/${id}/chat/messages`)
      .set(user)
      .send({ content: "Kenapa IHSG naik?" })
      .buffer(true);
    expect(chatRes.status).toBe(200);
    expect(chatRes.text).toContain("aliran dana asing");
    expect(chatInputs).toHaveLength(1);
    expect(chatInputs[0].story).toMatchObject({
      id,
      digestDate: "2026-12-17",
      topicName: "IHSG",
      title: "IHSG menguat versi Subject",
    });

    const factCheckRes = await request(app)
      .post(`/api/v1/stories/${id}/fact-check`)
      .set(user);
    expect(factCheckRes.status).toBe(201);
    expect(factCheckRes.body.data.factCheck).toMatchObject({
      storyId: id,
      assessment: expect.any(String),
    });
    // Shared and credited (ADR-0013): a Guest sees the same result.
    const sharedRes = await request(app).get(
      `/api/v1/stories/${id}/fact-check`,
    );
    expect(sharedRes.body.data.factCheck).toMatchObject({
      id: factCheckRes.body.data.factCheck.id,
      checker: factCheckRes.body.data.factCheck.checker,
    });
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
