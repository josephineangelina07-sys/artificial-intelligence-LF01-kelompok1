import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createPrismaClient } from "../src/db/prisma.js";
import { seedCanonicalTopics } from "../src/db/seedTopics.js";
import type { PrismaClient } from "../src/generated/prisma/client.js";
import type { AuthVerifier, AuthVerifyResult } from "../src/lib/auth.js";
import type { WebSearcher } from "../src/lib/factCheck/tavily.js";
import type { Logger } from "../src/lib/logger.js";
import type { SubjectClassifier } from "../src/lib/subjects/keywordGuard.js";
import { DEFAULT_SUBJECT_CONFIG } from "../src/lib/subjects/config.js";
import {
  ensureTestDatabaseReady,
  getTestDatabaseUrl,
  resetDatabase,
} from "./helpers/db.js";

// Story search (ADR-0017) also finds Subject Stories and Subjects, and tells
// the page whether a new Subject can be created, so it needs one request.

const testDatabaseUrl = getTestDatabaseUrl();
const userId = "22222222-2222-4222-8222-222222222222";
const fixedNow = new Date("2026-12-17T03:00:00.000Z");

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

const fakeWebSearcher: WebSearcher = { search: async () => [] };
const fakeClassifier: SubjectClassifier = {
  classify: async () => ({ allowed: false, title: "", matchIndex: 0 }),
};

const story = {
  summary: "Ringkasan",
  keyPoints: [],
  perspectiveComparison: [],
};

describe("Story search with Subjects (GET /api/v1/stories)", () => {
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

  function buildApp(
    options: {
      webSearcher?: WebSearcher | null;
      subjectClassifier?: SubjectClassifier | null;
      unlimitedQuotaEmails?: ReadonlySet<string>;
    } = {},
  ) {
    return createApp({
      prisma,
      logger: silentLogger,
      authVerifier,
      now: () => fixedNow,
      dailyQuotaLimit: 15,
      unlimitedQuotaEmails: options.unlimitedQuotaEmails ?? new Set(),
      webSearcher:
        options.webSearcher === undefined
          ? fakeWebSearcher
          : options.webSearcher,
      subjectClassifier:
        options.subjectClassifier === undefined
          ? fakeClassifier
          : options.subjectClassifier,
      subjectConfig: DEFAULT_SUBJECT_CONFIG,
    });
  }

  async function createSubject(
    key: string,
    title: string,
    data: {
      status?: "REQUESTED" | "READY" | "FAILED";
      lastCollectedAt?: Date | null;
      leaseExpiresAt?: Date | null;
    } = {},
  ) {
    return prisma.subject.create({
      data: {
        key,
        title,
        status: data.status ?? "READY",
        lastCollectedAt:
          data.lastCollectedAt === undefined ? fixedNow : data.lastCollectedAt,
        leaseExpiresAt: data.leaseExpiresAt ?? null,
        lastOpenedAt: fixedNow,
        creatorId: null,
      },
    });
  }

  it("returns matching Subject Stories labelled with their Subject, ordered with Digest Stories, and never Custom Digest Stories", async () => {
    const topic = await prisma.topic.findUniqueOrThrow({
      where: { slug: "ekonomi" },
    });
    await prisma.user.create({
      data: { id: userId, email: "user@example.com" },
    });
    const digest = await prisma.digest.create({
      data: { digestDate: "2026-12-15" },
    });
    const olderDigestStory = await prisma.story.create({
      data: {
        ...story,
        digestId: digest.id,
        topicId: topic.id,
        title: "IHSG melemah",
      },
    });
    const subject = await createSubject("ihsg", "IHSG");
    const subjectStory = await prisma.story.create({
      data: {
        ...story,
        subjectId: subject.id,
        title: "IHSG menguat tajam",
        updatedAt: new Date("2026-12-16T18:30:00.000Z"),
      },
    });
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
    await prisma.story.create({
      data: {
        ...story,
        customDigestId: customDigest.id,
        title: "IHSG versi pribadi",
      },
    });

    const res = await request(buildApp())
      .get("/api/v1/stories")
      .query({ q: "ihsg" })
      .set("Authorization", "Bearer token-user");

    expect(res.status).toBe(200);
    // The newer Subject Story (2026-12-17 WIB) comes before the older one.
    expect(res.body.data.items).toEqual([
      expect.objectContaining({
        id: subjectStory.id,
        digestDate: "2026-12-17",
        topic: null,
        customTopic: null,
        subject: { id: subject.id, title: "IHSG" },
      }),
      expect.objectContaining({
        id: olderDigestStory.id,
        digestDate: "2026-12-15",
        subject: null,
      }),
    ]);
    expect(res.body.data.pagination.total).toBe(2);

    const topicRes = await request(buildApp())
      .get("/api/v1/stories")
      .query({ q: "ihsg", topic: "ekonomi" })
      .set("Authorization", "Bearer token-user");
    expect(topicRes.status).toBe(200);
    expect(
      topicRes.body.data.items.map((item: { id: string }) => item.id),
    ).toEqual([olderDigestStory.id]);
    // A Topic filter still carries the Subject fields the page relies on.
    expect(Array.isArray(topicRes.body.data.subjects)).toBe(true);
    expect(topicRes.body.data.subjectCreation).toEqual({
      quotaCost: 2,
      available: true,
      quota: expect.objectContaining({ used: 0, limit: 15 }),
    });
  });

  it("returns at most 5 READY Subjects whose title matches, without internals", async () => {
    const lease = new Date(fixedNow.getTime() + 60_000);
    const refreshing = await createSubject("ihsg hari ini", "IHSG Hari Ini", {
      lastCollectedAt: new Date("2026-12-17T02:00:00.000Z"),
      leaseExpiresAt: lease,
    });
    await prisma.story.create({
      data: { ...story, subjectId: refreshing.id, title: "Bursa" },
    });
    for (let n = 1; n <= 5; n += 1) {
      await createSubject(`ihsg ${n}`, `IHSG ${n}`, {
        lastCollectedAt: new Date(`2026-12-0${n}T00:00:00.000Z`),
      });
    }
    await createSubject("ihsg gagal", "IHSG Gagal", {
      status: "FAILED",
      lastCollectedAt: null,
    });
    await createSubject("ihsg baru", "IHSG Baru", {
      status: "REQUESTED",
      lastCollectedAt: null,
    });
    await createSubject("timnas", "Timnas U-23");

    const res = await request(buildApp())
      .get("/api/v1/stories")
      .query({ q: "IHSG" });

    expect(res.status).toBe(200);
    expect(res.body.data.subjects).toHaveLength(5);
    expect(res.body.data.subjects[0]).toEqual({
      id: refreshing.id,
      title: "IHSG Hari Ini",
      status: "READY",
      failureReason: null,
      lastCollectedAt: "2026-12-17T02:00:00.000Z",
      isRefreshing: true,
      storyCount: 1,
    });
    expect(
      res.body.data.subjects.map((s: { title: string }) => s.title),
    ).toEqual(["IHSG Hari Ini", "IHSG 5", "IHSG 4", "IHSG 3", "IHSG 2"]);
    expect(res.body.data.subjects[1]).toMatchObject({
      isRefreshing: false,
      storyCount: 0,
    });
    expect(JSON.stringify(res.body)).not.toContain("ihsg hari ini");
  });

  it("matches a Subject on every keyword token, not on wildcards", async () => {
    await createSubject("timnas u-23", "Timnas U-23");
    await createSubject("timnas senior", "Timnas Senior");

    const app = buildApp();
    const both = await request(app)
      .get("/api/v1/stories")
      .query({ q: "timnas u-23" });
    expect(
      both.body.data.subjects.map((s: { title: string }) => s.title),
    ).toEqual(["Timnas U-23"]);

    const wildcard = await request(app)
      .get("/api/v1/stories")
      .query({ q: "%_" });
    expect(wildcard.body.data.subjects).toEqual([]);
  });

  it("reports Subject creation for a Guest without a quota", async () => {
    const res = await request(buildApp())
      .get("/api/v1/stories")
      .query({ q: "ihsg" });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      items: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
      subjects: [],
      subjectCreation: { quotaCost: 2, available: true, quota: null },
    });
  });

  it("reports the signed-in User's quota with Subject creation", async () => {
    await prisma.user.create({
      data: { id: userId, email: "user@example.com" },
    });
    await prisma.dailyQuota.create({
      data: { userId, dateWib: "2026-12-17", usedCount: 4 },
    });

    const res = await request(buildApp())
      .get("/api/v1/stories")
      .query({ q: "ihsg" })
      .set("Authorization", "Bearer token-user");

    expect(res.body.data.subjectCreation).toEqual({
      quotaCost: 2,
      available: true,
      quota: {
        used: 4,
        limit: 15,
        remaining: 11,
        resetsAt: "2026-12-17T17:00:00.000Z",
        unlimited: false,
      },
    });

    const unlimitedRes = await request(
      buildApp({ unlimitedQuotaEmails: new Set(["user@example.com"]) }),
    )
      .get("/api/v1/stories")
      .query({ q: "ihsg" })
      .set("Authorization", "Bearer token-user");
    expect(unlimitedRes.body.data.subjectCreation.quota).toMatchObject({
      unlimited: true,
      remaining: 15,
    });
  });

  it("reports creation unavailable without web search or the Subject LLM", async () => {
    for (const app of [
      buildApp({ webSearcher: null }),
      buildApp({ subjectClassifier: null }),
    ]) {
      const res = await request(app)
        .get("/api/v1/stories")
        .query({ q: "ihsg" });
      expect(res.status).toBe(200);
      expect(res.body.data.subjectCreation).toEqual({
        quotaCost: 2,
        available: false,
        quota: null,
      });
    }
  });
});
