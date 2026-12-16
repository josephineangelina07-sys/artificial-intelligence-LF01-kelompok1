import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildStoryChatUrl,
  formatPublisherSummary,
  getBookmarkAriaLabel,
  isChatDeepLinkParam,
  isPrivateStory,
  resolveCardTopic,
  resolveStorylineUpdateText,
} from "./storyCard.ts";

describe("formatPublisherSummary", () => {
  it("handles 0 publishers", () => {
    assert.deepEqual(formatPublisherSummary([], 0), {
      visibleNames: [],
      extraCount: 0,
      totalCount: 0,
      summaryText: "NewsBit",
    });
  });

  it("handles 0 names with positive sourceCount", () => {
    assert.deepEqual(formatPublisherSummary([], 3), {
      visibleNames: [],
      extraCount: 3,
      totalCount: 3,
      summaryText: "3 sumber",
    });
  });

  it("handles 1 publisher", () => {
    assert.deepEqual(formatPublisherSummary(["ANTARA"], 1), {
      visibleNames: ["ANTARA"],
      extraCount: 0,
      totalCount: 1,
      summaryText: "ANTARA",
    });
  });

  it("handles 2 publishers with default maxVisible=2 and maxVisible=1", () => {
    assert.deepEqual(formatPublisherSummary(["ANTARA", "Detik"], 2), {
      visibleNames: ["ANTARA", "Detik"],
      extraCount: 0,
      totalCount: 2,
      summaryText: "ANTARA, Detik",
    });

    assert.deepEqual(formatPublisherSummary(["ANTARA", "Detik"], 2, 1), {
      visibleNames: ["ANTARA"],
      extraCount: 1,
      totalCount: 2,
      summaryText: "ANTARA +1",
    });
  });

  it("handles 3 publishers across maxVisible=2, 3, and 1", () => {
    const names = ["ANTARA", "Detik", "CNN Indonesia"];
    assert.deepEqual(formatPublisherSummary(names, 3), {
      visibleNames: ["ANTARA", "Detik"],
      extraCount: 1,
      totalCount: 3,
      summaryText: "ANTARA, Detik +1",
    });

    assert.deepEqual(formatPublisherSummary(names, 3, 3), {
      visibleNames: ["ANTARA", "Detik", "CNN Indonesia"],
      extraCount: 0,
      totalCount: 3,
      summaryText: "ANTARA, Detik, CNN Indonesia",
    });

    assert.deepEqual(formatPublisherSummary(names, 3, 1), {
      visibleNames: ["ANTARA"],
      extraCount: 2,
      totalCount: 3,
      summaryText: "ANTARA +2",
    });
  });

  it("handles 4+ publishers across maxVisible=2, 3, and 1", () => {
    const names = ["ANTARA", "Detik", "CNN Indonesia", "Tempo"];
    assert.deepEqual(formatPublisherSummary(names, 5), {
      visibleNames: ["ANTARA", "Detik"],
      extraCount: 3,
      totalCount: 5,
      summaryText: "ANTARA, Detik +3",
    });

    assert.deepEqual(formatPublisherSummary(names, 4, 3), {
      visibleNames: ["ANTARA", "Detik", "CNN Indonesia"],
      extraCount: 1,
      totalCount: 4,
      summaryText: "ANTARA, Detik, CNN Indonesia +1",
    });

    assert.deepEqual(formatPublisherSummary(names, 4, 1), {
      visibleNames: ["ANTARA"],
      extraCount: 3,
      totalCount: 4,
      summaryText: "ANTARA +3",
    });
  });

  it("trims whitespace and deduplicates publisher names preserving order", () => {
    assert.deepEqual(
      formatPublisherSummary(["  ANTARA ", "", "Detik", "ANTARA", "   "], 2),
      {
        visibleNames: ["ANTARA", "Detik"],
        extraCount: 0,
        totalCount: 2,
        summaryText: "ANTARA, Detik",
      },
    );
  });
});

describe("resolveStorylineUpdateText", () => {
  it("returns null when continuesFrom is null", () => {
    assert.equal(resolveStorylineUpdateText("Update baru", null), null);
    assert.equal(resolveStorylineUpdateText(null, null), null);
  });

  it("returns trimmed whatsNew when present", () => {
    assert.equal(
      resolveStorylineUpdateText("  Bank Indonesia menaikkan proyeksi.  ", {
        id: "prev-1",
        digestDate: "2026-12-08",
      }),
      "Bank Indonesia menaikkan proyeksi.",
    );
  });

  it("falls back to predecessor WIB short date when whatsNew is null or blank", () => {
    assert.equal(
      resolveStorylineUpdateText(null, {
        id: "prev-1",
        digestDate: "2026-12-08",
      }),
      "Kelanjutan dari 8 Des",
    );

    assert.equal(
      resolveStorylineUpdateText("   ", {
        id: "prev-1",
        digestDate: "2026-12-08",
      }),
      "Kelanjutan dari 8 Des",
    );
  });
});

describe("buildStoryChatUrl", () => {
  it("builds a Story detail deep link with ?chat=1", () => {
    assert.equal(buildStoryChatUrl("story-123"), "/stories/story-123?chat=1");
  });

  it("URI-encodes special characters in storyId", () => {
    assert.equal(
      buildStoryChatUrl("story id/1?x"),
      "/stories/story%20id%2F1%3Fx?chat=1",
    );
  });
});

describe("isChatDeepLinkParam", () => {
  it("returns true for '1' and 'true' (trimmed, case-insensitive)", () => {
    assert.equal(isChatDeepLinkParam("1"), true);
    assert.equal(isChatDeepLinkParam(" 1 "), true);
    assert.equal(isChatDeepLinkParam("true"), true);
    assert.equal(isChatDeepLinkParam("TRUE"), true);
  });

  it("returns false for null, empty, '0', or other values", () => {
    assert.equal(isChatDeepLinkParam(null), false);
    assert.equal(isChatDeepLinkParam(""), false);
    assert.equal(isChatDeepLinkParam("0"), false);
    assert.equal(isChatDeepLinkParam("false"), false);
    assert.equal(isChatDeepLinkParam("yes"), false);
  });
});

describe("getBookmarkAriaLabel", () => {
  it("builds story-scoped label for unsaved and saved states", () => {
    assert.equal(
      getBookmarkAriaLabel(false, "BI Tahan Suku Bunga"),
      "Simpan berita: BI Tahan Suku Bunga",
    );
    assert.equal(
      getBookmarkAriaLabel(true, "  BI Tahan Suku Bunga  "),
      "Hapus dari berita tersimpan: BI Tahan Suku Bunga",
    );
  });

  it("falls back to generic label when title is omitted or blank", () => {
    assert.equal(getBookmarkAriaLabel(false), "Simpan berita");
    assert.equal(
      getBookmarkAriaLabel(true, "   "),
      "Hapus dari berita tersimpan",
    );
  });
});

describe("resolveCardTopic", () => {
  it("uses the Topic for a Digest Story", () => {
    assert.deepEqual(
      resolveCardTopic({
        topic: { slug: "ekonomi", name: "Ekonomi" },
        customTopic: null,
      }),
      { slug: "ekonomi", name: "Ekonomi" },
    );
  });

  it("uses the Custom Topic subject for a Custom Digest Story", () => {
    assert.deepEqual(
      resolveCardTopic({ topic: null, customTopic: "Banjir Jakarta" }),
      { slug: null, name: "Banjir Jakarta" },
    );
  });

  it("uses the Subject title, not a Topic badge, for a Subject Story", () => {
    assert.deepEqual(
      resolveCardTopic({
        topic: null,
        customTopic: null,
        subject: { title: "IHSG" },
      }),
      { slug: null, name: "IHSG" },
    );
  });
});

describe("isPrivateStory", () => {
  it("is private only inside the reader's own Custom Digest", () => {
    assert.equal(isPrivateStory({ customTopic: "Banjir Jakarta" }), true);
    assert.equal(isPrivateStory({ customTopic: null }), false);
    // A Subject Story has no Topic but is public.
    assert.equal(isPrivateStory({}), false);
  });
});
