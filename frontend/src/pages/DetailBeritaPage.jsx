import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import { useNewsBit } from '../context/NewsBitContext';
import AppShell from '../components/AppShell';
import AgentBottomSheet from '../components/AgentBottomSheet';
import BlurHighlight from '../components/effects/BlurHighlight';
import DepthCard, { DepthLayer } from '../components/effects/DepthCard';
import ModalCards from '../components/effects/ModalCards';
import { ScrollBendItem } from '../components/effects/ScrollBend';
import {
  AnimatedBookmarkIcon,
  ArrowLeftIcon,
  ChatBubbleIcon,
  ExternalLinkIcon,
  ShareIcon,
} from '../components/Icons';

export default function DetailBeritaPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const reducedMotion = useReducedMotion();
  const { getArticleById, pins, toggleArticlePin } = useNewsBit();

  const article = getArticleById(id || 'sum_001');
  const isPinned = Boolean(pins[article.id]);
  const fromCard = Boolean(location.state?.fromCard);

  const [shareCopied, setShareCopied] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(searchParams.get('sheet') === 'open');
  const [highlightedSourceId, setHighlightedSourceId] = useState(null);
  const [isExiting, setIsExiting] = useState(false);

  const openSheetBtnRef = useRef(null);

  useEffect(() => {
    document.title = `${article.headline} — NewsBit`;
    setIsExiting(false);
  }, [article]);

  const handleBack = () => {
    const goBack = () => {
      if (window.history.length > 1) {
        navigate(-1);
      } else {
        navigate('/');
      }
    };
    if (reducedMotion) {
      goBack();
      return;
    }
    setIsExiting(true);
    window.setTimeout(goBack, 180);
  };

  const handleShare = () => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(window.location.href).catch(() => {});
    }
    setShareCopied(true);
    window.setTimeout(() => setShareCopied(false), 1600);
  };

  const handleJumpToSource = useCallback((sourceId) => {
    setSheetOpen(false);

    window.setTimeout(() => {
      const targetEl = document.getElementById(sourceId);
      if (!targetEl) return;
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedSourceId(sourceId);
      window.setTimeout(() => {
        setHighlightedSourceId((curr) => (curr === sourceId ? null : curr));
      }, 1400);
    }, 240);
  }, []);

  return (
    <AppShell showNav={false} skipLabel="Lewati ke ringkasan berita">
      {/* Sticky Top Bar (Kembali, Pin, Bagikan) */}
      <header className="sticky top-0 z-10 bg-paper/95 backdrop-blur-sm border-b border-line px-5 py-3">
        <motion.div
          initial={
            reducedMotion ? false : { opacity: 0, y: -6, filter: 'blur(6px)' }
          }
          animate={
            reducedMotion
              ? { opacity: 1 }
              : isExiting
                ? { opacity: 0, y: -4, filter: 'blur(4px)' }
                : {
                    opacity: 1,
                    y: 0,
                    filter: 'blur(0px)',
                    transitionEnd: { filter: 'none' },
                  }
          }
          transition={{
            duration: isExiting ? 0.16 : 0.28,
            delay: isExiting || reducedMotion ? 0 : fromCard ? 0.14 : 0,
            ease: [0.22, 1, 0.36, 1],
          }}
          className="flex items-center justify-between gap-2"
        >
          <button
            type="button"
            onClick={handleBack}
            className="min-h-11 -ml-2 px-2 inline-flex items-center gap-1.5 text-ink font-button text-[14px] font-semibold rounded-full press-btn hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <ArrowLeftIcon size={20} />
            <span>Kembali</span>
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => toggleArticlePin(article.id)}
              aria-label={isPinned ? 'Hapus sematan berita' : 'Sematkan berita'}
              aria-pressed={isPinned}
              className={`min-h-11 px-2.5 rounded-full inline-flex items-center gap-1.5 press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                isPinned ? 'text-accent' : 'text-ink-soft hover:text-ink'
              }`}
            >
              <AnimatedBookmarkIcon pinned={isPinned} size={18} />
              <span className="font-button text-[13px] font-semibold">
                {isPinned ? 'Tersimpan' : 'Pin'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleShare}
              aria-label="Bagikan berita"
              className="min-h-11 px-2.5 -mr-2 rounded-full inline-flex items-center gap-1.5 text-ink-soft hover:text-ink press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <ShareIcon size={18} />
              <span className="font-button text-[13px] font-semibold">
                {shareCopied ? 'Disalin' : 'Bagikan'}
              </span>
            </button>
          </div>
        </motion.div>
      </header>

      {/* Main Reader Content (No Bottom Nav on Detail Berita per DESIGN.md) */}
      <main id="main-content" className="flex-1 px-5 pt-5 pb-28 flex flex-col gap-6">
        <ScrollBendItem index={0}>
          <motion.article
            initial={
              reducedMotion
                ? false
                : {
                    opacity: 0,
                    y: fromCard ? 16 : 8,
                    filter: fromCard ? 'blur(10px)' : 'blur(6px)',
                  }
            }
            animate={
              reducedMotion
                ? { opacity: 1 }
                : isExiting
                  ? { opacity: 0, y: 10, filter: 'blur(6px)' }
                  : {
                      opacity: 1,
                      y: 0,
                      filter: 'blur(0px)',
                      transitionEnd: { filter: 'none' },
                    }
            }
            transition={{
              duration: isExiting ? 0.18 : 0.36,
              delay: isExiting || reducedMotion ? 0 : fromCard ? 0.16 : 0,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="flex flex-col gap-3 text-left"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-meta text-[11px] leading-[16px] font-medium uppercase tracking-[0.06em] text-accent">
                {article.category}
              </span>
            </div>

            <h1 className="font-headline text-[28px] leading-[36px] tracking-[-0.015em] font-semibold text-ink text-left text-balance">
              {article.headline}
            </h1>
          </motion.article>
        </ScrollBendItem>

        {/* Poin Inti with BlurHighlight */}
        <ScrollBendItem index={1}>
          <motion.section
            aria-label="Poin inti"
            initial={
              reducedMotion
                ? false
                : {
                    opacity: 0,
                    y: 16,
                    filter: fromCard ? 'blur(8px)' : 'blur(5px)',
                  }
            }
            animate={
              reducedMotion
                ? { opacity: 1 }
                : isExiting
                  ? { opacity: 0, y: 10, filter: 'blur(6px)' }
                  : {
                      opacity: 1,
                      y: 0,
                      filter: 'blur(0px)',
                      transitionEnd: { filter: 'none' },
                    }
            }
            transition={{
              duration: isExiting ? 0.18 : 0.36,
              delay: isExiting || reducedMotion ? 0 : fromCard ? 0.22 : 0.06,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="flex flex-col gap-3 text-left"
          >
            <h2 className="font-heading text-[20px] leading-[28px] tracking-[-0.01em] font-semibold text-ink">
              Poin inti
            </h2>
            <ul className="flex flex-col gap-2.5 font-body text-[16px] leading-[26px] text-ink">
              {(article.detailBullets || article.feedBullets || []).map((bullet, idx) => {
                const text = typeof bullet === 'string' ? bullet : bullet.text;
                const highlights = typeof bullet === 'string' ? [] : bullet.highlights || [];
                return (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span
                      className="size-[6px] rounded-full bg-accent shrink-0 mt-2.5"
                      aria-hidden="true"
                    />
                    <span className="text-pretty">
                      <BlurHighlight
                        immediate
                        highlightedBits={highlights}
                        tone="accent"
                        blurAmount={5}
                        blurDelay={idx * 0.08}
                        highlightDelay={0.22 + idx * 0.12}
                      >
                        {text}
                      </BlurHighlight>
                    </span>
                  </li>
                );
              })}
            </ul>
          </motion.section>
        </ScrollBendItem>

        {/* Perbandingan Sumber with ModalCards */}
        <motion.section
          aria-label="Perbandingan sumber"
          initial={
            reducedMotion
              ? false
              : {
                  opacity: 0,
                  y: 18,
                  filter: fromCard ? 'blur(8px)' : 'blur(5px)',
                }
          }
          animate={
            reducedMotion
              ? { opacity: 1 }
              : isExiting
                ? { opacity: 0, y: 12, filter: 'blur(6px)' }
                : {
                    opacity: 1,
                    y: 0,
                    filter: 'blur(0px)',
                    transitionEnd: { filter: 'none' },
                  }
          }
          transition={{
            duration: isExiting ? 0.18 : 0.38,
            delay: isExiting || reducedMotion ? 0 : fromCard ? 0.28 : 0.12,
            ease: [0.22, 1, 0.36, 1],
          }}
          className="border-t border-line pt-6 flex flex-col gap-3 text-left"
        >
          <h2 className="font-heading text-[20px] leading-[28px] tracking-[-0.01em] font-semibold text-ink">
            Perbandingan sumber
          </h2>

          <ModalCards
            cards={article.sources}
                keyExtractor={(src) => src.id}
                animationVariant="scale"
                animationSpeed="normal"
                ariaLabel="Detail perbandingan sumber"
                className="flex flex-col gap-3"
                renderCard={(src, { open, isOpen, index }) => {
                  const isHighlighted = highlightedSourceId === src.id;
                  return (
                    <ScrollBendItem index={index + 2} disabled={isOpen}>
                      <DepthCard maxRotation={5} maxTranslation={5} disabled={isOpen}>
                        <div
                          id={src.id}
                          className={`relative scroll-mt-20 border border-line rounded-[16px] p-4 flex flex-col gap-2 transition-colors duration-200 ${
                            isHighlighted ? 'bg-bubble-agent border-accent/40' : 'bg-card'
                          }`}
                        >
                          <DepthLayer depth={0.25}>
                            <div className="flex items-center justify-between gap-2">
                              <span
                                translate="no"
                                className="inline-flex items-center rounded-full bg-source-bg text-source-text border border-source-text/15 px-[10px] py-[4px] font-meta text-[11px] leading-[14px] font-medium uppercase tracking-[0.06em]"
                              >
                                {src.name}
                              </span>
                              <time className="font-meta text-[11px] leading-[16px] uppercase tracking-[0.06em] text-ink-soft tabular-nums">
                                {src.time}
                              </time>
                            </div>
                          </DepthLayer>

                          <button
                            type="button"
                            onClick={open}
                            aria-label={`Buka pratinjau sumber ${src.name}`}
                            className="w-full text-left cursor-pointer after:absolute after:inset-0 after:z-0 focus-visible:outline-none focus-visible:underline"
                          >
                            <DepthLayer depth={0.45}>
                              <p className="font-body text-[14px] leading-[22px] text-ink text-pretty">
                                {src.gist}
                              </p>
                            </DepthLayer>
                          </button>

                          <DepthLayer depth={0.35} className="relative z-10">
                            <a
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="relative z-10 min-h-11 -my-2 inline-flex items-center gap-1.5 font-button text-[13px] font-semibold text-accent hover:underline self-start"
                            >
                              <span>Baca artikel asli</span>
                              <ExternalLinkIcon size={16} />
                            </a>
                          </DepthLayer>
                        </div>
                      </DepthCard>
                    </ScrollBendItem>
                  );
                }}
                renderModal={(src, { selectId }) => (
                  <div className="p-5 flex flex-col gap-4">
                    <div className="pr-12 flex items-center gap-2 flex-wrap">
                      <span
                        translate="no"
                        className="inline-flex items-center rounded-full bg-source-bg text-source-text border border-source-text/15 px-[10px] py-[4px] font-meta text-[11px] leading-[14px] font-medium uppercase tracking-[0.06em]"
                      >
                        {src.name}
                      </span>
                      <time className="font-meta text-[11px] leading-[16px] uppercase tracking-[0.06em] text-ink-soft tabular-nums">
                        {src.time}
                      </time>
                    </div>

                    <h3 className="font-headline text-[19px] leading-[26px] tracking-[-0.01em] font-semibold text-ink text-left text-balance">
                      {article.headline}
                    </h3>

                    <p className="font-body text-[15px] leading-[24px] text-ink text-pretty">
                      <BlurHighlight immediate blurAmount={4} highlightDelay={0.14}>
                        {src.gist}
                      </BlurHighlight>
                    </p>

                    {article.sources.length > 1 && (
                      <div className="flex flex-col gap-2 pt-2 border-t border-line">
                        <span className="font-meta text-[10px] uppercase tracking-[0.06em] text-ink-soft">
                          Bandingkan sumber lain
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {article.sources.map((other) => {
                            const selected = other.id === src.id;
                            return (
                              <button
                                key={other.id}
                                type="button"
                                onClick={() => selectId(other.id)}
                                aria-pressed={selected}
                                className={`min-h-9 px-3 rounded-full border font-meta text-[11px] uppercase tracking-[0.06em] press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                                  selected
                                    ? 'bg-ink text-card border-ink font-medium'
                                    : 'bg-paper text-ink-soft border-line-strong hover:border-ink hover:text-ink'
                                }`}
                              >
                                <span translate="no">{other.name}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <a
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full h-[48px] rounded-[12px] bg-accent text-white shadow-cta font-button text-[14px] font-semibold inline-flex items-center justify-center gap-2 press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
                    >
                      <span>Baca artikel asli</span>
                      <ExternalLinkIcon size={16} />
                    </a>
                  </div>
                )}
              />
        </motion.section>
      </main>

      {/* Floating Primary CTA ("Tanya AI agent") */}
      {!sheetOpen && (
        <div className="fixed inset-x-0 bottom-0 z-20 mx-auto w-full max-w-[390px] bg-paper/95 backdrop-blur-sm border-t border-line px-5 pt-3 pb-[max(16px,env(safe-area-inset-bottom))]">
          <motion.div
            initial={
              reducedMotion ? false : { opacity: 0, y: 18, filter: 'blur(6px)' }
            }
            animate={
              reducedMotion
                ? { opacity: 1 }
                : isExiting
                  ? { opacity: 0, y: 14, filter: 'blur(4px)' }
                  : {
                      opacity: 1,
                      y: 0,
                      filter: 'blur(0px)',
                      transitionEnd: { filter: 'none' },
                    }
            }
            transition={{
              duration: isExiting ? 0.16 : 0.32,
              delay: isExiting || reducedMotion ? 0 : fromCard ? 0.24 : 0.08,
              ease: [0.22, 1, 0.36, 1],
            }}
          >
            <button
              ref={openSheetBtnRef}
              type="button"
              onClick={() => setSheetOpen(true)}
              className="w-full h-[52px] rounded-[12px] bg-accent text-white shadow-cta font-button text-[15px] font-semibold inline-flex items-center justify-center gap-2.5 press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
            >
              <ChatBubbleIcon size={20} />
              <span>Tanya AI agent</span>
            </button>
          </motion.div>
        </div>
      )}

      <AgentBottomSheet
        article={article}
        isOpen={sheetOpen}
        onClose={() => setSheetOpen(false)}
        onJumpToSource={handleJumpToSource}
        returnFocusRef={openSheetBtnRef}
      />
    </AppShell>
  );
}
