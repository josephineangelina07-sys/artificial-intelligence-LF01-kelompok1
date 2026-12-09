"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LogOut, Mail } from "lucide-react";
import { getTopics, type Topic } from "@/lib/api";
import { useAuth } from "@/components/auth/AuthProvider";
import { GoogleAuthButton } from "@/components/auth/GoogleAuthButton";
import { ErrorBanner } from "@/components/feedback/SystemStates";
import { buildLoginUrl } from "@/lib/authRedirect";
import { QuotaCard } from "./QuotaCard";
import { TopicPreferencesForm } from "./TopicPreferencesForm";

const LOGIN_BENEFITS = [
  "Personalisasi 8 topik berita pilihan di Beranda",
  "Simpan berita penting dan pantau riwayat baca",
  "Tanya jawab AI agent yang bersumber langsung dari artikel",
];

export function AccountClient() {
  const { status, me, signInWithGoogle, signOut, refreshMe } = useAuth();
  const [topics, setTopics] = useState<Topic[]>([]);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getTopics()
      .then((res) => {
        if (active) setTopics(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  async function handleGoogleLogin() {
    setSigningIn(true);
    setAuthError(null);
    const res = await signInWithGoogle("/account");
    if (res.error) {
      setAuthError(res.error);
      setSigningIn(false);
    }
  }

  return (
    <div className="px-5 pt-5 lg:px-6 lg:pt-8">
      <h1 className="font-display text-[32px] font-bold leading-[40px] tracking-[-0.02em] text-ink">
        Akun
      </h1>

      {status === "loading" ? (
        <div aria-hidden="true" className="mt-5 animate-pulse space-y-4">
          <div className="h-24 rounded-card border border-line bg-card" />
          <div className="h-32 rounded-card border border-line bg-card" />
        </div>
      ) : status === "guest" ? (
        <div className="mt-5 rounded-card border border-line bg-card p-6 shadow-[var(--shadow-card)]">
          <h2 className="font-display text-[20px] font-semibold leading-[28px] text-ink">
            Masuk ke NewsBit
          </h2>
          <p className="mt-1.5 text-[15px] leading-[23px] text-ink-soft">
            Membaca berita tetap gratis tanpa akun. Masuk untuk membuka fitur
            personal berikut:
          </p>

          <ul className="mt-4 divide-y divide-line border-y border-line">
            {LOGIN_BENEFITS.map((benefit) => (
              <li
                key={benefit}
                className="flex items-start gap-3 py-3 text-[15px] leading-[22px] text-ink"
              >
                <span
                  aria-hidden="true"
                  className="mt-[8px] h-1.5 w-1.5 shrink-0 rounded-full bg-accent"
                />
                <span>{benefit}</span>
              </li>
            ))}
          </ul>

          {authError ? (
            <p role="alert" className="mt-4 text-sm text-accent">
              {authError}
            </p>
          ) : null}

          <div className="mt-6 flex flex-col gap-2.5">
            <GoogleAuthButton
              loading={signingIn}
              onClick={() => void handleGoogleLogin()}
            />

            <Link
              href={buildLoginUrl("/account")}
              className="inline-flex h-[52px] w-full items-center justify-center gap-2 rounded-card bg-accent px-5 text-[15px] font-semibold text-white shadow-[var(--shadow-cta)] transition-opacity hover:opacity-95"
            >
              <Mail size={18} strokeWidth={1.7} aria-hidden="true" />
              <span>Masuk atau daftar dengan email</span>
            </Link>
          </div>
        </div>
      ) : !me ? (
        <div className="mt-5 space-y-4">
          <ErrorBanner
            message="Gagal memuat profil akun."
            onRetry={() => void refreshMe()}
          />
          <button
            type="button"
            onClick={() => void signOut()}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-card border border-line-strong bg-card px-5 text-sm font-semibold text-ink transition-colors hover:border-accent hover:text-accent"
          >
            <LogOut size={18} strokeWidth={1.7} aria-hidden="true" />
            <span>Keluar</span>
          </button>
        </div>
      ) : (
        <div className="mt-5 space-y-4">
          <section className="rounded-card border border-line bg-card p-5 shadow-[var(--shadow-card)]">
            <h2 className="font-display text-[20px] font-semibold leading-[28px] text-ink">
              {me.displayName || "Pembaca NewsBit"}
            </h2>
            <p className="mt-1 text-sm text-ink-soft">{me.email}</p>
          </section>

          <QuotaCard quota={me.quota} />

          {topics.length > 0 ? (
            <TopicPreferencesForm
              key={me.topics
                .map((t) => t.slug)
                .sort()
                .join(",")}
              allTopics={topics}
              initialSelectedSlugs={me.topics.map((t) => t.slug)}
              onSaved={async () => {
                await refreshMe();
              }}
            />
          ) : null}

          <button
            type="button"
            onClick={() => void signOut()}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-card border border-line-strong bg-card px-5 text-sm font-semibold text-ink transition-colors hover:border-accent hover:text-accent"
          >
            <LogOut size={18} strokeWidth={1.7} aria-hidden="true" />
            <span>Keluar</span>
          </button>
        </div>
      )}
    </div>
  );
}
