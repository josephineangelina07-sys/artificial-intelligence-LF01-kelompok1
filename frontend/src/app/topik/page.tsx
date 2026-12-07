import type { Metadata } from "next";
import { Suspense } from "react";
import { AppShell, FeedSkeleton } from "@/components/AppShell";
import { TopikView } from "./TopikView";

export const metadata: Metadata = { title: "Topik" };

export default function TopikPage() {
  return (
    <AppShell active="topik" skipLabel="Lewati ke daftar topik">
      <Suspense
        fallback={
          <main id="main-content" className="flex-1 px-[20px] pt-20 pb-24">
            <FeedSkeleton label="Memuat topik…" />
          </main>
        }
      >
        <TopikView />
      </Suspense>
    </AppShell>
  );
}
