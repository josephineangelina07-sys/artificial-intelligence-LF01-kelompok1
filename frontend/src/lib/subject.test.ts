import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildSubjectUrl,
  describeSubjectFailure,
  describeSubjectRequestError,
  describeSubjectStatus,
  formatSubjectCost,
  formatSubjectLastUpdated,
  isSubjectStale,
  isSubjectTerminal,
  isThinSearchResult,
  normalizeSubjectKeyword,
  resolveSubjectCreationBlock,
  shouldPollSubject,
  validateSubjectKeyword,
} from "./subject.ts";
import { UNLIMITED_QUOTA_NOTE } from "./quota.ts";

describe("Subject status", () => {
  it("labels each status as in the API contract", () => {
    assert.deepEqual(describeSubjectStatus("REQUESTED"), {
      label: "menunggu",
      tone: "progress",
    });
    assert.equal(describeSubjectStatus("COLLECTING").label, "mengumpulkan");
    assert.equal(describeSubjectStatus("SYNTHESISING").label, "merangkum");
    assert.deepEqual(describeSubjectStatus("READY"), {
      label: "siap",
      tone: "ready",
    });
    assert.deepEqual(describeSubjectStatus("FAILED"), {
      label: "gagal",
      tone: "failed",
    });
  });

  it("treats only READY and FAILED as terminal", () => {
    assert.equal(isSubjectTerminal("REQUESTED"), false);
    assert.equal(isSubjectTerminal("COLLECTING"), false);
    assert.equal(isSubjectTerminal("SYNTHESISING"), false);
    assert.equal(isSubjectTerminal("READY"), true);
    assert.equal(isSubjectTerminal("FAILED"), true);
  });

  it("polls while a job runs, including a refresh of a READY Subject", () => {
    assert.equal(
      shouldPollSubject({ status: "COLLECTING", isRefreshing: false }),
      true,
    );
    assert.equal(
      shouldPollSubject({ status: "READY", isRefreshing: true }),
      true,
    );
    assert.equal(
      shouldPollSubject({ status: "READY", isRefreshing: false }),
      false,
    );
    assert.equal(
      shouldPollSubject({ status: "FAILED", isRefreshing: false }),
      false,
    );
  });

  it("explains each failure in plain words", () => {
    assert.equal(
      describeSubjectFailure("NOT_ENOUGH_COVERAGE"),
      "Belum ada cukup berita terbaru tentang ini.",
    );
    assert.match(describeSubjectFailure("SEARCH_FAILED"), /bermasalah/);
    assert.match(describeSubjectFailure("SYNTHESIS_FAILED"), /gagal/);
    assert.match(describeSubjectFailure("ABANDONED"), /terhenti/);
    assert.equal(describeSubjectFailure(null), "Proses gagal.");
  });
});

describe("Subject freshness", () => {
  const now = new Date("2026-12-16T05:00:00.000Z"); // 12:00 WIB
  const hoursAgo = (hours: number) =>
    new Date(now.getTime() - hours * 60 * 60_000).toISOString();

  it("is stale only after 6 hours", () => {
    assert.equal(isSubjectStale(hoursAgo(5.9), now), false);
    assert.equal(isSubjectStale(hoursAgo(6), now), false);
    assert.equal(isSubjectStale(hoursAgo(6.1), now), true);
  });

  it("is never stale before its first collection", () => {
    assert.equal(isSubjectStale(null, now), false);
    assert.equal(isSubjectStale("not a date", now), false);
  });

  it("shows the last update time in WIB", () => {
    assert.equal(
      formatSubjectLastUpdated("2026-12-16T02:30:00.000Z", now),
      "Diperbarui hari ini, 09:30 WIB",
    );
    assert.equal(
      formatSubjectLastUpdated("2026-12-14T02:30:00.000Z", now),
      "Diperbarui 14 Des 2026, 09:30 WIB",
    );
    // Yesterday in WIB, a few hours ago.
    assert.equal(
      formatSubjectLastUpdated("2026-12-15T16:30:00.000Z", now),
      "Diperbarui 15 Des 2026, 23:30 WIB",
    );
    assert.equal(
      formatSubjectLastUpdated(null, now),
      "Belum pernah diperbarui",
    );
  });
});

describe("Subject creation from search", () => {
  it("calls fewer than 3 Stories thin", () => {
    assert.equal(isThinSearchResult(0), true);
    assert.equal(isThinSearchResult(2), true);
    assert.equal(isThinSearchResult(3), false);
  });

  it("normalizes and length-checks the keyword before paying", () => {
    assert.equal(normalizeSubjectKeyword("  Timnas   U-23 \n"), "Timnas U-23");
    assert.equal(validateSubjectKeyword(" ai "), null);
    assert.equal(validateSubjectKeyword("x".repeat(60)), null);
    assert.match(validateSubjectKeyword(" a ") ?? "", /minimal 2/);
    assert.match(validateSubjectKeyword("x".repeat(61)) ?? "", /maksimal 60/);
  });

  it("allows creation with enough units", () => {
    assert.equal(
      resolveSubjectCreationBlock({
        available: true,
        quota: { remaining: 2, unlimited: false },
        quotaCost: 2,
      }),
      null,
    );
  });

  it("blocks when unavailable, then when short of units", () => {
    assert.match(
      resolveSubjectCreationBlock({
        available: false,
        quota: { remaining: 0 },
        quotaCost: 2,
      }) ?? "",
      /tidak tersedia/,
    );
    assert.match(
      resolveSubjectCreationBlock({
        available: true,
        quota: { remaining: 1 },
        quotaCost: 2,
      }) ?? "",
      /butuh 2, sisa 1/,
    );
  });

  it("never blocks an unlimited quota for units", () => {
    assert.equal(
      resolveSubjectCreationBlock({
        available: true,
        quota: { remaining: 0, unlimited: true },
        quotaCost: 2,
      }),
      null,
    );
    assert.equal(
      formatSubjectCost(2, { remaining: 0, unlimited: true }),
      UNLIMITED_QUOTA_NOTE,
    );
    assert.equal(
      formatSubjectCost(2, { remaining: 13 }),
      "Biaya 2 kuota · sisa 13",
    );
  });

  it("builds the Subject page URL", () => {
    assert.equal(buildSubjectUrl("abc 1"), "/subjek/abc%201");
  });
});

describe("describeSubjectRequestError", () => {
  it("explains a keyword that is too short or too long", () => {
    assert.match(
      describeSubjectRequestError({
        status: 400,
        code: "VALIDATION_ERROR",
        details: { reason: "too_short" },
      }),
      /terlalu pendek/,
    );
    assert.match(
      describeSubjectRequestError({
        status: 400,
        code: "VALIDATION_ERROR",
        details: { reason: "too_long" },
      }),
      /terlalu panjang/,
    );
  });

  it("says nothing was charged for a refusal or a failed check", () => {
    assert.match(
      describeSubjectRequestError({ status: 422, code: "SUBJECT_REFUSED" }),
      /tidak terpakai/,
    );
    assert.match(
      describeSubjectRequestError({
        status: 502,
        code: "SUBJECT_GUARD_FAILED",
      }),
      /tidak terpakai/,
    );
  });

  it("explains quota, ceiling and unavailability", () => {
    assert.match(
      describeSubjectRequestError({ status: 429, code: "RATE_LIMITED" }),
      /Kuota harianmu tidak cukup/,
    );
    assert.match(
      describeSubjectRequestError({
        status: 503,
        code: "SUBJECT_CEILING_REACHED",
      }),
      /besok/,
    );
    assert.match(
      describeSubjectRequestError({
        status: 503,
        code: "SUBJECTS_UNAVAILABLE",
      }),
      /tidak tersedia/,
    );
    assert.match(
      describeSubjectRequestError({ status: 503, code: "INTERNAL_ERROR" }),
      /tidak tersedia/,
    );
    assert.match(
      describeSubjectRequestError({ status: 500, code: "INTERNAL_ERROR" }),
      /coba lagi/,
    );
  });
});
