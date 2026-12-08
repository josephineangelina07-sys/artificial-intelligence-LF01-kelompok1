import dotenv from "dotenv";
import express from "express";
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
import { createApp } from "../src/app.js";
import { createPrismaClient } from "../src/db/prisma.js";
import { seedCanonicalTopics } from "../src/db/seedTopics.js";
import type { PrismaClient } from "../src/generated/prisma/client.js";
import type { AuthVerifier, AuthVerifyResult } from "../src/lib/auth.js";
import { ok } from "../src/lib/envelope.js";
import type { Logger } from "../src/lib/logger.js";
import { createAuthMiddleware } from "../src/middleware/auth.js";
import { createErrorHandler } from "../src/middleware/errorHandler.js";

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

describe("Auth and Users HTTP seam", () => {
  let prisma: PrismaClient;

  beforeAll(() => {
    prisma = createPrismaClient(testDatabaseUrl);
  });

  beforeEach(async () => {
    await prisma.dailyQuota.deleteMany();
    await prisma.userTopic.deleteMany();
    await prisma.user.deleteMany();
    await prisma.topic.deleteMany();
    await seedCanonicalTopics(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  describe("AuthVerifier & requireAuth token rejection", () => {
    it("returns 401 UNAUTHORIZED when Authorization header is missing, non-Bearer, empty Bearer, or invalid", async () => {
      const authVerifier = createFakeAuthVerifier({
        "invalid-token": { ok: false, reason: "invalid" },
      });
      const app = createApp({ prisma, logger: silentLogger, authVerifier });

      const missingRes = await request(app).get("/api/v1/users/me");
      expect(missingRes.status).toBe(401);
      expect(missingRes.body).toEqual({
        success: false,
        data: null,
        error: {
          code: "UNAUTHORIZED",
          message: "Missing or invalid authorization token",
        },
      });

      const nonBearerRes = await request(app)
        .get("/api/v1/users/me")
        .set("Authorization", "Basic dXNlcjpwYXNz");
      expect(nonBearerRes.status).toBe(401);
      expect(nonBearerRes.body.error.code).toBe("UNAUTHORIZED");

      const emptyBearerRes = await request(app)
        .get("/api/v1/users/me")
        .set("Authorization", "Bearer   ");
      expect(emptyBearerRes.status).toBe(401);
      expect(emptyBearerRes.body.error.code).toBe("UNAUTHORIZED");

      const invalidRes = await request(app)
        .get("/api/v1/users/me")
        .set("Authorization", "Bearer invalid-token");
      expect(invalidRes.status).toBe(401);
      expect(invalidRes.body).toEqual({
        success: false,
        data: null,
        error: {
          code: "UNAUTHORIZED",
          message: "Invalid access token",
        },
      });
    });

    it("returns 401 TOKEN_EXPIRED when AuthVerifier reports an expired token", async () => {
      const authVerifier = createFakeAuthVerifier({
        "expired-token": { ok: false, reason: "expired" },
      });
      const app = createApp({ prisma, logger: silentLogger, authVerifier });

      const res = await request(app)
        .get("/api/v1/users/me")
        .set("Authorization", "Bearer expired-token");

      expect(res.status).toBe(401);
      expect(res.body).toEqual({
        success: false,
        data: null,
        error: {
          code: "TOKEN_EXPIRED",
          message: "Access token has expired",
        },
      });
    });
  });

  describe("Lazy public.User upsert & idempotency", () => {
    const userAId = "11111111-1111-4111-8111-111111111111";
    const userBId = "22222222-2222-4222-8222-222222222222";

    it("lazily creates public.User on first request and updates idempotently on repeated requests", async () => {
      let currentDisplayName: string | null = "Jose";
      let currentEmail = "jose@example.com";

      const authVerifier: AuthVerifier = {
        async verifyToken(token: string): Promise<AuthVerifyResult> {
          if (token === "token-a") {
            return {
              ok: true,
              user: {
                id: userAId,
                email: currentEmail,
                displayName: currentDisplayName,
              },
            };
          }
          return { ok: false, reason: "invalid" };
        },
      };

      const app = createApp({ prisma, logger: silentLogger, authVerifier });

      const firstRes = await request(app)
        .get("/api/v1/users/me")
        .set("Authorization", "Bearer token-a");

      expect(firstRes.status).toBe(200);
      expect(firstRes.body.success).toBe(true);
      expect(firstRes.body.error).toBeNull();
      expect(firstRes.body.data).toMatchObject({
        id: userAId,
        email: "jose@example.com",
        displayName: "Jose",
      });

      const usersAfterFirst = await prisma.user.findMany();
      expect(usersAfterFirst).toHaveLength(1);
      expect(usersAfterFirst[0]?.id).toBe(userAId);

      currentDisplayName = "Jose Updated";
      currentEmail = "jose.new@example.com";

      const secondRes = await request(app)
        .get("/api/v1/users/me")
        .set("Authorization", "Bearer token-a");

      expect(secondRes.status).toBe(200);
      expect(secondRes.body.data).toMatchObject({
        id: userAId,
        email: "jose.new@example.com",
        displayName: "Jose Updated",
      });

      const usersAfterSecond = await prisma.user.findMany();
      expect(usersAfterSecond).toHaveLength(1);
      expect(usersAfterSecond[0]?.displayName).toBe("Jose Updated");
      expect(usersAfterSecond[0]?.email).toBe("jose.new@example.com");
    });

    it("handles concurrent first requests for the same user idempotently", async () => {
      const authVerifier = createFakeAuthVerifier({
        "token-a": {
          ok: true,
          user: {
            id: userAId,
            email: "concurrent@example.com",
            displayName: "Concurrent User",
          },
        },
      });
      const app = createApp({ prisma, logger: silentLogger, authVerifier });

      const [res1, res2] = await Promise.all([
        request(app)
          .get("/api/v1/users/me")
          .set("Authorization", "Bearer token-a"),
        request(app)
          .get("/api/v1/users/me")
          .set("Authorization", "Bearer token-a"),
      ]);

      expect(res1.status).toBe(200);
      expect(res2.status).toBe(200);

      const users = await prisma.user.findMany();
      expect(users).toHaveLength(1);
      expect(users[0]?.id).toBe(userAId);
    });

    it("returns 409 CONFLICT when a different user id claims an already-registered email", async () => {
      const authVerifier = createFakeAuthVerifier({
        "token-a": {
          ok: true,
          user: {
            id: userAId,
            email: "shared@example.com",
            displayName: "Original User",
          },
        },
        "token-b": {
          ok: true,
          user: {
            id: userBId,
            email: "shared@example.com",
            displayName: "Conflicting User",
          },
        },
      });
      const app = createApp({ prisma, logger: silentLogger, authVerifier });

      const firstRes = await request(app)
        .get("/api/v1/users/me")
        .set("Authorization", "Bearer token-a");
      expect(firstRes.status).toBe(200);

      const conflictRes = await request(app)
        .get("/api/v1/users/me")
        .set("Authorization", "Bearer token-b");

      expect(conflictRes.status).toBe(409);
      expect(conflictRes.body).toEqual({
        success: false,
        data: null,
        error: {
          code: "CONFLICT",
          message: "Email is already associated with another user",
        },
      });

      const existing = await prisma.user.findUnique({ where: { id: userAId } });
      expect(existing?.displayName).toBe("Original User");
    });

    it("skips DB writes and leaves User.updatedAt untouched when email and displayName are unchanged", async () => {
      const authVerifier = createFakeAuthVerifier({
        "token-a": {
          ok: true,
          user: {
            id: userAId,
            email: "unchanged@example.com",
            displayName: "Jose",
          },
        },
      });
      const app = createApp({ prisma, logger: silentLogger, authVerifier });

      const firstRes = await request(app)
        .get("/api/v1/users/me")
        .set("Authorization", "Bearer token-a");
      expect(firstRes.status).toBe(200);

      await prisma.$executeRaw`UPDATE "User" SET "updatedAt" = '2020-01-01T00:00:00.000Z'::timestamptz WHERE id = ${userAId}::uuid`;

      const updateSpy = vi.spyOn(prisma.user, "update");
      const upsertSpy = vi.spyOn(prisma.user, "upsert");
      const createSpy = vi.spyOn(prisma.user, "create");
      try {
        const secondRes = await request(app)
          .get("/api/v1/users/me")
          .set("Authorization", "Bearer token-a");
        expect(secondRes.status).toBe(200);
        expect(updateSpy).not.toHaveBeenCalled();
        expect(upsertSpy).not.toHaveBeenCalled();
        expect(createSpy).not.toHaveBeenCalled();
      } finally {
        updateSpy.mockRestore();
        upsertSpy.mockRestore();
        createSpy.mockRestore();
      }

      const persisted = await prisma.user.findUniqueOrThrow({
        where: { id: userAId },
      });
      expect(persisted.updatedAt.toISOString()).toBe(
        "2020-01-01T00:00:00.000Z",
      );
    });

    it("updates User when displayName or email changes and returns 409 CONFLICT if new email belongs to another user", async () => {
      let userAEmail = "a@example.com";
      let userADisplayName: string | null = "Alice";

      const authVerifier: AuthVerifier = {
        async verifyToken(token: string): Promise<AuthVerifyResult> {
          if (token === "token-a") {
            return {
              ok: true,
              user: {
                id: userAId,
                email: userAEmail,
                displayName: userADisplayName,
              },
            };
          }
          if (token === "token-b") {
            return {
              ok: true,
              user: {
                id: userBId,
                email: "b@example.com",
                displayName: "Bob",
              },
            };
          }
          return { ok: false, reason: "invalid" };
        },
      };
      const app = createApp({ prisma, logger: silentLogger, authVerifier });

      expect(
        (
          await request(app)
            .get("/api/v1/users/me")
            .set("Authorization", "Bearer token-a")
        ).status,
      ).toBe(200);
      expect(
        (
          await request(app)
            .get("/api/v1/users/me")
            .set("Authorization", "Bearer token-b")
        ).status,
      ).toBe(200);

      userADisplayName = "Alice Updated";
      const nameUpdateRes = await request(app)
        .get("/api/v1/users/me")
        .set("Authorization", "Bearer token-a");
      expect(nameUpdateRes.status).toBe(200);
      expect(
        (await prisma.user.findUniqueOrThrow({ where: { id: userAId } }))
          .displayName,
      ).toBe("Alice Updated");

      userAEmail = "a.new@example.com";
      const emailUpdateRes = await request(app)
        .get("/api/v1/users/me")
        .set("Authorization", "Bearer token-a");
      expect(emailUpdateRes.status).toBe(200);
      expect(
        (await prisma.user.findUniqueOrThrow({ where: { id: userAId } })).email,
      ).toBe("a.new@example.com");

      userAEmail = "b@example.com";
      const conflictRes = await request(app)
        .get("/api/v1/users/me")
        .set("Authorization", "Bearer token-a");
      expect(conflictRes.status).toBe(409);
      expect(conflictRes.body).toEqual({
        success: false,
        data: null,
        error: {
          code: "CONFLICT",
          message: "Email is already associated with another user",
        },
      });
      expect(
        (await prisma.user.findUniqueOrThrow({ where: { id: userAId } })).email,
      ).toBe("a.new@example.com");
    });
  });

  describe("GET /api/v1/users/me quota & WIB boundaries", () => {
    const userId = "11111111-1111-4111-8111-111111111111";

    it("returns topics: [] and default quota { used: 0, limit: 15, remaining: 15, resetsAt } at 17:00 WIB", async () => {
      const authVerifier = createFakeAuthVerifier({
        "token-a": {
          ok: true,
          user: { id: userId, email: "quota@example.com", displayName: null },
        },
      });
      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier,
        now: () => new Date("2026-12-03T10:00:00.000Z"),
      });

      const res = await request(app)
        .get("/api/v1/users/me")
        .set("Authorization", "Bearer token-a");

      expect(res.status).toBe(200);
      expect(res.body.data.topics).toEqual([]);
      expect(res.body.data.quota).toEqual({
        used: 0,
        limit: 15,
        remaining: 15,
        resetsAt: "2026-12-03T17:00:00.000Z",
      });
    });

    it("rolls over dateWib and resetsAt at 00:00 WIB and isolates today's DailyQuota from yesterday's", async () => {
      const authVerifier = createFakeAuthVerifier({
        "token-a": {
          ok: true,
          user: { id: userId, email: "quota@example.com", displayName: "Jose" },
        },
      });

      await prisma.user.create({
        data: { id: userId, email: "quota@example.com", displayName: "Jose" },
      });
      await prisma.dailyQuota.createMany({
        data: [
          { userId, dateWib: "2026-12-03", usedCount: 15 },
          { userId, dateWib: "2026-12-04", usedCount: 6 },
        ],
      });

      const app = createApp({
        prisma,
        logger: silentLogger,
        authVerifier,
        now: () => new Date("2026-12-03T17:00:00.000Z"),
      });

      const res = await request(app)
        .get("/api/v1/users/me")
        .set("Authorization", "Bearer token-a");

      expect(res.status).toBe(200);
      expect(res.body.data.quota).toEqual({
        used: 6,
        limit: 15,
        remaining: 9,
        resetsAt: "2026-12-04T17:00:00.000Z",
      });
    });

    it("reads DAILY_QUOTA_LIMIT from env var, respects deps.dailyQuotaLimit, and clamps remaining at 0", async () => {
      const authVerifier = createFakeAuthVerifier({
        "token-a": {
          ok: true,
          user: { id: userId, email: "quota@example.com", displayName: "Jose" },
        },
      });

      await prisma.user.create({
        data: { id: userId, email: "quota@example.com", displayName: "Jose" },
      });
      await prisma.dailyQuota.create({
        data: { userId, dateWib: "2026-12-03", usedCount: 8 },
      });

      const prevEnv = process.env["DAILY_QUOTA_LIMIT"];
      process.env["DAILY_QUOTA_LIMIT"] = "20";
      try {
        const envApp = createApp({
          prisma,
          logger: silentLogger,
          authVerifier,
          now: () => new Date("2026-12-03T10:00:00.000Z"),
        });

        const envRes = await request(envApp)
          .get("/api/v1/users/me")
          .set("Authorization", "Bearer token-a");

        expect(envRes.status).toBe(200);
        expect(envRes.body.data.quota).toEqual({
          used: 8,
          limit: 20,
          remaining: 12,
          resetsAt: "2026-12-03T17:00:00.000Z",
        });
      } finally {
        if (prevEnv === undefined) {
          delete process.env["DAILY_QUOTA_LIMIT"];
        } else {
          process.env["DAILY_QUOTA_LIMIT"] = prevEnv;
        }
      }

      const clampedApp = createApp({
        prisma,
        logger: silentLogger,
        authVerifier,
        dailyQuotaLimit: 5,
        now: () => new Date("2026-12-03T10:00:00.000Z"),
      });

      const clampedRes = await request(clampedApp)
        .get("/api/v1/users/me")
        .set("Authorization", "Bearer token-a");

      expect(clampedRes.status).toBe(200);
      expect(clampedRes.body.data.quota).toEqual({
        used: 8,
        limit: 5,
        remaining: 0,
        resetsAt: "2026-12-03T17:00:00.000Z",
      });
    });
  });

  describe("PATCH /api/v1/users/me/topics validation & atomic replacement", () => {
    const userId = "11111111-1111-4111-8111-111111111111";

    it("returns 401 UNAUTHORIZED when unauthenticated", async () => {
      const authVerifier = createFakeAuthVerifier({});
      const app = createApp({ prisma, logger: silentLogger, authVerifier });

      const res = await request(app)
        .patch("/api/v1/users/me/topics")
        .send({ topicSlugs: ["teknologi"] });

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("UNAUTHORIZED");
    });

    it("saves valid canonical slugs (deduplicated, ordered), replaces atomically, and clears on []", async () => {
      const authVerifier = createFakeAuthVerifier({
        "token-a": {
          ok: true,
          user: { id: userId, email: "prefs@example.com", displayName: "Jose" },
        },
      });
      const app = createApp({ prisma, logger: silentLogger, authVerifier });

      const saveRes = await request(app)
        .patch("/api/v1/users/me/topics")
        .set("Authorization", "Bearer token-a")
        .send({ topicSlugs: ["teknologi", "ekonomi", "teknologi"] });

      expect(saveRes.status).toBe(200);
      expect(saveRes.body.success).toBe(true);
      expect(saveRes.body.error).toBeNull();
      expect(
        saveRes.body.data.topics.map((t: { slug: string }) => t.slug),
      ).toEqual(["ekonomi", "teknologi"]);

      const meAfterSave = await request(app)
        .get("/api/v1/users/me")
        .set("Authorization", "Bearer token-a");
      expect(meAfterSave.status).toBe(200);
      expect(
        meAfterSave.body.data.topics.map((t: { slug: string }) => t.slug),
      ).toEqual(["ekonomi", "teknologi"]);

      const replaceRes = await request(app)
        .patch("/api/v1/users/me/topics")
        .set("Authorization", "Bearer token-a")
        .send({ topicSlugs: ["nasional"] });

      expect(replaceRes.status).toBe(200);
      expect(
        replaceRes.body.data.topics.map((t: { slug: string }) => t.slug),
      ).toEqual(["nasional"]);

      const clearRes = await request(app)
        .patch("/api/v1/users/me/topics")
        .set("Authorization", "Bearer token-a")
        .send({ topicSlugs: [] });

      expect(clearRes.status).toBe(200);
      expect(clearRes.body.data.topics).toEqual([]);
    });

    it("rejects unknown slugs, missing topicSlugs, or non-array payloads with 400 VALIDATION_ERROR without mutating saved topics", async () => {
      const authVerifier = createFakeAuthVerifier({
        "token-a": {
          ok: true,
          user: { id: userId, email: "prefs@example.com", displayName: "Jose" },
        },
      });
      const app = createApp({ prisma, logger: silentLogger, authVerifier });

      await request(app)
        .patch("/api/v1/users/me/topics")
        .set("Authorization", "Bearer token-a")
        .send({ topicSlugs: ["teknologi"] });

      const unknownRes = await request(app)
        .patch("/api/v1/users/me/topics")
        .set("Authorization", "Bearer token-a")
        .send({ topicSlugs: ["teknologi", "crypto"] });

      expect(unknownRes.status).toBe(400);
      expect(unknownRes.body.success).toBe(false);
      expect(unknownRes.body.data).toBeNull();
      expect(unknownRes.body.error.code).toBe("VALIDATION_ERROR");
      expect(unknownRes.body.error.details).toBeDefined();

      const missingRes = await request(app)
        .patch("/api/v1/users/me/topics")
        .set("Authorization", "Bearer token-a")
        .send({});

      expect(missingRes.status).toBe(400);
      expect(missingRes.body.error.code).toBe("VALIDATION_ERROR");

      const nonArrayRes = await request(app)
        .patch("/api/v1/users/me/topics")
        .set("Authorization", "Bearer token-a")
        .send({ topicSlugs: "teknologi" });

      expect(nonArrayRes.status).toBe(400);
      expect(nonArrayRes.body.error.code).toBe("VALIDATION_ERROR");

      const meRes = await request(app)
        .get("/api/v1/users/me")
        .set("Authorization", "Bearer token-a");
      expect(
        meRes.body.data.topics.map((t: { slug: string }) => t.slug),
      ).toEqual(["teknologi"]);
    });
  });

  describe("optionalAuth middleware variant", () => {
    const userId = "11111111-1111-4111-8111-111111111111";

    function createOptionalAuthTestApp(authVerifier: AuthVerifier) {
      const app = express();
      const { optionalAuth } = createAuthMiddleware({ prisma, authVerifier });

      app.get("/test-optional", optionalAuth, (req, res) => {
        res.status(200).json(ok({ authUser: req.authUser ?? null }));
      });
      app.use(createErrorHandler(silentLogger));
      return app;
    }

    it("treats absent Authorization header as guest without creating a User row", async () => {
      const authVerifier = createFakeAuthVerifier({});
      const app = createOptionalAuthTestApp(authVerifier);

      const res = await request(app).get("/test-optional");

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        success: true,
        data: { authUser: null },
        error: null,
      });

      const emptyRes = await request(app)
        .get("/test-optional")
        .set("Authorization", "");
      expect(emptyRes.status).toBe(200);
      expect(emptyRes.body.data.authUser).toBeNull();

      expect(await prisma.user.count()).toBe(0);
    });

    it("authenticates and lazily upserts User when a valid Bearer token is present", async () => {
      const authVerifier = createFakeAuthVerifier({
        "token-a": {
          ok: true,
          user: {
            id: userId,
            email: "guest-up@example.com",
            displayName: "Opt",
          },
        },
      });
      const app = createOptionalAuthTestApp(authVerifier);

      const res = await request(app)
        .get("/test-optional")
        .set("Authorization", "Bearer token-a");

      expect(res.status).toBe(200);
      expect(res.body.data.authUser).toMatchObject({
        id: userId,
        email: "guest-up@example.com",
        displayName: "Opt",
      });
      expect(await prisma.user.count()).toBe(1);
    });

    it("returns 401 UNAUTHORIZED or 401 TOKEN_EXPIRED when a present Bearer token is invalid or expired", async () => {
      const authVerifier = createFakeAuthVerifier({
        "invalid-token": { ok: false, reason: "invalid" },
        "expired-token": { ok: false, reason: "expired" },
      });
      const app = createOptionalAuthTestApp(authVerifier);

      const invalidRes = await request(app)
        .get("/test-optional")
        .set("Authorization", "Bearer invalid-token");
      expect(invalidRes.status).toBe(401);
      expect(invalidRes.body.error.code).toBe("UNAUTHORIZED");

      const expiredRes = await request(app)
        .get("/test-optional")
        .set("Authorization", "Bearer expired-token");
      expect(expiredRes.status).toBe(401);
      expect(expiredRes.body.error.code).toBe("TOKEN_EXPIRED");
    });
  });
});
