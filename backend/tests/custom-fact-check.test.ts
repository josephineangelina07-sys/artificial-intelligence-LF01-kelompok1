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
import type { PrismaClient } from "../src/generated/prisma/client.js";
import type { AuthVerifier, AuthVerifyResult } from "../src/lib/auth.js";
import type {
  ExplainResult,
  FactChecker,
  StateClaimResult,
} from "../src/lib/factCheck/openrouter.js";
import type {
  SourceStance,
  StanceLabeller,
} from "../src/lib/factCheck/stanceLabeller.js";
import type {
  WebSearcher,
  WebSearchOptions,
  WebSearchResult,
} from "../src/lib/factCheck/tavily.js";
import {
  PageUnreadableError,
  type PageExtractor,
} from "../src/lib/factCheck/tavilyExtract.js";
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
const DAY_MS = 24 * 60 * 60_000;

const CLAIM = "Pemerintah menaikkan subsidi listrik pada 2027.";
const PAGE_URL = "https://berita.example.org/artikel/url-rahasia-pengguna";
const PAGE_TEXT = `Judul halaman rahasia\n${"TEKS-RAHASIA-HALAMAN isi artikel panjang. ".repeat(12)}`;
const PASTED_TEXT = `Pesan berantai\n${"TEKS-RAHASIA-PENGGUNA kabar yang beredar. ".repeat(12)}`;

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

const blog = (n: number) => `https://www.blog${n}.org/berita/${n}`;

function webResult(url: string): WebSearchResult {
  return {
    title: `Hasil ${url}`,
    url,
    snippet: `Cuplikan ${url}`,
    siteName: new URL(url).hostname.replace(/^www\./, ""),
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

describe("Custom FactCheck HTTP seam (/api/v1/fact-checks)", () => {
  let prisma: PrismaClient;

  beforeAll(async () => {
    await ensureTestDatabaseReady(testDatabaseUrl);
    prisma = createPrismaClient(testDatabaseUrl);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
  });

  afterAll(async () => {
    await resetDatabase(prisma);
    await prisma.$disconnect();
  });

  interface Harness {
    searches: Array<{ query: string; options: WebSearchOptions }>;
    extracted: string[];
    claimInputs: Array<Parameters<FactChecker["stateClaim"]>[0]>;
    entries: unknown[];
  }

  function buildApp(
    overrides: {
      results?: readonly WebSearchResult[];
      extractText?: string;
      extractError?: Error;
      /** Holds the page extraction (and so the run) until it resolves. */
      gate?: Promise<unknown>;
      /** Holds the run after the page is read, at the claim step. */
      claimGate?: Promise<unknown>;
      claimError?: boolean;
      noExtractor?: boolean;
      noSearcher?: boolean;
      stances?: Record<string, SourceStance>;
      clock?: { now: Date };
      app?: Partial<AppDeps>;
    } = {},
  ) {
    const harness: Harness = {
      searches: [],
      extracted: [],
      claimInputs: [],
      entries: [],
    };
    const { logger, entries } = createRecordingLogger();
    harness.entries = entries;
    const webSearcher: WebSearcher = {
      async search(query, options) {
        harness.searches.push({ query, options });
        if (options.includeDomains) {
          return [];
        }
        return [
          ...(overrides.results ?? [
            webResult("https://www.example.org/lain/1"),
            webResult(blog(1)),
            webResult(blog(2)),
            webResult(blog(3)),
          ]),
        ];
      },
    };
    const pageExtractor: PageExtractor = {
      async extract(url) {
        harness.extracted.push(url);
        await overrides.gate;
        if (overrides.extractError) {
          throw overrides.extractError;
        }
        return { text: overrides.extractText ?? PAGE_TEXT };
      },
    };
    const factChecker: FactChecker = {
      async stateClaim(story): Promise<StateClaimResult> {
        harness.claimInputs.push(story);
        await overrides.claimGate;
        if (overrides.claimError) {
          throw new Error("llm down");
        }
        return { claim: CLAIM, query: "subsidi listrik 2027" };
      },
      async explain(): Promise<ExplainResult> {
        return { explanation: "Sumber independen melaporkan hal yang sama." };
      },
    };
    const stanceLabeller: StanceLabeller = {
      async label({ sources }) {
        return {
          stances: sources.map(
            (source) => overrides.stances?.[source.url] ?? "SUPPORTS",
          ),
        };
      },
    };
    const app = createApp({
      prisma,
      logger,
      authVerifier,
      dailyQuotaLimit: 15,
      unlimitedQuotaEmails: new Set(["dev@example.com"]),
      now: () => overrides.clock?.now ?? fixedNow,
      webSearcher: overrides.noSearcher ? null : webSearcher,
      pageExtractor: overrides.noExtractor ? null : pageExtractor,
      factChecker,
      stanceLabeller,
      customFactCheckConfig: {
        quotaCost: 4,
        maxTextChars: 15_000,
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
          .get(`/api/v1/fact-checks/${id}`)
          .set(auth);
        expect(["COMPLETED", "FAILED"]).toContain(res.body.data.status);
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

  const submitUrl = (
    app: ReturnType<typeof buildApp>["app"],
    url = PAGE_URL,
    auth = A,
  ) =>
    request(app)
      .post("/api/v1/fact-checks")
      .set(auth)
      .send({ kind: "URL", url });

  const submitText = (
    app: ReturnType<typeof buildApp>["app"],
    text = PASTED_TEXT,
    auth = A,
  ) =>
    request(app)
      .post("/api/v1/fact-checks")
      .set(auth)
      .send({ kind: "TEXT", text });

  describe("access and availability", () => {
    it("requires sign-in for every route", async () => {
      const { app } = buildApp();
      expect((await request(app).get("/api/v1/fact-checks")).status).toBe(401);
      expect((await request(app).get("/api/v1/fact-checks/x")).status).toBe(
        401,
      );
      const post = await request(app)
        .post("/api/v1/fact-checks")
        .send({ kind: "TEXT", text: PASTED_TEXT });
      expect(post.status).toBe(401);
    });

    it("answers 503 and charges nothing when web search is off", async () => {
      const { app } = buildApp({ noSearcher: true });
      const res = await submitText(app);
      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe("FEATURE_UNAVAILABLE");
      expect(await usedUnits(userAId)).toBe(0);
      const list = await request(app).get("/api/v1/fact-checks").set(A);
      expect(list.body.data.available).toBe(false);
    });

    it("refuses a URL but still checks pasted text when page extraction is off", async () => {
      const { app } = buildApp({ noExtractor: true });
      const url = await submitUrl(app);
      expect(url.status).toBe(503);
      expect(url.body.error.code).toBe("FEATURE_UNAVAILABLE");
      expect(await usedUnits(userAId)).toBe(0);

      const text = await submitText(app);
      expect(text.status).toBe(202);
      const list = await request(app).get("/api/v1/fact-checks").set(A);
      expect(list.body.data.available).toBe(true);
      expect(list.body.data.urlAvailable).toBe(false);
    });
  });

  describe("validation", () => {
    it.each([
      ["no kind", {}],
      ["unknown kind", { kind: "PDF", url: PAGE_URL }],
      ["a URL kind without a url", { kind: "URL" }],
      ["a bad scheme", { kind: "URL", url: "file:///etc/passwd" }],
      ["a private host", { kind: "URL", url: "http://127.0.0.1/admin" }],
      ["a malformed link", { kind: "URL", url: "bukan tautan" }],
      ["text that is too short", { kind: "TEXT", text: "terlalu pendek" }],
      ["text that is too long", { kind: "TEXT", text: "x".repeat(15_001) }],
    ])("rejects %s with 400 and no charge", async (_name, body) => {
      const { app, harness } = buildApp();
      const res = await request(app)
        .post("/api/v1/fact-checks")
        .set(A)
        .send(body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
      expect(await usedUnits(userAId)).toBe(0);
      expect(await prisma.customFactCheck.count()).toBe(0);
      expect(harness.extracted).toEqual([]);
    });
  });

  describe("checking a URL", () => {
    it("charges the cost, answers 202 and ends COMPLETED with evidence", async () => {
      const { app, harness } = buildApp();
      const res = await submitUrl(app);
      expect(res.status).toBe(202);
      expect(res.body.data.customFactCheck).toMatchObject({
        inputKind: "URL",
        sourceUrl: PAGE_URL,
        status: "PENDING",
        unitsCharged: 4,
        refunded: false,
      });
      expect(res.body.data.quota.used).toBe(4);
      const id = res.body.data.customFactCheck.id as string;

      const done = await waitForFinished(app, id);
      expect(done.body.data).toMatchObject({
        status: "COMPLETED",
        claim: CLAIM,
        assessment: "SUPPORTED",
        title: "Judul halaman rahasia",
        failureReason: null,
      });
      expect(done.body.data.explanation).toContain("Sumber independen");
      expect(done.body.data.excerpt).toContain("Judul halaman rahasia");
      expect(harness.extracted).toEqual([PAGE_URL]);
      expect(await usedUnits(userAId)).toBe(4);
    });

    it("never counts the checked page's own site as evidence", async () => {
      const { app, harness } = buildApp();
      const res = await submitUrl(app);
      const done = await waitForFinished(app, res.body.data.customFactCheck.id);

      const urls = (done.body.data.evidence as Array<{ url: string }>).map(
        (item) => item.url,
      );
      expect(urls.length).toBeGreaterThan(0);
      expect(urls.some((url) => url.includes("example.org"))).toBe(false);
      const general = harness.searches.find((s) => !s.options.includeDomains);
      expect(general?.options.excludeDomains).toContain("example.org");
    });

    it("hands the extracted page text to the claim step as data", async () => {
      const { app, harness } = buildApp();
      const res = await submitUrl(app);
      await waitForFinished(app, res.body.data.customFactCheck.id);
      expect(harness.claimInputs).toHaveLength(1);
      expect(harness.claimInputs[0]).toMatchObject({
        title: "Judul halaman rahasia",
        keyPoints: [],
        brief: null,
      });
      expect(harness.claimInputs[0]?.summary).toContain("TEKS-RAHASIA-HALAMAN");
    });
  });

  describe("checking pasted text", () => {
    it("runs without the page extractor and has no domain to exclude", async () => {
      const { app, harness } = buildApp();
      const res = await submitText(app);
      expect(res.status).toBe(202);
      expect(res.body.data.customFactCheck).toMatchObject({
        inputKind: "TEXT",
        sourceUrl: null,
        title: "Pesan berantai",
      });
      const done = await waitForFinished(app, res.body.data.customFactCheck.id);
      expect(done.body.data.status).toBe("COMPLETED");
      expect(harness.extracted).toEqual([]);
      const general = harness.searches.find((s) => !s.options.includeDomains);
      expect(general?.options.excludeDomains ?? []).toEqual([]);
      expect(done.body.data.evidence.length).toBeGreaterThan(0);
    });
  });

  describe("history and privacy", () => {
    it("lists the caller's checks newest first without the stored text", async () => {
      const clock = { now: fixedNow };
      const { app } = buildApp({ clock });
      const first = await submitText(app);
      await waitForFinished(app, first.body.data.customFactCheck.id);
      clock.now = new Date(fixedNow.getTime() + 60_000);
      const second = await submitUrl(app);
      await waitForFinished(app, second.body.data.customFactCheck.id);

      const list = await request(app).get("/api/v1/fact-checks").set(A);
      expect(list.status).toBe(200);
      expect(list.body.data.quotaCost).toBe(4);
      expect(list.body.data.maxTextChars).toBe(15_000);
      expect(
        list.body.data.items.map((item: { id: string }) => item.id),
      ).toEqual([
        second.body.data.customFactCheck.id,
        first.body.data.customFactCheck.id,
      ]);
      const serialized = JSON.stringify(list.body);
      expect(serialized).not.toContain("TEKS-RAHASIA");
      for (const item of list.body.data.items) {
        expect(item).not.toHaveProperty("inputText");
        expect(item).not.toHaveProperty("explanation");
        expect(item).not.toHaveProperty("evidence");
        expect(item.assessment).toBe("SUPPORTED");
      }
    });

    it("answers 404 to another User for the detail and shows them nothing in the list", async () => {
      const { app } = buildApp();
      const res = await submitText(app);
      const id = res.body.data.customFactCheck.id as string;
      await waitForFinished(app, id);

      const other = await request(app).get(`/api/v1/fact-checks/${id}`).set(B);
      expect(other.status).toBe(404);
      expect(JSON.stringify(other.body)).not.toContain("TEKS-RAHASIA");
      const list = await request(app).get("/api/v1/fact-checks").set(B);
      expect(list.body.data.items).toEqual([]);
      expect(
        (await request(app).get("/api/v1/fact-checks/not-a-real-id").set(A))
          .status,
      ).toBe(404);
    });

    it("hides a check once it has expired", async () => {
      const clock = { now: fixedNow };
      const { app } = buildApp({ clock });
      const res = await submitText(app);
      const id = res.body.data.customFactCheck.id as string;
      await waitForFinished(app, id);

      clock.now = new Date(fixedNow.getTime() + 31 * DAY_MS);
      expect(
        (await request(app).get(`/api/v1/fact-checks/${id}`).set(A)).status,
      ).toBe(404);
      const list = await request(app).get("/api/v1/fact-checks").set(A);
      expect(list.body.data.items).toEqual([]);
    });

    it("never logs the URL, the pasted text or the page text", async () => {
      const { app, harness } = buildApp();
      const url = await submitUrl(app);
      await waitForFinished(app, url.body.data.customFactCheck.id);
      const text = await submitText(app);
      await waitForFinished(app, text.body.data.customFactCheck.id);

      const logs = JSON.stringify(harness.entries);
      expect(logs).toContain("Custom FactCheck completed");
      expect(logs).not.toContain("url-rahasia-pengguna");
      expect(logs).not.toContain("berita.example.org");
      expect(logs).not.toContain("TEKS-RAHASIA");
      expect(logs).not.toContain("Judul halaman rahasia");
      expect(logs).not.toContain("Pesan berantai");
    });
  });

  describe("failures and refunds", () => {
    const failed = async (
      app: ReturnType<typeof buildApp>["app"],
      id: string,
      reason: string,
    ) => {
      const done = await waitForFinished(app, id);
      expect(done.body.data).toMatchObject({
        status: "FAILED",
        failureReason: reason,
        refunded: true,
        claim: null,
        explanation: null,
        evidence: [],
        excerpt: null,
      });
      return done;
    };

    it("refunds a page the provider could not read", async () => {
      const { app } = buildApp({ extractError: new PageUnreadableError() });
      const res = await submitUrl(app);
      expect(res.status).toBe(202);
      await failed(app, res.body.data.customFactCheck.id, "PAGE_UNREADABLE");
      expect(await usedUnits(userAId)).toBe(0);
    });

    it("refunds a page with too little text to check", async () => {
      const { app, harness } = buildApp({
        extractText: "Silakan masuk untuk membaca artikel ini.",
      });
      const res = await submitUrl(app);
      await failed(app, res.body.data.customFactCheck.id, "PAGE_UNREADABLE");
      expect(await usedUnits(userAId)).toBe(0);
      expect(harness.claimInputs).toEqual([]);
    });

    it("refunds when the extraction provider itself fails", async () => {
      const { app } = buildApp({ extractError: new Error("tavily 432") });
      const res = await submitUrl(app);
      await failed(app, res.body.data.customFactCheck.id, "CHECK_FAILED");
      expect(await usedUnits(userAId)).toBe(0);
    });

    it("refunds when the check pipeline fails and keeps no stored text", async () => {
      const { app } = buildApp({ claimError: true });
      const res = await submitText(app);
      const id = res.body.data.customFactCheck.id as string;
      await failed(app, id, "CHECK_FAILED");
      expect(await usedUnits(userAId)).toBe(0);
      const row = await prisma.customFactCheck.findUniqueOrThrow({
        where: { id },
        select: { inputText: true },
      });
      expect(row.inputText).toBeNull();
    });

    it("lets the User check again after a failure", async () => {
      const { app } = buildApp({ claimError: true });
      const first = await submitText(app);
      await failed(app, first.body.data.customFactCheck.id, "CHECK_FAILED");
      const second = await submitText(app);
      expect(second.status).toBe(202);
      await failed(app, second.body.data.customFactCheck.id, "CHECK_FAILED");
      expect(await usedUnits(userAId)).toBe(0);
    });
  });

  describe("one check at a time", () => {
    it("answers 409 to a second request while one runs, without charging it", async () => {
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      const { app } = buildApp({ gate });
      const first = await submitUrl(app);
      expect(first.status).toBe(202);

      const second = await submitText(app);
      expect(second.status).toBe(409);
      expect(second.body.error.code).toBe("CONFLICT");
      expect(second.body.error.details.customFactCheck.id).toBe(
        first.body.data.customFactCheck.id,
      );
      expect(await usedUnits(userAId)).toBe(4);
      expect(await prisma.customFactCheck.count()).toBe(1);

      release();
      await waitForFinished(app, first.body.data.customFactCheck.id);
      expect((await submitText(app)).status).toBe(202);
    });

    it("lets only one of two simultaneous requests through and refunds the other", async () => {
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      const { app } = buildApp({ gate });
      const [one, two] = await Promise.all([submitUrl(app), submitText(app)]);
      expect([one.status, two.status].sort()).toEqual([202, 409]);
      expect(await prisma.customFactCheck.count()).toBe(1);
      expect(await usedUnits(userAId)).toBe(4);
      release();
      const winner = one.status === 202 ? one : two;
      await waitForFinished(app, winner.body.data.customFactCheck.id);
    });

    it("does not block a different User", async () => {
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      const { app } = buildApp({ gate });
      expect((await submitUrl(app)).status).toBe(202);
      const other = await submitUrl(app, PAGE_URL, B);
      expect(other.status).toBe(202);
      release();
      await waitForFinished(app, other.body.data.customFactCheck.id, B);
    });
  });

  describe("exhausted quota", () => {
    it("answers 429 with the quota and creates and charges nothing", async () => {
      await prisma.user.create({
        data: { id: userAId, email: "a@example.com" },
      });
      // 12 of 15 used: one more check at 4 units would pass the limit.
      await prisma.dailyQuota.create({
        data: { userId: userAId, dateWib: "2026-12-16", usedCount: 12 },
      });
      const { app, harness } = buildApp();
      const res = await submitUrl(app);
      expect(res.status).toBe(429);
      expect(res.body.error.code).toBe("RATE_LIMITED");
      expect(res.body.error.details).toMatchObject({ used: 12, limit: 15 });
      expect(await usedUnits(userAId)).toBe(12);
      expect(await prisma.customFactCheck.count()).toBe(0);
      expect(harness.extracted).toEqual([]);
    });
  });

  describe("abandoned runs", () => {
    it("fails and refunds a check whose lease ran out, to the day it was charged", async () => {
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      const clock = { now: fixedNow };
      const { app } = buildApp({ clock, gate });
      const res = await submitUrl(app);
      const id = res.body.data.customFactCheck.id as string;
      expect(await usedUnits(userAId, "2026-12-16")).toBe(4);

      // The next morning, long past the lease: the runner is gone.
      clock.now = new Date("2026-12-17T03:00:00.000Z");
      const read = await request(app).get(`/api/v1/fact-checks/${id}`).set(A);
      expect(read.body.data).toMatchObject({
        status: "FAILED",
        failureReason: "ABANDONED",
        refunded: true,
      });
      expect(await usedUnits(userAId, "2026-12-16")).toBe(0);
      expect(await usedUnits(userAId, "2026-12-17")).toBe(0);

      // A new check is no longer blocked by it.
      expect((await submitText(app)).status).toBe(202);
      release();
    });

    it("never refunds twice, or overwrites, when a swept run finishes late", async () => {
      let release!: () => void;
      const claimGate = new Promise<void>((resolve) => (release = resolve));
      const clock = { now: fixedNow };
      const { app, harness } = buildApp({ clock, claimGate });
      const res = await submitText(app);
      const id = res.body.data.customFactCheck.id as string;
      await vi.waitFor(() => expect(harness.claimInputs).toHaveLength(1), {
        timeout: 5_000,
        interval: 25,
      });

      clock.now = new Date(fixedNow.getTime() + 10 * 60_000);
      await request(app).get(`/api/v1/fact-checks/${id}`).set(A);
      expect(await usedUnits(userAId)).toBe(0);

      // The run was only slow: its pipeline now completes, and must change
      // nothing.
      release();
      await vi.waitFor(
        () =>
          expect(JSON.stringify(harness.entries)).toContain(
            "Custom FactCheck finished after it was abandoned",
          ),
        { timeout: 5_000, interval: 25 },
      );
      const row = await prisma.customFactCheck.findUniqueOrThrow({
        where: { id },
        select: { status: true, failureReason: true, assessment: true },
      });
      expect(row).toEqual({
        status: "FAILED",
        failureReason: "ABANDONED",
        assessment: null,
      });
      expect(await usedUnits(userAId)).toBe(0);
    });

    it("stops quietly when a swept URL run comes back from page extraction", async () => {
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      const clock = { now: fixedNow };
      const { app, harness } = buildApp({ clock, gate });
      const res = await submitUrl(app);
      const id = res.body.data.customFactCheck.id as string;
      clock.now = new Date(fixedNow.getTime() + 10 * 60_000);
      await request(app).get(`/api/v1/fact-checks/${id}`).set(A);

      release();
      await new Promise((resolve) => setTimeout(resolve, 150));
      expect(harness.claimInputs).toEqual([]);
      const row = await prisma.customFactCheck.findUniqueOrThrow({
        where: { id },
        select: { status: true, inputText: true },
      });
      expect(row).toEqual({ status: "FAILED", inputText: null });
      expect(await usedUnits(userAId)).toBe(0);
    });
  });

  describe("quota", () => {
    it("charges developer accounts nothing", async () => {
      const { app } = buildApp();
      const res = await submitText(app, PASTED_TEXT, DEV);
      expect(res.status).toBe(202);
      expect(res.body.data.customFactCheck.unitsCharged).toBe(0);
      await waitForFinished(app, res.body.data.customFactCheck.id, DEV);
      expect(await usedUnits(devId)).toBe(0);
    });
  });
});
