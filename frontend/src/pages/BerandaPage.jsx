import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { INITIAL_ARTICLES, TOPIC_OPTIONS } from '../data/articles';
import { useNewsBit } from '../context/NewsBitContext';
import AppShell from '../components/AppShell';
import DatePicker from '../components/DatePicker';
import NewsCard from '../components/NewsCard';
import AnimatedList from '../components/effects/AnimatedList';
import CardSpread from '../components/effects/CardSpread';
import GlideSelect from '../components/effects/GlideSelect';
import { ScrollBendItem } from '../components/effects/ScrollBend';
import SwipeRow from '../components/effects/SwipeRow';
import {
  BookmarkIcon,
  ChevronRightIcon,
  LayersIcon,
  ListIcon,
  PlusIcon,
  SearchIcon,
} from '../components/Icons';
import {
  EmptyStateCard,
  ErrorStateCard,
  FeedSkeleton,
  StatePreviewPanel,
} from '../components/StateViews';

const BERANDA_ARTICLES = Object.values(INITIAL_ARTICLES).filter((a) => a.inBeranda);

export default function BerandaPage() {
  const [searchParams] = useSearchParams();
  const reducedMotion = useReducedMotion();
  const { pins, toggleArticlePin } = useNewsBit();

  const [selectedTopic, setSelectedTopic] = useState('semua');
  const [feedState, setFeedState] = useState('normal');
  const [viewMode, setViewMode] = useState('list'); // 'list' | 'deck'
  const [deckSpread, setDeckSpread] = useState(false);
  const [activeDeckId, setActiveDeckId] = useState(BERANDA_ARTICLES[0]?.id || 'sum_001');
  const [datePulse, setDatePulse] = useState(false);
  const [openSourceCardId, setOpenSourceCardId] = useState(null);
  const [swipeToast, setSwipeToast] = useState(null);
  const toastTimerRef = useRef(null);

  useEffect(() => {
    document.title = 'Beranda — NewsBit';
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const filteredArticles = useMemo(() => {
    if (selectedTopic === 'semua') return BERANDA_ARTICLES;
    return BERANDA_ARTICLES.filter((art) => art.categorySlug === selectedTopic);
  }, [selectedTopic]);

  const topicSelectOptions = useMemo(
    () => TOPIC_OPTIONS.map((opt) => ({ value: opt.slug, label: opt.label })),
    []
  );

  const handleSelectTopic = (slug) => {
    setSelectedTopic(slug);
    const nextVisible =
      slug === 'semua'
        ? BERANDA_ARTICLES
        : BERANDA_ARTICLES.filter((a) => a.categorySlug === slug);
    setFeedState(nextVisible.length === 0 ? 'empty' : 'normal');
    if (nextVisible.length > 0) {
      setActiveDeckId(nextVisible[0].id);
    }
  };

  const handleSwipeSave = (articleId) => {
    const willPin = !pins[articleId];
    toggleArticlePin(articleId);
    setSwipeToast(willPin ? 'Disimpan ke Tersimpan' : 'Dihapus dari Tersimpan');
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setSwipeToast(null), 2200);
  };

  const handleRetry = () => {
    setFeedState('loading');
    window.setTimeout(() => {
      handleSelectTopic('semua');
    }, 450);
  };

  const handleStatePreviewChange = (nextState) => {
    if (nextState === 'normal') {
      handleSelectTopic('semua');
    } else {
      setFeedState(nextState);
    }
  };

  const handleDateChange = () => {
    setDatePulse(true);
    window.setTimeout(() => setDatePulse(false), 180);
  };

  return (
    <AppShell skipLabel="Lewati ke konten utama">
      {/* Header */}
      <header className="px-[20px] pt-5 pb-1 flex items-center justify-between gap-3">
        <h1
          className="font-display text-[32px] leading-[40px] tracking-[-0.02em] font-bold text-ink"
          translate="no"
        >
          NewsBit
        </h1>
        <Link
          to="/topik?focus=1"
          aria-label="Cari topik"
          className="size-11 rounded-full bg-card border border-line-strong text-ink shadow-card press-btn inline-flex items-center justify-center shrink-0 hover:border-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
        >
          <SearchIcon size={20} />
        </Link>
      </header>

      {/* Date Picker */}
      <div className="px-[20px] pb-4 relative z-50">
        <DatePicker onDateChange={handleDateChange} />
      </div>

      {/* Topic GlideSelect + View Mode Toggle */}
      <section aria-label="Filter topik berita" className="px-[20px] pb-4 relative z-40">
        <div className="flex items-center gap-2">
          <GlideSelect
            className="flex-1 min-w-0"
            options={topicSelectOptions}
            value={selectedTopic}
            onChange={handleSelectTopic}
            prefix="Topik: "
            ariaLabel="Filter topik berita"
            defaultOpen={searchParams.get('topic') === 'open'}
            footer={({ close }) => (
              <Link
                to="/topik?focus=1"
                onClick={close}
                className="min-h-[44px] w-full px-4 py-2.5 flex items-center justify-between gap-2 text-accent font-button text-[14px] font-semibold hover:bg-paper transition-colors focus-visible:outline-none focus-visible:bg-paper"
              >
                <span className="inline-flex items-center gap-2">
                  <PlusIcon size={16} />
                  <span>Tambah topik kustom</span>
                </span>
                <ChevronRightIcon size={16} className="text-accent shrink-0" />
              </Link>
            )}
          />

          <button
            type="button"
            onClick={() => setViewMode((prev) => (prev === 'list' ? 'deck' : 'list'))}
            aria-pressed={viewMode === 'deck'}
            aria-label={
              viewMode === 'deck' ? 'Tampilkan sebagai daftar' : 'Tampilkan sebagai tumpukan kartu'
            }
            title={viewMode === 'deck' ? 'Mode daftar' : 'Mode tumpukan kartu'}
            className={`size-[44px] shrink-0 rounded-full border shadow-card inline-flex items-center justify-center press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
              viewMode === 'deck'
                ? 'bg-ink text-card border-ink'
                : 'bg-card text-ink border-line-strong hover:border-ink'
            }`}
          >
            {viewMode === 'deck' ? <ListIcon size={18} /> : <LayersIcon size={18} />}
          </button>
        </div>
      </section>

      {/* Main Feed */}
      <main id="main-content" className="relative z-0 isolate flex-1 px-[20px] pb-24 flex flex-col gap-4">
        <AnimatePresence>
          {swipeToast && (
            <motion.div
              role="status"
              aria-live="polite"
              initial={reducedMotion ? false : { opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
              className="bg-ink text-card rounded-[12px] px-3.5 py-2.5 flex items-center justify-between gap-2 font-button text-[13px] font-semibold"
            >
              <span>{swipeToast}</span>
              <Link to="/tersimpan" className="text-bubble-agent underline shrink-0">
                Lihat
              </Link>
            </motion.div>
          )}
        </AnimatePresence>

        {feedState === 'normal' && (
          <div className={`transition-opacity duration-150 ${datePulse ? 'opacity-70' : 'opacity-100'}`}>
            {viewMode === 'list' ? (
              <AnimatedList
                items={filteredArticles}
                keyExtractor={(item) => item.id}
                entrance="blur"
                dimInactive
                staggerDelay={0.06}
                getItemClassName={(item) =>
                  openSourceCardId === item.id ? 'z-30' : 'z-0'
                }
                renderItem={(article, index) => {
                  const isPinned = Boolean(pins[article.id]);
                  return (
                    <ScrollBendItem
                      index={index}
                      disabled={openSourceCardId === article.id}
                    >
                      <SwipeRow
                        commitMode="snap"
                        disabled={openSourceCardId === article.id}
                        onCommit={() => handleSwipeSave(article.id)}
                        onAction={() => handleSwipeSave(article.id)}
                        actions={[
                          {
                            id: 'toggle-save',
                            label: isPinned ? 'Hapus' : 'Simpan',
                            variant: isPinned ? 'ink' : 'accent',
                            icon: <BookmarkIcon size={18} filled={!isPinned} />,
                          },
                        ]}
                      >
                        {({ isDragging, isRevealed }) => (
                          <NewsCard
                            article={article}
                            featured={index === 0}
                            depthDisabled={isDragging || isRevealed}
                            onSourceOpenChange={(open) =>
                              setOpenSourceCardId(open ? article.id : null)
                            }
                          />
                        )}
                      </SwipeRow>
                    </ScrollBendItem>
                  );
                }}
              />
            ) : (
              <CardSpread
                cards={filteredArticles}
                keyExtractor={(item) => item.id}
                spread={deckSpread}
                onSpreadChange={setDeckSpread}
                activeId={activeDeckId}
                onSelectCard={setActiveDeckId}
                headerTitle={null}
                getItemBendDisabled={(article) => openSourceCardId === article.id}
                getItemClassName={(article) =>
                  openSourceCardId === article.id ? 'relative z-30' : 'relative z-0'
                }
                renderCard={(article, { index, isActive, isSpread }) => {
                  const isPinned = Boolean(pins[article.id]);
                  const canInteract = isActive || isSpread;
                  if (!canInteract) {
                    return (
                      <NewsCard
                        article={article}
                        featured={index === 0}
                        enableBlurHighlight={false}
                        interactive={false}
                      />
                    );
                  }
                  return (
                    <SwipeRow
                      commitMode="snap"
                      disabled={openSourceCardId === article.id}
                      onCommit={() => handleSwipeSave(article.id)}
                      onAction={() => handleSwipeSave(article.id)}
                      actions={[
                        {
                          id: 'toggle-save',
                          label: isPinned ? 'Hapus' : 'Simpan',
                          variant: isPinned ? 'ink' : 'accent',
                          icon: <BookmarkIcon size={18} filled={!isPinned} />,
                        },
                      ]}
                    >
                      {({ isDragging, isRevealed }) => (
                        <NewsCard
                          article={article}
                          featured={index === 0}
                          enableBlurHighlight
                          interactive
                          depthDisabled={isDragging || isRevealed}
                          onSourceOpenChange={(open) =>
                            setOpenSourceCardId(open ? article.id : null)
                          }
                        />
                      )}
                    </SwipeRow>
                  );
                }}
              />
            )}
          </div>
        )}

        {feedState === 'loading' && <FeedSkeleton count={2} />}

        {feedState === 'empty' && (
          <EmptyStateCard onAction={() => handleSelectTopic('semua')} />
        )}

        {feedState === 'error' && <ErrorStateCard onRetry={handleRetry} />}

        <ScrollBendItem index={filteredArticles.length}>
          <StatePreviewPanel state={feedState} onChange={handleStatePreviewChange} />
        </ScrollBendItem>
      </main>
    </AppShell>
  );
}
