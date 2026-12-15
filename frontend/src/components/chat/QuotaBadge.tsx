"use client";

import type { Quota } from "@/lib/api";

interface QuotaBadgeProps {
  quota: Quota;
  /** Units the next action costs: 1 for a chat question, more for a FactCheck. */
  cost?: number;
}

export function QuotaBadge({ quota, cost = 1 }: QuotaBadgeProps) {
  const isExhausted = quota.remaining < Math.max(1, cost);

  return (
    <span
      className={`font-mono text-[11px] font-medium uppercase tracking-[0.06em] ${
        isExhausted ? "text-accent" : "text-ink-soft"
      }`}
    >
      Sisa {quota.remaining}/{quota.limit}
    </span>
  );
}
