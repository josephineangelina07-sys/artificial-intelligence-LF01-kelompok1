"use client";

import { formatWibShortDate, getTodayWibDate } from "@/lib/wib";

interface HistoryDateFilterProps {
  availableDates: string[];
  selectedDate: string;
  onChange: (date: string) => void;
}

export function HistoryDateFilter({
  availableDates,
  selectedDate,
  onChange,
}: HistoryDateFilterProps) {
  const todayWib = getTodayWibDate();
  const options = availableDates.includes(todayWib)
    ? availableDates
    : [todayWib, ...availableDates];

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label htmlFor="history-date-select" className="sr-only">
        Filter tanggal riwayat baca
      </label>
      <select
        id="history-date-select"
        value={selectedDate}
        onChange={(e) => onChange(e.target.value)}
        className="h-11 rounded-full border border-line-strong bg-card px-4 text-sm font-semibold text-ink transition-colors hover:border-obsidian focus:border-accent focus:outline-none"
      >
        <option value="" className="bg-card text-ink">
          Semua tanggal WIB
        </option>
        {options.map((d) => (
          <option key={d} value={d} className="bg-card text-ink">
            {formatWibShortDate(d)}
            {d === todayWib ? " (Hari ini)" : ""}
          </option>
        ))}
      </select>

      {selectedDate ? (
        <button
          type="button"
          onClick={() => onChange("")}
          className="inline-flex h-11 items-center justify-center rounded-full border border-line-strong bg-paper px-4 text-sm font-semibold text-ink-soft transition-colors hover:border-obsidian hover:text-ink"
        >
          Reset
        </button>
      ) : null}
    </div>
  );
}
