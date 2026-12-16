"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ChevronRight, Mail } from "lucide-react";
import {
  ApiError,
  getCustomDigests,
  requestCustomDigest,
  type CustomDigestList,
} from "@/lib/api";
import { useAuth } from "@/components/auth/AuthProvider";
import { GoogleAuthButton } from "@/components/auth/GoogleAuthButton";
import { buildLoginUrl } from "@/lib/authRedirect";
import {
  CUSTOM_DIGEST_POLL_INTERVAL_MS,
  CUSTOM_TOPIC_MAX_LENGTH,
  describeCustomDigestFailure,
  formatCustomDigestExpiry,
  formatCustomTopicCost,
  isCustomDigestInProgress,
  normalizeCustomTopicInput,
  resolveRequestBlock,
  validateCustomTopicInput,
} from "@/lib/customDigest";
import { broadcastQuota } from "@/lib/quotaSync";
import { formatWibShortDate, formatWibTime } from "@/lib/wib";
import {
  EmptyState,
  ErrorBanner,
  SkeletonCard,
} from "@/components/feedback/SystemStates";
import { CustomDigestStatusPill } from "./CustomDigestStatusPill";

const PAGE_PATH = "/topik-kustom";

export function CustomTopicClient() {
  const { status, accessToken, signInWithGoogle } = useAuth();
  const [list, setList] = useState<CustomDigestList | null>(null);
  // When the list was last read, so the expiry countdown uses a stable time.
  const [listReadAt, setListReadAt] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [subject, setSubject] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!accessToken) return;
    try {
      const res = await getCustomDigests(accessToken);
      setList(res);
      setListReadAt(Date.now());
      setLoadError(null);
    } catch (err: unknown) {
      setLoadError(
        err instanceof Error && err.message
          ? err.message
          : "Gagal memuat Topik Kustom.",
      );
    }
  }, [accessToken]);

  useEffect(() => {
    if (status !== "authenticated") return;
    // Deferred so no state is set synchronously inside the effect.
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [status, load, retryCount]);

  const hasInProgress =
    list?.items.some((item) => isCustomDigestInProgress(item.status)) ?? false;

  useEffect(() => {
    if (!hasInProgress) return;
    const timer = setInterval(
      () => void load(),
      CUSTOM_DIGEST_POLL_INTERVAL_MS,
    );
    return () => clearInterval(timer);
  }, [hasInProgress, load]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!accessToken || !list) return;
    const invalid = validateCustomTopicInput(subject);
    if (invalid) {
      setSubmitError(invalid);
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await requestCustomDigest(
        normalizeCustomTopicInput(subject),
        accessToken,
      );
      broadcastQuota(res.quota);
      setList((prev) =>
        prev
          ? {
              ...prev,
              quota: res.quota,
              items: [res.customDigest, ...prev.items],
            }
          : prev,
      );
      setSubject("");
    } catch (err: unknown) {
      setSubmitError(
        err instanceof ApiError && err.code === "RATE_LIMITED"
          ? "Kuota harianmu tidak cukup untuk Topik Kustom."
          : err instanceof ApiError && err.code === "CONFLICT"
            ? "Tunggu permintaan sebelumnya selesai."
            : err instanceof Error && err.message
              ? err.message
              : "Permintaan gagal dikirim.",
      );
      void load();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGuestLogin() {
    setSigningIn(true);
    setAuthError(null);
    const res = await signInWithGoogle(PAGE_PATH);
    if (res.error) {
      setAuthError(res.error);
      setSigningIn(false);
    }
  }

  const block = list
    ? resolveRequestBlock({
        available: list.available,
        hasInProgress,
        quota: list.quota,
        quotaCost: list.quotaCost,
      })
    : null;

  return (
    <div className="px-5 pt-5 lg:px-6 lg:pt-8">
      <h1 className="font-display text-[32px] font-bold leading-[40px] tracking-[-0.02em] text-ink">
        Topik Kustom
      </h1>
      <p className="mt-1.5 max-w-2xl text-[15px] leading-[23px] text-ink-soft">
        Tulis topik yang kamu ikuti. NewsBit merangkum berita 24 jam terakhir
        dari CNN Indonesia, Detik, dan ANTARA, khusus untukmu. Hasilnya hanya
        bisa kamu lihat dan disimpan selama 30 hari.
      </p>

      {status === "loading" ? (
        <div className="mt-5 grid grid-cols-1 gap-3 lg:grid-cols-2">
          <SkeletonCard variant="compact" />
          <SkeletonCard variant="compact" />
        </div>
      ) : status === "guest" ? (
        <div className="mt-5 rounded-card border border-line bg-card p-6 shadow-[var(--shadow-card)]">
          <h2 className="font-display text-[20px] font-semibold leading-[28px] text-ink">
            Masuk untuk meminta Topik Kustom
          </h2>
          <p className="mt-2 text-[15px] leading-[23px] text-ink-soft">
            Setiap permintaan memakai kuota harianmu, jadi kamu perlu masuk
            terlebih dahulu.
          </p>
          {authError ? (
            <p role="alert" className="mt-3 text-sm text-accent">
              {authError}
            </p>
          ) : null}
          <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
            <GoogleAuthButton
              loading={signingIn}
              onClick={() => void handleGuestLogin()}
              className="sm:w-auto sm:px-5"
            />
            <Link
              href={buildLoginUrl(PAGE_PATH)}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-card bg-accent px-5 text-[15px] font-semibold text-white shadow-[var(--shadow-cta)] transition-opacity hover:opacity-95"
            >
              <Mail size={18} strokeWidth={1.7} aria-hidden="true" />
              <span>Masuk dengan email</span>
            </Link>
          </div>
        </div>
      ) : !list ? (
        loadError ? (
          <div className="mt-5">
            <ErrorBanner
              message={loadError}
              onRetry={() => setRetryCount((c) => c + 1)}
            />
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-1 gap-3 lg:grid-cols-2">
            <SkeletonCard variant="compact" />
            <SkeletonCard variant="compact" />
          </div>
        )
      ) : (
        <>
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="mt-5 rounded-card border border-line bg-card p-5 shadow-[var(--shadow-card)]"
          >
            <label
              htmlFor="custom-topic"
              className="font-sans text-[13px] font-semibold text-ink"
            >
              Topik
            </label>
            <div className="mt-2 flex flex-col gap-2.5 sm:flex-row">
              <input
                id="custom-topic"
                type="text"
                value={subject}
                maxLength={CUSTOM_TOPIC_MAX_LENGTH + 20}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="mis. banjir Jakarta, IHSG, Timnas U-23"
                className="h-12 min-w-0 flex-1 rounded-card border border-line bg-paper px-4 text-[15px] text-ink placeholder:text-ink-soft/70 focus:border-accent focus:outline-none"
                aria-describedby="custom-topic-cost"
              />
              <button
                type="submit"
                disabled={submitting || block !== null}
                className="inline-flex h-12 items-center justify-center rounded-card bg-accent px-5 text-[15px] font-semibold text-white shadow-[var(--shadow-cta)] transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? "Mengirim…" : "Rangkum"}
              </button>
            </div>
            <p
              id="custom-topic-cost"
              className="mt-2 text-[13px] leading-5 text-ink-soft"
            >
              {block ?? formatCustomTopicCost(list.quotaCost, list.quota)}
            </p>
            {submitError ? (
              <p role="alert" className="mt-2 text-sm text-accent">
                {submitError}
              </p>
            ) : null}
          </form>

          <section className="mt-6" aria-labelledby="custom-digest-list">
            <h2
              id="custom-digest-list"
              className="font-display text-[20px] font-semibold leading-[28px] text-ink"
            >
              Permintaanmu
            </h2>
            {list.items.length === 0 ? (
              <div className="mt-3">
                <EmptyState
                  title="Belum ada Topik Kustom"
                  description="Topik yang kamu minta akan muncul di sini selama 30 hari."
                />
              </div>
            ) : (
              <ul className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
                {list.items.map((item) => (
                  <li key={item.id}>
                    <Link
                      href={`${PAGE_PATH}/${item.id}`}
                      className="group flex items-start justify-between gap-3 rounded-card border border-line bg-card p-4 shadow-[var(--shadow-card)] transition-colors hover:border-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-display text-[17px] font-semibold leading-6 text-ink">
                          {item.subject}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] uppercase tracking-[0.06em] text-ink-soft">
                          {formatWibShortDate(item.date)} ·{" "}
                          {formatWibTime(item.requestedAt)}
                          {item.status === "FAILED" ? null : (
                            <>
                              {" "}
                              ·{" "}
                              {formatCustomDigestExpiry(
                                item.expiresAt,
                                new Date(listReadAt),
                              )}
                            </>
                          )}
                        </p>
                        {item.status === "FAILED" ? (
                          <p className="mt-1.5 text-[13px] leading-5 text-ink-soft">
                            {describeCustomDigestFailure(item)}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <CustomDigestStatusPill digest={item} />
                        <ChevronRight
                          size={18}
                          strokeWidth={1.7}
                          aria-hidden="true"
                          className="text-ink-soft"
                        />
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
