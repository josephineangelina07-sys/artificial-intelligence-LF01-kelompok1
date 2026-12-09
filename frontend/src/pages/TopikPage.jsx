import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react';
import {
  PRESET_TOPICS,
  createCustomTopicArticle,
} from '../data/articles';
import { useNewsBit } from '../context/NewsBitContext';
import AppShell from '../components/AppShell';
import DatePicker from '../components/DatePicker';
import NewsCard from '../components/NewsCard';
import QuotaRing from '../components/QuotaRing';
import AnimatedList from '../components/effects/AnimatedList';
import { ScrollBendItem } from '../components/effects/ScrollBend';
import SwipeRow from '../components/effects/SwipeRow';
import { BookmarkIcon, CloseIcon, SearchIcon } from '../components/Icons';
import {
  EmptyStateCard,
  ErrorStateCard,
  FeedSkeleton,
  StatePreviewPanel,
} from '../components/StateViews';

export default function TopikPage() {
  const [searchParams] = useSearchParams();
  const reducedMotion = useReducedMotion();
  const hashGroupId = useId();
  const {
    isLoggedIn,
    pins,
    toggleArticlePin,
    topicRemaining,
    maxTopicQuota,
    allArticlesMap,
    consumeTopicQuota,
    addCustomArticle,
  } = useNewsBit();

  const [inputValue, setInputValue] = useState('');
  const [activePresetSlug, setActivePresetSlug] = useState('subsidi-ev');
  const [customResult, setCustomResult] = useState(null); // { label, articles }
  const [isDropdownOpen, setIsDropdownOpen] = useState(
    searchParams.get('dropdown') === 'open'
  );
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [errorMsg, setErrorMsg] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [feedState, setFeedState] = useState('normal');
  const [datePulse, setDatePulse] = useState(false);
  const [openSourceCardId, setOpenSourceCardId] = useState(null);
  const [swipeToast, setSwipeToast] = useState(null);
  const [dropdownPos, setDropdownPos] = useState(null);

  const inputRef = useRef(null);
  const comboboxRef = useRef(null);
  const dropdownRef = useRef(null);
  const toastTimerRef = useRef(null);

  const updateDropdownPos = useCallback(() => {
    const el = comboboxRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setDropdownPos({
      top: rect.bottom + 6,
      left: rect.left,
      width: rect.width,
    });
  }, []);

  useLayoutEffect(() => {
    if (!isDropdownOpen) return undefined;
    updateDropdownPos();
    window.addEventListener('scroll', updateDropdownPos, { capture: true, passive: true });
    window.addEventListener('resize', updateDropdownPos, { passive: true });
    return () => {
      window.removeEventListener('scroll', updateDropdownPos, true);
      window.removeEventListener('resize', updateDropdownPos);
    };
  }, [isDropdownOpen, updateDropdownPos]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const handleSwipeSave = (articleId) => {
    const willPin = !pins[articleId];
    toggleArticlePin(articleId);
    setSwipeToast(willPin ? 'Disimpan ke Tersimpan' : 'Dihapus dari Tersimpan');
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setSwipeToast(null), 2200);
  };

  useEffect(() => {
    document.title = 'Topik — NewsBit';
    if (searchParams.get('focus') === '1') {
      inputRef.current?.focus();
    }
    if (searchParams.get('dropdown') === 'open') {
      setInputValue('#');
      setIsDropdownOpen(true);
    }
  }, [searchParams]);

  useEffect(() => {
    function handleOutside(e) {
      const inCombobox = comboboxRef.current && comboboxRef.current.contains(e.target);
      const inDropdown = dropdownRef.current && dropdownRef.current.contains(e.target);
      if (!inCombobox && !inDropdown) {
        setIsDropdownOpen(false);
      }
    }
    function handleEscape(e) {
      if (e.key === 'Escape') {
        setIsDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const hashFilterNeedle = useMemo(() => {
    const match = inputValue.match(/(?:^|\s)#([^\s]*)$/);
    if (match) return match[1].toLowerCase();
    if (inputValue.trim().startsWith('#')) {
      return inputValue.trim().slice(1).toLowerCase();
    }
    return '';
  }, [inputValue]);

  const filteredPresets = useMemo(() => {
    if (!hashFilterNeedle) return PRESET_TOPICS;
    return PRESET_TOPICS.filter(
      (item) =>
        item.display.toLowerCase().includes(hashFilterNeedle) ||
        item.slug.includes(hashFilterNeedle)
    );
  }, [hashFilterNeedle]);

  const activePreset =
    PRESET_TOPICS.find((p) => p.slug === activePresetSlug) || PRESET_TOPICS[0];

  const displayedLabel = customResult ? customResult.label : activePreset.label;
  const displayedArticles = useMemo(() => {
    if (customResult) return customResult.articles;
    return (activePreset.articleIds || [])
      .map((aid) => allArticlesMap[aid])
      .filter(Boolean);
  }, [customResult, activePreset, allArticlesMap]);

  const selectPreset = (slug) => {
    setCustomResult(null);
    setActivePresetSlug(slug);
    const preset = PRESET_TOPICS.find((p) => p.slug === slug) || PRESET_TOPICS[0];
    setFeedState(preset.articleIds.length === 0 ? 'empty' : 'normal');
  };

  const pickPresetFromDropdown = (preset) => {
    setInputValue(`#${preset.display}`);
    setErrorMsg(false);
    setIsDropdownOpen(false);
    setHighlightedIndex(-1);
    selectPreset(preset.slug);
  };

  const handleHashToggle = () => {
    if (isDropdownOpen) {
      setIsDropdownOpen(false);
      return;
    }
    if (!inputValue.trim().startsWith('#')) {
      setInputValue('#');
    }
    inputRef.current?.focus();
    setIsDropdownOpen(true);
    setHighlightedIndex(-1);
  };

  const handleInputChange = (e) => {
    const raw = e.target.value;
    setInputValue(raw);
    const trimmed = raw.trim();
    if (trimmed.length >= 3) {
      setErrorMsg(false);
    }

    const hashMatch = raw.match(/(?:^|\s)#([^\s]*)$/);
    if (hashMatch || trimmed.startsWith('#')) {
      setHighlightedIndex(-1);
      setIsDropdownOpen(true);
    } else {
      setIsDropdownOpen(false);
    }
  };

  const handleInputKeyDown = (e) => {
    if (!isDropdownOpen) return;
    if (e.key === 'ArrowDown') {
      if (filteredPresets.length === 0) return;
      e.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % filteredPresets.length);
    } else if (e.key === 'ArrowUp') {
      if (filteredPresets.length === 0) return;
      e.preventDefault();
      setHighlightedIndex((prev) =>
        prev <= 0 ? filteredPresets.length - 1 : prev - 1
      );
    } else if (
      e.key === 'Enter' &&
      highlightedIndex >= 0 &&
      filteredPresets[highlightedIndex]
    ) {
      e.preventDefault();
      pickPresetFromDropdown(filteredPresets[highlightedIndex]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setIsDropdownOpen(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const raw = inputValue.trim();

    if (raw.startsWith('#')) {
      const tagQuery = raw.slice(1).trim().toLowerCase();
      const exactPreset = PRESET_TOPICS.find(
        (item) => item.slug === tagQuery || item.display.toLowerCase() === tagQuery
      );
      if (exactPreset) {
        setErrorMsg(false);
        setIsDropdownOpen(false);
        selectPreset(exactPreset.slug);
        return;
      }
    }

    const query = raw.replace(/^#+/, '').trim();
    if (query.length < 3) {
      setErrorMsg(true);
      inputRef.current?.focus();
      return;
    }

    if (topicRemaining <= 0 || isProcessing) return;

    setIsDropdownOpen(false);
    setErrorMsg(false);
    setIsProcessing(true);
    setFeedState('loading');

    window.setTimeout(() => {
      const newArticle = createCustomTopicArticle(query);
      addCustomArticle(newArticle);
      consumeTopicQuota();
      setIsProcessing(false);
      setCustomResult({
        label: query,
        articles: [newArticle],
      });
      setFeedState('normal');
    }, 800);
  };

  const exhausted = topicRemaining <= 0;
  const hashActive = isDropdownOpen || inputValue.trim().startsWith('#');

  return (
    <AppShell skipLabel="Lewati ke daftar topik">
      {/* Header */}
      <header className="px-[20px] pt-5 pb-2 flex flex-col gap-2 text-left relative z-50">
        <h1 className="font-display text-[32px] leading-[40px] tracking-[-0.02em] font-bold text-ink">
          Topik
        </h1>
        <DatePicker
          className="self-start"
          onDateChange={() => {
            setDatePulse(true);
            window.setTimeout(() => setDatePulse(false), 180);
          }}
        />
      </header>

      {/* Unified Topic Search & # Filter Input */}
      <section
        aria-label="Cari atau filter topik"
        className="px-[20px] pt-1 pb-5 border-b border-line relative z-40"
      >
        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="custom-topic-input"
              className="font-button text-[14px] font-semibold text-ink"
            >
              Cari topik atau ketik # untuk filter
            </label>
            <span className="font-meta text-[11px] leading-[16px] uppercase tracking-[0.06em] text-ink-soft tabular-nums">
              {inputValue.length}/80
            </span>
          </div>

          <div ref={comboboxRef} className="relative z-30">
            <div className="h-[48px] w-full rounded-full border border-line-strong bg-card shadow-card flex items-center pl-2 pr-2.5 gap-1.5 transition-colors focus-within:ring-2 focus-within:ring-accent focus-within:border-accent">
              <button
                type="button"
                onClick={handleHashToggle}
                aria-label="Buka filter topik dengan tanda pagar"
                aria-expanded={isDropdownOpen}
                className={`size-9 shrink-0 rounded-full border inline-flex items-center justify-center font-meta text-[14px] font-medium press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  hashActive
                    ? 'bg-accent text-white border-accent'
                    : 'bg-paper text-ink-soft border-line hover:text-accent hover:border-accent'
                }`}
              >
                #
              </button>

              <input
                ref={inputRef}
                id="custom-topic-input"
                name="topic"
                type="text"
                maxLength={80}
                autoComplete="off"
                enterKeyHint="search"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={isDropdownOpen}
                value={inputValue}
                onChange={handleInputChange}
                onKeyDown={handleInputKeyDown}
                placeholder="Ketik topik atau #ekonomi, #nasional…"
                className="flex-1 min-w-0 h-full border-0 bg-transparent px-1 py-0 font-body text-[15px] text-ink placeholder:text-ink-soft shadow-none ring-0 focus:ring-0 focus:outline-none"
              />

              {inputValue.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setInputValue('');
                    setErrorMsg(false);
                    setIsDropdownOpen(false);
                    inputRef.current?.focus();
                  }}
                  aria-label="Hapus teks topik"
                  className="size-[32px] shrink-0 rounded-full text-ink-soft hover:text-ink hover:bg-paper inline-flex items-center justify-center press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <CloseIcon size={16} />
                </button>
              )}
            </div>

            {typeof document !== 'undefined'
              ? createPortal(
                  <AnimatePresence>
                    {isDropdownOpen && dropdownPos && (
                      <motion.div
                        ref={dropdownRef}
                        role="listbox"
                        aria-label="Pilihan filter topik"
                        initial={reducedMotion ? false : { opacity: 0, y: -4, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={
                          reducedMotion ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.98 }
                        }
                        transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                        style={{
                          top: dropdownPos.top,
                          left: dropdownPos.left,
                          width: dropdownPos.width,
                        }}
                        className="fixed z-[70] rounded-[16px] bg-card border border-line-strong shadow-[0_8px_20px_rgba(42,36,32,0.12)] overflow-hidden origin-top"
                      >
                        <div className="px-3.5 py-2.5 border-b border-line bg-paper/60 flex items-center justify-between gap-2">
                          <span className="font-button text-[11px] leading-[14px] font-semibold text-ink-soft">
                            Filter topik (#)
                          </span>
                          <span className="font-button text-[11px] leading-[14px] text-ink-soft">
                            Pilih atau lanjut ketik
                          </span>
                        </div>

                        <div className="max-h-[260px] overflow-y-auto overscroll-contain divide-y divide-line/60">
                          {filteredPresets.length === 0 ? (
                            <div className="px-3.5 py-3 text-left font-body text-[14px] leading-[20px] text-ink-soft">
                              Tidak ada filter preset cocok — tekan tombol di bawah untuk membuat rangkuman kustom.
                            </div>
                          ) : (
                            <LayoutGroup id={`topik-hash-${hashGroupId}`}>
                              {filteredPresets.map((item, idx) => {
                                const isCurrent = !customResult && item.slug === activePresetSlug;
                                const isHighlighted =
                                  idx === highlightedIndex ||
                                  (highlightedIndex === -1 && isCurrent);
                                return (
                                  <button
                                    key={item.slug}
                                    type="button"
                                    role="option"
                                    aria-selected={idx === highlightedIndex}
                                    onMouseEnter={() => setHighlightedIndex(idx)}
                                    onClick={() => pickPresetFromDropdown(item)}
                                    className="relative w-full min-h-[44px] px-3.5 py-2 flex items-center justify-between gap-2 text-left focus-visible:outline-none"
                                  >
                                    {isHighlighted && (
                                      <motion.span
                                        layoutId={reducedMotion ? undefined : 'topik-hash-glide'}
                                        transition={
                                          reducedMotion
                                            ? { duration: 0.01 }
                                            : { type: 'spring', stiffness: 460, damping: 34 }
                                        }
                                        aria-hidden="true"
                                        className="pointer-events-none absolute inset-x-1.5 inset-y-1 rounded-[10px] bg-paper border border-line/80"
                                      />
                                    )}
                                    <span className="relative z-10 inline-flex items-center gap-1 min-w-0">
                                      <span className="font-meta text-[13px] font-medium text-accent shrink-0">
                                        #
                                      </span>
                                      <span className="font-button text-[14px] font-semibold text-ink truncate">
                                        {item.display}
                                      </span>
                                    </span>
                                    <span className="relative z-10 inline-flex items-center gap-2 shrink-0">
                                      <span className="font-meta text-[12px] text-ink-soft tabular-nums">
                                        {item.articleIds.length} rangkuman
                                      </span>
                                      {isCurrent && (
                                        <span
                                          className="size-[6px] rounded-full bg-accent shrink-0"
                                          aria-hidden="true"
                                        />
                                      )}
                                    </span>
                                  </button>
                                );
                              })}
                            </LayoutGroup>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>,
                  document.body
                )
              : null}
          </div>

          {errorMsg && (
            <p role="alert" className="font-body text-[14px] text-accent font-semibold text-left">
              Masukkan topik berita minimal 3 karakter sebelum membuat rangkuman.
            </p>
          )}

          <button
            type="submit"
            disabled={exhausted || isProcessing}
            className="w-full h-[52px] rounded-[12px] bg-accent text-white shadow-cta font-button text-[15px] font-semibold inline-flex items-center justify-center gap-2 press-btn disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
          >
            <SearchIcon size={20} />
            <span>Buat rangkuman topik</span>
          </button>

          <QuotaRing
            remaining={topicRemaining}
            max={maxTopicQuota}
            unit="topik"
            className="w-full"
          />

          {exhausted && (
            <div
              role="alert"
              className="bg-bubble-agent border border-line rounded-[16px] p-4 flex flex-col items-start gap-2.5 text-left"
            >
              <p className="font-body text-[14px] leading-[22px] text-ink text-pretty">
                {isLoggedIn
                  ? 'Kuota topik kustom hari ini habis (0/5). Kuota direset pukul 00:00 WIB.'
                  : 'Kuota topik kustom hari ini habis. Masuk gratis untuk mendapatkan 5 topik kustom per hari.'}
              </p>
              {!isLoggedIn && (
                <Link
                  to="/akun"
                  className="h-[44px] px-4 rounded-[12px] bg-accent text-white shadow-cta font-button text-[14px] font-semibold inline-flex items-center justify-center press-btn"
                >
                  Masuk akun gratis
                </Link>
              )}
            </div>
          )}

          {isProcessing && (
            <div
              role="status"
              aria-live="polite"
              className="bg-bubble-agent border border-line rounded-[16px] px-4 py-3 flex items-center justify-between gap-2"
            >
              <span className="font-body text-[14px] font-semibold text-ink">
                Memproses rangkuman…
              </span>
              <span className="font-meta text-[12px] text-ink-soft tabular-nums">
                &lt; 15 detik
              </span>
            </div>
          )}
        </form>
      </section>

      {/* Filtered Feed */}
      <main id="main-content" className="relative z-0 isolate flex-1 px-[20px] pt-4 pb-24 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <span className="font-button text-[13px] leading-[18px] font-semibold text-ink-soft truncate">
            Topik: {displayedLabel}
          </span>
          <span className="font-meta text-[12px] leading-[16px] text-source-text tabular-nums shrink-0">
            {displayedArticles.length} rangkuman
          </span>
        </div>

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
            <AnimatedList
              items={displayedArticles}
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
          </div>
        )}

        {feedState === 'loading' && <FeedSkeleton count={1} />}

        {feedState === 'empty' && (
          <EmptyStateCard
            label="Belum ada rangkuman"
            message="Belum ada berita yang terverifikasi untuk topik ini pada edisi hari ini."
            actionLabel="Kembali ke topik Subsidi EV"
            onAction={() => selectPreset('subsidi-ev')}
          />
        )}

        {feedState === 'error' && (
          <ErrorStateCard
            label="Galat pemrosesan"
            message="Rangkuman topik gagal dibuat. Periksa koneksi Anda lalu coba lagi."
            onRetry={() => {
              setFeedState('loading');
              window.setTimeout(() => selectPreset('subsidi-ev'), 450);
            }}
          />
        )}

        <ScrollBendItem index={displayedArticles.length}>
          <StatePreviewPanel
            state={feedState}
            onChange={(next) => {
              if (next === 'normal') {
                selectPreset('subsidi-ev');
              } else {
                setFeedState(next);
              }
            }}
          />
        </ScrollBendItem>
      </main>
    </AppShell>
  );
}
