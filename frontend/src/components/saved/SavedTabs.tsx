"use client";

export type SavedTabValue = "bookmarks" | "history";

interface SavedTabsProps {
  activeTab: SavedTabValue;
  onChange: (tab: SavedTabValue) => void;
}

const TABS: Array<{ id: SavedTabValue; label: string }> = [
  { id: "bookmarks", label: "Disimpan" },
  { id: "history", label: "Riwayat Baca" },
];

export function SavedTabs({ activeTab, onChange }: SavedTabsProps) {
  return (
    <div
      role="tablist"
      aria-label="Kategori tersimpan"
      className="inline-flex rounded-full border border-line-strong bg-card p-1"
    >
      {TABS.map((tab) => {
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab.id)}
            className={`inline-flex h-10 items-center justify-center rounded-full px-4 text-sm font-semibold transition-colors ${
              isActive
                ? "bg-ink text-card"
                : "text-ink-soft hover:text-ink"
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
