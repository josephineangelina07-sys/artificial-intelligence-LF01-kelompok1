"use client";

interface WhatsNewBoxProps {
  whatsNew: string;
}

export function WhatsNewBox({ whatsNew }: WhatsNewBoxProps) {
  return (
    <aside
      aria-label="Perkembangan terbaru"
      className="rounded-card border border-accent/35 bg-card p-4 shadow-[var(--shadow-card)]"
    >
      <p className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-accent">
        APA YANG BARU
      </p>
      <p className="mt-1.5 text-[15px] leading-[24px] text-ink">{whatsNew}</p>
    </aside>
  );
}
