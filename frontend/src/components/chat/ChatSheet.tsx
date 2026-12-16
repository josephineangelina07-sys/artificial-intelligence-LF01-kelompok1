"use client";

import { useEffect, useId } from "react";
import { Sparkles, X } from "lucide-react";
import { QuotaBadge } from "./QuotaBadge";
import { ChatThreadView } from "./ChatThreadView";
import { useStoryChat } from "./useStoryChat";

interface ChatSheetProps {
  storyId: string;
  open: boolean;
  onClose: () => void;
  suggestedQuestions?: string[];
}

export function ChatSheet({
  storyId,
  open,
  onClose,
  suggestedQuestions,
}: ChatSheetProps) {
  const titleId = useId();
  const chat = useStoryChat({ storyId, enabled: open });

  useEffect(() => {
    if (!open) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose, open]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="lg:hidden fixed inset-0 z-50 flex items-end bg-[var(--scrim)] backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="animate-sheet-in flex h-[80dvh] w-full flex-col rounded-t-[28px] bg-card shadow-[var(--shadow-popover)]"
      >
        <div
          aria-hidden="true"
          className="mx-auto mt-2.5 h-1.5 w-11 shrink-0 rounded-full bg-line-strong"
        />

        <div className="flex items-center justify-between gap-3 border-b border-line px-4.5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-accent text-white"
            >
              <Sparkles size={15} strokeWidth={2} />
            </span>
            <h2
              id={titleId}
              className="font-display text-[19px] font-extrabold leading-[24px] tracking-[-0.02em] text-ink"
            >
              Tanya AI agent
            </h2>
            {chat.state.quota ? <QuotaBadge quota={chat.state.quota} /> : null}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel AI agent"
            className="inline-flex h-11 w-11 items-center justify-center rounded-full text-ink-soft transition-colors hover:bg-paper hover:text-ink"
          >
            <X size={20} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>

        <ChatThreadView
          storyId={storyId}
          chat={chat}
          suggestedQuestions={suggestedQuestions}
        />
      </div>
    </div>
  );
}
