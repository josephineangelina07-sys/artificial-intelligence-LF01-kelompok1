import { Suspense } from "react";
import { AuthStandaloneShell } from "@/components/auth/AuthStandaloneShell";
import { CallbackClient } from "./CallbackClient";

function CallbackFallback() {
  return (
    <AuthStandaloneShell>
      <div className="mx-auto flex w-full max-w-5xl flex-1 items-center justify-center px-5 py-10">
        <div className="w-full max-w-md rounded-card border border-line bg-card p-6 shadow-[var(--shadow-card)]">
          <p className="font-display text-lg font-semibold text-ink">
            Menyelesaikan masuk...
          </p>
          <p className="mt-1 text-sm text-ink-soft">
            Menyiapkan sesi NewsBit kamu.
          </p>
        </div>
      </div>
    </AuthStandaloneShell>
  );
}

export default function AuthCallbackPage() {
  return (
    <Suspense fallback={<CallbackFallback />}>
      <CallbackClient />
    </Suspense>
  );
}
