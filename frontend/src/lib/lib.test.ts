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
  attachSingleFlightCallback,
  resolveAuthCallback,
  type AuthCallbackOutcome,
  type AuthCallbackSupabaseClient,
} from "./authCallback.ts";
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

function createMockSupabase(
  overrides: Partial<AuthCallbackSupabaseClient["auth"]> = {},
): AuthCallbackSupabaseClient {
  return {
    auth: {
      exchangeCodeForSession: async () => ({ error: null }),
      verifyOtp: async () => ({ error: null }),
      getSession: async () => ({ data: { session: null } }),
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: () => {} } },
      }),
      ...overrides,
    },
  };
}

describe("authCallback", () => {
  it("delivers outcome to Strict Mode remount without re-running async work", async () => {
    const promiseRef: { current: Promise<AuthCallbackOutcome> | null } = {
      current: null,
    };
    let resolveRun!: (value: AuthCallbackOutcome) => void;
    let runCalls = 0;
    const run = () => {
      runCalls += 1;
      return new Promise<AuthCallbackOutcome>((resolve) => {
        resolveRun = resolve;
      });
    };

    const mount1Outcomes: AuthCallbackOutcome[] = [];
    const mount2Outcomes: AuthCallbackOutcome[] = [];

    const cleanup1 = attachSingleFlightCallback(promiseRef, run, (outcome) => {
      mount1Outcomes.push(outcome);
    });
    // Simulate React 19 Strict Mode cleanup before async work resolves
    cleanup1();

    const cleanup2 = attachSingleFlightCallback(promiseRef, run, (outcome) => {
      mount2Outcomes.push(outcome);
    });

    resolveRun({ ok: true, next: "/stories/123" });
    await promiseRef.current;
    await Promise.resolve();

    assert.equal(runCalls, 1);
    assert.deepEqual(mount1Outcomes, []);
    assert.deepEqual(mount2Outcomes, [{ ok: true, next: "/stories/123" }]);
    cleanup2();
  });

  it("does not deliver outcome after a true unmount cancels all listeners", async () => {
    const promiseRef: { current: Promise<AuthCallbackOutcome> | null } = {
      current: null,
    };
    let resolveRun!: (value: AuthCallbackOutcome) => void;
    const outcomes: AuthCallbackOutcome[] = [];

    const cleanup1 = attachSingleFlightCallback(
      promiseRef,
      () =>
        new Promise<AuthCallbackOutcome>((resolve) => {
          resolveRun = resolve;
        }),
      (outcome) => {
        outcomes.push(outcome);
      },
    );
    cleanup1();

    const cleanup2 = attachSingleFlightCallback(
      promiseRef,
      () => Promise.resolve({ ok: true, next: "/" }),
      (outcome) => {
        outcomes.push(outcome);
      },
    );
    cleanup2();

    resolveRun({ ok: false, errorMessage: "should be ignored" });
    await promiseRef.current;
    await Promise.resolve();

    assert.deepEqual(outcomes, []);
  });

  it("returns localized error when no session arrives before timeout", async () => {
    let unsubscribed = false;
    const supabase = createMockSupabase({
      onAuthStateChange: () => ({
        data: {
          subscription: {
            unsubscribe: () => {
              unsubscribed = true;
            },
          },
        },
      }),
    });

    const outcome = await resolveAuthCallback({
      code: null,
      tokenHash: null,
      otpType: null,
      rawNext: null,
      safeNext: "/",
      getSupabase: () => supabase,
      refreshMe: async () => null,
      timeoutMs: 20,
    });

    assert.equal(unsubscribed, true);
    assert.deepEqual(outcome, {
      ok: false,
      errorMessage: "Sesi masuk tidak ditemukan. Silakan coba lagi.",
    });
  });

  it("handles synchronous onAuthStateChange emission without TDZ errors", async () => {
    let unsubscribed = false;
    let refreshed = false;
    const supabase = createMockSupabase({
      onAuthStateChange: (cb) => {
        cb("SIGNED_IN", { access_token: "tok" });
        return {
          data: {
            subscription: {
              unsubscribe: () => {
                unsubscribed = true;
              },
            },
          },
        };
      },
    });

    const outcome = await resolveAuthCallback({
      code: null,
      tokenHash: null,
      otpType: null,
      rawNext: "/saved",
      safeNext: "/saved",
      getSupabase: () => supabase,
      refreshMe: async () => {
        refreshed = true;
        return null;
      },
      timeoutMs: 20,
    });

    assert.equal(unsubscribed, true);
    assert.equal(refreshed, true);
    assert.deepEqual(outcome, { ok: true, next: "/saved" });
  });

  it("catches unexpected async rejections instead of hanging", async () => {
    const supabase = createMockSupabase({
      getSession: async () => ({ data: { session: { access_token: "tok" } } }),
    });

    const outcome = await resolveAuthCallback({
      code: null,
      tokenHash: null,
      otpType: null,
      rawNext: null,
      safeNext: "/",
      getSupabase: () => supabase,
      refreshMe: async () => {
        throw new Error("Network failure");
      },
    });

    assert.equal(outcome.ok, false);
    if (!outcome.ok) {
      assert.ok(outcome.errorMessage.length > 0);
    }
  });
});
