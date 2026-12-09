import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useNewsBit } from '../context/NewsBitContext';
import QuotaRing from './QuotaRing';
import AnimatedList from './effects/AnimatedList';
import BlurHighlight from './effects/BlurHighlight';
import ScrollBend, { ScrollBendItem } from './effects/ScrollBend';
import { AnimatedBookmarkIcon, CloseIcon, SendIcon } from './Icons';

export default function AgentBottomSheet({
  article,
  isOpen,
  onClose,
  onJumpToSource,
  returnFocusRef,
}) {
  const {
    isLoggedIn,
    chatRemaining,
    maxChatQuota,
    chatPins,
    toggleChatPin,
    consumeChatQuota,
  } = useNewsBit();

  const reducedMotion = useReducedMotion();
  const closeBtnRef = useRef(null);
  const messagesEndRef = useRef(null);
  const chatScrollRef = useRef(null);
  const sheetRef = useRef(null);

  const [inputVal, setInputVal] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [dragY, setDragY] = useState(0);
  const dragStartRef = useRef(null);

  const [messages, setMessages] = useState([]);

  // Seed initial sample Q&A whenever the article changes
  useEffect(() => {
    setMessages([
      {
        id: 'init_user',
        role: 'user',
        text: article.sampleQ,
      },
      {
        id: `msg_init_${article.id}`,
        role: 'agent',
        text: article.sampleA,
        highlights: article.sampleHighlights || [],
        citationIds: article.sampleCitations || [],
        pinId: 'msg_init',
      },
    ]);
    setInputVal('');
    setIsSending(false);
    setDragY(0);
  }, [article.id]);

  // Focus & Escape handling
  useEffect(() => {
    if (!isOpen) return;
    const t = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 60);

    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        onClose();
        returnFocusRef?.current?.focus();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose, returnFocusRef]);

  // Scroll to bottom when messages update
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
    }
  }, [messages.length, isOpen, reducedMotion]);

  const handleClose = () => {
    setDragY(0);
    onClose();
    window.setTimeout(() => returnFocusRef?.current?.focus(), 40);
  };

  const handlePointerDown = (e) => {
    if (!isOpen) return;
    dragStartRef.current = e.clientY;
    setDragY(0);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e) => {
    if (dragStartRef.current === null) return;
    const delta = Math.max(0, e.clientY - dragStartRef.current);
    setDragY(delta);
  };

  const handlePointerEnd = (e) => {
    if (dragStartRef.current === null) return;
    const delta = dragY;
    dragStartRef.current = null;
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (delta > 90 || delta < 4) {
      handleClose();
    } else {
      setDragY(0);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const text = inputVal.trim();
    if (!text || chatRemaining <= 0 || isSending) return;

    setInputVal('');
    setIsSending(true);

    const userMsg = {
      id: `u_${Date.now()}`,
      role: 'user',
      text,
    };
    const loadingMsg = {
      id: `loading_${Date.now()}`,
      role: 'loading',
      text: 'Mencari jawaban di konteks berita…',
    };

    setMessages((prev) => [...prev, userMsg, loadingMsg]);

    window.setTimeout(() => {
      const lower = text.toLowerCase();
      const isGrounded = (article.keywords || []).some((kw) => lower.includes(kw));
      const answerText = isGrounded
        ? article.groundedAnswer
        : 'Informasi tersebut belum tercantum pada sumber berita ini. Silakan tanyakan detail terkait isi rangkuman atau perbandingan sumber di atas.';

      const msgId = `msg_${Date.now()}`;
      const agentMsg = {
        id: msgId,
        role: 'agent',
        text: answerText,
        highlights: isGrounded ? article.groundedHighlights || [] : [],
        citationIds: isGrounded ? article.sources.slice(0, 2).map((s) => s.id) : [],
        pinId: msgId,
        pinTitle: text,
      };

      setMessages((prev) =>
        prev.filter((m) => m.id !== loadingMsg.id).concat(agentMsg)
      );
      consumeChatQuota();
      setIsSending(false);
    }, 520);
  };

  const exhausted = chatRemaining <= 0;

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            key="sheet-backdrop"
            aria-hidden="true"
            onClick={handleClose}
            initial={reducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="fixed inset-0 z-30 bg-[rgba(42,36,32,0.45)] backdrop-blur-[6px]"
          />

          <motion.section
            ref={sheetRef}
            key="agent-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="agent-sheet-title"
            initial={reducedMotion ? false : { y: '100%', opacity: 0.6 }}
            animate={{ y: dragY, opacity: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { y: '100%', opacity: 0.6 }}
            transition={
              dragStartRef.current !== null
                ? { duration: 0 }
                : { type: 'spring', stiffness: 360, damping: 34 }
            }
            className="fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-[390px] h-[75dvh] max-h-[640px] bg-card rounded-t-[22px] border-t border-line shadow-[0_-8px_32px_rgba(42,36,32,0.14)] flex flex-col"
          >
            {/* Drag Handle & Header */}
            <div className="flex flex-col border-b border-line shrink-0">
              <button
                type="button"
                aria-label="Geser ke bawah atau ketuk untuk menutup panel AI agent"
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerEnd}
                onPointerCancel={handlePointerEnd}
                className="min-h-11 w-full flex items-center justify-center touch-none cursor-grab active:cursor-grabbing rounded-t-[22px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <span className="w-[40px] h-[4px] bg-line-strong rounded-full" aria-hidden="true" />
              </button>

              <div className="px-[20px] pb-3 flex items-start justify-between gap-2">
                <div className="flex flex-col text-left min-w-0">
                  <h2
                    id="agent-sheet-title"
                    className="font-heading text-[20px] leading-[28px] tracking-[-0.01em] font-semibold text-ink"
                  >
                    Tanya AI agent
                  </h2>
                  <QuotaRing
                    label="Kuota hari ini"
                    remaining={chatRemaining}
                    max={maxChatQuota}
                    unit="pertanyaan"
                    size={16}
                    strokeWidth={2.25}
                    compact
                  />
                </div>

                <button
                  ref={closeBtnRef}
                  type="button"
                  onClick={handleClose}
                  aria-label="Tutup panel AI agent"
                  className="size-11 -mt-1 -mr-2 rounded-full text-ink-soft hover:text-ink press-btn inline-flex items-center justify-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <CloseIcon size={20} />
                </button>
              </div>
            </div>

            {/* Chat Messages powered by AnimatedList + BlurHighlight + ScrollBend */}
            <div
              ref={chatScrollRef}
              aria-live="polite"
              className="flex-1 overflow-y-auto overscroll-contain px-[20px] py-4 bg-card"
            >
              <ScrollBend containerRef={chatScrollRef} bend={0.26} lensRadius={1.15} response={0.26} wobble={0.08} wheelImpulse={0.12}>
                <AnimatedList
                  items={messages}
                  keyExtractor={(m) => m.id}
                  entrance="slide"
                  staggerDelay={0.04}
                  className="flex flex-col gap-3"
                  renderItem={(msg, index) => {
                    const bubble = (() => {
                      if (msg.role === 'user') {
                        return (
                          <div className="ml-auto max-w-[82%] bg-ink text-card rounded-[16px] rounded-br-[4px] px-4 py-3 text-left">
                            <p className="font-body text-[15px] leading-[23px] text-pretty">
                              {msg.text}
                            </p>
                          </div>
                        );
                      }

                      if (msg.role === 'loading') {
                        return (
                          <div className="w-full bg-bubble-agent border border-line rounded-[16px] rounded-bl-[4px] p-4 text-left">
                            <span className="font-body text-[15px] text-ink-soft motion-safe:animate-pulse">
                              {msg.text}
                            </span>
                          </div>
                        );
                      }

                      const isPinned = chatPins.some((p) => p.id === msg.pinId);
                      const citations = (msg.citationIds || [])
                        .map((cid) => article.sources.find((s) => s.id === cid))
                        .filter(Boolean);

                      return (
                        <div className="w-full bg-bubble-agent border border-line rounded-[16px] rounded-bl-[4px] p-4 flex flex-col gap-3 text-left">
                          <p className="font-body text-[15px] leading-[23px] text-ink text-pretty">
                            {msg.highlights && msg.highlights.length > 0 ? (
                              <BlurHighlight
                                immediate
                                highlightedBits={msg.highlights}
                                tone="accent"
                                blurAmount={4}
                                blurDuration={0.35}
                                highlightDelay={0.18}
                              >
                                {msg.text}
                              </BlurHighlight>
                            ) : (
                              msg.text
                            )}
                          </p>

                          <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {citations.map((src) => (
                                <button
                                  key={src.id}
                                  type="button"
                                  onClick={() => onJumpToSource(src.id)}
                                  className="inline-flex items-center rounded-full bg-source-bg text-source-text border border-source-text/15 px-[10px] py-[4px] font-meta text-[11px] leading-[14px] font-medium uppercase tracking-[0.06em] hover:underline press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                                >
                                  <span translate="no">{src.name}</span>
                                </button>
                              ))}
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                toggleChatPin({
                                  id: msg.pinId,
                                  articleId: article.id,
                                  title: msg.pinTitle || article.sampleA,
                                  date: article.date || '6 DES 2026',
                                })
                              }
                              aria-label={isPinned ? 'Hapus sematan jawaban AI' : 'Sematkan jawaban AI'}
                              aria-pressed={isPinned}
                              className={`min-h-11 px-2 -my-2 -mr-1 inline-flex items-center gap-1 rounded-full press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                                isPinned ? 'text-accent' : 'text-ink-soft hover:text-ink'
                              }`}
                            >
                              <AnimatedBookmarkIcon pinned={isPinned} size={16} />
                              <span className="font-button text-[13px] font-medium">
                                {isPinned ? 'Tersimpan' : 'Pin'}
                              </span>
                            </button>
                          </div>
                        </div>
                      );
                    })();

                    return <ScrollBendItem index={index}>{bubble}</ScrollBendItem>;
                  }}
                />
              </ScrollBend>
              <div ref={messagesEndRef} />
            </div>

            {/* Input Form or Quota Exhausted Bar */}
            {!exhausted ? (
              <form
                onSubmit={handleSubmit}
                className="px-[20px] pt-3 pb-[max(14px,env(safe-area-inset-bottom))] border-t border-line bg-card flex items-center gap-2 shrink-0"
              >
                <label htmlFor="ai-chat-input" className="sr-only">
                  Tanya soal berita ini
                </label>
                <input
                  id="ai-chat-input"
                  name="message"
                  type="text"
                  autoComplete="off"
                  enterKeyHint="send"
                  value={inputVal}
                  onChange={(e) => setInputVal(e.target.value)}
                  placeholder="Tanya soal berita ini"
                  className="h-[48px] flex-1 min-w-0 rounded-full border border-line-strong bg-paper px-4 font-body text-[15px] text-ink placeholder:text-ink-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:border-accent"
                />
                <button
                  type="submit"
                  disabled={isSending || !inputVal.trim()}
                  aria-label="Kirim"
                  className="size-[48px] shrink-0 rounded-full bg-accent text-white shadow-cta inline-flex items-center justify-center press-btn disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                >
                  <SendIcon size={20} />
                  <span className="sr-only">Kirim</span>
                </button>
              </form>
            ) : (
              <div
                role="alert"
                className="bg-bubble-agent border-t border-line px-[20px] pt-3 pb-[max(14px,env(safe-area-inset-bottom))] flex flex-col items-start gap-2.5 text-left shrink-0"
              >
                <p className="font-body text-[14px] leading-[22px] text-ink text-pretty">
                  {isLoggedIn
                    ? 'Kuota harian akun gratis habis (0/15). Kuota direset pukul 00:00 WIB.'
                    : 'Kuota tamu habis (0/5). Masuk gratis untuk mendapatkan 15 pertanyaan AI per hari.'}
                </p>
                {!isLoggedIn && (
                  <Link
                    to="/akun"
                    className="h-11 px-4 rounded-[12px] bg-accent text-white shadow-cta font-button text-[14px] font-semibold inline-flex items-center justify-center press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
                  >
                    Masuk akun gratis
                  </Link>
                )}
              </div>
            )}
          </motion.section>
        </>
      )}
    </AnimatePresence>
  );
}
