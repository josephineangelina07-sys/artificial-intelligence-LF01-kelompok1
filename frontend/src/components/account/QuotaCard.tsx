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
      className="rounded-hero border border-line bg-card p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="quota-heading"
          className="font-display text-[19px] font-extrabold leading-[24px] tracking-[-0.02em] text-ink"
        >
          Kuota AI Agent Harian
        </h2>
        <span className="rounded-full bg-accent-soft px-3 py-1 font-mono text-xs font-semibold leading-none text-accent">
          {unlimited ? "Tanpa batas" : `Sisa ${quota.remaining}`}
        </span>
      </div>

      {unlimited ? (
        // No meter: there is no limit to fill, and no reset to wait for.
        <>
          <p className="mt-3 font-display text-[22px] font-bold leading-[28px] tracking-[-0.02em] text-ink">
            {formatQuotaUsageText(quota)}
          </p>
          <p className="mt-2 text-sm text-ink-soft">
            Akun developer, tidak ada batas pertanyaan harian.
          </p>
        </>
      ) : (
        <>
          <p className="mt-3 flex items-baseline gap-2">
            <span className="font-mono text-[26px] font-semibold leading-none text-ink">
              {quota.used} / {quota.limit}
            </span>
            <span className="text-sm font-medium text-ink-soft">
              pertanyaan terpakai
            </span>
          </p>

          <div
            aria-hidden="true"
            className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-paper"
          >
            <div
              className="h-full rounded-full bg-accent transition-[width] duration-300 ease-[var(--ease-expo-out)]"
              style={{ width: `${ratio}%` }}
            />
          </div>

          <p className="mt-3 font-mono text-xs text-ink-soft">
            Reset otomatis pukul {resetTime}
          </p>
        </>
      )}
    </section>
  );
}
