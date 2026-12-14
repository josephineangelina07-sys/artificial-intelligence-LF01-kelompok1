import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Info,
  type LucideIcon,
} from "lucide-react";
import type { FactCheckVerdict } from "@/lib/api";
import {
  buildFactCheckUrl,
  formatVerdictBadgeLabel,
  getVerdictDisplay,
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
  info: Info,
  alert: AlertTriangle,
  help: HelpCircle,
};

/** The full-size verdict pill: icon plus label, never colour alone. */
export function VerdictBadge({ verdict }: { verdict: FactCheckVerdict }) {
  const display = getVerdictDisplay(verdict);
  const Icon = ICONS[display.icon];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[13px] font-semibold ${TONE_CLASSES[display.tone]}`}
    >
      <Icon size={16} strokeWidth={1.9} aria-hidden="true" />
      <span>{display.label}</span>
    </span>
  );
}

/**
 * Compact verdict pill for Story cards, linking to the Story's FactCheck
 * section. Negative vertical margin keeps the 24px pill from growing the 11px
 * metadata row it sits in; an invisible `after:` layer widens the tap area to
 * 40px, the DESIGN.md chip minimum. Callers render nothing for unchecked
 * Stories, so those cards keep their exact layout.
 */
export function VerdictBadgeLink({
  storyId,
  verdict,
}: {
  storyId: string;
  verdict: FactCheckVerdict;
}) {
  const display = getVerdictDisplay(verdict);
  const Icon = ICONS[display.icon];
  return (
    <Link
      href={buildFactCheckUrl(storyId)}
      aria-label={formatVerdictBadgeLabel(verdict)}
      title={formatVerdictBadgeLabel(verdict)}
      className={`relative z-10 -my-1 inline-flex h-6 shrink-0 items-center gap-1 rounded-full border px-2 font-sans text-[11.5px] font-semibold normal-case leading-none tracking-normal transition-colors hover:border-current after:absolute after:inset-x-0 after:-inset-y-2 after:content-[''] ${TONE_CLASSES[display.tone]}`}
    >
      <Icon size={12} strokeWidth={2} aria-hidden="true" />
      <span className="whitespace-nowrap">{display.label}</span>
    </Link>
  );
}
