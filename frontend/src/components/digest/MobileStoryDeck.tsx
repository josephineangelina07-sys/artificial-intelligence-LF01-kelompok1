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
        className={`no-scrollbar -mx-5 flex gap-3 overflow-x-auto px-5 py-1.5 ${
          isSingle ? "" : "snap-x snap-mandatory"
        }`}
      >
        {stories.map((story, idx) => {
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

          return (
            <article
              key={story.id}
              data-slide-index={idx}
              className={`group relative flex flex-col overflow-hidden rounded-card border border-line bg-card shadow-[var(--shadow-card)] transition-colors hover:border-line-strong focus-within:ring-2 focus-within:ring-accent focus-within:ring-offset-2 focus-within:ring-offset-paper ${
                isSingle
                  ? "w-full"
                  : "w-[84vw] max-w-[340px] shrink-0 snap-center"
              }`}
            >
              <div className="relative">
                <StoryThumbnail
                  imageUrl={story.imageUrl}
                  topicSlug={resolveCardTopic(story).slug}
                  topicName={resolveCardTopic(story).name}
                  aspectClass="aspect-[16/10]"
                  priority={idx === 0}
                />
                <div className="absolute top-2.5 right-2.5 z-10 flex h-11 w-11 items-center justify-center rounded-full border border-line bg-card/90 shadow-[var(--shadow-card)]">
                  <BookmarkButton
                    isBookmarked={story.isBookmarked}
                    storyTitle={story.title}
                    pending={pendingIds.has(story.id)}
                    onClick={() => onToggleBookmark(story)}
                  />
                </div>
              </div>

              <div className="flex flex-1 flex-col p-4">
                <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em]">
                  <span className="text-accent">
                    {resolveCardTopic(story).name}
                  </span>
                  {publishers.totalCount >= 2 ? (
                    <span className="text-ink-soft">
                      · {publishers.totalCount} sumber
                    </span>
                  ) : null}
                </div>

                <h2 className="mt-1.5 line-clamp-3 text-left font-display text-[19px] font-bold leading-[25px] tracking-[-0.015em] text-ink">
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

                <p className="mt-2 line-clamp-3 text-left text-[14.5px] leading-[21px] text-ink/85">
                  {story.summary}
                </p>

                {storylineUpdate ? (
                  <div className="mt-2.5 border-l-2 border-accent pl-2.5 text-left">
                    <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-accent">
                      Lanjutan
                    </span>
                    <p className="mt-0.5 line-clamp-2 text-[13px] leading-[18.5px] text-ink/85">
                      {storylineUpdate}
                    </p>
                  </div>
                ) : null}

                <div className="mt-auto pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                    <div className="flex min-w-0 flex-wrap items-center gap-1">
                      {publishers.visibleNames.length > 0 ? (
                        <>
                          {publishers.visibleNames.map((name) => (
                            <SourceChip key={name} name={name} />
                          ))}
                          {publishers.extraCount > 0 ? (
                            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-ink-soft">
                              +{publishers.extraCount}
                            </span>
                          ) : null}
                        </>
                      ) : (
                        <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-ink-soft">
                          {publishers.summaryText}
                        </span>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {timeText ? (
                        <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-ink-soft">
                          {timeText}
                        </span>
                      ) : null}
                      <Link
                        href={buildStoryChatUrl(story.id)}
                        className="relative z-10 inline-flex min-h-10 items-center gap-1.5 rounded-full border border-accent/30 bg-paper px-3 py-1 font-sans text-[12.5px] font-semibold text-accent transition-colors hover:border-accent hover:bg-accent hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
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
        })}
      </div>

      {!isSingle ? (
        <div className="mt-2.5 flex items-center justify-between gap-3">
          <div aria-hidden="true" className="flex items-center gap-1.5">
            {stories.map((story, idx) => {
              const isActive = idx === clampedIndex;
              return (
                <span
                  key={story.id}
                  className={`block h-1.5 rounded-full transition-colors duration-150 motion-safe:transition-all motion-safe:duration-200 ${
                    isActive ? "w-5 bg-accent" : "w-1.5 bg-line-strong"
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
              className="mr-1 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-ink-soft"
            >
              {clampedIndex + 1} / {stories.length}
            </span>
            <button
              type="button"
              disabled={clampedIndex === 0}
              onClick={() => scrollToIndex(Math.max(0, clampedIndex - 1))}
              aria-label="Berita sorotan sebelumnya"
              className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-line-strong bg-card text-ink transition-colors hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ChevronLeft size={18} strokeWidth={1.7} aria-hidden="true" />
            </button>
            <button
              type="button"
              disabled={clampedIndex >= stories.length - 1}
              onClick={() =>
                scrollToIndex(Math.min(stories.length - 1, clampedIndex + 1))
              }
              aria-label="Berita sorotan berikutnya"
              className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-line-strong bg-card text-ink transition-colors hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ChevronRight size={18} strokeWidth={1.7} aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
