"use client";

import Link from "next/link";
import { Bookmark, Newspaper, Telescope, User } from "lucide-react";

export type NavTab = "home" | "custom" | "saved" | "account";

interface BottomNavProps {
  activeTab?: NavTab;
}

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  href: string;
  Icon: typeof Newspaper;
}> = [
  { id: "home", label: "Beranda", href: "/", Icon: Newspaper },
  {
    id: "custom",
    label: "Topik Kustom",
    href: "/topik-kustom",
    Icon: Telescope,
  },
  { id: "saved", label: "Tersimpan", href: "/saved", Icon: Bookmark },
  { id: "account", label: "Akun", href: "/account", Icon: User },
];

export function BottomNav({ activeTab }: BottomNavProps) {
  return (
    <nav
      aria-label="Navigasi utama"
      className="lg:hidden fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card/95 backdrop-blur-xs"
    >
      <div className="mx-auto grid max-w-lg grid-cols-4">
        {NAV_ITEMS.map(({ id, label, href, Icon }) => {
          const isActive = activeTab === id;
          return (
            <Link
              key={id}
              href={href}
              aria-current={isActive ? "page" : undefined}
              className={`flex min-h-[56px] flex-col items-center justify-center gap-1 px-2 py-2 text-[11px] font-semibold transition-colors ${
                isActive ? "text-accent" : "text-ink-soft hover:text-ink"
              }`}
            >
              <Icon size={20} strokeWidth={1.7} aria-hidden="true" />
              <span>{label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
