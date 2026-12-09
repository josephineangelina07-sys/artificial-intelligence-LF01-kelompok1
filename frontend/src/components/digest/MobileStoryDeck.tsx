"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import type { StoryCard as StoryCardType } from "@/lib/api";
import { formatPublisherSummary } from "@/lib/storyCard";
import { formatWibTime } from "@/lib/wib";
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

  useEffect(() => {
    const track = trackRef.current;
    if (!track || stories.length <= 1) {
      return;
    }

    let rafId = 0;
    const handleScroll = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
      }
      rafId = requestAnimationFrame(() => {
        const children = Array.from(track.children) as HTMLElement[];
        if (children.length === 0) {
          return;
        }
        const trackCenter = track.scrollLeft + track.clientWidth / 2;
        let closestIdx = 0;
        let minDistance = Infinity;

        children.forEach((child, idx) => {
          const childCenter = child.offsetLeft + child.offsetWidth / 2;
          const dist = Math.abs(trackCenter - childCenter);
          if (dist < minDistance) {
            minDistance = dist;
            closestIdx = idx;
          }
        });
        setActiveIndex(closestIdx);
      });
    };

    track.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
      }
      track.removeEventListener("scroll", handleScroll);
    };
  }, [stories.length]);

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
          isSingle ? "" : "snap-x snap-mandatory motion-safe:scroll-smooth"
        }`}
      >
        {stories.map((story, idx) => {
          const publishers = formatPublisherSummary(
            story.sourceNames,
            story.sourceCount,
            2,
          );
          const timeText = formatWibTime(story.updatedAt);

          return (
            <article
              key={story.id}
              className={`group relative flex flex-col overflow-hidden rounded-card border border-line bg-card shadow-[var(--shadow-card)] focus-within:ring-2 focus-within:ring-accent focus-within:ring-offset-2 focus-within:ring-offset-paper ${
                isSingle
                  ? "w-full"
                  : "w-[84vw] max-w-[340px] shrink-0 snap-center"
              }`}
            >
              <div className="relative">
                <StoryThumbnail
                  imageUrl={story.imageUrl}
                  topicSlug={story.topic.slug}
                  topicName={story.topic.name}
                  aspectClass="aspect-[16/10]"
                  priority={idx === 0}
                />
                <div className="pointer-events-none absolute top-2.5 left-2.5 flex items-center gap-1.5">
                  <span className="rounded-source bg-ink/85 px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-card">
                    {isSingle
                      ? story.topic.name
                      : `${idx + 1}/${stories.length} · ${story.topic.name}`}
                  </span>
                </div>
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
                <h2 className="line-clamp-3 text-left font-display text-[19px] font-bold leading-[25px] tracking-[-0.015em] text-ink">
                  <Link
                    href={`/stories/${story.id}`}
                    className="rounded-[4px] transition-colors after:absolute after:inset-0 group-hover:text-accent"
                  >
                    {story.title}
                  </Link>
                </h2>

                <p className="mt-2 line-clamp-2 text-left text-[14px] leading-[20.5px] text-ink/85">
                  {story.summary}
                </p>

                <div className="mt-auto flex items-center justify-between gap-2 border-t border-line pt-3">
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

                  <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-accent">
                    <span>{timeText ? `${timeText} · ` : ""}Buka</span>
                    <ArrowRight size={12} strokeWidth={2} aria-hidden="true" />
                  </span>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {!isSingle ? (
        <div className="mt-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5" aria-label="Navigasi kartu">
            {stories.map((story, idx) => {
              const isActive = idx === clampedIndex;
              return (
                <button
                  key={story.id}
                  type="button"
                  aria-label={`Sorotan ${idx + 1}: ${story.title}`}
                  aria-current={isActive ? "true" : undefined}
                  onClick={() => scrollToIndex(idx)}
                  className="inline-flex h-6 items-center justify-center rounded-full px-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <span
                    className={`block h-1.5 rounded-full transition-colors duration-150 motion-safe:transition-all motion-safe:duration-200 ${
                      isActive ? "w-5 bg-accent" : "w-1.5 bg-line-strong"
                    }`}
                  />
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            <span className="mr-1 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-ink-soft">
              {clampedIndex + 1} / {stories.length}
            </span>
            <button
              type="button"
              disabled={clampedIndex === 0}
              onClick={() => scrollToIndex(Math.max(0, clampedIndex - 1))}
              aria-label="Berita sorotan sebelumnya"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-line-strong bg-card text-ink transition-colors hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-35"
            >
              <ChevronLeft size={16} strokeWidth={1.7} aria-hidden="true" />
            </button>
            <button
              type="button"
              disabled={clampedIndex >= stories.length - 1}
              onClick={() =>
                scrollToIndex(Math.min(stories.length - 1, clampedIndex + 1))
              }
              aria-label="Berita sorotan berikutnya"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-line-strong bg-card text-ink transition-colors hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-35"
            >
              <ChevronRight size={16} strokeWidth={1.7} aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
