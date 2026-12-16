import { Suspense } from "react";
import { AppShell } from "@/components/shell/AppShell";
import { SkeletonCard } from "@/components/feedback/SystemStates";
import { SearchClient } from "@/components/search/SearchClient";

function SearchFallback() {
  return (
    <div className="px-5 pt-4 lg:px-8 lg:pt-8 xl:px-10">
      <div className="h-12 w-full animate-pulse rounded-full bg-line/80" />
      <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-5">
        <SkeletonCard variant="default" />
        <SkeletonCard variant="default" />
        <SkeletonCard variant="default" />
        <SkeletonCard variant="default" />
      </div>
    </div>
  );
}

export default function SearchPage() {
  return (
    <AppShell hideBottomNav maxWidth="wide">
      <Suspense fallback={<SearchFallback />}>
        <SearchClient />
      </Suspense>
    </AppShell>
  );
}
