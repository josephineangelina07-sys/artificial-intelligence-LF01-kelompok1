import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createPrismaClient } from "../src/db/prisma.js";
import { seedCanonicalTopics } from "../src/db/seedTopics.js";
import type {
  FactCheckVerdict,
  PrismaClient,
} from "../src/generated/prisma/client.js";
import type { WebSearcher } from "../src/lib/factCheck/tavily.js";
import type { Logger } from "../src/lib/logger.js";
import {
  ensureTestDatabaseReady,
  getTestDatabaseUrl,
  resetDatabase,
} from "./helpers/db.js";

const testDatabaseUrl = getTestDatabaseUrl();
const fixedNow = new Date("2026-12-14T02:00:00.000Z");

const silentLogger: Logger = {
  info: () => {},
  warn: () => {},
  error: () => {},
};

const fakeWebSearcher: WebSearcher = { search: async () => [] };

describe("FactCheck verdict on Story cards and the Storyline link", () => {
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
      now: () => fixedNow,
      webSearcher: fakeWebSearcher,
    });
  }

  async function seedDigest(digestDate: string): Promise<string> {
    const digest = await prisma.digest.create({ data: { digestDate } });
    return digest.id;
  }

  async function seedStory(options: {
    digestId: string;
    title: string;
    previousStoryId?: string;
  }): Promise<string> {
    const topic = await prisma.topic.findUniqueOrThrow({
      where: { slug: "ekonomi" },
      select: { id: true },
    });
    const story = await prisma.story.create({
      data: {
        digestId: options.digestId,
        topicId: topic.id,
        title: options.title,
        summary: `Ringkasan ${options.title}`,
        keyPoints: [],
        perspectiveComparison: [],
        previousStoryId: options.previousStoryId ?? null,
      },
      select: { id: true },
    });
    return story.id;
  }

  async function seedCompletedFactCheck(
    storyId: string,
    verdict: FactCheckVerdict,
  ): Promise<void> {
    await prisma.factCheck.create({
      data: {
        storyId,
        status: "COMPLETED",
        leaseExpiresAt: fixedNow,
        storyUpdatedAtChecked: fixedNow,
        claim: "Klaim utama.",
        verdict,
        explanation: "Penjelasan.",
        completedAt: fixedNow,
      },
    });
  }

  async function seedPendingFactCheck(storyId: string): Promise<void> {
    await prisma.factCheck.create({
      data: {
        storyId,
        status: "PENDING",
        leaseExpiresAt: new Date(fixedNow.getTime() + 60_000),
        storyUpdatedAtChecked: fixedNow,
      },
    });
  }

  function verdictsById(
    items: { id: string; factCheckVerdict: unknown }[],
  ): Record<string, unknown> {
    return Object.fromEntries(items.map((i) => [i.id, i.factCheckVerdict]));
  }

  describe("factCheckVerdict on Story cards", () => {
    async function seedThreeCards() {
      const digestId = await seedDigest("2026-12-14");
      const checked = await seedStory({ digestId, title: "Inflasi Cek Satu" });
      const pending = await seedStory({ digestId, title: "Inflasi Cek Dua" });
      const unchecked = await seedStory({
        digestId,
        title: "Inflasi Cek Tiga",
      });
      await seedCompletedFactCheck(checked, "MISLEADING");
      await seedPendingFactCheck(pending);
      return { checked, pending, unchecked };
    }

    it("sets the verdict on digest cards from COMPLETED rows only", async () => {
      const { checked, pending, unchecked } = await seedThreeCards();

      const res = await request(buildApp()).get(
        "/api/v1/digest?date=2026-12-14",
      );

      expect(res.status).toBe(200);
      expect(verdictsById(res.body.data.items)).toEqual({
        [checked]: "MISLEADING",
        [pending]: null,
        [unchecked]: null,
      });
    });

    it("sets the verdict on search cards from COMPLETED rows only", async () => {
      const { checked, pending, unchecked } = await seedThreeCards();

      const res = await request(buildApp()).get("/api/v1/stories?q=inflasi");

      expect(res.status).toBe(200);
      expect(verdictsById(res.body.data.items)).toEqual({
        [checked]: "MISLEADING",
        [pending]: null,
        [unchecked]: null,
      });
    });
  });

  describe("previousStoryFactCheck on GET /stories/:id/fact-check", () => {
    const getFactCheck = (storyId: string) =>
      request(buildApp()).get(`/api/v1/stories/${storyId}/fact-check`);

    it("links the previous Story's COMPLETED verdict on a continuation without inheriting it", async () => {
      const previous = await seedStory({
        digestId: await seedDigest("2026-12-13"),
        title: "Kemarin",
      });
      const current = await seedStory({
        digestId: await seedDigest("2026-12-14"),
        title: "Hari ini",
        previousStoryId: previous,
      });
      await seedCompletedFactCheck(previous, "VERIFIED");

      const res = await getFactCheck(current);

      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        factCheck: null,
        pending: false,
        previousStoryFactCheck: { storyId: previous, verdict: "VERIFIED" },
      });
    });

    it("is null for a Story that starts a Storyline", async () => {
      const storyId = await seedStory({
        digestId: await seedDigest("2026-12-14"),
        title: "Awal",
      });
      await seedCompletedFactCheck(storyId, "VERIFIED");

      const res = await getFactCheck(storyId);

      expect(res.status).toBe(200);
      expect(res.body.data.previousStoryFactCheck).toBeNull();
      expect(res.body.data.factCheck.verdict).toBe("VERIFIED");
    });

    it("is null when the previous Story is unchecked or only PENDING", async () => {
      const uncheckedPrevious = await seedStory({
        digestId: await seedDigest("2026-12-12"),
        title: "Lusa",
      });
      const pendingPrevious = await seedStory({
        digestId: await seedDigest("2026-12-13"),
        title: "Kemarin",
        previousStoryId: uncheckedPrevious,
      });
      const current = await seedStory({
        digestId: await seedDigest("2026-12-14"),
        title: "Hari ini",
        previousStoryId: pendingPrevious,
      });
      await seedPendingFactCheck(pendingPrevious);

      const afterUnchecked = await getFactCheck(pendingPrevious);
      const afterPending = await getFactCheck(current);

      expect(afterUnchecked.body.data.previousStoryFactCheck).toBeNull();
      expect(afterPending.body.data.previousStoryFactCheck).toBeNull();
    });
  });
});
