"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Topic, TopicSlug } from "@/lib/api";
import { getTopicTheme } from "@/lib/topicTheme";

export type TopicFilterValue = "for-you" | "all" | TopicSlug;

interface TopicChipBarProps {
  topics: Topic[];
  selected: TopicFilterValue;
  showForYou?: boolean;
  singleRowDesktop?: boolean;
  onSelect: (value: TopicFilterValue) => void;
}

export function TopicChipBar({
  topics,
  selected,
  showForYou = false,
  singleRowDesktop = false,
  onSelect,
}: TopicChipBarProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrollCue, setScrollCue] = useState({
    canScrollLeft: false,
    canScrollRight: false,
  });

  useEffect(() => {
    if (!singleRowDesktop) {
      return;
    }

    const container = scrollRef.current;
    if (!container) {
      return;
    }

    const updateScrollCue = () => {
      const canScrollLeft = container.scrollLeft > 4;
      const canScrollRight =
        container.scrollLeft + container.clientWidth <
        container.scrollWidth - 4;
      setScrollCue((prev) =>
        prev.canScrollLeft === canScrollLeft &&
        prev.canScrollRight === canScrollRight
          ? prev
          : { canScrollLeft, canScrollRight },
      );
    };

    const rafId = window.requestAnimationFrame(updateScrollCue);
    container.addEventListener("scroll", updateScrollCue, { passive: true });

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(updateScrollCue);
      observer.observe(container);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      container.removeEventListener("scroll", updateScrollCue);
      observer?.disconnect();
    };
  }, [singleRowDesktop, topics.length, showForYou]);

  const handleScrollBy = (direction: -1 | 1) => {
    const container = scrollRef.current;
    if (!container) {
      return;
    }
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    container.scrollBy({
      left: direction * 220,
      behavior: prefersReducedMotion ? "auto" : "smooth",
    });
  };

  const chips: Array<{ value: TopicFilterValue; label: string }> = [
    ...(showForYou ? [{ value: "for-you" as const, label: "Untuk Kamu" }] : []),
    { value: "all" as const, label: "Semua" },
    ...topics.map((t) => ({ value: t.slug, label: t.name })),
  ];

  const containerClass = singleRowDesktop
    ? "no-scrollbar -mx-5 flex items-center gap-2 overflow-x-auto px-5 pb-1 lg:mx-0 lg:flex-nowrap lg:overflow-x-auto lg:px-0 lg:pb-0"
    : "no-scrollbar -mx-5 flex items-center gap-2 overflow-x-auto px-5 pb-1 lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0 lg:pb-0";

  const chipSizeClass = singleRowDesktop
    ? "px-4 text-[14px] lg:px-3.5 lg:text-[13.5px]"
    : "px-4 text-[14px]";

  return (
    <div className="relative">
      <div
        ref={scrollRef}
        role="group"
        aria-label="Filter topik berita"
        className={containerClass}
      >
        {chips.map((chip) => {
          const isSelected = selected === chip.value;
          const isCanonicalTopic =
            chip.value !== "all" && chip.value !== "for-you";
          const topicTheme = isCanonicalTopic
            ? getTopicTheme(chip.value)
            : null;
          return (
            <button
              key={chip.value}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onSelect(chip.value)}
              className={`inline-flex h-10 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full border font-semibold transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97] ${chipSizeClass} ${
                isSelected
                  ? "border-obsidian bg-obsidian text-white"
                  : "border-line-strong bg-card text-ink hover:border-obsidian hover:bg-white"
              }`}
            >
              {chip.value === "for-you" ? (
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full ${
                    isSelected ? "bg-[#A5B4FC]" : "bg-accent"
                  }`}
                />
              ) : topicTheme ? (
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 rounded-full ring-1 ring-black/10"
                  style={{
                    backgroundColor: isSelected
                      ? topicTheme.surface
                      : topicTheme.dot,
                  }}
                />
              ) : null}
              <span>{chip.label}</span>
            </button>
          );
        })}
      </div>

      {singleRowDesktop && scrollCue.canScrollLeft ? (
        <div className="pointer-events-none absolute inset-y-0 left-0 hidden items-center bg-gradient-to-r from-paper via-paper/95 to-transparent pr-6 lg:flex">
          <button
            type="button"
            onClick={() => handleScrollBy(-1)}
            aria-label="Geser daftar topik ke kiri"
            className="pointer-events-auto inline-flex h-9 w-9 items-center justify-center rounded-full border border-line-strong bg-card text-ink shadow-[var(--shadow-card)] transition-colors hover:border-obsidian focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <ChevronLeft size={16} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {singleRowDesktop && scrollCue.canScrollRight ? (
        <div className="pointer-events-none absolute inset-y-0 right-0 hidden items-center bg-gradient-to-l from-paper via-paper/95 to-transparent pl-6 lg:flex">
          <button
            type="button"
            onClick={() => handleScrollBy(1)}
            aria-label="Geser daftar topik ke kanan"
            className="pointer-events-auto inline-flex h-9 w-9 items-center justify-center rounded-full border border-line-strong bg-card text-ink shadow-[var(--shadow-card)] transition-colors hover:border-obsidian focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <ChevronRight size={16} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </div>
  );
}
