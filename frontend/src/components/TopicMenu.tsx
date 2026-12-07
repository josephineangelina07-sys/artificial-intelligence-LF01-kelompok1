"use client";

import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import type { Topic } from "@/lib/api";
import { useDismiss } from "@/lib/useDismiss";
import { ChevronDownIcon, ChevronRightIcon, PlusIcon } from "./icons";

/** `semua` = all Topics, `saya` = the user's saved Topics, else a Topic slug. */
export type TopicFilter = "semua" | "saya" | Topic["slug"];

export function TopicMenu({
  topics,
  value,
  onChange,
  showMine,
}: {
  topics: Topic[];
  value: TopicFilter;
  onChange: (value: TopicFilter) => void;
  /** Offer "Topik saya" (needs login). */
  showMine: boolean;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(wrapRef, open, close);

  const options: { value: TopicFilter; label: string }[] = [
    { value: "semua", label: "Semua" },
    ...(showMine ? [{ value: "saya" as const, label: "Topik saya" }] : []),
    ...topics.map((t) => ({ value: t.slug, label: t.name })),
  ];
  const current = options.find((o) => o.value === value) ?? options[0];

  return (
    <div ref={wrapRef} className="relative w-full">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`h-[44px] w-full rounded-full border bg-card pl-4 pr-3.5 shadow-card flex items-center justify-between gap-2 text-left press-btn hover:border-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
          open ? "border-accent" : "border-line-strong"
        }`}
      >
        <span className="font-button text-[14px] font-semibold text-ink truncate">
          Topik: {current.label}
        </span>
        <ChevronDownIcon
          size={18}
          className={`text-ink-soft shrink-0 transition-transform duration-150 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div className="absolute top-[calc(100%+6px)] left-0 right-0 z-40 rounded-[16px] bg-card border border-line-strong shadow-popover overflow-hidden text-left">
          <div
            role="listbox"
            aria-label="Filter topik berita"
            className="max-h-[320px] overflow-y-auto divide-y divide-line"
          >
            {options.map((o) => (
              <button
                key={o.value}
                type="button"
                role="option"
                aria-selected={o.value === current.value}
                onClick={() => {
                  onChange(o.value);
                  setOpen(false);
                }}
                className="min-h-[44px] w-full px-4 py-2 flex items-center justify-between gap-2 text-left hover:bg-paper transition-colors"
              >
                <span className="font-button text-[14px] font-semibold text-ink">
                  {o.label}
                </span>
                {o.value === current.value && (
                  <span
                    aria-hidden="true"
                    className="size-[6px] rounded-full bg-accent shrink-0"
                  />
                )}
              </button>
            ))}
          </div>
          <div className="border-t border-line bg-paper/50">
            <Link
              href="/topik"
              className="min-h-[44px] w-full px-4 py-2.5 flex items-center justify-between gap-2 text-accent font-button text-[14px] font-semibold hover:bg-paper transition-colors focus-visible:outline-none focus-visible:bg-paper"
            >
              <span className="inline-flex items-center gap-2">
                <PlusIcon size={16} />
                <span>Atur topik saya</span>
              </span>
              <ChevronRightIcon size={16} className="shrink-0" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
