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
    <section aria-labelledby="storyline-heading" className="mt-8">
      <h2
        id="storyline-heading"
        className="font-display text-[20px] font-semibold leading-[28px] text-ink"
      >
        Linimasa Cerita
      </h2>

      <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {previousStory ? (
          <Link
            href={`/stories/${previousStory.id}`}
            className="flex items-center gap-2 rounded-card border border-line bg-card p-3.5 text-left shadow-[var(--shadow-card)] transition-colors hover:border-line-strong"
          >
            <ArrowLeft
              size={18}
              strokeWidth={1.7}
              className="shrink-0 text-accent"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-ink-soft">
                Sebelumnya ·{" "}
                {formatWibShortDate(previousStory.digestDate, {
                  includeYear: false,
                })}
              </p>
              <p className="truncate text-sm font-semibold text-ink">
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
            className="flex items-center justify-between gap-2 rounded-card border border-line bg-card p-3.5 text-left shadow-[var(--shadow-card)] transition-colors hover:border-line-strong"
          >
            <div className="min-w-0">
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-ink-soft">
                Berikutnya ·{" "}
                {formatWibShortDate(nextStory.digestDate, {
                  includeYear: false,
                })}
              </p>
              <p className="truncate text-sm font-semibold text-ink">
                {nextStory.title}
              </p>
            </div>
            <ArrowRight
              size={18}
              strokeWidth={1.7}
              className="shrink-0 text-accent"
              aria-hidden="true"
            />
          </Link>
        ) : null}
      </div>

      {entries.length > 0 ? (
        <ol className="mt-4 ml-2 space-y-4 border-l border-line-strong pl-5">
          {entries.map((entry) => (
            <li key={entry.id} className="relative">
              <span
                aria-hidden="true"
                className={`absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full border ${
                  entry.isCurrent
                    ? "border-accent bg-accent"
                    : "border-line-strong bg-paper"
                }`}
              />

              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] uppercase tracking-[0.06em] text-ink-soft">
                <span>
                  {formatWibShortDate(entry.digestDate, { includeYear: false })}
                </span>
                {entry.isCurrent ? (
                  <span className="rounded-source bg-accent/12 px-1.5 py-0.5 font-medium text-accent">
                    Aktif
                  </span>
                ) : entry.isRead ? (
                  <span className="rounded-source bg-bubble-agent px-1.5 py-0.5 text-ink-soft">
                    Sudah dibaca
                  </span>
                ) : null}
              </div>

              {entry.isCurrent ? (
                <p className="mt-1 text-[15px] font-semibold leading-[22px] text-ink">
                  {entry.title}
                </p>
              ) : (
                <Link
                  href={`/stories/${entry.id}`}
                  className="mt-1 block text-[15px] font-semibold leading-[22px] text-ink transition-colors hover:text-accent"
                >
                  {entry.title}
                </Link>
              )}

              {entry.whatsNew ? (
                <p className="mt-1 text-[14px] leading-[21px] text-ink-soft">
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
