import dotenv from "dotenv";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createPrismaClient } from "../src/db/prisma.js";
import { seedCanonicalTopics } from "../src/db/seedTopics.js";
import type { PrismaClient } from "../src/generated/prisma/client.js";
import type { AuthVerifier, AuthVerifyResult } from "../src/lib/auth.js";
import type { Logger } from "../src/lib/logger.js";

dotenv.config({ path: ".env.test" });

const testDatabaseUrl = process.env["DATABASE_URL"];
if (!testDatabaseUrl || !testDatabaseUrl.endsWith("_test")) {
  throw new Error(
    `Refusing to run integration tests without a *_test DATABASE_URL (got: ${testDatabaseUrl ?? "undefined"})`,
  );
}

const silentLogger: Logger = {
  info: () => {},
  warn: () => {},
  error: () => {},
};

function createFakeAuthVerifier(
  tokens: Record<string, AuthVerifyResult>,
): AuthVerifier {
  return {
    async verifyToken(token: string): Promise<AuthVerifyResult> {
      return tokens[token] ?? { ok: false, reason: "invalid" };
    },
  };
}

async function resetDatabase(prisma: PrismaClient): Promise<void> {
  await prisma.sourceArticle.deleteMany();
  await prisma.story.deleteMany();
  await prisma.digest.deleteMany();
  await prisma.dailyQuota.deleteMany();
  await prisma.userTopic.deleteMany();
  await prisma.user.deleteMany();
  await prisma.topic.deleteMany();
}

describe("Digest Archive Dates HTTP seam (GET /api/v1/digest/dates)", () => {
  let prisma: PrismaClient;

  beforeAll(() => {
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

  function buildSequentialDates(count: number): string[] {
    const startMs = Date.UTC(2025, 0, 1);
    const dayMs = 24 * 60 * 60 * 1000;
    const dates: string[] = [];
    for (let i = 0; i < count; i += 1) {
      dates.push(new Date(startMs + i * dayMs).toISOString().slice(0, 10));
    }
    return dates;
  }

  async function getTopicId(slug: string): Promise<string> {
    const topic = await prisma.topic.findUniqueOrThrow({
      where: { slug },
      select: { id: true },
    });
    return topic.id;
  }

  async function seedPopulatedDigests(
    dates: readonly string[],
    topicId: string,
  ): Promise<void> {
    await prisma.digest.createMany({
      data: dates.map((digestDate) => ({ digestDate })),
    });
    const digests = await prisma.digest.findMany({
      where: { digestDate: { in: [...dates] } },
      select: { id: true, digestDate: true },
    });
    await prisma.story.createMany({
      data: digests.map((digest) => ({
        digestId: digest.id,
        topicId,
        title: `Story for ${digest.digestDate}`,
        summary: `Summary for ${digest.digestDate}`,
        keyPoints: ["Poin utama"],
        perspectiveComparison: [],
        sourceCount: 1,
      })),
    });
  }

  it("returns { dates: [] } when the database has no Digests", async () => {
    const app = createApp({
      prisma,
      logger: silentLogger,
      authVerifier: createFakeAuthVerifier({}),
    });

    const response = await request(app).get("/api/v1/digest/dates");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      data: { dates: [] },
      error: null,
    });
  });

  it("returns populated Digest dates newest first and excludes empty Digests", async () => {
    const topicId = await getTopicId("nasional");
    await seedPopulatedDigests(
      ["2026-12-01", "2026-12-03", "2026-12-02"],
      topicId,
    );
    await prisma.digest.create({ data: { digestDate: "2026-12-04" } });

    const app = createApp({
      prisma,
      logger: silentLogger,
      authVerifier: createFakeAuthVerifier({}),
    });

    const response = await request(app).get("/api/v1/digest/dates");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      data: {
        dates: ["2026-12-03", "2026-12-02", "2026-12-01"],
      },
      error: null,
    });
  });

  it("respects explicit limit query parameter", async () => {
    const topicId = await getTopicId("ekonomi");
    await seedPopulatedDigests(
      ["2026-12-01", "2026-12-02", "2026-12-03"],
      topicId,
    );

    const app = createApp({
      prisma,
      logger: silentLogger,
      authVerifier: createFakeAuthVerifier({}),
    });

    const response = await request(app).get("/api/v1/digest/dates?limit=2");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      data: { dates: ["2026-12-03", "2026-12-02"] },
      error: null,
    });
  });

  it("defaults limit to 90 when omitted", async () => {
    const topicId = await getTopicId("teknologi");
    const chronological = buildSequentialDates(95);
    await seedPopulatedDigests(chronological, topicId);

    const app = createApp({
      prisma,
      logger: silentLogger,
      authVerifier: createFakeAuthVerifier({}),
    });

    const response = await request(app).get("/api/v1/digest/dates");

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    const dates = response.body.data.dates as string[];
    expect(dates).toHaveLength(90);
    expect(dates[0]).toBe(chronological[94]);
    expect(dates[89]).toBe(chronological[5]);
  });

  it("clamps limit to max 365", async () => {
    const topicId = await getTopicId("olahraga");
    const chronological = buildSequentialDates(370);
    await seedPopulatedDigests(chronological, topicId);

    const app = createApp({
      prisma,
      logger: silentLogger,
      authVerifier: createFakeAuthVerifier({}),
    });

    const response = await request(app).get("/api/v1/digest/dates?limit=500");

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    const dates = response.body.data.dates as string[];
    expect(dates).toHaveLength(365);
    expect(dates[0]).toBe(chronological[369]);
    expect(dates[364]).toBe(chronological[5]);
  });

  it.each(["0", "-1", "abc", "1.5", ""])(
    "rejects invalid limit %j with 400 VALIDATION_ERROR",
    async (badLimit) => {
      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier: createFakeAuthVerifier({}),
      });

      const response = await request(app)
        .get("/api/v1/digest/dates")
        .query({ limit: badLimit });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe("VALIDATION_ERROR");
      expect(response.body.error.details.fieldErrors.limit).toBeDefined();
    },
  );

  it("returns 401 UNAUTHORIZED for an invalid Bearer token", async () => {
    const app = createApp({
      prisma,
      logger: silentLogger,
      authVerifier: createFakeAuthVerifier({}),
    });

    const response = await request(app)
      .get("/api/v1/digest/dates")
      .set("Authorization", "Bearer bad-token");

    expect(response.status).toBe(401);
    expect(response.body.success).toBe(false);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
  });

  it("returns 401 TOKEN_EXPIRED for an expired Bearer token", async () => {
    const app = createApp({
      prisma,
      logger: silentLogger,
      authVerifier: createFakeAuthVerifier({
        "expired-token": { ok: false, reason: "expired" },
      }),
    });

    const response = await request(app)
      .get("/api/v1/digest/dates")
      .set("Authorization", "Bearer expired-token");

    expect(response.status).toBe(401);
    expect(response.body.success).toBe(false);
    expect(response.body.error.code).toBe("TOKEN_EXPIRED");
  });

  it("returns 200 with dates for a valid Bearer token", async () => {
    const topicId = await getTopicId("nasional");
    await seedPopulatedDigests(["2026-12-03"], topicId);

    const app = createApp({
      prisma,
      logger: silentLogger,
      authVerifier: createFakeAuthVerifier({
        "valid-token": {
          ok: true,
          user: {
            id: "11111111-1111-4111-8111-111111111111",
            email: "reader@example.com",
            displayName: "Reader",
          },
        },
      }),
    });

    const response = await request(app)
      .get("/api/v1/digest/dates")
      .set("Authorization", "Bearer valid-token");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      data: { dates: ["2026-12-03"] },
      error: null,
    });
  });
});
