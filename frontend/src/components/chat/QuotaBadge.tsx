"use client";

import type { Quota } from "@/lib/api";
import { formatQuotaBadgeText, hasQuotaFor } from "@/lib/quota";

interface QuotaBadgeProps {
  quota: Quota;
  /** Units the next action costs: 1 for a chat question, more for a FactCheck. */
  cost?: number;
}

export function QuotaBadge({ quota, cost = 1 }: QuotaBadgeProps) {
  // Unlimited (developer) quotas are never exhausted, so stay neutral.
  const isExhausted = !hasQuotaFor(quota, cost);

  return (
    <span
      className={`font-mono text-[11px] font-medium uppercase tracking-[0.06em] ${
        isExhausted ? "text-accent" : "text-ink-soft"
      }`}
    >
      {formatQuotaBadgeText(quota)}
    </span>
  );
}
