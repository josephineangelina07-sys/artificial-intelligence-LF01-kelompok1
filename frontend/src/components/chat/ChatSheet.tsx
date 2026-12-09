"use client";

import { useEffect, useId } from "react";
import { X } from "lucide-react";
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
      className="lg:hidden fixed inset-0 z-50 flex items-end bg-[var(--scrim)]"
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
        className="flex h-[78dvh] w-full flex-col rounded-t-[22px] border-t border-line bg-card shadow-[var(--shadow-card)]"
      >
        <div
          aria-hidden="true"
          className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-line-strong"
        />

        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <div className="flex items-baseline gap-2.5">
            <h2
              id={titleId}
              className="font-display text-[20px] font-semibold leading-[28px] text-ink"
            >
              Tanya AI agent
            </h2>
            {chat.state.quota ? <QuotaBadge quota={chat.state.quota} /> : null}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel AI agent"
            className="inline-flex h-11 w-11 items-center justify-center rounded-full text-ink-soft transition-colors hover:bg-bubble-agent hover:text-ink"
          >
            <X size={20} strokeWidth={1.7} aria-hidden="true" />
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
