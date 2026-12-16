"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, Loader2 } from "lucide-react";
import { AuthStandaloneShell } from "@/components/auth/AuthStandaloneShell";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  attachSingleFlightCallback,
  parseOtpType,
  resolveAuthCallback,
  type AuthCallbackOutcome,
} from "@/lib/authCallback";
import { mapSupabaseAuthError } from "@/lib/authErrors";
import { buildLoginUrl, sanitizeNextPath } from "@/lib/authRedirect";
import { getSupabase } from "@/lib/supabase";

export function CallbackClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refreshMe } = useAuth();
  const completionPromiseRef = useRef<Promise<AuthCallbackOutcome> | null>(
    null,
  );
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
    if (oauthError) {
      return;
    }
    return attachSingleFlightCallback(
      completionPromiseRef,
      () =>
        resolveAuthCallback({
          code,
          tokenHash,
          otpType,
          rawNext,
          safeNext,
          getSupabase,
          refreshMe,
        }),
      (outcome) => {
        if (outcome.ok) {
          router.replace(outcome.next);
        } else {
          setAsyncErrorMessage(outcome.errorMessage);
        }
      },
    );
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
                  className="inline-flex h-11 flex-1 items-center justify-center rounded-full bg-obsidian px-4 text-sm font-semibold text-white transition-colors hover:bg-obsidian-hover"
                >
                  Coba masuk lagi
                </Link>
                <Link
                  href="/"
                  className="inline-flex h-11 flex-1 items-center justify-center rounded-full border border-line-strong bg-paper px-4 text-sm font-semibold text-ink transition-colors hover:border-obsidian"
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
