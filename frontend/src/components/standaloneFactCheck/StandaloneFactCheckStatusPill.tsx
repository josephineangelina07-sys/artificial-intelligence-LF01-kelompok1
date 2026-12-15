import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import type { CustomFactCheckSummary } from "@/lib/api";
import { describeCustomFactCheckStatus } from "@/lib/standaloneFactCheck";

const TONE_CLASS = {
  progress: "border-line text-ink-soft",
  ready: "border-accent/30 text-accent",
  failed: "border-accent/40 text-accent",
} as const;

/** Icon plus text, so the status is never colour alone. */
export function StandaloneFactCheckStatusPill({
  check,
}: {
  check: Pick<CustomFactCheckSummary, "status">;
}) {
  const { label, tone } = describeCustomFactCheckStatus(check);
  const Icon =
    tone === "progress"
      ? Loader2
      : tone === "ready"
        ? CheckCircle2
        : AlertCircle;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border bg-paper px-2.5 py-1 font-sans text-[12px] font-semibold ${TONE_CLASS[tone]}`}
    >
      <Icon
        size={14}
        strokeWidth={1.8}
        aria-hidden="true"
        className={tone === "progress" ? "motion-safe:animate-spin" : undefined}
      />
      {label}
    </span>
  );
}
