import { Suspense } from "react";
import { AppShell } from "@/components/shell/AppShell";
import { SkeletonCard } from "@/components/feedback/SystemStates";
import { HomeFeedClient } from "@/components/digest/HomeFeedClient";

function HomeFeedFallback() {
  return (
    <div className="px-5 pt-4 lg:px-8 lg:pt-6 xl:px-10">
      <div className="flex items-center justify-between gap-3 lg:hidden">
        <div className="h-9 w-32 animate-pulse rounded-lg bg-line/90" />
        <div className="flex items-center gap-2">
          <div className="h-10 w-24 animate-pulse rounded-full bg-line/80" />
          <div className="h-10 w-10 animate-pulse rounded-full bg-line/80" />
        </div>
      </div>
      <div className="hidden lg:flex lg:items-end lg:justify-between">
        <div className="h-10 w-64 animate-pulse rounded-xl bg-line/90" />
        <div className="h-10 w-28 animate-pulse rounded-full bg-line/80" />
      </div>
      <div className="mt-3.5 flex items-center gap-2 overflow-hidden lg:mt-4">
        <div className="h-10 w-24 shrink-0 animate-pulse rounded-full bg-line/90" />
        <div className="h-10 w-20 shrink-0 animate-pulse rounded-full bg-line/80" />
        <div className="h-10 w-24 shrink-0 animate-pulse rounded-full bg-line/80" />
        <div className="h-10 w-24 shrink-0 animate-pulse rounded-full bg-line/80" />
      </div>
      <div className="mt-4 space-y-3.5 lg:hidden">
        <SkeletonCard variant="lead" />
        <SkeletonCard variant="brief" />
      </div>
      <div className="mt-5 hidden lg:grid lg:grid-cols-12 lg:items-stretch lg:gap-5 xl:gap-6">
        <div className="lg:col-span-6 xl:col-span-7">
          <SkeletonCard variant="lead" />
        </div>
        <div className="flex flex-col overflow-hidden rounded-hero border border-line bg-card lg:col-span-6 xl:col-span-5">
          <div className="flex items-center justify-between border-b border-line px-6 py-4">
            <div className="h-5 w-36 animate-pulse rounded bg-line/85" />
            <div className="h-5 w-20 animate-pulse rounded-full bg-line/70" />
          </div>
          <div className="flex flex-1 flex-col divide-y divide-line">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="flex flex-1 animate-pulse items-stretch gap-4 px-6 py-4.5"
              >
                <div className="h-[92px] w-[108px] shrink-0 rounded-[14px] bg-line/75" />
                <div className="flex flex-1 flex-col justify-between py-0.5">
                  <div className="h-5 w-20 rounded-full bg-line/80" />
                  <div className="space-y-2">
                    <div className="h-4 w-11/12 rounded bg-line/90" />
                    <div className="h-4 w-3/4 rounded bg-line/80" />
                  </div>
                  <div className="h-3.5 w-28 rounded bg-line/70" />
                </div>
              </div>
            ))}
          </div>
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
