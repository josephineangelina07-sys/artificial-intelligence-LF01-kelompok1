import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  describeCustomDigestFailure,
  describeCustomDigestStatus,
  formatCustomDigestExpiry,
  formatCustomTopicCost,
  isCustomDigestInProgress,
  normalizeCustomTopicInput,
  resolveRequestBlock,
  validateCustomTopicInput,
} from "./customDigest.ts";
import { UNLIMITED_QUOTA_NOTE } from "./quota.ts";

describe("Custom Topic input", () => {
  it("normalizes whitespace like the server", () => {
    assert.equal(
      normalizeCustomTopicInput("  Banjir   Jakarta \n"),
      "Banjir Jakarta",
    );
  });

  it("accepts 2-60 characters after normalizing", () => {
    assert.equal(validateCustomTopicInput(" ab "), null);
    assert.equal(validateCustomTopicInput("x".repeat(60)), null);
    assert.match(validateCustomTopicInput(" a ") ?? "", /minimal 2/);
    assert.match(validateCustomTopicInput("x".repeat(61)) ?? "", /maksimal 60/);
  });
});

describe("Custom Digest status", () => {
  it("treats requested, collecting and synthesising as in progress", () => {
    assert.equal(isCustomDigestInProgress("REQUESTED"), true);
    assert.equal(isCustomDigestInProgress("COLLECTING"), true);
    assert.equal(isCustomDigestInProgress("SYNTHESISING"), true);
    assert.equal(isCustomDigestInProgress("READY"), false);
    assert.equal(isCustomDigestInProgress("FAILED"), false);
  });

  it("labels each status", () => {
    assert.deepEqual(
      describeCustomDigestStatus({ status: "COLLECTING", storyCount: 0 }),
      { label: "Mencari berita", tone: "progress" },
    );
    assert.deepEqual(
      describeCustomDigestStatus({ status: "READY", storyCount: 3 }),
      { label: "3 berita", tone: "ready" },
    );
    assert.equal(
      describeCustomDigestStatus({ status: "FAILED", storyCount: 0 }).tone,
      "failed",
    );
  });

  it("explains a failure and says when units were refunded", () => {
    const text = describeCustomDigestFailure({
      failureReason: "NO_ARTICLES",
      refunded: true,
      unitsCharged: 5,
    });
    assert.match(text, /24 jam terakhir/);
    assert.match(text, /5 kuota sudah dikembalikan/);
    assert.doesNotMatch(
      describeCustomDigestFailure({
        failureReason: "SEARCH_FAILED",
        refunded: true,
        unitsCharged: 0,
      }),
      /dikembalikan/,
    );
  });
});

describe("Custom Topic affordability", () => {
  const quota = { remaining: 10, unlimited: false };

  it("allows a request with enough units and nothing running", () => {
    assert.equal(
      resolveRequestBlock({
        available: true,
        hasInProgress: false,
        quota,
        quotaCost: 5,
      }),
      null,
    );
  });

  it("blocks when unavailable, busy or short of units, in that order", () => {
    assert.match(
      resolveRequestBlock({
        available: false,
        hasInProgress: true,
        quota: { remaining: 0 },
        quotaCost: 5,
      }) ?? "",
      /tidak tersedia/,
    );
    assert.match(
      resolveRequestBlock({
        available: true,
        hasInProgress: true,
        quota,
        quotaCost: 5,
      }) ?? "",
      /sebelumnya selesai/,
    );
    assert.match(
      resolveRequestBlock({
        available: true,
        hasInProgress: false,
        quota: { remaining: 4 },
        quotaCost: 5,
      }) ?? "",
      /butuh 5, sisa 4/,
    );
  });

  it("never blocks an unlimited quota for units", () => {
    assert.equal(
      resolveRequestBlock({
        available: true,
        hasInProgress: false,
        quota: { remaining: 0, unlimited: true },
        quotaCost: 5,
      }),
      null,
    );
    assert.equal(
      formatCustomTopicCost(5, { remaining: 0, unlimited: true }),
      UNLIMITED_QUOTA_NOTE,
    );
    assert.equal(formatCustomTopicCost(5, quota), "Biaya 5 kuota · sisa 10");
  });
});

describe("formatCustomDigestExpiry", () => {
  const now = new Date("2026-12-16T03:00:00.000Z");
  const inDays = (days: number) =>
    new Date(now.getTime() + days * 24 * 60 * 60_000).toISOString();

  it("counts whole days left, rounding up", () => {
    assert.equal(
      formatCustomDigestExpiry(inDays(30), now),
      "kedaluwarsa dalam 30 hari",
    );
    assert.equal(
      formatCustomDigestExpiry(inDays(2.5), now),
      "kedaluwarsa dalam 3 hari",
    );
  });

  it("says tomorrow, then today, near the end", () => {
    assert.equal(
      formatCustomDigestExpiry(inDays(1.5), now),
      "kedaluwarsa besok",
    );
    assert.equal(
      formatCustomDigestExpiry(inDays(0.5), now),
      "kedaluwarsa hari ini",
    );
    assert.equal(
      formatCustomDigestExpiry(inDays(-1), now),
      "kedaluwarsa hari ini",
    );
  });
});
