"use client";

import Link from "next/link";
import type { StoryCard as StoryCardType } from "@/lib/api";
import { formatWibShortDate, formatWibTime } from "@/lib/wib";
import { BookmarkButton } from "./BookmarkButton";
import { SourceChip } from "./SourceChip";

interface StoryCardProps {
  story: StoryCardType;
  variant?: "featured" | "default" | "compact";
  showDate?: boolean;
  timestampLabel?: string;
  bookmarkPending?: boolean;
  onToggleBookmark: (story: StoryCardType) => void;
}

export function StoryCard({
  story,
  variant = "default",
  showDate = false,
  timestampLabel,
  bookmarkPending = false,
  onToggleBookmark,
}: StoryCardProps) {
  const paddingClass =
    variant === "featured"
      ? "p-[18px]"
      : variant === "compact"
        ? "p-3.5"
        : "p-4";

  const headlineClass =
    variant === "featured"
      ? "text-[24px] font-bold leading-[32px]"
      : variant === "compact"
        ? "text-[16px] font-semibold leading-[22px] line-clamp-3"
        : "text-[19px] font-bold leading-[26px]";

  const visibleSources = story.sourceNames.slice(0, 3);
  const extraSourceCount = Math.max(
    0,
    story.sourceCount - visibleSources.length,
  );
  const timeText = timestampLabel ?? formatWibTime(story.updatedAt);

  return (
    <article
      className={`group relative rounded-card border border-line bg-card shadow-[var(--shadow-card)] transition-colors hover:border-line-strong ${paddingClass}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-accent">
          <span className="truncate">{story.topic.name}</span>
          {showDate ? (
            <>
              <span aria-hidden="true" className="text-ink-soft">
                ·
              </span>
              <span className="text-ink-soft">
                {formatWibShortDate(story.digestDate)}
              </span>
            </>
          ) : null}
        </div>

        <BookmarkButton
          isBookmarked={story.isBookmarked}
          pending={bookmarkPending}
          onClick={() => onToggleBookmark(story)}
          className="relative z-10 -mr-2 -my-2 shrink-0"
        />
      </div>

      <h2
        className={`mt-1.5 text-left font-display text-ink tracking-[-0.015em] ${headlineClass}`}
      >
        <Link
          href={`/stories/${story.id}`}
          className="after:absolute after:inset-0 focus:outline-none group-hover:text-accent transition-colors"
        >
          {story.title}
        </Link>
      </h2>

      {variant !== "compact" ? (
        <p
          className={`mt-2 text-left text-[15px] leading-[23px] text-ink/90 ${
            variant === "featured" ? "line-clamp-4" : "line-clamp-3"
          }`}
        >
          {story.summary}
        </p>
      ) : null}

      {variant !== "compact" && story.continuesFrom !== null ? (
        <div className="mt-3 flex items-baseline gap-2 border-t border-line pt-2.5">
          <span className="shrink-0 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-accent">
            Lanjutan
          </span>
          <p className="min-w-0 truncate text-[14px] leading-[20px] text-ink-soft">
            {story.whatsNew ??
              `Kelanjutan dari ${formatWibShortDate(
                story.continuesFrom.digestDate,
                { includeYear: false },
              )}`}
          </p>
        </div>
      ) : null}

      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {visibleSources.map((name) => (
            <SourceChip key={name} name={name} />
          ))}
          {extraSourceCount > 0 ? (
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-ink-soft">
              +{extraSourceCount}
            </span>
          ) : null}
        </div>

        {timeText ? (
          <span className="font-mono text-[11px] font-normal uppercase tracking-[0.06em] text-ink-soft">
            {timeText}
          </span>
        ) : null}
      </div>
    </article>
  );
}
