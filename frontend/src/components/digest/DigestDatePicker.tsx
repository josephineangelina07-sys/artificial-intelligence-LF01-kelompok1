"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Calendar, Check, ChevronDown } from "lucide-react";
import {
  formatWibFullDate,
  formatWibShortDate,
  formatWibTime,
  getTodayWibDate,
} from "@/lib/wib";

interface DigestDatePickerProps {
  digestDate: string | null;
  updatedAt: string | null;
  availableDates: string[];
  selectedDate: string | null;
  onDateChange: (date: string | null) => void;
  align?: "left" | "right";
}

export function DigestDatePicker({
  digestDate,
  updatedAt,
  availableDates,
  selectedDate,
  onDateChange,
  align = "right",
}: DigestDatePickerProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listboxId = useId();

  const todayWib = getTodayWibDate();
  const activeDate =
    selectedDate ?? digestDate ?? availableDates[0] ?? todayWib;
  const isToday = activeDate === todayWib;

  const dateOptions = Array.from(
    new Set(
      availableDates.length > 0
        ? availableDates.includes(activeDate)
          ? availableDates
          : [activeDate, ...availableDates]
        : [activeDate],
    ),
  );

  useEffect(() => {
    if (!open) {
      return;
    }

    function handlePointerDown(event: PointerEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  function handleSelectDate(nextDate: string) {
    if (nextDate === availableDates[0] && nextDate === todayWib) {
      onDateChange(null);
    } else if (nextDate === availableDates[0] && selectedDate === null) {
      setOpen(false);
      triggerRef.current?.focus();
      return;
    } else {
      onDateChange(nextDate);
    }
    setOpen(false);
    triggerRef.current?.focus();
  }

  const triggerLabel = isToday
    ? "Hari ini"
    : formatWibShortDate(activeDate, { includeYear: false });

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={`Pilih tanggal edisi Digest, aktif: ${
          isToday ? "Hari ini" : formatWibFullDate(activeDate)
        }`}
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold transition-colors ${
          isToday
            ? "border-line-strong bg-card text-ink hover:border-ink"
            : "border-accent/45 bg-card text-accent hover:border-accent"
        }`}
      >
        <Calendar size={15} strokeWidth={1.7} aria-hidden="true" />
        <span className="whitespace-nowrap">{triggerLabel}</span>
        <ChevronDown
          size={15}
          strokeWidth={1.7}
          aria-hidden="true"
          className={`motion-safe:transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open ? (
        <div
          className={`absolute top-full z-40 mt-2 w-[268px] max-w-[calc(100vw-2.5rem)] rounded-card border border-line-strong bg-card shadow-[var(--shadow-popover)] ${
            align === "left" ? "left-0" : "right-0"
          }`}
        >
          <div className="flex items-center justify-between gap-2 border-b border-line px-3.5 py-2.5">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-ink-soft">
              Edisi Digest
            </span>
            {!isToday && selectedDate !== null ? (
              <button
                type="button"
                onClick={() => {
                  onDateChange(null);
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
                className="text-[12px] font-semibold text-accent hover:underline"
              >
                Ke hari ini
              </button>
            ) : null}
          </div>

          <div
            id={listboxId}
            role="listbox"
            aria-label="Daftar tanggal edisi Digest"
            className="max-h-64 overflow-y-auto p-1.5"
          >
            {dateOptions.map((d) => {
              const isSelected = d === activeDate;
              const optionIsToday = d === todayWib;
              return (
                <button
                  key={d}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => handleSelectDate(d)}
                  className={`flex w-full items-center justify-between gap-2 rounded-[10px] px-3 py-2 text-left text-[13px] transition-colors ${
                    isSelected
                      ? "bg-paper font-semibold text-ink"
                      : "text-ink hover:bg-paper/70"
                  }`}
                >
                  <span className="min-w-0 truncate">
                    {optionIsToday ? (
                      <>
                        <span>Hari ini</span>
                        <span className="ml-1.5 font-normal text-ink-soft">
                          {formatWibShortDate(d)}
                        </span>
                      </>
                    ) : (
                      formatWibFullDate(d)
                    )}
                  </span>
                  {isSelected ? (
                    <Check
                      size={15}
                      strokeWidth={2}
                      className="shrink-0 text-accent"
                      aria-hidden="true"
                    />
                  ) : null}
                </button>
              );
            })}
          </div>

          {updatedAt ? (
            <div className="border-t border-line px-3.5 py-2 font-mono text-[11px] text-ink-soft">
              Diperbarui {formatWibTime(updatedAt)}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
