"use client";

import type { ChatUiMessage } from "@/lib/chatHelpers";
import { SourceChip } from "@/components/digest/SourceChip";
import { ChatFormattedText } from "./ChatFormattedText";

interface ChatMessageBubbleProps {
  message: ChatUiMessage;
}

export function ChatMessageBubble({ message }: ChatMessageBubbleProps) {
  const isUser = message.role === "USER";

  if (isUser) {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-bubble bg-ink px-4 py-3 text-left text-[15px] leading-[23px] text-card">
          <p className="whitespace-pre-wrap break-words">{message.content}</p>
        </div>
      </div>
    );
  }

  const isWaitingFirstDelta =
    message.status === "streaming" && message.content.length === 0;

  return (
    <div className="flex flex-col items-start">
      <div className="max-w-[92%] rounded-bubble border border-line bg-bubble-agent px-4 py-3 text-ink">
        {isWaitingFirstDelta ? (
          <p className="text-sm text-ink-soft">Menulis jawaban...</p>
        ) : (
          <ChatFormattedText content={message.content} />
        )}
      </div>

      {message.citations && message.citations.length > 0 ? (
        <div
          aria-label="Kutipan sumber"
          className="mt-2 flex max-w-[92%] flex-wrap gap-1.5"
        >
          {message.citations.map((citation, idx) => (
            <SourceChip
              key={`${citation.url}-${idx}`}
              name={citation.title}
              href={citation.url}
            />
          ))}
        </div>
      ) : null}

      {message.status === "aborted" && message.statusNote ? (
        <p className="mt-1.5 text-[12px] leading-[18px] text-ink-soft">
          {message.statusNote}
        </p>
      ) : null}
    </div>
  );
}
