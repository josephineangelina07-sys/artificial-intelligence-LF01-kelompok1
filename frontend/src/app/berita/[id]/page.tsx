import { Suspense } from "react";
import { AppShell, FeedSkeleton } from "@/components/AppShell";
import { StoryDetailView } from "./StoryDetailView";

export default function StoryPage({ params }: PageProps<"/berita/[id]">) {
  return (
    <AppShell skipLabel="Lewati ke ringkasan berita">
      <Suspense
        fallback={
          <main id="main-content" className="flex-1 px-5 pt-20 pb-28">
            <FeedSkeleton label="Memuat berita…" />
          </main>
        }
      >
        <StoryDetailView params={params} />
      </Suspense>
    </AppShell>
  );
}
