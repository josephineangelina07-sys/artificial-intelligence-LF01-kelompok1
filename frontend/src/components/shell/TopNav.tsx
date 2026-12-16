"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Search } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { buildLoginUrl } from "@/lib/authRedirect";
import type { NavTab } from "./BottomNav";

interface TopNavProps {
  activeTab?: NavTab;
  maxWidth?: "editorial" | "wide" | "frontpage";
}

const DESKTOP_TABS: Array<{ id: NavTab; label: string; href: string }> = [
  { id: "home", label: "Beranda", href: "/" },
  { id: "custom", label: "Topik Kustom", href: "/topik-kustom" },
  { id: "factcheck", label: "Cek Fakta", href: "/cek-fakta" },
  { id: "saved", label: "Tersimpan", href: "/saved" },
  { id: "account", label: "Akun", href: "/account" },
];

function TopNavGuestAction() {
  const { status } = useAuth();
  const pathname = usePathname();

  if (status !== "guest") {
    return null;
  }

  return (
    <Link
      href={buildLoginUrl(pathname)}
      className="inline-flex h-10 items-center justify-center rounded-full bg-accent px-4 text-sm font-semibold text-white transition-opacity hover:opacity-95"
    >
      Masuk
    </Link>
  );
}

export function TopNav({ activeTab, maxWidth = "wide" }: TopNavProps) {
  const innerMaxWidth = maxWidth === "frontpage" ? "max-w-6xl" : "max-w-5xl";

  return (
    <header className="hidden lg:block sticky top-0 z-30 border-b border-line bg-paper/95 backdrop-blur-xs">
      <div
        className={`mx-auto flex h-16 ${innerMaxWidth} items-center justify-between px-6`}
      >
        <Link
          href="/"
          className="font-display text-2xl font-bold tracking-[-0.02em] text-ink hover:text-accent transition-colors"
        >
          NewsBit
        </Link>

        <nav aria-label="Navigasi desktop" className="flex items-center gap-5">
          {DESKTOP_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <Link
                key={tab.id}
                href={tab.href}
                aria-current={isActive ? "page" : undefined}
                className={`relative py-2 text-sm font-semibold transition-colors ${
                  isActive ? "text-accent" : "text-ink-soft hover:text-ink"
                }`}
              >
                {tab.label}
                {isActive ? (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[13px] h-[2px] bg-accent"
                  />
                ) : null}
              </Link>
            );
          })}

          <Link
            href="/search"
            className="inline-flex h-10 items-center gap-2 rounded-full border border-line-strong bg-card px-4 text-sm font-semibold text-ink hover:border-ink transition-colors"
          >
            <Search size={18} strokeWidth={1.7} aria-hidden="true" />
            <span>Cari</span>
          </Link>

          <Suspense fallback={null}>
            <TopNavGuestAction />
          </Suspense>
        </nav>
      </div>
    </header>
  );
}
