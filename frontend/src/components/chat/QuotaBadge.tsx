"use client";

import type { Quota } from "@/lib/api";

interface QuotaBadgeProps {
  quota: Quota;
}

export function QuotaBadge({ quota }: QuotaBadgeProps) {
  const isExhausted = quota.remaining <= 0;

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
