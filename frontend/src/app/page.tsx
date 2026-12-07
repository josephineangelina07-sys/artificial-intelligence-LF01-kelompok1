import Link from "next/link";
import { Suspense } from "react";
import { AppShell, FeedSkeleton } from "@/components/AppShell";
import { SearchIcon } from "@/components/icons";
import { Beranda } from "./Beranda";

export default function HomePage() {
  return (
    <AppShell active="beranda">
      <header className="px-[20px] pt-5 pb-1 flex items-center justify-between gap-3">
        <h1
          translate="no"
          className="font-display text-[32px] leading-[40px] tracking-[-0.02em] font-bold text-ink"
        >
          NewsBit
        </h1>
        <Link
          href="/topik"
          aria-label="Cari topik"
          className="size-11 rounded-full bg-card border border-line-strong text-ink shadow-card press-btn inline-flex items-center justify-center shrink-0 hover:border-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
        >
          <SearchIcon />
        </Link>
      </header>
      <Suspense
        fallback={
          <main id="main-content" className="flex-1 px-[20px] pt-16 pb-24">
            <FeedSkeleton />
          </main>
        }
      >
        <Beranda />
      </Suspense>
    </AppShell>
  );
}
