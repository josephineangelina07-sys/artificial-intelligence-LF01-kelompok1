"use client";

import { ArrowUpRight, Globe } from "lucide-react";
import type { Citation } from "@/lib/api";
import { groupCitationsByKind, type ChatUiMessage } from "@/lib/chatHelpers";
import { ChatFormattedText } from "./ChatFormattedText";

interface ChatMessageBubbleProps {
  message: ChatUiMessage;
  /** True while the agent searches the web for this (streaming) answer. */
  isSearching?: boolean;
}

const CHIP_CLASS =
  "inline-flex max-w-full min-w-0 items-center rounded-source border border-line bg-source-bg px-2.5 py-1 text-[12px] font-medium leading-[16px] text-source-text transition-opacity hover:opacity-85";

function WebCitationChip({ citation }: { citation: Citation }) {
  const siteName = citation.siteName?.trim() || citation.title;
  return (
    <a
      href={citation.url}
      target="_blank"
      rel="noopener noreferrer"
      title={citation.title}
      aria-label={`Sumber web: ${siteName}, ${citation.title}`}
      className={`${CHIP_CLASS} gap-1`}
    >
      <Globe aria-hidden="true" size={12} className="shrink-0" />
      <span className="truncate">
        <span className="font-semibold">{siteName}</span>
        {citation.title !== siteName ? ` · ${citation.title}` : null}
      </span>
    </a>
  );
}

export function ChatMessageBubble({
  message,
  isSearching = false,
}: ChatMessageBubbleProps) {
  const isUser = message.role === "USER";

  if (isUser) {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-bubble rounded-br-[6px] bg-obsidian px-4 py-3 text-left text-[15px] leading-[23px] text-white">
          <p className="whitespace-pre-wrap break-words">{message.content}</p>
        </div>
      </div>
    );
  }

  const isWaitingFirstDelta =
    message.status === "streaming" && message.content.length === 0;
  const { sources, web } = groupCitationsByKind(message.citations);

  return (
    <div className="flex flex-col items-start">
      <div className="max-w-[92%] rounded-bubble rounded-bl-[6px] border border-line bg-bubble-agent px-4 py-3 text-ink">
        {isWaitingFirstDelta && !isSearching ? (
          <div className="flex items-center gap-2 py-0.5">
            <span aria-hidden="true" className="inline-flex items-center gap-1">
              <span
                className="animate-typing-dot h-1.5 w-1.5 rounded-full bg-accent"
                style={{ animationDelay: "0ms" }}
              />
              <span
                className="animate-typing-dot h-1.5 w-1.5 rounded-full bg-accent"
                style={{ animationDelay: "180ms" }}
              />
              <span
                className="animate-typing-dot h-1.5 w-1.5 rounded-full bg-accent"
                style={{ animationDelay: "360ms" }}
              />
            </span>
            <span className="text-sm font-medium text-ink-soft">
              Menulis jawaban...
            </span>
          </div>
        ) : null}
        {message.content.length > 0 ? (
          <ChatFormattedText content={message.content} />
        ) : null}
        {/* Also shown under text the model wrote before deciding to search. */}
        {isSearching ? (
          <p
            role="status"
            className={`inline-flex items-center gap-1.5 text-sm text-ink-soft${
              message.content.length > 0 ? " mt-2" : ""
            }`}
          >
            <Globe
              aria-hidden="true"
              size={14}
              className="shrink-0 animate-pulse motion-reduce:animate-none"
            />
            Mencari di web…
          </p>
        ) : null}
      </div>

      {sources.length > 0 || web.length > 0 ? (
        <div
          aria-label="Kutipan sumber"
          className="mt-2 flex w-full max-w-[92%] min-w-0 flex-wrap gap-1.5"
        >
          {sources.map((citation, idx) => (
            <a
              key={`${citation.url}-${idx}`}
              href={citation.url}
              target="_blank"
              rel="noopener noreferrer"
              title={citation.title}
              className="group inline-flex max-w-full min-w-0 items-center gap-1 rounded-full border border-accent/25 bg-accent-soft px-3 py-1 text-xs font-semibold leading-[16px] text-accent transition-colors hover:border-accent hover:bg-accent hover:text-white"
            >
              <span className="truncate">{citation.title}</span>
              <ArrowUpRight
                size={13}
                strokeWidth={2}
                aria-hidden="true"
                className="shrink-0"
              />
            </a>
          ))}
          {web.map((citation, idx) => (
            <WebCitationChip
              key={`web-${citation.url}-${idx}`}
              citation={citation}
            />
          ))}
        </div>
      ) : null}

      {message.status === "aborted" && message.statusNote ? (
        <p className="mt-1.5 text-xs leading-[18px] text-ink-soft">
          {message.statusNote}
        </p>
      ) : null}
    </div>
  );
}
