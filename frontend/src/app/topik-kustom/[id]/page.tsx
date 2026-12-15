import { Suspense } from "react";
import { AppShell } from "@/components/shell/AppShell";
import { CustomDigestDetailClient } from "@/components/customDigest/CustomDigestDetailClient";
import { SkeletonCard } from "@/components/feedback/SystemStates";

function CustomDigestFallback() {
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

async function CustomDigestContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <CustomDigestDetailClient key={id} id={id} />;
}

export default function CustomDigestPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <AppShell activeTab="custom">
      <Suspense fallback={<CustomDigestFallback />}>
        <CustomDigestContent params={params} />
      </Suspense>
    </AppShell>
  );
}
