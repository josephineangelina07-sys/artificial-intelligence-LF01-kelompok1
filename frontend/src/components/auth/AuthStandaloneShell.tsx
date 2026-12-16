"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";

interface AuthStandaloneShellProps {
  children: React.ReactNode;
}

export function AuthStandaloneShell({ children }: AuthStandaloneShellProps) {
  return (
    <div className="flex min-h-dvh flex-col bg-paper text-ink">
      <header className="border-b border-line bg-paper/90 backdrop-blur-md">
        <div className="mx-auto flex h-[68px] max-w-[var(--container-auth)] items-center justify-between px-5 lg:px-8 xl:px-10">
          <Link
            href="/"
            className="group inline-flex items-center gap-2.5 rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
          >
            <span
              aria-hidden="true"
              className="inline-flex h-9 w-9 items-center justify-center rounded-[12px] bg-obsidian font-display text-[17px] font-extrabold text-white transition-transform duration-200 ease-out motion-safe:group-hover:-rotate-6 motion-safe:group-hover:scale-105"
            >
              N
            </span>
            <span className="font-display text-[24px] font-extrabold leading-none tracking-[-0.03em] text-ink transition-colors group-hover:text-accent">
              NewsBit
            </span>
          </Link>

          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line-strong bg-card px-4.5 text-sm font-semibold text-ink transition-[border-color,transform] duration-150 hover:border-obsidian active:scale-[0.98]"
          >
            <ArrowLeft size={16} strokeWidth={1.9} aria-hidden="true" />
            <span>Kembali ke Beranda</span>
          </Link>
        </div>
      </header>

      <main className="flex flex-1 flex-col">{children}</main>
    </div>
  );
}
