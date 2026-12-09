import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthStandaloneShell } from "@/components/auth/AuthStandaloneShell";
import { ResetPasswordClient } from "@/components/auth/ResetPasswordClient";

export const metadata: Metadata = {
  title: "Atur Ulang Kata Sandi — NewsBit",
  description: "Tetapkan kata sandi baru untuk akun NewsBit kamu.",
};

function ResetPasswordFallback() {
  return (
    <AuthStandaloneShell>
      <div className="mx-auto flex w-full max-w-5xl flex-1 items-center justify-center px-5 py-10">
        <div className="w-full max-w-[460px] rounded-card border border-line bg-card p-6 shadow-[var(--shadow-card)] sm:p-8">
          <div className="h-7 w-48 animate-pulse rounded bg-line/80" />
          <div className="mt-4 h-12 w-full animate-pulse rounded-card bg-line/60" />
          <div className="mt-3 h-12 w-full animate-pulse rounded-card bg-line/60" />
        </div>
      </div>
    </AuthStandaloneShell>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<ResetPasswordFallback />}>
      <ResetPasswordClient />
    </Suspense>
  );
}
