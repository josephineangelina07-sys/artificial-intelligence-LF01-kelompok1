import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useNewsBit } from '../context/NewsBitContext';
import { useCardTransition } from '../context/CardTransitionContext';
import AppShell from '../components/AppShell';
import BlurHighlight from '../components/effects/BlurHighlight';
import CardSpread from '../components/effects/CardSpread';
import DepthCard, { DepthLayer } from '../components/effects/DepthCard';
import RubberSegment from '../components/effects/RubberSegment';
import { ScrollBendItem } from '../components/effects/ScrollBend';
import SpinShutter from '../components/effects/SpinShutter';
import {
  ApertureIcon,
  BookmarkIcon,
  CloseIcon,
  LayersIcon,
} from '../components/Icons';
import { sortByCredibility } from '../data/articles';

const FILTERS = [
  { key: 'all', label: 'Semua' },
  { key: 'artikel', label: 'Artikel' },
  { key: 'chat', label: 'Chat' },
];

const VIEW_MODES = [
  { key: 'shutter', label: 'Mode orbit', Icon: ApertureIcon },
  { key: 'deck', label: 'Mode tumpukan', Icon: LayersIcon },
];

export default function TersimpanPage() {
  const {
    pins,
    chatPins,
    allArticlesMap,
    setArticlePin,
    removeChatPin,
    restoreChatPin,
  } = useNewsBit();
  const { startArticleTransition } = useCardTransition();
  const reducedMotion = useReducedMotion();

  const [activeFilter, setActiveFilter] = useState('all');
  const [viewMode, setViewMode] = useState('shutter'); // 'shutter' | 'deck'
  const [deckSpread, setDeckSpread] = useState(false);
  const [activeDeckKey, setActiveDeckKey] = useState(null);
  const [shutterModalKey, setShutterModalKey] = useState(null);
  const [lastRemoved, setLastRemoved] = useState(null);
  const undoTimerRef = useRef(null);

  useEffect(() => {
    document.title = 'Tersimpan — NewsBit';
    return () => {
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    };
  }, []);

  const allItems = useMemo(() => {
    const items = [];

    Object.keys(pins).forEach((id) => {
      if (pins[id] && allArticlesMap[id]) {
        const art = allArticlesMap[id];
        items.push({
          key: `artikel_${id}`,
          kind: 'artikel',
          tag: 'ARTIKEL',
          id,
          articleId: id,
          title: art.headline,
          date: art.date || '6 DES 2026',
          href: `/berita/${encodeURIComponent(id)}`,
        });
      }
    });

    chatPins.forEach((c) => {
      items.push({
        key: `chat_${c.id}`,
        kind: 'chat',
        tag: 'CHAT',
        id: c.id,
        articleId: c.articleId || 'sum_001',
        rawChat: c,
        title: c.title,
        date: c.date || '6 DES 2026',
        href: `/berita/${encodeURIComponent(c.articleId || 'sum_001')}?sheet=open`,
      });
    });

    return items;
  }, [pins, chatPins, allArticlesMap]);

  const filteredItems = useMemo(() => {
    return allItems.filter(
      (item) => activeFilter === 'all' || item.kind === activeFilter
    );
  }, [allItems, activeFilter]);

  const shutterModalItem = useMemo(
    () =>
      shutterModalKey
        ? filteredItems.find((item) => item.key === shutterModalKey) || null
        : null,
    [filteredItems, shutterModalKey]
  );

  useEffect(() => {
    if (!shutterModalItem) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        setShutterModalKey(null);
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [shutterModalItem]);

  const handleRemove = (item) => {
    if (item.kind === 'artikel') {
      setArticlePin(item.id, false);
      setLastRemoved({ kind: 'artikel', id: item.id });
    } else {
      removeChatPin(item.id);
      setLastRemoved({ kind: 'chat', rawChat: item.rawChat });
    }

    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    undoTimerRef.current = window.setTimeout(() => {
      setLastRemoved(null);
    }, 4000);
  };

  const handleUndo = () => {
    if (!lastRemoved) return;
    if (lastRemoved.kind === 'artikel') {
      setArticlePin(lastRemoved.id, true);
    } else if (lastRemoved.kind === 'chat' && lastRemoved.rawChat) {
      restoreChatPin(lastRemoved.rawChat);
    }
    setLastRemoved(null);
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
  };

  const triggerArticleNavigation = (e, item, sourceEl, beforeNavigate) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    const rect = sourceEl?.getBoundingClientRect();
    const targetArticle = allArticlesMap[item.articleId] || {
      category: item.tag,
      time: item.date,
      headline: item.title,
    };
    if (beforeNavigate) beforeNavigate();
    startArticleTransition(targetArticle, rect, item.href);
  };

  const renderSavedCard = (item, { depthDisabled = false } = {}) => (
    <DepthCard
      maxRotation={6}
      maxTranslation={5}
      disabled={depthDisabled}
    >
      <article className="relative bg-card border border-line rounded-[16px] p-4 flex flex-col justify-between gap-2.5 min-h-[144px]">
        <div className="flex flex-col gap-2">
          <DepthLayer depth={0.25} className="relative z-10">
            <header className="flex items-center justify-between gap-1">
              <span className="font-meta text-[11px] leading-[16px] font-medium uppercase tracking-[0.06em] text-accent">
                {item.tag}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleRemove(item);
                }}
                aria-label="Hapus dari tersimpan"
                className="relative z-10 size-8 -mr-1.5 -mt-1.5 inline-flex items-center justify-center rounded-full text-accent hover:bg-paper press-btn after:content-[''] after:absolute after:-inset-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <BookmarkIcon size={16} filled />
              </button>
            </header>
          </DepthLayer>

          <h2 className="font-heading tracking-[-0.01em] font-semibold text-ink text-left text-[19px] leading-[26px]">
            <Link
              to={item.href}
              onClick={(e) =>
                triggerArticleNavigation(e, item, e.currentTarget.closest('article'))
              }
              className="after:absolute after:inset-0 after:z-0 focus-visible:outline-none focus-visible:underline"
            >
              <DepthLayer as="span" depth={0.4} className="block">
                {item.title}
              </DepthLayer>
            </Link>
          </h2>
        </div>

        <DepthLayer depth={0.25} className="pointer-events-none">
          <time className="block font-meta text-[11px] leading-[16px] uppercase tracking-[0.06em] text-ink-soft tabular-nums text-left">
            {item.date}
          </time>
        </DepthLayer>
      </article>
    </DepthCard>
  );

  const renderSavedModal = (item, { close }) => {
    const relatedArticle = allArticlesMap[item.articleId];

    if (item.kind === 'artikel' && relatedArticle) {
      const sortedSources = sortByCredibility(relatedArticle.sources || []);
      return (
        <div className="p-5 flex flex-col gap-4">
          <div className="pr-12 flex items-center gap-2 flex-wrap">
            <span className="font-meta text-[11px] leading-[16px] font-medium uppercase tracking-[0.06em] text-accent">
              {relatedArticle.category}
            </span>
            <span className="text-ink-soft" aria-hidden="true">·</span>
            <time className="font-meta text-[11px] leading-[16px] uppercase tracking-[0.06em] text-ink-soft tabular-nums">
              {relatedArticle.time}
            </time>
          </div>

          <h2 className="font-headline text-[22px] leading-[30px] tracking-[-0.015em] font-semibold text-ink text-left text-balance">
            {relatedArticle.headline}
          </h2>

          <ul className="flex flex-col gap-2.5 text-left font-body text-[15px] leading-[23px] text-ink">
            {(relatedArticle.feedBullets || []).map((bullet, idx) => {
              const text = typeof bullet === 'string' ? bullet : bullet.text;
              const highlights = typeof bullet === 'string' ? [] : bullet.highlights || [];
              return (
                <li key={idx} className="flex items-start gap-2.5">
                  <span
                    className="size-[6px] rounded-full bg-accent shrink-0 mt-2"
                    aria-hidden="true"
                  />
                  <span className="text-pretty">
                    <BlurHighlight
                      immediate
                      highlightedBits={highlights}
                      tone="accent"
                      blurAmount={4}
                      blurDelay={idx * 0.05}
                      highlightDelay={0.14 + idx * 0.08}
                    >
                      {text}
                    </BlurHighlight>
                  </span>
                </li>
              );
            })}
          </ul>

          {sortedSources.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap pt-1">
              {sortedSources.map((src) => {
                const name = typeof src === 'string' ? src : src.name;
                return (
                  <span
                    key={name}
                    translate="no"
                    className="inline-flex items-center rounded-full bg-source-bg text-source-text border border-source-text/15 px-[10px] py-[4px] font-meta text-[11px] leading-[14px] font-medium uppercase tracking-[0.06em]"
                  >
                    {name}
                  </span>
                );
              })}
            </div>
          )}

          <div className="pt-2 border-t border-line flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                handleRemove(item);
                close();
              }}
              className="h-[48px] px-4 rounded-[12px] bg-paper border border-line-strong text-ink font-button text-[14px] font-semibold hover:border-ink press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              Hapus
            </button>
            <Link
              to={item.href}
              onClick={(e) =>
                triggerArticleNavigation(
                  e,
                  item,
                  e.currentTarget.closest('[role="dialog"]'),
                  close
                )
              }
              className="flex-1 h-[48px] px-4 rounded-[12px] bg-accent text-white shadow-cta font-button text-[14px] font-semibold inline-flex items-center justify-center press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
            >
              Baca berita lengkap
            </Link>
          </div>
        </div>
      );
    }

    return (
      <div className="p-5 flex flex-col gap-4">
        <div className="pr-12 flex items-center gap-2 flex-wrap">
          <span className="font-meta text-[11px] leading-[16px] font-medium uppercase tracking-[0.06em] text-accent">
            CHAT AI
          </span>
          <span className="text-ink-soft" aria-hidden="true">·</span>
          <time className="font-meta text-[11px] leading-[16px] uppercase tracking-[0.06em] text-ink-soft tabular-nums">
            {item.date}
          </time>
        </div>

        <h2 className="font-headline text-[20px] leading-[28px] tracking-[-0.01em] font-semibold text-ink text-left text-balance">
          {item.title}
        </h2>

        {relatedArticle && (
          <div className="bg-bubble-agent border border-line rounded-[12px] p-3.5 flex flex-col gap-1.5 text-left">
            <span className="font-meta text-[10px] leading-[14px] uppercase tracking-[0.06em] text-accent">
              KONTEKS · {relatedArticle.category}
            </span>
            <p className="font-heading text-[15px] leading-[21px] font-semibold text-ink">
              {relatedArticle.headline}
            </p>
            <p className="font-body text-[14px] leading-[21px] text-ink-soft text-pretty">
              <BlurHighlight
                immediate
                highlightedBits={relatedArticle.groundedHighlights || []}
                tone="accent"
                blurAmount={3}
                highlightDelay={0.16}
              >
                {relatedArticle.groundedAnswer}
              </BlurHighlight>
            </p>
          </div>
        )}

        <div className="pt-2 border-t border-line flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              handleRemove(item);
              close();
            }}
            className="h-[48px] px-4 rounded-[12px] bg-paper border border-line-strong text-ink font-button text-[14px] font-semibold hover:border-ink press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            Hapus
          </button>
          <Link
            to={item.href}
            onClick={(e) =>
              triggerArticleNavigation(
                e,
                item,
                e.currentTarget.closest('[role="dialog"]'),
                close
              )
            }
            className="flex-1 h-[48px] px-4 rounded-[12px] bg-accent text-white shadow-cta font-button text-[14px] font-semibold inline-flex items-center justify-center press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
          >
            Buka percakapan AI
          </Link>
        </div>
      </div>
    );
  };

  return (
    <AppShell skipLabel="Lewati ke daftar tersimpan">
      {/* Header */}
      <header className="px-[20px] pt-5 pb-3 flex flex-col gap-0.5 text-left">
        <span className="font-meta text-[12px] leading-[16px] text-ink-soft tabular-nums">
          {allItems.length} item tersimpan
        </span>
        <h1 className="font-display text-[32px] leading-[40px] tracking-[-0.02em] font-bold text-ink">
          Tersimpan
        </h1>
      </header>

      {/* RubberSegment Filter Chips + View Mode Switcher (Orbit / Tumpukan) */}
      <section aria-label="Filter item tersimpan" className="px-[20px] pb-4">
        <div className="flex items-center justify-between gap-2">
          <RubberSegment
            options={FILTERS.map((f) => ({ value: f.key, label: f.label }))}
            value={activeFilter}
            onChange={setActiveFilter}
            squash={3}
            ariaLabel="Kategori tersimpan"
            className="rounded-full bg-card border border-line-strong p-1"
            thumbClassName="rounded-full bg-ink"
            itemClassName="h-[32px] px-3 rounded-full font-button text-[13px] leading-[18px] font-semibold whitespace-nowrap"
            activeItemClassName="text-card"
            inactiveItemClassName="text-ink-soft hover:text-ink"
          />

          <RubberSegment
            options={VIEW_MODES.map(({ key, label, Icon }) => ({
              value: key,
              ariaLabel: label,
              title: label,
              render: () => <Icon size={16} />,
            }))}
            value={viewMode}
            onChange={setViewMode}
            squash={3}
            ariaLabel="Mode tampilan tersimpan"
            className="rounded-full bg-card border border-line-strong p-0.5 shrink-0"
            thumbInsetClassName="top-0.5 bottom-0.5"
            thumbClassName="rounded-full bg-ink"
            itemClassName="size-[34px] rounded-full inline-flex items-center justify-center"
            activeItemClassName="text-card"
            inactiveItemClassName="text-ink-soft hover:text-ink"
          />
        </div>
      </section>

      {/* Main Content */}
      <main id="main-content" className="flex-1 px-[20px] pb-24 flex flex-col gap-4">
        <AnimatePresence>
          {lastRemoved && (
            <motion.div
              role="status"
              aria-live="polite"
              initial={reducedMotion ? false : { opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              className="bg-ink text-card rounded-[16px] px-4 py-3 flex items-center justify-between gap-2"
            >
              <span className="font-body text-[14px] leading-[20px] truncate">
                Item dihapus dari tersimpan
              </span>
              <button
                type="button"
                onClick={handleUndo}
                className="font-button text-[13px] font-semibold text-bubble-agent underline shrink-0 min-h-8 px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-card"
              >
                Batalkan
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {filteredItems.length === 0 ? (
          <ScrollBendItem index={0}>
            <div className="bg-card border border-line rounded-[16px] shadow-card p-5 flex flex-col items-start gap-3 text-left">
              <span className="font-button text-[12px] leading-[16px] font-semibold text-ink-soft">
                Belum ada tersimpan
              </span>
              <p className="font-body text-[15px] leading-[23px] text-ink text-pretty">
                Sematkan berita atau jawaban AI agent agar mudah dibuka kembali kapan saja.
              </p>
              <Link
                to="/"
                className="h-[44px] px-5 rounded-[12px] bg-accent text-white shadow-cta font-button text-[14px] font-semibold inline-flex items-center justify-center press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
              >
                Jelajahi Beranda
              </Link>
            </div>
          </ScrollBendItem>
        ) : viewMode === 'shutter' ? (
          <>
            <SpinShutter
              items={filteredItems}
              keyExtractor={(item) => item.key}
              tilt={16}
              roll={-10}
              speed={0.2}
              wheel
              captions
              onSelectFocused={(item) => setShutterModalKey(item.key)}
              renderCard={(item, { isFocused }) => (
                <article
                  className={`w-[158px] min-h-[172px] bg-card border rounded-[16px] p-3.5 flex flex-col justify-between gap-2 text-left transition-colors ${
                    isFocused
                      ? 'border-accent/45 shadow-[0_8px_22px_rgba(42,36,32,0.12)]'
                      : 'border-line shadow-card'
                  }`}
                >
                  <div className="flex flex-col gap-1.5">
                    <header className="flex items-center justify-between gap-1">
                      <span className="font-meta text-[10px] leading-[14px] font-medium uppercase tracking-[0.06em] text-accent">
                        {item.tag}
                      </span>
                      <button
                        type="button"
                        data-shutter-action="true"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          handleRemove(item);
                        }}
                        aria-label="Hapus dari tersimpan"
                        className="relative z-10 size-7 -mr-1 -mt-1 inline-flex items-center justify-center rounded-full text-accent hover:bg-paper press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        <BookmarkIcon size={15} filled />
                      </button>
                    </header>

                    <h2 className="font-heading text-[15px] leading-[21px] tracking-[-0.01em] font-semibold text-ink text-left line-clamp-4">
                      {item.title}
                    </h2>
                  </div>

                  <time className="font-meta text-[10px] leading-[14px] uppercase tracking-[0.06em] text-ink-soft tabular-nums text-left">
                    {item.date}
                  </time>
                </article>
              )}
              renderCaption={(focusedItem) => (
                <ScrollBendItem index={0}>
                  <div className="pt-2 flex flex-col gap-3 text-left">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-meta text-[11px] leading-[16px] font-medium uppercase tracking-[0.06em] text-accent">
                        {focusedItem.tag}
                      </span>
                      <time className="font-meta text-[11px] leading-[16px] uppercase tracking-[0.06em] text-ink-soft tabular-nums">
                        {focusedItem.date}
                      </time>
                    </div>

                    <h3 className="font-headline text-[18px] leading-[25px] tracking-[-0.01em] font-semibold text-ink text-balance">
                      {focusedItem.title}
                    </h3>

                    <div className="pt-1 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleRemove(focusedItem)}
                        className="h-10 px-3.5 rounded-[10px] bg-card border border-line-strong text-ink font-button text-[13px] font-semibold hover:border-ink press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        Hapus
                      </button>
                      <button
                        type="button"
                        onClick={() => setShutterModalKey(focusedItem.key)}
                        className="h-10 px-3.5 rounded-[10px] bg-card border border-line-strong text-ink font-button text-[13px] font-semibold hover:border-ink press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        Pratinjau
                      </button>
                      <Link
                        to={focusedItem.href}
                        onClick={(e) =>
                          triggerArticleNavigation(
                            e,
                            focusedItem,
                            e.currentTarget.closest('div')?.parentElement
                          )
                        }
                        className="flex-1 h-10 px-3.5 rounded-[10px] bg-accent text-white shadow-cta font-button text-[13px] font-semibold inline-flex items-center justify-center press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
                      >
                        Buka
                      </Link>
                    </div>
                  </div>
                </ScrollBendItem>
              )}
            />

            <AnimatePresence>
              {shutterModalItem && (
                <>
                  <motion.div
                    key="shutter-modal-backdrop"
                    aria-hidden="true"
                    onClick={() => setShutterModalKey(null)}
                    initial={reducedMotion ? false : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2, ease: 'easeOut' }}
                    className="fixed inset-0 z-40 bg-[rgba(42,36,32,0.45)]"
                  />
                  <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
                    <motion.div
                      key={`shutter-modal-${shutterModalItem.key}`}
                      role="dialog"
                      aria-modal="true"
                      aria-label="Pratinjau item tersimpan"
                      initial={
                        reducedMotion ? false : { opacity: 0, scale: 0.94, y: 10 }
                      }
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={
                        reducedMotion
                          ? { opacity: 0 }
                          : { opacity: 0, scale: 0.95, y: 8 }
                      }
                      transition={
                        reducedMotion
                          ? { duration: 0.01 }
                          : { type: 'spring', stiffness: 340, damping: 28 }
                      }
                      className="pointer-events-auto relative w-full max-w-[358px] max-h-[82dvh] overflow-y-auto overscroll-contain rounded-[20px] bg-card border border-line shadow-[0_16px_40px_rgba(42,36,32,0.18)] text-left"
                    >
                      <button
                        type="button"
                        onClick={() => setShutterModalKey(null)}
                        aria-label="Tutup pratinjau kartu"
                        className="absolute top-3 right-3 z-20 size-11 rounded-full bg-paper/80 border border-line text-ink-soft hover:text-ink hover:border-ink inline-flex items-center justify-center press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        <CloseIcon size={18} />
                      </button>

                      {renderSavedModal(shutterModalItem, {
                        close: () => setShutterModalKey(null),
                      })}
                    </motion.div>
                  </div>
                </>
              )}
            </AnimatePresence>
          </>
        ) : (
          <CardSpread
            cards={filteredItems}
            keyExtractor={(item) => item.key}
            spread={deckSpread}
            onSpreadChange={setDeckSpread}
            activeId={activeDeckKey}
            onSelectCard={setActiveDeckKey}
            headerTitle={null}
            renderCard={(item, { isActive, isSpread }) =>
              renderSavedCard(item, {
                depthDisabled: !isActive && !isSpread,
              })
            }
          />
        )}
      </main>
    </AppShell>
  );
}
