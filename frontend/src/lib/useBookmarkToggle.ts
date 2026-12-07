"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { addBookmark, ApiError, removeBookmark } from "./api";
import { tokenOf, useAuth } from "./auth";

interface Bookmarkable {
  id: string;
  isBookmarked: boolean;
}

/**
 * Pin (bookmark) toggling with an optimistic update. Signed-out readers are
 * sent to /masuk, since bookmarks need an account.
 */
export function useBookmarkToggle() {
  const auth = useAuth();
  const router = useRouter();
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});

  const isBookmarked = (story: Bookmarkable) =>
    overrides[story.id] ?? story.isBookmarked;

  async function toggle(story: Bookmarkable) {
    const token = tokenOf(auth);
    if (!token) {
      router.push("/masuk");
      return;
    }
    const next = !isBookmarked(story);
    setOverrides((o) => ({ ...o, [story.id]: next }));
    try {
      if (next) {
        await addBookmark(story.id, token);
      } else {
        await removeBookmark(story.id, token);
      }
    } catch (err) {
      setOverrides((o) => ({ ...o, [story.id]: !next }));
      if (
        err instanceof ApiError &&
        (err.code === "UNAUTHORIZED" || err.code === "TOKEN_EXPIRED")
      ) {
        router.push("/masuk");
      }
    }
  }

  return { isBookmarked, toggle };
}
