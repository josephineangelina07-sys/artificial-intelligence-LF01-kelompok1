import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  estimateReadingSeconds,
  formatPublisherHost,
  getHeroPhotoAttribution,
  resolveStoryBrief,
} from "./storyBrief.ts";

describe("resolveStoryBrief", () => {
  it("returns structured highlights, whyItMatters, and suggestedQuestions when brief is present", () => {
    const resolved = resolveStoryBrief({
      brief: {
        highlights: [
          {
            heading: "Tarif rumah tangga tetap",
            body: "Pelanggan nonsubsidi tidak mengalami kenaikan tarif pada kuartal ini.",
          },
        ],
        whyItMatters: "Membantu menjaga daya beli masyarakat.",
        suggestedQuestions: ["Golongan mana saja yang terdampak?", "  "],
      },
      keyPoints: ["Ignored legacy point"],
    });

    assert.equal(resolved.isLegacyFallback, false);
    assert.deepEqual(resolved.highlights, [
      {
        heading: "Tarif rumah tangga tetap",
        body: "Pelanggan nonsubsidi tidak mengalami kenaikan tarif pada kuartal ini.",
      },
    ]);
    assert.equal(
      resolved.whyItMatters,
      "Membantu menjaga daya beli masyarakat.",
    );
    assert.deepEqual(resolved.suggestedQuestions, [
      "Golongan mana saja yang terdampak?",
    ]);
  });

  it("upgrades legacy keyPoints with 'Heading: Body' into structured highlights when brief is null", () => {
    const resolved = resolveStoryBrief({
      brief: null,
      keyPoints: [
        "Inflasi mereda: Tekanan harga pangan mulai turun di sejumlah kota.",
        "Bank Indonesia menahan suku bunga acuan di level 6 persen.",
        "Rujukan https://example.com tidak dianggap heading.",
      ],
    });

    assert.equal(resolved.isLegacyFallback, true);
    assert.equal(resolved.whyItMatters, null);
    assert.deepEqual(resolved.suggestedQuestions, []);
    assert.deepEqual(resolved.highlights, [
      {
        heading: "Inflasi mereda",
        body: "Tekanan harga pangan mulai turun di sejumlah kota.",
      },
      {
        heading: null,
        body: "Bank Indonesia menahan suku bunga acuan di level 6 persen.",
      },
      {
        heading: null,
        body: "Rujukan https://example.com tidak dianggap heading.",
      },
    ]);
  });
});

describe("estimateReadingSeconds", () => {
  it("returns compact Indonesian reading time estimates", () => {
    const shortLabel = estimateReadingSeconds({
      title: "Judul Singkat",
      summary: "Ringkasan pendek berita hari ini.",
      brief: null,
      keyPoints: ["Satu poin singkat."],
      whatsNew: null,
    });
    assert.match(shortLabel, /^~\d+ dtk baca$/);
  });
});

describe("formatPublisherHost", () => {
  it("strips leading www. and rejects non-HTTP URLs", () => {
    assert.equal(
      formatPublisherHost("https://www.cnnindonesia.com/nasional/123"),
      "cnnindonesia.com",
    );
    assert.equal(
      formatPublisherHost("https://finance.detik.com/moneter/456"),
      "finance.detik.com",
    );
    assert.equal(formatPublisherHost("javascript:alert(1)"), null);
  });
});

describe("getHeroPhotoAttribution", () => {
  it("matches the SourceArticle owning the hero imageUrl", () => {
    assert.equal(
      getHeroPhotoAttribution({
        imageUrl: "https://cdn.example.com/detik.jpg",
        sourceArticles: [
          {
            id: "1",
            sourceName: "ANTARA",
            title: "A",
            url: "https://antaranews.com/a",
            imageUrl: null,
            isExcerptOnly: false,
            publishedAt: "2026-12-09T00:00:00.000Z",
          },
          {
            id: "2",
            sourceName: "Detik",
            title: "B",
            url: "https://detik.com/b",
            imageUrl: "https://cdn.example.com/detik.jpg",
            isExcerptOnly: false,
            publishedAt: "2026-12-09T00:00:00.000Z",
          },
        ],
      }),
      "Detik",
    );
    assert.equal(
      getHeroPhotoAttribution({ imageUrl: null, sourceArticles: [] }),
      null,
    );
  });
});
