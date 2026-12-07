"use client";

import { useCallback, useRef, useState } from "react";
import { dateLabel, formatShortDate, shiftDate, wibToday } from "@/lib/format";
import { useDismiss } from "@/lib/useDismiss";
import { ClockIcon } from "./icons";

const PRESETS = [
  { days: 0, label: "Hari ini" },
  { days: -1, label: "Kemarin" },
  { days: -2, label: "2 hari lalu" },
  { days: -3, label: "3 hari lalu" },
];

/** Clock icon + short date; opens a popover to pick which Digest date to read. */
export function DatePicker({
  value,
  onChange,
}: {
  /** `YYYY-MM-DD` in WIB. */
  value: string;
  onChange: (date: string) => void;
}) {
  const today = wibToday();
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState(value);
  const wrapRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(wrapRef, open, close);

  function pick(date: string) {
    onChange(date);
    setOpen(false);
  }

  return (
    <div ref={wrapRef} className="relative inline-block">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Pilih tanggal berita"
        onClick={() => {
          setCustom(value);
          setOpen((o) => !o);
        }}
        className={`inline-flex items-center gap-2 min-h-[36px] -ml-1.5 px-2 py-1 rounded-full border text-ink hover:bg-card hover:border-line-strong press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
          open ? "bg-card border-line-strong" : "border-transparent"
        }`}
      >
        <ClockIcon
          size={18}
          className={`shrink-0 transition-colors ${open ? "text-accent" : "text-ink"}`}
        />
        <span className="font-meta text-[11px] leading-[16px] font-medium uppercase tracking-[0.06em] text-ink-soft tabular-nums">
          {dateLabel(value, today)}
        </span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Pilih tanggal berita"
          className="absolute top-[calc(100%+6px)] left-0 z-50 w-[288px] max-w-[calc(100vw-40px)] rounded-[16px] bg-card border border-line-strong shadow-popover overflow-hidden text-left"
        >
          <div className="px-3.5 py-2.5 border-b border-line bg-paper/60">
            <span className="font-button text-[12px] leading-[16px] font-semibold text-ink-soft">
              Pilih tanggal berita
            </span>
          </div>
          <div className="divide-y divide-line">
            {PRESETS.map(({ days, label }) => {
              const date = shiftDate(today, days);
              return (
                <button
                  key={days}
                  type="button"
                  onClick={() => pick(date)}
                  className="min-h-[44px] w-full px-3.5 py-2 flex items-center justify-between gap-2 text-left hover:bg-paper transition-colors"
                >
                  <span className="font-button text-[13px] font-semibold text-ink">
                    {label}
                  </span>
                  <span className="inline-flex items-center gap-2 shrink-0">
                    <span className="font-meta text-[10px] uppercase tracking-[0.06em] text-ink-soft">
                      {formatShortDate(date)}
                    </span>
                    <span
                      aria-hidden="true"
                      className={`size-[6px] rounded-full bg-accent shrink-0 ${
                        date === value ? "" : "invisible"
                      }`}
                    />
                  </span>
                </button>
              );
            })}
          </div>
          <div className="p-3 border-t border-line bg-paper/50 flex flex-col gap-2.5">
            <span className="font-button text-[12px] leading-[16px] font-semibold text-ink-soft">
              Pilih tanggal lain
            </span>
            <input
              type="date"
              value={custom}
              max={today}
              onChange={(e) => setCustom(e.target.value)}
              aria-label="Pilih tanggal"
              className="h-10 w-full min-w-0 rounded-[12px] border border-line-strong bg-card px-3 font-meta text-[12px] text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
            />
            <button
              type="button"
              disabled={!custom}
              onClick={() => pick(custom > today ? today : custom)}
              className="h-10 w-full rounded-[12px] bg-accent text-white font-button text-[13px] font-semibold press-btn disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
            >
              Terapkan tanggal
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
