import { Suspense } from "react";
import { AppShell } from "@/components/shell/AppShell";
import { SkeletonCard } from "@/components/feedback/SystemStates";
import { SavedClient } from "@/components/saved/SavedClient";

function SavedFallback() {
  return (
    <div className="px-5 pt-5 lg:px-6 lg:pt-8">
      <div className="h-9 w-40 animate-pulse rounded bg-line/90" />
      <div className="mt-5 grid grid-cols-1 gap-3 lg:grid-cols-2">
        <SkeletonCard variant="compact" />
        <SkeletonCard variant="compact" />
      </div>
    </div>
  );
}

export default function SavedPage() {
  return (
    <AppShell activeTab="saved">
      <Suspense fallback={<SavedFallback />}>
        <SavedClient />
      </Suspense>
    </AppShell>
  );
}
