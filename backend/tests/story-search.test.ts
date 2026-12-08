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
  tokens: Record<string, AuthVerifyResult> = {},
): AuthVerifier {
  return {
    async verifyToken(token: string): Promise<AuthVerifyResult> {
      return tokens[token] ?? { ok: false, reason: "invalid" };
    },
  };
}

async function resetDatabase(prisma: PrismaClient): Promise<void> {
  await prisma.bookmark.deleteMany();
  await prisma.readingHistory.deleteMany();
  await prisma.chatMessage.deleteMany();
  await prisma.chatThread.deleteMany();
  await prisma.sourceArticle.deleteMany();
  await prisma.story.deleteMany();
  await prisma.digest.deleteMany();
  await prisma.dailyQuota.deleteMany();
  await prisma.userTopic.deleteMany();
  await prisma.user.deleteMany();
  await prisma.topic.deleteMany();
}

describe("Cross-Digest Story Search HTTP seam (GET /api/v1/stories)", () => {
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

  function buildApp(tokens: Record<string, AuthVerifyResult> = {}) {
    return createApp({
      prisma,
      logger: silentLogger,
      authVerifier: createFakeAuthVerifier(tokens),
      now: () => new Date("2026-12-08T10:00:00.000Z"),
    });
  }

  async function getTopicId(slug: string): Promise<string> {
    const topic = await prisma.topic.findUniqueOrThrow({
      where: { slug },
      select: { id: true },
    });
    return topic.id;
  }

  describe("query validation", () => {
    it("rejects missing, whitespace-only, too-short, too-long q, invalid topic, and invalid page/limit with 400 VALIDATION_ERROR", async () => {
      const app = buildApp();
      const tooLong = "a".repeat(101);

      const invalidQueries = [
        "",
        "q=",
        "q=%20%20%20",
        "q=a",
        "q=%20a%20",
        `q=${tooLong}`,
        "q=pajak&topic=crypto",
        "q=pajak&page=0",
        "q=pajak&page=-1",
        "q=pajak&page=1.5",
        "q=pajak&limit=0",
        "q=pajak&limit=abc",
      ];

      for (const qs of invalidQueries) {
        const res = await request(app).get(
          qs ? `/api/v1/stories?${qs}` : "/api/v1/stories",
        );
        expect(res.status, `Expected 400 for ?${qs}`).toBe(400);
        expect(res.body.success).toBe(false);
        expect(res.body.data).toBeNull();
        expect(res.body.error.code).toBe("VALIDATION_ERROR");
      }
    });

    it("accepts a 100-character trimmed q with 200 OK", async () => {
      const app = buildApp();
      const maxValid = `  ${"a".repeat(100)}  `;

      const res = await request(app)
        .get("/api/v1/stories")
        .query({ q: maxValid });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.error).toBeNull();
      expect(res.body.data).toEqual({
        items: [],
        pagination: {
          page: 1,
          limit: 20,
          total: 0,
          totalPages: 0,
        },
      });
    });
  });

  describe("cross-digest matching, StoryCard shape, and scope boundaries", () => {
    it("searches across multiple Digests, returns StoryCard shape, and excludes extractedText, keyPoints, and perspectiveComparison", async () => {
      const ekonomiId = await getTopicId("ekonomi");
      const teknologiId = await getTopicId("teknologi");
      const secretText = "SECRET_EXTRACTED_QUARTZ_BODY_DO_NOT_LEAK";

      const olderDigest = await prisma.digest.create({
        data: { digestDate: "2026-12-01" },
      });
      const newerDigest = await prisma.digest.create({
        data: { digestDate: "2026-12-05" },
      });

      const matchOlder = await prisma.story.create({
        data: {
          digestId: olderDigest.id,
          topicId: ekonomiId,
          title: "Kuartal Ketiga Positif",
          summary: "Investasi baterai lithium meningkat di Jawa.",
          keyPoints: ["Poin netral"],
          perspectiveComparison: [],
          sourceCount: 2,
          updatedAt: new Date("2026-12-01T10:00:00.000Z"),
          sourceArticles: {
            create: [
              {
                digestId: olderDigest.id,
                sourceName: "Detik",
                canonicalUrl: "https://finance.detik.com/lithium-1",
                title: "Detik Lithium",
                extractedText: secretText,
                isExcerptOnly: false,
                publishedAt: new Date("2026-12-01T08:00:00.000Z"),
              },
              {
                digestId: olderDigest.id,
                sourceName: "ANTARA",
                canonicalUrl: "https://www.antaranews.com/lithium-2",
                title: "ANTARA Lithium",
                extractedText: secretText,
                isExcerptOnly: true,
                publishedAt: new Date("2026-12-01T09:00:00.000Z"),
              },
              {
                digestId: olderDigest.id,
                sourceName: "Detik",
                canonicalUrl: "https://finance.detik.com/lithium-3",
                title: "Detik Lithium Follow-up",
                extractedText: secretText,
                isExcerptOnly: false,
                publishedAt: new Date("2026-12-01T09:30:00.000Z"),
              },
            ],
          },
        },
      });

      const matchNewer = await prisma.story.create({
        data: {
          digestId: newerDigest.id,
          topicId: teknologiId,
          title: "Pabrik Lithium Baru",
          summary: "Proyek energi bersih resmi dimulai.",
          keyPoints: ["Poin teknologi"],
          perspectiveComparison: [],
          sourceCount: 1,
          previousStoryId: matchOlder.id,
          whatsNew: "Pembangunan tahap kedua dimulai.",
          updatedAt: new Date("2026-12-05T11:00:00.000Z"),
        },
      });

      // Should NOT match: term only in keyPoints, perspectiveComparison, or extractedText
      await prisma.story.create({
        data: {
          digestId: newerDigest.id,
          topicId: ekonomiId,
          title: "Kebijakan Fiskal Tahunan",
          summary: "Pemerintah menyiapkan anggaran baru.",
          keyPoints: ["Menggunakan teknologi lithium untuk cadangan"],
          perspectiveComparison: [
            { sourceName: "ANTARA", angle: "Menyoroti pasokan lithium" },
          ],
          sourceCount: 1,
          updatedAt: new Date("2026-12-05T12:00:00.000Z"),
          sourceArticles: {
            create: [
              {
                digestId: newerDigest.id,
                sourceName: "CNN Indonesia",
                canonicalUrl: "https://www.cnnindonesia.com/fiskal-lithium",
                title: "CNN Fiskal",
                extractedText: `${secretText} lithium`,
                isExcerptOnly: false,
                publishedAt: new Date("2026-12-05T10:00:00.000Z"),
              },
            ],
          },
        },
      });

      const app = buildApp();
      const res = await request(app)
        .get("/api/v1/stories")
        .query({ q: "lithium" });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.error).toBeNull();
      expect(res.body.data.pagination).toEqual({
        page: 1,
        limit: 20,
        total: 2,
        totalPages: 1,
      });
      expect(
        res.body.data.items.map((item: { id: string }) => item.id),
      ).toEqual([matchNewer.id, matchOlder.id]);

      expect(res.body.data.items[0]).toEqual({
        id: matchNewer.id,
        digestDate: "2026-12-05",
        title: "Pabrik Lithium Baru",
        summary: "Proyek energi bersih resmi dimulai.",
        whatsNew: "Pembangunan tahap kedua dimulai.",
        continuesFrom: {
          id: matchOlder.id,
          digestDate: "2026-12-01",
        },
        topic: {
          id: teknologiId,
          slug: "teknologi",
          name: "Teknologi",
        },
        sourceCount: 1,
        sourceNames: [],
        isBookmarked: false,
        updatedAt: "2026-12-05T11:00:00.000Z",
      });

      expect(res.body.data.items[1]).toEqual({
        id: matchOlder.id,
        digestDate: "2026-12-01",
        title: "Kuartal Ketiga Positif",
        summary: "Investasi baterai lithium meningkat di Jawa.",
        whatsNew: null,
        continuesFrom: null,
        topic: {
          id: ekonomiId,
          slug: "ekonomi",
          name: "Ekonomi",
        },
        sourceCount: 2,
        sourceNames: ["ANTARA", "Detik"],
        isBookmarked: false,
        updatedAt: "2026-12-01T10:00:00.000Z",
      });

      expect(res.text).not.toContain(secretText);
    });
  });

  describe("hybrid FTS + per-token ILIKE, wildcards, and stopwords", () => {
    it("supports Indonesian bidirectional stemming across title and summary", async () => {
      const ekonomiId = await getTopicId("ekonomi");
      const digest = await prisma.digest.create({
        data: { digestDate: "2026-12-05" },
      });

      const naikStory = await prisma.story.create({
        data: {
          digestId: digest.id,
          topicId: ekonomiId,
          title: "Harga Beras Naik Lagi",
          summary: "Pasokan pangan terganggu cuaca.",
          keyPoints: [],
          perspectiveComparison: [],
          sourceCount: 1,
        },
      });
      const kenaikanStory = await prisma.story.create({
        data: {
          digestId: digest.id,
          topicId: ekonomiId,
          title: "Kenaikan Tarif Tol",
          summary: "Penyesuaian berlaku awal bulan.",
          keyPoints: [],
          perspectiveComparison: [],
          sourceCount: 1,
        },
      });
      const pajakStory = await prisma.story.create({
        data: {
          digestId: digest.id,
          topicId: ekonomiId,
          title: "Aturan Pajak Baru",
          summary: "Berlaku untuk sektor ritel.",
          keyPoints: [],
          perspectiveComparison: [],
          sourceCount: 1,
        },
      });
      const perpajakanStory = await prisma.story.create({
        data: {
          digestId: digest.id,
          topicId: ekonomiId,
          title: "Reformasi Perpajakan Nasional",
          summary: "Digitalisasi pelaporan tahunan.",
          keyPoints: [],
          perspectiveComparison: [],
          sourceCount: 1,
        },
      });

      const app = buildApp();

      const resKenaikan = await request(app)
        .get("/api/v1/stories")
        .query({ q: "kenaikan" });
      expect(resKenaikan.status).toBe(200);
      expect(
        resKenaikan.body.data.items.map((i: { id: string }) => i.id),
      ).toEqual(expect.arrayContaining([naikStory.id, kenaikanStory.id]));

      const resNaik = await request(app)
        .get("/api/v1/stories")
        .query({ q: "naik" });
      expect(resNaik.status).toBe(200);
      expect(resNaik.body.data.items.map((i: { id: string }) => i.id)).toEqual(
        expect.arrayContaining([naikStory.id, kenaikanStory.id]),
      );

      const resPajak = await request(app)
        .get("/api/v1/stories")
        .query({ q: "pajak" });
      expect(resPajak.status).toBe(200);
      expect(resPajak.body.data.items.map((i: { id: string }) => i.id)).toEqual(
        expect.arrayContaining([pajakStory.id, perpajakanStory.id]),
      );

      const resPerpajakan = await request(app)
        .get("/api/v1/stories")
        .query({ q: "perpajakan" });
      expect(resPerpajakan.status).toBe(200);
      expect(
        resPerpajakan.body.data.items.map((i: { id: string }) => i.id),
      ).toEqual(expect.arrayContaining([pajakStory.id, perpajakanStory.id]));
    });

    it("matches partial-word queries via ILIKE and multi-word order-independent AND queries (capped at 10 deduped tokens)", async () => {
      const ekonomiId = await getTopicId("ekonomi");
      const digest = await prisma.digest.create({
        data: { digestDate: "2026-12-05" },
      });

      const ekonStory = await prisma.story.create({
        data: {
          digestId: digest.id,
          topicId: ekonomiId,
          title: "Pertumbuhan Ekonomi Kuartal IV",
          summary: "Konsumsi rumah tangga tetap kuat.",
          keyPoints: [],
          perspectiveComparison: [],
          sourceCount: 1,
        },
      });
      const bankIndoStory = await prisma.story.create({
        data: {
          digestId: digest.id,
          topicId: ekonomiId,
          title: "Indonesia dan Bank Dunia Sepakat",
          summary: "Kerja sama pembiayaan hijau.",
          keyPoints: [],
          perspectiveComparison: [],
          sourceCount: 1,
        },
      });
      await prisma.story.create({
        data: {
          digestId: digest.id,
          topicId: ekonomiId,
          title: "Bank Sentral Eropa Menahan Suku Bunga",
          summary: "Inflasi kawasan masih dipantau.",
          keyPoints: [],
          perspectiveComparison: [],
          sourceCount: 1,
        },
      });

      const app = buildApp();

      const partialRes = await request(app)
        .get("/api/v1/stories")
        .query({ q: "ekon" });
      expect(partialRes.status).toBe(200);
      expect(
        partialRes.body.data.items.map((i: { id: string }) => i.id),
      ).toEqual([ekonStory.id]);

      const multiWordRes = await request(app)
        .get("/api/v1/stories")
        .query({ q: "bank indonesia" });
      expect(multiWordRes.status).toBe(200);
      expect(
        multiWordRes.body.data.items.map((i: { id: string }) => i.id),
      ).toEqual([bankIndoStory.id]);

      // >10 tokens with duplicates should deduplicate and cap cleanly without SQL error
      const manyTokensRes = await request(app).get("/api/v1/stories").query({
        q: "bank Bank indonesia t1 t2 t3 t4 t5 t6 t7 t8 t9 t10 t11",
      });
      expect(manyTokensRes.status).toBe(200);
    });

    it("escapes LIKE wildcards (%, _, \\) and handles stopword/punctuation-only queries safely", async () => {
      const nasionalId = await getTopicId("nasional");
      const digest = await prisma.digest.create({
        data: { digestDate: "2026-12-05" },
      });

      const pctStory = await prisma.story.create({
        data: {
          digestId: digest.id,
          topicId: nasionalId,
          title: "Diskon 50% Tarif Listrik",
          summary: "Berlaku untuk pelanggan rumah tangga.",
          keyPoints: [],
          perspectiveComparison: [],
          sourceCount: 1,
        },
      });
      await prisma.story.create({
        data: {
          digestId: digest.id,
          topicId: nasionalId,
          title: "500 Ribu Pelanggan Terdaftar",
          summary: "Program subsidi energi.",
          keyPoints: [],
          perspectiveComparison: [],
          sourceCount: 1,
        },
      });

      const underStory = await prisma.story.create({
        data: {
          digestId: digest.id,
          topicId: nasionalId,
          title: "Kode foo_bar Dirilis",
          summary: "Pembaruan sistem internal.",
          keyPoints: [],
          perspectiveComparison: [],
          sourceCount: 1,
        },
      });
      await prisma.story.create({
        data: {
          digestId: digest.id,
          topicId: nasionalId,
          title: "Kode fooxbar Dirilis",
          summary: "Pembaruan sistem lain.",
          keyPoints: [],
          perspectiveComparison: [],
          sourceCount: 1,
        },
      });

      const slashStory = await prisma.story.create({
        data: {
          digestId: digest.id,
          topicId: nasionalId,
          title: "Path baz\\qux Dikonfigurasi",
          summary: "Pengaturan direktori baru.",
          keyPoints: [],
          perspectiveComparison: [],
          sourceCount: 1,
        },
      });
      await prisma.story.create({
        data: {
          digestId: digest.id,
          topicId: nasionalId,
          title: "Path bazqux Dikonfigurasi",
          summary: "Pengaturan direktori lama.",
          keyPoints: [],
          perspectiveComparison: [],
          sourceCount: 1,
        },
      });

      const bangStory = await prisma.story.create({
        data: {
          digestId: digest.id,
          topicId: nasionalId,
          title: "Peringatan Dini!!",
          summary: "Cuaca ekstrem diprediksi.",
          keyPoints: [],
          perspectiveComparison: [],
          sourceCount: 1,
        },
      });

      const app = buildApp();

      const pctRes = await request(app)
        .get("/api/v1/stories")
        .query({ q: "50%" });
      expect(pctRes.status).toBe(200);
      expect(pctRes.body.data.items.map((i: { id: string }) => i.id)).toEqual([
        pctStory.id,
      ]);

      const underRes = await request(app)
        .get("/api/v1/stories")
        .query({ q: "foo_bar" });
      expect(underRes.status).toBe(200);
      expect(underRes.body.data.items.map((i: { id: string }) => i.id)).toEqual(
        [underStory.id],
      );

      const slashRes = await request(app)
        .get("/api/v1/stories")
        .query({ q: "baz\\qux" });
      expect(slashRes.status).toBe(200);
      expect(slashRes.body.data.items.map((i: { id: string }) => i.id)).toEqual(
        [slashStory.id],
      );

      const stopwordRes = await request(app)
        .get("/api/v1/stories")
        .query({ q: "yang di" });
      expect(stopwordRes.status).toBe(200);

      const bangRes = await request(app)
        .get("/api/v1/stories")
        .query({ q: "!!" });
      expect(bangRes.status).toBe(200);
      expect(bangRes.body.data.items.map((i: { id: string }) => i.id)).toEqual([
        bangStory.id,
      ]);

      const noMatchPunctRes = await request(app)
        .get("/api/v1/stories")
        .query({ q: "??" });
      expect(noMatchPunctRes.status).toBe(200);
      expect(noMatchPunctRes.body.data.items).toEqual([]);
    });
  });

  describe("relevance-first ranking and tie-breakers", () => {
    it("ranks title hits above summary-only hits even when summary repeats the term, for both FTS and ILIKE-only queries", async () => {
      const ekonomiId = await getTopicId("ekonomi");
      const newerDigest = await prisma.digest.create({
        data: { digestDate: "2026-12-06" },
      });
      const olderDigest = await prisma.digest.create({
        data: { digestDate: "2026-12-02" },
      });

      const summaryHeavyFts = await prisma.story.create({
        data: {
          digestId: newerDigest.id,
          topicId: ekonomiId,
          title: "Kebijakan Fiskal Akhir Tahun",
          summary:
            "Pajak daerah, pajak pusat, pajak digital, dan pajak karbon dibahas.",
          keyPoints: [],
          perspectiveComparison: [],
          sourceCount: 1,
          updatedAt: new Date("2026-12-06T12:00:00.000Z"),
        },
      });
      const titleFts = await prisma.story.create({
        data: {
          digestId: olderDigest.id,
          topicId: ekonomiId,
          title: "Aturan Pajak Baru",
          summary: "Berlaku mulai Januari.",
          keyPoints: [],
          perspectiveComparison: [],
          sourceCount: 1,
          updatedAt: new Date("2026-12-02T09:00:00.000Z"),
        },
      });

      const summaryHeavyIlike = await prisma.story.create({
        data: {
          digestId: newerDigest.id,
          topicId: ekonomiId,
          title: "Laporan Industri Manufaktur",
          summary:
            "Ekonomi makro, ekonomi kreatif, dan ekonomi digital tumbuh pesat.",
          keyPoints: [],
          perspectiveComparison: [],
          sourceCount: 1,
          updatedAt: new Date("2026-12-06T12:00:00.000Z"),
        },
      });
      const titleIlike = await prisma.story.create({
        data: {
          digestId: olderDigest.id,
          topicId: ekonomiId,
          title: "Prospek Ekonomi 2027",
          summary: "Proyeksi pertumbuhan stabil.",
          keyPoints: [],
          perspectiveComparison: [],
          sourceCount: 1,
          updatedAt: new Date("2026-12-02T09:00:00.000Z"),
        },
      });

      const app = buildApp();

      const ftsRes = await request(app)
        .get("/api/v1/stories")
        .query({ q: "pajak" });
      expect(ftsRes.status).toBe(200);
      expect(ftsRes.body.data.items.map((i: { id: string }) => i.id)).toEqual([
        titleFts.id,
        summaryHeavyFts.id,
      ]);

      const ilikeRes = await request(app)
        .get("/api/v1/stories")
        .query({ q: "ekon" });
      expect(ilikeRes.status).toBe(200);
      expect(ilikeRes.body.data.items.map((i: { id: string }) => i.id)).toEqual(
        [titleIlike.id, summaryHeavyIlike.id],
      );
    });

    it("tie-breaks equal relevance by digestDate DESC, updatedAt DESC, and id ASC", async () => {
      const nasionalId = await getTopicId("nasional");
      const olderDigest = await prisma.digest.create({
        data: { digestDate: "2026-12-04" },
      });
      const newerDigest = await prisma.digest.create({
        data: { digestDate: "2026-12-06" },
      });

      const sameUpdatedAt = new Date("2026-12-06T08:00:00.000Z");
      const idA = "00000000-0000-4000-8000-000000000001";
      const idB = "00000000-0000-4000-8000-000000000002";

      const newerDigestNewerUpdate = await prisma.story.create({
        data: {
          digestId: newerDigest.id,
          topicId: nasionalId,
          title: "Infrastruktur Kereta",
          summary: "Pembangunan jalur baru.",
          keyPoints: [],
          perspectiveComparison: [],
          sourceCount: 1,
          updatedAt: new Date("2026-12-06T12:00:00.000Z"),
        },
      });
      const newerDigestTieB = await prisma.story.create({
        data: {
          id: idB,
          digestId: newerDigest.id,
          topicId: nasionalId,
          title: "Infrastruktur Kereta",
          summary: "Pembangunan jalur baru.",
          keyPoints: [],
          perspectiveComparison: [],
          sourceCount: 1,
          updatedAt: sameUpdatedAt,
        },
      });
      const newerDigestTieA = await prisma.story.create({
        data: {
          id: idA,
          digestId: newerDigest.id,
          topicId: nasionalId,
          title: "Infrastruktur Kereta",
          summary: "Pembangunan jalur baru.",
          keyPoints: [],
          perspectiveComparison: [],
          sourceCount: 1,
          updatedAt: sameUpdatedAt,
        },
      });
      const olderDigestHighUpdate = await prisma.story.create({
        data: {
          digestId: olderDigest.id,
          topicId: nasionalId,
          title: "Infrastruktur Kereta",
          summary: "Pembangunan jalur baru.",
          keyPoints: [],
          perspectiveComparison: [],
          sourceCount: 1,
          updatedAt: new Date("2026-12-07T15:00:00.000Z"),
        },
      });

      const app = buildApp();
      const res = await request(app)
        .get("/api/v1/stories")
        .query({ q: "kereta" });

      expect(res.status).toBe(200);
      expect(res.body.data.items.map((i: { id: string }) => i.id)).toEqual([
        newerDigestNewerUpdate.id,
        newerDigestTieA.id,
        newerDigestTieB.id,
        olderDigestHighUpdate.id,
      ]);
    });
  });

  describe("topic filtering, pagination, and optionalAuth", () => {
    it("filters results by canonical topic slug", async () => {
      const ekonomiId = await getTopicId("ekonomi");
      const teknologiId = await getTopicId("teknologi");
      const digest = await prisma.digest.create({
        data: { digestDate: "2026-12-06" },
      });

      const ekonomiStory = await prisma.story.create({
        data: {
          digestId: digest.id,
          topicId: ekonomiId,
          title: "Startup Fintech Tumbuh",
          summary: "Pendanaan sektor keuangan naik.",
          keyPoints: [],
          perspectiveComparison: [],
          sourceCount: 1,
        },
      });
      await prisma.story.create({
        data: {
          digestId: digest.id,
          topicId: teknologiId,
          title: "Startup AI Rilis Model",
          summary: "Inovasi kecerdasan buatan lokal.",
          keyPoints: [],
          perspectiveComparison: [],
          sourceCount: 1,
        },
      });

      const app = buildApp();
      const res = await request(app)
        .get("/api/v1/stories")
        .query({ q: "startup", topic: "ekonomi" });

      expect(res.status).toBe(200);
      expect(res.body.data.pagination.total).toBe(1);
      expect(res.body.data.items.map((i: { id: string }) => i.id)).toEqual([
        ekonomiStory.id,
      ]);
    });

    it("caps limit at 30, paginates accurately, and preserves total/totalPages when page > totalPages", async () => {
      const nasionalId = await getTopicId("nasional");
      const digest = await prisma.digest.create({
        data: { digestDate: "2026-12-06" },
      });

      const baseTime = Date.UTC(2026, 11, 6, 12, 0, 0);
      await prisma.story.createMany({
        data: Array.from({ length: 35 }, (_, idx) => ({
          digestId: digest.id,
          topicId: nasionalId,
          title: `Agenda Transportasi ${String(idx).padStart(2, "0")}`,
          summary: "Pembahasan rute baru.",
          keyPoints: [],
          perspectiveComparison: [],
          sourceCount: 1,
          updatedAt: new Date(baseTime - idx * 60_000),
        })),
      });

      const app = buildApp();

      const page2Res = await request(app)
        .get("/api/v1/stories")
        .query({ q: "transportasi", page: 2, limit: 2 });
      expect(page2Res.status).toBe(200);
      expect(page2Res.body.data.pagination).toEqual({
        page: 2,
        limit: 2,
        total: 35,
        totalPages: 18,
      });
      expect(
        page2Res.body.data.items.map((i: { title: string }) => i.title),
      ).toEqual(["Agenda Transportasi 02", "Agenda Transportasi 03"]);

      const cappedRes = await request(app)
        .get("/api/v1/stories")
        .query({ q: "transportasi", page: 1, limit: 100 });
      expect(cappedRes.status).toBe(200);
      expect(cappedRes.body.data.items).toHaveLength(30);
      expect(cappedRes.body.data.pagination).toEqual({
        page: 1,
        limit: 30,
        total: 35,
        totalPages: 2,
      });

      const beyondRes = await request(app)
        .get("/api/v1/stories")
        .query({ q: "transportasi", page: 5, limit: 30 });
      expect(beyondRes.status).toBe(200);
      expect(beyondRes.body.data.items).toEqual([]);
      expect(beyondRes.body.data.pagination).toEqual({
        page: 5,
        limit: 30,
        total: 35,
        totalPages: 2,
      });
    });

    it("populates isBookmarked for authenticated Users without recording ReadingHistory, and returns 401 for invalid/expired Bearer tokens", async () => {
      const ekonomiId = await getTopicId("ekonomi");
      const userId = "66666666-6666-4666-8666-666666666666";
      await prisma.user.create({
        data: { id: userId, email: "searcher@example.com" },
      });

      const digest = await prisma.digest.create({
        data: { digestDate: "2026-12-06" },
      });
      const bookmarkedStory = await prisma.story.create({
        data: {
          digestId: digest.id,
          topicId: ekonomiId,
          title: "Bursa Saham Menguat",
          summary: "Indeks ditutup positif.",
          keyPoints: [],
          perspectiveComparison: [],
          sourceCount: 1,
          updatedAt: new Date("2026-12-06T12:00:00.000Z"),
        },
      });
      const unbookmarkedStory = await prisma.story.create({
        data: {
          digestId: digest.id,
          topicId: ekonomiId,
          title: "Bursa Obligasi Stabil",
          summary: "Imbal hasil terjaga.",
          keyPoints: [],
          perspectiveComparison: [],
          sourceCount: 1,
          updatedAt: new Date("2026-12-06T11:00:00.000Z"),
        },
      });
      await prisma.bookmark.create({
        data: { userId, storyId: bookmarkedStory.id },
      });

      const app = buildApp({
        "valid-token": {
          ok: true,
          user: {
            id: userId,
            email: "searcher@example.com",
            displayName: "Searcher",
          },
        },
        "expired-token": { ok: false, reason: "expired" },
        "invalid-token": { ok: false, reason: "invalid" },
      });

      const guestRes = await request(app)
        .get("/api/v1/stories")
        .query({ q: "bursa" });
      expect(guestRes.status).toBe(200);
      expect(
        guestRes.body.data.items.map(
          (i: { id: string; isBookmarked: boolean }) => ({
            id: i.id,
            isBookmarked: i.isBookmarked,
          }),
        ),
      ).toEqual([
        { id: bookmarkedStory.id, isBookmarked: false },
        { id: unbookmarkedStory.id, isBookmarked: false },
      ]);

      const authRes = await request(app)
        .get("/api/v1/stories")
        .query({ q: "bursa" })
        .set("Authorization", "Bearer valid-token");
      expect(authRes.status).toBe(200);
      expect(
        authRes.body.data.items.map(
          (i: { id: string; isBookmarked: boolean }) => ({
            id: i.id,
            isBookmarked: i.isBookmarked,
          }),
        ),
      ).toEqual([
        { id: bookmarkedStory.id, isBookmarked: true },
        { id: unbookmarkedStory.id, isBookmarked: false },
      ]);
      expect(await prisma.readingHistory.count()).toBe(0);

      const invalidRes = await request(app)
        .get("/api/v1/stories")
        .query({ q: "bursa" })
        .set("Authorization", "Bearer invalid-token");
      expect(invalidRes.status).toBe(401);
      expect(invalidRes.body.error.code).toBe("UNAUTHORIZED");

      const expiredRes = await request(app)
        .get("/api/v1/stories")
        .query({ q: "bursa" })
        .set("Authorization", "Bearer expired-token");
      expect(expiredRes.status).toBe(401);
      expect(expiredRes.body.error.code).toBe("TOKEN_EXPIRED");
    });
  });
});
