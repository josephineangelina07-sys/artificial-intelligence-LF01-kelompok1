"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ChevronLeft } from "lucide-react";
import {
  ApiError,
  getCustomDigest,
  type CustomDigestDetail,
  type StoryCard as StoryCardType,
} from "@/lib/api";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  CUSTOM_DIGEST_POLL_INTERVAL_MS,
  describeCustomDigestFailure,
  isCustomDigestInProgress,
} from "@/lib/customDigest";
import { useBookmarkToggle } from "@/lib/useBookmarkToggle";
import { formatWibFullDate } from "@/lib/wib";
import { StoryCard } from "@/components/digest/StoryCard";
import {
  EmptyState,
  ErrorBanner,
  SkeletonCard,
} from "@/components/feedback/SystemStates";
import { CustomDigestStatusPill } from "./CustomDigestStatusPill";

export function CustomDigestDetailClient({ id }: { id: string }) {
  const { status, accessToken } = useAuth();
  const { pendingIds, bookmarkError, clearBookmarkError, toggleBookmark } =
    useBookmarkToggle();
  const [digest, setDigest] = useState<CustomDigestDetail | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const load = useCallback(async () => {
    if (!accessToken) return;
    try {
      setDigest(await getCustomDigest(id, accessToken));
      setError(null);
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 404) {
        setNotFound(true);
        return;
      }
      setError(
        err instanceof Error && err.message
          ? err.message
          : "Gagal memuat Topik Kustom.",
      );
    }
  }, [accessToken, id]);

  useEffect(() => {
    if (status !== "authenticated") return;
    // Deferred so no state is set synchronously inside the effect.
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [status, load, retryCount]);

  const inProgress = digest ? isCustomDigestInProgress(digest.status) : false;
  useEffect(() => {
    if (!inProgress) return;
    const timer = setInterval(
      () => void load(),
      CUSTOM_DIGEST_POLL_INTERVAL_MS,
    );
    return () => clearInterval(timer);
  }, [inProgress, load]);

  const handleToggleBookmark = useCallback(
    (story: StoryCardType) => {
      void toggleBookmark({
        storyId: story.id,
        isBookmarked: story.isBookmarked,
        onOptimistic: (nextValue) =>
          setDigest((prev) =>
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

  return (
    <div className="px-5 pt-5 lg:px-6 lg:pt-8">
      <Link
        href="/topik-kustom"
        className="inline-flex items-center gap-1 text-[13px] font-semibold text-ink-soft hover:text-ink"
      >
        <ChevronLeft size={16} strokeWidth={1.8} aria-hidden="true" />
        Topik Kustom
      </Link>

      {status === "guest" || notFound ? (
        <div className="mt-4">
          <EmptyState
            title="Topik Kustom tidak ditemukan"
            description="Mungkin sudah kedaluwarsa, atau milik akun lain."
            actionLabel="Kembali ke Topik Kustom"
            actionHref="/topik-kustom"
          />
        </div>
      ) : !digest ? (
        error ? (
          <div className="mt-4">
            <ErrorBanner
              message={error}
              onRetry={() => setRetryCount((c) => c + 1)}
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
              {digest.subject}
            </h1>
            <CustomDigestStatusPill digest={digest} />
          </div>
          <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.06em] text-ink-soft">
            {formatWibFullDate(digest.date)} · hanya terlihat olehmu
          </p>

          {bookmarkError ? (
            <div className="mt-4">
              <ErrorBanner
                message={bookmarkError}
                onRetry={clearBookmarkError}
              />
            </div>
          ) : null}

          <section className="mt-5">
            {inProgress ? (
              <p className="text-[15px] leading-[23px] text-ink-soft">
                NewsBit sedang mencari dan merangkum berita. Halaman ini
                diperbarui otomatis; kamu boleh meninggalkannya.
              </p>
            ) : digest.status === "FAILED" ? (
              <EmptyState
                title="Topik Kustom gagal"
                description={describeCustomDigestFailure(digest)}
                actionLabel="Coba topik lain"
                actionHref="/topik-kustom"
              />
            ) : (
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                {digest.stories.map((story) => (
                  <StoryCard
                    key={story.id}
                    story={story}
                    variant="compact"
                    bookmarkPending={pendingIds.has(story.id)}
                    onToggleBookmark={handleToggleBookmark}
                  />
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
