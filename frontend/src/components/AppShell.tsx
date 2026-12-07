import Link from "next/link";
import type { ReactNode } from "react";
import { BookmarkIcon, HashIcon, HomeIcon, UserIcon } from "./icons";

export type NavTab = "beranda" | "topik" | "tersimpan" | "akun";

const TABS: { tab: NavTab; href: string; label: string; icon: ReactNode }[] = [
  { tab: "beranda", href: "/", label: "Beranda", icon: <HomeIcon /> },
  { tab: "topik", href: "/topik", label: "Topik", icon: <HashIcon /> },
  {
    tab: "tersimpan",
    href: "/tersimpan",
    label: "Tersimpan",
    icon: <BookmarkIcon />,
  },
  { tab: "akun", href: "/masuk", label: "Akun", icon: <UserIcon /> },
];

/** Mobile column (390 px) with skip link and, unless `active` is omitted, the bottom nav. */
export function AppShell({
  active,
  skipLabel = "Lewati ke konten utama",
  children,
}: {
  active?: NavTab;
  skipLabel?: string;
  children: ReactNode;
}) {
  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 bg-ink text-card rounded-[10px] px-3 py-2 font-button text-[14px] font-semibold"
      >
        {skipLabel}
      </a>
      <div className="w-full max-w-[390px] mx-auto min-h-dvh flex flex-col bg-paper relative min-[391px]:border-x min-[391px]:border-line">
        {children}
        {active && <BottomNav active={active} />}
      </div>
    </>
  );
}

function BottomNav({ active }: { active: NavTab }) {
  return (
    <nav
      aria-label="Navigasi utama"
      className="fixed inset-x-0 bottom-0 z-20 mx-auto w-full max-w-[390px] bg-card border-t border-line px-2 pt-2 pb-[max(8px,env(safe-area-inset-bottom))] grid grid-cols-4"
    >
      {TABS.map(({ tab, href, label, icon }) => {
        const current = tab === active;
        return (
          <Link
            key={tab}
            href={href}
            aria-current={current ? "page" : undefined}
            className={`min-h-11 flex flex-col items-center justify-center gap-1 rounded-[10px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
              current
                ? "text-accent font-semibold"
                : "text-ink-soft hover:text-ink"
            }`}
          >
            {icon}
            <span className="text-[11px] leading-[14px]">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

/** Card for empty, error and sign-in prompts. */
export function StateCard({
  label,
  tone = "soft",
  children,
  action,
}: {
  label: string;
  tone?: "soft" | "accent";
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div
      role={tone === "accent" ? "alert" : undefined}
      className="bg-card border border-line rounded-[16px] shadow-card p-5 flex flex-col items-start gap-3 text-left"
    >
      <span
        className={`font-button text-[12px] leading-[16px] font-semibold ${
          tone === "accent" ? "text-accent" : "text-ink-soft"
        }`}
      >
        {label}
      </span>
      <p className="font-body text-[15px] leading-[23px] text-ink text-pretty">
        {children}
      </p>
      {action}
    </div>
  );
}

export const primaryButton =
  "h-11 px-5 rounded-[12px] bg-accent text-white shadow-cta font-button text-[14px] font-semibold inline-flex items-center justify-center press-btn disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-card";

export const secondaryButton =
  "h-11 px-4 rounded-full border border-line-strong bg-paper text-ink font-button text-[14px] font-semibold inline-flex items-center justify-center press-btn hover:border-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

export function FeedSkeleton({ label = "Memuat rangkuman berita…" }) {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-4">
      <span className="sr-only">{label}</span>
      <div className="bg-card border border-line rounded-[16px] shadow-card p-5 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="h-3.5 w-20 bg-line rounded" />
          <div className="h-3.5 w-16 bg-line rounded" />
        </div>
        <div className="h-6 w-full bg-line rounded" />
        <div className="h-6 w-3/4 bg-line rounded" />
        <div className="flex flex-col gap-2">
          <div className="h-4 w-full bg-line rounded" />
          <div className="h-4 w-11/12 bg-line rounded" />
        </div>
        <div className="flex items-center justify-between pt-1">
          <div className="flex gap-1.5">
            <div className="h-6 w-24 bg-line rounded-full" />
            <div className="h-6 w-14 bg-line rounded-full" />
          </div>
          <div className="h-3.5 w-12 bg-line rounded" />
        </div>
      </div>
      <div className="bg-card border border-line rounded-[16px] shadow-card p-5 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="h-3.5 w-20 bg-line rounded" />
          <div className="h-3.5 w-12 bg-line rounded" />
        </div>
        <div className="h-5 w-full bg-line rounded" />
        <div className="h-4 w-5/6 bg-line rounded" />
      </div>
    </div>
  );
}
