"use client";

import Link from "next/link";
import { MessageSquare } from "lucide-react";
import type { StoryCard as StoryCardType } from "@/lib/api";
import {
  buildStoryChatUrl,
  formatPublisherSummary,
  resolveCardTopic,
  resolveStorylineUpdateText,
} from "@/lib/storyCard";
import { formatWibShortDate, formatWibTime } from "@/lib/wib";
import { AssessmentBadgeLink } from "@/components/story/AssessmentBadge";
import { BookmarkButton } from "./BookmarkButton";
import { SourceChip } from "./SourceChip";
import { StoryThumbnail } from "./StoryThumbnail";

interface StoryCardProps {
  story: StoryCardType;
  variant?: "featured" | "default" | "compact" | "lead" | "brief" | "grid";
  headingAs?: "h2" | "h3";
  showDate?: boolean;
  timestampLabel?: string;
  bookmarkPending?: boolean;
  priority?: boolean;
  onToggleBookmark: (story: StoryCardType) => void;
}

const CARD_SURFACE_CLASS =
  "group relative rounded-card border border-line bg-card shadow-[var(--shadow-card)] transition-[border-color,box-shadow,transform] duration-150 hover:border-line-strong hover:shadow-[var(--shadow-card-hover)] motion-safe:hover:-translate-y-0.5 focus-within:ring-2 focus-within:ring-accent focus-within:ring-offset-2 focus-within:ring-offset-paper";

const TANYA_AI_LINK_CLASS =
  "relative z-10 inline-flex min-h-10 items-center gap-1.5 rounded-full border border-accent/30 bg-paper px-3 py-1 font-sans text-[12.5px] font-semibold normal-case tracking-normal text-accent transition-colors hover:border-accent hover:bg-accent hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export function StoryCard({
  story,
  variant = "default",
  headingAs = "h2",
  showDate = false,
  timestampLabel,
  bookmarkPending = false,
  priority = false,
  onToggleBookmark,
}: StoryCardProps) {
  const HeadingTag = headingAs;
  const cardTopic = resolveCardTopic(story);
  const maxVisiblePublishers =
    variant === "brief" ? 1 : variant === "grid" ? 2 : 3;
  const publishers = formatPublisherSummary(
    story.sourceNames,
    story.sourceCount,
    maxVisiblePublishers,
  );
  const timeText = timestampLabel ?? formatWibTime(story.updatedAt);
  // Own line under the headline: the meta rows share width with the bookmark
  // and would squeeze the Topic label on narrow phones.
  const assessmentBadge = story.factCheckSummary ? (
    <div className="mt-2">
      <AssessmentBadgeLink
        storyId={story.id}
        summary={story.factCheckSummary}
      />
    </div>
  ) : null;
  const storylineUpdateText =
    variant !== "compact"
      ? resolveStorylineUpdateText(story.whatsNew, story.continuesFrom)
      : null;

  if (variant === "lead") {
    return (
      <article
        className={`${CARD_SURFACE_CLASS} flex h-full flex-col overflow-hidden`}
      >
        <div className="relative">
          <StoryThumbnail
            imageUrl={story.imageUrl}
            topicSlug={cardTopic.slug}
            topicName={cardTopic.name}
            aspectClass="aspect-[16/9]"
            priority={priority}
          />
          <div className="absolute top-2.5 right-2.5 z-10 flex h-11 w-11 items-center justify-center rounded-full border border-line bg-card/90 shadow-[var(--shadow-card)]">
            <BookmarkButton
              isBookmarked={story.isBookmarked}
              storyTitle={story.title}
              pending={bookmarkPending}
              onClick={() => onToggleBookmark(story)}
            />
          </div>
        </div>

        <div className="flex flex-1 flex-col p-5">
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em]">
            <span className="text-accent">{cardTopic.name}</span>
            {publishers.totalCount >= 2 ? (
              <>
                <span aria-hidden="true" className="text-ink-soft">
                  ·
                </span>
                <span className="text-ink-soft">
                  {publishers.totalCount} sumber
                </span>
              </>
            ) : null}
          </div>

          <HeadingTag className="mt-2 text-left font-display text-[24px] font-bold leading-[31px] tracking-[-0.02em] text-ink">
            <Link
              href={`/stories/${story.id}`}
              className="rounded-[4px] transition-colors after:absolute after:inset-0 group-hover:text-accent"
            >
              {story.title}
            </Link>
          </HeadingTag>

          {assessmentBadge}

          <p className="mt-2.5 line-clamp-2 text-left text-[15px] leading-[22px] text-ink/85">
            {story.summary}
          </p>

          {storylineUpdateText !== null ? (
            <div className="mt-3 flex items-baseline gap-2 border-l-2 border-accent pl-2.5">
              <span className="shrink-0 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-accent">
                Lanjutan
              </span>
              <p className="min-w-0 line-clamp-2 text-left text-[14px] leading-[20px] text-ink/85">
                {storylineUpdateText}
              </p>
            </div>
          ) : null}

          <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {publishers.visibleNames.map((name) => (
                <SourceChip key={name} name={name} />
              ))}
              {publishers.extraCount > 0 ? (
                <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-ink-soft">
                  +{publishers.extraCount}
                </span>
              ) : null}
            </div>

            <div className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.06em]">
              {timeText ? (
                <span className="text-ink-soft">{timeText}</span>
              ) : null}
              <Link
                href={buildStoryChatUrl(story.id)}
                className={TANYA_AI_LINK_CLASS}
              >
                <MessageSquare size={14} strokeWidth={1.8} aria-hidden="true" />
                <span>Tanya AI</span>
              </Link>
            </div>
          </div>
        </div>
      </article>
    );
  }

  if (variant === "brief") {
    return (
      <article
        className={`${CARD_SURFACE_CLASS} flex h-full items-stretch gap-3 p-3.5`}
      >
        <StoryThumbnail
          imageUrl={story.imageUrl}
          topicSlug={cardTopic.slug}
          topicName={cardTopic.name}
          aspectClass="w-[84px] h-[76px] lg:w-[96px] lg:h-[82px]"
          compact
          className="mt-0.5 shrink-0 self-start rounded-[8px]"
        />

        <div className="flex min-w-0 flex-1 flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-1">
              <div className="flex min-w-0 items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-accent">
                <span className="truncate">{cardTopic.name}</span>
              </div>
              <BookmarkButton
                isBookmarked={story.isBookmarked}
                storyTitle={story.title}
                pending={bookmarkPending}
                onClick={() => onToggleBookmark(story)}
                className="relative z-10 -my-2 -mr-2 shrink-0"
              />
            </div>

            <HeadingTag className="mt-1 line-clamp-3 text-left font-display text-[15.5px] font-semibold leading-[20.5px] tracking-[-0.015em] text-ink">
              <Link
                href={`/stories/${story.id}`}
                className="rounded-[4px] transition-colors after:absolute after:inset-0 group-hover:text-accent"
              >
                {story.title}
              </Link>
            </HeadingTag>

            {assessmentBadge}

            {storylineUpdateText !== null ? (
              <p className="mt-1.5 truncate border-l-2 border-accent pl-2 text-left text-[13.5px] leading-[18.5px] text-ink/85">
                <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-accent">
                  Lanjutan:{" "}
                </span>
                {storylineUpdateText}
              </p>
            ) : (
              <p className="mt-1.5 hidden text-left text-[14px] leading-[19px] text-ink/80 lg:line-clamp-2">
                {story.summary}
              </p>
            )}
          </div>

          <div className="mt-2 flex items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-[0.06em] text-ink-soft">
            <span className="truncate">{publishers.summaryText}</span>
            {timeText ? <span className="shrink-0">{timeText}</span> : null}
          </div>
        </div>
      </article>
    );
  }

  if (variant === "grid") {
    return (
      <article
        className={`${CARD_SURFACE_CLASS} flex h-full flex-col overflow-hidden`}
      >
        <div className="relative">
          <StoryThumbnail
            imageUrl={story.imageUrl}
            topicSlug={cardTopic.slug}
            topicName={cardTopic.name}
            aspectClass="aspect-[16/10]"
          />
          <div className="absolute top-2.5 right-2.5 z-10 flex h-11 w-11 items-center justify-center rounded-full border border-line bg-card/90 shadow-[var(--shadow-card)]">
            <BookmarkButton
              isBookmarked={story.isBookmarked}
              storyTitle={story.title}
              pending={bookmarkPending}
              onClick={() => onToggleBookmark(story)}
            />
          </div>
        </div>

        <div className="flex flex-1 flex-col p-4">
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em]">
            <span className="text-accent">{cardTopic.name}</span>
            {publishers.totalCount >= 2 ? (
              <>
                <span aria-hidden="true" className="text-ink-soft">
                  ·
                </span>
                <span className="text-ink-soft">
                  {publishers.totalCount} sumber
                </span>
              </>
            ) : null}
          </div>

          <HeadingTag className="mt-1.5 line-clamp-3 text-left font-display text-[17px] font-bold leading-[22.5px] tracking-[-0.015em] text-ink">
            <Link
              href={`/stories/${story.id}`}
              className="rounded-[4px] transition-colors after:absolute after:inset-0 group-hover:text-accent"
            >
              {story.title}
            </Link>
          </HeadingTag>

          {assessmentBadge}

          <p className="mt-1.5 line-clamp-3 text-left text-[14.5px] leading-[21.5px] text-ink/85">
            {story.summary}
          </p>

          {storylineUpdateText !== null ? (
            <div className="mt-2.5 flex items-baseline gap-2 border-l-2 border-accent pl-2.5">
              <span className="shrink-0 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-accent">
                Lanjutan
              </span>
              <p className="min-w-0 line-clamp-2 text-left text-[13.5px] leading-[19px] text-ink/85">
                {storylineUpdateText}
              </p>
            </div>
          ) : null}

          <div className="mt-auto pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
              <div className="flex min-w-0 flex-wrap items-center gap-1">
                {publishers.visibleNames.map((name) => (
                  <SourceChip key={name} name={name} />
                ))}
                {publishers.extraCount > 0 ? (
                  <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-ink-soft">
                    +{publishers.extraCount}
                  </span>
                ) : null}
              </div>

              <div className="flex shrink-0 items-center gap-2.5">
                {timeText ? (
                  <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-ink-soft">
                    {timeText}
                  </span>
                ) : null}
                <Link
                  href={buildStoryChatUrl(story.id)}
                  className={TANYA_AI_LINK_CLASS}
                >
                  <MessageSquare
                    size={13}
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <span>Tanya AI</span>
                </Link>
              </div>
            </div>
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
    <article className={`${CARD_SURFACE_CLASS} ${paddingClass}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-accent">
              <span className="truncate">{cardTopic.name}</span>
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
              storyTitle={story.title}
              pending={bookmarkPending}
              onClick={() => onToggleBookmark(story)}
              className="relative z-10 -mr-2 -my-2 shrink-0"
            />
          </div>

          <HeadingTag
            className={`mt-1.5 text-left font-display text-ink tracking-[-0.015em] ${headlineClass}`}
          >
            <Link
              href={`/stories/${story.id}`}
              className="rounded-[4px] transition-colors after:absolute after:inset-0 group-hover:text-accent"
            >
              {story.title}
            </Link>
          </HeadingTag>

          {assessmentBadge}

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
            topicSlug={cardTopic.slug}
            topicName={cardTopic.name}
            aspectClass="w-[76px] h-[76px]"
            compact
            className="mt-1 shrink-0 rounded-[8px]"
          />
        ) : null}
      </div>

      {variant !== "compact" && storylineUpdateText !== null ? (
        <div className="mt-3 flex items-baseline gap-2 border-t border-line pt-2.5">
          <span className="shrink-0 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-accent">
            Lanjutan
          </span>
          <p className="min-w-0 truncate text-[14px] leading-[20px] text-ink-soft">
            {storylineUpdateText}
          </p>
        </div>
      ) : null}

      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {publishers.visibleNames.map((name) => (
            <SourceChip key={name} name={name} />
          ))}
          {publishers.extraCount > 0 ? (
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-ink-soft">
              +{publishers.extraCount}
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
