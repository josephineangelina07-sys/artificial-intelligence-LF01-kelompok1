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
      className={`inline-flex items-center rounded-full px-3 py-1 font-mono text-xs font-semibold leading-none ${
        isExhausted
          ? "bg-accent-soft text-accent"
          : "border border-line bg-paper text-ink"
      }`}
    >
      {formatQuotaBadgeText(quota)}
    </span>
  );
}
