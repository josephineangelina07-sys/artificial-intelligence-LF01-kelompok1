import { Suspense } from "react";
import { AppShell } from "@/components/shell/AppShell";
import { StandaloneFactCheckDetailClient } from "@/components/standaloneFactCheck/StandaloneFactCheckDetailClient";
import { SkeletonCard } from "@/components/feedback/SystemStates";

function CekFaktaFallback() {
  return (
    <div className="px-5 pt-5 lg:px-6 lg:pt-8">
      <div className="h-9 w-56 animate-pulse rounded bg-line/90" />
      <div className="mt-5 grid grid-cols-1 gap-3">
        <SkeletonCard variant="compact" />
        <SkeletonCard variant="compact" />
      </div>
    </div>
  );
}

async function CekFaktaContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <StandaloneFactCheckDetailClient key={id} id={id} />;
}

export default function CekFaktaDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <AppShell activeTab="factcheck">
      <Suspense fallback={<CekFaktaFallback />}>
        <CekFaktaContent params={params} />
      </Suspense>
    </AppShell>
  );
}
