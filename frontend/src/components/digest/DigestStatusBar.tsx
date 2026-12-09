"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  formatWibShortDate,
  formatWibTime,
  getTodayWibDate,
} from "@/lib/wib";

interface DigestStatusBarProps {
  digestDate: string | null;
  updatedAt: string | null;
  availableDates: string[];
  selectedDate: string | null;
  onDateChange: (date: string | null) => void;
}

export function DigestStatusBar({
  digestDate,
  updatedAt,
  availableDates,
  selectedDate,
  onDateChange,
}: DigestStatusBarProps) {
  const todayWib = getTodayWibDate();
  const activeDate = selectedDate ?? digestDate ?? availableDates[0] ?? todayWib;
  const isToday = activeDate === todayWib;

  const dateOptions =
    availableDates.length > 0
      ? availableDates.includes(activeDate)
        ? availableDates
        : [activeDate, ...availableDates]
      : [activeDate];

  const currentIdx = dateOptions.indexOf(activeDate);
  // availableDates is newest-first: +1 is older, -1 is newer
  const hasOlder = currentIdx !== -1 && currentIdx < dateOptions.length - 1;
  const hasNewer = currentIdx > 0;

  function handleSelectDate(nextDate: string) {
    if (nextDate === availableDates[0] && selectedDate === null) {
      return;
    }
    onDateChange(nextDate);
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-y border-line py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center rounded-[6px] bg-ink px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-card">
          {isToday ? "HARI INI" : "ARSIP"}
        </span>
        {updatedAt ? (
          <span className="font-mono text-[11px] font-normal uppercase tracking-[0.06em] text-ink-soft">
            Diperbarui {formatWibTime(updatedAt)}
          </span>
        ) : null}
      </div>

      <div className="flex items-center gap-1 rounded-full border border-line-strong bg-card p-0.5">
        <button
          type="button"
          disabled={!hasOlder}
          onClick={() => {
            if (hasOlder) {
              handleSelectDate(dateOptions[currentIdx + 1]);
            }
          }}
          aria-label="Tanggal edisi sebelumnya"
          className="inline-flex h-9 w-9 items-center justify-center rounded-full text-ink transition-colors hover:bg-bubble-agent disabled:opacity-35 disabled:hover:bg-transparent"
        >
          <ChevronLeft size={18} strokeWidth={1.7} aria-hidden="true" />
        </button>

        <label className="sr-only" htmlFor="digest-archive-select">
          Pilih tanggal arsip Digest
        </label>
        <select
          id="digest-archive-select"
          value={activeDate}
          onChange={(e) => handleSelectDate(e.target.value)}
          className="h-9 cursor-pointer bg-transparent px-2.5 font-mono text-[12px] font-medium leading-9 text-ink focus:outline-none"
        >
          {dateOptions.map((d) => (
            <option key={d} value={d} className="bg-card text-ink">
              {formatWibShortDate(d)}
              {d === todayWib ? " (Hari ini)" : ""}
            </option>
          ))}
        </select>

        <button
          type="button"
          disabled={!hasNewer}
          onClick={() => {
            if (hasNewer) {
              const target = dateOptions[currentIdx - 1];
              onDateChange(
                target === availableDates[0] && target === todayWib
                  ? null
                  : target,
              );
            }
          }}
          aria-label="Tanggal edisi berikutnya"
          className="inline-flex h-9 w-9 items-center justify-center rounded-full text-ink transition-colors hover:bg-bubble-agent disabled:opacity-35 disabled:hover:bg-transparent"
        >
          <ChevronRight size={18} strokeWidth={1.7} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
