"use client";

import { Bookmark } from "lucide-react";

interface BookmarkButtonProps {
  isBookmarked: boolean;
  pending?: boolean;
  showLabel?: boolean;
  onClick: () => void;
  className?: string;
}

export function BookmarkButton({
  isBookmarked,
  pending = false,
  showLabel = false,
  onClick,
  className = "",
}: BookmarkButtonProps) {
  const label = isBookmarked ? "Tersimpan" : "Simpan";
  const ariaLabel = isBookmarked
    ? "Hapus dari berita tersimpan"
    : "Simpan berita";

  return (
    <button
      type="button"
      disabled={pending}
      aria-pressed={isBookmarked}
      aria-label={ariaLabel}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full transition-colors disabled:opacity-60 ${
        showLabel
          ? "border border-line-strong bg-card px-3.5 text-sm font-semibold"
          : "min-w-11 hover:bg-bubble-agent/70"
      } ${
        isBookmarked ? "text-accent" : "text-ink-soft hover:text-ink"
      } ${className}`}
    >
      <Bookmark
        size={20}
        strokeWidth={1.7}
        fill={isBookmarked ? "currentColor" : "none"}
        aria-hidden="true"
      />
      {showLabel ? <span>{label}</span> : null}
    </button>
  );
}
