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

function getInitials(name?: string | null, email?: string | null): string {
  const source = (name || email || "P").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0].charAt(0)}${parts[1].charAt(0)}`.toUpperCase();
  }
  return source.charAt(0).toUpperCase();
}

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
    <div className="px-5 pt-5 lg:px-8 lg:pt-8 xl:px-10">
      <h1 className="font-display text-[34px] font-extrabold leading-[1.08] tracking-[-0.03em] text-ink xl:text-[40px]">
        Akun
      </h1>

      {status === "loading" ? (
        <div
          aria-hidden="true"
          className="mt-6 grid animate-pulse grid-cols-1 gap-5 lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)] lg:items-start lg:gap-6 xl:gap-8"
        >
          <div className="space-y-4">
            <div className="h-28 rounded-hero border border-line bg-card" />
            <div className="h-40 rounded-hero border border-line bg-card" />
          </div>
          <div className="h-72 rounded-hero border border-line bg-card" />
        </div>
      ) : status === "guest" ? (
        <div className="mt-6 max-w-2xl rounded-hero border border-line bg-card p-6 sm:p-8">
          <h2 className="font-display text-[22px] font-extrabold leading-[1.2] tracking-[-0.02em] text-ink sm:text-[24px]">
            Masuk ke NewsBit
          </h2>
          <p className="mt-2 text-[15px] leading-[1.6] text-ink-soft">
            Membaca berita tetap gratis tanpa akun. Masuk untuk membuka fitur
            personal berikut:
          </p>

          <ul className="mt-5 divide-y divide-line border-y border-line">
            {LOGIN_BENEFITS.map((benefit) => (
              <li
                key={benefit}
                className="flex items-start gap-3 py-3.5 text-[15px] leading-[22px] text-ink"
              >
                <span
                  aria-hidden="true"
                  className="mt-[8px] h-2 w-2 shrink-0 rounded-full bg-accent"
                />
                <span>{benefit}</span>
              </li>
            ))}
          </ul>

          {authError ? (
            <p role="alert" className="mt-4 text-sm font-medium text-accent">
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
              className="inline-flex h-[52px] w-full items-center justify-center gap-2 rounded-full bg-obsidian px-5 text-[15px] font-semibold text-white transition-[background-color,transform] duration-150 hover:bg-obsidian-hover active:scale-[0.985]"
            >
              <Mail size={18} strokeWidth={1.8} aria-hidden="true" />
              <span>Masuk atau daftar dengan email</span>
            </Link>
          </div>
        </div>
      ) : !me ? (
        <div className="mt-6 space-y-4">
          <ErrorBanner
            message="Gagal memuat profil akun."
            onRetry={() => void refreshMe()}
          />
          <button
            type="button"
            onClick={() => void signOut()}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full border border-line-strong bg-card px-5 text-sm font-semibold text-ink transition-colors hover:border-accent hover:text-accent"
          >
            <LogOut size={18} strokeWidth={1.8} aria-hidden="true" />
            <span>Keluar</span>
          </button>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)] lg:items-start lg:gap-6 xl:gap-8">
          <div className="space-y-4">
            <section className="rounded-hero border border-line bg-card p-6">
              <div className="flex items-center gap-4">
                <span
                  aria-hidden="true"
                  className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-obsidian font-display text-[17px] font-extrabold text-white"
                >
                  {getInitials(me.displayName, me.email)}
                </span>
                <div className="min-w-0">
                  <h2 className="truncate font-display text-[21px] font-extrabold leading-[1.2] tracking-[-0.02em] text-ink">
                    {me.displayName || "Pembaca NewsBit"}
                  </h2>
                  <p className="mt-1 truncate text-sm text-ink-soft">
                    {me.email}
                  </p>
                </div>
              </div>
            </section>

            <QuotaCard quota={me.quota} />

            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-line-strong bg-card px-5 text-sm font-semibold text-ink transition-[border-color,color,transform] duration-150 hover:border-obsidian active:scale-[0.985]"
            >
              <LogOut size={17} strokeWidth={1.8} aria-hidden="true" />
              <span>Keluar</span>
            </button>
          </div>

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
        </div>
      )}
    </div>
  );
}
