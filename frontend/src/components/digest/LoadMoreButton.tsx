"use client";

interface LoadMoreButtonProps {
  hasMore: boolean;
  loading: boolean;
  onClick: () => void;
}

export function LoadMoreButton({
  hasMore,
  loading,
  onClick,
}: LoadMoreButtonProps) {
  if (!hasMore) {
    return null;
  }

  return (
    <div className="flex justify-center">
      <button
        type="button"
        disabled={loading}
        onClick={onClick}
        className="inline-flex h-12 w-full sm:w-auto sm:min-w-[240px] items-center justify-center rounded-full border border-line-strong bg-card px-6 text-sm font-semibold text-ink transition-[background-color,border-color,color,transform] duration-150 hover:border-obsidian hover:bg-obsidian hover:text-white active:scale-[0.985] disabled:opacity-60"
      >
        {loading ? "Memuat..." : "Muat lebih banyak"}
      </button>
    </div>
  );
}
