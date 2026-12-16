"use client";

import type { Quota } from "@/lib/api";

interface QuotaBadgeProps {
  quota: Quota;
}

export function QuotaBadge({ quota }: QuotaBadgeProps) {
  const isExhausted = quota.remaining <= 0;

  return (
    <span
      className={`inline-flex items-center rounded-full px-3 py-1 font-mono text-xs font-semibold leading-none ${
        isExhausted
          ? "bg-accent-soft text-accent"
          : "border border-line bg-paper text-ink"
      }`}
    >
      Sisa {quota.remaining}/{quota.limit}
    </span>
  );
}
