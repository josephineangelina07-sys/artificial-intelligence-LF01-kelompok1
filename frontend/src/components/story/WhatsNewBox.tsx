"use client";

import { Sparkles } from "lucide-react";

interface WhatsNewBoxProps {
  whatsNew: string;
}

export function WhatsNewBox({ whatsNew }: WhatsNewBoxProps) {
  return (
    <aside
      aria-label="Perkembangan terbaru"
      className="rounded-card border border-accent/25 bg-bubble-agent/75 px-4 py-3.5"
    >
      <div className="flex items-center gap-1.5 text-accent">
        <Sparkles size={15} strokeWidth={1.7} aria-hidden="true" />
        <h2 className="font-sans text-[13px] font-semibold leading-[18px]">
          Perkembangan terbaru
        </h2>
      </div>
      <p className="mt-1.5 max-w-[65ch] text-[15px] leading-[24px] text-ink">
        {whatsNew}
      </p>
    </aside>
  );
}
