"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { EmailOtpType } from "@supabase/supabase-js";
import { AlertCircle, Loader2 } from "lucide-react";
import { AuthStandaloneShell } from "@/components/auth/AuthStandaloneShell";
import { useAuth } from "@/components/auth/AuthProvider";
import { mapSupabaseAuthError } from "@/lib/authErrors";
import { buildLoginUrl, sanitizeNextPath } from "@/lib/authRedirect";
import { getSupabase } from "@/lib/supabase";

const EMAIL_OTP_TYPES = new Set<EmailOtpType>([
  "email",
  "recovery",
  "magiclink",
  "signup",
  "email_change",
]);

function parseOtpType(raw: string | null): EmailOtpType | null {
  if (raw && EMAIL_OTP_TYPES.has(raw as EmailOtpType)) {
    return raw as EmailOtpType;
  }
  return null;
}

export function CallbackClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refreshMe } = useAuth();
  const startedRef = useRef(false);
  const [asyncErrorMessage, setAsyncErrorMessage] = useState<string | null>(
    null,
  );

  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const otpType = parseOtpType(searchParams.get("type"));
  const rawNext = searchParams.get("next");
  const oauthError = searchParams.get("error");
  const oauthErrorDesc = searchParams.get("error_description");
  const safeNext = sanitizeNextPath(rawNext);
  const errorMessage = oauthError
    ? mapSupabaseAuthError(
        oauthErrorDesc,
        "Login dibatalkan atau gagal di sisi penyedia.",
      )
    : asyncErrorMessage;

  useEffect(() => {
    if (oauthError || startedRef.current) {
      return;
    }
    startedRef.current = true;

    let cancelled = false;

    async function completeAuth() {
      let supabase;
      try {
        supabase = getSupabase();
      } catch {
        if (!cancelled) {
          setAsyncErrorMessage("Konfigurasi Supabase belum tersedia.");
        }
        return;
      }

      let resolvedNext =
        otpType === "recovery" && !rawNext ? "/auth/reset-password" : safeNext;

      if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) {
          const { data: fallback } = await supabase.auth.getSession();
          if (!fallback.session) {
            if (!cancelled) {
              setAsyncErrorMessage(
                mapSupabaseAuthError(
                  error.message,
                  "Gagal memverifikasi sesi masuk.",
                ),
              );
            }
            return;
          }
        }
      } else if (tokenHash && otpType) {
        const { error } = await supabase.auth.verifyOtp({
          token_hash: tokenHash,
          type: otpType,
        });
        if (error) {
          if (!cancelled) {
            setAsyncErrorMessage(
              mapSupabaseAuthError(
                error.message,
                "Tautan verifikasi tidak valid atau sudah kedaluwarsa.",
              ),
            );
          }
          return;
        }
      } else {
        const { data } = await supabase.auth.getSession();
        if (!data.session) {
          const eventResult = await new Promise<{
            ok: boolean;
            isRecovery: boolean;
          }>((resolve) => {
            const timeout = window.setTimeout(() => {
              sub.subscription.unsubscribe();
              resolve({ ok: false, isRecovery: false });
            }, 4000);
            const { data: sub } = supabase.auth.onAuthStateChange(
              (event, session) => {
                if (session) {
                  window.clearTimeout(timeout);
                  sub.subscription.unsubscribe();
                  resolve({
                    ok: true,
                    isRecovery: event === "PASSWORD_RECOVERY",
                  });
                }
              },
            );
          });
          if (!eventResult.ok) {
            if (!cancelled) {
              setAsyncErrorMessage(
                "Sesi masuk tidak ditemukan. Silakan coba lagi.",
              );
            }
            return;
          }
          if (eventResult.isRecovery && !rawNext) {
            resolvedNext = "/auth/reset-password";
          }
        }
      }

      if (cancelled) return;
      await refreshMe();
      if (!cancelled) {
        router.replace(resolvedNext);
      }
    }

    void completeAuth();

    return () => {
      cancelled = true;
    };
  }, [
    code,
    oauthError,
    otpType,
    rawNext,
    refreshMe,
    router,
    safeNext,
    tokenHash,
  ]);

  return (
    <AuthStandaloneShell>
      <div className="mx-auto flex w-full max-w-5xl flex-1 items-center justify-center px-5 py-10">
        <div className="w-full max-w-md rounded-card border border-line bg-card p-6 shadow-[var(--shadow-card)]">
          {errorMessage ? (
            <>
              <div className="flex items-start gap-2.5">
                <AlertCircle
                  size={20}
                  strokeWidth={1.7}
                  className="mt-0.5 shrink-0 text-accent"
                  aria-hidden="true"
                />
                <div>
                  <h1 className="font-display text-xl font-semibold text-ink">
                    Gagal Masuk
                  </h1>
                  <p className="mt-1.5 text-[15px] leading-6 text-ink-soft">
                    {errorMessage}
                  </p>
                </div>
              </div>
              <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
                <Link
                  href={buildLoginUrl(safeNext)}
                  className="inline-flex h-11 flex-1 items-center justify-center rounded-card bg-accent px-4 text-sm font-semibold text-white"
                >
                  Coba masuk lagi
                </Link>
                <Link
                  href="/"
                  className="inline-flex h-11 flex-1 items-center justify-center rounded-card border border-line-strong bg-paper px-4 text-sm font-semibold text-ink"
                >
                  Ke Beranda
                </Link>
              </div>
            </>
          ) : (
            <div className="flex items-center gap-3">
              <Loader2
                size={20}
                strokeWidth={1.7}
                className="animate-spin text-accent"
                aria-hidden="true"
              />
              <div>
                <h1 className="font-display text-lg font-semibold text-ink">
                  Menyelesaikan masuk...
                </h1>
                <p className="mt-0.5 text-sm text-ink-soft">
                  Menyiapkan sesi NewsBit kamu.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </AuthStandaloneShell>
  );
}
