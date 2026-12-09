"use client";

import type { Ref } from "react";
import { QuotaBadge } from "./QuotaBadge";
import { ChatThreadView } from "./ChatThreadView";
import { useStoryChat } from "./useStoryChat";

interface ChatPanelProps {
  storyId: string;
  panelRef?: Ref<HTMLElement>;
  suggestedQuestions?: string[];
}

export function ChatPanel({
  storyId,
  panelRef,
  suggestedQuestions,
}: ChatPanelProps) {
  const chat = useStoryChat({ storyId, enabled: true });

  return (
    <aside
      ref={panelRef}
      tabIndex={-1}
      aria-label="Panel AI agent"
      className="hidden lg:flex lg:flex-col sticky top-36 h-[calc(100dvh-10.5rem)] min-h-[420px] max-h-[680px] overflow-hidden rounded-card border border-line bg-card shadow-[var(--shadow-card)] focus:ring-2 focus:ring-accent/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3.5">
        <h2 className="font-display text-[20px] font-semibold leading-[28px] text-ink">
          Tanya AI agent
        </h2>
        {chat.state.quota ? <QuotaBadge quota={chat.state.quota} /> : null}
      </div>

      <ChatThreadView
        storyId={storyId}
        chat={chat}
        suggestedQuestions={suggestedQuestions}
      />
    </aside>
  );
}
