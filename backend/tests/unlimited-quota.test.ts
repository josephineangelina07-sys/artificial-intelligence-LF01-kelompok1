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
import { createApp } from "../src/app.js";
import { createPrismaClient } from "../src/db/prisma.js";
import { seedCanonicalTopics } from "../src/db/seedTopics.js";
import type { PrismaClient } from "../src/generated/prisma/client.js";
import type { AuthVerifier, AuthVerifyResult } from "../src/lib/auth.js";
import type { StoryChatAgent } from "../src/lib/chat/openrouter.js";
import type { FactChecker } from "../src/lib/factCheck/openrouter.js";
import type { StanceLabeller } from "../src/lib/factCheck/stanceLabeller.js";
import type { WebSearcher } from "../src/lib/factCheck/tavily.js";
import type { Logger } from "../src/lib/logger.js";
import { parseUnlimitedQuotaEmails } from "../src/lib/quota.js";
import {
  ensureTestDatabaseReady,
  getTestDatabaseUrl,
  resetDatabase,
} from "./helpers/db.js";

const testDatabaseUrl = getTestDatabaseUrl();

const devUserId = "11111111-1111-4111-8111-111111111111";
const regularUserId = "22222222-2222-4222-8222-222222222222";
const qaUserId = "33333333-3333-4333-8333-333333333333";
const fixedNow = new Date("2026-12-14T02:00:00.000Z");
const TODAY_WIB = "2026-12-14";
const RESETS_AT = "2026-12-14T17:00:00.000Z";
const HOUR_MS = 60 * 60_000;

// The verified token emails differ in case from the configured list.
const DEV_EMAIL = "Dev@Example.COM";
const QA_EMAIL = "qa@example.com";
const UNLIMITED_QUOTA_EMAILS = "  dev@example.com , ,QA@EXAMPLE.com,, ";

const authVerifier: AuthVerifier = {
  async verifyToken(token: string): Promise<AuthVerifyResult> {
    const users: Record<string, AuthVerifyResult> = {
      "token-dev": {
        ok: true,
        user: { id: devUserId, email: DEV_EMAIL, displayName: "Dev" },
      },
      "token-qa": {
        ok: true,
        user: { id: qaUserId, email: QA_EMAIL, displayName: "QA" },
      },
      "token-regular": {
        ok: true,
        user: {
          id: regularUserId,
          email: "regular@example.com",
          displayName: "Regular",
        },
      },
    };
    return users[token] ?? { ok: false, reason: "invalid" };
  },
};

interface LogEntry {
  message: string;
  context?: Record<string, unknown>;
}

function createRecordingLogger(): { logger: Logger; entries: LogEntry[] } {
  const entries: LogEntry[] = [];
  const record = (message: string, context?: Record<string, unknown>) => {
    entries.push({ message, context });
  };
  return {
    entries,
    logger: { info: record, warn: record, error: record },
  };
}

function createChatAgent(fail = false): StoryChatAgent {
  return {
    async *streamReply() {
      if (fail) {
        throw new Error("provider down");
      }
      yield { type: "delta", text: "Jawaban." };
    },
  };
}

function createFactChecker(fail = false): FactChecker {
  return {
    stateClaim: vi.fn<FactChecker["stateClaim"]>(async () => {
      if (fail) {
        throw new Error("provider down");
      }
      return {
        claim: "Bank Indonesia menahan BI Rate di level 6 persen.",
        query: "bi rate 6 persen",
        model: "fake-model",
      };
    }),
    explain: vi.fn<FactChecker["explain"]>(async () => ({
      explanation: "Sumber independen melaporkan keputusan yang sama. [1]",
      model: "fake-explainer",
    })),
  };
}

const stanceLabeller: StanceLabeller = {
  label: async ({ sources }) => ({
    stances: sources.map(() => "SUPPORTS" as const),
    model: "fake-labeller",
  }),
};

const webSearcher: WebSearcher = {
  search: async (_query, options) =>
    options.includeDomains
      ? []
      : [
          {
            title: "Hasil 1",
            url: "https://www.blog1.org/berita/1",
            snippet: "Cuplikan.",
            siteName: "blog1.org",
          },
        ],
};

describe("parseUnlimitedQuotaEmails", () => {
  it("trims, lowercases and drops blank entries", () => {
    expect(parseUnlimitedQuotaEmails(UNLIMITED_QUOTA_EMAILS)).toEqual(
      new Set(["dev@example.com", "qa@example.com"]),
    );
  });

  it.each([undefined, "", "  ", " , ,"])("is empty for %j", (raw) => {
    expect(parseUnlimitedQuotaEmails(raw).size).toBe(0);
  });
});

describe("Unlimited DailyQuota HTTP seam", () => {
  let prisma: PrismaClient;

  beforeAll(async () => {
    await ensureTestDatabaseReady(testDatabaseUrl);
    prisma = createPrismaClient(testDatabaseUrl);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await seedCanonicalTopics(prisma);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  afterAll(async () => {
    await resetDatabase(prisma);
    await prisma.$disconnect();
  });

  function buildApp(
    options: {
      logger?: Logger;
      storyChatAgent?: StoryChatAgent;
      factChecker?: FactChecker;
      withUnlimitedQuotaEmails?: boolean;
    } = {},
  ) {
    return createApp({
      prisma,
      logger: options.logger ?? createRecordingLogger().logger,
      authVerifier,
      now: () => fixedNow,
      // Below the FactCheck cost: a regular User can never run one.
      dailyQuotaLimit: 2,
      factCheckQuotaCost: 3,
      factCheckRecheckCooldownHours: 24,
      ...(options.withUnlimitedQuotaEmails === false
        ? {}
        : {
            unlimitedQuotaEmails: parseUnlimitedQuotaEmails(
              UNLIMITED_QUOTA_EMAILS,
            ),
          }),
      storyChatAgent: options.storyChatAgent ?? createChatAgent(),
      factChecker: options.factChecker ?? createFactChecker(),
      stanceLabeller,
      webSearcher,
    });
  }

  async function seedStory(digestDate = TODAY_WIB): Promise<string> {
    const topic = await prisma.topic.findUniqueOrThrow({
      where: { slug: "ekonomi" },
      select: { id: true },
    });
    const digest = await prisma.digest.create({ data: { digestDate } });
    const story = await prisma.story.create({
      data: {
        digestId: digest.id,
        topicId: topic.id,
        title: "Bank Indonesia Tahan Suku Bunga Acuan",
        summary: "BI mempertahankan suku bunga acuan di level 6 persen.",
        keyPoints: ["BI Rate bertahan 6,00 persen"],
        perspectiveComparison: [],
        sourceCount: 1,
      },
      select: { id: true },
    });
    await prisma.sourceArticle.create({
      data: {
        digestId: digest.id,
        storyId: story.id,
        sourceName: "CNN Indonesia",
        canonicalUrl: `https://www.cnnindonesia.com/ekonomi/bi-rate-${digestDate}`,
        title: "Artikel 1",
        extractedText: "TEKS-INTERNAL-ARTIKEL",
        publishedAt: new Date(Date.UTC(2026, 11, 14, 1, 0, 0)),
      },
    });
    return story.id;
  }

  /** Seeds `usedCount` units already used today; the User row must exist. */
  async function seedQuota(
    userId: string,
    email: string,
    usedCount: number,
  ): Promise<void> {
    await prisma.user.upsert({
      where: { id: userId },
      create: { id: userId, email },
      update: {},
    });
    await prisma.dailyQuota.create({
      data: { userId, dateWib: TODAY_WIB, usedCount },
    });
  }

  async function quotaUsed(userId: string): Promise<number | null> {
    const row = await prisma.dailyQuota.findFirst({
      where: { userId },
      select: { usedCount: true },
    });
    return row?.usedCount ?? null;
  }

  function messageEndQuota(sseText: string): unknown {
    const block = sseText
      .replace(/\r\n/g, "\n")
      .split("\n\n")
      .find((b) => b.startsWith("event: message_end"));
    const dataLine = block
      ?.split("\n")
      .find((line) => line.startsWith("data:"));
    if (!dataLine) {
      throw new Error(`No message_end event in: ${sseText}`);
    }
    return (JSON.parse(dataLine.slice("data:".length)) as { quota: unknown })
      .quota;
  }

  const sendChat = (
    app: ReturnType<typeof buildApp>,
    storyId: string,
    token: string,
  ) =>
    request(app)
      .post(`/api/v1/stories/${storyId}/chat/messages`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "Apa dampaknya?" })
      .buffer(true);

  const runFactCheck = (
    app: ReturnType<typeof buildApp>,
    storyId: string,
    token: string,
  ) =>
    request(app)
      .post(`/api/v1/stories/${storyId}/fact-check`)
      .set("Authorization", `Bearer ${token}`);

  describe("QuotaStatus", () => {
    it("reports unlimited: true with remaining equal to limit for a listed User, matched case- and whitespace-insensitively", async () => {
      await seedQuota(devUserId, "dev@example.com", 5);
      const app = buildApp();

      const me = await request(app)
        .get("/api/v1/users/me")
        .set("Authorization", "Bearer token-dev");
      const qa = await request(app)
        .get("/api/v1/users/me")
        .set("Authorization", "Bearer token-qa");

      expect(me.body.data.quota).toEqual({
        used: 5,
        limit: 2,
        remaining: 2,
        resetsAt: RESETS_AT,
        unlimited: true,
      });
      expect(qa.body.data.quota).toEqual({
        used: 0,
        limit: 2,
        remaining: 2,
        resetsAt: RESETS_AT,
        unlimited: true,
      });
    });

    it("reports unlimited: false for a User who is not listed", async () => {
      await seedQuota(regularUserId, "regular@example.com", 1);
      const storyId = await seedStory();
      const app = buildApp();

      const me = await request(app)
        .get("/api/v1/users/me")
        .set("Authorization", "Bearer token-regular");
      const chat = await request(app)
        .get(`/api/v1/stories/${storyId}/chat`)
        .set("Authorization", "Bearer token-regular");

      const expected = {
        used: 1,
        limit: 2,
        remaining: 1,
        resetsAt: RESETS_AT,
        unlimited: false,
      };
      expect(me.body.data.quota).toEqual(expected);
      expect(chat.body.data.quota).toEqual(expected);
    });

    it("reads UNLIMITED_QUOTA_EMAILS from the environment when the dep is unset", async () => {
      vi.stubEnv("UNLIMITED_QUOTA_EMAILS", " DEV@example.com ");
      const app = buildApp({ withUnlimitedQuotaEmails: false });

      const dev = await request(app)
        .get("/api/v1/users/me")
        .set("Authorization", "Bearer token-dev");
      const qa = await request(app)
        .get("/api/v1/users/me")
        .set("Authorization", "Bearer token-qa");

      expect(dev.body.data.quota.unlimited).toBe(true);
      expect(qa.body.data.quota.unlimited).toBe(false);
    });

    it("lifts nobody when UNLIMITED_QUOTA_EMAILS is unset", async () => {
      vi.stubEnv("UNLIMITED_QUOTA_EMAILS", undefined);
      const app = buildApp({ withUnlimitedQuotaEmails: false });

      const dev = await request(app)
        .get("/api/v1/users/me")
        .set("Authorization", "Bearer token-dev");

      expect(dev.body.data.quota.unlimited).toBe(false);
    });
  });

  describe("Story chat", () => {
    it("lets a listed User ask past the limit without touching the count, logging the user id but never the email", async () => {
      const storyId = await seedStory();
      const { logger, entries } = createRecordingLogger();
      const app = buildApp({ logger });

      for (let i = 0; i < 3; i += 1) {
        const res = await sendChat(app, storyId, "token-dev");
        expect(res.status).toBe(200);
        expect(messageEndQuota(res.text)).toEqual({
          used: 0,
          limit: 2,
          remaining: 2,
          resetsAt: RESETS_AT,
          unlimited: true,
        });
      }

      expect(await quotaUsed(devUserId)).toBeNull();
      expect(await prisma.chatMessage.count()).toBe(6);
      const unlimitedLogs = entries.filter(
        (e) => e.message === "Unlimited DailyQuota used",
      );
      expect(unlimitedLogs).toHaveLength(3);
      expect(unlimitedLogs[0]?.context).toMatchObject({
        userId: devUserId,
        feature: "chat",
      });
      expect(JSON.stringify(entries).toLowerCase()).not.toContain(
        "dev@example.com",
      );
    });

    it("never refunds a listed User when the answer fails", async () => {
      await seedQuota(devUserId, "dev@example.com", 2);
      const storyId = await seedStory();
      const app = buildApp({ storyChatAgent: createChatAgent(true) });

      const res = await sendChat(app, storyId, "token-dev");

      expect(res.status).toBe(200);
      expect(res.text).toContain("event: error");
      expect(await quotaUsed(devUserId)).toBe(2);
    });

    it("still returns 429 with unlimited: false to a User who is not listed", async () => {
      const storyId = await seedStory();
      const app = buildApp();

      expect((await sendChat(app, storyId, "token-regular")).status).toBe(200);
      expect((await sendChat(app, storyId, "token-regular")).status).toBe(200);
      const blocked = await sendChat(app, storyId, "token-regular");

      expect(blocked.status).toBe(429);
      expect(blocked.body.error.details).toEqual({
        used: 2,
        limit: 2,
        remaining: 0,
        resetsAt: RESETS_AT,
        unlimited: false,
      });
      expect(await quotaUsed(regularUserId)).toBe(2);
    });
  });

  describe("FactCheck", () => {
    async function seedUnclearResult(storyId: string): Promise<void> {
      const { updatedAt } = await prisma.story.findUniqueOrThrow({
        where: { id: storyId },
        select: { updatedAt: true },
      });
      const completedAt = new Date(fixedNow.getTime() - 48 * HOUR_MS);
      await prisma.user.upsert({
        where: { id: regularUserId },
        create: { id: regularUserId, email: "regular@example.com" },
        update: {},
      });
      await prisma.factCheck.create({
        data: {
          storyId,
          checkerId: regularUserId,
          status: "COMPLETED",
          leaseExpiresAt: completedAt,
          storyUpdatedAtChecked: updatedAt,
          claim: "Klaim lama.",
          assessment: "UNCLEAR",
          confidence: null,
          explanation: "Penjelasan lama.",
          evidence: [],
          model: "old-model",
          completedAt,
        },
      });
    }

    it("lets a listed User run FactChecks and a re-check that cost more than the limit, without touching the count", async () => {
      const first = await seedStory("2026-12-13");
      const second = await seedStory();
      const recheck = await seedStory("2026-12-12");
      await seedUnclearResult(recheck);
      const { logger, entries } = createRecordingLogger();
      const app = buildApp({ logger });

      for (const storyId of [first, second, recheck]) {
        const res = await runFactCheck(app, storyId, "token-dev");
        expect(res.status).toBe(201);
        expect(res.body.data.quota).toEqual({
          used: 0,
          limit: 2,
          remaining: 2,
          resetsAt: RESETS_AT,
          unlimited: true,
        });
      }

      expect(
        await prisma.factCheck.findUniqueOrThrow({
          where: { storyId: recheck },
          select: { status: true, checkerId: true, claim: true },
        }),
      ).toEqual({
        status: "COMPLETED",
        checkerId: devUserId,
        claim: "Bank Indonesia menahan BI Rate di level 6 persen.",
      });
      expect(await quotaUsed(devUserId)).toBeNull();
      expect(
        entries.filter((e) => e.message === "Unlimited DailyQuota used"),
      ).toHaveLength(3);
      expect(JSON.stringify(entries).toLowerCase()).not.toContain(
        "dev@example.com",
      );
    });

    it("never refunds a listed User when a first run fails", async () => {
      await seedQuota(devUserId, "dev@example.com", 2);
      const storyId = await seedStory();
      const app = buildApp({ factChecker: createFactChecker(true) });

      const res = await runFactCheck(app, storyId, "token-dev");

      expect(res.status).toBe(502);
      expect(await prisma.factCheck.count()).toBe(0);
      expect(await quotaUsed(devUserId)).toBe(2);
    });

    it("never refunds a listed User when a re-check fails and the previous result is restored", async () => {
      await seedQuota(devUserId, "dev@example.com", 2);
      const storyId = await seedStory();
      await seedUnclearResult(storyId);
      const app = buildApp({ factChecker: createFactChecker(true) });

      const res = await runFactCheck(app, storyId, "token-dev");

      expect(res.status).toBe(502);
      expect(
        await prisma.factCheck.findUniqueOrThrow({
          where: { storyId },
          select: { status: true, checkerId: true, claim: true },
        }),
      ).toEqual({
        status: "COMPLETED",
        checkerId: regularUserId,
        claim: "Klaim lama.",
      });
      expect(await quotaUsed(devUserId)).toBe(2);
    });

    it("still returns 429 with unlimited: false to a User who is not listed", async () => {
      await seedQuota(regularUserId, "regular@example.com", 1);
      const storyId = await seedStory();
      const app = buildApp();

      const res = await runFactCheck(app, storyId, "token-regular");

      expect(res.status).toBe(429);
      expect(res.body.error.details).toEqual({
        used: 1,
        limit: 2,
        remaining: 1,
        resetsAt: RESETS_AT,
        unlimited: false,
      });
      expect(await prisma.factCheck.count()).toBe(0);
    });
  });
});
