import type { EmailOtpType } from "@supabase/supabase-js";
import { mapSupabaseAuthError } from "./authErrors.ts";

export const EMAIL_OTP_TYPES = new Set<EmailOtpType>([
  "email",
  "recovery",
  "magiclink",
  "signup",
  "email_change",
]);

export function parseOtpType(raw: string | null): EmailOtpType | null {
  if (raw && EMAIL_OTP_TYPES.has(raw as EmailOtpType)) {
    return raw as EmailOtpType;
  }
  return null;
}

export type AuthCallbackOutcome =
  | { ok: true; next: string }
  | { ok: false; errorMessage: string };

export interface AuthCallbackSupabaseClient {
  auth: {
    exchangeCodeForSession(
      authCode: string,
    ): Promise<{ error: { message: string } | null }>;
    verifyOtp(params: {
      token_hash: string;
      type: EmailOtpType;
    }): Promise<{ error: { message: string } | null }>;
    getSession(): Promise<{
      data: { session: unknown | null };
    }>;
    onAuthStateChange(
      callback: (event: string, session: unknown | null) => void,
    ): {
      data: {
        subscription: {
          unsubscribe(): void;
        };
      };
    };
  };
}

export interface ResolveAuthCallbackParams {
  code: string | null;
  tokenHash: string | null;
  otpType: EmailOtpType | null;
  rawNext: string | null;
  safeNext: string;
  getSupabase: () => AuthCallbackSupabaseClient;
  refreshMe: () => Promise<unknown>;
  timeoutMs?: number;
}

const DEFAULT_CALLBACK_TIMEOUT_MS = 4000;

function waitForAuthSession(
  supabase: AuthCallbackSupabaseClient,
  timeoutMs: number,
): Promise<{ ok: boolean; isRecovery: boolean }> {
  return new Promise((resolve) => {
    let settled = false;
    let unsubscribe: (() => void) | null = null;

    const finish = (result: { ok: boolean; isRecovery: boolean }) => {
      if (settled) {
        return;
      }
      settled = true;
      globalThis.clearTimeout(timeoutId);
      unsubscribe?.();
      resolve(result);
    };

    const timeoutId = globalThis.setTimeout(() => {
      finish({ ok: false, isRecovery: false });
    }, timeoutMs);

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (session) {
        finish({
          ok: true,
          isRecovery: event === "PASSWORD_RECOVERY",
        });
      }
    });

    unsubscribe = () => sub.subscription.unsubscribe();
    if (settled) {
      unsubscribe();
    }
  });
}

/**
 * Resolves an OAuth, PKCE, or email OTP callback into either a safe redirect
 * target or a localized error message, ensuring unexpected rejections never
 * leave the callback screen stuck in a loading state.
 */
export async function resolveAuthCallback({
  code,
  tokenHash,
  otpType,
  rawNext,
  safeNext,
  getSupabase,
  refreshMe,
  timeoutMs = DEFAULT_CALLBACK_TIMEOUT_MS,
}: ResolveAuthCallbackParams): Promise<AuthCallbackOutcome> {
  let supabase: AuthCallbackSupabaseClient;
  try {
    supabase = getSupabase();
  } catch {
    return {
      ok: false,
      errorMessage: "Konfigurasi Supabase belum tersedia.",
    };
  }

  try {
    let resolvedNext =
      otpType === "recovery" && !rawNext ? "/auth/reset-password" : safeNext;

    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) {
        const { data: fallback } = await supabase.auth.getSession();
        if (!fallback.session) {
          return {
            ok: false,
            errorMessage: mapSupabaseAuthError(
              error.message,
              "Gagal memverifikasi sesi masuk.",
            ),
          };
        }
      }
    } else if (tokenHash && otpType) {
      const { error } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: otpType,
      });
      if (error) {
        return {
          ok: false,
          errorMessage: mapSupabaseAuthError(
            error.message,
            "Tautan verifikasi tidak valid atau sudah kedaluwarsa.",
          ),
        };
      }
    } else {
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        const eventResult = await waitForAuthSession(supabase, timeoutMs);
        if (!eventResult.ok) {
          return {
            ok: false,
            errorMessage: "Sesi masuk tidak ditemukan. Silakan coba lagi.",
          };
        }
        if (eventResult.isRecovery && !rawNext) {
          resolvedNext = "/auth/reset-password";
        }
      }
    }

    await refreshMe();
    return { ok: true, next: resolvedNext };
  } catch (err: unknown) {
    return {
      ok: false,
      errorMessage: mapSupabaseAuthError(
        err instanceof Error ? err.message : null,
        "Gagal memverifikasi sesi masuk.",
      ),
    };
  }
}

/**
 * Runs an async callback operation once per mount lifecycle while allowing
 * React Strict Mode remounts to re-attach to the same in-flight promise.
 */
export function attachSingleFlightCallback<T>(
  promiseRef: { current: Promise<T> | null },
  run: () => Promise<T>,
  onOutcome: (outcome: T) => void,
): () => void {
  if (!promiseRef.current) {
    promiseRef.current = run();
  }

  let cancelled = false;
  void promiseRef.current.then((outcome) => {
    if (!cancelled) {
      onOutcome(outcome);
    }
  });

  return () => {
    cancelled = true;
  };
}
