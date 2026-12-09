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
      className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60 ${
        showLabel
          ? "border border-line-strong bg-card px-3.5 text-sm font-semibold"
          : "h-11 w-11 min-w-11 hover:bg-bubble-agent/70"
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
