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
import {
  UnusableCompletionError,
  type ExplainResult,
  type FactChecker,
  type OpenRouterJsonCompleter,
  type StateClaimResult,
} from "../src/lib/factCheck/openrouter.js";
import {
  createStanceLabeller,
  type SourceStance,
  type StanceLabeller,
} from "../src/lib/factCheck/stanceLabeller.js";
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
const NO_RECHECK = { allowed: false, reason: null, availableAt: null };
const HOUR_MS = 60 * 60_000;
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

const REUTERS =
  "https://www.reuters.com/world/asia-pacific/bi-rate-2026-12-14/";
const AP_NEWS = "https://apnews.com/article/indonesia-bi-rate";
const KOMPAS = "https://money.kompas.com/read/2026/12/14/bi-rate";
const TEMPO = "https://www.tempo.co/ekonomi/bi-rate";
const DETIK = "https://finance.detik.com/moneter/d-1/bi-rate";

function webResult(n: number, url?: string): WebSearchResult {
  const resolved = url ?? `https://www.blog${n}.org/berita/${n}`;
  return {
    title: `Hasil ${n}`,
    url: resolved,
    snippet: `${SECRET_SNIPPET} ${n}`,
    siteName: new URL(resolved).hostname.replace(/^www\./, ""),
  };
}

function pages(...urls: string[]): WebSearchResult[] {
  return urls.map((url, idx) => webResult(idx + 1, url));
}

const blog = (n: number) => `https://www.blog${n}.org/berita/${n}`;

const LIPUTAN6_CEK_FAKTA =
  "https://www.liputan6.com/cek-fakta/read/6000001/cek-fakta-bi-rate";
const TEMPO_CEK_FAKTA = "https://cekfakta.tempo.co/fakta/3001/bi-rate";

/** Hosts of the Tier 1 fact-checker entries of the Source Tier list. */
const FACT_CHECKER_DOMAINS = [
  "cekfakta.tempo.co",
  "cekfakta.kompas.com",
  "liputan6.com",
  "turnbackhoax.id",
  "cekfakta.com",
  "factcheck.afp.com",
  "periksafakta.afp.com",
];

interface FakeFactChecker extends FactChecker {
  stateClaim: ReturnType<typeof vi.fn<FactChecker["stateClaim"]>>;
  explain: ReturnType<typeof vi.fn<FactChecker["explain"]>>;
}

function createFakeFactChecker(
  explainResult: Partial<ExplainResult> = {},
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
    explain: vi.fn<FactChecker["explain"]>(
      async (): Promise<ExplainResult> => ({
        explanation: "Sumber independen melaporkan keputusan yang sama. [1]",
        model: "fake-explainer",
        usage: { promptTokens: 300, completionTokens: 60, totalTokens: 360 },
        ...explainResult,
      }),
    ),
  };
}

interface FakeStanceLabeller extends StanceLabeller {
  label: ReturnType<typeof vi.fn<StanceLabeller["label"]>>;
}

/** Scripted stances by page URL; unscripted pages SUPPORT the claim. */
function createFakeStanceLabeller(
  stanceByUrl: Record<string, SourceStance> = {},
): FakeStanceLabeller {
  return {
    label: vi.fn<StanceLabeller["label"]>(async ({ sources }) => ({
      stances: sources.map((source) => stanceByUrl[source.url] ?? "SUPPORTS"),
      model: "fake-labeller",
      usage: { promptTokens: 200, completionTokens: 10, totalTokens: 210 },
    })),
  };
}

/**
 * Answers the general search with `results` and the fact-checker search
 * (the one restricted by `includeDomains`) with `factCheckerResults`.
 */
function createFakeWebSearcher(
  results: WebSearchResult[],
  factCheckerResults: WebSearchResult[] = [],
): WebSearcher & {
  search: ReturnType<typeof vi.fn<WebSearcher["search"]>>;
} {
  return {
    search: vi.fn<WebSearcher["search"]>(async (_query, options) =>
      options.includeDomains ? factCheckerResults : results,
    ),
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
    stanceLabeller?: StanceLabeller;
    webSearcher?: WebSearcher | null;
    logger?: Logger;
    dailyQuotaLimit?: number;
    factCheckQuotaCost?: number;
    now?: () => Date;
  }) {
    return createApp({
      prisma,
      logger: options.logger ?? createRecordingLogger().logger,
      authVerifier,
      now: options.now ?? (() => fixedNow),
      dailyQuotaLimit: options.dailyQuotaLimit ?? 15,
      factCheckQuotaCost: options.factCheckQuotaCost,
      factChecker: options.factChecker ?? createFakeFactChecker(),
      stanceLabeller: options.stanceLabeller ?? createFakeStanceLabeller(),
      webSearcher:
        options.webSearcher === undefined
          ? createFakeWebSearcher([webResult(1)])
          : options.webSearcher,
    });
  }

  async function quotaUsed(userId: string): Promise<number> {
    const row = await prisma.dailyQuota.findFirst({
      where: { userId },
      select: { usedCount: true },
    });
    return row?.usedCount ?? 0;
  }

  /** Units `userId` has already used today (2026-12-14 WIB). */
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
          recheck: NO_RECHECK,
          quotaCost: 3,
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
        recheck: NO_RECHECK,
        quotaCost: 3,
        previousStoryFactCheck: null,
        enabled: false,
      });
    });
  });

  describe("happy path", () => {
    it("runs the check, stores a COMPLETED row, spends 3 DailyQuota units and credits the Checker without leaking the email", async () => {
      const { storyId } = await seedStory();
      const { logger, infos } = createRecordingLogger();
      const factChecker = createFakeFactChecker();
      const stanceLabeller = createFakeStanceLabeller();
      const searcher = createFakeWebSearcher([webResult(1), webResult(2)]);
      const app = buildApp({
        factChecker,
        stanceLabeller,
        webSearcher: searcher,
        logger,
      });

      const res = await post(app, storyId);

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.factCheck).toEqual({
        id: expect.any(String),
        storyId,
        claim: CLAIM,
        assessment: "SUPPORTED",
        confidence: "LOW",
        explanation: "Sumber independen melaporkan keputusan yang sama.",
        evidence: [
          {
            title: "Hasil 1",
            url: "https://www.blog1.org/berita/1",
            siteName: "blog1.org",
            stance: "SUPPORTS",
            tier: "UNKNOWN",
            isFactChecker: false,
          },
          {
            title: "Hasil 2",
            url: "https://www.blog2.org/berita/2",
            siteName: "blog2.org",
            stance: "SUPPORTS",
            tier: "UNKNOWN",
            isFactChecker: false,
          },
        ],
        completedAt: fixedNow.toISOString(),
        checker: { displayName: "Orlando" },
      });
      expect(res.body.data.quota).toMatchObject({
        used: 3,
        limit: 15,
        remaining: 12,
      });
      expect(JSON.stringify(res.body)).not.toContain("private@example.com");
      expect(JSON.stringify(res.body)).not.toContain(SECRET_SNIPPET);

      const row = await prisma.factCheck.findUniqueOrThrow({
        where: { storyId },
      });
      expect(row).toMatchObject({
        status: "COMPLETED",
        checkerId: userAId,
        assessment: "SUPPORTED",
        confidence: "LOW",
        model: "fake-explainer",
      });
      expect(row.evidence).toEqual(res.body.data.factCheck.evidence);
      expect(row.completedAt).not.toBeNull();
      expect(row.storyUpdatedAtChecked).toEqual(
        (await prisma.story.findUniqueOrThrow({ where: { id: storyId } }))
          .updatedAt,
      );
      expect(await quotaUsed(userAId)).toBe(3);

      const [searchQuery, searchOptions] = searcher.search.mock.calls[0];
      expect(searchQuery).toBe("bi rate 6 persen");
      expect(searchOptions.signal).toBeInstanceOf(AbortSignal);
      expect(stanceLabeller.label).toHaveBeenCalledTimes(1);
      expect(stanceLabeller.label.mock.calls[0][0]).toEqual({
        claim: CLAIM,
        sources: [webResult(1), webResult(2)],
      });

      const completedLogs = infos.filter(
        (entry) => entry.message === "Fact-check completed",
      );
      expect(completedLogs).toHaveLength(1);
      const logged = completedLogs[0].context ?? {};
      expect(logged).toMatchObject({
        factCheckId: row.id,
        storyId,
        assessment: "SUPPORTED",
        confidence: "LOW",
        generalResultCount: 2,
        factCheckerResultCount: 0,
        evidenceCount: 2,
        droppedOwnSourceCount: 0,
        droppedPublisherSiteCount: 0,
        siteCounts: {
          SUPPORTS: { TIER_1: 0, TIER_2: 0, UNKNOWN: 2 },
          CONTRADICTS: { TIER_1: 0, TIER_2: 0, UNKNOWN: 0 },
          IRRELEVANT: { TIER_1: 0, TIER_2: 0, UNKNOWN: 0 },
        },
        degradedBatches: 0,
        claimModel: "fake-model",
        labellerModel: "fake-labeller",
        explainerModel: "fake-explainer",
        promptTokens: 600,
        completionTokens: 90,
        totalTokens: 690,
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
        assessment: "SUPPORTED",
        confidence: "LOW",
        checker: { displayName: "Orlando" },
      });
      expect(await quotaUsed(userAId)).toBe(3);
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

  describe("scoring", () => {
    async function runCheck(
      results: WebSearchResult[],
      stanceByUrl: Record<string, SourceStance> = {},
    ) {
      const { storyId } = await seedStory();
      const factChecker = createFakeFactChecker();
      const stanceLabeller = createFakeStanceLabeller(stanceByUrl);
      const { logger, infos, warns } = createRecordingLogger();
      const app = buildApp({
        factChecker,
        stanceLabeller,
        webSearcher: createFakeWebSearcher(results),
        logger,
      });

      const res = await post(app, storyId);

      expect(res.status).toBe(201);
      const row = await prisma.factCheck.findUniqueOrThrow({
        where: { storyId },
      });
      const returned = res.body.data.factCheck as {
        assessment: string;
        confidence: string | null;
        evidence: Array<Record<string, unknown>>;
      };
      // What is returned is exactly what was stored.
      expect({
        assessment: row.assessment,
        confidence: row.confidence,
        evidence: row.evidence,
      }).toEqual({
        assessment: returned.assessment,
        confidence: returned.confidence,
        evidence: returned.evidence,
      });
      return {
        returned,
        factChecker,
        stanceLabeller,
        infos,
        warns,
        evidence: returned.evidence.map(
          ({ url, stance, tier, isFactChecker }) => ({
            url,
            stance,
            tier,
            isFactChecker,
          }),
        ),
      };
    }

    const item = (
      url: string,
      stance: "SUPPORTS" | "CONTRADICTS",
      tier: "TIER_1" | "TIER_2" | "UNKNOWN",
      isFactChecker = false,
    ) => ({ url, stance, tier, isFactChecker });

    it("gives HIGH to 3 agreeing sites including a Tier 1 site and no dissent", async () => {
      const { returned, evidence } = await runCheck(
        pages(KOMPAS, REUTERS, TEMPO),
      );

      expect(returned).toMatchObject({
        assessment: "SUPPORTED",
        confidence: "HIGH",
      });
      expect(evidence).toEqual([
        item(REUTERS, "SUPPORTS", "TIER_1"),
        item(KOMPAS, "SUPPORTS", "TIER_2"),
        item(TEMPO, "SUPPORTS", "TIER_2"),
      ]);
    });

    it("gives MEDIUM, not HIGH, to 3 agreeing sites without a Tier 1 site", async () => {
      const { returned } = await runCheck(pages(KOMPAS, TEMPO, DETIK));

      expect(returned).toMatchObject({
        assessment: "SUPPORTED",
        confidence: "MEDIUM",
      });
    });

    it("gives MEDIUM to 2 agreeing sites when one of them is Tier 2", async () => {
      const { returned } = await runCheck(pages(blog(1), KOMPAS));

      expect(returned).toMatchObject({
        assessment: "SUPPORTED",
        confidence: "MEDIUM",
      });
    });

    it("gives LOW to a lone Tier 1 site", async () => {
      const { returned } = await runCheck(pages(REUTERS));

      expect(returned).toMatchObject({
        assessment: "SUPPORTED",
        confidence: "LOW",
      });
    });

    it("counts every page of one site once, subdomains included", async () => {
      const { returned, evidence, stanceLabeller } = await runCheck(
        pages(
          REUTERS,
          "https://money.kompas.com/read/1",
          "https://nasional.kompas.com/read/2",
          "https://www.kompas.com/read/3",
          // The same page again, with tracking parameters.
          `${REUTERS}?utm_source=x`,
        ),
      );

      // Four sites would be HIGH; two sites are MEDIUM.
      expect(returned).toMatchObject({
        assessment: "SUPPORTED",
        confidence: "MEDIUM",
      });
      expect(evidence).toEqual([
        item(REUTERS, "SUPPORTS", "TIER_1"),
        item("https://money.kompas.com/read/1", "SUPPORTS", "TIER_2"),
      ]);
      expect(
        stanceLabeller.label.mock.calls[0][0].sources.map((s) => s.url),
      ).toEqual([
        REUTERS,
        "https://money.kompas.com/read/1",
        "https://nasional.kompas.com/read/2",
        "https://www.kompas.com/read/3",
      ]);
    });

    it("counts blogs on one shared host such as blogspot.com as one site", async () => {
      const { returned, evidence } = await runCheck(
        pages(
          REUTERS,
          "https://kabar-satu.blogspot.com/2026/12/bi-rate.html",
          "https://kabar-dua.blogspot.com/2026/12/bi-rate.html",
        ),
      );

      // Three sites would be HIGH; two sites are MEDIUM.
      expect(returned).toMatchObject({
        assessment: "SUPPORTED",
        confidence: "MEDIUM",
      });
      expect(evidence).toHaveLength(2);
    });

    it("counts a site with pages on both sides as contradicting, shown with its contradicting page", async () => {
      const mixedSupport = "https://www.blog9.org/berita/dukung";
      const mixedDissent = "https://www.blog9.org/berita/bantah";
      const { returned, evidence } = await runCheck(
        pages(REUTERS, AP_NEWS, KOMPAS, mixedSupport, mixedDissent),
        { [mixedDissent]: "CONTRADICTS" },
      );

      expect(returned).toMatchObject({
        assessment: "SUPPORTED",
        confidence: "MEDIUM",
      });
      expect(evidence).toEqual([
        item(mixedDissent, "CONTRADICTS", "UNKNOWN"),
        item(REUTERS, "SUPPORTS", "TIER_1"),
        item(AP_NEWS, "SUPPORTS", "TIER_1"),
        item(KOMPAS, "SUPPORTS", "TIER_2"),
      ]);
    });

    it("caps a would-be HIGH at MEDIUM when one Unknown-tier blog contradicts, lists the dissent first and hands explain the computed result", async () => {
      const { returned, evidence, factChecker } = await runCheck(
        pages(REUTERS, KOMPAS, TEMPO, blog(7)),
        { [blog(7)]: "CONTRADICTS" },
      );

      expect(returned).toMatchObject({
        assessment: "SUPPORTED",
        confidence: "MEDIUM",
      });
      expect(evidence[0]).toEqual(item(blog(7), "CONTRADICTS", "UNKNOWN"));
      expect(factChecker.explain).toHaveBeenCalledTimes(1);
      const explainInput = factChecker.explain.mock.calls[0][0];
      expect(explainInput).toMatchObject({
        claim: CLAIM,
        assessment: "SUPPORTED",
        confidence: "MEDIUM",
      });
      expect(
        explainInput.sources.map(({ url, stance, tier, snippet }) => ({
          url,
          stance,
          tier,
          snippet,
        })),
      ).toEqual([
        {
          url: blog(7),
          stance: "CONTRADICTS",
          tier: "UNKNOWN",
          snippet: `${SECRET_SNIPPET} 4`,
        },
        {
          url: REUTERS,
          stance: "SUPPORTS",
          tier: "TIER_1",
          snippet: `${SECRET_SNIPPET} 1`,
        },
        {
          url: KOMPAS,
          stance: "SUPPORTS",
          tier: "TIER_2",
          snippet: `${SECRET_SNIPPET} 2`,
        },
        {
          url: TEMPO,
          stance: "SUPPORTS",
          tier: "TIER_2",
          snippet: `${SECRET_SNIPPET} 3`,
        },
      ]);
    });

    it("keeps support from Unknown-tier sites alone at LOW however many agree", async () => {
      const { returned } = await runCheck(
        pages(blog(1), blog(2), blog(3), blog(4), blog(5)),
      );

      expect(returned).toMatchObject({
        assessment: "SUPPORTED",
        confidence: "LOW",
      });
    });

    it("counts .go.id sites as Unknown tier", async () => {
      const { returned, evidence } = await runCheck(
        pages(
          "https://www.bi.go.id/id/publikasi/ruang-media/bi-rate",
          "https://www.kemenkeu.go.id/informasi-publik/bi-rate",
          "https://www.bps.go.id/id/pressrelease/inflasi",
        ),
      );

      expect(returned).toMatchObject({
        assessment: "SUPPORTED",
        confidence: "LOW",
      });
      expect(evidence.map((e) => e.tier)).toEqual([
        "UNKNOWN",
        "UNKNOWN",
        "UNKNOWN",
      ]);
    });

    it("gives CONTRADICTED with HIGH when three fact-checkers debunk the claim", async () => {
      const afp = "https://factcheck.afp.com/doc.afp.com.ABC123";
      const turnBackHoax = "https://turnbackhoax.id/2026/12/14/salah-bi-rate/";
      const tempoCekFakta = "https://cekfakta.tempo.co/fakta/1234/bi-rate";
      const { returned, evidence } = await runCheck(
        pages(afp, turnBackHoax, tempoCekFakta, blog(1)),
        {
          [afp]: "CONTRADICTS",
          [turnBackHoax]: "CONTRADICTS",
          [tempoCekFakta]: "CONTRADICTS",
          [blog(1)]: "IRRELEVANT",
        },
      );

      expect(returned).toMatchObject({
        assessment: "CONTRADICTED",
        confidence: "HIGH",
      });
      expect(evidence).toEqual([
        item(afp, "CONTRADICTS", "TIER_1", true),
        item(turnBackHoax, "CONTRADICTS", "TIER_1", true),
        item(tempoCekFakta, "CONTRADICTS", "TIER_1", true),
      ]);
    });

    it("gives DISPUTED when both sides have a Tier 1 or Tier 2 site, scored on the heavier side", async () => {
      const { returned, evidence } = await runCheck(
        pages(REUTERS, KOMPAS, TEMPO),
        { [TEMPO]: "CONTRADICTS" },
      );

      expect(returned).toMatchObject({
        assessment: "DISPUTED",
        confidence: "MEDIUM",
      });
      expect(evidence).toEqual([
        item(TEMPO, "CONTRADICTS", "TIER_2"),
        item(REUTERS, "SUPPORTS", "TIER_1"),
        item(KOMPAS, "SUPPORTS", "TIER_2"),
      ]);
    });

    it("never lets Unknown-tier sites outvote a Tier 1 site: they stay visible as dissent and cap Confidence", async () => {
      const { returned, evidence } = await runCheck(
        pages(REUTERS, blog(1), blog(2), blog(3), blog(4)),
        {
          [blog(1)]: "CONTRADICTS",
          [blog(2)]: "CONTRADICTS",
          [blog(3)]: "CONTRADICTS",
          [blog(4)]: "CONTRADICTS",
        },
      );

      expect(returned).toMatchObject({
        assessment: "SUPPORTED",
        confidence: "LOW",
      });
      expect(evidence).toEqual([
        item(blog(1), "CONTRADICTS", "UNKNOWN"),
        item(blog(2), "CONTRADICTS", "UNKNOWN"),
        item(blog(3), "CONTRADICTS", "UNKNOWN"),
        item(blog(4), "CONTRADICTS", "UNKNOWN"),
        item(REUTERS, "SUPPORTS", "TIER_1"),
      ]);
    });

    it("lets a Tier 2 side set the direction against Unknown-tier sites with more weight", async () => {
      const { returned } = await runCheck(pages(KOMPAS, blog(1), blog(2)), {
        [KOMPAS]: "CONTRADICTS",
      });

      expect(returned).toMatchObject({
        assessment: "CONTRADICTED",
        confidence: "LOW",
      });
    });

    it("gives UNCLEAR with no Confidence on equal weights, still showing the evidence and calling explain", async () => {
      const { returned, evidence, factChecker } = await runCheck(
        pages(blog(1), blog(2)),
        { [blog(2)]: "CONTRADICTS" },
      );

      expect(returned).toMatchObject({
        assessment: "UNCLEAR",
        confidence: null,
      });
      expect(evidence).toEqual([
        item(blog(2), "CONTRADICTS", "UNKNOWN"),
        item(blog(1), "SUPPORTS", "UNKNOWN"),
      ]);
      expect(factChecker.explain.mock.calls[0][0]).toMatchObject({
        assessment: "UNCLEAR",
        confidence: null,
      });
    });

    it("gives UNCLEAR with no Confidence and the fixed explanation when every page is irrelevant, without calling explain", async () => {
      const { returned, factChecker, stanceLabeller, infos } = await runCheck(
        pages(REUTERS, blog(1)),
        { [REUTERS]: "IRRELEVANT", [blog(1)]: "IRRELEVANT" },
      );

      expect(returned).toMatchObject({
        assessment: "UNCLEAR",
        confidence: null,
        explanation: FACT_CHECK_NO_EVIDENCE_EXPLANATION,
        evidence: [],
      });
      expect(stanceLabeller.label).toHaveBeenCalledTimes(1);
      expect(factChecker.explain).not.toHaveBeenCalled();
      expect(
        infos.find((e) => e.message === "Fact-check completed")?.context,
      ).toMatchObject({
        siteCounts: {
          SUPPORTS: { TIER_1: 0, TIER_2: 0, UNKNOWN: 0 },
          CONTRADICTS: { TIER_1: 0, TIER_2: 0, UNKNOWN: 0 },
          IRRELEVANT: { TIER_1: 1, TIER_2: 0, UNKNOWN: 1 },
        },
        labellerModel: "fake-labeller",
        explainerModel: null,
      });
    });

    it("labels at most 12 sites per run", async () => {
      const results = Array.from({ length: 14 }, (_, idx) =>
        webResult(idx + 1),
      );
      const { evidence, stanceLabeller } = await runCheck(results);

      expect(stanceLabeller.label.mock.calls[0][0].sources).toHaveLength(12);
      expect(evidence).toHaveLength(12);
      expect(evidence.map((e) => e.url)).not.toContain(blog(13));
    });

    it("treats pages the labeller left without a stance as irrelevant, with a warn log", async () => {
      const { storyId } = await seedStory();
      const stanceLabeller = createFakeStanceLabeller();
      stanceLabeller.label.mockResolvedValueOnce({
        stances: ["SUPPORTS"],
        model: "fake-labeller",
      });
      const { logger, warns } = createRecordingLogger();
      const app = buildApp({
        stanceLabeller,
        webSearcher: createFakeWebSearcher(pages(REUTERS, KOMPAS)),
        logger,
      });

      const res = await post(app, storyId);

      expect(res.status).toBe(201);
      expect(res.body.data.factCheck).toMatchObject({
        assessment: "SUPPORTED",
        confidence: "LOW",
      });
      expect(
        res.body.data.factCheck.evidence.map((e: { url: string }) => e.url),
      ).toEqual([REUTERS]);
      expect(warns).toContainEqual({
        message: "Stance labeller returned the wrong number of stances",
        context: { storyId, stanceCount: 1, sourceCount: 2 },
      });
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
      const stanceLabeller = createFakeStanceLabeller();
      const searcher = createFakeWebSearcher([
        webResult(
          1,
          "http://cnnindonesia.com/ekonomi/bi-rate-6-persen/?utm_source=x#top",
        ),
        webResult(2, "https://detik.com/finance/d-123/bi-tahan-bunga"),
        webResult(3),
      ]);
      const app = buildApp({ stanceLabeller, webSearcher: searcher, logger });

      const res = await post(app, storyId);

      expect(res.status).toBe(201);
      const labelInput = stanceLabeller.label.mock.calls[0][0];
      expect(labelInput.sources.map((e) => e.url)).toEqual([
        "https://www.blog3.org/berita/3",
      ]);
      expect(res.body.data.factCheck.evidence).toHaveLength(1);
      expect(
        infos.find((e) => e.message === "Fact-check completed")?.context,
      ).toMatchObject({
        generalResultCount: 3,
        factCheckerResultCount: 0,
        droppedOwnSourceCount: 2,
        droppedPublisherSiteCount: 2,
        evidenceCount: 1,
      });
    });

    it("runs a general search excluding the registrable domain of every Publisher site covering the Story, and a fact-checker search with the same query", async () => {
      const { storyId } = await seedStory({
        sourceUrls: [
          "https://www.cnnindonesia.com/ekonomi/bi-rate-6-persen",
          "https://news.detik.com/berita/d-1/bi-tahan-bunga",
          "https://finance.detik.com/moneter/d-2/bi-rate",
          "https://ekonomi.republika.co.id/berita/bi-rate",
          "http://203.0.113.7/berita/bi-rate",
        ],
      });
      const searcher = createFakeWebSearcher([webResult(1)]);
      const app = buildApp({ webSearcher: searcher });

      const res = await post(app, storyId);

      expect(res.status).toBe(201);
      expect(searcher.search.mock.calls).toHaveLength(2);
      expect(searcher.search.mock.calls).toEqual(
        expect.arrayContaining([
          [
            "bi rate 6 persen",
            {
              signal: expect.any(AbortSignal),
              excludeDomains: [
                "cnnindonesia.com",
                "detik.com",
                "republika.co.id",
                "203.0.113.7",
              ],
            },
          ],
          [
            "bi rate 6 persen",
            {
              signal: expect.any(AbortSignal),
              includeDomains: FACT_CHECKER_DOMAINS,
            },
          ],
        ]),
      );
    });

    it("never cites another page on a Publisher's domain or a subdomain of it, and counts the drops", async () => {
      const { storyId } = await seedStory({
        sourceUrls: [
          "https://www.cnnindonesia.com/ekonomi/bi-rate-6-persen",
          "https://news.detik.com/berita/d-1/bi-tahan-bunga",
          "https://ekonomi.republika.co.id/berita/bi-rate",
        ],
      });
      const { logger, infos } = createRecordingLogger();
      const stanceLabeller = createFakeStanceLabeller();
      const searcher = createFakeWebSearcher([
        webResult(1, "https://www.cnnindonesia.com/nasional/bi-rate-lain"),
        webResult(2, "https://finance.detik.com/moneter/d-9/bi-rate"),
        webResult(3, "https://detik.com/berita/d-8/bi-rate"),
        webResult(4, "https://republika.co.id/berita/bi-rate-analisis"),
        webResult(5, "https://www.bisnis.co.id/ekonomi/bi-rate"),
        webResult(6),
      ]);
      const app = buildApp({ stanceLabeller, webSearcher: searcher, logger });

      const res = await post(app, storyId);

      expect(res.status).toBe(201);
      expect(
        res.body.data.factCheck.evidence.map((e: { url: string }) => e.url),
      ).toEqual([
        "https://www.bisnis.co.id/ekonomi/bi-rate",
        "https://www.blog6.org/berita/6",
      ]);
      const labelledUrls = stanceLabeller.label.mock.calls[0][0].sources.map(
        (e) => e.url,
      );
      expect(labelledUrls).toEqual([
        "https://www.bisnis.co.id/ekonomi/bi-rate",
        "https://www.blog6.org/berita/6",
      ]);
      expect(
        infos.find((e) => e.message === "Fact-check completed")?.context,
      ).toMatchObject({
        generalResultCount: 6,
        factCheckerResultCount: 0,
        droppedOwnSourceCount: 4,
        droppedPublisherSiteCount: 3,
        evidenceCount: 2,
      });
    });

    it("gives UNCLEAR with no evidence when every result belongs to the Story's own Publishers", async () => {
      const { storyId } = await seedStory({
        sourceUrls: ["https://news.detik.com/berita/d-1/bi-tahan-bunga"],
      });
      const factChecker = createFakeFactChecker();
      const stanceLabeller = createFakeStanceLabeller();
      const app = buildApp({
        factChecker,
        stanceLabeller,
        webSearcher: createFakeWebSearcher([
          webResult(1, "https://finance.detik.com/moneter/d-2/bi-rate"),
          webResult(2, "https://www.detik.com/edu/d-3/bi-rate"),
        ]),
      });

      const res = await post(app, storyId);

      expect(res.status).toBe(201);
      expect(res.body.data.factCheck).toMatchObject({
        assessment: "UNCLEAR",
        confidence: null,
        explanation: FACT_CHECK_NO_EVIDENCE_EXPLANATION,
        evidence: [],
      });
      expect(stanceLabeller.label).not.toHaveBeenCalled();
      expect(factChecker.explain).not.toHaveBeenCalled();
    });

    it("gives UNCLEAR with the fixed explanation, skips labelling and explaining, and still spends the 3 units when no evidence remains", async () => {
      const ownUrl = "https://www.cnnindonesia.com/ekonomi/bi-rate-6-persen";
      const { storyId } = await seedStory({ sourceUrls: [ownUrl] });
      const factChecker = createFakeFactChecker();
      const stanceLabeller = createFakeStanceLabeller();
      const app = buildApp({
        factChecker,
        stanceLabeller,
        webSearcher: createFakeWebSearcher([webResult(1, ownUrl)]),
      });

      const res = await post(app, storyId);

      expect(res.status).toBe(201);
      expect(res.body.data.factCheck).toMatchObject({
        assessment: "UNCLEAR",
        confidence: null,
        explanation: FACT_CHECK_NO_EVIDENCE_EXPLANATION,
        evidence: [],
        claim: CLAIM,
      });
      expect(stanceLabeller.label).not.toHaveBeenCalled();
      expect(factChecker.explain).not.toHaveBeenCalled();
      expect(await quotaUsed(userAId)).toBe(3);
      expect(res.body.data.quota.used).toBe(3);
    });

    it("gives UNCLEAR without labelling when the search returns nothing", async () => {
      const { storyId } = await seedStory();
      const stanceLabeller = createFakeStanceLabeller();
      const app = buildApp({
        stanceLabeller,
        webSearcher: createFakeWebSearcher([]),
      });

      const res = await post(app, storyId);

      expect(res.status).toBe(201);
      expect(res.body.data.factCheck).toMatchObject({
        assessment: "UNCLEAR",
        confidence: null,
      });
      expect(stanceLabeller.label).not.toHaveBeenCalled();
    });

    it("sanitises the explanation", async () => {
      const { storyId } = await seedStory();
      const factChecker = createFakeFactChecker({
        explanation: "【1†sumber】Didukung oleh dua laporan [1][2] independen.",
      });
      const app = buildApp({ factChecker });

      const res = await post(app, storyId);

      expect(res.body.data.factCheck.explanation).toBe(
        "Didukung oleh dua laporan independen.",
      );
    });
  });

  describe("fact-checker search", () => {
    function completedLog(infos: LogEntry[]) {
      return infos.find((e) => e.message === "Fact-check completed")?.context;
    }

    it("labels, counts and returns a fact-checker result found only by the fact-checker search", async () => {
      const { storyId } = await seedStory();
      const { logger, infos, warns } = createRecordingLogger();
      const factChecker = createFakeFactChecker();
      const stanceLabeller = createFakeStanceLabeller({
        [LIPUTAN6_CEK_FAKTA]: "CONTRADICTS",
      });
      const app = buildApp({
        factChecker,
        stanceLabeller,
        webSearcher: createFakeWebSearcher(
          pages(blog(1), blog(2)),
          pages(LIPUTAN6_CEK_FAKTA),
        ),
        logger,
      });

      const res = await post(app, storyId);

      expect(res.status).toBe(201);
      expect(
        stanceLabeller.label.mock.calls[0][0].sources.map((e) => e.url),
      ).toEqual([LIPUTAN6_CEK_FAKTA, blog(1), blog(2)]);
      expect(res.body.data.factCheck.evidence).toContainEqual({
        title: "Hasil 1",
        url: LIPUTAN6_CEK_FAKTA,
        siteName: "liputan6.com",
        stance: "CONTRADICTS",
        tier: "TIER_1",
        isFactChecker: true,
      });
      expect(res.body.data.factCheck).toMatchObject({
        assessment: "CONTRADICTED",
        confidence: "LOW",
      });
      expect(factChecker.explain.mock.calls[0][0].sources).toContainEqual(
        expect.objectContaining({
          url: LIPUTAN6_CEK_FAKTA,
          isFactChecker: true,
        }),
      );
      expect(completedLog(infos)).toMatchObject({
        generalResultCount: 2,
        factCheckerResultCount: 1,
        evidenceCount: 3,
        siteCounts: {
          SUPPORTS: { TIER_1: 0, TIER_2: 0, UNKNOWN: 2 },
          CONTRADICTS: { TIER_1: 1, TIER_2: 0, UNKNOWN: 0 },
          IRRELEVANT: { TIER_1: 0, TIER_2: 0, UNKNOWN: 0 },
        },
      });
      expect(warns).toEqual([]);
    });

    it("labels a page found by both searches once, after normalising its URL", async () => {
      const { storyId } = await seedStory();
      const { logger, infos } = createRecordingLogger();
      const stanceLabeller = createFakeStanceLabeller();
      const app = buildApp({
        stanceLabeller,
        webSearcher: createFakeWebSearcher(
          pages(`${TEMPO_CEK_FAKTA}/?utm_source=x`, blog(2)),
          pages(TEMPO_CEK_FAKTA),
        ),
        logger,
      });

      const res = await post(app, storyId);

      expect(res.status).toBe(201);
      expect(
        stanceLabeller.label.mock.calls[0][0].sources.map((e) => e.url),
      ).toEqual([TEMPO_CEK_FAKTA, blog(2)]);
      expect(
        res.body.data.factCheck.evidence.map(
          (e: { url: string; isFactChecker: boolean }) => [
            e.url,
            e.isFactChecker,
          ],
        ),
      ).toEqual([
        [TEMPO_CEK_FAKTA, true],
        [blog(2), false],
      ]);
      expect(completedLog(infos)).toMatchObject({
        generalResultCount: 2,
        factCheckerResultCount: 1,
        evidenceCount: 2,
      });
    });

    it("keeps fact-checker results first when the 12-site cap applies", async () => {
      const { storyId } = await seedStory();
      const stanceLabeller = createFakeStanceLabeller();
      const generalResults = Array.from({ length: 14 }, (_, idx) =>
        webResult(idx + 1),
      );
      const app = buildApp({
        stanceLabeller,
        webSearcher: createFakeWebSearcher(
          generalResults,
          pages(LIPUTAN6_CEK_FAKTA, TEMPO_CEK_FAKTA),
        ),
      });

      const res = await post(app, storyId);

      expect(res.status).toBe(201);
      const labelledUrls = stanceLabeller.label.mock.calls[0][0].sources.map(
        (e) => e.url,
      );
      expect(labelledUrls).toHaveLength(12);
      expect(labelledUrls.slice(0, 2)).toEqual([
        LIPUTAN6_CEK_FAKTA,
        TEMPO_CEK_FAKTA,
      ]);
      expect(labelledUrls).not.toContain(blog(11));
      const evidenceUrls = res.body.data.factCheck.evidence.map(
        (e: { url: string }) => e.url,
      );
      expect(evidenceUrls).toHaveLength(12);
      expect(evidenceUrls).toEqual(
        expect.arrayContaining([LIPUTAN6_CEK_FAKTA, TEMPO_CEK_FAKTA]),
      );
    });

    it("drops fact-checker results on the Story's own Publisher sites", async () => {
      const { storyId } = await seedStory({
        sourceUrls: ["https://www.liputan6.com/bisnis/read/6000000/bi-rate"],
      });
      const { logger, infos } = createRecordingLogger();
      const stanceLabeller = createFakeStanceLabeller();
      const app = buildApp({
        stanceLabeller,
        webSearcher: createFakeWebSearcher(
          pages(blog(1)),
          pages(LIPUTAN6_CEK_FAKTA, TEMPO_CEK_FAKTA),
        ),
        logger,
      });

      const res = await post(app, storyId);

      expect(res.status).toBe(201);
      expect(
        stanceLabeller.label.mock.calls[0][0].sources.map((e) => e.url),
      ).toEqual([TEMPO_CEK_FAKTA, blog(1)]);
      expect(completedLog(infos)).toMatchObject({
        droppedOwnSourceCount: 1,
        droppedPublisherSiteCount: 1,
      });
    });

    it("completes on the general results alone with a warn log when the fact-checker search fails, spending 3 units", async () => {
      const { storyId } = await seedStory();
      const { logger, infos, warns } = createRecordingLogger();
      const webSearcher = {
        search: vi.fn<WebSearcher["search"]>(async (_query, options) => {
          if (options.includeDomains) {
            throw new Error("tavily 429");
          }
          return pages(blog(1), REUTERS);
        }),
      };
      const app = buildApp({ webSearcher, logger });

      const res = await post(app, storyId);

      expect(res.status).toBe(201);
      expect(
        res.body.data.factCheck.evidence.map((e: { url: string }) => e.url),
      ).toEqual([REUTERS, blog(1)]);
      expect(await quotaUsed(userAId)).toBe(3);
      expect(warns).toContainEqual({
        message: "Fact-checker search failed",
        context: { storyId, errorName: "Error" },
      });
      expect(completedLog(infos)).toMatchObject({
        generalResultCount: 2,
        factCheckerResultCount: null,
        evidenceCount: 2,
      });
    });

    it("completes on the general results alone with a warn log when the fact-checker search returns nothing", async () => {
      const { storyId } = await seedStory();
      const { logger, infos, warns } = createRecordingLogger();
      const app = buildApp({
        webSearcher: createFakeWebSearcher(pages(blog(1)), []),
        logger,
      });

      const res = await post(app, storyId);

      expect(res.status).toBe(201);
      expect(res.body.data.factCheck.evidence).toHaveLength(1);
      expect(warns).toContainEqual({
        message: "Fact-checker search returned no results",
        context: { storyId },
      });
      expect(completedLog(infos)).toMatchObject({
        generalResultCount: 1,
        factCheckerResultCount: 0,
      });
    });
  });

  describe("batched stance labelling", () => {
    /**
     * A JSON completer behind the real stance labeller: batches whose first
     * source index is in `failingFirstIndices` come back unusable (after the
     * completer's own retry), every other source SUPPORTS the claim.
     */
    function createBatchLabeller(
      failingFirstIndices: readonly number[],
      logger: Logger,
    ): StanceLabeller {
      const completeJson: OpenRouterJsonCompleter = async (jsonRequest) => {
        const indices = [
          ...jsonRequest.userMessage.matchAll(/<source index="(\d+)">/g),
        ].map((match) => Number(match[1]));
        if (failingFirstIndices.includes(indices[0])) {
          throw new UnusableCompletionError(
            "factCheckStance",
            "length",
            "FlakyProvider",
            { promptTokens: 400, completionTokens: 4096, totalTokens: 4496 },
          );
        }
        return {
          value: jsonRequest.parser.parse({
            labels: indices.map((index) => ({ index, stance: "SUPPORTS" })),
          }),
          model: "fake-labeller",
          usage: { promptTokens: 200, completionTokens: 10, totalTokens: 210 },
        };
      };
      return createStanceLabeller(completeJson, {
        model: "fake-labeller",
        logger,
      });
    }

    // Six sites: batch 0 holds the four Tier 1/2 sites, batch 1 two blogs.
    const SIX_SITES = pages(REUTERS, AP_NEWS, KOMPAS, TEMPO, blog(5), blog(6));

    it("still returns 201 with a result when one batch fails, labelling its sources irrelevant and logging degradedBatches", async () => {
      const { storyId } = await seedStory();
      const { logger, infos, warns } = createRecordingLogger();
      const app = buildApp({
        stanceLabeller: createBatchLabeller([5], logger),
        webSearcher: createFakeWebSearcher(SIX_SITES),
        logger,
      });

      const res = await post(app, storyId);

      expect(res.status).toBe(201);
      expect(res.body.data.factCheck).toMatchObject({
        assessment: "SUPPORTED",
        confidence: "HIGH",
      });
      expect(
        res.body.data.factCheck.evidence.map((e: { url: string }) => e.url),
      ).toEqual([REUTERS, AP_NEWS, KOMPAS, TEMPO]);
      expect(await quotaUsed(userAId)).toBe(3);
      expect(
        infos.find((e) => e.message === "Fact-check completed")?.context,
      ).toMatchObject({
        degradedBatches: 1,
        labellerModel: "fake-labeller",
        siteCounts: {
          SUPPORTS: { TIER_1: 2, TIER_2: 2, UNKNOWN: 0 },
          IRRELEVANT: { TIER_1: 0, TIER_2: 0, UNKNOWN: 2 },
        },
        // 120 claim + 210 good batch + 4496 failed batch + 360 explain.
        totalTokens: 5186,
      });
      expect(warns).toContainEqual({
        message: "Stance batch failed; its sources count as IRRELEVANT",
        context: {
          model: "fake-labeller",
          batchIndex: 1,
          sourceCount: 2,
          reason: "length",
          provider: "FlakyProvider",
        },
      });
      const allLogs = JSON.stringify([...infos, ...warns]);
      expect(allLogs).not.toContain(CLAIM);
      expect(allLogs).not.toContain(SECRET_SNIPPET);
    });

    it("logs degradedBatches 0 when every batch is labelled", async () => {
      const { storyId } = await seedStory();
      const { logger, infos } = createRecordingLogger();
      const app = buildApp({
        stanceLabeller: createBatchLabeller([], logger),
        webSearcher: createFakeWebSearcher(SIX_SITES),
        logger,
      });

      expect((await post(app, storyId)).status).toBe(201);
      expect(
        infos.find((e) => e.message === "Fact-check completed")?.context,
      ).toMatchObject({ degradedBatches: 0 });
    });

    it("fails with 502, refunds and logs the failing operation, reason and provider when every batch fails", async () => {
      const { storyId } = await seedStory();
      const { logger, errors } = createRecordingLogger();
      const app = buildApp({
        stanceLabeller: createBatchLabeller([1, 5], logger),
        webSearcher: createFakeWebSearcher(SIX_SITES),
        logger,
      });

      const res = await post(app, storyId);

      expect(res.status).toBe(502);
      expect(res.body.error.code).toBe("AI_PROVIDER_ERROR");
      expect(await quotaUsed(userAId)).toBe(0);
      expect(await prisma.factCheck.count()).toBe(0);
      expect(errors).toContainEqual({
        message: "Fact-check failed",
        context: {
          storyId,
          errorName: "UnusableCompletionError",
          operation: "factCheckStance",
          reason: "length",
          provider: "FlakyProvider",
        },
      });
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

    function failingLabeller() {
      const stanceLabeller = createFakeStanceLabeller();
      stanceLabeller.label.mockRejectedValue(new Error("malformed json"));
      return {
        stanceLabeller,
        webSearcher: createFakeWebSearcher([webResult(1)]),
      };
    }

    function failingExplain() {
      const factChecker = createFakeFactChecker();
      factChecker.explain.mockRejectedValue(new Error("malformed json"));
      return {
        factChecker,
        webSearcher: createFakeWebSearcher([webResult(1)]),
      };
    }

    function emptyExplanation() {
      return {
        factChecker: createFakeFactChecker({ explanation: "[1][2]" }),
        webSearcher: createFakeWebSearcher([webResult(1)]),
      };
    }

    function failingGeneralSearch() {
      const webSearcher: WebSearcher = {
        search: vi.fn<WebSearcher["search"]>(async (_query, options) => {
          if (options.includeDomains) {
            return pages(LIPUTAN6_CEK_FAKTA);
          }
          throw new Error("tavily 432");
        }),
      };
      return { factChecker: createFakeFactChecker(), webSearcher };
    }

    it.each([
      ["stateClaim throws", failingStateClaim],
      ["the web search throws", failingSearch],
      [
        "the general search throws while the fact-checker search succeeds",
        failingGeneralSearch,
      ],
      ["the stance labeller throws", failingLabeller],
      ["explain throws", failingExplain],
      ["the explanation is empty after sanitising", emptyExplanation],
    ])(
      "returns 502 AI_PROVIDER_ERROR, refunds the 3 units and leaves no row when %s",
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
      expect(await quotaUsed(userAId)).toBe(3);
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
      const app = buildApp({ factChecker, dailyQuotaLimit: 3 });
      expect((await post(app, firstStory)).status).toBe(201);
      factChecker.stateClaim.mockClear();

      const res = await post(app, secondStory);

      expect(res.status).toBe(429);
      expect(res.body.error.code).toBe("RATE_LIMITED");
      expect(res.body.error.details).toEqual({
        used: 3,
        limit: 3,
        remaining: 0,
        unlimited: false,
        resetsAt: expect.any(String),
      });
      expect(factChecker.stateClaim).not.toHaveBeenCalled();
      expect(
        await prisma.factCheck.count({ where: { storyId: secondStory } }),
      ).toBe(0);
      expect(await quotaUsed(userAId)).toBe(3);
    });

    it("runs with exactly 3 units left and leaves 0", async () => {
      const { storyId } = await seedStory();
      await seedQuota(userAId, 12);
      const app = buildApp({});

      const res = await post(app, storyId);

      expect(res.status).toBe(201);
      expect(res.body.data.quota).toMatchObject({
        used: 15,
        limit: 15,
        remaining: 0,
      });
      expect(await quotaUsed(userAId)).toBe(15);
    });

    it("returns 429 with only 2 units left, charging nothing and leaving no row", async () => {
      const { storyId } = await seedStory();
      await seedQuota(userAId, 13);
      const factChecker = createFakeFactChecker();
      const app = buildApp({ factChecker });

      const res = await post(app, storyId);

      expect(res.status).toBe(429);
      expect(res.body.error.code).toBe("RATE_LIMITED");
      expect(res.body.error.details).toEqual({
        used: 13,
        limit: 15,
        remaining: 2,
        unlimited: false,
        resetsAt: expect.any(String),
      });
      expect(factChecker.stateClaim).not.toHaveBeenCalled();
      expect(await prisma.factCheck.count()).toBe(0);
      expect(await quotaUsed(userAId)).toBe(13);
      expect((await get(app, storyId)).body.data).toMatchObject({
        factCheck: null,
        pending: false,
      });
    });

    it("refunds exactly 3 units when a run fails, keeping earlier usage", async () => {
      const { storyId } = await seedStory();
      await seedQuota(userAId, 5);
      const factChecker = createFakeFactChecker();
      factChecker.explain.mockRejectedValue(new Error("llm down"));
      const app = buildApp({ factChecker });

      const res = await post(app, storyId);

      expect(res.status).toBe(502);
      expect(await quotaUsed(userAId)).toBe(5);
      expect(await prisma.factCheck.count()).toBe(0);
    });

    it("charges, refunds and shows a custom cost from the factCheckQuotaCost dep", async () => {
      const { storyId: firstStory } = await seedStory({
        digestDate: "2026-12-13",
      });
      const { storyId: secondStory } = await seedStory();
      await seedQuota(userBId, 11);
      const factChecker = createFakeFactChecker();
      const app = buildApp({ factChecker, factCheckQuotaCost: 5 });

      expect((await get(app, firstStory)).body.data.quotaCost).toBe(5);

      const ran = await post(app, firstStory);
      expect(ran.status).toBe(201);
      expect(ran.body.data.quota).toMatchObject({ used: 5, remaining: 10 });
      expect(await quotaUsed(userAId)).toBe(5);

      factChecker.explain.mockRejectedValueOnce(new Error("llm down"));
      expect((await post(app, secondStory)).status).toBe(502);
      expect(await quotaUsed(userAId)).toBe(5);

      const refused = await post(app, secondStory, "token-b");
      expect(refused.status).toBe(429);
      expect(refused.body.error.details).toMatchObject({
        used: 11,
        remaining: 4,
      });
      expect(await quotaUsed(userBId)).toBe(11);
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
      expect(res.body.error.details.quotaCost).toBe(3);
      expect(res.body.error.details.factCheck).toMatchObject({
        storyId,
        assessment: "SUPPORTED",
        confidence: "LOW",
        checker: { displayName: "Orlando" },
      });
      expect(factChecker.stateClaim).not.toHaveBeenCalled();
      expect(await quotaUsed(userBId)).toBe(0);
      expect(await prisma.factCheck.count()).toBe(1);
    });
  });

  describe("re-check", () => {
    const LEASE_MS = 2 * 60_000;
    const COOLDOWN_MS = 6 * HOUR_MS;
    const OLD_EVIDENCE = [
      {
        title: "Lama",
        url: "https://www.blog9.org/berita/9",
        siteName: "blog9.org",
        stance: "SUPPORTS",
        tier: "UNKNOWN",
        isFactChecker: false,
      },
    ];

    type SeededResult = {
      assessment: "SUPPORTED" | "DISPUTED" | "CONTRADICTED" | "UNCLEAR";
      confidence: "HIGH" | "MEDIUM" | "LOW" | null;
      completedAt: Date;
    };

    /** A COMPLETED result credited to User C ("Citra"), checked at the Story's current `updatedAt`. */
    async function seedResult(
      storyId: string,
      result: SeededResult,
    ): Promise<{ storyUpdatedAtChecked: Date }> {
      await prisma.user.upsert({
        where: { id: userCId },
        create: {
          id: userCId,
          email: "c-private@example.com",
          displayName: "Citra",
        },
        update: {},
      });
      const { updatedAt } = await prisma.story.findUniqueOrThrow({
        where: { id: storyId },
        select: { updatedAt: true },
      });
      await prisma.factCheck.create({
        data: {
          storyId,
          checkerId: userCId,
          status: "COMPLETED",
          leaseExpiresAt: result.completedAt,
          storyUpdatedAtChecked: updatedAt,
          claim: "Klaim lama.",
          assessment: result.assessment,
          confidence: result.confidence,
          explanation: "Penjelasan lama.",
          evidence: OLD_EVIDENCE,
          model: "old-model",
          completedAt: result.completedAt,
        },
      });
      return { storyUpdatedAtChecked: updatedAt };
    }

    const OLD_RESULT = {
      claim: "Klaim lama.",
      explanation: "Penjelasan lama.",
      evidence: OLD_EVIDENCE,
      checker: { displayName: "Citra" },
    };

    async function touchStory(storyId: string): Promise<Date> {
      const { updatedAt } = await prisma.story.update({
        where: { id: storyId },
        data: { summary: "BI mempertahankan BI Rate; ada pembaruan." },
        select: { updatedAt: true },
      });
      return updatedAt;
    }

    function gateStateClaim(factChecker: FakeFactChecker): () => void {
      let open: () => void = () => {};
      const gate = new Promise<void>((resolve) => {
        open = resolve;
      });
      const defaultStateClaim = factChecker.stateClaim.getMockImplementation()!;
      factChecker.stateClaim.mockImplementationOnce(async (story, options) => {
        await gate;
        return defaultStateClaim(story, options);
      });
      return open;
    }

    describe("recheck on GET", () => {
      it("is not allowed with no FactCheck", async () => {
        const { storyId } = await seedStory();

        const res = await get(buildApp({}), storyId);

        expect(res.body.data.recheck).toEqual(NO_RECHECK);
      });

      it.each([
        ["MEDIUM", "SUPPORTED", "MEDIUM"],
        ["HIGH", "CONTRADICTED", "HIGH"],
      ] as const)(
        "is not allowed and has no availableAt for a %s result on an unchanged Story",
        async (_name, assessment, confidence) => {
          const { storyId } = await seedStory();
          await seedResult(storyId, {
            assessment,
            confidence,
            completedAt: new Date(fixedNow.getTime() - 30 * 24 * HOUR_MS),
          });

          const res = await get(buildApp({}), storyId);

          expect(res.body.data.recheck).toEqual(NO_RECHECK);
        },
      );

      it("gives a weak result's availableAt before the cooldown, then WEAK_RESULT once it has passed, to a Guest too", async () => {
        const { storyId } = await seedStory();
        const completedAt = new Date(fixedNow.getTime() - HOUR_MS);
        await seedResult(storyId, {
          assessment: "UNCLEAR",
          confidence: null,
          completedAt,
        });
        const availableAt = new Date(completedAt.getTime() + COOLDOWN_MS);
        let clock = fixedNow;
        const app = buildApp({ now: () => clock });

        expect((await get(app, storyId)).body.data.recheck).toEqual({
          allowed: false,
          reason: null,
          availableAt: availableAt.toISOString(),
        });

        clock = availableAt;
        expect((await get(app, storyId)).body.data.recheck).toEqual({
          allowed: true,
          reason: "WEAK_RESULT",
          availableAt: availableAt.toISOString(),
        });
      });

      it("gives STORY_UPDATED once the Story was updated after the check, whatever the result", async () => {
        const { storyId } = await seedStory();
        await seedResult(storyId, {
          assessment: "SUPPORTED",
          confidence: "HIGH",
          completedAt: fixedNow,
        });
        await touchStory(storyId);

        const res = await get(buildApp({}), storyId);

        expect(res.body.data.recheck).toEqual({
          allowed: true,
          reason: "STORY_UPDATED",
          availableAt: null,
        });
        expect(res.body.data.factCheck).toMatchObject(OLD_RESULT);
      });
    });

    describe.each([
      ["UNCLEAR", "UNCLEAR", null],
      ["LOW", "SUPPORTED", "LOW"],
    ] as const)("a %s result", (_name, assessment, confidence) => {
      it("is refused with 409 and the existing result one millisecond before the 6 hours, charging nothing", async () => {
        const { storyId } = await seedStory();
        const completedAt = new Date(fixedNow.getTime() - COOLDOWN_MS + 1);
        await seedResult(storyId, { assessment, confidence, completedAt });
        const factChecker = createFakeFactChecker();
        const app = buildApp({ factChecker });

        const res = await post(app, storyId);

        expect(res.status).toBe(409);
        expect(res.body.error.code).toBe("CONFLICT");
        expect(res.body.error.details).toEqual({
          factCheck: expect.objectContaining({
            ...OLD_RESULT,
            assessment,
            confidence,
          }),
          pending: false,
          recheck: {
            allowed: false,
            reason: null,
            availableAt: new Date(
              completedAt.getTime() + COOLDOWN_MS,
            ).toISOString(),
          },
          quotaCost: 3,
        });
        expect(factChecker.stateClaim).not.toHaveBeenCalled();
        expect(await quotaUsed(userAId)).toBe(0);
        expect(
          await prisma.factCheck.findUniqueOrThrow({ where: { storyId } }),
        ).toMatchObject({ status: "COMPLETED", checkerId: userCId });
      });

      it("is re-checked once 6 hours have passed: the new result and Checker replace it and the new Checker pays 3 units", async () => {
        const { storyId } = await seedStory();
        const { storyUpdatedAtChecked } = await seedResult(storyId, {
          assessment,
          confidence,
          completedAt: new Date(fixedNow.getTime() - COOLDOWN_MS),
        });
        const { logger, infos } = createRecordingLogger();
        const app = buildApp({ logger });

        const res = await post(app, storyId);

        expect(res.status).toBe(201);
        expect(res.body.data.factCheck).toMatchObject({
          claim: CLAIM,
          assessment: "SUPPORTED",
          confidence: "LOW",
          completedAt: fixedNow.toISOString(),
          checker: { displayName: "Orlando" },
        });
        expect(res.body.data.quota).toMatchObject({ used: 3 });
        expect(await quotaUsed(userAId)).toBe(3);
        expect(await quotaUsed(userCId)).toBe(0);
        const rows = await prisma.factCheck.findMany({ where: { storyId } });
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
          status: "COMPLETED",
          checkerId: userAId,
          previousCheckerId: null,
          claim: CLAIM,
          completedAt: fixedNow,
          storyUpdatedAtChecked,
        });
        expect(infos).toContainEqual(
          expect.objectContaining({
            message: "Fact-check completed",
            context: expect.objectContaining({
              isRecheck: true,
              recheckReason: "WEAK_RESULT",
            }),
          }),
        );
        expect((await get(app, storyId)).body.data.recheck).toEqual({
          allowed: false,
          reason: null,
          availableAt: new Date(fixedNow.getTime() + COOLDOWN_MS).toISOString(),
        });
      });
    });

    it.each([
      ["MEDIUM", "SUPPORTED", "MEDIUM"],
      ["HIGH", "SUPPORTED", "HIGH"],
      ["DISPUTED MEDIUM", "DISPUTED", "MEDIUM"],
    ] as const)(
      "refuses to re-check a %s result on an unchanged Story, however old, charging nothing",
      async (_name, assessment, confidence) => {
        const { storyId } = await seedStory();
        await seedResult(storyId, {
          assessment,
          confidence,
          completedAt: new Date(fixedNow.getTime() - 30 * 24 * HOUR_MS),
        });
        const factChecker = createFakeFactChecker();
        const app = buildApp({ factChecker });

        const res = await post(app, storyId);

        expect(res.status).toBe(409);
        expect(res.body.error.details).toMatchObject({
          factCheck: { ...OLD_RESULT, assessment, confidence },
          pending: false,
          recheck: NO_RECHECK,
        });
        expect(factChecker.stateClaim).not.toHaveBeenCalled();
        expect(await quotaUsed(userAId)).toBe(0);
      },
    );

    it("re-checks a HIGH result after the Story is updated in place, recording the new updatedAt", async () => {
      const { storyId } = await seedStory();
      await seedResult(storyId, {
        assessment: "SUPPORTED",
        confidence: "HIGH",
        completedAt: fixedNow,
      });
      const updatedAt = await touchStory(storyId);
      const { logger, infos } = createRecordingLogger();
      const app = buildApp({ logger });

      const res = await post(app, storyId);

      expect(res.status).toBe(201);
      expect(res.body.data.factCheck).toMatchObject({
        claim: CLAIM,
        checker: { displayName: "Orlando" },
      });
      expect(await quotaUsed(userAId)).toBe(3);
      expect(
        await prisma.factCheck.findUniqueOrThrow({ where: { storyId } }),
      ).toMatchObject({
        status: "COMPLETED",
        checkerId: userAId,
        storyUpdatedAtChecked: updatedAt,
      });
      expect(infos).toContainEqual(
        expect.objectContaining({
          context: expect.objectContaining({
            isRecheck: true,
            recheckReason: "STORY_UPDATED",
          }),
        }),
      );
      // The new result is LOW, so only the weak-result rule can apply again.
      expect((await get(app, storyId)).body.data.recheck).toMatchObject({
        allowed: false,
        reason: null,
      });
    });

    it("keeps the old result visible on GET and on Story cards while the re-check runs, sends a second reader to 202, then shows the new result", async () => {
      const { storyId } = await seedStory();
      await seedResult(storyId, {
        assessment: "UNCLEAR",
        confidence: null,
        completedAt: new Date(fixedNow.getTime() - COOLDOWN_MS),
      });
      const factChecker = createFakeFactChecker();
      const openGate = gateStateClaim(factChecker);
      const app = buildApp({ factChecker });

      const first = post(app, storyId, "token-a").then((res) => res);
      await vi.waitFor(
        () => {
          expect(factChecker.stateClaim).toHaveBeenCalledTimes(1);
        },
        { interval: 5 },
      );

      const during = await get(app, storyId);
      expect(during.body.data).toMatchObject({
        factCheck: { ...OLD_RESULT, assessment: "UNCLEAR", confidence: null },
        pending: true,
        recheck: NO_RECHECK,
      });
      const cards = await request(app).get("/api/v1/digest?date=2026-12-14");
      expect(cards.body.data.items[0].factCheckSummary).toEqual({
        assessment: "UNCLEAR",
        confidence: null,
      });
      // The row is PENDING and still holds the previous result.
      expect(
        await prisma.factCheck.findUniqueOrThrow({ where: { storyId } }),
      ).toMatchObject({
        status: "PENDING",
        checkerId: userAId,
        previousCheckerId: userCId,
        claim: "Klaim lama.",
      });

      const second = await post(app, storyId, "token-b");
      expect(second.status).toBe(202);
      expect(second.body.data).toEqual({ status: "PENDING" });
      expect(await quotaUsed(userBId)).toBe(0);

      openGate();
      expect((await first).status).toBe(201);
      expect((await get(app, storyId)).body.data).toMatchObject({
        factCheck: {
          claim: CLAIM,
          assessment: "SUPPORTED",
          checker: { displayName: "Orlando" },
        },
        pending: false,
      });
      expect(await quotaUsed(userAId)).toBe(3);
      expect(await quotaUsed(userBId)).toBe(0);
      expect(factChecker.stateClaim).toHaveBeenCalledTimes(1);
    });

    it("restores the old result and Checker and refunds the 3 units when the re-check fails", async () => {
      const { storyId } = await seedStory();
      const completedAt = new Date(fixedNow.getTime() - COOLDOWN_MS);
      const { storyUpdatedAtChecked } = await seedResult(storyId, {
        assessment: "SUPPORTED",
        confidence: "LOW",
        completedAt,
      });
      await seedQuota(userAId, 5);
      const factChecker = createFakeFactChecker();
      factChecker.explain.mockRejectedValue(new Error("llm down"));
      const app = buildApp({ factChecker });

      const res = await post(app, storyId);

      expect(res.status).toBe(502);
      expect(res.body.error.code).toBe("AI_PROVIDER_ERROR");
      expect(await quotaUsed(userAId)).toBe(5);
      expect(
        await prisma.factCheck.findUniqueOrThrow({ where: { storyId } }),
      ).toMatchObject({
        status: "COMPLETED",
        checkerId: userCId,
        previousCheckerId: null,
        claim: "Klaim lama.",
        assessment: "SUPPORTED",
        confidence: "LOW",
        model: "old-model",
        completedAt,
        storyUpdatedAtChecked,
      });
      expect((await get(app, storyId)).body.data).toMatchObject({
        factCheck: { ...OLD_RESULT, completedAt: completedAt.toISOString() },
        pending: false,
        recheck: { allowed: true, reason: "WEAK_RESULT" },
      });
    });

    it("restores the old result when the re-checking reader is out of quota", async () => {
      const { storyId } = await seedStory();
      await seedResult(storyId, {
        assessment: "UNCLEAR",
        confidence: null,
        completedAt: new Date(fixedNow.getTime() - COOLDOWN_MS),
      });
      const app = buildApp({ dailyQuotaLimit: 0 });

      const res = await post(app, storyId);

      expect(res.status).toBe(429);
      expect(
        await prisma.factCheck.findUniqueOrThrow({ where: { storyId } }),
      ).toMatchObject({
        status: "COMPLETED",
        checkerId: userCId,
        previousCheckerId: null,
      });
      expect((await get(app, storyId)).body.data.factCheck).toMatchObject(
        OLD_RESULT,
      );
    });

    it("restores the old result and charges nothing when the re-checking reader has only 2 units left", async () => {
      const { storyId } = await seedStory();
      await seedResult(storyId, {
        assessment: "UNCLEAR",
        confidence: null,
        completedAt: new Date(fixedNow.getTime() - COOLDOWN_MS),
      });
      await seedQuota(userAId, 13);
      const factChecker = createFakeFactChecker();
      const app = buildApp({ factChecker });

      const res = await post(app, storyId);

      expect(res.status).toBe(429);
      expect(factChecker.stateClaim).not.toHaveBeenCalled();
      expect(await quotaUsed(userAId)).toBe(13);
      expect(
        await prisma.factCheck.findUniqueOrThrow({ where: { storyId } }),
      ).toMatchObject({
        status: "COMPLETED",
        checkerId: userCId,
        previousCheckerId: null,
      });
    });

    it("restores the old result when a re-check's lease expires, refunds the stale Checker, and lets the next reader re-check", async () => {
      const { storyId } = await seedStory();
      await prisma.user.create({
        data: { id: userBId, email: "b-private@example.com" },
      });
      // 3 for the crashed re-check plus 1 chat question.
      await prisma.dailyQuota.create({
        data: { userId: userBId, dateWib: "2026-12-14", usedCount: 4 },
      });
      await seedResult(storyId, {
        assessment: "UNCLEAR",
        confidence: null,
        completedAt: new Date(fixedNow.getTime() - COOLDOWN_MS),
      });
      // User B's re-check crashed: the row is PENDING under B's lease.
      await prisma.factCheck.update({
        where: { storyId },
        data: {
          status: "PENDING",
          checkerId: userBId,
          previousCheckerId: userCId,
          leaseExpiresAt: new Date(fixedNow.getTime() + LEASE_MS),
        },
      });
      let clock = fixedNow;
      const { logger, warns } = createRecordingLogger();
      const app = buildApp({ logger, now: () => clock });

      expect((await get(app, storyId)).body.data).toMatchObject({
        factCheck: OLD_RESULT,
        pending: true,
      });
      expect((await post(app, storyId)).status).toBe(202);

      clock = new Date(fixedNow.getTime() + LEASE_MS);
      expect((await get(app, storyId)).body.data).toMatchObject({
        factCheck: OLD_RESULT,
        pending: false,
        recheck: { allowed: true, reason: "WEAK_RESULT" },
      });

      const res = await post(app, storyId);

      expect(res.status).toBe(201);
      expect(res.body.data.factCheck.checker).toEqual({
        displayName: "Orlando",
      });
      expect(await quotaUsed(userBId)).toBe(1);
      expect(await quotaUsed(userAId)).toBe(3);
      expect(warns).toContainEqual(
        expect.objectContaining({
          message: "Reclaimed expired FactCheck lease",
          context: expect.objectContaining({
            staleCheckerRefunded: true,
            restoredPreviousResult: true,
          }),
        }),
      );
    });

    it("keeps the old result when a reader reclaims an expired re-check lease and its own re-check fails", async () => {
      const { storyId } = await seedStory();
      await prisma.user.create({
        data: { id: userBId, email: "b-private@example.com" },
      });
      // 3 for the crashed re-check plus 1 chat question.
      await prisma.dailyQuota.create({
        data: { userId: userBId, dateWib: "2026-12-14", usedCount: 4 },
      });
      const completedAt = new Date(fixedNow.getTime() - COOLDOWN_MS);
      await seedResult(storyId, {
        assessment: "UNCLEAR",
        confidence: null,
        completedAt,
      });
      await prisma.factCheck.update({
        where: { storyId },
        data: {
          status: "PENDING",
          checkerId: userBId,
          previousCheckerId: userCId,
          leaseExpiresAt: new Date(fixedNow.getTime() - 1),
        },
      });
      const factChecker = createFakeFactChecker();
      factChecker.stateClaim.mockRejectedValue(new Error("llm down"));
      const app = buildApp({ factChecker });

      const res = await post(app, storyId);

      expect(res.status).toBe(502);
      expect(await quotaUsed(userAId)).toBe(0);
      expect(await quotaUsed(userBId)).toBe(1);
      expect(
        await prisma.factCheck.findUniqueOrThrow({ where: { storyId } }),
      ).toMatchObject({
        status: "COMPLETED",
        checkerId: userCId,
        previousCheckerId: null,
        claim: "Klaim lama.",
        completedAt,
      });
      expect((await get(app, storyId)).body.data).toMatchObject({
        factCheck: OLD_RESULT,
        pending: false,
      });
    });

    it("drops a re-check's late result after its lease expired and another reader re-checked, refunding the stale Checker once", async () => {
      const { storyId } = await seedStory();
      await seedResult(storyId, {
        assessment: "SUPPORTED",
        confidence: "MEDIUM",
        completedAt: fixedNow,
      });
      await touchStory(storyId);
      const factChecker = createFakeFactChecker();
      const openGate = gateStateClaim(factChecker);
      let clock = fixedNow;
      const app = buildApp({ factChecker, now: () => clock });

      // User A's re-check after the update hangs past its lease.
      const slow = post(app, storyId, "token-a").then((res) => res);
      await vi.waitFor(
        () => {
          expect(factChecker.stateClaim).toHaveBeenCalledTimes(1);
        },
        { interval: 5 },
      );
      expect(await quotaUsed(userAId)).toBe(3);

      clock = new Date(fixedNow.getTime() + LEASE_MS);
      expect((await get(app, storyId)).body.data).toMatchObject({
        factCheck: OLD_RESULT,
        pending: false,
        recheck: { allowed: true, reason: "STORY_UPDATED" },
      });
      const reader = await post(app, storyId, "token-b");

      expect(reader.status).toBe(201);
      expect(await quotaUsed(userAId)).toBe(0);
      expect(await quotaUsed(userBId)).toBe(3);

      openGate();
      expect((await slow).status).toBe(502);
      expect(await quotaUsed(userAId)).toBe(0);
      expect(await quotaUsed(userBId)).toBe(3);
      expect(
        await prisma.factCheck.findUniqueOrThrow({ where: { storyId } }),
      ).toMatchObject({
        status: "COMPLETED",
        checkerId: userBId,
        previousCheckerId: null,
        claim: CLAIM,
      });
    });
  });

  describe("a corrupt COMPLETED row with no Assessment", () => {
    async function seedCorruptRow(storyId: string): Promise<void> {
      await prisma.user.create({
        data: { id: userBId, email: "b-private@example.com" },
      });
      await prisma.dailyQuota.create({
        data: { userId: userBId, dateWib: "2026-12-14", usedCount: 3 },
      });
      await prisma.factCheck.create({
        data: {
          storyId,
          checkerId: userBId,
          status: "COMPLETED",
          leaseExpiresAt: fixedNow,
          storyUpdatedAtChecked: fixedNow,
          claim: "Klaim lama.",
          explanation: "Terkonfirmasi.",
          evidence: [
            { title: "Lama", url: "https://lama.example.org", siteName: "x" },
          ],
          completedAt: fixedNow,
        },
      });
    }

    it("shows the Story as unchecked", async () => {
      const { storyId } = await seedStory();
      await seedCorruptRow(storyId);
      const app = buildApp({});

      const res = await get(app, storyId);

      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({
        factCheck: null,
        pending: false,
        recheck: NO_RECHECK,
        quotaCost: 3,
        previousStoryFactCheck: null,
        enabled: true,
      });
      expect(res.text).not.toContain("Terkonfirmasi.");
    });

    it("lets a new run claim the Story and replace the row, without refunding the old Checker", async () => {
      const { storyId } = await seedStory();
      await seedCorruptRow(storyId);
      const app = buildApp({});

      const res = await post(app, storyId);

      expect(res.status).toBe(201);
      expect(res.body.data.factCheck).toMatchObject({
        assessment: "SUPPORTED",
        confidence: "LOW",
        checker: { displayName: "Orlando" },
      });
      const rows = await prisma.factCheck.findMany({ where: { storyId } });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        status: "COMPLETED",
        checkerId: userAId,
        assessment: "SUPPORTED",
      });
      expect(await quotaUsed(userAId)).toBe(3);
      expect(await quotaUsed(userBId)).toBe(3);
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
      // 3 for the claim plus 1 chat question.
      await prisma.dailyQuota.create({
        data: { userId: userBId, dateWib: "2026-12-14", usedCount: 4 },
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
      expect(await quotaUsed(userAId)).toBe(3);
      expect(await quotaUsed(userBId)).toBe(0);
      expect((await get(app, storyId)).body.data).toMatchObject({
        factCheck: {
          assessment: "SUPPORTED",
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
      expect(await quotaUsed(userBId)).toBe(4);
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
      expect(await quotaUsed(userBId)).toBe(1);
      expect(await quotaUsed(userAId)).toBe(3);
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

    it("refunds a stale Checker who has fewer than 3 units used down to 0, never below", async () => {
      const { storyId } = await seedStory();
      await seedQuota(userBId, 1);
      await prisma.factCheck.create({
        data: {
          storyId,
          checkerId: userBId,
          status: "PENDING",
          leaseExpiresAt: new Date(fixedNow.getTime() - 1),
          storyUpdatedAtChecked: new Date(),
        },
      });
      const app = buildApp({});

      expect((await post(app, storyId)).status).toBe(201);
      expect(await quotaUsed(userBId)).toBe(0);
      expect(await quotaUsed(userAId)).toBe(3);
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
      expect(await quotaUsed(userAId)).toBe(3);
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
      expect(await quotaUsed(userBId)).toBe(1);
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
      expect(await quotaUsed(userBId)).toBe(1);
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
      expect((await quotaUsed(userAId)) + (await quotaUsed(userBId))).toBe(3);
      expect(await prisma.factCheck.count()).toBe(1);
    });

    it("refunds the stale Checker exactly once when two readers race to reclaim one expired lease", async () => {
      const { storyId } = await seedStory();
      // 3 for the stale claim plus 1 chat question.
      await seedQuota(userCId, 4);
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
      expect((await quotaUsed(userAId)) + (await quotaUsed(userBId))).toBe(3);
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
      expect(await quotaUsed(userBId)).toBe(3);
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
      expect(await quotaUsed(userAId)).toBe(6);

      clock = new Date(fixedNow.getTime() + LEASE_MS);
      const reclaimer = await post(app, storyId, "token-b");
      expect(reclaimer.status).toBe(201);
      expect(await quotaUsed(userAId)).toBe(3);

      releaseSlowRun();
      const slowRes = await slow;

      expect(slowRes.status).toBe(502);
      expect(await quotaUsed(userAId)).toBe(3);
      expect(await quotaUsed(userBId)).toBe(3);
      expect(
        await prisma.factCheck.findUniqueOrThrow({ where: { storyId } }),
      ).toMatchObject({ status: "COMPLETED", checkerId: userBId });
      expect((await get(app, storyId)).body.data.factCheck.checker).toEqual({
        displayName: "Pembaca NewsBit",
      });
    });
  });
});
