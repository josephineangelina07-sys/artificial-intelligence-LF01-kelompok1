import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createPrismaClient } from "../src/db/prisma.js";
import { seedCanonicalTopics } from "../src/db/seedTopics.js";
import type {
  FactCheckAssessment,
  FactCheckConfidence,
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

describe("FactCheck summary on Story cards and the Storyline link", () => {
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
    assessment: FactCheckAssessment,
    confidence: FactCheckConfidence | null,
  ): Promise<void> {
    await prisma.factCheck.create({
      data: {
        storyId,
        status: "COMPLETED",
        leaseExpiresAt: fixedNow,
        storyUpdatedAtChecked: fixedNow,
        claim: "Klaim utama.",
        assessment,
        confidence,
        explanation: "Penjelasan.",
        completedAt: fixedNow,
      },
    });
  }

  /** A COMPLETED row written by the release before ADR-0014. */
  async function seedVerdictFactCheck(storyId: string): Promise<void> {
    await prisma.factCheck.create({
      data: {
        storyId,
        status: "COMPLETED",
        leaseExpiresAt: fixedNow,
        storyUpdatedAtChecked: fixedNow,
        claim: "Klaim lama.",
        verdict: "VERIFIED",
        explanation: "Penjelasan lama.",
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

  function summariesById(
    items: { id: string; factCheckSummary: unknown }[],
  ): Record<string, unknown> {
    return Object.fromEntries(items.map((i) => [i.id, i.factCheckSummary]));
  }

  describe("factCheckSummary on Story cards", () => {
    async function seedCards() {
      const digestId = await seedDigest("2026-12-14");
      const checked = await seedStory({ digestId, title: "Inflasi Cek Satu" });
      const unclear = await seedStory({ digestId, title: "Inflasi Cek Dua" });
      const pending = await seedStory({ digestId, title: "Inflasi Cek Tiga" });
      const unchecked = await seedStory({
        digestId,
        title: "Inflasi Cek Empat",
      });
      const legacy = await seedStory({ digestId, title: "Inflasi Cek Lima" });
      await seedCompletedFactCheck(checked, "CONTRADICTED", "MEDIUM");
      await seedCompletedFactCheck(unclear, "UNCLEAR", null);
      await seedPendingFactCheck(pending);
      await seedVerdictFactCheck(legacy);
      return { checked, unclear, pending, unchecked, legacy };
    }

    function expectedSummaries(ids: Awaited<ReturnType<typeof seedCards>>) {
      return {
        [ids.checked]: { assessment: "CONTRADICTED", confidence: "MEDIUM" },
        [ids.unclear]: { assessment: "UNCLEAR", confidence: null },
        [ids.pending]: null,
        [ids.unchecked]: null,
        [ids.legacy]: null,
      };
    }

    it("sets the summary on digest cards from COMPLETED rows with an Assessment only", async () => {
      const ids = await seedCards();

      const res = await request(buildApp()).get(
        "/api/v1/digest?date=2026-12-14",
      );

      expect(res.status).toBe(200);
      expect(summariesById(res.body.data.items)).toEqual(
        expectedSummaries(ids),
      );
      expect(res.body.data.items[0]).not.toHaveProperty("factCheckVerdict");
    });

    it("sets the summary on search cards from COMPLETED rows with an Assessment only", async () => {
      const ids = await seedCards();

      const res = await request(buildApp()).get("/api/v1/stories?q=inflasi");

      expect(res.status).toBe(200);
      expect(summariesById(res.body.data.items)).toEqual(
        expectedSummaries(ids),
      );
    });
  });

  describe("previousStoryFactCheck on GET /stories/:id/fact-check", () => {
    const getFactCheck = (storyId: string) =>
      request(buildApp()).get(`/api/v1/stories/${storyId}/fact-check`);

    it("links the previous Story's COMPLETED Assessment and Confidence on a continuation without inheriting them", async () => {
      const previous = await seedStory({
        digestId: await seedDigest("2026-12-13"),
        title: "Kemarin",
      });
      const current = await seedStory({
        digestId: await seedDigest("2026-12-14"),
        title: "Hari ini",
        previousStoryId: previous,
      });
      await seedCompletedFactCheck(previous, "SUPPORTED", "HIGH");

      const res = await getFactCheck(current);

      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        factCheck: null,
        pending: false,
      });
      expect(res.body.data.previousStoryFactCheck).toEqual({
        storyId: previous,
        assessment: "SUPPORTED",
        confidence: "HIGH",
      });
    });

    it("is null for a Story that starts a Storyline", async () => {
      const storyId = await seedStory({
        digestId: await seedDigest("2026-12-14"),
        title: "Awal",
      });
      await seedCompletedFactCheck(storyId, "DISPUTED", "LOW");

      const res = await getFactCheck(storyId);

      expect(res.status).toBe(200);
      expect(res.body.data.previousStoryFactCheck).toBeNull();
      expect(res.body.data.factCheck).toMatchObject({
        assessment: "DISPUTED",
        confidence: "LOW",
      });
    });

    it("carries a null Confidence for an UNCLEAR previous Story", async () => {
      const previous = await seedStory({
        digestId: await seedDigest("2026-12-13"),
        title: "Kemarin",
      });
      const current = await seedStory({
        digestId: await seedDigest("2026-12-14"),
        title: "Hari ini",
        previousStoryId: previous,
      });
      await seedCompletedFactCheck(previous, "UNCLEAR", null);

      const res = await getFactCheck(current);

      expect(res.body.data.previousStoryFactCheck).toEqual({
        storyId: previous,
        assessment: "UNCLEAR",
        confidence: null,
      });
    });

    it("is null when the previous Story only has a verdict row from the previous release", async () => {
      const previous = await seedStory({
        digestId: await seedDigest("2026-12-13"),
        title: "Kemarin",
      });
      const current = await seedStory({
        digestId: await seedDigest("2026-12-14"),
        title: "Hari ini",
        previousStoryId: previous,
      });
      await seedVerdictFactCheck(previous);

      const res = await getFactCheck(current);

      expect(res.body.data.previousStoryFactCheck).toBeNull();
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
