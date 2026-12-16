import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildFactCheckUrl,
  canAffordFactCheck,
  DEFAULT_FACT_CHECK_QUOTA_COST,
  extractConflictFactCheck,
  formatConfirmCostText,
  formatFactCheckCostLine,
  formatQuotaCostText,
  formatQuotaShortfallText,
  parseQuotaCost,
  formatCheckerLine,
  formatFactCheckTime,
  formatAssessmentPillLabel,
  formatAssessmentPillText,
  formatConfidenceText,
  formatFactCheckDissent,
  formatFactCheckReason,
  formatPreviousStoryFactCheckText,
  formatRecheckCooldownHint,
  formatRecheckProgressText,
  getRecheckOffer,
  getAssessmentDisplay,
  getConfidenceLabel,
  getEvidenceStanceDisplay,
  getSourceTierLabel,
  isFactCheckPendingResponse,
  parseRecheckStatus,
  RECHECK_NOT_ALLOWED,
  shouldShowStaleNote,
  splitShownEvidence,
  STALE_FACT_CHECK_NOTE,
} from "./factCheck.ts";
import type {
  FactCheckEvidence,
  FactCheckRecheckStatus,
  FactCheckEvidenceStance,
  SourceTier,
} from "./api/types.ts";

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
      assert.doesNotMatch(
        `${label} ${shortLabel}`,
        /terverifikasi|terkonfirmasi/i,
      );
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
  it("reads factCheck, pending and recheck from details", () => {
    const fc = { assessment: "SUPPORTED", confidence: "HIGH" };
    const out = extractConflictFactCheck({
      factCheck: fc,
      pending: false,
      recheck: { allowed: false, reason: null, availableAt: null },
    });
    assert.equal(out.factCheck?.assessment, "SUPPORTED");
    assert.equal(out.pending, false);
    assert.deepEqual(out.recheck, RECHECK_NOT_ALLOWED);
  });

  it("reads quotaCost, falling back to the default", () => {
    const base = { factCheck: null, pending: false };
    assert.equal(
      extractConflictFactCheck({ ...base, quotaCost: 5 }).quotaCost,
      5,
    );
    assert.equal(extractConflictFactCheck(base).quotaCost, 3);
    assert.equal(extractConflictFactCheck(undefined).quotaCost, 3);
  });

  it("carries an allowed re-check through", () => {
    const out = extractConflictFactCheck({
      factCheck: { assessment: "UNCLEAR", confidence: null },
      pending: false,
      recheck: {
        allowed: true,
        reason: "WEAK_RESULT",
        availableAt: "2026-12-15T08:00:00.000Z",
      },
    });
    assert.deepEqual(out.recheck, {
      allowed: true,
      reason: "WEAK_RESULT",
      availableAt: "2026-12-15T08:00:00.000Z",
    });
  });

  it("tolerates missing or malformed details", () => {
    assert.deepEqual(extractConflictFactCheck(undefined), {
      factCheck: null,
      pending: false,
      recheck: RECHECK_NOT_ALLOWED,
      quotaCost: DEFAULT_FACT_CHECK_QUOTA_COST,
    });
    assert.deepEqual(
      extractConflictFactCheck({ factCheck: null, pending: true }),
      {
        factCheck: null,
        pending: true,
        recheck: RECHECK_NOT_ALLOWED,
        quotaCost: DEFAULT_FACT_CHECK_QUOTA_COST,
      },
    );
  });
});

describe("parseRecheckStatus", () => {
  it("treats anything malformed as not allowed", () => {
    assert.deepEqual(parseRecheckStatus(undefined), RECHECK_NOT_ALLOWED);
    assert.deepEqual(parseRecheckStatus("yes"), RECHECK_NOT_ALLOWED);
    assert.deepEqual(
      parseRecheckStatus({ allowed: "true", reason: "OTHER", availableAt: 5 }),
      RECHECK_NOT_ALLOWED,
    );
  });
});

const NOW = new Date("2026-12-15T10:00:00.000Z");
const FUTURE = "2026-12-15T14:12:00.000Z";
const PAST = "2026-12-15T04:00:00.000Z";

function recheck(
  allowed: boolean,
  reason: FactCheckRecheckStatus["reason"],
  availableAt: string | null,
): FactCheckRecheckStatus {
  return { allowed, reason, availableAt };
}

describe("shouldShowStaleNote", () => {
  it("shows only when the Story was updated after the check", () => {
    assert.equal(
      shouldShowStaleNote(recheck(true, "STORY_UPDATED", null)),
      true,
    );
    assert.equal(
      shouldShowStaleNote(recheck(true, "STORY_UPDATED", FUTURE)),
      true,
    );
    assert.equal(
      shouldShowStaleNote(recheck(true, "WEAK_RESULT", PAST)),
      false,
    );
    assert.equal(shouldShowStaleNote(RECHECK_NOT_ALLOWED), false);
    assert.equal(STALE_FACT_CHECK_NOTE, "Diperiksa sebelum pembaruan terakhir");
  });
});

describe("getRecheckOffer", () => {
  const signedIn = { signedIn: true, pending: false, now: NOW };
  const guest = { signedIn: false, pending: false, now: NOW };

  it("offers the button to a signed-in reader when allowed", () => {
    assert.equal(
      getRecheckOffer(recheck(true, "STORY_UPDATED", null), signedIn),
      "button",
    );
    assert.equal(
      getRecheckOffer(recheck(true, "WEAK_RESULT", PAST), signedIn),
      "button",
    );
  });

  it("offers a Guest the sign-in link instead of the button", () => {
    assert.equal(
      getRecheckOffer(recheck(true, "STORY_UPDATED", null), guest),
      "sign-in",
    );
    assert.equal(
      getRecheckOffer(recheck(true, "WEAK_RESULT", PAST), guest),
      "sign-in",
    );
  });

  it("shows the cooldown hint for a weak result before availableAt", () => {
    assert.equal(
      getRecheckOffer(recheck(false, null, FUTURE), signedIn),
      "cooldown",
    );
    assert.equal(
      getRecheckOffer(recheck(false, null, FUTURE), guest),
      "cooldown",
    );
  });

  it("offers nothing for Sedang or Tinggi on an unchanged Story", () => {
    assert.equal(getRecheckOffer(RECHECK_NOT_ALLOWED, signedIn), "none");
    assert.equal(getRecheckOffer(RECHECK_NOT_ALLOWED, guest), "none");
  });

  it("offers nothing once availableAt passed without permission, or when invalid", () => {
    assert.equal(getRecheckOffer(recheck(false, null, PAST), signedIn), "none");
    assert.equal(
      getRecheckOffer(recheck(false, null, NOW.toISOString()), signedIn),
      "none",
    );
    assert.equal(
      getRecheckOffer(recheck(false, null, "nope"), signedIn),
      "none",
    );
  });

  it("offers nothing while a run is pending", () => {
    assert.equal(
      getRecheckOffer(recheck(true, "STORY_UPDATED", null), {
        ...signedIn,
        pending: true,
      }),
      "none",
    );
    assert.equal(
      getRecheckOffer(recheck(false, null, FUTURE), {
        ...signedIn,
        pending: true,
      }),
      "none",
    );
  });
});

describe("formatRecheckProgressText", () => {
  it("says the old result stays while the re-check runs", () => {
    assert.match(formatRecheckProgressText(false), /^Sedang diperiksa ulang, /);
    assert.match(
      formatRecheckProgressText(true),
      /^Sedang diperiksa ulang oleh pembaca lain\./,
    );
    for (const text of [
      formatRecheckProgressText(false),
      formatRecheckProgressText(true),
    ]) {
      assert.match(text, /Hasil di bawah tetap tampil/);
    }
  });
});

describe("formatRecheckCooldownHint", () => {
  it("writes the WIB time the re-check opens", () => {
    assert.equal(
      formatRecheckCooldownHint(FUTURE),
      "Bisa diperiksa ulang mulai 15 Des, 21.12",
    );
  });

  it("returns null for an invalid time", () => {
    assert.equal(formatRecheckCooldownHint("nope"), null);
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
        quota: {
          used: 1,
          limit: 15,
          remaining: 14,
          resetsAt: "x",
          unlimited: false,
        },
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
      formatAssessmentPillText({
        assessment: "DISPUTED",
        confidence: "MEDIUM",
      }),
      "Diperdebatkan · Sedang",
    );
    assert.equal(
      formatAssessmentPillText({
        assessment: "CONTRADICTED",
        confidence: "LOW",
      }),
      "Dibantah · Rendah",
    );
    assert.equal(
      formatAssessmentPillText({ assessment: "UNCLEAR", confidence: null }),
      "Belum jelas",
    );
  });

  it("names both parts in the pill's accessible name", () => {
    assert.equal(
      formatAssessmentPillLabel({
        assessment: "SUPPORTED",
        confidence: "HIGH",
      }),
      "Cek fakta: Didukung sumber, keyakinan tinggi",
    );
    assert.equal(
      formatAssessmentPillLabel({
        assessment: "CONTRADICTED",
        confidence: "MEDIUM",
      }),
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

let siteSeq = 0;
function site(
  stance: FactCheckEvidenceStance,
  tier: SourceTier,
  isFactChecker = false,
): FactCheckEvidence {
  siteSeq += 1;
  return {
    title: `Artikel ${siteSeq}`,
    url: `https://situs-${siteSeq}.example/a`,
    siteName: `situs-${siteSeq}.example`,
    stance,
    tier,
    isFactChecker,
  };
}
const factChecker = (stance: FactCheckEvidenceStance) =>
  site(stance, "TIER_1", true);
const international = (stance: FactCheckEvidenceStance) =>
  site(stance, "TIER_1");
const newsroom = (stance: FactCheckEvidenceStance) => site(stance, "TIER_2");
const unknown = (stance: FactCheckEvidenceStance) => site(stance, "UNKNOWN");

describe("formatFactCheckReason", () => {
  it("counts agreeing sites and names the fact-checkers among them", () => {
    assert.equal(
      formatFactCheckReason("SUPPORTED", [
        factChecker("SUPPORTS"),
        newsroom("SUPPORTS"),
        newsroom("SUPPORTS"),
        unknown("SUPPORTS"),
      ]),
      "4 situs independen sepakat, termasuk 1 pemeriksa fakta",
    );
  });

  it("names foreign wire services and outlets, alone or with fact-checkers", () => {
    assert.equal(
      formatFactCheckReason("SUPPORTED", [
        international("SUPPORTS"),
        newsroom("SUPPORTS"),
        newsroom("SUPPORTS"),
      ]),
      "3 situs independen sepakat, termasuk 1 media internasional",
    );
    assert.equal(
      formatFactCheckReason("SUPPORTED", [
        factChecker("SUPPORTS"),
        factChecker("SUPPORTS"),
        international("SUPPORTS"),
        international("SUPPORTS"),
        international("SUPPORTS"),
      ]),
      "5 situs independen sepakat, termasuk 2 pemeriksa fakta dan 3 media internasional",
    );
  });

  it("adds nothing when only Tier 2 and Unknown sites agree", () => {
    assert.equal(
      formatFactCheckReason("SUPPORTED", [
        newsroom("SUPPORTS"),
        unknown("SUPPORTS"),
      ]),
      "2 situs independen sepakat",
    );
  });

  it("counts only the agreeing side, not the dissent", () => {
    assert.equal(
      formatFactCheckReason("SUPPORTED", [
        factChecker("CONTRADICTS"),
        international("SUPPORTS"),
        newsroom("SUPPORTS"),
        newsroom("SUPPORTS"),
      ]),
      "3 situs independen sepakat, termasuk 1 media internasional",
    );
  });

  it("names the kind of site when only one agrees", () => {
    assert.equal(
      formatFactCheckReason("SUPPORTED", [factChecker("SUPPORTS")]),
      "Didukung 1 situs independen (pemeriksa fakta)",
    );
    assert.equal(
      formatFactCheckReason("SUPPORTED", [newsroom("SUPPORTS")]),
      "Didukung 1 situs independen (media terverifikasi Dewan Pers)",
    );
    assert.equal(
      formatFactCheckReason("CONTRADICTED", [international("CONTRADICTS")]),
      "Dibantah 1 situs independen (media internasional)",
    );
  });

  it("flags support that rests only on Unknown sites", () => {
    assert.equal(
      formatFactCheckReason("SUPPORTED", [unknown("SUPPORTS")]),
      "Hanya didukung situs yang belum dikenal",
    );
    assert.equal(
      formatFactCheckReason("SUPPORTED", [
        unknown("SUPPORTS"),
        unknown("SUPPORTS"),
        unknown("SUPPORTS"),
        newsroom("CONTRADICTS"),
      ]),
      "Hanya didukung situs yang belum dikenal",
    );
    assert.equal(
      formatFactCheckReason("CONTRADICTED", [
        unknown("CONTRADICTS"),
        unknown("CONTRADICTS"),
      ]),
      "Hanya dibantah situs yang belum dikenal",
    );
  });

  it("treats the contradicting sites as the agreeing side on Dibantah sumber", () => {
    assert.equal(
      formatFactCheckReason("CONTRADICTED", [
        factChecker("CONTRADICTS"),
        newsroom("CONTRADICTS"),
        unknown("CONTRADICTS"),
        unknown("SUPPORTS"),
      ]),
      "3 situs independen sepakat membantah, termasuk 1 pemeriksa fakta",
    );
  });

  it("counts both sides on Diperdebatkan", () => {
    assert.equal(
      formatFactCheckReason("DISPUTED", [
        newsroom("CONTRADICTS"),
        factChecker("SUPPORTS"),
        newsroom("SUPPORTS"),
      ]),
      "3 situs independen berbeda pendapat, termasuk 1 pemeriksa fakta",
    );
    assert.equal(
      formatFactCheckReason("DISPUTED", [
        newsroom("CONTRADICTS"),
        newsroom("SUPPORTS"),
      ]),
      "2 situs independen berbeda pendapat",
    );
  });

  it("gives no reason for Belum jelas, even with evidence", () => {
    assert.equal(formatFactCheckReason("UNCLEAR", []), null);
    assert.equal(
      formatFactCheckReason("UNCLEAR", [
        newsroom("SUPPORTS"),
        newsroom("CONTRADICTS"),
      ]),
      null,
    );
  });

  it("gives no reason when no site backs the Assessment", () => {
    assert.equal(formatFactCheckReason("SUPPORTED", []), null);
    assert.equal(
      formatFactCheckReason("CONTRADICTED", [newsroom("SUPPORTS")]),
      null,
    );
  });
});

describe("formatFactCheckDissent", () => {
  it("counts the contradicting sites on Didukung sumber", () => {
    assert.equal(
      formatFactCheckDissent("SUPPORTED", [
        unknown("CONTRADICTS"),
        factChecker("SUPPORTS"),
        newsroom("SUPPORTS"),
      ]),
      "1 sumber membantah",
    );
    assert.equal(
      formatFactCheckDissent("SUPPORTED", [
        unknown("CONTRADICTS"),
        unknown("CONTRADICTS"),
        international("SUPPORTS"),
        newsroom("SUPPORTS"),
        newsroom("SUPPORTS"),
      ]),
      "2 sumber membantah",
    );
  });

  it("counts the supporting sites on Dibantah sumber", () => {
    assert.equal(
      formatFactCheckDissent("CONTRADICTED", [
        factChecker("CONTRADICTS"),
        newsroom("CONTRADICTS"),
        unknown("SUPPORTS"),
      ]),
      "1 sumber mendukung",
    );
    assert.equal(
      formatFactCheckDissent("CONTRADICTED", [
        factChecker("CONTRADICTS"),
        unknown("SUPPORTS"),
        unknown("SUPPORTS"),
        unknown("SUPPORTS"),
      ]),
      "3 sumber mendukung",
    );
  });

  it("shows both sides on Diperdebatkan", () => {
    assert.equal(
      formatFactCheckDissent("DISPUTED", [
        newsroom("CONTRADICTS"),
        factChecker("SUPPORTS"),
        newsroom("SUPPORTS"),
      ]),
      "2 sumber mendukung, 1 sumber membantah",
    );
  });

  it("returns nothing when nobody dissents", () => {
    assert.equal(
      formatFactCheckDissent("SUPPORTED", [
        factChecker("SUPPORTS"),
        newsroom("SUPPORTS"),
      ]),
      null,
    );
    assert.equal(
      formatFactCheckDissent("CONTRADICTED", [newsroom("CONTRADICTS")]),
      null,
    );
    assert.equal(formatFactCheckDissent("SUPPORTED", []), null);
    assert.equal(formatFactCheckDissent("DISPUTED", []), null);
  });

  it("returns nothing for Belum jelas", () => {
    assert.equal(
      formatFactCheckDissent("UNCLEAR", [
        newsroom("SUPPORTS"),
        newsroom("CONTRADICTS"),
      ]),
      null,
    );
  });

  it("never writes a percentage in either line", () => {
    const evidence = [
      unknown("CONTRADICTS"),
      factChecker("SUPPORTS"),
      international("SUPPORTS"),
      newsroom("SUPPORTS"),
    ];
    for (const assessment of ASSESSMENTS) {
      const text = [
        formatFactCheckReason(assessment, evidence) ?? "",
        formatFactCheckDissent(assessment, evidence) ?? "",
      ].join(" ");
      assert.doesNotMatch(text, /%|persen/i);
    }
  });
});

describe("evidence chips", () => {
  it("labels the stance in words with a distinct icon", () => {
    assert.deepEqual(getEvidenceStanceDisplay("SUPPORTS"), {
      label: "Mendukung",
      tone: "positive",
      icon: "check",
    });
    assert.deepEqual(getEvidenceStanceDisplay("CONTRADICTS"), {
      label: "Membantah",
      tone: "negative",
      icon: "alert",
    });
  });

  it("labels each Source Tier, fact-checkers first", () => {
    assert.equal(
      getSourceTierLabel(factChecker("SUPPORTS")),
      "Pemeriksa fakta",
    );
    assert.equal(
      getSourceTierLabel(international("SUPPORTS")),
      "Media internasional",
    );
    assert.equal(
      getSourceTierLabel(newsroom("SUPPORTS")),
      "Media terverifikasi Dewan Pers",
    );
    assert.equal(getSourceTierLabel(unknown("SUPPORTS")), "Belum dikenal");
  });
});

describe("splitShownEvidence", () => {
  it("keeps API order and hides only supporting sites past the limit", () => {
    const evidence = [
      unknown("CONTRADICTS"),
      factChecker("SUPPORTS"),
      newsroom("SUPPORTS"),
      newsroom("SUPPORTS"),
    ];
    const { shown, hidden } = splitShownEvidence(evidence, 3);
    assert.deepEqual(shown, evidence.slice(0, 3));
    assert.deepEqual(hidden, evidence.slice(3));
  });

  it("always shows every contradicting site, even past the limit", () => {
    const evidence = [
      unknown("CONTRADICTS"),
      unknown("CONTRADICTS"),
      newsroom("CONTRADICTS"),
      factChecker("SUPPORTS"),
    ];
    const { shown, hidden } = splitShownEvidence(evidence, 2);
    assert.deepEqual(shown, evidence.slice(0, 3));
    assert.deepEqual(hidden, evidence.slice(3));
  });

  it("hides nothing when the evidence fits", () => {
    const evidence = [newsroom("SUPPORTS")];
    assert.deepEqual(splitShownEvidence(evidence, 6), {
      shown: evidence,
      hidden: [],
    });
    assert.deepEqual(splitShownEvidence([], 6), { shown: [], hidden: [] });
  });
});

describe("quota cost", () => {
  // 17:00 UTC is midnight WIB.
  const RESETS_AT = "2026-12-15T17:00:00.000Z";

  it("parses quotaCost, defaulting to 3 when missing or malformed", () => {
    assert.equal(DEFAULT_FACT_CHECK_QUOTA_COST, 3);
    assert.equal(parseQuotaCost(3), 3);
    assert.equal(parseQuotaCost(5), 5);
    assert.equal(parseQuotaCost(1), 1);
    for (const bad of [undefined, null, 0, -2, 2.5, "3", Number.NaN]) {
      assert.equal(parseQuotaCost(bad), 3);
    }
  });

  it("formats the cost line and confirm dialog text from the cost", () => {
    assert.equal(formatQuotaCostText(3), "Memakai 3 kuota harian");
    assert.equal(formatQuotaCostText(5), "Memakai 5 kuota harian");
    assert.equal(
      formatConfirmCostText(3, false),
      "Pemeriksaan ini memakai 3 kuota harian.",
    );
    assert.equal(
      formatConfirmCostText(4, true),
      "Pemeriksaan ulang ini memakai 4 kuota harian.",
    );
  });

  it("can afford only with at least the cost left; unknown quota passes", () => {
    assert.equal(canAffordFactCheck(null, 3), true);
    assert.equal(canAffordFactCheck({ remaining: 3 }, 3), true);
    assert.equal(canAffordFactCheck({ remaining: 10 }, 3), true);
    assert.equal(canAffordFactCheck({ remaining: 2 }, 3), false);
    assert.equal(canAffordFactCheck({ remaining: 0 }, 3), false);
    assert.equal(canAffordFactCheck({ remaining: 1 }, 1), true);
  });

  it("an unlimited quota can always afford a run, even at 0 remaining", () => {
    assert.equal(
      canAffordFactCheck({ remaining: 15, unlimited: true }, 3),
      true,
    );
    assert.equal(
      canAffordFactCheck({ remaining: 0, unlimited: true }, 3),
      true,
    );
    assert.equal(
      canAffordFactCheck({ remaining: 2, unlimited: false }, 3),
      false,
    );
  });

  it("never shows an unlimited quota a shortfall or habis message", () => {
    assert.equal(
      formatQuotaShortfallText(
        { remaining: 0, resetsAt: RESETS_AT, unlimited: true },
        3,
      ),
      null,
    );
  });

  it("swaps the cost line for the developer note on an unlimited quota", () => {
    assert.equal(formatFactCheckCostLine(null, 3), "Memakai 3 kuota harian");
    assert.equal(
      formatFactCheckCostLine({ unlimited: false }, 3),
      "Memakai 3 kuota harian",
    );
    assert.equal(
      formatFactCheckCostLine({ unlimited: true }, 3),
      "Tanpa batas kuota (akun developer)",
    );
    assert.equal(
      formatConfirmCostText(3, true, true),
      "Tanpa batas kuota (akun developer).",
    );
  });

  it("explains a shortfall with the remaining units and reset time", () => {
    assert.equal(
      formatQuotaShortfallText({ remaining: 2, resetsAt: RESETS_AT }, 3),
      "Cek fakta butuh 3 kuota. Sisa kuota kamu 2, reset pukul 00:00 WIB.",
    );
    assert.equal(
      formatQuotaShortfallText({ remaining: 1, resetsAt: RESETS_AT }, 5),
      "Cek fakta butuh 5 kuota. Sisa kuota kamu 1, reset pukul 00:00 WIB.",
    );
  });

  it("says habis when nothing is left or the quota is unknown", () => {
    assert.equal(
      formatQuotaShortfallText({ remaining: 0, resetsAt: RESETS_AT }, 3),
      "Kuota harian habis. Reset pukul 00:00 WIB.",
    );
    assert.equal(
      formatQuotaShortfallText(null, 3),
      "Kuota harian habis. Reset pukul 00:00 WIB.",
    );
    assert.equal(
      formatQuotaShortfallText({ remaining: 2, resetsAt: "not a date" }, 3),
      "Cek fakta butuh 3 kuota. Sisa kuota kamu 2, reset pukul 00:00 WIB.",
    );
  });
});
