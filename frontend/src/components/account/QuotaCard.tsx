"use client";

import type { Quota } from "@/lib/api";
import { formatQuotaUsageText, isQuotaUnlimited } from "@/lib/quota";
import { formatWibTime } from "@/lib/wib";

interface QuotaCardProps {
  quota: Quota;
}

export function QuotaCard({ quota }: QuotaCardProps) {
  const ratio = Math.min(
    100,
    Math.round((quota.used / Math.max(1, quota.limit)) * 100),
  );
  const resetTime = formatWibTime(quota.resetsAt) || "00:00 WIB";
  const unlimited = isQuotaUnlimited(quota);

  return (
    <section
      aria-labelledby="quota-heading"
      className="rounded-card border border-line bg-card p-5 shadow-[var(--shadow-card)]"
    >
      <p
        id="quota-heading"
        className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-ink-soft"
      >
        KUOTA AI AGENT HARIAN
      </p>
      <p className="mt-2 font-display text-[20px] font-semibold leading-[28px] text-ink">
        {formatQuotaUsageText(quota)}
      </p>

      {unlimited ? (
        // No meter: there is no limit to fill, and no reset to wait for.
        <p className="mt-2.5 text-sm text-ink-soft">
          Akun developer, tidak ada batas pertanyaan harian.
        </p>
      ) : (
        <>
          <div
            aria-hidden="true"
            className="mt-3 h-2 w-full overflow-hidden rounded-full bg-line"
          >
            <div
              className="h-full rounded-full bg-accent transition-[width] duration-300"
              style={{ width: `${ratio}%` }}
            />
          </div>

          <p className="mt-2.5 text-sm text-ink-soft">
            Reset otomatis pukul {resetTime}
          </p>
        </>
      )}
    </section>
  );
}
