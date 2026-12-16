import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthStandaloneShell } from "@/components/auth/AuthStandaloneShell";
import { LoginClient } from "@/components/auth/LoginClient";

export const metadata: Metadata = {
  title: "Masuk — NewsBit",
  description:
    "Masuk atau buat akun NewsBit untuk mempersonalisasi topik, menyimpan berita, dan bertanya ke AI agent.",
};

function LoginFallback() {
  return (
    <AuthStandaloneShell>
      <div className="mx-auto w-full max-w-[var(--container-auth)] flex-1 px-5 py-7 lg:px-8 lg:py-12 xl:px-10">
        <div className="flex flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,480px)] lg:items-start lg:gap-16 xl:gap-24">
          <div className="order-2 max-w-[580px] space-y-4 lg:order-1 lg:pt-3">
            <div className="h-9 w-4/5 animate-pulse rounded bg-line/80" />
            <div className="h-20 w-full animate-pulse rounded bg-line/60" />
            <div className="h-36 w-full animate-pulse rounded bg-line/50" />
          </div>
          <div className="order-1 mx-auto w-full max-w-[480px] rounded-card border border-line bg-card p-6 sm:p-8 lg:order-2 lg:mx-0 lg:ml-auto">
            <div className="h-8 w-48 animate-pulse rounded bg-line/80" />
            <div className="mt-5 h-11 w-full animate-pulse rounded-card bg-line/70" />
            <div className="mt-4 h-12 w-full animate-pulse rounded-card bg-line/70" />
            <div className="mt-5 h-12 w-full animate-pulse rounded-card bg-line/60" />
            <div className="mt-3 h-12 w-full animate-pulse rounded-card bg-line/60" />
          </div>
        </div>
      </div>
    </AuthStandaloneShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<LoginFallback />}>
      <LoginClient />
    </Suspense>
  );
}
