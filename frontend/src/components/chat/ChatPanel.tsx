"use client";

import type { Ref } from "react";
import { Sparkles } from "lucide-react";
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
      className="hidden lg:flex lg:flex-col sticky top-[140px] h-[calc(100dvh-10.25rem)] min-h-[480px] max-h-[820px] overflow-hidden rounded-hero border border-line bg-card focus:ring-2 focus:ring-accent/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-accent text-white"
          >
            <Sparkles size={15} strokeWidth={2} />
          </span>
          <h2 className="font-display text-[19px] font-extrabold leading-[24px] tracking-[-0.02em] text-ink">
            Tanya AI agent
          </h2>
        </div>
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
