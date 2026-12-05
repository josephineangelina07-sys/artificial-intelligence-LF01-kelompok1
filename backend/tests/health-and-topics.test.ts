import dotenv from "dotenv";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createPrismaClient } from "../src/db/prisma.js";
import { seedCanonicalTopics } from "../src/db/seedTopics.js";
import type { Logger } from "../src/lib/logger.js";
import type { PrismaClient } from "../src/generated/prisma/client.js";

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

describe("Health and Topics HTTP seam", () => {
  let prisma: PrismaClient;

  beforeAll(() => {
    prisma = createPrismaClient(testDatabaseUrl);
  });

  beforeEach(async () => {
    await prisma.topic.deleteMany();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("GET /api/v1/health returns 200 with connected database and UTC ISO timestamp", async () => {
    const app = createApp({ prisma, logger: silentLogger });

    const res = await request(app).get("/api/v1/health");

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/application\/json/);
    expect(res.body.success).toBe(true);
    expect(res.body.error).toBeNull();
    expect(res.body.data.status).toBe("ok");
    expect(res.body.data.database).toBe("connected");
    expect(typeof res.body.data.timestamp).toBe("string");
    expect(res.body.data.timestamp).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
    );
  });

  it("GET /api/v1/health returns 500 INTERNAL_ERROR without leaking secrets or stack traces on DB failure", async () => {
    const failingPrisma = {
      $queryRaw: async () => {
        throw new Error(
          "connection failed for postgresql://postgres:supersecret@localhost:5432/newsbit_test",
        );
      },
    } as unknown as PrismaClient;

    const app = createApp({ prisma: failingPrisma, logger: silentLogger });
    const res = await request(app).get("/api/v1/health");

    expect(res.status).toBe(500);
    expect(res.headers["content-type"]).toMatch(/application\/json/);
    expect(res.body).toEqual({
      success: false,
      data: null,
      error: {
        code: "INTERNAL_ERROR",
        message: "Internal server error",
      },
    });
    expect(res.text).not.toContain("supersecret");
    expect(res.text).not.toContain("at ");
  });

  it("GET /api/v1/topics returns the 8 seeded canonical topics (isCustom: false) and excludes custom topics", async () => {
    await seedCanonicalTopics(prisma);
    await seedCanonicalTopics(prisma);

    await prisma.topic.create({
      data: { slug: "custom-ai", name: "Custom AI", isCustom: true },
    });

    const app = createApp({ prisma, logger: silentLogger });
    const res = await request(app).get("/api/v1/topics");

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/application\/json/);
    expect(res.body.success).toBe(true);
    expect(res.body.error).toBeNull();
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data).toHaveLength(8);

    const slugs = res.body.data.map((t: { slug: string }) => t.slug);
    expect(slugs).toEqual([
      "ekonomi",
      "gaya-hidup",
      "hiburan",
      "internasional",
      "nasional",
      "olahraga",
      "otomotif",
      "teknologi",
    ]);

    for (const topic of res.body.data) {
      expect(typeof topic.id).toBe("string");
      expect(typeof topic.name).toBe("string");
      expect(topic.isCustom).toBe(false);
      expect(topic.createdAt).toMatch(
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
      );
    }
    expect(slugs).not.toContain("custom-ai");
  });

  it("enforces CORS_ORIGIN (default http://localhost:3005, custom override, and rejects other origins)", async () => {
    const defaultApp = createApp({ prisma, logger: silentLogger });

    const allowedDefault = await request(defaultApp)
      .get("/api/v1/health")
      .set("Origin", "http://localhost:3005");
    expect(allowedDefault.headers["access-control-allow-origin"]).toBe(
      "http://localhost:3005",
    );

    const disallowed = await request(defaultApp)
      .get("/api/v1/health")
      .set("Origin", "https://evil.example");
    expect(disallowed.headers["access-control-allow-origin"]).toBeUndefined();

    const customApp = createApp({
      prisma,
      corsOrigin: "https://newsbit.example",
      logger: silentLogger,
    });
    const allowedCustom = await request(customApp)
      .get("/api/v1/health")
      .set("Origin", "https://newsbit.example");
    expect(allowedCustom.headers["access-control-allow-origin"]).toBe(
      "https://newsbit.example",
    );
  });

  it("returns 404 NOT_FOUND envelope for unknown routes", async () => {
    const app = createApp({ prisma, logger: silentLogger });
    const res = await request(app).get("/api/v1/does-not-exist");

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      success: false,
      data: null,
      error: {
        code: "NOT_FOUND",
        message: "Route not found",
      },
    });
  });

  it("returns 400 VALIDATION_ERROR envelope for malformed JSON without leaking stack traces", async () => {
    const app = createApp({ prisma, logger: silentLogger });
    const res = await request(app)
      .post("/api/v1/topics")
      .set("Content-Type", "application/json")
      .send("{bad");

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      success: false,
      data: null,
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid JSON payload",
      },
    });
    expect(res.text).not.toContain("at ");
  });
});
