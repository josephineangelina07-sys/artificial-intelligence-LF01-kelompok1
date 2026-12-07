import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AppShell, FeedSkeleton } from "@/components/AppShell";
import { MasukView } from "./MasukView";

export const metadata: Metadata = { title: "Akun" };

export default function MasukPage() {
  return (
    <AppShell active="akun" skipLabel="Lewati ke akun">
      <header className="px-[20px] pt-5 pb-3 flex items-center justify-between gap-2">
        <h1 className="font-display text-[32px] leading-[40px] tracking-[-0.02em] font-bold text-ink">
          Akun
        </h1>
        <Link
          href="/"
          className="min-h-11 px-2 -mr-2 inline-flex items-center gap-1.5 font-button text-[14px] font-semibold text-ink-soft hover:text-ink rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Beranda
        </Link>
      </header>
      <Suspense
        fallback={
          <main id="main-content" className="flex-1 px-[20px] pb-24">
            <FeedSkeleton label="Memuat akun…" />
          </main>
        }
      >
        <MasukView />
      </Suspense>
    </AppShell>
  );
}
