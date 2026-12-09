"use client";

import type { PerspectiveComparison } from "@/lib/api";
import { SourceChip } from "@/components/digest/SourceChip";

interface PerspectiveSectionProps {
  items: PerspectiveComparison[];
}

export function PerspectiveSection({ items }: PerspectiveSectionProps) {
  if (items.length === 0) {
    return null;
  }

  return (
    <section aria-labelledby="perspective-heading" className="mt-7">
      <h2
        id="perspective-heading"
        className="font-display text-[20px] font-semibold leading-[28px] text-ink"
      >
        Perbandingan Sumber
      </h2>
      <div className="mt-3 space-y-2.5">
        {items.map((item, idx) => (
          <div
            key={`${item.sourceName}-${idx}`}
            className="rounded-card border border-line bg-card p-4 shadow-[var(--shadow-card)]"
          >
            <SourceChip name={item.sourceName} />
            <p className="mt-2 text-[14px] leading-[22px] text-ink">
              {item.angle}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
