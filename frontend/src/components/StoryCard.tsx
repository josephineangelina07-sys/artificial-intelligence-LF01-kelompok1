"use client";

import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import type { StoryCard as Story } from "@/lib/api";
import { formatWibTime } from "@/lib/format";
import { useDismiss } from "@/lib/useDismiss";
import { BookmarkIcon } from "./icons";

const sourcePill =
  "inline-flex items-center rounded-full bg-source-bg text-source-text border border-source-text/15 px-[10px] py-[4px] font-meta text-[11px] leading-[14px] font-medium uppercase tracking-[0.06em]";

// DESIGN.md: show the most trusted sources first, the rest behind "+N".
const SOURCE_PRIORITY = ["antara", "cnn indonesia", "detik"];

function rankSources(names: string[]): string[] {
  const rank = (name: string) => {
    const i = SOURCE_PRIORITY.indexOf(name.toLowerCase());
    return i === -1 ? SOURCE_PRIORITY.length : i;
  };
  return [...names].sort((a, b) => rank(a) - rank(b));
}

export function SourcePill({ name }: { name: string }) {
  return (
    <span translate="no" className={sourcePill}>
      {name}
    </span>
  );
}

function SourcePills({ names }: { names: string[] }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(wrapRef, open, close);

  const ranked = rankSources(names);
  const shown = ranked.slice(0, ranked.length > 2 ? 1 : 2);
  const rest = ranked.slice(shown.length);

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {shown.map((name) => (
        <SourcePill key={name} name={name} />
      ))}
      {rest.length > 0 && (
        <div
          ref={wrapRef}
          data-open={open}
          className="source-more-wrap relative z-20 inline-flex items-center"
        >
          <button
            type="button"
            aria-expanded={open}
            aria-label={`Lihat ${rest.length} sumber lainnya`}
            onClick={(e) => {
              e.preventDefault();
              setOpen((o) => !o);
            }}
            className="relative after:absolute after:-inset-2 rounded-full bg-source-bg text-source-text border border-source-text/25 px-[8px] py-[4px] font-meta text-[11px] leading-[14px] font-medium tabular-nums cursor-pointer press-btn hover:border-source-text/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            +{rest.length}
          </button>
          <div
            role="region"
            aria-label="Sumber lainnya"
            className="source-more-panel absolute top-0 left-0 z-30 min-w-[172px] max-w-[204px] rounded-[12px] bg-source-bg border border-source-text/30 p-2.5 flex flex-col gap-1.5 text-left"
          >
            <span className="font-button text-[11px] leading-[14px] font-semibold text-source-text">
              +{rest.length} sumber lain
            </span>
            <div className="flex flex-col gap-1">
              {rest.map((name) => (
                <span
                  key={name}
                  translate="no"
                  className="bg-card border border-source-text/15 rounded-full px-2.5 py-[4px] font-meta text-[11px] leading-[14px] font-medium uppercase tracking-[0.06em] text-source-text w-fit"
                >
                  {name}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function PinButton({
  pinned,
  onToggle,
  size = 18,
  className = "",
}: {
  pinned: boolean;
  onToggle: () => void;
  size?: number;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={pinned}
      aria-label={pinned ? "Hapus sematan berita" : "Sematkan berita"}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onToggle();
      }}
      className={`relative z-10 shrink-0 min-h-11 px-2 inline-flex items-center gap-1 rounded-full press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
        pinned ? "text-accent" : "text-ink-soft hover:text-ink"
      } ${className}`}
    >
      <BookmarkIcon size={size} filled={pinned} />
      <span className="font-button text-[13px] leading-[16px] font-medium">
        {pinned ? "Tersimpan" : "Pin"}
      </span>
    </button>
  );
}

/** Story in a feed. The first card of a feed is `featured` (larger title). */
export function StoryCard({
  story,
  featured = false,
  pinned,
  onTogglePin,
}: {
  story: Story;
  featured?: boolean;
  pinned: boolean;
  onTogglePin: () => void;
}) {
  return (
    <article className="news-card relative bg-card border border-line rounded-[16px] shadow-card p-5 flex flex-col gap-3">
      <header className="flex items-center justify-between gap-2">
        <span className="font-meta text-[11px] leading-[16px] font-medium uppercase tracking-[0.06em] text-accent">
          {story.topic.name}
        </span>
        <time
          dateTime={story.updatedAt}
          className="font-meta text-[11px] leading-[16px] uppercase tracking-[0.06em] text-ink-soft tabular-nums shrink-0"
        >
          {formatWibTime(story.updatedAt)}
        </time>
      </header>

      <h2
        className={`font-headline font-semibold text-ink text-left text-balance ${
          featured
            ? "text-[24px] leading-[32px] tracking-[-0.015em]"
            : "text-[19px] leading-[26px] tracking-[-0.01em]"
        }`}
      >
        <Link
          href={`/berita/${encodeURIComponent(story.id)}`}
          className="after:absolute after:inset-0 focus-visible:outline-none focus-visible:underline"
        >
          {story.title}
        </Link>
      </h2>

      <p className="font-body text-[15px] leading-[23px] text-ink text-pretty line-clamp-4">
        {story.summary}
      </p>

      <footer className="flex items-center justify-between gap-2 pt-1">
        <SourcePills names={story.sourceNames} />
        <PinButton
          pinned={pinned}
          onToggle={onTogglePin}
          className="-my-2 -mr-2"
        />
      </footer>
    </article>
  );
}
