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
    <button
      type="button"
      disabled={loading}
      onClick={onClick}
      className="inline-flex h-11 w-full items-center justify-center rounded-card border border-line-strong bg-card px-5 text-sm font-semibold text-ink shadow-[var(--shadow-card)] transition-colors hover:border-ink disabled:opacity-60"
    >
      {loading ? "Memuat..." : "Muat lebih banyak"}
    </button>
  );
}
