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
    <div className="sticky top-0 lg:top-16 z-20 border-b border-line bg-paper/95 backdrop-blur-xs">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-[22px] lg:px-6">
        <button
          type="button"
          onClick={handleBack}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full pr-3 text-sm font-semibold text-ink transition-colors hover:text-accent"
        >
          <ArrowLeft size={18} strokeWidth={1.7} aria-hidden="true" />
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
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line-strong bg-card px-3.5 text-sm font-semibold text-ink transition-colors hover:border-ink"
          >
            {copied ? (
              <Check
                size={18}
                strokeWidth={1.7}
                className="text-source-text"
                aria-hidden="true"
              />
            ) : (
              <Share2 size={18} strokeWidth={1.7} aria-hidden="true" />
            )}
            <span>{copied ? "Tautan disalin" : "Bagikan"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
