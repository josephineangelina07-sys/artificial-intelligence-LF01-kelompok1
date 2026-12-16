import request from "supertest";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { createApp, type AppDeps } from "../src/app.js";
import { createPrismaClient } from "../src/db/prisma.js";
import { seedCanonicalTopics } from "../src/db/seedTopics.js";
import type { PrismaClient } from "../src/generated/prisma/client.js";
import type { AuthVerifier, AuthVerifyResult } from "../src/lib/auth.js";
import type {
  WebSearcher,
  WebSearchOptions,
  WebSearchResult,
} from "../src/lib/factCheck/tavily.js";
import type { ArticleExtractor } from "../src/lib/ingest/adapters.js";
import type {
  CustomTopicSynthesizer,
  SynthesisArticleInput,
} from "../src/lib/ingest/openrouter.js";
import type { Logger } from "../src/lib/logger.js";
import {
  DEFAULT_SUBJECT_CONFIG,
  type SubjectConfig,
} from "../src/lib/subjects/config.js";
import {
  createPrismaSubjectLookup,
  createSubjectKeywordGuard,
  type SubjectClassification,
} from "../src/lib/subjects/keywordGuard.js";
import {
  ensureTestDatabaseReady,
  getTestDatabaseUrl,
  resetDatabase,
} from "./helpers/db.js";

// Shared Subjects (ADR-0017): a signed-in User pays to turn a keyword into a
// public set of Stories; an existing Subject is reused for free.

const testDatabaseUrl = getTestDatabaseUrl();

const userAId = "11111111-1111-4111-8111-111111111111";
const userBId = "22222222-2222-4222-8222-222222222222";
const devId = "33333333-3333-4333-8333-333333333333";
// 10:00 WIB on 2026-12-16.
const fixedNow = new Date("2026-12-16T03:00:00.000Z");
const HOUR_MS = 60 * 60_000;
const KEYWORD = "banjir rob";
const TITLE = "Banjir Rob Pesisir";

const authVerifier: AuthVerifier = {
  async verifyToken(token: string): Promise<AuthVerifyResult> {
    const users: Record<string, AuthVerifyResult> = {
      "token-a": {
        ok: true,
        user: { id: userAId, email: "a@example.com", displayName: "A" },
      },
      "token-b": {
        ok: true,
        user: { id: userBId, email: "b@example.com", displayName: "B" },
      },
      "token-dev": {
        ok: true,
        user: { id: devId, email: "dev@example.com", displayName: "Dev" },
      },
    };
    return users[token] ?? { ok: false, reason: "invalid" };
  },
};
const A = { Authorization: "Bearer token-a" };
const B = { Authorization: "Bearer token-b" };
const DEV = { Authorization: "Bearer token-dev" };

function result(url: string, hoursAgo = 2): WebSearchResult {
  return {
    title: `Judul ${url}`,
    url,
    snippet: `Cuplikan ${url}`,
    siteName: new URL(url).hostname,
    publishedAt: new Date(fixedNow.getTime() - hoursAgo * HOUR_MS),
  };
}

const THREE_PUBLISHERS = [
  result("https://news.detik.com/berita/rob-1"),
  result("https://www.antaranews.com/berita/rob-2"),
  result("https://www.cnnindonesia.com/nasional/rob-3"),
];

function createRecordingLogger() {
  const entries: unknown[] = [];
  const logger: Logger = {
    info: (message, context) => entries.push({ message, context }),
    warn: (message, context) => entries.push({ message, context }),
    error: (message, context) => entries.push({ message, context }),
  };
  return { logger, entries };
}

/** One Story per article. */
function storyPerArticle(articles: readonly SynthesisArticleInput[]): string {
  return JSON.stringify({
    stories: articles.map((article, idx) => ({
      title: `Cerita ${idx + 1}`,
      summary: `Ringkasan ${idx + 1}`,
      brief: {
        highlights: [{ heading: "Inti", body: "Isi" }],
        whyItMatters: null,
        suggestedQuestions: [],
      },
      perspectiveComparison: [
        { sourceName: article.sourceName, angle: "Sudut" },
      ],
      sourceArticleIds: [article.id],
    })),
  });
}

function gate() {
  let release!: () => void;
  const opened = new Promise<void>((resolve) => {
    release = resolve;
  });
  let reached!: () => void;
  const waiting = new Promise<void>((resolve) => {
    reached = resolve;
  });
  return { opened, release, waiting, reached };
}

describe("Subjects HTTP seam (POST /api/v1/subjects, GET /api/v1/subjects/:id)", () => {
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

  interface Harness {
    classified: Array<{ keyword: string; candidateTitles: readonly string[] }>;
    searches: Array<{ query: string; options: WebSearchOptions }>;
    synthesized: Array<{
      subject: string;
      articles: SynthesisArticleInput[];
      maxStories: number;
    }>;
    entries: unknown[];
  }

  function buildApp(
    overrides: {
      results?: readonly WebSearchResult[];
      search?: () => Promise<void>;
      searchError?: boolean;
      synthesize?: (
        articles: readonly SynthesisArticleInput[],
      ) => string | Promise<string>;
      synthesizeError?: boolean;
      classify?: (input: {
        keyword: string;
        candidateTitles: readonly string[];
      }) => SubjectClassification | Promise<SubjectClassification>;
      config?: Partial<SubjectConfig>;
      app?: Partial<AppDeps>;
    } = {},
  ) {
    const harness: Harness = {
      classified: [],
      searches: [],
      synthesized: [],
      entries: [],
    };
    const { logger, entries } = createRecordingLogger();
    harness.entries = entries;
    const webSearcher: WebSearcher = {
      async search(query, options) {
        harness.searches.push({ query, options });
        await overrides.search?.();
        if (overrides.searchError) {
          throw new Error("tavily down");
        }
        return [...(overrides.results ?? THREE_PUBLISHERS)];
      },
    };
    const articleExtractor: ArticleExtractor = {
      async extract(url) {
        return { text: `Teks lengkap ${url}`, imageUrl: null };
      },
    };
    const customTopicSynthesizer: CustomTopicSynthesizer = {
      async synthesizeCustomTopic(subject, articles, options) {
        harness.synthesized.push({
          subject,
          articles: [...articles],
          maxStories: options.maxStories,
        });
        if (overrides.synthesizeError) {
          throw new Error("llm down");
        }
        return await (overrides.synthesize ?? storyPerArticle)(articles);
      },
    };
    const subjectKeywordGuard = createSubjectKeywordGuard({
      classifier: {
        async classify(input) {
          harness.classified.push(input);
          return await (
            overrides.classify ??
            (() => ({ allowed: true, title: TITLE, matchIndex: 0 }))
          )(input);
        },
      },
      subjects: createPrismaSubjectLookup(prisma),
      logger,
    });
    const app = createApp({
      prisma,
      logger,
      authVerifier,
      dailyQuotaLimit: 15,
      unlimitedQuotaEmails: new Set(["dev@example.com"]),
      now: () => fixedNow,
      webSearcher,
      articleExtractor,
      customTopicSynthesizer,
      subjectKeywordGuard,
      subjectConfig: { ...DEFAULT_SUBJECT_CONFIG, ...overrides.config },
      ...overrides.app,
    });
    return { app, harness };
  }

  async function waitForFinished(
    app: ReturnType<typeof buildApp>["app"],
    id: string,
  ) {
    return vi.waitFor(
      async () => {
        const res = await request(app).get(`/api/v1/subjects/${id}`);
        expect(["READY", "FAILED"]).toContain(res.body.data.subject.status);
        return res;
      },
      { timeout: 5_000, interval: 25 },
    );
  }

  async function usedUnits(userId: string, dateWib = "2026-12-16") {
    const row = await prisma.dailyQuota.findUnique({
      where: { userId_dateWib: { userId, dateWib } },
    });
    return row?.usedCount ?? 0;
  }

  async function seedSubject(key: string, title: string) {
    return prisma.subject.create({
      data: {
        key,
        title,
        status: "READY",
        lastCollectedAt: new Date(fixedNow.getTime() - HOUR_MS),
        lastOpenedAt: fixedNow,
      },
    });
  }

  it("charges 2 units and turns a keyword into a public Subject anyone can read", async () => {
    const { app, harness } = buildApp({
      results: [
        ...THREE_PUBLISHERS,
        result("https://www.kompas.com/rob-4"),
        result("https://news.detik.com/berita/rob-kemarin", 47),
        result("https://news.detik.com/berita/rob-lama", 49),
      ],
    });

    const post = await request(app)
      .post("/api/v1/subjects")
      .set(A)
      .send({ keyword: "  Banjir   Rob! " });
    expect(post.status).toBe(202);
    expect(post.body.data).toMatchObject({
      created: true,
      subject: {
        title: TITLE,
        status: "REQUESTED",
        failureReason: null,
        lastCollectedAt: null,
        isRefreshing: false,
        storyCount: 0,
      },
      quota: { used: 2, remaining: 13 },
    });
    expect(harness.classified).toEqual([
      { keyword: "Banjir Rob", candidateTitles: [] },
    ]);

    const id = post.body.data.subject.id as string;
    const done = await waitForFinished(app, id);
    expect(done.status).toBe(200);
    expect(done.body.data.subject).toEqual({
      id,
      title: TITLE,
      status: "READY",
      failureReason: null,
      lastCollectedAt: fixedNow.toISOString(),
      isRefreshing: false,
      storyCount: 4,
    });
    const stories = done.body.data.stories as Array<Record<string, unknown>>;
    expect(stories).toHaveLength(4);
    for (const story of stories) {
      expect(story).toMatchObject({
        topic: null,
        customTopic: null,
        continuesFrom: null,
        subject: { id, title: TITLE },
        isBookmarked: false,
      });
    }
    expect(stories.flatMap((s) => s["sourceNames"] as string[]).sort()).toEqual(
      ["ANTARA", "CNN Indonesia", "Detik", "Detik"],
    );

    // Publishers' domains only, over 48 hours, searched by canonical title.
    expect(harness.searches).toHaveLength(1);
    expect(harness.searches[0]?.query).toBe(TITLE);
    expect(harness.searches[0]?.options).toMatchObject({
      topic: "news",
      days: 2,
      includeDomains: ["cnnindonesia.com", "detik.com", "antaranews.com"],
      maxResults: 20,
    });
    expect(harness.synthesized[0]?.subject).toBe(TITLE);
    expect(harness.synthesized[0]?.maxStories).toBe(5);
    expect(await usedUnits(userAId)).toBe(2);

    // The creator is never exposed, not even to themselves.
    expect(JSON.stringify(done.body)).not.toContain(userAId);
    expect(JSON.stringify(post.body.data.subject)).not.toContain(userAId);

    // Other Users and Guests read the same Subject.
    const asB = await request(app).get(`/api/v1/subjects/${id}`).set(B);
    expect(asB.body.data.stories).toHaveLength(4);

    // Logs never carry the keyword or the title.
    const logs = JSON.stringify(harness.entries).toLowerCase();
    expect(logs).not.toContain("banjir");
    expect(logs).not.toContain("rob pesisir");
  });

  it("moves through REQUESTED, COLLECTING and SYNTHESISING to READY", async () => {
    const searching = gate();
    const synthesizing = gate();
    const { app } = buildApp({
      search: async () => {
        searching.reached();
        await searching.opened;
      },
      synthesize: async (articles) => {
        synthesizing.reached();
        await synthesizing.opened;
        return storyPerArticle(articles);
      },
    });
    const post = await request(app)
      .post("/api/v1/subjects")
      .set(A)
      .send({ keyword: KEYWORD });
    expect(post.body.data.subject.status).toBe("REQUESTED");
    const id = post.body.data.subject.id as string;

    await searching.waiting;
    const collecting = await request(app).get(`/api/v1/subjects/${id}`);
    expect(collecting.body.data.subject).toMatchObject({
      status: "COLLECTING",
      lastCollectedAt: null,
    });
    expect(collecting.body.data.stories).toEqual([]);
    searching.release();

    await synthesizing.waiting;
    const synth = await request(app).get(`/api/v1/subjects/${id}`);
    expect(synth.body.data.subject.status).toBe("SYNTHESISING");
    synthesizing.release();

    const done = await waitForFinished(app, id);
    expect(done.body.data.subject.status).toBe("READY");
  });

  it("caps a job at the configured articles and Stories", async () => {
    const results = Array.from({ length: 25 }, (_, i) =>
      result(`https://news.detik.com/berita/rob-${i}`),
    );
    const { app, harness } = buildApp({
      results,
      config: { maxArticles: 20, maxStories: 5 },
    });
    const post = await request(app)
      .post("/api/v1/subjects")
      .set(A)
      .send({ keyword: KEYWORD });
    const done = await waitForFinished(app, post.body.data.subject.id);

    expect(done.body.data.subject.status).toBe("READY");
    expect(harness.synthesized[0]?.articles).toHaveLength(20);
    expect(done.body.data.stories).toHaveLength(5);
  });

  it("lists a Subject's most recently updated Stories first, up to the configured limit", async () => {
    const subject = await seedSubject("ihsg", "IHSG");
    for (const [title, hoursAgo] of [
      ["Lama", 30],
      ["Terbaru", 1],
      ["Tengah", 5],
    ] as const) {
      await prisma.story.create({
        data: {
          subjectId: subject.id,
          title,
          summary: "x",
          keyPoints: [],
          perspectiveComparison: [],
          updatedAt: new Date(fixedNow.getTime() - hoursAgo * HOUR_MS),
        },
      });
    }
    const { app } = buildApp({ config: { storyLimit: 2 } });

    const res = await request(app).get(`/api/v1/subjects/${subject.id}`);
    expect(res.status).toBe(200);
    expect(res.body.data.subject.storyCount).toBe(3);
    expect(
      (res.body.data.stories as Array<{ title: string }>).map((s) => s.title),
    ).toEqual(["Terbaru", "Tengah"]);

    const missing = await request(app).get(
      "/api/v1/subjects/00000000-0000-4000-8000-000000000000",
    );
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe("NOT_FOUND");
  });

  it("validates the keyword, needs auth, web search and the LLM, and charges nothing then", async () => {
    const { app, harness } = buildApp();
    for (const [keyword, reason] of [
      ["x", "too_short"],
      [" !? ", "too_short"],
      ["y".repeat(61), "too_long"],
    ] as const) {
      const res = await request(app)
        .post("/api/v1/subjects")
        .set(A)
        .send({ keyword });
      expect(res.status).toBe(400);
      expect(res.body.error).toMatchObject({
        code: "VALIDATION_ERROR",
        details: { reason },
      });
    }
    const notString = await request(app)
      .post("/api/v1/subjects")
      .set(A)
      .send({ keyword: 42 });
    expect(notString.status).toBe(400);
    expect(notString.body.error.code).toBe("VALIDATION_ERROR");
    expect(harness.classified).toHaveLength(0);

    const guest = await request(app)
      .post("/api/v1/subjects")
      .send({ keyword: KEYWORD });
    expect(guest.status).toBe(401);

    for (const off of [{ webSearcher: null }, { subjectKeywordGuard: null }]) {
      const { app: unavailable } = buildApp({ app: off });
      const res = await request(unavailable)
        .post("/api/v1/subjects")
        .set(A)
        .send({ keyword: KEYWORD });
      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe("SUBJECTS_UNAVAILABLE");
    }

    expect(await usedUnits(userAId)).toBe(0);
    expect(await prisma.subject.count()).toBe(0);
  });

  it("refuses an unsuitable keyword with 422, and a failed guard with 502, without charging", async () => {
    const { app: refusing } = buildApp({
      classify: () => ({ allowed: false, title: "", matchIndex: 0 }),
    });
    const refused = await request(refusing)
      .post("/api/v1/subjects")
      .set(A)
      .send({ keyword: KEYWORD });
    expect(refused.status).toBe(422);
    expect(refused.body.error.code).toBe("SUBJECT_REFUSED");

    const { app: broken, harness } = buildApp({
      classify: () => {
        throw new Error("llm down");
      },
    });
    const failed = await request(broken)
      .post("/api/v1/subjects")
      .set(A)
      .send({ keyword: KEYWORD });
    expect(failed.status).toBe(502);
    expect(failed.body.error.code).toBe("SUBJECT_GUARD_FAILED");

    expect(await usedUnits(userAId)).toBe(0);
    expect(await prisma.subject.count()).toBe(0);
    expect(JSON.stringify(harness.entries)).not.toContain("banjir");
  });

  it("reuses an existing Subject by exact key, canonical title or the guard's pick, at no cost", async () => {
    const ihsg = await seedSubject("ihsg", "IHSG");
    const ai = await seedSubject("kecerdasan buatan", "Kecerdasan Buatan");
    const timnas = await seedSubject("timnas u 23", "Timnas U-23");

    const { app, harness } = buildApp({
      classify: ({ keyword, candidateTitles }) =>
        keyword === "AI"
          ? { allowed: true, title: "Kecerdasan Buatan", matchIndex: 0 }
          : {
              allowed: true,
              title: "Timnas U-23",
              matchIndex: candidateTitles.indexOf("Timnas U-23") + 1,
            },
    });

    const exact = await request(app)
      .post("/api/v1/subjects")
      .set(A)
      .send({ keyword: " ihsg!" });
    expect(exact.status).toBe(200);
    expect(exact.body.data).toMatchObject({
      created: false,
      subject: { id: ihsg.id, title: "IHSG", status: "READY" },
      quota: { used: 0, remaining: 15 },
    });
    expect(harness.classified).toHaveLength(0);

    const byTitle = await request(app)
      .post("/api/v1/subjects")
      .set(A)
      .send({ keyword: "AI" });
    expect(byTitle.status).toBe(200);
    expect(byTitle.body.data.subject.id).toBe(ai.id);

    const picked = await request(app)
      .post("/api/v1/subjects")
      .set(A)
      .send({ keyword: "timnas garuda muda" });
    expect(picked.status).toBe(200);
    expect(picked.body.data.subject.id).toBe(timnas.id);

    expect(await usedUnits(userAId)).toBe(0);
    expect(await prisma.subject.count()).toBe(3);
    expect(harness.searches).toHaveLength(0);
  });

  it("answers 429 without enough DailyQuota and never charges developer accounts", async () => {
    const { app: poor } = buildApp({ app: { dailyQuotaLimit: 1 } });
    const refused = await request(poor)
      .post("/api/v1/subjects")
      .set(A)
      .send({ keyword: KEYWORD });
    expect(refused.status).toBe(429);
    expect(refused.body.error).toMatchObject({
      code: "RATE_LIMITED",
      details: { limit: 1, remaining: 1, unlimited: false },
    });
    expect(await prisma.subject.count()).toBe(0);
    expect(await usedUnits(userAId)).toBe(0);

    const { app } = buildApp();
    const dev = await request(app)
      .post("/api/v1/subjects")
      .set(DEV)
      .send({ keyword: KEYWORD });
    expect(dev.status).toBe(202);
    expect(dev.body.data.quota).toMatchObject({ unlimited: true });
    await waitForFinished(app, dev.body.data.subject.id);
    expect(await usedUnits(devId)).toBe(0);
  });

  it.each([
    ["no articles", { results: [] }, "NOT_ENOUGH_COVERAGE"],
    [
      "only other sites or articles older than 48 hours",
      {
        results: [
          result("https://www.kompas.com/rob"),
          result("https://news.detik.com/berita/lama", 49),
        ],
      },
      "NOT_ENOUGH_COVERAGE",
    ],
    ["a failed search", { searchError: true }, "SEARCH_FAILED"],
    ["a failed synthesis", { synthesizeError: true }, "SYNTHESIS_FAILED"],
    [
      "a synthesis with no usable Stories",
      { synthesize: () => JSON.stringify({ stories: [] }) },
      "SYNTHESIS_FAILED",
    ],
  ] as const)(
    "fails and refunds once after %s",
    async (_label, overrides, reason) => {
      const { app, harness } = buildApp(overrides);
      const post = await request(app)
        .post("/api/v1/subjects")
        .set(A)
        .send({ keyword: KEYWORD });
      expect(await usedUnits(userAId)).toBe(2);
      const id = post.body.data.subject.id as string;
      const done = await waitForFinished(app, id);

      expect(done.body.data).toEqual({
        subject: {
          id,
          title: TITLE,
          status: "FAILED",
          failureReason: reason,
          lastCollectedAt: null,
          isRefreshing: false,
          storyCount: 0,
        },
        stories: [],
      });
      expect(await usedUnits(userAId)).toBe(0);
      expect(await prisma.sourceArticle.count()).toBe(0);
      const row = await prisma.subject.findUniqueOrThrow({ where: { id } });
      expect(row).toMatchObject({ refunded: true, leaseExpiresAt: null });

      // A later reuse of the failed Subject neither charges nor refunds again.
      const again = await request(app)
        .post("/api/v1/subjects")
        .set(A)
        .send({ keyword: KEYWORD });
      expect(again.status).toBe(200);
      expect(await usedUnits(userAId)).toBe(0);
      expect(JSON.stringify(harness.entries)).not.toContain("banjir");
    },
  );

  it("gives the loser of a race for the same new keyword the winner's Subject, free", async () => {
    let arrivals = 0;
    const bothArrived = gate();
    const { app } = buildApp({
      classify: async () => {
        arrivals += 1;
        if (arrivals === 2) {
          bothArrived.release();
        }
        await bothArrived.opened;
        return { allowed: true, title: TITLE, matchIndex: 0 };
      },
    });

    const [first, second] = await Promise.all([
      request(app).post("/api/v1/subjects").set(A).send({ keyword: KEYWORD }),
      request(app).post("/api/v1/subjects").set(B).send({ keyword: KEYWORD }),
    ]);
    expect([first.status, second.status].sort()).toEqual([200, 202]);
    const winner = first.status === 202 ? first : second;
    const loser = first.status === 202 ? second : first;
    expect(loser.body.data).toMatchObject({
      created: false,
      subject: { id: winner.body.data.subject.id },
      quota: { used: 0 },
    });
    expect(await prisma.subject.count()).toBe(1);
    expect((await usedUnits(userAId)) + (await usedUnits(userBId))).toBe(2);

    await waitForFinished(app, winner.body.data.subject.id);
  });
});
