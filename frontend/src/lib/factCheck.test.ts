import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildFactCheckUrl,
  extractConflictFactCheck,
  formatCheckerLine,
  formatFactCheckTime,
  formatAssessmentPillLabel,
  formatAssessmentPillText,
  formatConfidenceText,
  formatPreviousStoryFactCheckText,
  getAssessmentDisplay,
  getConfidenceLabel,
  isFactCheckPendingResponse,
} from "./factCheck.ts";

const ASSESSMENTS = [
  "SUPPORTED",
  "DISPUTED",
  "CONTRADICTED",
  "UNCLEAR",
] as const;

describe("getAssessmentDisplay", () => {
  it("maps Assessments to labels, tones and icons", () => {
    assert.deepEqual(getAssessmentDisplay("SUPPORTED"), {
      label: "Didukung sumber",
      shortLabel: "Didukung",
      tone: "positive",
      icon: "check",
    });
    assert.deepEqual(getAssessmentDisplay("DISPUTED"), {
      label: "Diperdebatkan",
      shortLabel: "Diperdebatkan",
      tone: "caution",
      icon: "scale",
    });
    assert.deepEqual(getAssessmentDisplay("CONTRADICTED"), {
      label: "Dibantah sumber",
      shortLabel: "Dibantah",
      tone: "negative",
      icon: "alert",
    });
    assert.deepEqual(getAssessmentDisplay("UNCLEAR"), {
      label: "Belum jelas",
      shortLabel: "Belum jelas",
      tone: "neutral",
      icon: "help",
    });
  });

  it("gives every Assessment a distinct label, tone and icon", () => {
    const all = ASSESSMENTS.map(getAssessmentDisplay);
    assert.equal(new Set(all.map((v) => v.label)).size, 4);
    assert.equal(new Set(all.map((v) => v.tone)).size, 4);
    assert.equal(new Set(all.map((v) => v.icon)).size, 4);
  });

  it("never claims a check is verified or confirmed", () => {
    for (const a of ASSESSMENTS) {
      const { label, shortLabel } = getAssessmentDisplay(a);
      assert.doesNotMatch(`${label} ${shortLabel}`, /terverifikasi|terkonfirmasi/i);
    }
  });
});

describe("Confidence labels", () => {
  it("names each band in words", () => {
    assert.equal(getConfidenceLabel("HIGH"), "Tinggi");
    assert.equal(getConfidenceLabel("MEDIUM"), "Sedang");
    assert.equal(getConfidenceLabel("LOW"), "Rendah");
  });

  it("words the Story page Confidence, with none for UNCLEAR", () => {
    assert.equal(
      formatConfidenceText({ assessment: "SUPPORTED", confidence: "HIGH" }),
      "Keyakinan tinggi",
    );
    assert.equal(
      formatConfidenceText({ assessment: "CONTRADICTED", confidence: "LOW" }),
      "Keyakinan rendah",
    );
    assert.equal(
      formatConfidenceText({ assessment: "UNCLEAR", confidence: null }),
      null,
    );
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
    const fc = { assessment: "SUPPORTED", confidence: "HIGH" };
    const out = extractConflictFactCheck({ factCheck: fc, pending: false });
    assert.equal(out.factCheck?.assessment, "SUPPORTED");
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
          assessment: "SUPPORTED",
          confidence: "HIGH",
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

describe("Assessment pill and Storyline link helpers", () => {
  it("deep-links to the Story's FactCheck section", () => {
    assert.equal(buildFactCheckUrl("abc-123"), "/stories/abc-123#cek-fakta");
    assert.equal(buildFactCheckUrl("a/b"), "/stories/a%2Fb#cek-fakta");
  });

  it("writes the card pill in short form", () => {
    assert.equal(
      formatAssessmentPillText({ assessment: "SUPPORTED", confidence: "HIGH" }),
      "Didukung · Tinggi",
    );
    assert.equal(
      formatAssessmentPillText({ assessment: "DISPUTED", confidence: "MEDIUM" }),
      "Diperdebatkan · Sedang",
    );
    assert.equal(
      formatAssessmentPillText({ assessment: "CONTRADICTED", confidence: "LOW" }),
      "Dibantah · Rendah",
    );
    assert.equal(
      formatAssessmentPillText({ assessment: "UNCLEAR", confidence: null }),
      "Belum jelas",
    );
  });

  it("names both parts in the pill's accessible name", () => {
    assert.equal(
      formatAssessmentPillLabel({ assessment: "SUPPORTED", confidence: "HIGH" }),
      "Cek fakta: Didukung sumber, keyakinan tinggi",
    );
    assert.equal(
      formatAssessmentPillLabel({ assessment: "CONTRADICTED", confidence: "MEDIUM" }),
      "Cek fakta: Dibantah sumber, keyakinan sedang",
    );
    assert.equal(
      formatAssessmentPillLabel({ assessment: "UNCLEAR", confidence: null }),
      "Cek fakta: Belum jelas",
    );
  });

  it("ignores a stray Confidence on an UNCLEAR Assessment", () => {
    const summary = { assessment: "UNCLEAR", confidence: "HIGH" } as const;
    assert.equal(formatAssessmentPillText(summary), "Belum jelas");
    assert.equal(formatAssessmentPillLabel(summary), "Cek fakta: Belum jelas");
    assert.equal(formatConfidenceText(summary), null);
  });

  it("never shows a percentage", () => {
    for (const assessment of ASSESSMENTS) {
      for (const confidence of ["HIGH", "MEDIUM", "LOW", null] as const) {
        const summary = { assessment, confidence };
        const text = [
          formatAssessmentPillText(summary),
          formatAssessmentPillLabel(summary),
          formatPreviousStoryFactCheckText(summary),
          formatConfidenceText(summary) ?? "",
        ].join(" ");
        assert.doesNotMatch(text, /%|\d/);
      }
    }
  });

  it("words the previous Storyline link with the predecessor's result", () => {
    assert.equal(
      formatPreviousStoryFactCheckText({
        assessment: "SUPPORTED",
        confidence: "HIGH",
      }),
      "Cerita sebelumnya sudah dicek: Didukung sumber, keyakinan tinggi",
    );
    assert.equal(
      formatPreviousStoryFactCheckText({
        assessment: "UNCLEAR",
        confidence: null,
      }),
      "Cerita sebelumnya sudah dicek: Belum jelas",
    );
  });
});
