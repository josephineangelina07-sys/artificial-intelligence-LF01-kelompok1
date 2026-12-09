import { Suspense } from "react";
import { AppShell } from "@/components/shell/AppShell";
import { SkeletonCard } from "@/components/feedback/SystemStates";
import { HomeFeedClient } from "@/components/digest/HomeFeedClient";

function HomeFeedFallback() {
  return (
    <div className="px-5 pt-5 lg:px-6 lg:pt-8">
      <div className="h-4 w-44 animate-pulse rounded bg-line/80" />
      <div className="mt-2 h-9 w-36 animate-pulse rounded bg-line/90" />
      <div className="mt-5 space-y-3.5">
        <SkeletonCard variant="featured" />
        <SkeletonCard variant="default" />
        <SkeletonCard variant="default" />
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <AppShell activeTab="home">
      <Suspense fallback={<HomeFeedFallback />}>
        <HomeFeedClient />
      </Suspense>
    </AppShell>
  );
}
