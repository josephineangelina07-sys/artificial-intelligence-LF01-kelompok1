"use client";

import type { Topic, TopicSlug } from "@/lib/api";
import { getTopicTheme } from "@/lib/topicTheme";

export type TopicFilterValue = "all" | TopicSlug;

interface TopicChipBarProps {
  topics: Topic[];
  selected: TopicFilterValue;
  onSelect: (value: TopicFilterValue) => void;
}

export function TopicChipBar({
  topics,
  selected,
  onSelect,
}: TopicChipBarProps) {
  const chips: Array<{ value: TopicFilterValue; label: string }> = [
    { value: "all" as const, label: "Semua" },
    ...topics.map((t) => ({ value: t.slug, label: t.name })),
  ];

  return (
    <div
      role="group"
      aria-label="Filter topik berita"
      className="no-scrollbar -mx-5 flex items-center gap-2 overflow-x-auto px-5 pb-1 lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0 lg:pb-0"
    >
      {chips.map((chip) => {
        const isSelected = selected === chip.value;
        const topicTheme =
          chip.value !== "all" ? getTopicTheme(chip.value) : null;
        return (
          <button
            key={chip.value}
            type="button"
            aria-pressed={isSelected}
            onClick={() => onSelect(chip.value)}
            className={`inline-flex h-10 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full border px-4 text-[14px] font-semibold transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97] ${
              isSelected
                ? "border-obsidian bg-obsidian text-white"
                : "border-line-strong bg-card text-ink hover:border-obsidian hover:bg-white"
            }`}
          >
            {topicTheme ? (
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
  );
}
