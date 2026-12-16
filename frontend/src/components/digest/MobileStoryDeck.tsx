"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, MessageSquare } from "lucide-react";
import type { StoryCard as StoryCardType } from "@/lib/api";
import {
  buildStoryChatUrl,
  formatPublisherSummary,
  resolveStorylineUpdateText,
  resolveCardTopic,
} from "@/lib/storyCard";
import { getTopicTheme } from "@/lib/topicTheme";
import { formatWibTime } from "@/lib/wib";
import { AssessmentBadgeLink } from "@/components/story/AssessmentBadge";
import { BookmarkButton } from "./BookmarkButton";
import { SourceChip } from "./SourceChip";
import { StoryThumbnail } from "./StoryThumbnail";

interface MobileStoryDeckProps {
  stories: StoryCardType[];
  pendingIds: Set<string>;
  onToggleBookmark: (story: StoryCardType) => void;
}

export function MobileStoryDeck({
  stories,
  pendingIds,
  onToggleBookmark,
}: MobileStoryDeckProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const clampedIndex = Math.min(activeIndex, Math.max(0, stories.length - 1));
  const storyIdsKey = stories.map((story) => story.id).join(",");

  useEffect(() => {
    const track = trackRef.current;
    if (
      !track ||
      stories.length <= 1 ||
      typeof IntersectionObserver === "undefined"
    ) {
      return;
    }

    const ratios = new Map<number, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const rawIndex = entry.target.getAttribute("data-slide-index");
          const idx = rawIndex !== null ? Number(rawIndex) : NaN;
          if (!Number.isInteger(idx)) {
            continue;
          }
          if (entry.isIntersecting) {
            ratios.set(idx, entry.intersectionRatio);
          } else {
            ratios.delete(idx);
          }
        }

        let bestIdx = -1;
        let bestRatio = 0.55;
        for (const [idx, ratio] of ratios) {
          if (ratio >= bestRatio) {
            bestRatio = ratio;
            bestIdx = idx;
          }
        }
        if (bestIdx >= 0) {
          setActiveIndex(bestIdx);
        }
      },
      {
        root: track,
        threshold: [0.55, 0.75],
      },
    );

    const slides = Array.from(track.children);
    for (const slide of slides) {
      observer.observe(slide);
    }

    return () => {
      observer.disconnect();
    };
  }, [stories.length, storyIdsKey]);

  const scrollToIndex = useCallback((idx: number) => {
    const track = trackRef.current;
    if (!track) {
      return;
    }
    const target = track.children[idx] as HTMLElement | undefined;
    if (!target) {
      return;
    }
    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    target.scrollIntoView({
      behavior: prefersReducedMotion ? "auto" : "smooth",
      inline: "center",
      block: "nearest",
    });
    setActiveIndex(idx);
  }, []);

  if (stories.length === 0) {
    return null;
  }

  const isSingle = stories.length === 1;

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label="Sorotan berita hari ini"
      className="lg:hidden"
    >
      <div
        ref={trackRef}
        className={`no-scrollbar -mx-5 flex gap-3.5 overflow-x-auto px-5 py-1.5 ${
          isSingle ? "" : "snap-x snap-mandatory"
        }`}
      >
        {stories.map((story, idx) => {
          const cardTopic = resolveCardTopic(story);
          const theme = getTopicTheme(cardTopic.slug);
          const publishers = formatPublisherSummary(
            story.sourceNames,
            story.sourceCount,
            2,
          );
          const storylineUpdate = resolveStorylineUpdateText(
            story.whatsNew,
            story.continuesFrom,
          );
          const timeText = formatWibTime(story.updatedAt);
          const isCurrent = idx === clampedIndex;

          return (
            <article
              key={story.id}
              data-slide-index={idx}
              style={{
                backgroundColor: theme.surface,
                borderColor: theme.border,
              }}
              className={`group relative flex flex-col overflow-hidden rounded-hero border motion-safe:transition-[transform,opacity] motion-safe:duration-300 motion-safe:ease-[var(--ease-expo-out)] focus-within:ring-2 focus-within:ring-accent focus-within:ring-offset-2 focus-within:ring-offset-paper ${
                isSingle
                  ? "w-full"
                  : "w-[85vw] max-w-[348px] shrink-0 snap-center"
              } ${
                isCurrent || isSingle
                  ? "opacity-100 scale-100"
                  : "opacity-85 motion-safe:scale-[0.97]"
              }`}
            >
              <div className="relative p-3 pb-0">
                <StoryThumbnail
                  imageUrl={story.imageUrl}
                  topicSlug={cardTopic.slug}
                  topicName={cardTopic.name}
                  aspectClass="aspect-[16/10]"
                  priority={idx === 0}
                  className="rounded-media"
                />
                <div className="absolute top-5 right-5 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white/95 shadow-[var(--shadow-card)]">
                  <BookmarkButton
                    isBookmarked={story.isBookmarked}
                    storyTitle={story.title}
                    pending={pendingIds.has(story.id)}
                    onClick={() => onToggleBookmark(story)}
                  />
                </div>
              </div>

              <div className="flex flex-1 flex-col p-4.5 pt-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold leading-none"
                      style={{
                        backgroundColor: theme.badgeBg,
                        color: theme.badgeText,
                      }}
                    >
                      <span
                        aria-hidden="true"
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: theme.dot }}
                      />
                      <span>{cardTopic.name}</span>
                    </span>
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

                <h2 className="mt-3 line-clamp-3 text-left font-display text-[21px] font-extrabold leading-[1.2] tracking-[-0.025em] text-ink">
                  <Link
                    href={`/stories/${story.id}`}
                    className="rounded-[4px] transition-colors after:absolute after:inset-0 group-hover:text-accent"
                  >
                    {story.title}
                  </Link>
                </h2>

                {story.factCheckSummary ? (
                  <div className="mt-2">
                    <AssessmentBadgeLink
                      storyId={story.id}
                      summary={story.factCheckSummary}
                    />
                  </div>
                ) : null}

                <p className="mt-2 line-clamp-3 text-left text-[14.5px] leading-[1.52] text-ink/85">
                  {story.summary}
                </p>

                {storylineUpdate ? (
                  <div className="mt-3 flex items-start gap-2 rounded-[14px] border border-accent/25 bg-white/85 px-3 py-2">
                    <span className="mt-0.5 shrink-0 rounded-full bg-accent-soft px-2 py-0.5 text-xs font-semibold leading-none text-accent">
                      Lanjutan
                    </span>
                    <p className="min-w-0 line-clamp-2 text-left text-[13px] leading-[18.5px] text-ink">
                      {storylineUpdate}
                    </p>
                  </div>
                ) : null}

                <div className="mt-auto pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/10 pt-3">
                    <div className="flex min-w-0 flex-wrap items-center gap-1">
                      {publishers.visibleNames.length > 0 ? (
                        <>
                          {publishers.visibleNames.map((name) => (
                            <SourceChip
                              key={name}
                              name={name}
                              variant="onPastel"
                            />
                          ))}
                          {publishers.extraCount > 0 ? (
                            <span
                              className="font-mono text-xs font-semibold"
                              style={{ color: theme.mutedText }}
                            >
                              +{publishers.extraCount}
                            </span>
                          ) : null}
                        </>
                      ) : (
                        <span
                          className="font-mono text-xs font-medium"
                          style={{ color: theme.mutedText }}
                        >
                          {publishers.summaryText}
                        </span>
                      )}
                    </div>

                    <Link
                      href={buildStoryChatUrl(story.id)}
                      className="relative z-10 inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full bg-accent px-3.5 py-1 font-sans text-[13px] font-semibold text-white shadow-[var(--shadow-cta)] transition-[opacity,transform] duration-150 hover:opacity-95 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                      <MessageSquare
                        size={14}
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                      <span>Tanya AI</span>
                    </Link>
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {!isSingle ? (
        <div className="mt-3.5 flex items-center justify-between gap-3">
          <div aria-hidden="true" className="flex items-center gap-1.5">
            {stories.map((story, idx) => {
              const isActive = idx === clampedIndex;
              return (
                <span
                  key={story.id}
                  className={`block h-2 rounded-full transition-colors duration-150 motion-safe:transition-all motion-safe:duration-300 motion-safe:ease-[var(--ease-expo-out)] ${
                    isActive ? "w-7 bg-obsidian" : "w-2 bg-line-strong"
                  }`}
                />
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            <span aria-live="polite" aria-atomic="true" className="sr-only">
              Sorotan {clampedIndex + 1} dari {stories.length}
            </span>
            <span
              aria-hidden="true"
              className="mr-1.5 font-mono text-xs font-semibold text-ink-soft"
            >
              {clampedIndex + 1} / {stories.length}
            </span>
            <button
              type="button"
              disabled={clampedIndex === 0}
              onClick={() => scrollToIndex(Math.max(0, clampedIndex - 1))}
              aria-label="Berita sorotan sebelumnya"
              className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-line-strong bg-card text-ink transition-[border-color,background-color,transform] duration-150 hover:border-obsidian active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ChevronLeft size={18} strokeWidth={1.9} aria-hidden="true" />
            </button>
            <button
              type="button"
              disabled={clampedIndex >= stories.length - 1}
              onClick={() =>
                scrollToIndex(Math.min(stories.length - 1, clampedIndex + 1))
              }
              aria-label="Berita sorotan berikutnya"
              className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-line-strong bg-card text-ink transition-[border-color,background-color,transform] duration-150 hover:border-obsidian active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ChevronRight size={18} strokeWidth={1.9} aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
