import {
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Scale,
  type LucideIcon,
} from "lucide-react";
import type { FactCheckIcon, FactCheckTone } from "@/lib/factCheck";

// Each pair clears WCAG AA for small text (>= 6.5:1 tinted, 5:1 neutral).
export const TONE_CLASSES: Record<FactCheckTone, string> = {
  positive: "bg-[#e3ecd6] text-[#2f5a2a] border-[#2f5a2a]/25",
  caution: "bg-[#f6e9c6] text-[#6f4a00] border-[#6f4a00]/25",
  negative: "bg-[#f7dcd3] text-[#8a2616] border-[#8a2616]/25",
  neutral: "bg-bubble-agent text-ink-soft border-line-strong",
};

export const ICONS: Record<FactCheckIcon, LucideIcon> = {
  check: CheckCircle2,
  scale: Scale,
  alert: AlertTriangle,
  help: HelpCircle,
};
