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
  ensureTestDatabaseReady,
  getTestDatabaseUrl,
  resetDatabase,
} from "./helpers/db.js";

const testDatabaseUrl = getTestDatabaseUrl();

const userAId = "11111111-1111-4111-8111-111111111111";
const userBId = "22222222-2222-4222-8222-222222222222";
const devId = "33333333-3333-4333-8333-333333333333";
// 10:00 WIB on 2026-12-16.
const fixedNow = new Date("2026-12-16T03:00:00.000Z");
const HOUR_MS = 60 * 60_000;
const SUBJECT = "Banjir Jakarta";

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

function result(
  url: string,
  hoursAgo = 2,
  now: Date = fixedNow,
): WebSearchResult {
  return {
    title: `Judul ${url}`,
    url,
    snippet: `Cuplikan ${url}`,
    siteName: new URL(url).hostname,
    publishedAt: new Date(now.getTime() - hoursAgo * HOUR_MS),
  };
}

function createRecordingLogger() {
  const entries: unknown[] = [];
  const logger: Logger = {
    info: (message, context) => entries.push({ message, context }),
    warn: (message, context) => entries.push({ message, context }),
    error: (message, context) => entries.push({ message, context }),
  };
  return { logger, entries };
}

/** One Story per article, all publishers in its perspective comparison. */
function storyPerArticle(
  articles: readonly SynthesisArticleInput[],
  count = articles.length,
): string {
  return JSON.stringify({
    stories: articles.slice(0, count).map((article, idx) => ({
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

describe("Custom Digest HTTP seam (POST/GET /api/v1/custom-digests)", () => {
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
    searches: Array<{ query: string; options: WebSearchOptions }>;
    synthesized: SynthesisArticleInput[][];
    entries: unknown[];
  }

  function buildApp(
    overrides: {
      results?: readonly WebSearchResult[];
      searchError?: boolean;
      synthesize?: (
        articles: readonly SynthesisArticleInput[],
      ) => string | Promise<string>;
      synthesizeError?: boolean;
      now?: Date;
      /** Read on every call; overrides `now`. */
      clock?: { now: Date };
      app?: Partial<AppDeps>;
    } = {},
  ) {
    const harness: Harness = { searches: [], synthesized: [], entries: [] };
    const { logger, entries } = createRecordingLogger();
    harness.entries = entries;
    const now = overrides.now ?? fixedNow;
    const webSearcher: WebSearcher = {
      async search(query, options) {
        harness.searches.push({ query, options });
        if (overrides.searchError) {
          throw new Error("tavily down");
        }
        return [
          ...(overrides.results ?? [
            result("https://news.detik.com/berita/banjir-1", 2, now),
            result("https://www.antaranews.com/berita/banjir-2", 3, now),
          ]),
        ];
      },
    };
    const articleExtractor: ArticleExtractor = {
      async extract(url) {
        return { text: `Teks lengkap ${url}`, imageUrl: null };
      },
    };
    const customTopicSynthesizer: CustomTopicSynthesizer = {
      async synthesizeCustomTopic(_subject, articles) {
        harness.synthesized.push([...articles]);
        if (overrides.synthesizeError) {
          throw new Error("llm down");
        }
        return await (overrides.synthesize ?? storyPerArticle)(articles);
      },
    };
    const app = createApp({
      prisma,
      logger,
      authVerifier,
      dailyQuotaLimit: 15,
      unlimitedQuotaEmails: new Set(["dev@example.com"]),
      now: () => overrides.clock?.now ?? now,
      webSearcher,
      articleExtractor,
      customTopicSynthesizer,
      customDigestConfig: {
        quotaCost: 5,
        maxArticles: 20,
        maxStories: 5,
        retentionDays: 30,
      },
      ...overrides.app,
    });
    return { app, harness };
  }

  async function waitForFinished(
    app: ReturnType<typeof buildApp>["app"],
    id: string,
    auth = A,
  ) {
    return vi.waitFor(
      async () => {
        const res = await request(app)
          .get(`/api/v1/custom-digests/${id}`)
          .set(auth);
        expect(["READY", "FAILED"]).toContain(res.body.data.status);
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

  it("charges 5 units and turns a subject into private Stories for that day", async () => {
    const topic = await prisma.topic.findUniqueOrThrow({
      where: { slug: "nasional" },
    });
    const digest = await prisma.digest.create({
      data: { digestDate: "2026-12-16" },
    });
    await prisma.story.create({
      data: {
        digestId: digest.id,
        topicId: topic.id,
        title: "Di Digest",
        summary: "x",
        keyPoints: [],
        perspectiveComparison: [],
        sourceArticles: {
          create: {
            digestId: digest.id,
            sourceName: "Detik",
            canonicalUrl: "https://news.detik.com/berita/banjir-1",
            title: "x",
            publishedAt: fixedNow,
          },
        },
      },
    });

    const { app, harness } = buildApp({
      results: [
        result("https://news.detik.com/berita/banjir-1"),
        result("https://www.antaranews.com/berita/banjir-2"),
        result("https://www.cnnindonesia.com/nasional/banjir-3"),
        result("https://www.kompas.com/banjir-4"),
        result("https://news.detik.com/berita/banjir-lama", 30),
      ],
    });

    const post = await request(app)
      .post("/api/v1/custom-digests")
      .set(A)
      .send({ subject: "  Banjir   Jakarta " });
    expect(post.status).toBe(202);
    expect(post.body.data.customDigest).toMatchObject({
      subject: SUBJECT,
      date: "2026-12-16",
      status: "REQUESTED",
      unitsCharged: 5,
    });
    expect(post.body.data.quota).toMatchObject({ used: 5, remaining: 10 });

    const id = post.body.data.customDigest.id as string;
    const done = await waitForFinished(app, id);
    expect(done.body.data).toMatchObject({
      status: "READY",
      failureReason: null,
      refunded: false,
      storyCount: 3,
    });
    const stories = done.body.data.stories as Array<Record<string, unknown>>;
    expect(stories).toHaveLength(3);
    for (const story of stories) {
      expect(story).toMatchObject({
        topic: null,
        customTopic: SUBJECT,
        digestDate: "2026-12-16",
        continuesFrom: null,
      });
    }
    expect(stories.flatMap((s) => s["sourceNames"] as string[]).sort()).toEqual(
      ["ANTARA", "CNN Indonesia", "Detik"],
    );

    expect(harness.searches).toHaveLength(1);
    expect(harness.searches[0]?.query).toBe(SUBJECT);
    expect(harness.searches[0]?.options).toMatchObject({
      topic: "news",
      days: 1,
      includeDomains: ["cnnindonesia.com", "detik.com", "antaranews.com"],
    });
    // The Digest's own article appears in the Custom Digest too.
    expect(
      await prisma.sourceArticle.count({
        where: { canonicalUrl: "https://news.detik.com/berita/banjir-1" },
      }),
    ).toBe(2);
    expect(await usedUnits(userAId)).toBe(5);

    const list = await request(app).get("/api/v1/custom-digests").set(A);
    expect(list.status).toBe(200);
    expect(list.body.data).toMatchObject({
      quotaCost: 5,
      available: true,
      quota: { used: 5 },
    });
    expect(list.body.data.items).toHaveLength(1);

    // The Digest still shows only its own Story.
    const digestRes = await request(app).get("/api/v1/digest");
    expect(digestRes.body.data.items).toHaveLength(1);

    expect(JSON.stringify(harness.entries)).not.toContain("Banjir");
  });

  it("caps a Custom Digest at 20 articles and 5 Stories", async () => {
    const results = Array.from({ length: 25 }, (_, i) =>
      result(`https://news.detik.com/berita/banjir-${i}`),
    );
    const { app, harness } = buildApp({ results });
    const post = await request(app)
      .post("/api/v1/custom-digests")
      .set(A)
      .send({ subject: SUBJECT });
    const done = await waitForFinished(app, post.body.data.customDigest.id);

    expect(done.body.data.status).toBe("READY");
    expect(harness.synthesized[0]).toHaveLength(20);
    expect(done.body.data.stories).toHaveLength(5);
  });

  it("validates the subject, needs web search and enough units, and never charges a refused request", async () => {
    const { app } = buildApp();
    for (const subject of ["x", "y".repeat(61), "   ", 42]) {
      const res = await request(app)
        .post("/api/v1/custom-digests")
        .set(A)
        .send({ subject });
      expect(res.status).toBe(400);
    }

    const { app: noSearch } = buildApp({ app: { webSearcher: null } });
    const unavailable = await request(noSearch)
      .post("/api/v1/custom-digests")
      .set(A)
      .send({ subject: SUBJECT });
    expect(unavailable.status).toBe(503);
    const listNoSearch = await request(noSearch)
      .get("/api/v1/custom-digests")
      .set(A);
    expect(listNoSearch.body.data.available).toBe(false);

    const { app: poor } = buildApp({ app: { dailyQuotaLimit: 4 } });
    const refused = await request(poor)
      .post("/api/v1/custom-digests")
      .set(A)
      .send({ subject: SUBJECT });
    expect(refused.status).toBe(429);

    expect(await usedUnits(userAId)).toBe(0);
    expect(await prisma.customDigest.count()).toBe(0);

    const guest = await request(app)
      .post("/api/v1/custom-digests")
      .send({ subject: SUBJECT });
    expect(guest.status).toBe(401);
  });

  it("does not charge developer accounts", async () => {
    const { app } = buildApp();
    const post = await request(app)
      .post("/api/v1/custom-digests")
      .set(DEV)
      .send({ subject: SUBJECT });
    expect(post.status).toBe(202);
    expect(post.body.data.customDigest.unitsCharged).toBe(0);
    await waitForFinished(app, post.body.data.customDigest.id, DEV);
    expect(await usedUnits(devId)).toBe(0);
  });

  it("dates a request by the WIB day it was made, even just before midnight", async () => {
    // 23:58 WIB on 2026-12-16.
    const lateNow = new Date("2026-12-16T16:58:00.000Z");
    const { app } = buildApp({ now: lateNow });
    const post = await request(app)
      .post("/api/v1/custom-digests")
      .set(A)
      .send({ subject: SUBJECT });
    expect(post.body.data.customDigest.date).toBe("2026-12-16");
    const done = await waitForFinished(app, post.body.data.customDigest.id);
    expect(done.body.data.stories[0].digestDate).toBe("2026-12-16");
    expect(await usedUnits(userAId, "2026-12-16")).toBe(5);
  });

  it("keeps every repeat request as its own Custom Digest, private to its User", async () => {
    const { app } = buildApp();
    const first = await request(app)
      .post("/api/v1/custom-digests")
      .set(A)
      .send({ subject: SUBJECT });
    await waitForFinished(app, first.body.data.customDigest.id);
    const second = await request(app)
      .post("/api/v1/custom-digests")
      .set(A)
      .send({ subject: SUBJECT });
    await waitForFinished(app, second.body.data.customDigest.id);

    const list = await request(app).get("/api/v1/custom-digests").set(A);
    expect(list.body.data.items).toHaveLength(2);
    expect(await usedUnits(userAId)).toBe(10);

    const otherList = await request(app).get("/api/v1/custom-digests").set(B);
    expect(otherList.body.data.items).toHaveLength(0);
    const otherDetail = await request(app)
      .get(`/api/v1/custom-digests/${first.body.data.customDigest.id}`)
      .set(B);
    expect(otherDetail.status).toBe(404);
    const guestList = await request(app).get("/api/v1/custom-digests");
    expect(guestList.status).toBe(401);
  });

  it.each([
    ["no articles", { results: [] }, "NO_ARTICLES"],
    [
      "only other sites or stale articles",
      {
        results: [
          result("https://www.kompas.com/banjir"),
          result("https://news.detik.com/berita/lama", 25),
        ],
      },
      "NO_ARTICLES",
    ],
    ["a failed search", { searchError: true }, "SEARCH_FAILED"],
    ["a failed synthesis", { synthesizeError: true }, "SYNTHESIS_FAILED"],
    [
      "a synthesis with no usable Stories",
      { synthesize: () => JSON.stringify({ stories: [] }) },
      "SYNTHESIS_FAILED",
    ],
  ] as const)(
    "fails and refunds after %s",
    async (_label, overrides, reason) => {
      const { app } = buildApp(overrides);
      const post = await request(app)
        .post("/api/v1/custom-digests")
        .set(A)
        .send({ subject: SUBJECT });
      const done = await waitForFinished(app, post.body.data.customDigest.id);

      expect(done.body.data).toMatchObject({
        status: "FAILED",
        failureReason: reason,
        refunded: true,
        stories: [],
      });
      expect(await usedUnits(userAId)).toBe(0);
      expect(await prisma.sourceArticle.count()).toBe(0);
    },
  );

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

  it("refuses a second request while one is in progress, without charging", async () => {
    const g = gate();
    const { app } = buildApp({
      synthesize: async (articles) => {
        g.reached();
        await g.opened;
        return storyPerArticle(articles);
      },
    });
    const first = await request(app)
      .post("/api/v1/custom-digests")
      .set(A)
      .send({ subject: SUBJECT });
    expect(first.status).toBe(202);
    await g.waiting;

    const second = await request(app)
      .post("/api/v1/custom-digests")
      .set(A)
      .send({ subject: "IHSG" });
    expect(second.status).toBe(409);
    expect(second.body.error.details.customDigest.id).toBe(
      first.body.data.customDigest.id,
    );
    expect(await usedUnits(userAId)).toBe(5);

    // Another User is not blocked.
    const other = await request(app)
      .post("/api/v1/custom-digests")
      .set(B)
      .send({ subject: SUBJECT });
    expect(other.status).toBe(202);

    g.release();
    await waitForFinished(app, first.body.data.customDigest.id);
    await waitForFinished(app, other.body.data.customDigest.id, B);
    const third = await request(app)
      .post("/api/v1/custom-digests")
      .set(A)
      .send({ subject: "IHSG" });
    expect(third.status).toBe(202);
    await waitForFinished(app, third.body.data.customDigest.id);
  });

  it("charges only one of two simultaneous requests", async () => {
    const g = gate();
    const { app } = buildApp({
      synthesize: async (articles) => {
        await g.opened;
        return storyPerArticle(articles);
      },
    });
    const responses = await Promise.all([
      request(app)
        .post("/api/v1/custom-digests")
        .set(A)
        .send({ subject: "a1" }),
      request(app)
        .post("/api/v1/custom-digests")
        .set(A)
        .send({ subject: "a2" }),
      request(app)
        .post("/api/v1/custom-digests")
        .set(A)
        .send({ subject: "a3" }),
    ]);
    expect(responses.map((r) => r.status).sort()).toEqual([202, 409, 409]);
    expect(await usedUnits(userAId)).toBe(5);
    expect(await prisma.customDigest.count()).toBe(1);

    g.release();
    const accepted = responses.find((r) => r.status === 202)!;
    await waitForFinished(app, accepted.body.data.customDigest.id);
  });

  it("fails and refunds a request whose runner stopped, once its lease runs out", async () => {
    await prisma.user.create({ data: { id: userAId, email: "a@example.com" } });
    await prisma.dailyQuota.create({
      data: { userId: userAId, dateWib: "2026-12-16", usedCount: 5 },
    });
    const stale = await prisma.customDigest.create({
      data: {
        userId: userAId,
        subject: SUBJECT,
        dateWib: "2026-12-16",
        requestedAt: new Date(fixedNow.getTime() - HOUR_MS),
        status: "COLLECTING",
        unitsCharged: 5,
        leaseExpiresAt: new Date(fixedNow.getTime() - 1),
        expiresAt: new Date(fixedNow.getTime() + 30 * 24 * HOUR_MS),
      },
    });
    const { app } = buildApp();

    const list = await request(app).get("/api/v1/custom-digests").set(A);
    expect(list.body.data.items[0]).toMatchObject({
      id: stale.id,
      status: "FAILED",
      failureReason: "ABANDONED",
      refunded: true,
    });
    expect(list.body.data.quota.used).toBe(0);
    // Reading it again refunds nothing more.
    await request(app).get(`/api/v1/custom-digests/${stale.id}`).set(A);
    expect(await usedUnits(userAId)).toBe(0);

    const next = await request(app)
      .post("/api/v1/custom-digests")
      .set(A)
      .send({ subject: SUBJECT });
    expect(next.status).toBe(202);
    await waitForFinished(app, next.body.data.customDigest.id);
  });

  it("keeps a run that was failed as abandoned empty, refunded once", async () => {
    const g = gate();
    const { app } = buildApp({
      synthesize: async (articles) => {
        g.reached();
        await g.opened;
        return storyPerArticle(articles);
      },
    });
    const post = await request(app)
      .post("/api/v1/custom-digests")
      .set(A)
      .send({ subject: SUBJECT });
    const id = post.body.data.customDigest.id as string;
    await g.waiting;

    await prisma.customDigest.update({
      where: { id },
      data: { leaseExpiresAt: new Date(fixedNow.getTime() - 1) },
    });
    const swept = await request(app).get(`/api/v1/custom-digests/${id}`).set(A);
    expect(swept.body.data).toMatchObject({
      status: "FAILED",
      failureReason: "ABANDONED",
    });

    g.release();
    await vi.waitFor(
      async () => {
        expect(await prisma.sourceArticle.count()).toBe(0);
      },
      { timeout: 5_000, interval: 25 },
    );
    const after = await request(app).get(`/api/v1/custom-digests/${id}`).set(A);
    expect(after.body.data).toMatchObject({ status: "FAILED", stories: [] });
    expect(await prisma.story.count()).toBe(0);
    expect(await usedUnits(userAId)).toBe(0);
  });

  it("refunds onto the day of the request when the run fails after midnight", async () => {
    // 23:58 WIB on 2026-12-16.
    const clock = { now: new Date("2026-12-16T16:58:00.000Z") };
    const g = gate();
    const { app } = buildApp({
      clock,
      synthesize: async () => {
        g.reached();
        await g.opened;
        throw new Error("llm down");
      },
    });
    const post = await request(app)
      .post("/api/v1/custom-digests")
      .set(A)
      .send({ subject: SUBJECT });
    await g.waiting;
    clock.now = new Date("2026-12-16T17:05:00.000Z"); // 00:05 WIB, 12-17
    expect(await usedUnits(userAId, "2026-12-16")).toBe(5);

    g.release();
    const done = await waitForFinished(app, post.body.data.customDigest.id);
    expect(done.body.data).toMatchObject({
      status: "FAILED",
      date: "2026-12-16",
      refunded: true,
    });
    expect(await usedUnits(userAId, "2026-12-16")).toBe(0);
    expect(await usedUnits(userAId, "2026-12-17")).toBe(0);
  });
});
