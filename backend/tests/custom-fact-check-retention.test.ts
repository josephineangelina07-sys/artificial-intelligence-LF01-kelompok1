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
import { createApp, type AppDeps } from "../src/app.js";
import { createPrismaClient } from "../src/db/prisma.js";
import type { PrismaClient } from "../src/generated/prisma/client.js";
import type { AuthVerifier, AuthVerifyResult } from "../src/lib/auth.js";
import type { Logger } from "../src/lib/logger.js";
import {
  ensureTestDatabaseReady,
  getTestDatabaseUrl,
  resetDatabase,
} from "./helpers/db.js";

// A Custom FactCheck disappears 30 days after it was made (ADR-0016), along
// with the pasted or extracted text stored on it: hidden from every read once
// expired, then deleted by the internal ingest trigger.

const testDatabaseUrl = getTestDatabaseUrl();
const ownerId = "11111111-1111-4111-8111-111111111111";
const fixedNow = new Date("2026-12-16T03:00:00.000Z");
const DAY_MS = 24 * 60 * 60_000;
const OWNER = { Authorization: "Bearer token-owner" };
const SECRET = "secret-123";

function createRecordingLogger() {
  const entries: Array<{ message: string; context?: Record<string, unknown> }> =
    [];
  const logger: Logger = {
    info: (message, context) => entries.push({ message, context }),
    warn: (message, context) => entries.push({ message, context }),
    error: (message, context) => entries.push({ message, context }),
  };
  return { logger, entries };
}

const authVerifier: AuthVerifier = {
  async verifyToken(token: string): Promise<AuthVerifyResult> {
    return token === "token-owner"
      ? {
          ok: true,
          user: { id: ownerId, email: "owner@example.com", displayName: "O" },
        }
      : { ok: false, reason: "invalid" };
  },
};

describe("Custom FactCheck retention", () => {
  let prisma: PrismaClient;

  beforeAll(async () => {
    await ensureTestDatabaseReady(testDatabaseUrl);
    prisma = createPrismaClient(testDatabaseUrl);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await prisma.user.create({
      data: { id: ownerId, email: "owner@example.com" },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await resetDatabase(prisma);
    await prisma.$disconnect();
  });

  function buildApp(
    now: Date,
    overrides: Partial<AppDeps> = {},
    logger: Logger = createRecordingLogger().logger,
  ) {
    return createApp({
      prisma,
      logger,
      authVerifier,
      now: () => now,
      ingestSecret: SECRET,
      feedRegistry: [],
      rssFetcher: { fetchFeed: async () => [] },
      articleExtractor: { extract: async () => null },
      ...overrides,
    });
  }

  const trigger = (app: ReturnType<typeof buildApp>, secret = SECRET) =>
    request(app)
      .post("/api/v1/internal/ingest")
      .set("X-Ingest-Secret", secret)
      .send({});

  /** A COMPLETED check made `ageDays` before `fixedNow`, kept 30 days. */
  async function seedCheck(label: string, ageDays: number) {
    const createdAt = new Date(fixedNow.getTime() - ageDays * DAY_MS);
    return prisma.customFactCheck.create({
      data: {
        userId: ownerId,
        dateWib: "2026-11-16",
        inputKind: "TEXT",
        inputText: `TEKS-RAHASIA ${label}`,
        title: label,
        status: "COMPLETED",
        assessment: "SUPPORTED",
        claim: "Klaim",
        explanation: "Penjelasan",
        unitsCharged: 4,
        createdAt,
        completedAt: createdAt,
        leaseExpiresAt: createdAt,
        expiresAt: new Date(createdAt.getTime() + 30 * DAY_MS),
      },
    });
  }

  it("hides an expired check from every read before it is purged", async () => {
    const expired = await seedCheck("lama", 31);
    const fresh = await seedCheck("baru", 1);
    const app = buildApp(fixedNow);

    const list = await request(app).get("/api/v1/fact-checks").set(OWNER);
    expect(list.body.data.items.map((item: { id: string }) => item.id)).toEqual(
      [fresh.id],
    );
    expect(
      (await request(app).get(`/api/v1/fact-checks/${expired.id}`).set(OWNER))
        .status,
    ).toBe(404);
    expect(
      (await request(app).get(`/api/v1/fact-checks/${fresh.id}`).set(OWNER))
        .status,
    ).toBe(200);
    // Still in the table until the trigger runs.
    expect(await prisma.customFactCheck.count()).toBe(2);
  });

  it("deletes expired checks, with their stored text, on the ingest trigger", async () => {
    const expired = await seedCheck("lama", 31);
    const fresh = await seedCheck("baru", 1);

    const res = await trigger(buildApp(fixedNow));
    expect(res.status).toBe(202);
    expect(
      await prisma.customFactCheck.findMany({ select: { id: true } }),
    ).toEqual([{ id: fresh.id }]);
    expect(
      await prisma.customFactCheck.count({ where: { id: expired.id } }),
    ).toBe(0);

    // A wrong secret deletes nothing.
    const bad = buildApp(new Date(fixedNow.getTime() + 40 * DAY_MS));
    expect((await trigger(bad, "wrong")).status).toBe(403);
    expect(await prisma.customFactCheck.count()).toBe(1);
  });

  it("fails and refunds a check whose runner stopped, on the ingest trigger", async () => {
    const startedAt = new Date(fixedNow.getTime() - 60 * 60_000);
    const stuck = await prisma.customFactCheck.create({
      data: {
        userId: ownerId,
        dateWib: "2026-12-16",
        inputKind: "TEXT",
        inputText: "TEKS-RAHASIA tertahan",
        unitsCharged: 4,
        createdAt: startedAt,
        leaseExpiresAt: new Date(startedAt.getTime() + 3 * 60_000),
        expiresAt: new Date(startedAt.getTime() + 30 * DAY_MS),
      },
    });
    await prisma.dailyQuota.create({
      data: { userId: ownerId, dateWib: "2026-12-16", usedCount: 4 },
    });

    expect((await trigger(buildApp(fixedNow))).status).toBe(202);

    expect(
      await prisma.customFactCheck.findUniqueOrThrow({
        where: { id: stuck.id },
        select: {
          status: true,
          failureReason: true,
          refunded: true,
          inputText: true,
        },
      }),
    ).toEqual({
      status: "FAILED",
      failureReason: "ABANDONED",
      refunded: true,
      inputText: null,
    });
    const quota = await prisma.dailyQuota.findUniqueOrThrow({
      where: { userId_dateWib: { userId: ownerId, dateWib: "2026-12-16" } },
    });
    expect(quota.usedCount).toBe(0);
  });

  it("never fails the ingest when cleanup fails, and logs no input", async () => {
    await seedCheck("lama", 31);
    vi.spyOn(prisma.customFactCheck, "deleteMany").mockRejectedValueOnce(
      new Error("db hiccup"),
    );
    const { logger, entries } = createRecordingLogger();
    const res = await trigger(buildApp(fixedNow, {}, logger));
    expect(res.status).toBe(202);
    expect(await prisma.customFactCheck.count()).toBe(1);
    expect(entries.map((entry) => entry.message)).toContain(
      "Custom FactCheck housekeeping failed",
    );
    expect(JSON.stringify(entries)).not.toContain("TEKS-RAHASIA");
  });

  it("keeps a new check for the configured number of days", async () => {
    const app = buildApp(fixedNow, {
      webSearcher: { search: async () => [] },
      // Never the default OpenRouter adapters: a test must not call a provider.
      factChecker: {
        stateClaim: async () => ({ claim: "Klaim", query: "klaim" }),
        explain: async () => ({ explanation: "Penjelasan" }),
      },
      stanceLabeller: { label: async () => ({ stances: [] }) },
      customFactCheckConfig: {
        quotaCost: 4,
        maxTextChars: 15_000,
        retentionDays: 7,
      },
    });
    const post = await request(app)
      .post("/api/v1/fact-checks")
      .set(OWNER)
      .send({
        kind: "TEXT",
        text: "Kabar yang beredar luas hari ini. ".repeat(10),
      });
    expect(post.status).toBe(202);
    expect(post.body.data.customFactCheck.expiresAt).toBe(
      new Date(fixedNow.getTime() + 7 * DAY_MS).toISOString(),
    );
    await vi.waitFor(
      async () => {
        const row = await prisma.customFactCheck.findFirstOrThrow();
        expect(["COMPLETED", "FAILED"]).toContain(row.status);
      },
      { timeout: 5_000, interval: 25 },
    );
  });
});
