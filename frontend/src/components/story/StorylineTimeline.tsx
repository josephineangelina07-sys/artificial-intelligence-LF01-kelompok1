"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import type { StoryLinkRef, StorylineEntry } from "@/lib/api";
import { formatWibShortDate } from "@/lib/wib";

interface StorylineTimelineProps {
  previousStory: StoryLinkRef | null;
  nextStory: StoryLinkRef | null;
  entries: StorylineEntry[];
}

export function StorylineTimeline({
  previousStory,
  nextStory,
  entries,
}: StorylineTimelineProps) {
  if (!previousStory && !nextStory) {
    return null;
  }

  return (
    <section aria-labelledby="storyline-heading" className="mt-9">
      <h2
        id="storyline-heading"
        className="font-display text-[24px] font-extrabold leading-[1.2] tracking-[-0.025em] text-ink lg:text-[26px]"
      >
        Linimasa Cerita
      </h2>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {previousStory ? (
          <Link
            href={`/stories/${previousStory.id}`}
            className="group flex items-center gap-3 rounded-[22px] border border-line bg-card p-4.5 text-left transition-[border-color,box-shadow] duration-150 hover:border-obsidian hover:shadow-[var(--shadow-card)]"
          >
            <ArrowLeft
              size={18}
              strokeWidth={1.9}
              className="shrink-0 text-accent motion-safe:transition-transform motion-safe:duration-150 motion-safe:group-hover:-translate-x-0.5"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="font-mono text-xs font-medium text-ink-soft">
                Sebelumnya ·{" "}
                {formatWibShortDate(previousStory.digestDate, {
                  includeYear: false,
                })}
              </p>
              <p className="mt-1 truncate font-display text-[15px] font-bold text-ink transition-colors group-hover:text-accent">
                {previousStory.title}
              </p>
            </div>
          </Link>
        ) : (
          <div className="hidden sm:block" />
        )}

        {nextStory ? (
          <Link
            href={`/stories/${nextStory.id}`}
            className="group flex items-center justify-between gap-3 rounded-[22px] border border-line bg-card p-4.5 text-left transition-[border-color,box-shadow] duration-150 hover:border-obsidian hover:shadow-[var(--shadow-card)]"
          >
            <div className="min-w-0">
              <p className="font-mono text-xs font-medium text-ink-soft">
                Berikutnya ·{" "}
                {formatWibShortDate(nextStory.digestDate, {
                  includeYear: false,
                })}
              </p>
              <p className="mt-1 truncate font-display text-[15px] font-bold text-ink transition-colors group-hover:text-accent">
                {nextStory.title}
              </p>
            </div>
            <ArrowRight
              size={18}
              strokeWidth={1.9}
              className="shrink-0 text-accent motion-safe:transition-transform motion-safe:duration-150 motion-safe:group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </Link>
        ) : null}
      </div>

      {entries.length > 0 ? (
        <ol className="relative mt-6 ml-2.5 space-y-5 pl-6">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-2 bottom-2 left-0 w-[2px] rounded-full bg-line-strong"
          />
          {entries.map((entry) => (
            <li key={entry.id} className="relative">
              <span
                aria-hidden="true"
                className={`absolute -left-[29px] top-1.5 h-3 w-3 rounded-full border-2 ${
                  entry.isCurrent
                    ? "border-accent bg-accent ring-4 ring-accent-soft"
                    : "border-line-strong bg-paper"
                }`}
              />

              <div className="flex flex-wrap items-center gap-2 font-mono text-xs font-medium text-ink-soft">
                <span>
                  {formatWibShortDate(entry.digestDate, { includeYear: false })}
                </span>
                {entry.isCurrent ? (
                  <span className="rounded-full bg-accent-soft px-2.5 py-0.5 font-sans text-xs font-semibold leading-none text-accent">
                    Aktif
                  </span>
                ) : entry.isRead ? (
                  <span className="rounded-full border border-line bg-card px-2.5 py-0.5 font-sans text-xs font-medium leading-none text-ink-soft">
                    Sudah dibaca
                  </span>
                ) : null}
              </div>

              {entry.isCurrent ? (
                <p className="mt-1.5 font-display text-[16px] font-bold leading-[1.32] text-ink">
                  {entry.title}
                </p>
              ) : (
                <Link
                  href={`/stories/${entry.id}`}
                  className="mt-1.5 block font-display text-[16px] font-bold leading-[1.32] text-ink transition-colors hover:text-accent"
                >
                  {entry.title}
                </Link>
              )}

              {entry.whatsNew ? (
                <p className="mt-1 max-w-[66ch] text-[14px] leading-[1.55] text-ink-soft">
                  {entry.whatsNew}
                </p>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}
