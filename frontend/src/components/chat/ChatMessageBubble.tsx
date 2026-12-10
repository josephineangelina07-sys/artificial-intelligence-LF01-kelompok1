"use client";

import type { ChatUiMessage } from "@/lib/chatHelpers";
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
          className="mt-2 flex w-full max-w-[92%] min-w-0 flex-wrap gap-1.5"
        >
          {message.citations.map((citation, idx) => (
            <a
              key={`${citation.url}-${idx}`}
              href={citation.url}
              target="_blank"
              rel="noopener noreferrer"
              title={citation.title}
              className="inline-flex max-w-full min-w-0 items-center rounded-source border border-line bg-source-bg px-2.5 py-1 text-[12px] font-medium leading-[16px] text-source-text transition-opacity hover:opacity-85"
            >
              <span className="truncate">{citation.title}</span>
            </a>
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
