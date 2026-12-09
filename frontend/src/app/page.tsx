import { Suspense } from "react";
import { AppShell } from "@/components/shell/AppShell";
import { SkeletonCard } from "@/components/feedback/SystemStates";
import { HomeFeedClient } from "@/components/digest/HomeFeedClient";

function HomeFeedFallback() {
  return (
    <div className="px-5 pt-3.5 lg:px-6 lg:pt-4">
      <div className="flex items-center justify-between gap-3 lg:hidden">
        <div className="h-8 w-28 animate-pulse rounded bg-line/90" />
        <div className="flex items-center gap-2">
          <div className="h-10 w-24 animate-pulse rounded-full bg-line/80" />
          <div className="h-10 w-10 animate-pulse rounded-full bg-line/80" />
        </div>
      </div>
      <div className="mt-3 flex items-center gap-2 overflow-hidden lg:mt-0">
        <div className="h-10 w-24 shrink-0 animate-pulse rounded-full bg-line/90" />
        <div className="h-10 w-20 shrink-0 animate-pulse rounded-full bg-line/80" />
        <div className="h-10 w-24 shrink-0 animate-pulse rounded-full bg-line/80" />
        <div className="h-10 w-24 shrink-0 animate-pulse rounded-full bg-line/80" />
        <div className="ml-auto hidden h-10 w-24 shrink-0 animate-pulse rounded-full bg-line/90 lg:block" />
      </div>
      <div className="mt-4 space-y-3 lg:hidden">
        <SkeletonCard variant="lead" />
        <SkeletonCard variant="brief" />
      </div>
      <div className="mt-4 hidden lg:grid lg:grid-cols-12 lg:gap-4">
        <div className="lg:col-span-7">
          <SkeletonCard variant="lead" />
        </div>
        <div className="flex flex-col gap-3 lg:col-span-5">
          <SkeletonCard variant="brief" />
          <SkeletonCard variant="brief" />
          <SkeletonCard variant="brief" />
          <SkeletonCard variant="brief" />
        </div>
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <AppShell activeTab="home" maxWidth="frontpage">
      <Suspense fallback={<HomeFeedFallback />}>
        <HomeFeedClient />
      </Suspense>
    </AppShell>
  );
}
