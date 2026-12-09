import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildLoginUrl,
  buildOAuthCallbackUrl,
  describeNextDestination,
  sanitizeNextPath,
} from "./authRedirect.ts";
import {
  mapSupabaseAuthError,
  validateEmail,
  validatePassword,
} from "./authErrors.ts";
import {
  formatWibFullDate,
  formatWibShortDate,
  formatWibTime,
  getTodayWibDate,
  isValidWibDateString,
} from "./wib.ts";

describe("authRedirect", () => {
  it("accepts safe internal relative paths", () => {
    assert.equal(sanitizeNextPath("/"), "/");
    assert.equal(sanitizeNextPath("/stories/abc-123"), "/stories/abc-123");
    assert.equal(
      sanitizeNextPath("/saved?tab=history"),
      "/saved?tab=history",
    );
    assert.equal(sanitizeNextPath("  /search?q=pajak  "), "/search?q=pajak");
  });

  it("rejects open-redirect and malformed next paths", () => {
    assert.equal(sanitizeNextPath(null), "/");
    assert.equal(sanitizeNextPath(undefined), "/");
    assert.equal(sanitizeNextPath(""), "/");
    assert.equal(sanitizeNextPath("//evil.com"), "/");
    assert.equal(sanitizeNextPath("https://evil.com/phish"), "/");
    assert.equal(sanitizeNextPath("/\\evil.com"), "/");
    assert.equal(sanitizeNextPath("javascript:alert(1)"), "/");
    assert.equal(sanitizeNextPath("/foo\nbar"), "/");
  });

  it("builds OAuth callback URLs with encoded safe next", () => {
    assert.equal(
      buildOAuthCallbackUrl("http://localhost:3005/"),
      "http://localhost:3005/auth/callback",
    );
    assert.equal(
      buildOAuthCallbackUrl("http://localhost:3005", "//evil.com"),
      "http://localhost:3005/auth/callback",
    );
    assert.equal(
      buildOAuthCallbackUrl("http://localhost:3005", "/stories/1?from=home"),
      "http://localhost:3005/auth/callback?next=%2Fstories%2F1%3Ffrom%3Dhome",
    );
  });

  it("builds /login URLs while preventing redirect loops", () => {
    assert.equal(buildLoginUrl(), "/login");
    assert.equal(buildLoginUrl("/"), "/login");
    assert.equal(buildLoginUrl("/login"), "/login");
    assert.equal(buildLoginUrl("/auth/callback?next=/saved"), "/login");
    assert.equal(buildLoginUrl("//evil.com"), "/login");
    assert.equal(
      buildLoginUrl("/saved?tab=history"),
      "/login?next=%2Fsaved%3Ftab%3Dhistory",
    );
    assert.equal(
      buildLoginUrl("/stories/abc", "register"),
      "/login?next=%2Fstories%2Fabc&mode=register",
    );
    assert.equal(buildLoginUrl("/", "reset"), "/login?mode=reset");
  });

  it("describes next destination for known routes", () => {
    assert.equal(describeNextDestination("/"), null);
    assert.match(
      describeNextDestination("/saved?tab=bookmarks") ?? "",
      /Tersimpan/,
    );
    assert.match(describeNextDestination("/account") ?? "", /Akun/);
    assert.match(describeNextDestination("/stories/xyz") ?? "", /berita/);
    assert.match(describeNextDestination("/search?q=ai") ?? "", /Pencarian/);
  });
});

describe("authErrors", () => {
  it("maps known Supabase auth errors to Bahasa Indonesia", () => {
    assert.match(
      mapSupabaseAuthError("Invalid login credentials"),
      /Email atau kata sandi belum sesuai/,
    );
    assert.match(
      mapSupabaseAuthError("Email not confirmed"),
      /belum diverifikasi/,
    );
    assert.match(
      mapSupabaseAuthError("User already registered"),
      /sudah terdaftar/,
    );
    assert.match(
      mapSupabaseAuthError("Password should be at least 6 characters"),
      /minimal 8 karakter/,
    );
    assert.match(
      mapSupabaseAuthError("Email rate limit exceeded"),
      /Terlalu banyak percobaan/,
    );
    assert.match(
      mapSupabaseAuthError("Token has expired or is invalid"),
      /kedaluwarsa/,
    );
  });

  it("validates email and password fields", () => {
    assert.ok(validateEmail(""));
    assert.ok(validateEmail("not-an-email"));
    assert.equal(validateEmail("pembaca@newsbit.id"), null);

    assert.ok(validatePassword(""));
    assert.equal(validatePassword("12345"), null);
    assert.ok(validatePassword("1234567", { isSignUp: true }));
    assert.equal(validatePassword("12345678", { isSignUp: true }), null);
  });
});

describe("wib helpers", () => {
  it("computes WIB calendar date across UTC midnight boundary", () => {
    assert.equal(
      getTodayWibDate(new Date("2026-12-08T18:30:00.000Z")),
      "2026-12-09",
    );
    assert.equal(
      getTodayWibDate(new Date("2026-12-08T16:59:59.000Z")),
      "2026-12-08",
    );
  });

  it("validates calendar date strings strictly", () => {
    assert.equal(isValidWibDateString("2026-12-09"), true);
    assert.equal(isValidWibDateString("2026-02-29"), false);
    assert.equal(isValidWibDateString("2026-13-01"), false);
    assert.equal(isValidWibDateString("09-12-2026"), false);
  });

  it("formats UTC timestamps to HH:mm WIB with colon separator", () => {
    assert.equal(
      formatWibTime("2026-12-08T18:30:00.000Z"),
      "01:30 WIB",
    );
    assert.equal(
      formatWibTime("2026-12-09T05:00:00.000Z"),
      "12:00 WIB",
    );
  });

  it("formats full and short Indonesian dates", () => {
    assert.equal(formatWibFullDate("2026-12-09"), "Rabu, 9 Desember 2026");
    assert.equal(formatWibShortDate("2026-12-09"), "9 Des 2026");
    assert.equal(
      formatWibShortDate("2026-12-09", { includeYear: false }),
      "9 Des",
    );
  });
});
