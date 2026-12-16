"use client";

import { Suspense, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { buildLoginUrl } from "@/lib/authRedirect";
import type { NavTab } from "./BottomNav";

interface TopNavProps {
  activeTab?: NavTab;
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
      className="inline-flex h-10 items-center justify-center rounded-full bg-obsidian px-5 text-sm font-semibold text-white transition-[background-color,transform] duration-150 hover:bg-obsidian-hover active:scale-[0.98]"
    >
      Masuk
    </Link>
  );
}

function TopNavSearchShortcut() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (pathname === "/search") {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (
        event.key !== "/" ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.defaultPrevented
      ) {
        return;
      }

      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      event.preventDefault();
      router.push("/search");
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [pathname, router]);

  return null;
}

export function TopNav({ activeTab }: TopNavProps) {
  return (
    <header className="hidden lg:block sticky top-0 z-30 border-b border-line bg-paper/90 backdrop-blur-md">
      <Suspense fallback={null}>
        <TopNavSearchShortcut />
      </Suspense>
      <div className="mx-auto flex h-[68px] max-w-[var(--container-desktop)] items-center justify-between gap-4 px-6 lg:px-8 xl:px-10">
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

        <nav
          aria-label="Navigasi desktop"
          className="inline-flex items-center gap-1 rounded-full border border-line bg-card p-1"
        >
          {DESKTOP_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <Link
                key={tab.id}
                href={tab.href}
                aria-current={isActive ? "page" : undefined}
                className={`inline-flex h-9 items-center justify-center rounded-full px-4.5 text-sm font-semibold transition-[background-color,color,transform] duration-150 active:scale-[0.98] ${
                  isActive
                    ? "bg-obsidian text-white"
                    : "text-ink-soft hover:bg-paper hover:text-ink"
                }`}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2.5">
          <Link
            href="/search"
            className="group inline-flex h-10 items-center gap-2 rounded-full border border-line-strong bg-card px-4 text-sm font-semibold text-ink transition-[border-color,background-color,transform] duration-150 hover:border-obsidian hover:bg-white active:scale-[0.98]"
          >
            <Search
              size={16}
              strokeWidth={1.9}
              className="text-ink-soft transition-colors group-hover:text-ink"
              aria-hidden="true"
            />
            <span>Cari</span>
            <kbd className="hidden xl:inline-flex h-5 min-w-5 items-center justify-center rounded-md border border-line bg-paper px-1 font-mono text-xs font-medium leading-none text-ink-soft">
              /
            </kbd>
          </Link>

          <Suspense fallback={null}>
            <TopNavGuestAction />
          </Suspense>
        </div>
      </div>
    </header>
  );
}
