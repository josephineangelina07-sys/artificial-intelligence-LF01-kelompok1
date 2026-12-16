"use client";

import Link from "next/link";
import {
  Bookmark,
  Newspaper,
  ShieldCheck,
  Telescope,
  User,
} from "lucide-react";

export type NavTab = "home" | "custom" | "factcheck" | "saved" | "account";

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
  {
    id: "factcheck",
    label: "Cek Fakta",
    href: "/cek-fakta",
    Icon: ShieldCheck,
  },
  { id: "saved", label: "Tersimpan", href: "/saved", Icon: Bookmark },
  { id: "account", label: "Akun", href: "/account", Icon: User },
];

export function BottomNav({ activeTab }: BottomNavProps) {
  return (
    <nav
      aria-label="Navigasi utama"
      className="lg:hidden pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
    >
      <div className="pointer-events-auto grid w-full max-w-md grid-cols-5 items-center gap-0.5 rounded-[28px] bg-obsidian p-1.5 shadow-[var(--shadow-dock)] ring-1 ring-white/10">
        {NAV_ITEMS.map(({ id, label, href, Icon }) => {
          const isActive = activeTab === id;
          return (
            <Link
              key={id}
              href={href}
              aria-current={isActive ? "page" : undefined}
              className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-[22px] px-1 py-1.5 text-[10px] font-semibold leading-tight transition-[background-color,color,transform] duration-150 active:scale-[0.97] ${
                isActive
                  ? "bg-white text-obsidian"
                  : "text-white/80 hover:bg-white/10 hover:text-white"
              }`}
            >
              <Icon size={18} strokeWidth={2} aria-hidden="true" />
              <span className="truncate max-w-full">{label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
