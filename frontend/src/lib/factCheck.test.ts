import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildFactCheckUrl,
  extractConflictFactCheck,
  formatCheckerLine,
  formatFactCheckTime,
  formatPreviousStoryFactCheckText,
  formatVerdictBadgeLabel,
  getVerdictDisplay,
  isFactCheckPendingResponse,
} from "./factCheck.ts";

describe("getVerdictDisplay", () => {
  it("maps verdicts to labels, tones and icons", () => {
    assert.deepEqual(getVerdictDisplay("VERIFIED"), {
      label: "Terkonfirmasi",
      tone: "positive",
      icon: "check",
    });
    assert.equal(getVerdictDisplay("NEEDS_CONTEXT").label, "Perlu konteks");
    assert.equal(getVerdictDisplay("MISLEADING").label, "Menyesatkan");
    assert.equal(
      getVerdictDisplay("UNVERIFIED").label,
      "Belum terverifikasi",
    );
  });

  it("gives every verdict a distinct tone and icon", () => {
    const all = (
      ["VERIFIED", "NEEDS_CONTEXT", "MISLEADING", "UNVERIFIED"] as const
    ).map(getVerdictDisplay);
    assert.equal(new Set(all.map((v) => v.tone)).size, 4);
    assert.equal(new Set(all.map((v) => v.icon)).size, 4);
  });
});

describe("formatFactCheckTime", () => {
  it("formats in WIB with Indonesian month abbreviations", () => {
    assert.equal(formatFactCheckTime("2026-12-14T02:12:00Z"), "14 Des, 09.12");
    assert.equal(formatFactCheckTime("2026-08-01T17:05:00Z"), "2 Agu, 00.05");
    assert.equal(formatFactCheckTime("2026-05-09T00:00:00Z"), "9 Mei, 07.00");
  });

  it("returns empty string for invalid input", () => {
    assert.equal(formatFactCheckTime("nope"), "");
  });
});

describe("formatCheckerLine", () => {
  it("builds the Checker line", () => {
    assert.equal(
      formatCheckerLine({ displayName: "Orlando" }, "2026-12-14T02:12:00Z"),
      "Diperiksa oleh Orlando · 14 Des, 09.12",
    );
  });

  it("falls back to Pembaca NewsBit for empty names", () => {
    assert.equal(
      formatCheckerLine({ displayName: "  " }, "2026-12-14T02:12:00Z"),
      "Diperiksa oleh Pembaca NewsBit · 14 Des, 09.12",
    );
  });
});

describe("extractConflictFactCheck", () => {
  it("reads factCheck and pending from details", () => {
    const fc = { verdict: "VERIFIED" };
    const out = extractConflictFactCheck({ factCheck: fc, pending: false });
    assert.equal(out.factCheck?.verdict, "VERIFIED");
    assert.equal(out.pending, false);
  });

  it("tolerates missing or malformed details", () => {
    assert.deepEqual(extractConflictFactCheck(undefined), {
      factCheck: null,
      pending: false,
    });
    assert.deepEqual(extractConflictFactCheck({ factCheck: null, pending: true }), {
      factCheck: null,
      pending: true,
    });
  });
});

describe("isFactCheckPendingResponse", () => {
  it("recognises the 202 PENDING body", () => {
    assert.equal(isFactCheckPendingResponse({ status: "PENDING" }), true);
  });

  it("rejects a finished run result", () => {
    assert.equal(
      isFactCheckPendingResponse({
        factCheck: {
          id: "fc",
          storyId: "s",
          claim: "c",
          verdict: "VERIFIED",
          explanation: "e",
          evidence: [],
          completedAt: "2026-12-14T02:12:00.000Z",
          checker: { displayName: "Orlando" },
        },
        quota: { used: 1, limit: 15, remaining: 14, resetsAt: "x" },
      }),
      false,
    );
  });
});

describe("verdict badge and Storyline link helpers", () => {
  it("deep-links to the Story's FactCheck section", () => {
    assert.equal(buildFactCheckUrl("abc-123"), "/stories/abc-123#cek-fakta");
    assert.equal(buildFactCheckUrl("a/b"), "/stories/a%2Fb#cek-fakta");
  });

  it("names the badge with its verdict label, not just its colour", () => {
    assert.equal(
      formatVerdictBadgeLabel("MISLEADING"),
      "Cek fakta: Menyesatkan",
    );
  });

  it("words the previous Storyline link with the predecessor's verdict", () => {
    assert.equal(
      formatPreviousStoryFactCheckText("VERIFIED"),
      "Cerita sebelumnya sudah dicek: Terkonfirmasi",
    );
  });
});
