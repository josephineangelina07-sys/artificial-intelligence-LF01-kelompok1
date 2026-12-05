import dotenv from "dotenv";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createPrismaClient } from "../src/db/prisma.js";
import { seedCanonicalTopics } from "../src/db/seedTopics.js";
import type { PrismaClient } from "../src/generated/prisma/client.js";
import type { AuthVerifier, AuthVerifyResult } from "../src/lib/auth.js";
import type { Logger } from "../src/lib/logger.js";

dotenv.config({ path: ".env.test" });

const testDatabaseUrl = process.env["DATABASE_URL"];
if (!testDatabaseUrl || !testDatabaseUrl.endsWith("_test")) {
  throw new Error(
    `Refusing to run integration tests without a *_test DATABASE_URL (got: ${testDatabaseUrl ?? "undefined"})`,
  );
}

const silentLogger: Logger = {
  info: () => {},
  warn: () => {},
  error: () => {},
};

const userAId = "44444444-4444-4444-8444-444444444444";
const userBId = "55555555-5555-4555-8555-555555555555";

function createFakeAuthVerifier(): AuthVerifier {
  const tokens: Record<string, AuthVerifyResult> = {
    "token-a": {
      ok: true,
      user: { id: userAId, email: "a@example.com", displayName: "User A" },
    },
    "token-b": {
      ok: true,
      user: { id: userBId, email: "b@example.com", displayName: "User B" },
    },
  };
  return {
    async verifyToken(token: string): Promise<AuthVerifyResult> {
      return tokens[token] ?? { ok: false, reason: "invalid" };
    },
  };
}

async function resetDatabase(prisma: PrismaClient): Promise<void> {
  await prisma.bookmark.deleteMany();
  await prisma.readingHistory.deleteMany();
  await prisma.chatMessage.deleteMany();
  await prisma.chatThread.deleteMany();
  await prisma.sourceArticle.deleteMany();
  await prisma.story.deleteMany();
  await prisma.digest.deleteMany();
  await prisma.dailyQuota.deleteMany();
  await prisma.userTopic.deleteMany();
  await prisma.user.deleteMany();
  await prisma.topic.deleteMany();
}

describe("Bookmarks & ReadingHistory HTTP seam", () => {
  let prisma: PrismaClient;
  let clock: Date;

  beforeAll(() => {
    prisma = createPrismaClient(testDatabaseUrl);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await seedCanonicalTopics(prisma);
    clock = new Date("2026-12-03T10:00:00.000Z");
  });

  afterAll(async () => {
    await resetDatabase(prisma);
    await prisma.$disconnect();
  });

  function buildApp() {
    return createApp({
      prisma,
      logger: silentLogger,
      authVerifier: createFakeAuthVerifier(),
      now: () => clock,
    });
  }

  async function seedStories(): Promise<{
    ekonomiId: string;
    teknologiId: string;
    digestId: string;
  }> {
    const [ekonomi, teknologi] = await Promise.all([
      prisma.topic.findUniqueOrThrow({ where: { slug: "ekonomi" } }),
      prisma.topic.findUniqueOrThrow({ where: { slug: "teknologi" } }),
    ]);
    const digest = await prisma.digest.create({
      data: { digestDate: "2026-12-03" },
    });

    const makeStory = async (topicId: string, title: string, url: string) => {
      const story = await prisma.story.create({
        data: {
          digestId: digest.id,
          topicId,
          title,
          summary: `${title} ringkasan.`,
          keyPoints: ["Poin"],
          perspectiveComparison: [],
          sourceCount: 1,
        },
        select: { id: true },
      });
      await prisma.sourceArticle.create({
        data: {
          digestId: digest.id,
          storyId: story.id,
          sourceName: "Detik",
          canonicalUrl: url,
          title: `${title} sumber`,
          extractedText: "INTERNAL_TEXT",
          publishedAt: new Date("2026-12-03T09:00:00.000Z"),
        },
      });
      return story.id;
    };

    const ekonomiId = await makeStory(
      ekonomi.id,
      "BI Tahan Suku Bunga",
      "https://example.com/bookmarks/1",
    );
    const teknologiId = await makeStory(
      teknologi.id,
      "Pusat Data AI Baru",
      "https://example.com/bookmarks/2",
    );
    return { ekonomiId, teknologiId, digestId: digest.id };
  }

  describe("Bookmarks", () => {
    it("creates idempotently, lists, and deletes idempotently", async () => {
      const { ekonomiId } = await seedStories();
      const app = buildApp();
      const auth = { Authorization: "Bearer token-a" };

      const created = await request(app)
        .post(`/api/v1/bookmarks/${ekonomiId}`)
        .set(auth);
      expect(created.status).toBe(201);
      expect(created.body.data).toMatchObject({
        storyId: ekonomiId,
        isBookmarked: true,
      });

      const again = await request(app)
        .post(`/api/v1/bookmarks/${ekonomiId}`)
        .set(auth);
      expect(again.status).toBe(200);
      expect(again.body.data.bookmarkedAt).toBe(created.body.data.bookmarkedAt);

      const list = await request(app).get("/api/v1/bookmarks").set(auth);
      expect(list.status).toBe(200);
      expect(list.body.data.pagination).toEqual({
        page: 1,
        limit: 20,
        total: 1,
        totalPages: 1,
      });
      expect(list.body.data.items).toHaveLength(1);
      const item = list.body.data.items[0];
      expect(item).toMatchObject({
        id: ekonomiId,
        digestDate: "2026-12-03",
        title: "BI Tahan Suku Bunga",
        topic: { slug: "ekonomi" },
        sourceCount: 1,
        sourceNames: ["Detik"],
        isBookmarked: true,
      });
      expect(typeof item.bookmarkedAt).toBe("string");
      expect(JSON.stringify(list.body)).not.toContain("INTERNAL_TEXT");

      const removed = await request(app)
        .delete(`/api/v1/bookmarks/${ekonomiId}`)
        .set(auth);
      expect(removed.status).toBe(200);
      expect(removed.body.data).toEqual({ storyId: ekonomiId, removed: true });

      const removedAgain = await request(app)
        .delete(`/api/v1/bookmarks/${ekonomiId}`)
        .set(auth);
      expect(removedAgain.body.data).toEqual({
        storyId: ekonomiId,
        removed: false,
      });

      const empty = await request(app).get("/api/v1/bookmarks").set(auth);
      expect(empty.body.data.items).toEqual([]);
      expect(empty.body.data.pagination.totalPages).toBe(0);
    });

    it("never fails with 500 on concurrent duplicate POSTs", async () => {
      const { ekonomiId } = await seedStories();
      const app = buildApp();
      const responses = await Promise.all(
        Array.from({ length: 5 }, () =>
          request(app)
            .post(`/api/v1/bookmarks/${ekonomiId}`)
            .set("Authorization", "Bearer token-a"),
        ),
      );
      for (const res of responses) {
        expect([200, 201]).toContain(res.status);
      }
      expect(await prisma.bookmark.count()).toBe(1);
    });

    it("returns 404 for unknown stories and 401 without a token on every endpoint", async () => {
      await seedStories();
      const app = buildApp();
      const auth = { Authorization: "Bearer token-a" };

      const unknownPost = await request(app)
        .post("/api/v1/bookmarks/does-not-exist")
        .set(auth);
      expect(unknownPost.status).toBe(404);
      expect(unknownPost.body.error.code).toBe("NOT_FOUND");
      const unknownDelete = await request(app)
        .delete("/api/v1/bookmarks/does-not-exist")
        .set(auth);
      expect(unknownDelete.status).toBe(404);

      for (const res of [
        await request(app).get("/api/v1/bookmarks"),
        await request(app).post("/api/v1/bookmarks/x"),
        await request(app).delete("/api/v1/bookmarks/x"),
        await request(app).get("/api/v1/history"),
      ]) {
        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe("UNAUTHORIZED");
      }
    });

    it("filters by topic, paginates, validates query, and isolates users", async () => {
      const { ekonomiId, teknologiId } = await seedStories();
      const app = buildApp();
      const auth = { Authorization: "Bearer token-a" };

      await request(app).post(`/api/v1/bookmarks/${ekonomiId}`).set(auth);
      clock = new Date("2026-12-03T10:05:00.000Z");
      await request(app).post(`/api/v1/bookmarks/${teknologiId}`).set(auth);

      const filtered = await request(app)
        .get("/api/v1/bookmarks?topic=teknologi")
        .set(auth);
      expect(filtered.body.data.items.map((i: { id: string }) => i.id)).toEqual(
        [teknologiId],
      );

      const page2 = await request(app)
        .get("/api/v1/bookmarks?page=2&limit=1")
        .set(auth);
      expect(page2.body.data.pagination).toEqual({
        page: 2,
        limit: 1,
        total: 2,
        totalPages: 2,
      });
      expect(page2.body.data.items).toHaveLength(1);

      const invalid = await request(app)
        .get("/api/v1/bookmarks?topic=sains")
        .set(auth);
      expect(invalid.status).toBe(400);
      expect(invalid.body.error.code).toBe("VALIDATION_ERROR");

      const otherUser = await request(app)
        .get("/api/v1/bookmarks")
        .set("Authorization", "Bearer token-b");
      expect(otherUser.body.data.items).toEqual([]);
    });

    it("reflects bookmarks in Digest items for the signed-in user only", async () => {
      const { ekonomiId } = await seedStories();
      const app = buildApp();
      await request(app)
        .post(`/api/v1/bookmarks/${ekonomiId}`)
        .set("Authorization", "Bearer token-a");

      const signedIn = await request(app)
        .get("/api/v1/digest")
        .set("Authorization", "Bearer token-a");
      const flags = Object.fromEntries(
        signedIn.body.data.items.map(
          (i: { id: string; isBookmarked: boolean }) => [i.id, i.isBookmarked],
        ),
      );
      expect(flags[ekonomiId]).toBe(true);

      const guest = await request(app).get("/api/v1/digest");
      for (const item of guest.body.data.items) {
        expect(item.isBookmarked).toBe(false);
      }
    });
  });

  describe("Story detail and ReadingHistory", () => {
    it("records nothing for guests and returns isBookmarked: false", async () => {
      const { ekonomiId } = await seedStories();
      const app = buildApp();

      const res = await request(app).get(`/api/v1/stories/${ekonomiId}`);
      expect(res.status).toBe(200);
      expect(res.body.data.isBookmarked).toBe(false);
      expect(await prisma.readingHistory.count()).toBe(0);
    });

    it("records history for signed-in users, bumps lastReadAt on reopen, and reflects bookmark state", async () => {
      const { ekonomiId } = await seedStories();
      const app = buildApp();
      const auth = { Authorization: "Bearer token-a" };

      const first = await request(app)
        .get(`/api/v1/stories/${ekonomiId}`)
        .set(auth);
      expect(first.body.data.isBookmarked).toBe(false);

      const firstRow = await prisma.readingHistory.findUniqueOrThrow({
        where: { userId_storyId: { userId: userAId, storyId: ekonomiId } },
      });
      expect(firstRow.firstReadAt.toISOString()).toBe(
        "2026-12-03T10:00:00.000Z",
      );

      await request(app).post(`/api/v1/bookmarks/${ekonomiId}`).set(auth);
      clock = new Date("2026-12-03T12:00:00.000Z");

      const second = await request(app)
        .get(`/api/v1/stories/${ekonomiId}`)
        .set(auth);
      expect(second.body.data.isBookmarked).toBe(true);

      const rows = await prisma.readingHistory.findMany();
      expect(rows).toHaveLength(1);
      expect(rows[0]?.firstReadAt.toISOString()).toBe(
        "2026-12-03T10:00:00.000Z",
      );
      expect(rows[0]?.lastReadAt.toISOString()).toBe(
        "2026-12-03T12:00:00.000Z",
      );
    });

    it("lists history newest first with isBookmarked, and filters by WIB day across the 00:00 WIB boundary", async () => {
      const { ekonomiId, teknologiId } = await seedStories();
      const app = buildApp();
      const auth = { Authorization: "Bearer token-a" };

      // 16:59 UTC on Dec 3 = 23:59 WIB on Dec 3
      clock = new Date("2026-12-03T16:59:00.000Z");
      await request(app).get(`/api/v1/stories/${ekonomiId}`).set(auth);
      // 17:00 UTC on Dec 3 = 00:00 WIB on Dec 4
      clock = new Date("2026-12-03T17:00:00.000Z");
      await request(app).get(`/api/v1/stories/${teknologiId}`).set(auth);
      await request(app).post(`/api/v1/bookmarks/${teknologiId}`).set(auth);

      const all = await request(app).get("/api/v1/history").set(auth);
      expect(all.status).toBe(200);
      expect(
        all.body.data.items.map((i: { id: string; isBookmarked: boolean }) => [
          i.id,
          i.isBookmarked,
        ]),
      ).toEqual([
        [teknologiId, true],
        [ekonomiId, false],
      ]);
      expect(all.body.data.items[0].lastReadAt).toBe(
        "2026-12-03T17:00:00.000Z",
      );

      const dec3 = await request(app)
        .get("/api/v1/history?date=2026-12-03")
        .set(auth);
      expect(dec3.body.data.items.map((i: { id: string }) => i.id)).toEqual([
        ekonomiId,
      ]);

      const dec4 = await request(app)
        .get("/api/v1/history?date=2026-12-04")
        .set(auth);
      expect(dec4.body.data.items.map((i: { id: string }) => i.id)).toEqual([
        teknologiId,
      ]);

      const invalid = await request(app)
        .get("/api/v1/history?date=2026-13-01")
        .set(auth);
      expect(invalid.status).toBe(400);

      const otherUser = await request(app)
        .get("/api/v1/history")
        .set("Authorization", "Bearer token-b");
      expect(otherUser.body.data.items).toEqual([]);
    });

    it("removes Bookmark and ReadingHistory rows when their Story is deleted", async () => {
      const { ekonomiId } = await seedStories();
      const app = buildApp();
      const auth = { Authorization: "Bearer token-a" };

      await request(app).post(`/api/v1/bookmarks/${ekonomiId}`).set(auth);
      await request(app).get(`/api/v1/stories/${ekonomiId}`).set(auth);
      expect(await prisma.bookmark.count()).toBe(1);
      expect(await prisma.readingHistory.count()).toBe(1);

      await prisma.story.delete({ where: { id: ekonomiId } });

      expect(await prisma.bookmark.count()).toBe(0);
      expect(await prisma.readingHistory.count()).toBe(0);
    });
  });
});
