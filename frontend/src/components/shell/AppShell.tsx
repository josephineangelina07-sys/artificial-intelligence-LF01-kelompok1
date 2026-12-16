"use client";

import { BottomNav, type NavTab } from "./BottomNav";
import { TopNav } from "./TopNav";

interface AppShellProps {
  activeTab?: NavTab;
  hideBottomNav?: boolean;
  maxWidth?: "editorial" | "wide" | "frontpage" | "full";
  children: React.ReactNode;
}

export function AppShell({
  activeTab,
  hideBottomNav = false,
  maxWidth = "wide",
  children,
}: AppShellProps) {
  const containerClass =
    maxWidth === "full"
      ? ""
      : maxWidth === "editorial"
        ? "max-w-4xl"
        : "max-w-[var(--container-desktop)]";

  return (
    <div className="min-h-dvh bg-paper text-ink">
      <TopNav activeTab={activeTab} />
      <main
        className={`mx-auto w-full ${containerClass} ${
          hideBottomNav ? "pb-10" : "pb-28 lg:pb-12"
        }`}
      >
        {children}
      </main>
      {hideBottomNav ? null : <BottomNav activeTab={activeTab} />}
    </div>
  );
}
