import { Suspense } from "react";
import { AppShell } from "@/components/shell/AppShell";
import { SkeletonCard } from "@/components/feedback/SystemStates";
import { SubjectDetailClient } from "@/components/subject/SubjectDetailClient";

function SubjectFallback() {
  return (
    <div className="px-5 pt-5 lg:px-6 lg:pt-8">
      <div className="h-9 w-56 animate-pulse rounded bg-line/90" />
      <div className="mt-5 grid grid-cols-1 gap-3 lg:grid-cols-2">
        <SkeletonCard variant="compact" />
        <SkeletonCard variant="compact" />
      </div>
    </div>
  );
}

async function SubjectContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SubjectDetailClient key={id} id={id} />;
}

export default function SubjectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <AppShell>
      <Suspense fallback={<SubjectFallback />}>
        <SubjectContent params={params} />
      </Suspense>
    </AppShell>
  );
}
