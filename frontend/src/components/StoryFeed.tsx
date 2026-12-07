"use client";

import type { ReactNode } from "react";
import type { DigestResponse } from "@/lib/api";
import { describeError } from "@/lib/errors";
import { formatShortDate } from "@/lib/format";
import { useBookmarkToggle } from "@/lib/useBookmarkToggle";
import { FeedSkeleton, primaryButton, StateCard } from "./AppShell";
import { StoryCard } from "./StoryCard";

/** Digest results with loading, error, empty and pagination states. */
export function StoryFeed({
  digest,
  loading,
  error,
  onRetry,
  requestedDate,
  page,
  onPageChange,
  empty,
}: {
  digest: DigestResponse | undefined;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  /** The date the reader picked, to say when the API fell back to another. */
  requestedDate: string;
  page: number;
  onPageChange: (page: number) => void;
  empty: ReactNode;
}) {
  const { isBookmarked, toggle } = useBookmarkToggle();

  if (loading) {
    return <FeedSkeleton />;
  }
  if (error) {
    return (
      <StateCard
        label="Galat koneksi"
        tone="accent"
        action={
          <button type="button" onClick={onRetry} className={primaryButton}>
            Coba lagi
          </button>
        }
      >
        Rangkuman harian gagal dimuat. {describeError(error)}
      </StateCard>
    );
  }
  if (!digest || digest.items.length === 0) {
    return <>{empty}</>;
  }

  const { pagination } = digest;
  return (
    <div className="flex flex-col gap-4">
      {digest.digestDate && digest.digestDate !== requestedDate && (
        <p className="font-meta text-[11px] leading-[16px] uppercase tracking-[0.06em] text-ink-soft">
          Menampilkan edisi {formatShortDate(digest.digestDate)}
        </p>
      )}
      {digest.items.map((story, i) => (
        <StoryCard
          key={story.id}
          story={story}
          featured={i === 0 && page === 1}
          pinned={isBookmarked(story)}
          onTogglePin={() => void toggle(story)}
        />
      ))}
      {pagination.totalPages > 1 && (
        <nav
          aria-label="Halaman"
          className="flex items-center justify-between gap-2 pt-1"
        >
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            className="h-10 px-4 rounded-full border border-line-strong bg-card font-button text-[13px] font-semibold text-ink press-btn disabled:opacity-40"
          >
            Sebelumnya
          </button>
          <span className="font-meta text-[11px] text-ink-soft tabular-nums">
            {page}/{pagination.totalPages}
          </span>
          <button
            type="button"
            disabled={page >= pagination.totalPages}
            onClick={() => onPageChange(page + 1)}
            className="h-10 px-4 rounded-full border border-line-strong bg-card font-button text-[13px] font-semibold text-ink press-btn disabled:opacity-40"
          >
            Berikutnya
          </button>
        </nav>
      )}
    </div>
  );
}
