import type { FactCheckEvidence } from "@/lib/api";
import { getEvidenceStanceDisplay, getSourceTierLabel } from "@/lib/factCheck";
import { ICONS, TONE_CLASSES } from "./factCheckStyle";

const CHIP =
  "inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-[11.5px] leading-4";

/**
 * Stance chip ("Mendukung" / "Membantah", icon plus tone) and Source Tier
 * chip for one evidence card. Both carry text, so colour is never the only
 * signal.
 */
export function EvidenceChips({ item }: { item: FactCheckEvidence }) {
  const stance = getEvidenceStanceDisplay(item.stance);
  const Icon = ICONS[stance.icon];
  return (
    <span className="mt-2 flex flex-wrap gap-1.5">
      <span className={`${CHIP} font-semibold ${TONE_CLASSES[stance.tone]}`}>
        <Icon
          size={12}
          strokeWidth={2}
          className="shrink-0"
          aria-hidden="true"
        />
        {stance.label}
      </span>
      <span
        className={`${CHIP} border-line-strong bg-card font-medium text-ink-soft`}
      >
        <span className="truncate">{getSourceTierLabel(item)}</span>
      </span>
    </span>
  );
}
