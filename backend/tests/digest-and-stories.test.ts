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

const testDatabaseUrl = getTestDatabaseUrl();

const silentLogger: Logger = {
  info: () => {},
  warn: () => {},
  error: () => {},
};

function createFakeAuthVerifier(
  tokens: Record<string, AuthVerifyResult>,
): AuthVerifier {
  return {
    async verifyToken(token: string): Promise<AuthVerifyResult> {
      return tokens[token] ?? { ok: false, reason: "invalid" };
    },
  };
}

describe("Daily Digest and Story Read HTTP seam", () => {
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

  async function getTopicId(slug: string): Promise<string> {
    const topic = await prisma.topic.findUniqueOrThrow({
      where: { slug },
      select: { id: true },
    });
    return topic.id;
  }

  describe("GET /api/v1/digest ordering and shape", () => {
    it("prioritizes sourceCount >= 2 before sourceCount < 2, ordered by updatedAt descending, without leaking extractedText", async () => {
      const ekonomiId = await getTopicId("ekonomi");
      const teknologiId = await getTopicId("teknologi");
      const secretText = "INTERNAL_EXTRACTED_TEXT_DIGEST_DO_NOT_LEAK";

      const digest = await prisma.digest.create({
        data: { digestDate: "2026-12-03" },
      });

      const multiTwoNewer = await prisma.story.create({
        data: {
          digestId: digest.id,
          topicId: ekonomiId,
          title: "Multi-2 Newer",
          summary: "Summary multi-2 newer",
          keyPoints: ["Poin A"],
          perspectiveComparison: [{ sourceName: "ANTARA", angle: "Sudut A" }],
          sourceCount: 2,
          updatedAt: new Date("2026-12-03T10:00:00.000Z"),
          sourceArticles: {
            create: [
              {
                digestId: digest.id,
                sourceName: "Detik",
                canonicalUrl: "https://news.detik.com/multi-2-a",
                title: "Detik Multi 2",
                extractedText: secretText,
                isExcerptOnly: false,
                publishedAt: new Date("2026-12-03T08:00:00.000Z"),
              },
              {
                digestId: digest.id,
                sourceName: "ANTARA",
                canonicalUrl: "https://www.antaranews.com/multi-2-b",
                title: "ANTARA Multi 2",
                extractedText: secretText,
                isExcerptOnly: true,
                publishedAt: new Date("2026-12-03T09:00:00.000Z"),
              },
            ],
          },
        },
      });

      const multiThreeOlder = await prisma.story.create({
        data: {
          digestId: digest.id,
          topicId: teknologiId,
          title: "Multi-3 Older",
          summary: "Summary multi-3 older",
          keyPoints: ["Poin B"],
          perspectiveComparison: [],
          sourceCount: 3,
          updatedAt: new Date("2026-12-03T09:00:00.000Z"),
          sourceArticles: {
            create: [
              {
                digestId: digest.id,
                sourceName: "CNN Indonesia",
                canonicalUrl: "https://www.cnnindonesia.com/multi-3-a",
                title: "CNN Multi 3",
                extractedText: secretText,
                isExcerptOnly: false,
                publishedAt: new Date("2026-12-03T07:00:00.000Z"),
              },
            ],
          },
        },
      });

      const singleNewest = await prisma.story.create({
        data: {
          digestId: digest.id,
          topicId: ekonomiId,
          title: "Single Newest",
          summary: "Summary single newest",
          keyPoints: ["Poin C"],
          perspectiveComparison: [],
          sourceCount: 1,
          updatedAt: new Date("2026-12-03T12:00:00.000Z"),
          sourceArticles: {
            create: [
              {
                digestId: digest.id,
                sourceName: "Detik",
                canonicalUrl: "https://news.detik.com/single-newest",
                title: "Detik Single Newest",
                extractedText: secretText,
                isExcerptOnly: false,
                publishedAt: new Date("2026-12-03T11:30:00.000Z"),
              },
            ],
          },
        },
      });

      const singleOlder = await prisma.story.create({
        data: {
          digestId: digest.id,
          topicId: teknologiId,
          title: "Single Older",
          summary: "Summary single older",
          keyPoints: ["Poin D"],
          perspectiveComparison: [],
          sourceCount: 1,
          updatedAt: new Date("2026-12-03T06:00:00.000Z"),
        },
      });

      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier: createFakeAuthVerifier({}),
        now: () => new Date("2026-12-03T10:00:00.000Z"),
      });

      const res = await request(app).get("/api/v1/digest");

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.error).toBeNull();
      expect(res.body.data.digestDate).toBe("2026-12-03");
      expect(res.body.data.updatedAt).toMatch(
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
      );
      expect(res.body.data.pagination).toEqual({
        page: 1,
        limit: 20,
        total: 4,
        totalPages: 1,
      });

      expect(
        res.body.data.items.map((item: { id: string }) => item.id),
      ).toEqual([
        multiTwoNewer.id,
        multiThreeOlder.id,
        singleNewest.id,
        singleOlder.id,
      ]);

      expect(res.body.data.items[0]).toEqual({
        id: multiTwoNewer.id,
        digestDate: "2026-12-03",
        title: "Multi-2 Newer",
        summary: "Summary multi-2 newer",
        whatsNew: null,
        continuesFrom: null,
        topic: {
          id: ekonomiId,
          slug: "ekonomi",
          name: "Ekonomi",
        },
        customTopic: null,
        subject: null,
        sourceCount: 2,
        sourceNames: ["ANTARA", "Detik"],
        imageUrl: null,
        isBookmarked: false,
        updatedAt: "2026-12-03T10:00:00.000Z",
        factCheckSummary: null,
      });
      expect(res.text).not.toContain(secretText);
    });
  });

  describe("GET /api/v1/digest WIB date resolution & fallback", () => {
    it("targets today WIB across UTC midnight rollover and falls back to latest digest when today is absent", async () => {
      const nasionalId = await getTopicId("nasional");

      const olderDigest = await prisma.digest.create({
        data: { digestDate: "2026-12-01" },
      });
      const latestDigest = await prisma.digest.create({
        data: { digestDate: "2026-12-03" },
      });

      await prisma.story.create({
        data: {
          digestId: olderDigest.id,
          topicId: nasionalId,
          title: "Dec 1 Story",
          summary: "Summary Dec 1",
          keyPoints: [],
          perspectiveComparison: [],
          sourceCount: 1,
        },
      });
      await prisma.story.create({
        data: {
          digestId: latestDigest.id,
          topicId: nasionalId,
          title: "Dec 3 Story",
          summary: "Summary Dec 3",
          keyPoints: [],
          perspectiveComparison: [],
          sourceCount: 1,
        },
      });

      // 2026-12-03T18:00:00.000Z === 2026-12-04 01:00 WIB (no Dec 4 digest yet -> fallback to Dec 3)
      const fallbackApp = createApp({
        prisma,
        logger: silentLogger,
        authVerifier: createFakeAuthVerifier({}),
        now: () => new Date("2026-12-03T18:00:00.000Z"),
      });

      const fallbackRes = await request(fallbackApp).get("/api/v1/digest");
      expect(fallbackRes.status).toBe(200);
      expect(fallbackRes.body.data.digestDate).toBe("2026-12-03");
      expect(fallbackRes.body.data.items).toHaveLength(1);
      expect(fallbackRes.body.data.items[0].title).toBe("Dec 3 Story");

      // Now create 2026-12-04 digest -> at 18:00 UTC (01:00 WIB on Dec 4), it must hit 2026-12-04
      const todayWibDigest = await prisma.digest.create({
        data: { digestDate: "2026-12-04" },
      });
      await prisma.story.create({
        data: {
          digestId: todayWibDigest.id,
          topicId: nasionalId,
          title: "Dec 4 Story",
          summary: "Summary Dec 4",
          keyPoints: [],
          perspectiveComparison: [],
          sourceCount: 1,
        },
      });

      const todayRes = await request(fallbackApp).get("/api/v1/digest");
      expect(todayRes.status).toBe(200);
      expect(todayRes.body.data.digestDate).toBe("2026-12-04");
      expect(todayRes.body.data.items).toHaveLength(1);
      expect(todayRes.body.data.items[0].title).toBe("Dec 4 Story");
    });

    it("returns empty items with null digestDate/updatedAt when no digest exists at all", async () => {
      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier: createFakeAuthVerifier({}),
        now: () => new Date("2026-12-03T10:00:00.000Z"),
      });

      const res = await request(app).get("/api/v1/digest");
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({
        digestDate: null,
        updatedAt: null,
        items: [],
        pagination: {
          page: 1,
          limit: 20,
          total: 0,
          totalPages: 0,
        },
      });
    });

    it("returns matching digest for explicit date and returns 200 empty items without fallback when explicit date is missing", async () => {
      const nasionalId = await getTopicId("nasional");
      const dec1Digest = await prisma.digest.create({
        data: { digestDate: "2026-12-01" },
      });
      await prisma.story.create({
        data: {
          digestId: dec1Digest.id,
          topicId: nasionalId,
          title: "Dec 1 Story",
          summary: "Summary Dec 1",
          keyPoints: [],
          perspectiveComparison: [],
          sourceCount: 1,
        },
      });

      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier: createFakeAuthVerifier({}),
        now: () => new Date("2026-12-03T10:00:00.000Z"),
      });

      const hitRes = await request(app).get("/api/v1/digest?date=2026-12-01");
      expect(hitRes.status).toBe(200);
      expect(hitRes.body.data.digestDate).toBe("2026-12-01");
      expect(hitRes.body.data.items).toHaveLength(1);

      const missRes = await request(app).get("/api/v1/digest?date=2026-12-02");
      expect(missRes.status).toBe(200);
      expect(missRes.body.data).toEqual({
        digestDate: "2026-12-02",
        updatedAt: null,
        items: [],
        pagination: {
          page: 1,
          limit: 20,
          total: 0,
          totalPages: 0,
        },
      });
    });
  });

  describe("GET /api/v1/digest topic filtering & personalized fallback", () => {
    const userWithTopicsId = "11111111-1111-4111-8111-111111111111";
    const userNoTopicsId = "22222222-2222-4222-8222-222222222222";

    async function seedThreeTopicStories() {
      const ekonomiId = await getTopicId("ekonomi");
      const teknologiId = await getTopicId("teknologi");
      const olahragaId = await getTopicId("olahraga");

      const digest = await prisma.digest.create({
        data: { digestDate: "2026-12-03" },
      });

      const ekonomiStory = await prisma.story.create({
        data: {
          digestId: digest.id,
          topicId: ekonomiId,
          title: "Ekonomi Story",
          summary: "Summary ekonomi",
          keyPoints: [],
          perspectiveComparison: [],
          sourceCount: 2,
          updatedAt: new Date("2026-12-03T10:00:00.000Z"),
        },
      });
      const teknologiStory = await prisma.story.create({
        data: {
          digestId: digest.id,
          topicId: teknologiId,
          title: "Teknologi Story",
          summary: "Summary teknologi",
          keyPoints: [],
          perspectiveComparison: [],
          sourceCount: 1,
          updatedAt: new Date("2026-12-03T11:00:00.000Z"),
        },
      });
      const olahragaStory = await prisma.story.create({
        data: {
          digestId: digest.id,
          topicId: olahragaId,
          title: "Olahraga Story",
          summary: "Summary olahraga",
          keyPoints: [],
          perspectiveComparison: [],
          sourceCount: 2,
          updatedAt: new Date("2026-12-03T09:00:00.000Z"),
        },
      });

      return {
        ekonomiId,
        teknologiId,
        olahragaId,
        ekonomiStory,
        teknologiStory,
        olahragaStory,
      };
    }

    it("filters by explicit topic slug and lets explicit topic override personalized=true", async () => {
      const { ekonomiId, teknologiId } = await seedThreeTopicStories();
      await prisma.user.create({
        data: { id: userWithTopicsId, email: "prefs@example.com" },
      });
      await prisma.userTopic.createMany({
        data: [
          { userId: userWithTopicsId, topicId: ekonomiId },
          { userId: userWithTopicsId, topicId: teknologiId },
        ],
      });

      const authVerifier = createFakeAuthVerifier({
        "token-with-topics": {
          ok: true,
          user: {
            id: userWithTopicsId,
            email: "prefs@example.com",
            displayName: null,
          },
        },
      });

      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier,
        now: () => new Date("2026-12-03T10:00:00.000Z"),
      });

      const topicRes = await request(app).get("/api/v1/digest?topic=ekonomi");
      expect(topicRes.status).toBe(200);
      expect(
        topicRes.body.data.items.map((i: { title: string }) => i.title),
      ).toEqual(["Ekonomi Story"]);

      const overrideRes = await request(app)
        .get("/api/v1/digest?topic=olahraga&personalized=true")
        .set("Authorization", "Bearer token-with-topics");
      expect(overrideRes.status).toBe(200);
      expect(
        overrideRes.body.data.items.map((i: { title: string }) => i.title),
      ).toEqual(["Olahraga Story"]);
    });

    it("filters to user's saved topics when personalized=true, and falls back to all topics for guests, unset preferences, or personalized=false", async () => {
      const { ekonomiId, teknologiId } = await seedThreeTopicStories();
      await prisma.user.createMany({
        data: [
          { id: userWithTopicsId, email: "prefs@example.com" },
          { id: userNoTopicsId, email: "noprefs@example.com" },
        ],
      });
      await prisma.userTopic.createMany({
        data: [
          { userId: userWithTopicsId, topicId: ekonomiId },
          { userId: userWithTopicsId, topicId: teknologiId },
        ],
      });

      const authVerifier = createFakeAuthVerifier({
        "token-with-topics": {
          ok: true,
          user: {
            id: userWithTopicsId,
            email: "prefs@example.com",
            displayName: null,
          },
        },
        "token-no-topics": {
          ok: true,
          user: {
            id: userNoTopicsId,
            email: "noprefs@example.com",
            displayName: null,
          },
        },
        "expired-token": { ok: false, reason: "expired" },
        "invalid-token": { ok: false, reason: "invalid" },
      });

      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier,
        now: () => new Date("2026-12-03T10:00:00.000Z"),
      });

      // Authenticated user with saved topics + personalized=true -> only saved topics
      const personalizedRes = await request(app)
        .get("/api/v1/digest?personalized=true")
        .set("Authorization", "Bearer token-with-topics");
      expect(personalizedRes.status).toBe(200);
      expect(
        personalizedRes.body.data.items.map((i: { title: string }) => i.title),
      ).toEqual(["Ekonomi Story", "Teknologi Story"]);

      // Authenticated user with 0 saved topics + personalized=true -> all topics
      const emptyPrefsRes = await request(app)
        .get("/api/v1/digest?personalized=true")
        .set("Authorization", "Bearer token-no-topics");
      expect(emptyPrefsRes.status).toBe(200);
      expect(emptyPrefsRes.body.data.items).toHaveLength(3);

      // Guest + personalized=true -> 200 all topics (never 401)
      const guestRes = await request(app).get(
        "/api/v1/digest?personalized=true",
      );
      expect(guestRes.status).toBe(200);
      expect(guestRes.body.data.items).toHaveLength(3);

      // Authenticated user with saved topics + personalized=false -> all topics
      const nonPersonalizedRes = await request(app)
        .get("/api/v1/digest?personalized=false")
        .set("Authorization", "Bearer token-with-topics");
      expect(nonPersonalizedRes.status).toBe(200);
      expect(nonPersonalizedRes.body.data.items).toHaveLength(3);

      // Invalid/expired Bearer tokens still fail with 401
      const invalidTokenRes = await request(app)
        .get("/api/v1/digest")
        .set("Authorization", "Bearer invalid-token");
      expect(invalidTokenRes.status).toBe(401);
      expect(invalidTokenRes.body.error.code).toBe("UNAUTHORIZED");

      const expiredTokenRes = await request(app)
        .get("/api/v1/digest")
        .set("Authorization", "Bearer expired-token");
      expect(expiredTokenRes.status).toBe(401);
      expect(expiredTokenRes.body.error.code).toBe("TOKEN_EXPIRED");
    });
  });

  describe("GET /api/v1/digest pagination bounds & query validation", () => {
    it("paginates cleanly across sourceCount >= 2 and sourceCount < 2 buckets and caps limit at 30", async () => {
      const nasionalId = await getTopicId("nasional");
      const digest = await prisma.digest.create({
        data: { digestDate: "2026-12-03" },
      });

      const baseTime = Date.UTC(2026, 11, 3, 12, 0, 0);
      await prisma.story.createMany({
        data: Array.from({ length: 35 }, (_, idx) => ({
          digestId: digest.id,
          topicId: nasionalId,
          title: idx < 5 ? `Multi-${idx}` : `Single-${idx}`,
          summary: `Summary ${idx}`,
          keyPoints: [],
          perspectiveComparison: [],
          sourceCount: idx < 5 ? 2 : 1,
          updatedAt: new Date(baseTime - idx * 60_000),
        })),
      });

      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier: createFakeAuthVerifier({}),
        now: () => new Date("2026-12-03T10:00:00.000Z"),
      });

      // Page 2 with limit=3 straddles multi bucket (items 0..4) and single bucket (items 5..34)
      const straddleRes = await request(app).get(
        "/api/v1/digest?page=2&limit=3",
      );
      expect(straddleRes.status).toBe(200);
      expect(straddleRes.body.data.pagination).toEqual({
        page: 2,
        limit: 3,
        total: 35,
        totalPages: 12,
      });
      expect(
        straddleRes.body.data.items.map((i: { title: string }) => i.title),
      ).toEqual(["Multi-3", "Multi-4", "Single-5"]);

      // limit=100 is capped at 30
      const cappedRes = await request(app).get(
        "/api/v1/digest?page=1&limit=100",
      );
      expect(cappedRes.status).toBe(200);
      expect(cappedRes.body.data.pagination).toEqual({
        page: 1,
        limit: 30,
        total: 35,
        totalPages: 2,
      });
      expect(cappedRes.body.data.items).toHaveLength(30);

      // Page past totalPages returns empty items with accurate totals
      const beyondRes = await request(app).get(
        "/api/v1/digest?page=5&limit=30",
      );
      expect(beyondRes.status).toBe(200);
      expect(beyondRes.body.data.items).toEqual([]);
      expect(beyondRes.body.data.pagination).toEqual({
        page: 5,
        limit: 30,
        total: 35,
        totalPages: 2,
      });
    });

    it("rejects invalid date, topic, personalized, page, and limit with 400 VALIDATION_ERROR", async () => {
      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier: createFakeAuthVerifier({}),
      });

      const invalidQueries = [
        "date=2026-02-30",
        "date=not-a-date",
        "topic=crypto",
        "personalized=yes",
        "page=0",
        "page=-1",
        "page=1.5",
        "limit=0",
        "limit=abc",
      ];

      for (const qs of invalidQueries) {
        const res = await request(app).get(`/api/v1/digest?${qs}`);
        expect(res.status, `Expected 400 for ?${qs}`).toBe(400);
        expect(res.body.success).toBe(false);
        expect(res.body.data).toBeNull();
        expect(res.body.error.code).toBe("VALIDATION_ERROR");
      }
    });
  });

  describe("GET /api/v1/stories/:id", () => {
    it("returns full Story details with attributed sourceArticles, isBookmarked: false, and never leaks extractedText", async () => {
      const ekonomiId = await getTopicId("ekonomi");
      const secretText = "CONFIDENTIAL_ARTICLE_BODY_MUST_NOT_BE_SERIALIZED";

      const digest = await prisma.digest.create({
        data: { digestDate: "2026-12-03" },
      });

      const story = await prisma.story.create({
        data: {
          digestId: digest.id,
          topicId: ekonomiId,
          title: "Rupiah Menguat",
          summary: "Nilai tukar rupiah menguat terhadap dolar AS.",
          keyPoints: ["Menguat 0,5%", "Didukung arus modal masuk"],
          perspectiveComparison: [
            { sourceName: "ANTARA", angle: "Fokus pada data BI" },
            { sourceName: "Detik", angle: "Fokus pada sentimen pasar" },
          ],
          sourceCount: 2,
          updatedAt: new Date("2026-12-03T11:00:00.000Z"),
        },
      });

      const articleOlder = await prisma.sourceArticle.create({
        data: {
          digestId: digest.id,
          storyId: story.id,
          sourceName: "Detik",
          canonicalUrl: "https://finance.detik.com/rupiah-1",
          title: "Detik: Rupiah Menguat",
          extractedText: secretText,
          isExcerptOnly: false,
          publishedAt: new Date("2026-12-03T09:00:00.000Z"),
        },
      });

      const articleNewer = await prisma.sourceArticle.create({
        data: {
          digestId: digest.id,
          storyId: story.id,
          sourceName: "ANTARA",
          canonicalUrl: "https://www.antaranews.com/rupiah-2",
          title: "ANTARA: Rupiah Menguat",
          extractedText: secretText,
          isExcerptOnly: true,
          publishedAt: new Date("2026-12-03T10:30:00.000Z"),
        },
      });

      const userId = "33333333-3333-4333-8333-333333333333";
      const authVerifier = createFakeAuthVerifier({
        "token-reader": {
          ok: true,
          user: {
            id: userId,
            email: "reader@example.com",
            displayName: "Reader",
          },
        },
      });

      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier,
      });

      const guestRes = await request(app).get(`/api/v1/stories/${story.id}`);
      expect(guestRes.status).toBe(200);
      expect(guestRes.body.success).toBe(true);
      expect(guestRes.body.error).toBeNull();
      expect(guestRes.body.data).toEqual({
        id: story.id,
        digestDate: "2026-12-03",
        title: "Rupiah Menguat",
        summary: "Nilai tukar rupiah menguat terhadap dolar AS.",
        keyPoints: ["Menguat 0,5%", "Didukung arus modal masuk"],
        brief: null,
        perspectiveComparison: [
          { sourceName: "ANTARA", angle: "Fokus pada data BI" },
          { sourceName: "Detik", angle: "Fokus pada sentimen pasar" },
        ],
        whatsNew: null,
        previousStory: null,
        nextStory: null,
        topic: {
          id: ekonomiId,
          slug: "ekonomi",
          name: "Ekonomi",
        },
        customTopic: null,
        subject: null,
        sourceCount: 2,
        imageUrl: null,
        sourceArticles: [
          {
            id: articleNewer.id,
            sourceName: "ANTARA",
            title: "ANTARA: Rupiah Menguat",
            url: "https://www.antaranews.com/rupiah-2",
            imageUrl: null,
            isExcerptOnly: true,
            publishedAt: "2026-12-03T10:30:00.000Z",
          },
          {
            id: articleOlder.id,
            sourceName: "Detik",
            title: "Detik: Rupiah Menguat",
            url: "https://finance.detik.com/rupiah-1",
            imageUrl: null,
            isExcerptOnly: false,
            publishedAt: "2026-12-03T09:00:00.000Z",
          },
        ],
        isBookmarked: false,
        updatedAt: "2026-12-03T11:00:00.000Z",
      });

      for (const sa of guestRes.body.data.sourceArticles) {
        expect("extractedText" in sa).toBe(false);
      }
      expect(guestRes.text).not.toContain(secretText);

      // Authenticated read also succeeds without persisting reading history
      const authRes = await request(app)
        .get(`/api/v1/stories/${story.id}`)
        .set("Authorization", "Bearer token-reader");
      expect(authRes.status).toBe(200);
      expect(authRes.body.data.id).toBe(story.id);
      expect(authRes.text).not.toContain(secretText);
    });

    it("returns 404 NOT_FOUND for unknown story ID", async () => {
      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier: createFakeAuthVerifier({}),
      });

      const res = await request(app).get(
        "/api/v1/stories/00000000-0000-4000-8000-000000000000",
      );
      expect(res.status).toBe(404);
      expect(res.body).toEqual({
        success: false,
        data: null,
        error: {
          code: "NOT_FOUND",
          message: "Story not found",
        },
      });
    });

    it("resolves story imageUrl from the first SourceArticle that has one across digest and detail", async () => {
      const ekonomiId = await getTopicId("ekonomi");
      const digest = await prisma.digest.create({
        data: { digestDate: "2026-12-03" },
      });

      const story = await prisma.story.create({
        data: {
          digestId: digest.id,
          topicId: ekonomiId,
          title: "Cerita Bergambar",
          summary: "Ringkasan berita bergambar",
          keyPoints: ["Poin"],
          perspectiveComparison: [],
          sourceCount: 2,
          sourceArticles: {
            create: [
              {
                digestId: digest.id,
                sourceName: "ANTARA",
                canonicalUrl: "https://www.antaranews.com/no-img",
                title: "Tanpa Gambar",
                imageUrl: null,
                isExcerptOnly: false,
                publishedAt: new Date("2026-12-03T11:00:00.000Z"),
              },
              {
                digestId: digest.id,
                sourceName: "Detik",
                canonicalUrl: "https://finance.detik.com/with-img",
                title: "Dengan Gambar",
                imageUrl:
                  "https://akcdn.detik.net.id/visual/2026/12/03/story-photo.jpg",
                isExcerptOnly: false,
                publishedAt: new Date("2026-12-03T10:00:00.000Z"),
              },
            ],
          },
        },
      });

      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier: createFakeAuthVerifier({}),
        now: () => new Date("2026-12-03T12:00:00.000Z"),
      });

      const digestRes = await request(app).get("/api/v1/digest");
      expect(digestRes.status).toBe(200);
      expect(digestRes.body.data.items[0].imageUrl).toBe(
        "https://akcdn.detik.net.id/visual/2026/12/03/story-photo.jpg",
      );

      const detailRes = await request(app).get(`/api/v1/stories/${story.id}`);
      expect(detailRes.status).toBe(200);
      expect(detailRes.body.data.imageUrl).toBe(
        "https://akcdn.detik.net.id/visual/2026/12/03/story-photo.jpg",
      );
      expect(
        detailRes.body.data.sourceArticles.map(
          (a: { imageUrl: string | null }) => a.imageUrl,
        ),
      ).toEqual([
        null,
        "https://akcdn.detik.net.id/visual/2026/12/03/story-photo.jpg",
      ]);
    });

    it("returns structured brief on Story detail while omitting brief from Digest cards", async () => {
      const ekonomiId = await getTopicId("ekonomi");
      const digest = await prisma.digest.create({
        data: { digestDate: "2026-12-03" },
      });

      const story = await prisma.story.create({
        data: {
          digestId: digest.id,
          topicId: ekonomiId,
          title: "Tarif Listrik Tetap Stabil",
          summary: "Pemerintah menahan tarif listrik hingga kuartal depan.",
          keyPoints: ["Tarif rumah tangga tetap: Berlaku untuk 13 golongan."],
          brief: {
            highlights: [
              {
                heading: "Tarif rumah tangga tetap",
                body: "Sebanyak 13 golongan pelanggan nonsubsidi tidak mengalami kenaikan tarif.",
              },
            ],
            whyItMatters:
              "Menjaga daya beli rumah tangga menjelang periode libur akhir tahun.",
            suggestedQuestions: [
              "Golongan mana saja yang tarifnya tidak berubah?",
            ],
          },
          perspectiveComparison: [],
          sourceCount: 1,
        },
      });

      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier: createFakeAuthVerifier({}),
        now: () => new Date("2026-12-03T12:00:00.000Z"),
      });

      const digestRes = await request(app).get("/api/v1/digest");
      expect(digestRes.status).toBe(200);
      expect(digestRes.body.data.items[0].brief).toBeUndefined();

      const detailRes = await request(app).get(`/api/v1/stories/${story.id}`);
      expect(detailRes.status).toBe(200);
      expect(detailRes.body.data.brief).toEqual({
        highlights: [
          {
            heading: "Tarif rumah tangga tetap",
            body: "Sebanyak 13 golongan pelanggan nonsubsidi tidak mengalami kenaikan tarif.",
          },
        ],
        whyItMatters:
          "Menjaga daya beli rumah tangga menjelang periode libur akhir tahun.",
        suggestedQuestions: ["Golongan mana saja yang tarifnya tidak berubah?"],
      });
    });
  });
});
