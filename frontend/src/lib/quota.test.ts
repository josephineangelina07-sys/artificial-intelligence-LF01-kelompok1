import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  formatQuotaBadgeText,
  formatQuotaUsageText,
  hasQuotaFor,
  isQuotaUnlimited,
  UNLIMITED_QUOTA_LABEL,
  UNLIMITED_QUOTA_NOTE,
} from "./quota.ts";
import type { Quota } from "./api/types.ts";

const limited = {
  used: 1,
  limit: 10,
  remaining: 9,
  resetsAt: "2026-12-14T17:00:00.000Z",
  unlimited: false,
};
const unlimited = { ...limited, used: 4, remaining: 10, unlimited: true };
// A response from before the backend sent `unlimited`.
const legacy: Omit<Quota, "unlimited"> & { unlimited?: boolean } = {
  used: 1,
  limit: 10,
  remaining: 9,
  resetsAt: "2026-12-14T17:00:00.000Z",
};

describe("quota display", () => {
  it("reads only an explicit true as unlimited", () => {
    assert.equal(isQuotaUnlimited(unlimited), true);
    assert.equal(isQuotaUnlimited(limited), false);
    assert.equal(isQuotaUnlimited(legacy), false);
    assert.equal(isQuotaUnlimited(null), false);
  });

  it("shows Tanpa batas instead of numbers for an unlimited quota", () => {
    assert.equal(UNLIMITED_QUOTA_LABEL, "Tanpa batas");
    assert.equal(formatQuotaBadgeText(unlimited), "Tanpa batas");
    assert.equal(formatQuotaUsageText(unlimited), "Tanpa batas");
  });

  it("shows the remaining count for a limited quota", () => {
    assert.equal(formatQuotaBadgeText(limited), "Sisa 9/10");
    assert.equal(formatQuotaBadgeText(legacy), "Sisa 9/10");
    assert.equal(
      formatQuotaUsageText(limited),
      "1 / 10 terpakai · Sisa 9 pertanyaan",
    );
  });

  it("names the developer account in the no-limit note", () => {
    assert.equal(UNLIMITED_QUOTA_NOTE, "Tanpa batas kuota (akun developer)");
  });

  it("an unlimited quota can always pay; a limited one needs the units", () => {
    assert.equal(hasQuotaFor({ ...unlimited, remaining: 0 }, 3), true);
    assert.equal(hasQuotaFor(limited, 3), true);
    assert.equal(hasQuotaFor({ ...limited, remaining: 2 }, 3), false);
    assert.equal(hasQuotaFor({ ...limited, remaining: 0 }), false);
    assert.equal(hasQuotaFor({ ...legacy, remaining: 0 }), false);
  });
});
