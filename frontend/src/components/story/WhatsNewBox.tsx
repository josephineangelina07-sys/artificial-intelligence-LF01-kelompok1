"use client";

import { Sparkles } from "lucide-react";

interface WhatsNewBoxProps {
  whatsNew: string;
}

export function WhatsNewBox({ whatsNew }: WhatsNewBoxProps) {
  return (
    <aside
      aria-label="Perkembangan terbaru"
      className="rounded-[20px] border border-accent/25 bg-accent-soft/80 px-4.5 py-4 lg:px-5.5 lg:py-4.5"
    >
      <div className="flex items-center gap-2 text-accent">
        <span
          aria-hidden="true"
          className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-accent text-white"
        >
          <Sparkles size={13} strokeWidth={2.1} />
        </span>
        <h2 className="font-sans text-[13.5px] font-bold leading-none">
          Perkembangan terbaru
        </h2>
      </div>
      <p className="mt-2.5 max-w-[66ch] text-[15.5px] leading-[1.6] text-ink">
        {whatsNew}
      </p>
    </aside>
  );
}
