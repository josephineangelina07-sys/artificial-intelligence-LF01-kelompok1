import type { Metadata } from "next";
import { Suspense } from "react";
import { AppShell, FeedSkeleton } from "@/components/AppShell";
import { TersimpanView } from "./TersimpanView";

export const metadata: Metadata = { title: "Tersimpan" };

export default function TersimpanPage() {
  return (
    <AppShell active="tersimpan" skipLabel="Lewati ke daftar tersimpan">
      <Suspense
        fallback={
          <main id="main-content" className="flex-1 px-[20px] pt-28 pb-24">
            <FeedSkeleton label="Memuat tersimpan…" />
          </main>
        }
      >
        <TersimpanView />
      </Suspense>
    </AppShell>
  );
}
