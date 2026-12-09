"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";

interface AuthStandaloneShellProps {
  children: React.ReactNode;
}

export function AuthStandaloneShell({ children }: AuthStandaloneShellProps) {
  return (
    <div className="flex min-h-dvh flex-col bg-paper text-ink">
      <header className="border-b border-line bg-paper">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-5 lg:px-6">
          <Link
            href="/"
            className="font-display text-2xl font-bold tracking-[-0.02em] text-ink transition-colors hover:text-accent"
          >
            NewsBit
          </Link>

          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-semibold text-ink-soft transition-colors hover:text-ink"
          >
            <ArrowLeft size={17} strokeWidth={1.7} aria-hidden="true" />
            <span>Kembali ke Beranda</span>
          </Link>
        </div>
      </header>

      <main className="flex flex-1 flex-col">{children}</main>
    </div>
  );
}
