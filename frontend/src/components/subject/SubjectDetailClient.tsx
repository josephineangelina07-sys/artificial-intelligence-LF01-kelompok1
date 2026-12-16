"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, Loader2, RotateCw } from "lucide-react";
import {
  ApiError,
  getSubject,
  retrySubject,
  type StoryCard as StoryCardType,
  type SubjectDetail,
} from "@/lib/api";
import { useAuth } from "@/components/auth/AuthProvider";
import { broadcastQuota } from "@/lib/quotaSync";
import {
  SUBJECT_POLL_INTERVAL_MS,
  describeSubjectFailure,
  describeSubjectRequestError,
  formatSubjectLastUpdated,
  isSubjectStale,
  isSubjectTerminal,
  shouldPollSubject,
} from "@/lib/subject";
import { useBookmarkToggle } from "@/lib/useBookmarkToggle";
import { StoryCard } from "@/components/digest/StoryCard";
import {
  EmptyState,
  ErrorBanner,
  SkeletonCard,
} from "@/components/feedback/SystemStates";
import { SubjectStatusPill } from "./SubjectStatusPill";

const RETRY_PROMPT_REASON =
  "Masuk untuk meminta NewsBit mencari ulang berita subjek ini.";

export function SubjectDetailClient({ id }: { id: string }) {
  const { status, accessToken, runWithAuth } = useAuth();
  const { pendingIds, bookmarkError, clearBookmarkError, toggleBookmark } =
    useBookmarkToggle();
  const [detail, setDetail] = useState<SubjectDetail | null>(null);
  // When the Subject was last read, so the freshness checks use a stable time.
  const [readAt, setReadAt] = useState(0);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadCount, setReloadCount] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setDetail(await getSubject(id, accessToken));
      setReadAt(Date.now());
      setError(null);
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 404) {
        setNotFound(true);
        return;
      }
      setError(
        err instanceof Error && err.message
          ? err.message
          : "Gagal memuat subjek.",
      );
    }
  }, [accessToken, id]);

  useEffect(() => {
    // Wait for auth so a signed-in open is counted as one (and may refresh).
    if (status === "loading") return;
    // Deferred so no state is set synchronously inside the effect.
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [status, load, reloadCount]);

  const polling = detail ? shouldPollSubject(detail.subject) : false;
  useEffect(() => {
    if (!polling) return;
    const timer = setInterval(() => void load(), SUBJECT_POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [polling, load]);

  const handleToggleBookmark = useCallback(
    (story: StoryCardType) => {
      void toggleBookmark({
        storyId: story.id,
        isBookmarked: story.isBookmarked,
        onOptimistic: (nextValue) =>
          setDetail((prev) =>
            prev
              ? {
                  ...prev,
                  stories: prev.stories.map((s) =>
                    s.id === story.id ? { ...s, isBookmarked: nextValue } : s,
                  ),
                }
              : prev,
          ),
      });
    },
    [toggleBookmark],
  );

  async function handleRetry() {
    setRetrying(true);
    setRetryError(null);
    try {
      const res = await runWithAuth((token) => retrySubject(id, token), {
        promptReason: RETRY_PROMPT_REASON,
      });
      if (res) {
        broadcastQuota(res.quota);
        setDetail((prev) => (prev ? { ...prev, subject: res.subject } : prev));
      }
    } catch (err: unknown) {
      setRetryError(
        err instanceof ApiError
          ? describeSubjectRequestError(err)
          : "Permintaan gagal dikirim. Silakan coba lagi.",
      );
      if (err instanceof ApiError && err.code === "SUBJECT_NOT_FAILED") {
        void load();
      }
    } finally {
      setRetrying(false);
    }
  }

  const subject = detail?.subject ?? null;
  const stories = detail?.stories ?? [];
  const inProgress = subject ? !isSubjectTerminal(subject.status) : false;
  const stale =
    subject?.status === "READY" &&
    !subject.isRefreshing &&
    isSubjectStale(subject.lastCollectedAt, new Date(readAt));

  return (
    <div className="px-5 pt-5 lg:px-6 lg:pt-8">
      <Link
        href="/search"
        className="inline-flex items-center gap-1 text-[13px] font-semibold text-ink-soft hover:text-ink"
      >
        <ChevronLeft size={16} strokeWidth={1.8} aria-hidden="true" />
        Pencarian
      </Link>

      {notFound ? (
        <div className="mt-4">
          <EmptyState
            title="Subjek tidak ditemukan"
            description="Subjek yang lama tidak dibuka akan dihapus. Cari kata kuncinya lagi untuk membuatnya kembali."
            actionLabel="Ke Pencarian"
            actionHref="/search"
          />
        </div>
      ) : !subject ? (
        error ? (
          <div className="mt-4">
            <ErrorBanner
              message={error}
              onRetry={() => setReloadCount((c) => c + 1)}
            />
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2">
            <SkeletonCard variant="compact" />
            <SkeletonCard variant="compact" />
          </div>
        )
      ) : (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <h1 className="font-display text-[30px] font-bold leading-[38px] tracking-[-0.02em] text-ink">
              {subject.title}
            </h1>
            <SubjectStatusPill status={subject.status} />
          </div>
          <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.06em] text-ink-soft">
            Subjek publik ·{" "}
            {formatSubjectLastUpdated(
              subject.lastCollectedAt,
              new Date(readAt),
            )}
          </p>

          {subject.isRefreshing ? (
            <p
              role="status"
              className="mt-3 inline-flex items-center gap-2 text-[14px] leading-[21px] text-ink-soft"
            >
              <Loader2
                size={15}
                strokeWidth={1.8}
                aria-hidden="true"
                className="shrink-0 motion-safe:animate-spin"
              />
              Sedang mencari berita terbaru. Berita di bawah tetap bisa dibaca.
            </p>
          ) : stale ? (
            <p className="mt-3 text-[14px] leading-[21px] text-ink-soft">
              {status === "authenticated"
                ? "Berita di sini dikumpulkan lebih dari 6 jam lalu."
                : "Berita di sini dikumpulkan lebih dari 6 jam lalu. Masuk agar NewsBit memperbaruinya saat kamu membukanya."}
            </p>
          ) : null}

          {error ? (
            <div className="mt-4">
              <ErrorBanner
                message={error}
                onRetry={() => setReloadCount((c) => c + 1)}
              />
            </div>
          ) : null}

          {bookmarkError ? (
            <div className="mt-4">
              <ErrorBanner
                message={bookmarkError}
                onRetry={clearBookmarkError}
              />
            </div>
          ) : null}

          {inProgress ? (
            <p
              role="status"
              className="mt-5 text-[15px] leading-[23px] text-ink-soft"
            >
              NewsBit sedang mengumpulkan dan merangkum berita 48 jam terakhir.
              Halaman ini diperbarui otomatis; kamu boleh meninggalkannya.
            </p>
          ) : subject.status === "FAILED" ? (
            <div className="mt-5 rounded-card border border-line bg-card p-6 shadow-[var(--shadow-card)]">
              <h2 className="font-display text-lg font-semibold leading-6 text-ink">
                Pencarian berita gagal
              </h2>
              <p className="mt-1.5 text-[15px] leading-6 text-ink-soft">
                {describeSubjectFailure(subject.failureReason)} Kuota yang
                terpakai untuk percobaan ini dikembalikan.
              </p>
              <button
                type="button"
                onClick={() => void handleRetry()}
                disabled={retrying}
                className="mt-4 inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-line-strong bg-paper px-4 text-sm font-semibold text-ink transition-colors hover:border-ink disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RotateCw size={15} strokeWidth={1.7} aria-hidden="true" />
                <span>{retrying ? "Mengirim…" : "Coba lagi"}</span>
              </button>
              <p className="mt-2 text-[13px] leading-5 text-ink-soft">
                Mencoba lagi memakai kuota harianmu.
              </p>
              {retryError ? (
                <p role="alert" className="mt-2 text-sm text-accent">
                  {retryError}
                </p>
              ) : null}
            </div>
          ) : stories.length === 0 ? (
            <div className="mt-5">
              <EmptyState
                title="Belum ada berita"
                description="Subjek ini belum punya berita untuk ditampilkan."
              />
            </div>
          ) : null}

          {stories.length > 0 ? (
            <section
              aria-label={`Berita tentang ${subject.title}`}
              className="mt-5 grid grid-cols-1 gap-3 lg:grid-cols-2"
            >
              {stories.map((story) => (
                <StoryCard
                  key={story.id}
                  story={story}
                  variant="default"
                  headingAs="h3"
                  showDate
                  bookmarkPending={pendingIds.has(story.id)}
                  onToggleBookmark={handleToggleBookmark}
                />
              ))}
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
