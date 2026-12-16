"use client";

import { Bookmark } from "lucide-react";
import { getBookmarkAriaLabel } from "@/lib/storyCard";

interface BookmarkButtonProps {
  isBookmarked: boolean;
  storyTitle?: string;
  pending?: boolean;
  showLabel?: boolean;
  onClick: () => void;
  className?: string;
}

export function BookmarkButton({
  isBookmarked,
  storyTitle,
  pending = false,
  showLabel = false,
  onClick,
  className = "",
}: BookmarkButtonProps) {
  const label = isBookmarked ? "Tersimpan" : "Simpan";
  const ariaLabel = getBookmarkAriaLabel(isBookmarked, storyTitle);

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
      className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full transition-[background-color,border-color,color,transform] duration-150 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60 ${
        showLabel
          ? isBookmarked
            ? "border border-accent/35 bg-accent-soft px-4 text-sm font-semibold text-accent hover:border-accent"
            : "border border-line-strong bg-card px-4 text-sm font-semibold text-ink hover:border-obsidian"
          : isBookmarked
            ? "h-11 w-11 min-w-11 text-accent hover:bg-accent-soft/80"
            : "h-11 w-11 min-w-11 text-ink-soft hover:bg-black/6 hover:text-ink"
      } ${className}`}
    >
      <Bookmark
        size={19}
        strokeWidth={1.9}
        fill={isBookmarked ? "currentColor" : "none"}
        aria-hidden="true"
      />
      {showLabel ? <span>{label}</span> : null}
    </button>
  );
}
