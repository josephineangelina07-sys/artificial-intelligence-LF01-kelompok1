"use client";

import { BottomNav, type NavTab } from "./BottomNav";
import { TopNav } from "./TopNav";

interface AppShellProps {
  activeTab?: NavTab;
  hideBottomNav?: boolean;
  maxWidth?: "editorial" | "wide";
  children: React.ReactNode;
}

export function AppShell({
  activeTab,
  hideBottomNav = false,
  maxWidth = "editorial",
  children,
}: AppShellProps) {
  const containerClass =
    maxWidth === "wide" ? "max-w-5xl" : "max-w-3xl";

  return (
    <div className="min-h-dvh bg-paper text-ink">
      <TopNav activeTab={activeTab} />
      <main
        className={`mx-auto w-full ${containerClass} ${
          hideBottomNav ? "pb-10" : "pb-24 lg:pb-12"
        }`}
      >
        {children}
      </main>
      {hideBottomNav ? null : <BottomNav activeTab={activeTab} />}
    </div>
  );
}
