"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { StoryCard as StoryCardType } from "@/lib/api";
import { formatWibShortDate, formatWibTime } from "@/lib/wib";
import { BookmarkButton } from "./BookmarkButton";
import { SourceChip } from "./SourceChip";
import { StoryThumbnail } from "./StoryThumbnail";

interface StoryCardProps {
  story: StoryCardType;
  variant?: "featured" | "default" | "compact" | "lead" | "brief" | "grid";
  showDate?: boolean;
  timestampLabel?: string;
  bookmarkPending?: boolean;
  priority?: boolean;
  onToggleBookmark: (story: StoryCardType) => void;
}

export function StoryCard({
  story,
  variant = "default",
  showDate = false,
  timestampLabel,
  bookmarkPending = false,
  priority = false,
  onToggleBookmark,
}: StoryCardProps) {
  const visibleSources = story.sourceNames.slice(0, 3);
  const extraSourceCount = Math.max(
    0,
    story.sourceCount - visibleSources.length,
  );
  const timeText = timestampLabel ?? formatWibTime(story.updatedAt);

  if (variant === "lead") {
    return (
      <article className="group relative flex h-full flex-col overflow-hidden rounded-card border border-line bg-card transition-colors hover:border-line-strong">
        <div className="relative">
          <StoryThumbnail
            imageUrl={story.imageUrl}
            topicSlug={story.topic.slug}
            topicName={story.topic.name}
            aspectClass="aspect-[16/9]"
            priority={priority}
          />
          <div className="pointer-events-none absolute top-3 left-3 flex items-center gap-1.5">
            <span className="rounded-[6px] bg-ink/85 px-2 py-1 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-card">
              {story.sourceCount} Sumber · Sintesis AI
            </span>
          </div>
          <div className="absolute top-2.5 right-2.5 z-10 flex h-10 w-10 items-center justify-center rounded-full border border-line bg-card/90">
            <BookmarkButton
              isBookmarked={story.isBookmarked}
              pending={bookmarkPending}
              onClick={() => onToggleBookmark(story)}
            />
          </div>
        </div>

        <div className="flex flex-1 flex-col p-5">
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-[0.06em]">
            <span className="text-accent">{story.topic.name}</span>
            {story.continuesFrom !== null ? (
              <span className="rounded-[4px] bg-bubble-agent px-1.5 py-0.5 text-ink-soft">
                Lanjutan
              </span>
            ) : null}
          </div>

          <h2 className="mt-2 text-left font-display text-[24px] font-bold leading-[31px] tracking-[-0.02em] text-ink">
            <Link
              href={`/stories/${story.id}`}
              className="after:absolute after:inset-0 focus:outline-none group-hover:text-accent transition-colors"
            >
              {story.title}
            </Link>
          </h2>

          <p className="mt-2.5 line-clamp-2 text-left text-[15px] leading-[22px] text-ink/85">
            {story.summary}
          </p>

          <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3.5">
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

            <div className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.06em]">
              {timeText ? (
                <span className="text-ink-soft">{timeText}</span>
              ) : null}
              <span className="inline-flex items-center gap-1 font-medium text-accent">
                <span>Baca & Tanya AI</span>
                <ArrowRight size={13} strokeWidth={2} aria-hidden="true" />
              </span>
            </div>
          </div>
        </div>
      </article>
    );
  }

  if (variant === "brief") {
    return (
      <article className="group relative flex items-stretch gap-3 rounded-card border border-line bg-card p-3 transition-colors hover:border-line-strong">
        <StoryThumbnail
          imageUrl={story.imageUrl}
          topicSlug={story.topic.slug}
          topicName={story.topic.name}
          aspectClass="w-[88px] h-[78px] lg:w-[104px] lg:h-[84px]"
          compact
          className="shrink-0 self-center rounded-[8px]"
        />

        <div className="flex min-w-0 flex-1 flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-1">
              <div className="flex min-w-0 items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-accent">
                <span className="truncate">{story.topic.name}</span>
                {story.continuesFrom !== null ? (
                  <span className="shrink-0 text-ink-soft">· Lanjutan</span>
                ) : null}
              </div>
              <BookmarkButton
                isBookmarked={story.isBookmarked}
                pending={bookmarkPending}
                onClick={() => onToggleBookmark(story)}
                className="relative z-10 -my-2 -mr-2 shrink-0"
              />
            </div>

            <h2 className="mt-1 line-clamp-2 text-left font-display text-[15.5px] font-semibold leading-[20.5px] tracking-[-0.015em] text-ink">
              <Link
                href={`/stories/${story.id}`}
                className="after:absolute after:inset-0 focus:outline-none group-hover:text-accent transition-colors"
              >
                {story.title}
              </Link>
            </h2>
          </div>

          <div className="mt-1.5 flex items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-[0.06em] text-ink-soft">
            <span className="truncate">
              {story.sourceNames[0] ?? "NewsBit"}
              {story.sourceCount > 1 ? ` +${story.sourceCount - 1}` : ""}
            </span>
            {timeText ? <span className="shrink-0">{timeText}</span> : null}
          </div>
        </div>
      </article>
    );
  }

  if (variant === "grid") {
    const gridSources = story.sourceNames.slice(0, 2);
    const gridExtra = Math.max(0, story.sourceCount - gridSources.length);

    return (
      <article className="group relative flex h-full flex-col overflow-hidden rounded-card border border-line bg-card transition-colors hover:border-line-strong">
        <div className="relative">
          <StoryThumbnail
            imageUrl={story.imageUrl}
            topicSlug={story.topic.slug}
            topicName={story.topic.name}
            aspectClass="aspect-[16/10]"
          />
          <div className="absolute top-2 right-2 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-line bg-card/90">
            <BookmarkButton
              isBookmarked={story.isBookmarked}
              pending={bookmarkPending}
              onClick={() => onToggleBookmark(story)}
            />
          </div>
        </div>

        <div className="flex flex-1 flex-col p-3.5">
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em]">
            <span className="text-accent">{story.topic.name}</span>
            {story.continuesFrom !== null ? (
              <span className="text-ink-soft">· Lanjutan</span>
            ) : null}
          </div>

          <h2 className="mt-1.5 line-clamp-2 text-left font-display text-[17px] font-bold leading-[22.5px] tracking-[-0.015em] text-ink">
            <Link
              href={`/stories/${story.id}`}
              className="after:absolute after:inset-0 focus:outline-none group-hover:text-accent transition-colors"
            >
              {story.title}
            </Link>
          </h2>

          <p className="mt-1.5 line-clamp-2 text-left text-[14px] leading-[20px] text-ink-soft">
            {story.summary}
          </p>

          <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5">
            <div className="flex flex-wrap items-center gap-1">
              {gridSources.map((name) => (
                <SourceChip key={name} name={name} />
              ))}
              {gridExtra > 0 ? (
                <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-ink-soft">
                  +{gridExtra}
                </span>
              ) : null}
            </div>
            {timeText ? (
              <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-ink-soft">
                {timeText}
              </span>
            ) : null}
          </div>
        </div>
      </article>
    );
  }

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

  return (
    <article
      className={`group relative rounded-card border border-line bg-card transition-colors hover:border-line-strong ${paddingClass}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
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
        </div>

        {story.imageUrl ? (
          <StoryThumbnail
            imageUrl={story.imageUrl}
            topicSlug={story.topic.slug}
            topicName={story.topic.name}
            aspectClass="w-[76px] h-[76px]"
            compact
            className="mt-1 shrink-0 rounded-[8px]"
          />
        ) : null}
      </div>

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
