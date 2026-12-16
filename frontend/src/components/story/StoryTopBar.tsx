"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, Share2 } from "lucide-react";
import { BookmarkButton } from "@/components/digest/BookmarkButton";

interface StoryTopBarProps {
  storyTitle: string;
  isBookmarked: boolean;
  bookmarkPending?: boolean;
  onToggleBookmark: () => void;
}

export function StoryTopBar({
  storyTitle,
  isBookmarked,
  bookmarkPending = false,
  onToggleBookmark,
}: StoryTopBarProps) {
  const router = useRouter();
  const [copied, setCopied] = useState(false);

  function handleBack() {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
      return;
    }
    router.push("/");
  }

  async function handleShare() {
    const url = typeof window !== "undefined" ? window.location.href : "";
    if (!url) return;

    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ title: storyTitle, url });
        return;
      } catch (err: unknown) {
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }
      }
    }

    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked in non-HTTPS contexts
    }
  }

  return (
    <div className="sticky top-0 lg:top-[68px] z-20 border-b border-line bg-paper/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[var(--container-desktop)] items-center justify-between gap-3 px-[22px] lg:px-8 xl:px-10">
        <button
          type="button"
          onClick={handleBack}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line-strong bg-card px-4 text-sm font-semibold text-ink transition-[border-color,transform] duration-150 hover:border-obsidian active:scale-[0.98]"
        >
          <ArrowLeft size={16} strokeWidth={1.9} aria-hidden="true" />
          <span>Kembali</span>
        </button>

        <div className="flex items-center gap-2">
          <BookmarkButton
            isBookmarked={isBookmarked}
            storyTitle={storyTitle}
            pending={bookmarkPending}
            showLabel
            onClick={onToggleBookmark}
          />

          <button
            type="button"
            onClick={() => void handleShare()}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold transition-[border-color,background-color,color,transform] duration-150 active:scale-[0.98] ${
              copied
                ? "border-source-text/25 bg-source-bg text-source-text"
                : "border-line-strong bg-card text-ink hover:border-obsidian"
            }`}
          >
            {copied ? (
              <Check size={17} strokeWidth={2.1} aria-hidden="true" />
            ) : (
              <Share2 size={17} strokeWidth={1.9} aria-hidden="true" />
            )}
            <span>{copied ? "Tautan disalin" : "Bagikan"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
