"use client";

import type { Topic, TopicSlug } from "@/lib/api";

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
  const chips: Array<{ value: TopicFilterValue; label: string }> = [
    ...(showForYou ? [{ value: "for-you" as const, label: "Untuk Kamu" }] : []),
    { value: "all" as const, label: "Semua" },
    ...topics.map((t) => ({ value: t.slug, label: t.name })),
  ];

  const containerClass = singleRowDesktop
    ? "no-scrollbar -mx-5 flex items-center gap-2 overflow-x-auto px-5 pb-1 lg:mx-0 lg:flex-nowrap lg:overflow-x-auto lg:px-0 lg:pb-0"
    : "no-scrollbar -mx-5 flex items-center gap-2 overflow-x-auto px-5 pb-1 lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0 lg:pb-0";

  const chipSizeClass = singleRowDesktop
    ? "px-4 text-[14px] lg:px-3.5 lg:text-[13px]"
    : "px-4 text-[14px]";

  return (
    <div
      role="group"
      aria-label="Filter topik berita"
      className={containerClass}
    >
      {chips.map((chip) => {
        const isSelected = selected === chip.value;
        return (
          <button
            key={chip.value}
            type="button"
            aria-pressed={isSelected}
            onClick={() => onSelect(chip.value)}
            className={`inline-flex h-10 shrink-0 items-center justify-center whitespace-nowrap rounded-full border font-semibold transition-colors ${chipSizeClass} ${
              isSelected
                ? "border-ink bg-ink text-card"
                : "border-line-strong bg-card text-ink hover:border-ink"
            }`}
          >
            {chip.label}
          </button>
        );
      })}
    </div>
  );
}
