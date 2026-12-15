import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Scale,
  type LucideIcon,
} from "lucide-react";
import type { FactCheckSummary } from "@/lib/api";
import {
  buildFactCheckUrl,
  formatAssessmentPillLabel,
  formatAssessmentPillText,
  formatConfidenceText,
  getAssessmentDisplay,
  type FactCheckIcon,
  type FactCheckTone,
} from "@/lib/factCheck";

// Each pair clears WCAG AA for small text (>= 6.5:1 tinted, 5:1 neutral).
const TONE_CLASSES: Record<FactCheckTone, string> = {
  positive: "bg-[#e3ecd6] text-[#2f5a2a] border-[#2f5a2a]/25",
  caution: "bg-[#f6e9c6] text-[#6f4a00] border-[#6f4a00]/25",
  negative: "bg-[#f7dcd3] text-[#8a2616] border-[#8a2616]/25",
  neutral: "bg-bubble-agent text-ink-soft border-line-strong",
};

const ICONS: Record<FactCheckIcon, LucideIcon> = {
  check: CheckCircle2,
  scale: Scale,
  alert: AlertTriangle,
  help: HelpCircle,
};

/**
 * The full-size Story page badge: icon plus the full Assessment label, then
 * the Confidence ("Keyakinan tinggi") when there is one. Never colour alone.
 */
export function AssessmentBadge({ summary }: { summary: FactCheckSummary }) {
  const display = getAssessmentDisplay(summary.assessment);
  const confidence = formatConfidenceText(summary);
  const Icon = ICONS[display.icon];
  return (
    <span
      className={`inline-flex max-w-full flex-wrap items-center gap-x-1.5 rounded-full border px-3 py-1 text-[13px] font-semibold ${TONE_CLASSES[display.tone]}`}
    >
      <Icon size={16} strokeWidth={1.9} aria-hidden="true" />
      <span>{display.label}</span>
      {confidence ? (
        <>
          <span aria-hidden="true">·</span>
          <span className="font-medium">{confidence}</span>
        </>
      ) : null}
    </span>
  );
}

/**
 * Compact Assessment pill for Story cards ("Didukung · Tinggi"), on its own
 * line under the headline, linking to the Story's FactCheck section. The 24px
 * pill is its own hit area (WCAG 2.5.8), so it never overlaps the headline's
 * stretched link. Callers render nothing for unchecked Stories, so those cards
 * keep their layout.
 */
export function AssessmentBadgeLink({
  storyId,
  summary,
}: {
  storyId: string;
  summary: FactCheckSummary;
}) {
  const display = getAssessmentDisplay(summary.assessment);
  const Icon = ICONS[display.icon];
  return (
    <Link
      href={buildFactCheckUrl(storyId)}
      aria-label={formatAssessmentPillLabel(summary)}
      className={`relative z-10 inline-flex h-6 max-w-full items-center gap-1 rounded-full border px-2 font-sans text-[11.5px] font-semibold normal-case leading-none tracking-normal transition-colors hover:border-current ${TONE_CLASSES[display.tone]}`}
    >
      <Icon
        size={12}
        strokeWidth={2}
        className="shrink-0"
        aria-hidden="true"
      />
      <span className="truncate">{formatAssessmentPillText(summary)}</span>
    </Link>
  );
}
