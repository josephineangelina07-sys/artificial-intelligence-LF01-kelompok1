"use client";

import { useCallback, useState } from "react";
import { addBookmark, removeBookmark } from "@/lib/api";
import { useAuth } from "@/components/auth/AuthProvider";

interface ToggleBookmarkOptions {
  storyId: string;
  isBookmarked: boolean;
  onOptimistic: (nextValue: boolean) => void;
}

export function useBookmarkToggle() {
  const { status, accessToken, openLoginPrompt, runWithAuth } = useAuth();
  const [pendingIds, setPendingIds] = useState<Set<string>>(() => new Set());
  const [bookmarkError, setBookmarkError] = useState<string | null>(null);

  const toggleBookmark = useCallback(
    async ({ storyId, isBookmarked, onOptimistic }: ToggleBookmarkOptions) => {
      if (status !== "authenticated" || !accessToken) {
        openLoginPrompt(
          "Masuk dengan Google untuk menyimpan berita ke daftar Tersimpan.",
        );
        return false;
      }

      if (pendingIds.has(storyId)) {
        return false;
      }

      const nextValue = !isBookmarked;
      setBookmarkError(null);
      setPendingIds((prev) => {
        const next = new Set(prev);
        next.add(storyId);
        return next;
      });
      onOptimistic(nextValue);

      try {
        const res = await runWithAuth<unknown>(
          (token) =>
            isBookmarked
              ? removeBookmark(storyId, token)
              : addBookmark(storyId, token),
          {
            promptReason:
              "Sesi masukmu berakhir. Masuk kembali untuk menyimpan berita.",
          },
        );
        if (res === null) {
          onOptimistic(isBookmarked);
          return false;
        }
        return true;
      } catch {
        onOptimistic(isBookmarked);
        setBookmarkError("Gagal memperbarui simpanan. Silakan coba lagi.");
        return false;
      } finally {
        setPendingIds((prev) => {
          const next = new Set(prev);
          next.delete(storyId);
          return next;
        });
      }
    },
    [accessToken, openLoginPrompt, pendingIds, runWithAuth, status],
  );

  const clearBookmarkError = useCallback(() => {
    setBookmarkError(null);
  }, []);

  return {
    pendingIds,
    bookmarkError,
    clearBookmarkError,
    toggleBookmark,
  };
}
