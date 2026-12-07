"use client";

import Link from "next/link";
import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { primaryButton } from "@/components/AppShell";
import { CloseIcon, SendIcon } from "@/components/icons";
import {
  ApiError,
  type Citation,
  getChatThread,
  type Quota,
  type StoryDetail,
  streamChatMessage,
} from "@/lib/api";
import { authKey, tokenOf, useAuth } from "@/lib/auth";
import { describeError } from "@/lib/errors";
import { useApi } from "@/lib/useApi";

interface LocalMessage {
  id: string;
  role: "USER" | "ASSISTANT";
  content: string;
  citations: Citation[] | null;
  pending?: boolean;
  failed?: boolean;
}

/** Bottom sheet (~75% height) for asking the AI agent about one Story. */
export function ChatSheet({
  story,
  open,
  onClose,
  onShowSource,
}: {
  story: StoryDetail;
  open: boolean;
  onClose: () => void;
  /** Scroll the page to a source article (a citation was tapped). */
  onShowSource: (articleId: string) => void;
}) {
  const auth = useAuth();
  const token = tokenOf(auth);
  const who = authKey(auth);
  const closeRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLElement>(null);
  const drag = useRef<{ startY: number; delta: number } | null>(null);

  // Load the thread the first time the sheet opens (and after login changes).
  const [opened, setOpened] = useState(false);
  if (open && !opened) setOpened(true);
  const thread = useApi(
    opened && token ? `chat:${who}:${story.id}` : null,
    () => getChatThread(story.id, token),
  );

  const [local, setLocal] = useState<LocalMessage[]>([]);
  const [quota, setQuota] = useState<Quota | null>(null);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const messages: LocalMessage[] = [...(thread.data?.messages ?? []), ...local];
  const currentQuota = quota ?? thread.data?.quota ?? null;
  const exhausted = currentQuota !== null && currentQuota.remaining <= 0;

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => closeRef.current?.focus(), 50);
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  const messageCount = messages.length;
  const lastLength = messages.at(-1)?.content.length ?? 0;
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messageCount, lastLength]);

  function patchLocal(id: string, patch: Partial<LocalMessage>) {
    setLocal((list) => list.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  }

  async function send(e: FormEvent) {
    e.preventDefault();
    const content = input.trim();
    if (!content || !token || sending || exhausted) return;

    const stamp = Date.now();
    const userId = `local-user-${stamp}`;
    const answerId = `local-answer-${stamp}`;
    setInput("");
    setSendError(null);
    setSending(true);
    setLocal((list) => [
      ...list,
      { id: userId, role: "USER", content, citations: null },
      {
        id: answerId,
        role: "ASSISTANT",
        content: "",
        citations: null,
        pending: true,
      },
    ]);

    let answer = "";
    try {
      for await (const evt of streamChatMessage(story.id, content, token)) {
        if (evt.event === "delta") {
          answer += evt.data.text;
          patchLocal(answerId, { content: answer });
        } else if (evt.event === "sources") {
          patchLocal(answerId, { citations: evt.data.citations });
        } else if (evt.event === "message_end") {
          patchLocal(answerId, { pending: false });
          setQuota(evt.data.quota);
        } else if (evt.event === "error") {
          patchLocal(answerId, {
            pending: false,
            failed: true,
            content: `Jawaban gagal dibuat: ${evt.data.message}`,
          });
        }
      }
    } catch (err) {
      // Failed before the stream opened: drop the placeholder and say why.
      setLocal((list) => list.filter((m) => m.id !== answerId));
      if (err instanceof ApiError && err.code === "RATE_LIMITED") {
        const limit = currentQuota?.limit ?? 0;
        setQuota({
          used: limit,
          limit,
          remaining: 0,
          resetsAt: currentQuota?.resetsAt ?? "",
        });
      } else {
        setSendError(describeError(err));
      }
    } finally {
      setSending(false);
    }
  }

  function citationTarget(citation: Citation) {
    return story.sourceArticles.find((a) => a.url === citation.url);
  }

  function endDrag() {
    const d = drag.current;
    drag.current = null;
    if (sheetRef.current) sheetRef.current.style.transform = "";
    if (d && (d.delta > 90 || d.delta < 4)) onClose();
  }

  return (
    <>
      <div
        aria-hidden="true"
        onClick={onClose}
        className={`fixed inset-0 z-30 bg-scrim transition-opacity duration-200 ease-out ${
          open ? "opacity-100" : "opacity-0 pointer-events-none"
        }`}
      />
      <section
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="agent-sheet-title"
        inert={!open}
        className={`fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-[390px] h-[75dvh] max-h-[640px] bg-card rounded-t-[22px] border-t border-line shadow-[0_-8px_32px_rgba(42,36,32,0.14)] flex flex-col transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          open
            ? "translate-y-0 opacity-100"
            : "translate-y-full opacity-0 pointer-events-none"
        }`}
      >
        <div className="flex flex-col border-b border-line">
          <button
            type="button"
            aria-label="Geser ke bawah atau ketuk untuk menutup panel AI agent"
            onPointerDown={(e) => {
              drag.current = { startY: e.clientY, delta: 0 };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (!drag.current || !sheetRef.current) return;
              drag.current.delta = Math.max(0, e.clientY - drag.current.startY);
              sheetRef.current.style.transform = `translateY(${drag.current.delta}px)`;
            }}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            className="min-h-11 w-full flex items-center justify-center touch-none cursor-grab active:cursor-grabbing rounded-t-[22px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <span
              aria-hidden="true"
              className="w-[40px] h-[4px] bg-line-strong rounded-full"
            />
          </button>
          <div className="px-[20px] pb-3 flex items-start justify-between gap-2">
            <div className="flex flex-col text-left min-w-0">
              <h2
                id="agent-sheet-title"
                className="font-heading text-[20px] leading-[28px] tracking-[-0.01em] font-semibold text-ink"
              >
                Tanya AI agent
              </h2>
              {currentQuota && (
                <span className="font-meta text-[11px] leading-[16px] text-ink-soft tabular-nums">
                  Sisa kuota: {currentQuota.remaining}/{currentQuota.limit}{" "}
                  pertanyaan hari ini
                </span>
              )}
            </div>
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label="Tutup panel AI agent"
              className="size-11 -mt-1 -mr-2 rounded-full text-ink-soft hover:text-ink press-btn inline-flex items-center justify-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <CloseIcon />
            </button>
          </div>
        </div>

        <div
          ref={listRef}
          aria-live="polite"
          className="flex-1 overflow-y-auto overscroll-contain px-[20px] py-4 flex flex-col gap-3 bg-card"
        >
          {!token ? (
            <SheetNote>
              {auth.status === "unavailable"
                ? "Login belum dikonfigurasi (isi NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_ANON_KEY di .env.local)."
                : "Masuk gratis untuk bertanya ke AI agent tentang berita ini."}
            </SheetNote>
          ) : thread.loading ? (
            <SheetNote>Memuat percakapan…</SheetNote>
          ) : thread.error !== undefined ? (
            <SheetNote>
              Percakapan gagal dimuat. {describeError(thread.error)}{" "}
              <button
                type="button"
                onClick={thread.reload}
                className="font-semibold text-accent underline"
              >
                Coba lagi
              </button>
            </SheetNote>
          ) : messages.length === 0 ? (
            <SheetNote>
              Tanyakan apa saja tentang berita ini. Jawaban hanya diambil dari
              sumber yang dirangkum.
            </SheetNote>
          ) : (
            messages.map((m) =>
              m.role === "USER" ? (
                <div
                  key={m.id}
                  className="self-end max-w-[82%] bg-ink text-card rounded-[16px] rounded-br-[4px] px-4 py-3 text-left"
                >
                  <p className="font-body text-[15px] leading-[23px] text-pretty whitespace-pre-wrap">
                    {m.content}
                  </p>
                </div>
              ) : (
                <div
                  key={m.id}
                  className="self-start w-full bg-bubble-agent border border-line rounded-[16px] rounded-bl-[4px] p-4 flex flex-col gap-3 text-left"
                >
                  <p
                    className={`font-body text-[15px] leading-[23px] text-pretty whitespace-pre-wrap ${
                      m.failed ? "text-accent" : "text-ink"
                    }`}
                  >
                    {m.content ||
                      (m.pending ? "Mencari jawaban di konteks berita…" : "")}
                  </p>
                  {m.citations && m.citations.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {m.citations.map((c) => {
                        const target = citationTarget(c);
                        const chip =
                          "inline-flex items-center rounded-full bg-source-bg text-source-text border border-source-text/15 px-[10px] py-[4px] font-meta text-[11px] leading-[14px] font-medium uppercase tracking-[0.06em] hover:underline";
                        return target ? (
                          <button
                            key={c.url}
                            type="button"
                            title={c.title}
                            onClick={() => onShowSource(target.id)}
                            className={chip}
                          >
                            <span translate="no">{target.sourceName}</span>
                          </button>
                        ) : (
                          <a
                            key={c.url}
                            href={c.url}
                            title={c.title}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={chip}
                          >
                            <span translate="no">{hostOf(c.url)}</span>
                          </a>
                        );
                      })}
                    </div>
                  )}
                </div>
              ),
            )
          )}
          {sendError && (
            <p
              role="alert"
              className="font-body text-[13px] text-accent font-semibold"
            >
              {sendError}
            </p>
          )}
        </div>

        {!token ? (
          <div className="bg-bubble-agent border-t border-line px-[20px] pt-3 pb-[max(14px,env(safe-area-inset-bottom))]">
            <Link href="/masuk" className={primaryButton}>
              Masuk akun gratis
            </Link>
          </div>
        ) : exhausted ? (
          <div
            role="alert"
            className="bg-bubble-agent border-t border-line px-[20px] pt-3 pb-[max(14px,env(safe-area-inset-bottom))] flex flex-col items-start gap-2.5 text-left"
          >
            <p className="font-body text-[14px] leading-[22px] text-ink text-pretty">
              Kuota harian habis (0/{currentQuota?.limit}). Kuota direset pukul
              00:00 WIB.
            </p>
          </div>
        ) : (
          <form
            onSubmit={send}
            className="px-[20px] pt-3 pb-[max(14px,env(safe-area-inset-bottom))] border-t border-line bg-card flex items-center gap-2"
          >
            <label htmlFor="ai-chat-input" className="sr-only">
              Tanya soal berita ini
            </label>
            <input
              id="ai-chat-input"
              type="text"
              autoComplete="off"
              enterKeyHint="send"
              placeholder="Tanya soal berita ini"
              value={input}
              maxLength={2000}
              onChange={(e) => setInput(e.target.value)}
              className="h-[48px] flex-1 min-w-0 rounded-full border border-line-strong bg-paper px-4 font-body text-[15px] text-ink placeholder:text-ink-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:border-accent"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              aria-label="Kirim"
              className="size-[48px] shrink-0 rounded-full bg-accent text-white shadow-cta inline-flex items-center justify-center press-btn disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-card"
            >
              <SendIcon />
            </button>
          </form>
        )}
      </section>
    </>
  );
}

function SheetNote({ children }: { children: ReactNode }) {
  return (
    <p className="font-body text-[14px] leading-[22px] text-ink-soft text-pretty">
      {children}
    </p>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "Sumber";
  }
}
