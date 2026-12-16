import { Suspense } from "react";
import { AppShell } from "@/components/shell/AppShell";
import { StoryDetailClient } from "@/components/story/StoryDetailClient";

function StoryDetailFallback() {
  return (
    <div className="mx-auto max-w-[var(--container-desktop)] px-[22px] pt-10 lg:px-8 xl:px-10">
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_390px] xl:grid-cols-[minmax(0,1fr)_36px_440px] 2xl:grid-cols-[minmax(0,1fr)_40px_480px] lg:gap-6 2xl:gap-7">
        <div aria-hidden="true" className="animate-pulse space-y-4">
          <div className="h-3.5 w-44 rounded bg-line/80" />
          <div className="h-8 w-full rounded bg-line/90" />
          <div className="h-8 w-3/4 rounded bg-line/90" />
          <div className="mt-6 space-y-2.5">
            <div className="h-4 w-full rounded bg-line/75" />
            <div className="h-4 w-5/6 rounded bg-line/75" />
          </div>
        </div>
        <div className="hidden lg:block xl:col-start-3 h-80 animate-pulse rounded-card border border-line bg-card" />
      </div>
    </div>
  );
}

async function StoryPageContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <StoryDetailClient key={id} storyId={id} />;
}

export default function StoryDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <AppShell hideBottomNav maxWidth="full">
      <Suspense fallback={<StoryDetailFallback />}>
        <StoryPageContent params={params} />
      </Suspense>
    </AppShell>
  );
}
