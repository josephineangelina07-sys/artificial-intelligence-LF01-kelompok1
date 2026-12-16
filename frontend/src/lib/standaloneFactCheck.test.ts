import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildCheckRequest,
  cleanCheckText,
  describeCheckedItem,
  describeCustomFactCheckFailure,
  describeCustomFactCheckStatus,
  formatCheckCost,
  formatCheckConfirmText,
  formatCheckedLink,
  formatCustomFactCheckExpiry,
  isCustomFactCheckInProgress,
  looksLikeUrl,
  resolveCheckBlock,
  STANDALONE_FACT_CHECK_MIN_TEXT_CHARS,
  validateCheckInput,
  validateCheckText,
  validateCheckUrl,
} from "./standaloneFactCheck.ts";
import { UNLIMITED_QUOTA_NOTE } from "./quota.ts";

const LONG_TEXT =
  "Pemerintah mengumumkan kebijakan baru tentang subsidi. ".repeat(8);

describe("link validation", () => {
  it("accepts a public http(s) link", () => {
    assert.equal(validateCheckUrl(" https://www.kompas.com/read/1 "), null);
    assert.equal(validateCheckUrl("http://example.org/a?b=1"), null);
  });

  it("rejects what the server rejects, with the same wording", () => {
    assert.match(validateCheckUrl("") ?? "", /Tempel tautan/);
    assert.match(validateCheckUrl("bukan tautan") ?? "", /tidak valid/);
    assert.match(validateCheckUrl("ftp://example.com/x") ?? "", /http:\/\//);
    assert.match(validateCheckUrl("file:///etc/passwd") ?? "", /http:\/\//);
    assert.match(
      validateCheckUrl("https://u:p@example.com/") ?? "",
      /nama pengguna/,
    );
    assert.match(
      validateCheckUrl(`https://example.com/${"a".repeat(2_100)}`) ?? "",
      /terlalu panjang/,
    );
  });

  it("rejects private and non-public hosts", () => {
    for (const url of [
      "http://127.0.0.1/admin",
      "http://2130706433/",
      "http://[::1]/",
      "http://169.254.169.254/latest",
      "http://localhost:3000/",
      "http://intranet/",
      "http://printer.local/",
    ]) {
      assert.match(validateCheckUrl(url) ?? "", /situs publik/, url);
    }
  });
});

describe("text validation", () => {
  it("counts characters after cleaning, like the server", () => {
    assert.equal(cleanCheckText("a\r\n\r\n\r\n\r\nb  \t c"), "a\n\nb c");
    // Form feeds and NULs (from PDFs) are dropped before counting.
    assert.equal(cleanCheckText("a\u0000b\u000Cc\u0007"), "abc");
    assert.match(
      validateCheckText(`${" ".repeat(500)}pendek${" ".repeat(500)}`) ?? "",
      new RegExp(String(STANDALONE_FACT_CHECK_MIN_TEXT_CHARS)),
    );
  });

  it("accepts text in range and rejects text over the limit", () => {
    assert.equal(validateCheckText(LONG_TEXT), null);
    assert.match(validateCheckText(LONG_TEXT, 100) ?? "", /terlalu panjang/);
  });

  it("validates by mode", () => {
    assert.equal(validateCheckInput("URL", "https://kompas.com/a"), null);
    assert.match(validateCheckInput("URL", LONG_TEXT) ?? "", /tidak valid/);
    assert.equal(validateCheckInput("TEXT", LONG_TEXT), null);
    assert.match(validateCheckInput("TEXT", "singkat") ?? "", /terlalu pendek/);
  });
});

describe("request building", () => {
  it("sends the trimmed link or the cleaned text", () => {
    assert.deepEqual(buildCheckRequest("URL", "  https://kompas.com/a \n"), {
      kind: "URL",
      url: "https://kompas.com/a",
    });
    assert.deepEqual(buildCheckRequest("TEXT", "  a\r\n\r\n\r\n\r\nb "), {
      kind: "TEXT",
      text: "a\n\nb",
    });
  });

  it("notices pasted text that is only a link", () => {
    assert.equal(looksLikeUrl(" https://kompas.com/read/1 "), true);
    assert.equal(looksLikeUrl("lihat https://kompas.com/read/1"), false);
    assert.equal(looksLikeUrl(LONG_TEXT), false);
  });
});

describe("status and failure copy", () => {
  it("labels each status with a tone", () => {
    assert.deepEqual(describeCustomFactCheckStatus({ status: "PENDING" }), {
      label: "Sedang dicek",
      tone: "progress",
    });
    assert.equal(
      describeCustomFactCheckStatus({ status: "COMPLETED" }).tone,
      "ready",
    );
    assert.equal(
      describeCustomFactCheckStatus({ status: "FAILED" }).tone,
      "failed",
    );
    assert.equal(isCustomFactCheckInProgress("PENDING"), true);
    assert.equal(isCustomFactCheckInProgress("COMPLETED"), false);
    assert.equal(isCustomFactCheckInProgress("FAILED"), false);
  });

  it("says why it failed and that the units came back", () => {
    assert.match(
      describeCustomFactCheckFailure({
        failureReason: "PAGE_UNREADABLE",
        refunded: true,
        unitsCharged: 4,
      }),
      /tempel teksnya.*4 kuota sudah dikembalikan/,
    );
    assert.doesNotMatch(
      describeCustomFactCheckFailure({
        failureReason: "CHECK_FAILED",
        refunded: true,
        unitsCharged: 0,
      }),
      /dikembalikan/,
    );
    assert.equal(
      describeCustomFactCheckFailure({
        failureReason: null,
        refunded: false,
        unitsCharged: 4,
      }),
      "Pengecekan gagal.",
    );
  });
});

describe("request block and cost", () => {
  const base = {
    available: true,
    urlAvailable: true,
    mode: "URL" as const,
    hasInProgress: false,
    quota: { remaining: 10 },
    quotaCost: 4,
  };

  it("lets a check through when nothing blocks it", () => {
    assert.equal(resolveCheckBlock(base), null);
  });

  it("explains each block, in priority order", () => {
    assert.match(
      resolveCheckBlock({ ...base, available: false, hasInProgress: true }) ??
        "",
      /tidak tersedia/,
    );
    assert.match(
      resolveCheckBlock({ ...base, urlAvailable: false }) ?? "",
      /Tempel teksnya/,
    );
    assert.equal(
      resolveCheckBlock({ ...base, urlAvailable: false, mode: "TEXT" }),
      null,
    );
    assert.match(
      resolveCheckBlock({ ...base, hasInProgress: true }) ?? "",
      /Tunggu/,
    );
    assert.match(
      resolveCheckBlock({ ...base, quota: { remaining: 3 } }) ?? "",
      /butuh 4, sisa 3/,
    );
  });

  it("never blocks a developer account on quota", () => {
    assert.equal(
      resolveCheckBlock({
        ...base,
        quota: { remaining: 0, unlimited: true },
      }),
      null,
    );
  });

  it("states the cost before it is spent", () => {
    assert.equal(
      formatCheckCost(4, { remaining: 11 }),
      "Biaya 4 kuota · sisa 11",
    );
    assert.equal(
      formatCheckCost(4, { remaining: 15, unlimited: true }),
      UNLIMITED_QUOTA_NOTE,
    );
    assert.match(
      formatCheckConfirmText(4, { remaining: 11 }),
      /memakai 4 kuota/,
    );
    assert.match(
      formatCheckConfirmText(4, { remaining: 15, unlimited: true }),
      /tidak memakai kuota/,
    );
  });
});

describe("naming what was checked", () => {
  it("shortens a link to host and path", () => {
    assert.equal(
      formatCheckedLink("https://www.kompas.com/read/2026/12/16/a"),
      "kompas.com/read/2026/12/16/a",
    );
    assert.equal(formatCheckedLink("https://www.kompas.com/"), "kompas.com");
    assert.ok(
      formatCheckedLink(`https://kompas.com/${"a".repeat(200)}`).length <= 60,
    );
  });

  it("prefers the title, then the link, then a generic name", () => {
    assert.equal(
      describeCheckedItem({
        inputKind: "URL",
        sourceUrl: "https://kompas.com/a",
        title: "Judul",
      }),
      "Judul",
    );
    assert.equal(
      describeCheckedItem({
        inputKind: "URL",
        sourceUrl: "https://www.kompas.com/a",
        title: null,
      }),
      "kompas.com/a",
    );
    assert.equal(
      describeCheckedItem({ inputKind: "TEXT", sourceUrl: null, title: null }),
      "Teks yang kamu tempel",
    );
  });
});

describe("formatCustomFactCheckExpiry", () => {
  const now = new Date("2026-12-16T03:00:00.000Z");
  const inDays = (days: number) =>
    new Date(now.getTime() + days * 24 * 60 * 60_000).toISOString();

  it("counts whole days left, rounding up", () => {
    assert.equal(
      formatCustomFactCheckExpiry(inDays(30), now),
      "kedaluwarsa dalam 30 hari",
    );
    assert.equal(
      formatCustomFactCheckExpiry(inDays(2.5), now),
      "kedaluwarsa dalam 3 hari",
    );
  });

  it("says tomorrow, then today, near the end", () => {
    assert.equal(
      formatCustomFactCheckExpiry(inDays(1.5), now),
      "kedaluwarsa besok",
    );
    assert.equal(
      formatCustomFactCheckExpiry(inDays(0.5), now),
      "kedaluwarsa hari ini",
    );
    assert.equal(
      formatCustomFactCheckExpiry(inDays(-1), now),
      "kedaluwarsa hari ini",
    );
  });
});
