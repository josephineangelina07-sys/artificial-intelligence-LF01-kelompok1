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
import {
  FACT_CHECK_NO_EVIDENCE_EXPLANATION,
  FACT_CHECK_TOTAL_BUDGET_MS,
} from "../src/lib/factCheck/config.js";
import type {
  FactChecker,
  JudgeResult,
  StateClaimResult,
} from "../src/lib/factCheck/openrouter.js";
import type {
  WebSearcher,
  WebSearchResult,
} from "../src/lib/factCheck/tavily.js";
import type { Logger } from "../src/lib/logger.js";
import {
  ensureTestDatabaseReady,
  getTestDatabaseUrl,
  resetDatabase,
} from "./helpers/db.js";

const testDatabaseUrl = getTestDatabaseUrl();

const userAId = "11111111-1111-4111-8111-111111111111";
const userBId = "22222222-2222-4222-8222-222222222222";
const userCId = "33333333-3333-4333-8333-333333333333";
const fixedNow = new Date("2026-12-14T02:00:00.000Z");

const CLAIM = "Bank Indonesia menahan BI Rate di level 6 persen.";
const SECRET_SNIPPET = "SNIPPET-RAHASIA-JANGAN-DILOG";

interface LogEntry {
  message: string;
  context?: Record<string, unknown>;
}

function createRecordingLogger(): {
  logger: Logger;
  infos: LogEntry[];
  warns: LogEntry[];
  errors: LogEntry[];
} {
  const infos: LogEntry[] = [];
  const warns: LogEntry[] = [];
  const errors: LogEntry[] = [];
  return {
    infos,
    warns,
    errors,
    logger: {
      info: (message, context) => infos.push({ message, context }),
      warn: (message, context) => warns.push({ message, context }),
      error: (message, context) => errors.push({ message, context }),
    },
  };
}

const authVerifier: AuthVerifier = {
  async verifyToken(token: string): Promise<AuthVerifyResult> {
    const users: Record<string, AuthVerifyResult> = {
      "token-a": {
        ok: true,
        user: {
          id: userAId,
          email: "orlando-private@example.com",
          displayName: "Orlando",
        },
      },
      "token-b": {
        ok: true,
        user: {
          id: userBId,
          email: "b-private@example.com",
          displayName: null,
        },
      },
    };
    return users[token] ?? { ok: false, reason: "invalid" };
  },
};

function webResult(n: number, url?: string): WebSearchResult {
  return {
    title: `Hasil ${n}`,
    url: url ?? `https://web${n}.example.org/berita/${n}`,
    snippet: `${SECRET_SNIPPET} ${n}`,
    siteName: `web${n}.example.org`,
  };
}

interface FakeFactChecker extends FactChecker {
  stateClaim: ReturnType<typeof vi.fn<FactChecker["stateClaim"]>>;
  judge: ReturnType<typeof vi.fn<FactChecker["judge"]>>;
}

function createFakeFactChecker(
  judgeResult: Partial<JudgeResult> = {},
): FakeFactChecker {
  return {
    stateClaim: vi.fn<FactChecker["stateClaim"]>(
      async (): Promise<StateClaimResult> => ({
        claim: CLAIM,
        query: "bi rate 6 persen",
        model: "fake-model",
        usage: { promptTokens: 100, completionTokens: 20, totalTokens: 120 },
      }),
    ),
    judge: vi.fn<FactChecker["judge"]>(async (): Promise<JudgeResult> => ({
      verdict: "VERIFIED",
      explanation: "Sumber independen mengonfirmasi keputusan tersebut. [1]",
      citedIndices: [1],
      model: "fake-model",
      usage: { promptTokens: 300, completionTokens: 60, totalTokens: 360 },
      ...judgeResult,
    })),
  };
}

function createFakeWebSearcher(results: WebSearchResult[]): WebSearcher & {
  search: ReturnType<typeof vi.fn<WebSearcher["search"]>>;
} {
  return {
    search: vi.fn<WebSearcher["search"]>(async () => results),
  };
}

describe("Story FactCheck HTTP seam (single runner)", () => {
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
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await resetDatabase(prisma);
    await prisma.$disconnect();
  });

  async function seedStory(
    options: { digestDate?: string; sourceUrls?: string[] } = {},
  ): Promise<{ storyId: string }> {
    const topic = await prisma.topic.findUniqueOrThrow({
      where: { slug: "ekonomi" },
      select: { id: true },
    });
    const digest = await prisma.digest.create({
      data: { digestDate: options.digestDate ?? "2026-12-14" },
    });
    const sourceUrls = options.sourceUrls ?? [
      `https://www.cnnindonesia.com/ekonomi/bi-rate-6-persen-${options.digestDate ?? "2026-12-14"}`,
    ];
    const story = await prisma.story.create({
      data: {
        digestId: digest.id,
        topicId: topic.id,
        title: "Bank Indonesia Tahan Suku Bunga Acuan",
        summary: "BI mempertahankan suku bunga acuan di level 6 persen.",
        keyPoints: ["BI Rate bertahan 6,00 persen"],
        perspectiveComparison: [],
        sourceCount: sourceUrls.length,
      },
      select: { id: true },
    });
    await prisma.sourceArticle.createMany({
      data: sourceUrls.map((url, idx) => ({
        digestId: digest.id,
        storyId: story.id,
        sourceName: "CNN Indonesia",
        canonicalUrl: url,
        title: `Artikel ${idx + 1}`,
        extractedText: "TEKS-INTERNAL-ARTIKEL",
        publishedAt: new Date(Date.UTC(2026, 11, 14, 1, 0, 0)),
      })),
    });
    return { storyId: story.id };
  }

  function buildApp(options: {
    factChecker?: FactChecker;
    webSearcher?: WebSearcher | null;
    logger?: Logger;
    dailyQuotaLimit?: number;
    factCheckMaxWebResults?: number;
    now?: () => Date;
  }) {
    return createApp({
      prisma,
      logger: options.logger ?? createRecordingLogger().logger,
      authVerifier,
      now: options.now ?? (() => fixedNow),
      dailyQuotaLimit: options.dailyQuotaLimit ?? 15,
      factChecker: options.factChecker ?? createFakeFactChecker(),
      webSearcher:
        options.webSearcher === undefined
          ? createFakeWebSearcher([webResult(1)])
          : options.webSearcher,
      ...(options.factCheckMaxWebResults !== undefined
        ? { factCheckMaxWebResults: options.factCheckMaxWebResults }
        : {}),
    });
  }

  async function quotaUsed(userId: string): Promise<number> {
    const row = await prisma.dailyQuota.findFirst({
      where: { userId },
      select: { usedCount: true },
    });
    return row?.usedCount ?? 0;
  }

  const post = (
    app: ReturnType<typeof buildApp>,
    storyId: string,
    token = "token-a",
  ) =>
    request(app)
      .post(`/api/v1/stories/${storyId}/fact-check`)
      .set("Authorization", `Bearer ${token}`);

  const get = (app: ReturnType<typeof buildApp>, storyId: string) =>
    request(app).get(`/api/v1/stories/${storyId}/fact-check`);

  describe("access", () => {
    it("rejects a Guest POST with 401 and runs nothing", async () => {
      const { storyId } = await seedStory();
      const factChecker = createFakeFactChecker();
      const app = buildApp({ factChecker });

      const res = await request(app).post(
        `/api/v1/stories/${storyId}/fact-check`,
      );

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("UNAUTHORIZED");
      expect(factChecker.stateClaim).not.toHaveBeenCalled();
      expect(await prisma.factCheck.count()).toBe(0);
    });

    it("lets a Guest GET an empty state", async () => {
      const { storyId } = await seedStory();
      const app = buildApp({});

      const res = await get(app, storyId);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        success: true,
        data: {
          factCheck: null,
          pending: false,
          previousStoryFactCheck: null,
          enabled: true,
        },
        error: null,
      });
    });

    it("returns 404 NOT_FOUND for an unknown Story on GET and POST", async () => {
      const app = buildApp({});
      const missingId = "99999999-9999-4999-8999-999999999999";

      const getRes = await get(app, missingId);
      expect(getRes.status).toBe(404);
      expect(getRes.body.error.code).toBe("NOT_FOUND");

      const postRes = await post(app, missingId);
      expect(postRes.status).toBe(404);
      expect(postRes.body.error.code).toBe("NOT_FOUND");
      expect(await quotaUsed(userAId)).toBe(0);
    });

    it("returns 503 FEATURE_UNAVAILABLE on POST and enabled: false on GET without a web searcher", async () => {
      const { storyId } = await seedStory();
      const factChecker = createFakeFactChecker();
      const app = buildApp({ factChecker, webSearcher: null });

      const postRes = await post(app, storyId);
      expect(postRes.status).toBe(503);
      expect(postRes.body.error.code).toBe("FEATURE_UNAVAILABLE");
      expect(factChecker.stateClaim).not.toHaveBeenCalled();
      expect(await prisma.factCheck.count()).toBe(0);
      expect(await quotaUsed(userAId)).toBe(0);

      const getRes = await get(app, storyId);
      expect(getRes.status).toBe(200);
      expect(getRes.body.data).toEqual({
        factCheck: null,
        pending: false,
        previousStoryFactCheck: null,
        enabled: false,
      });
    });
  });

  describe("happy path", () => {
    it("runs the check, stores a COMPLETED row, spends one unit and credits the Checker without leaking the email", async () => {
      const { storyId } = await seedStory();
      const { logger, infos } = createRecordingLogger();
      const factChecker = createFakeFactChecker();
      const searcher = createFakeWebSearcher([webResult(1), webResult(2)]);
      const app = buildApp({ factChecker, webSearcher: searcher, logger });

      const res = await post(app, storyId);

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.factCheck).toEqual({
        id: expect.any(String),
        storyId,
        claim: CLAIM,
        verdict: "VERIFIED",
        explanation: "Sumber independen mengonfirmasi keputusan tersebut.",
        evidence: [
          {
            title: "Hasil 1",
            url: "https://web1.example.org/berita/1",
            siteName: "web1.example.org",
          },
        ],
        completedAt: fixedNow.toISOString(),
        checker: { displayName: "Orlando" },
      });
      expect(res.body.data.quota).toMatchObject({
        used: 1,
        limit: 15,
        remaining: 14,
      });
      expect(JSON.stringify(res.body)).not.toContain("private@example.com");

      const row = await prisma.factCheck.findUniqueOrThrow({
        where: { storyId },
      });
      expect(row).toMatchObject({
        status: "COMPLETED",
        checkerId: userAId,
        verdict: "VERIFIED",
        model: "fake-model",
      });
      expect(row.completedAt).not.toBeNull();
      expect(row.storyUpdatedAtChecked).toEqual(
        (await prisma.story.findUniqueOrThrow({ where: { id: storyId } }))
          .updatedAt,
      );
      expect(await quotaUsed(userAId)).toBe(1);

      const [searchQuery, searchOptions] = searcher.search.mock.calls[0];
      expect(searchQuery).toBe("bi rate 6 persen");
      expect(searchOptions.signal).toBeInstanceOf(AbortSignal);

      const completedLogs = infos.filter(
        (entry) => entry.message === "Fact-check completed",
      );
      expect(completedLogs).toHaveLength(1);
      const logged = completedLogs[0].context ?? {};
      expect(logged).toMatchObject({
        factCheckId: row.id,
        storyId,
        verdict: "VERIFIED",
        webResultCount: 2,
        evidenceCount: 1,
        droppedOwnSourceCount: 0,
        promptTokens: 400,
        completionTokens: 80,
        totalTokens: 480,
      });
      expect(typeof logged["durationMs"]).toBe("number");
      const allLogs = JSON.stringify(infos);
      expect(allLogs).not.toContain(CLAIM);
      expect(allLogs).not.toContain(SECRET_SNIPPET);
    });

    it("shows the stored result to a Guest afterwards for free", async () => {
      const { storyId } = await seedStory();
      const app = buildApp({});
      await post(app, storyId);

      const res = await get(app, storyId);

      expect(res.status).toBe(200);
      expect(res.body.data.pending).toBe(false);
      expect(res.body.data.enabled).toBe(true);
      expect(res.body.data.factCheck).toMatchObject({
        storyId,
        verdict: "VERIFIED",
        checker: { displayName: "Orlando" },
      });
      expect(await quotaUsed(userAId)).toBe(1);
    });

    it("falls back to 'Pembaca NewsBit' when the Checker has no display name", async () => {
      const { storyId } = await seedStory();
      const app = buildApp({});

      const res = await post(app, storyId, "token-b");

      expect(res.status).toBe(201);
      expect(res.body.data.factCheck.checker).toEqual({
        displayName: "Pembaca NewsBit",
      });
    });

    it("keeps the row and shows 'Pembaca NewsBit' after the Checker's User is deleted", async () => {
      const { storyId } = await seedStory();
      const app = buildApp({});
      await post(app, storyId);

      await prisma.user.delete({ where: { id: userAId } });

      const row = await prisma.factCheck.findUniqueOrThrow({
        where: { storyId },
      });
      expect(row.checkerId).toBeNull();
      const res = await get(app, storyId);
      expect(res.body.data.factCheck.checker).toEqual({
        displayName: "Pembaca NewsBit",
      });
    });

    it("deletes the FactCheck together with its Story", async () => {
      const { storyId } = await seedStory();
      const app = buildApp({});
      await post(app, storyId);
      expect(await prisma.factCheck.count()).toBe(1);

      await prisma.story.delete({ where: { id: storyId } });

      expect(await prisma.factCheck.count()).toBe(0);
    });
  });

  describe("guardrails", () => {
    it("drops results matching the Story's own SourceArticle URLs after normalising, and counts them", async () => {
      const { storyId } = await seedStory({
        sourceUrls: [
          "https://www.cnnindonesia.com/ekonomi/bi-rate-6-persen",
          "https://www.detik.com/finance/d-123/bi-tahan-bunga",
        ],
      });
      const { logger, infos } = createRecordingLogger();
      const factChecker = createFakeFactChecker({ citedIndices: [1] });
      const searcher = createFakeWebSearcher([
        webResult(
          1,
          "http://cnnindonesia.com/ekonomi/bi-rate-6-persen/?utm_source=x#top",
        ),
        webResult(2, "https://detik.com/finance/d-123/bi-tahan-bunga"),
        webResult(3),
      ]);
      const app = buildApp({ factChecker, webSearcher: searcher, logger });

      const res = await post(app, storyId);

      expect(res.status).toBe(201);
      const judgeInput = factChecker.judge.mock.calls[0][0];
      expect(judgeInput.evidence.map((e) => e.url)).toEqual([
        "https://web3.example.org/berita/3",
      ]);
      expect(res.body.data.factCheck.evidence).toHaveLength(1);
      expect(
        infos.find((e) => e.message === "Fact-check completed")?.context,
      ).toMatchObject({
        webResultCount: 3,
        droppedOwnSourceCount: 2,
        evidenceCount: 1,
      });
    });

    it("gives UNVERIFIED with the fixed explanation, skips the judge and still spends the unit when no evidence remains", async () => {
      const ownUrl = "https://www.cnnindonesia.com/ekonomi/bi-rate-6-persen";
      const { storyId } = await seedStory({ sourceUrls: [ownUrl] });
      const factChecker = createFakeFactChecker();
      const app = buildApp({
        factChecker,
        webSearcher: createFakeWebSearcher([webResult(1, ownUrl)]),
      });

      const res = await post(app, storyId);

      expect(res.status).toBe(201);
      expect(res.body.data.factCheck).toMatchObject({
        verdict: "UNVERIFIED",
        explanation: FACT_CHECK_NO_EVIDENCE_EXPLANATION,
        evidence: [],
        claim: CLAIM,
      });
      expect(factChecker.judge).not.toHaveBeenCalled();
      expect(await quotaUsed(userAId)).toBe(1);
      expect(res.body.data.quota.used).toBe(1);
    });

    it("gives UNVERIFIED without calling the judge when the search returns nothing", async () => {
      const { storyId } = await seedStory();
      const factChecker = createFakeFactChecker();
      const app = buildApp({
        factChecker,
        webSearcher: createFakeWebSearcher([]),
      });

      const res = await post(app, storyId);

      expect(res.status).toBe(201);
      expect(res.body.data.factCheck.verdict).toBe("UNVERIFIED");
      expect(factChecker.judge).not.toHaveBeenCalled();
    });

    it("keeps only the top FACT_CHECK_MAX_WEB_RESULTS results for the judge", async () => {
      const { storyId } = await seedStory();
      const factChecker = createFakeFactChecker();
      const app = buildApp({
        factChecker,
        webSearcher: createFakeWebSearcher([
          webResult(1),
          webResult(2),
          webResult(3),
          webResult(4),
        ]),
        factCheckMaxWebResults: 2,
      });

      await post(app, storyId);

      expect(factChecker.judge.mock.calls[0][0].evidence).toHaveLength(2);
    });

    it("drops out-of-range cited indices with a warn log and stores only valid, cited evidence in order", async () => {
      const { storyId } = await seedStory();
      const { logger, warns } = createRecordingLogger();
      const factChecker = createFakeFactChecker({
        verdict: "NEEDS_CONTEXT",
        citedIndices: [3, 0, 99, 1, 3, -2],
      });
      const app = buildApp({
        factChecker,
        webSearcher: createFakeWebSearcher([
          webResult(1),
          webResult(2),
          webResult(3),
        ]),
        logger,
      });

      const res = await post(app, storyId);

      expect(res.status).toBe(201);
      expect(res.body.data.factCheck.verdict).toBe("NEEDS_CONTEXT");
      expect(
        res.body.data.factCheck.evidence.map((e: { url: string }) => e.url),
      ).toEqual([
        "https://web3.example.org/berita/3",
        "https://web1.example.org/berita/1",
      ]);
      expect(warns).toHaveLength(1);
      expect(warns[0].context).toMatchObject({ storyId, outOfRangeCount: 3 });
    });

    it("downgrades a non-UNVERIFIED verdict that cites nothing valid to UNVERIFIED", async () => {
      const { storyId } = await seedStory();
      const { logger, warns } = createRecordingLogger();
      const factChecker = createFakeFactChecker({
        verdict: "MISLEADING",
        citedIndices: [7],
      });
      const app = buildApp({ factChecker, logger });

      const res = await post(app, storyId);

      expect(res.status).toBe(201);
      expect(res.body.data.factCheck.verdict).toBe("UNVERIFIED");
      expect(res.body.data.factCheck.evidence).toEqual([]);
      expect(warns).toHaveLength(1);
    });

    it("keeps UNVERIFIED with no citations as is, without a warning", async () => {
      const { storyId } = await seedStory();
      const { logger, warns } = createRecordingLogger();
      const factChecker = createFakeFactChecker({
        verdict: "UNVERIFIED",
        citedIndices: [],
      });
      const app = buildApp({ factChecker, logger });

      const res = await post(app, storyId);

      expect(res.body.data.factCheck.verdict).toBe("UNVERIFIED");
      expect(warns).toHaveLength(0);
    });

    it("sanitises the explanation", async () => {
      const { storyId } = await seedStory();
      const factChecker = createFakeFactChecker({
        explanation:
          "【1†sumber】Terkonfirmasi oleh dua laporan [1][2] independen.",
        citedIndices: [1],
      });
      const app = buildApp({ factChecker });

      const res = await post(app, storyId);

      expect(res.body.data.factCheck.explanation).toBe(
        "Terkonfirmasi oleh dua laporan independen.",
      );
    });
  });

  describe("failures", () => {
    function failingStateClaim() {
      const factChecker = createFakeFactChecker();
      factChecker.stateClaim.mockRejectedValue(new Error("llm down"));
      return {
        factChecker,
        webSearcher: createFakeWebSearcher([webResult(1)]),
      };
    }

    function failingSearch() {
      const webSearcher: WebSearcher = {
        search: vi.fn(async () => {
          throw new Error("tavily 432");
        }),
      };
      return { factChecker: createFakeFactChecker(), webSearcher };
    }

    function failingJudge() {
      const factChecker = createFakeFactChecker();
      factChecker.judge.mockRejectedValue(new Error("malformed json"));
      return {
        factChecker,
        webSearcher: createFakeWebSearcher([webResult(1)]),
      };
    }

    it.each([
      ["stateClaim throws", failingStateClaim],
      ["the web search throws", failingSearch],
      ["judge throws", failingJudge],
    ])(
      "returns 502 AI_PROVIDER_ERROR, refunds the unit and leaves no row when %s",
      async (_name, build) => {
        const { storyId } = await seedStory();
        const { logger, errors } = createRecordingLogger();
        const app = buildApp({ ...build(), logger });

        const res = await post(app, storyId);

        expect(res.status).toBe(502);
        expect(res.body.error.code).toBe("AI_PROVIDER_ERROR");
        expect(await quotaUsed(userAId)).toBe(0);
        expect(await prisma.factCheck.count()).toBe(0);
        expect(errors.length).toBeGreaterThan(0);

        const getRes = await get(app, storyId);
        expect(getRes.body.data).toMatchObject({
          factCheck: null,
          pending: false,
        });
      },
    );

    it("lets the same User retry successfully after a failure", async () => {
      const { storyId } = await seedStory();
      const factChecker = createFakeFactChecker();
      factChecker.stateClaim.mockRejectedValueOnce(new Error("flaky"));
      const app = buildApp({ factChecker });

      expect((await post(app, storyId)).status).toBe(502);
      expect((await post(app, storyId)).status).toBe(201);
      expect(await quotaUsed(userAId)).toBe(1);
    });

    it("aborts the run at the 60 second total budget, refunds and returns 502", async () => {
      const { storyId } = await seedStory();
      const factChecker = createFakeFactChecker();
      let receivedSignal: AbortSignal | undefined;
      factChecker.stateClaim.mockImplementation(
        (_story, options) =>
          new Promise<StateClaimResult>(() => {
            receivedSignal = options.signal;
          }),
      );
      const app = buildApp({ factChecker });

      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      const pending = post(app, storyId).then((res) => res);
      await vi.waitFor(
        () => {
          expect(receivedSignal).toBeDefined();
        },
        { interval: 5 },
      );
      vi.advanceTimersByTime(FACT_CHECK_TOTAL_BUDGET_MS);
      vi.useRealTimers();
      const res = await pending;

      expect(res.status).toBe(502);
      expect(receivedSignal?.aborted).toBe(true);
      expect(await quotaUsed(userAId)).toBe(0);
      expect(await prisma.factCheck.count()).toBe(0);
    });
  });

  describe("quota", () => {
    it("returns 429 RATE_LIMITED with the QuotaStatus as details and leaves no row when the quota is used up", async () => {
      const { storyId: firstStory } = await seedStory({
        digestDate: "2026-12-13",
      });
      const { storyId: secondStory } = await seedStory();
      const factChecker = createFakeFactChecker();
      const app = buildApp({ factChecker, dailyQuotaLimit: 1 });
      expect((await post(app, firstStory)).status).toBe(201);
      factChecker.stateClaim.mockClear();

      const res = await post(app, secondStory);

      expect(res.status).toBe(429);
      expect(res.body.error.code).toBe("RATE_LIMITED");
      expect(res.body.error.details).toEqual({
        used: 1,
        limit: 1,
        remaining: 0,
        resetsAt: expect.any(String),
      });
      expect(factChecker.stateClaim).not.toHaveBeenCalled();
      expect(
        await prisma.factCheck.count({ where: { storyId: secondStory } }),
      ).toBe(0);
      expect(await quotaUsed(userAId)).toBe(1);
    });

    it("returns 429 when the daily limit is zero", async () => {
      const { storyId } = await seedStory();
      const app = buildApp({ dailyQuotaLimit: 0 });

      const res = await post(app, storyId);

      expect(res.status).toBe(429);
      expect(res.body.error.details).toMatchObject({ limit: 0, remaining: 0 });
      expect(await prisma.factCheck.count()).toBe(0);
    });
  });

  describe("existing FactCheck", () => {
    it("returns 409 CONFLICT with the current result when one is already COMPLETED, charging nothing", async () => {
      const { storyId } = await seedStory();
      const factChecker = createFakeFactChecker();
      const app = buildApp({ factChecker });
      await post(app, storyId);
      factChecker.stateClaim.mockClear();

      const res = await post(app, storyId, "token-b");

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("CONFLICT");
      expect(res.body.error.details.pending).toBe(false);
      expect(res.body.error.details.factCheck).toMatchObject({
        storyId,
        verdict: "VERIFIED",
        checker: { displayName: "Orlando" },
      });
      expect(factChecker.stateClaim).not.toHaveBeenCalled();
      expect(await quotaUsed(userBId)).toBe(0);
      expect(await prisma.factCheck.count()).toBe(1);
    });
  });

  describe("two readers at once", () => {
    const LEASE_MS = 2 * 60_000;

    async function seedClaimByUserB(
      storyId: string,
      leaseExpiresAt: Date,
    ): Promise<void> {
      await prisma.user.create({
        data: { id: userBId, email: "b-private@example.com" },
      });
      await prisma.dailyQuota.create({
        data: { userId: userBId, dateWib: "2026-12-14", usedCount: 1 },
      });
      await prisma.factCheck.create({
        data: {
          storyId,
          checkerId: userBId,
          status: "PENDING",
          leaseExpiresAt,
          storyUpdatedAtChecked: new Date(),
        },
      });
    }

    it("gives a concurrent second POST 202 PENDING without charging it, then both see the result", async () => {
      const { storyId } = await seedStory();
      const factChecker = createFakeFactChecker();
      let releaseFirstRun: () => void = () => {};
      const firstRunGate = new Promise<void>((resolve) => {
        releaseFirstRun = resolve;
      });
      const defaultStateClaim = factChecker.stateClaim.getMockImplementation()!;
      factChecker.stateClaim.mockImplementationOnce(async (story, options) => {
        await firstRunGate;
        return defaultStateClaim(story, options);
      });
      const app = buildApp({ factChecker });

      const first = post(app, storyId, "token-a").then((res) => res);
      await vi.waitFor(
        () => {
          expect(factChecker.stateClaim).toHaveBeenCalledTimes(1);
        },
        { interval: 5 },
      );

      const second = await post(app, storyId, "token-b");

      expect(second.status).toBe(202);
      expect(second.body.data).toEqual({ status: "PENDING" });
      expect(await quotaUsed(userBId)).toBe(0);
      expect(factChecker.stateClaim).toHaveBeenCalledTimes(1);
      expect((await get(app, storyId)).body.data).toMatchObject({
        factCheck: null,
        pending: true,
      });

      releaseFirstRun();
      const firstRes = await first;

      expect(firstRes.status).toBe(201);
      expect(await quotaUsed(userAId)).toBe(1);
      expect(await quotaUsed(userBId)).toBe(0);
      expect((await get(app, storyId)).body.data).toMatchObject({
        factCheck: {
          verdict: "VERIFIED",
          checker: { displayName: "Orlando" },
        },
        pending: false,
      });
    });

    it("returns 202 for a PENDING row with a valid lease, reserving nothing", async () => {
      const { storyId } = await seedStory();
      await seedClaimByUserB(storyId, new Date(fixedNow.getTime() + 60_000));
      const factChecker = createFakeFactChecker();
      const app = buildApp({ factChecker });

      const res = await post(app, storyId);

      expect(res.status).toBe(202);
      expect(res.body.data).toEqual({ status: "PENDING" });
      expect(factChecker.stateClaim).not.toHaveBeenCalled();
      expect(await quotaUsed(userAId)).toBe(0);
      expect(await quotaUsed(userBId)).toBe(1);
    });

    it("turns GET pending off when the lease expires, then lets the next reader reclaim the row and refunds the stale Checker", async () => {
      const { storyId } = await seedStory();
      const claimedAt = fixedNow;
      await seedClaimByUserB(storyId, new Date(claimedAt.getTime() + LEASE_MS));
      let clock = new Date(claimedAt.getTime() + 60_000);
      const { logger, warns } = createRecordingLogger();
      const app = buildApp({ logger, now: () => clock });

      expect((await get(app, storyId)).body.data).toMatchObject({
        factCheck: null,
        pending: true,
      });
      expect((await post(app, storyId)).status).toBe(202);

      clock = new Date(claimedAt.getTime() + LEASE_MS);
      expect((await get(app, storyId)).body.data).toMatchObject({
        factCheck: null,
        pending: false,
      });

      const res = await post(app, storyId);

      expect(res.status).toBe(201);
      expect(res.body.data.factCheck.checker).toEqual({
        displayName: "Orlando",
      });
      expect(await quotaUsed(userBId)).toBe(0);
      expect(await quotaUsed(userAId)).toBe(1);
      expect(
        await prisma.factCheck.findUniqueOrThrow({ where: { storyId } }),
      ).toMatchObject({ status: "COMPLETED", checkerId: userAId });
      expect(await prisma.factCheck.count()).toBe(1);
      expect(warns).toContainEqual(
        expect.objectContaining({
          message: "Reclaimed expired FactCheck lease",
        }),
      );
    });

    it("reclaims an expired lease whose Checker was deleted", async () => {
      const { storyId } = await seedStory();
      await prisma.factCheck.create({
        data: {
          storyId,
          checkerId: null,
          status: "PENDING",
          leaseExpiresAt: new Date(fixedNow.getTime() - 1),
          storyUpdatedAtChecked: new Date(),
        },
      });
      const app = buildApp({});

      const res = await post(app, storyId);

      expect(res.status).toBe(201);
      expect(await quotaUsed(userAId)).toBe(1);
    });

    it("leaves no PENDING row when a reclaimed run fails, and the stale Checker stays refunded", async () => {
      const { storyId } = await seedStory();
      await seedClaimByUserB(storyId, new Date(fixedNow.getTime() - 1));
      const factChecker = createFakeFactChecker();
      factChecker.stateClaim.mockRejectedValue(new Error("llm down"));
      const app = buildApp({ factChecker });

      const res = await post(app, storyId);

      expect(res.status).toBe(502);
      expect(await prisma.factCheck.count()).toBe(0);
      expect(await quotaUsed(userAId)).toBe(0);
      expect(await quotaUsed(userBId)).toBe(0);
      expect((await get(app, storyId)).body.data).toMatchObject({
        factCheck: null,
        pending: false,
      });
    });

    it("leaves no PENDING row when the reclaiming reader is out of quota", async () => {
      const { storyId } = await seedStory();
      await seedClaimByUserB(storyId, new Date(fixedNow.getTime() - 1));
      const app = buildApp({ dailyQuotaLimit: 0 });

      const res = await post(app, storyId);

      expect(res.status).toBe(429);
      expect(await prisma.factCheck.count()).toBe(0);
      expect(await quotaUsed(userBId)).toBe(0);
    });

    function gateStateClaim(factChecker: FakeFactChecker): () => void {
      let open: () => void = () => {};
      const gate = new Promise<void>((resolve) => {
        open = resolve;
      });
      const defaultStateClaim = factChecker.stateClaim.getMockImplementation()!;
      factChecker.stateClaim.mockImplementation(async (story, options) => {
        await gate;
        return defaultStateClaim(story, options);
      });
      return open;
    }

    async function seedQuota(userId: string, usedCount: number) {
      await prisma.user.upsert({
        where: { id: userId },
        create: { id: userId, email: `${userId}@example.com` },
        update: {},
      });
      await prisma.dailyQuota.create({
        data: { userId, dateWib: "2026-12-14", usedCount },
      });
    }

    it("lets exactly one of two simultaneous first claims run, sending the loser of the insert race to 202", async () => {
      const { storyId } = await seedStory();
      const factChecker = createFakeFactChecker();
      const openGate = gateStateClaim(factChecker);
      // Both readers see no row, so both insert and one hits the unique key.
      const findSpy = vi
        .spyOn(prisma.factCheck, "findUnique")
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null);
      const app = buildApp({ factChecker });

      const runs = [
        post(app, storyId, "token-a").then((res) => res),
        post(app, storyId, "token-b").then((res) => res),
      ];
      const loser = await Promise.race(runs);
      expect(loser.status).toBe(202);
      openGate();
      const statuses = (await Promise.all(runs)).map((res) => res.status);

      expect(statuses.sort()).toEqual([201, 202]);
      expect(findSpy.mock.calls.length).toBeGreaterThanOrEqual(3);
      expect(factChecker.stateClaim).toHaveBeenCalledTimes(1);
      expect((await quotaUsed(userAId)) + (await quotaUsed(userBId))).toBe(1);
      expect(await prisma.factCheck.count()).toBe(1);
    });

    it("refunds the stale Checker exactly once when two readers race to reclaim one expired lease", async () => {
      const { storyId } = await seedStory();
      await seedQuota(userCId, 2);
      await prisma.factCheck.create({
        data: {
          storyId,
          checkerId: userCId,
          status: "PENDING",
          leaseExpiresAt: new Date(fixedNow.getTime() - 1),
          storyUpdatedAtChecked: new Date(),
        },
      });
      const expiredRow = await prisma.factCheck.findUniqueOrThrow({
        where: { storyId },
      });
      const factChecker = createFakeFactChecker();
      const openGate = gateStateClaim(factChecker);
      // Both readers see the same expired lease and race the compare-and-set.
      vi.spyOn(prisma.factCheck, "findUnique")
        .mockResolvedValueOnce(expiredRow)
        .mockResolvedValueOnce(expiredRow);
      const { logger, warns } = createRecordingLogger();
      const app = buildApp({ factChecker, logger });

      const runs = [
        post(app, storyId, "token-a").then((res) => res),
        post(app, storyId, "token-b").then((res) => res),
      ];
      expect((await Promise.race(runs)).status).toBe(202);
      openGate();
      const statuses = (await Promise.all(runs)).map((res) => res.status);

      expect(statuses.sort()).toEqual([201, 202]);
      expect(await quotaUsed(userCId)).toBe(1);
      expect(
        warns.filter((w) => w.message === "Reclaimed expired FactCheck lease"),
      ).toHaveLength(1);
      expect((await quotaUsed(userAId)) + (await quotaUsed(userBId))).toBe(1);
    });

    it("does not refund a failed run twice when releasing its claim fails and the row is reclaimed later", async () => {
      const { storyId } = await seedStory();
      await seedQuota(userAId, 3);
      const factChecker = createFakeFactChecker();
      factChecker.stateClaim.mockRejectedValueOnce(new Error("llm down"));
      vi.spyOn(prisma.factCheck, "deleteMany").mockRejectedValueOnce(
        new Error("db down"),
      );
      let clock = fixedNow;
      const app = buildApp({ factChecker, now: () => clock });

      expect((await post(app, storyId, "token-a")).status).toBe(502);
      expect(await quotaUsed(userAId)).toBe(3);
      expect(
        await prisma.factCheck.findUniqueOrThrow({ where: { storyId } }),
      ).toMatchObject({ status: "PENDING", checkerId: null });

      clock = new Date(fixedNow.getTime() + LEASE_MS);
      const res = await post(app, storyId, "token-b");

      expect(res.status).toBe(201);
      expect(await quotaUsed(userAId)).toBe(3);
      expect(await quotaUsed(userBId)).toBe(1);
    });

    it("drops a run's late result after its lease was reclaimed, without refunding it twice", async () => {
      const { storyId } = await seedStory();
      await seedQuota(userAId, 3);
      const factChecker = createFakeFactChecker();
      let releaseSlowRun: () => void = () => {};
      const slowRunGate = new Promise<void>((resolve) => {
        releaseSlowRun = resolve;
      });
      const defaultStateClaim = factChecker.stateClaim.getMockImplementation()!;
      factChecker.stateClaim.mockImplementationOnce(async (story, options) => {
        await slowRunGate;
        return defaultStateClaim(story, options);
      });
      let clock = fixedNow;
      const app = buildApp({ factChecker, now: () => clock });

      const slow = post(app, storyId, "token-a").then((res) => res);
      await vi.waitFor(
        () => {
          expect(factChecker.stateClaim).toHaveBeenCalledTimes(1);
        },
        { interval: 5 },
      );
      expect(await quotaUsed(userAId)).toBe(4);

      clock = new Date(fixedNow.getTime() + LEASE_MS);
      const reclaimer = await post(app, storyId, "token-b");
      expect(reclaimer.status).toBe(201);
      expect(await quotaUsed(userAId)).toBe(3);

      releaseSlowRun();
      const slowRes = await slow;

      expect(slowRes.status).toBe(502);
      expect(await quotaUsed(userAId)).toBe(3);
      expect(await quotaUsed(userBId)).toBe(1);
      expect(
        await prisma.factCheck.findUniqueOrThrow({ where: { storyId } }),
      ).toMatchObject({ status: "COMPLETED", checkerId: userBId });
      expect((await get(app, storyId)).body.data.factCheck.checker).toEqual({
        displayName: "Pembaca NewsBit",
      });
    });
  });
});
