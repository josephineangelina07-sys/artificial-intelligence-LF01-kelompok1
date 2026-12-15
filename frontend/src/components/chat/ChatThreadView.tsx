"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowUp, Mail, RotateCw, Square } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { GoogleAuthButton } from "@/components/auth/GoogleAuthButton";
import { ErrorBanner } from "@/components/feedback/SystemStates";
import { buildLoginUrl } from "@/lib/authRedirect";
import { hasQuotaFor } from "@/lib/quota";
import { buildStoryChatUrl } from "@/lib/storyCard";
import { formatWibTime } from "@/lib/wib";
import { ChatMessageBubble } from "./ChatMessageBubble";
import type { useStoryChat } from "./useStoryChat";

const DEFAULT_STARTER_PROMPTS = [
  "Apa dampak nyatanya bagi masyarakat?",
  "Bagaimana kronologi lengkap peristiwa ini?",
  "Detail penting apa yang perlu dicermati?",
];

interface ChatThreadViewProps {
  storyId: string;
  chat: ReturnType<typeof useStoryChat>;
  suggestedQuestions?: string[];
}

export function ChatThreadView({
  storyId,
  chat,
  suggestedQuestions,
}: ChatThreadViewProps) {
  const { status, signInWithGoogle } = useAuth();
  const [input, setInput] = useState("");
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const { state, isLoading, reloadThread, sendMessage, stopStreaming } = chat;
  const isQuotaExhausted =
    state.rateLimitedResetsAt !== null ||
    (state.quota !== null && !hasQuotaFor(state.quota));

  const lastMessageContent = state.messages[state.messages.length - 1]?.content;

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [state.messages.length, lastMessageContent]);

  const chatReturnPath = buildStoryChatUrl(storyId);

  async function handleGuestSignIn() {
    setSigningIn(true);
    setAuthError(null);
    const res = await signInWithGoogle(chatReturnPath);
    if (res.error) {
      setAuthError(res.error);
      setSigningIn(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (state.isStreaming) {
      stopStreaming();
      return;
    }
    const text = input.trim();
    if (!text || isQuotaExhausted) return;
    setInput("");
    await sendMessage(text);
  }

  if (status === "guest") {
    return (
      <div className="flex flex-1 flex-col justify-between p-5">
        <div className="space-y-3">
          <p className="text-[15px] leading-[23px] text-ink">
            AI agent hanya menjawab berdasarkan sumber berita resmi di cerita
            ini.
          </p>
          <p className="text-sm leading-6 text-ink-soft">
            Masuk dengan Google atau email untuk bertanya dan melihat kutipan
            sumber langsung.
          </p>
          {authError ? (
            <p role="alert" className="text-sm text-accent">
              {authError}
            </p>
          ) : null}
        </div>

        <div className="mt-6 flex flex-col gap-2.5">
          <GoogleAuthButton
            loading={signingIn}
            onClick={() => void handleGuestSignIn()}
          />
          <Link
            href={buildLoginUrl(chatReturnPath)}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-card bg-accent px-5 text-[15px] font-semibold text-white shadow-[var(--shadow-cta)] transition-opacity hover:opacity-95"
          >
            <Mail size={18} strokeWidth={1.7} aria-hidden="true" />
            <span>Masuk dengan email</span>
          </Link>
        </div>
      </div>
    );
  }

  const resetTimeLabel = state.rateLimitedResetsAt
    ? formatWibTime(state.rateLimitedResetsAt) || "00:00 WIB"
    : "00:00 WIB";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 space-y-3.5">
        {isLoading || status === "loading" ? (
          <div aria-hidden="true" className="animate-pulse space-y-3">
            <div className="ml-auto h-11 w-3/5 rounded-bubble bg-line/80" />
            <div className="h-20 w-4/5 rounded-bubble bg-line/70" />
          </div>
        ) : state.loadError ? (
          <ErrorBanner message={state.loadError} onRetry={reloadThread} />
        ) : state.messages.length === 0 ? (
          <div className="space-y-4">
            <p className="text-sm leading-6 text-ink-soft">
              Tanyakan detail, dampak, atau perbedaan sudut pandang. Jawaban
              hanya bersumber dari artikel di cerita ini.
            </p>
            <div className="flex flex-col gap-2">
              {(suggestedQuestions && suggestedQuestions.length > 0
                ? suggestedQuestions
                : DEFAULT_STARTER_PROMPTS
              ).map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={isQuotaExhausted || state.isStreaming}
                  onClick={() => void sendMessage(prompt)}
                  className="min-h-11 rounded-card border border-line-strong bg-paper px-3.5 py-2.5 text-left text-sm font-semibold text-ink transition-colors hover:border-ink disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          state.messages.map((msg, idx) => (
            <ChatMessageBubble
              key={msg.id}
              message={msg}
              isSearching={
                chat.isSearching && idx === state.messages.length - 1
              }
            />
          ))
        )}

        {state.abortedNotice ? (
          <p className="text-xs text-ink-soft">{state.abortedNotice}</p>
        ) : null}

        {state.streamError ? (
          <div
            role="alert"
            className="rounded-card border border-accent/35 bg-paper p-3.5 text-sm text-ink"
          >
            <p className="leading-5">{state.streamError.message}</p>
            <button
              type="button"
              onClick={() => void sendMessage(state.streamError!.retryContent)}
              className="mt-2.5 inline-flex h-9 items-center gap-1.5 rounded-full border border-line-strong bg-card px-3.5 text-xs font-semibold text-ink transition-colors hover:border-ink"
            >
              <RotateCw size={14} strokeWidth={1.7} aria-hidden="true" />
              <span>Kirim ulang</span>
            </button>
          </div>
        ) : null}

        <div ref={scrollEndRef} />
      </div>

      <div className="border-t border-line bg-card p-3.5">
        {isQuotaExhausted ? (
          <div
            role="status"
            className="mb-3 rounded-[10px] border border-accent/30 bg-paper px-3.5 py-2.5 text-xs leading-5 text-ink"
          >
            Kuota pertanyaan harian habis. Reset pukul {resetTimeLabel}.
          </div>
        ) : null}

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="flex items-center gap-2"
        >
          <label htmlFor={`chat-input-${storyId}`} className="sr-only">
            Tanya soal berita ini
          </label>
          <input
            id={`chat-input-${storyId}`}
            type="text"
            value={input}
            maxLength={2000}
            disabled={
              state.isStreaming ||
              isQuotaExhausted ||
              status !== "authenticated"
            }
            onChange={(e) => setInput(e.target.value)}
            placeholder="Tanya soal berita ini"
            className="h-12 min-w-0 flex-1 rounded-full border border-line-strong bg-paper px-4 text-[15px] text-ink placeholder:text-ink-soft focus:border-accent focus:ring-2 focus:ring-accent/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-55"
          />

          {state.isStreaming ? (
            <button
              type="button"
              onClick={stopStreaming}
              className="inline-flex h-12 shrink-0 items-center gap-1.5 rounded-full bg-ink px-4 text-sm font-semibold text-card transition-opacity hover:opacity-90"
            >
              <Square
                size={14}
                strokeWidth={1.7}
                fill="currentColor"
                aria-hidden="true"
              />
              <span>Hentikan</span>
            </button>
          ) : (
            <button
              type="submit"
              disabled={
                !input.trim() || isQuotaExhausted || status !== "authenticated"
              }
              aria-label="Kirim pertanyaan"
              className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-accent text-white transition-opacity hover:opacity-95 disabled:opacity-40"
            >
              <ArrowUp size={20} strokeWidth={1.9} aria-hidden="true" />
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
