"use client";

import Link from "next/link";
import { ArrowUpRight, MessageSquare } from "lucide-react";
import type { StoryCard as StoryCardType } from "@/lib/api";
import {
  buildStoryChatUrl,
  formatPublisherSummary,
  resolveCardTopic,
  resolveStorylineUpdateText,
} from "@/lib/storyCard";
import { getTopicTheme, type TopicTheme } from "@/lib/topicTheme";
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
  embedded?: boolean;
  className?: string;
  onToggleBookmark: (story: StoryCardType) => void;
}

const LEAD_AI_LINK_CLASS =
  "relative z-10 inline-flex min-h-10 items-center gap-1.5 rounded-full bg-accent px-4 py-1.5 font-sans text-[13px] font-semibold text-white shadow-[var(--shadow-cta)] transition-[opacity,transform] duration-150 hover:opacity-95 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

const GRID_AI_LINK_CLASS =
  "relative z-10 inline-flex min-h-10 items-center gap-1.5 rounded-full border border-accent/30 bg-white/95 px-3.5 py-1 font-sans text-[13px] font-semibold text-accent transition-[background-color,border-color,color,transform] duration-150 hover:border-accent hover:bg-accent hover:text-white active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

function TopicBadge({ name, theme }: { name: string; theme: TopicTheme }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold leading-none"
      style={{ backgroundColor: theme.badgeBg, color: theme.badgeText }}
    >
      <span
        aria-hidden="true"
        className="h-2 w-2 rounded-full"
        style={{ backgroundColor: theme.dot }}
      />
      <span>{name}</span>
    </span>
  );
}

export function StoryCard({
  story,
  variant = "default",
  headingAs = "h2",
  showDate = false,
  timestampLabel,
  bookmarkPending = false,
  priority = false,
  embedded = false,
  className = "",
  onToggleBookmark,
}: StoryCardProps) {
  const HeadingTag = headingAs;
  const cardTopic = resolveCardTopic(story);
  const theme = getTopicTheme(cardTopic.slug);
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
      <article className={`group relative h-full ${className}`}>
        <div
          className="tactile-card-surface relative flex h-full flex-col overflow-hidden rounded-hero border focus-within:ring-2 focus-within:ring-accent focus-within:ring-offset-2 focus-within:ring-offset-paper"
          style={{ backgroundColor: theme.surface, borderColor: theme.border }}
        >
          <div className="relative p-3.5 pb-0 lg:p-4 lg:pb-0">
            <StoryThumbnail
              imageUrl={story.imageUrl}
              topicSlug={cardTopic.slug}
              topicName={cardTopic.name}
              aspectClass="aspect-[16/9]"
              priority={priority}
              className="rounded-[20px]"
            />
            <div className="absolute top-6 right-6 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white/95 shadow-[var(--shadow-card)]">
              <BookmarkButton
                isBookmarked={story.isBookmarked}
                storyTitle={story.title}
                pending={bookmarkPending}
                onClick={() => onToggleBookmark(story)}
              />
            </div>
          </div>

          <div className="flex flex-1 flex-col p-5 pt-4 lg:p-7 lg:pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <TopicBadge name={cardTopic.name} theme={theme} />
                {publishers.totalCount >= 2 ? (
                  <span
                    className="inline-flex items-center rounded-full bg-white/85 px-2.5 py-1 font-mono text-xs font-medium leading-none"
                    style={{ color: theme.badgeText }}
                  >
                    {publishers.totalCount} media
                  </span>
                ) : null}
              </div>

              {timeText ? (
                <span
                  className="font-mono text-xs font-medium"
                  style={{ color: theme.mutedText }}
                >
                  {timeText}
                </span>
              ) : null}
            </div>

            <HeadingTag className="mt-3.5 text-left font-display text-[26px] font-extrabold leading-[1.14] tracking-[-0.03em] text-ink text-balance lg:text-[32px] xl:text-[36px]">
              <Link
                href={`/stories/${story.id}`}
                className="rounded-[6px] transition-colors after:absolute after:inset-0 group-hover:text-accent"
              >
                {story.title}
              </Link>
            </HeadingTag>

            {assessmentBadge}

            <p className="mt-3 line-clamp-3 max-w-[66ch] text-left text-[15.5px] leading-[1.58] text-ink/85 lg:text-[16.5px] lg:leading-[1.6]">
              {story.summary}
            </p>

            {storylineUpdateText !== null ? (
              <div className="mt-4 flex items-start gap-2.5 rounded-[16px] border border-accent/25 bg-white/85 px-3.5 py-2.5">
                <span className="mt-0.5 shrink-0 rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-semibold leading-none text-accent">
                  Lanjutan
                </span>
                <p className="min-w-0 line-clamp-2 text-left text-[13.5px] leading-[20px] text-ink">
                  {storylineUpdateText}
                </p>
              </div>
            ) : null}

            <div className="mt-auto pt-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-black/10 pt-4">
                <div className="flex flex-wrap items-center gap-1.5">
                  {publishers.visibleNames.map((name) => (
                    <SourceChip key={name} name={name} variant="onPastel" />
                  ))}
                  {publishers.extraCount > 0 ? (
                    <span
                      className="font-mono text-xs font-semibold"
                      style={{ color: theme.mutedText }}
                    >
                      +{publishers.extraCount}
                    </span>
                  ) : null}
                </div>

                <Link
                  href={buildStoryChatUrl(story.id)}
                  className={LEAD_AI_LINK_CLASS}
                >
                  <MessageSquare
                    size={15}
                    strokeWidth={2}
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

  if (variant === "brief") {
    if (embedded) {
      return (
        <article
          className={`group relative flex flex-1 items-stretch gap-4 px-5 py-4 transition-colors duration-150 hover:bg-paper/65 focus-within:bg-paper/65 lg:px-6 lg:py-4.5 ${className}`}
        >
          <StoryThumbnail
            imageUrl={story.imageUrl}
            topicSlug={cardTopic.slug}
            topicName={cardTopic.name}
            aspectClass="w-[88px] h-[82px] lg:w-[114px] lg:h-[96px]"
            compact
            className="mt-0.5 shrink-0 self-start rounded-[14px]"
          />

          <div className="flex min-w-0 flex-1 flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2">
                <TopicBadge name={cardTopic.name} theme={theme} />
                <BookmarkButton
                  isBookmarked={story.isBookmarked}
                  storyTitle={story.title}
                  pending={bookmarkPending}
                  onClick={() => onToggleBookmark(story)}
                  className="relative z-10 -my-2 -mr-2 shrink-0"
                />
              </div>

              <HeadingTag className="mt-2 line-clamp-3 text-left font-display text-[16.5px] font-bold leading-[1.26] tracking-[-0.02em] text-ink lg:text-[17.5px]">
                <Link
                  href={`/stories/${story.id}`}
                  className="rounded-[4px] transition-colors after:absolute after:inset-0 group-hover:text-accent"
                >
                  {story.title}
                </Link>
              </HeadingTag>

              {assessmentBadge}

              {storylineUpdateText !== null ? (
                <p className="mt-1.5 truncate text-left text-[13.5px] leading-[19px] text-ink-soft">
                  <span className="font-semibold text-accent">Lanjutan: </span>
                  {storylineUpdateText}
                </p>
              ) : (
                <p className="mt-1.5 hidden line-clamp-2 text-left text-[13.5px] leading-[19.5px] text-ink-soft lg:block">
                  {story.summary}
                </p>
              )}
            </div>

            <div className="mt-2.5 flex items-center justify-between gap-2 font-mono text-xs text-ink-soft">
              <span className="truncate">{publishers.summaryText}</span>
              <span className="inline-flex shrink-0 items-center gap-1">
                {timeText ? <span>{timeText}</span> : null}
                <ArrowUpRight
                  size={14}
                  strokeWidth={2}
                  aria-hidden="true"
                  className="text-ink-soft opacity-0 transition-[opacity,transform] duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-accent group-hover:opacity-100"
                />
              </span>
            </div>
          </div>
        </article>
      );
    }

    return (
      <article className={`group relative ${className}`}>
        <div className="tactile-card-surface relative flex items-stretch gap-3.5 rounded-[22px] border border-line bg-card p-4 hover:border-line-strong focus-within:ring-2 focus-within:ring-accent focus-within:ring-offset-2 focus-within:ring-offset-paper">
          <StoryThumbnail
            imageUrl={story.imageUrl}
            topicSlug={cardTopic.slug}
            topicName={cardTopic.name}
            aspectClass="w-[84px] h-[78px] lg:w-[112px] lg:h-[96px]"
            compact
            className="mt-0.5 shrink-0 self-start rounded-[14px]"
          />

          <div className="flex min-w-0 flex-1 flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-1.5">
                <TopicBadge name={cardTopic.name} theme={theme} />
                <BookmarkButton
                  isBookmarked={story.isBookmarked}
                  storyTitle={story.title}
                  pending={bookmarkPending}
                  onClick={() => onToggleBookmark(story)}
                  className="relative z-10 -my-2 -mr-2 shrink-0"
                />
              </div>

              <HeadingTag className="mt-1.5 line-clamp-3 text-left font-display text-[16px] font-bold leading-[1.28] tracking-[-0.015em] text-ink lg:text-[17px]">
                <Link
                  href={`/stories/${story.id}`}
                  className="rounded-[4px] transition-colors after:absolute after:inset-0 group-hover:text-accent"
                >
                  {story.title}
                </Link>
              </HeadingTag>

              {assessmentBadge}

              {storylineUpdateText !== null ? (
                <p className="mt-1.5 truncate text-left text-[13px] leading-[18px] text-ink-soft">
                  <span className="font-semibold text-accent">Lanjutan: </span>
                  {storylineUpdateText}
                </p>
              ) : (
                <p className="mt-1.5 hidden line-clamp-2 text-left text-[13.5px] leading-[19.5px] text-ink-soft lg:block">
                  {story.summary}
                </p>
              )}
            </div>

            <div className="mt-2.5 flex items-center justify-between gap-2 font-mono text-xs text-ink-soft">
              <span className="truncate">{publishers.summaryText}</span>
              {timeText ? <span className="shrink-0">{timeText}</span> : null}
            </div>
          </div>
        </div>
      </article>
    );
  }

  if (variant === "grid") {
    return (
      <article className={`group relative h-full ${className}`}>
        <div
          className="tactile-card-surface relative flex h-full flex-col overflow-hidden rounded-card border focus-within:ring-2 focus-within:ring-accent focus-within:ring-offset-2 focus-within:ring-offset-paper"
          style={{ backgroundColor: theme.surface, borderColor: theme.border }}
        >
          <div className="relative p-3 pb-0">
            <StoryThumbnail
              imageUrl={story.imageUrl}
              topicSlug={cardTopic.slug}
              topicName={cardTopic.name}
              aspectClass="aspect-[16/10]"
              className="rounded-[18px]"
            />
            <div className="absolute top-5 right-5 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white/95 shadow-[var(--shadow-card)]">
              <BookmarkButton
                isBookmarked={story.isBookmarked}
                storyTitle={story.title}
                pending={bookmarkPending}
                onClick={() => onToggleBookmark(story)}
              />
            </div>
          </div>

          <div className="flex flex-1 flex-col p-5 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <TopicBadge name={cardTopic.name} theme={theme} />
                {publishers.totalCount >= 2 ? (
                  <span
                    className="inline-flex items-center rounded-full bg-white/85 px-2.5 py-1 font-mono text-xs font-medium leading-none"
                    style={{ color: theme.badgeText }}
                  >
                    {publishers.totalCount} media
                  </span>
                ) : null}
              </div>

              {timeText ? (
                <span
                  className="font-mono text-xs font-medium"
                  style={{ color: theme.mutedText }}
                >
                  {timeText}
                </span>
              ) : null}
            </div>

            <HeadingTag className="mt-3 line-clamp-3 text-left font-display text-[19px] font-extrabold leading-[1.22] tracking-[-0.025em] text-ink lg:text-[21px]">
              <Link
                href={`/stories/${story.id}`}
                className="rounded-[4px] transition-colors after:absolute after:inset-0 group-hover:text-accent"
              >
                {story.title}
              </Link>
            </HeadingTag>

            {assessmentBadge}

            <p className="mt-2 line-clamp-3 text-left text-[14.5px] leading-[1.52] text-ink/85">
              {story.summary}
            </p>

            {storylineUpdateText !== null ? (
              <div className="mt-3 flex items-start gap-2 rounded-[14px] border border-accent/25 bg-white/85 px-3 py-2">
                <span className="mt-0.5 shrink-0 rounded-full bg-accent-soft px-2 py-0.5 text-xs font-semibold leading-none text-accent">
                  Lanjutan
                </span>
                <p className="min-w-0 line-clamp-2 text-left text-[13px] leading-[18.5px] text-ink">
                  {storylineUpdateText}
                </p>
              </div>
            ) : null}

            <div className="mt-auto pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/10 pt-3.5">
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  {publishers.visibleNames.map((name) => (
                    <SourceChip key={name} name={name} variant="onPastel" />
                  ))}
                  {publishers.extraCount > 0 ? (
                    <span
                      className="font-mono text-xs font-semibold"
                      style={{ color: theme.mutedText }}
                    >
                      +{publishers.extraCount}
                    </span>
                  ) : null}
                </div>

                <Link
                  href={buildStoryChatUrl(story.id)}
                  className={GRID_AI_LINK_CLASS}
                >
                  <MessageSquare
                    size={14}
                    strokeWidth={1.9}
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

  const isCompact = variant === "compact";
  const paddingClass =
    variant === "featured" ? "p-5" : isCompact ? "p-4.5" : "p-5 lg:p-6";
  const headlineClass =
    variant === "featured"
      ? "text-[24px] font-extrabold leading-[1.2] tracking-[-0.025em]"
      : isCompact
        ? "text-[17px] font-bold leading-[1.28] tracking-[-0.02em] line-clamp-3"
        : "text-[20px] font-extrabold leading-[1.24] tracking-[-0.02em]";

  if (isCompact) {
    return (
      <article
        className={`group relative rounded-[24px] border transition-[transform,box-shadow,border-color] duration-300 ease-[var(--ease-expo-out)] hover:shadow-[var(--shadow-card-hover)] focus-within:ring-2 focus-within:ring-accent focus-within:ring-offset-2 focus-within:ring-offset-paper ${paddingClass} ${className}`}
        style={{ backgroundColor: theme.surface, borderColor: theme.border }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <TopicBadge name={cardTopic.name} theme={theme} />
                {showDate ? (
                  <span
                    className="font-mono text-xs font-medium"
                    style={{ color: theme.mutedText }}
                  >
                    {formatWibShortDate(story.digestDate)}
                  </span>
                ) : null}
              </div>

              <BookmarkButton
                isBookmarked={story.isBookmarked}
                storyTitle={story.title}
                pending={bookmarkPending}
                onClick={() => onToggleBookmark(story)}
                className="relative z-10 -mr-1.5 -my-1.5 shrink-0 bg-white/85 hover:bg-white"
              />
            </div>

            <HeadingTag
              className={`mt-2.5 text-left font-display text-ink ${headlineClass}`}
            >
              <Link
                href={`/stories/${story.id}`}
                className="rounded-[4px] transition-colors after:absolute after:inset-0 group-hover:text-accent"
              >
                {story.title}
              </Link>
            </HeadingTag>

            {assessmentBadge}
          </div>

          {story.imageUrl ? (
            <StoryThumbnail
              imageUrl={story.imageUrl}
              topicSlug={cardTopic.slug}
              topicName={cardTopic.name}
              aspectClass="w-[76px] h-[76px]"
              compact
              className="mt-1 shrink-0 rounded-[14px]"
            />
          ) : null}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-black/10 pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {publishers.visibleNames.map((name) => (
              <SourceChip key={name} name={name} variant="onPastel" />
            ))}
            {publishers.extraCount > 0 ? (
              <span
                className="font-mono text-xs font-semibold"
                style={{ color: theme.mutedText }}
              >
                +{publishers.extraCount}
              </span>
            ) : null}
          </div>

          {timeText ? (
            <span
              className="font-mono text-xs font-medium"
              style={{ color: theme.mutedText }}
            >
              {timeText}
            </span>
          ) : null}
        </div>
      </article>
    );
  }

  return (
    <article className={`group relative h-full ${className}`}>
      <div
        className={`tactile-card-surface relative flex h-full flex-col rounded-card border border-line bg-card hover:border-line-strong focus-within:ring-2 focus-within:ring-accent focus-within:ring-offset-2 focus-within:ring-offset-paper ${paddingClass}`}
      >
        <div className="flex items-start justify-between gap-3.5">
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <TopicBadge name={cardTopic.name} theme={theme} />
                {showDate ? (
                  <span className="font-mono text-xs font-medium text-ink-soft">
                    {formatWibShortDate(story.digestDate)}
                  </span>
                ) : null}
              </div>

              <BookmarkButton
                isBookmarked={story.isBookmarked}
                storyTitle={story.title}
                pending={bookmarkPending}
                onClick={() => onToggleBookmark(story)}
                className="relative z-10 -mr-1.5 -my-1.5 shrink-0"
              />
            </div>

            <HeadingTag
              className={`mt-2.5 text-left font-display text-ink ${headlineClass}`}
            >
              <Link
                href={`/stories/${story.id}`}
                className="rounded-[4px] transition-colors after:absolute after:inset-0 group-hover:text-accent"
              >
                {story.title}
              </Link>
            </HeadingTag>

            {assessmentBadge}

            <p
              className={`mt-2 text-left text-[15px] leading-[1.55] text-ink/85 ${
                variant === "featured" ? "line-clamp-4" : "line-clamp-3"
              }`}
            >
              {story.summary}
            </p>
          </div>

          {story.imageUrl ? (
            <StoryThumbnail
              imageUrl={story.imageUrl}
              topicSlug={cardTopic.slug}
              topicName={cardTopic.name}
              aspectClass="w-[82px] h-[82px] lg:w-[104px] lg:h-[104px]"
              compact
              className="mt-1 shrink-0 rounded-[16px]"
            />
          ) : null}
        </div>

        {storylineUpdateText !== null ? (
          <div className="mt-3.5 flex items-start gap-2 rounded-[14px] border border-accent/25 bg-accent-soft/60 px-3 py-2">
            <span className="mt-0.5 shrink-0 rounded-full bg-accent-soft px-2 py-0.5 text-xs font-semibold leading-none text-accent">
              Lanjutan
            </span>
            <p className="min-w-0 truncate text-[13.5px] leading-[20px] text-ink">
              {storylineUpdateText}
            </p>
          </div>
        ) : null}

        <div className="mt-auto pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {publishers.visibleNames.map((name) => (
                <SourceChip key={name} name={name} variant="default" />
              ))}
              {publishers.extraCount > 0 ? (
                <span className="font-mono text-xs font-medium text-ink-soft">
                  +{publishers.extraCount}
                </span>
              ) : null}
            </div>

            {timeText ? (
              <span className="font-mono text-xs text-ink-soft">
                {timeText}
              </span>
            ) : null}
          </div>
        </div>
      </div>
    </article>
  );
}
