"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Search, X } from "lucide-react";
import {
  getTopics,
  searchStories,
  type StoryCard as StoryCardType,
  type SubjectCreation,
  type SubjectSummary,
  type Topic,
  type TopicSlug,
} from "@/lib/api";
import { useAuth } from "@/components/auth/AuthProvider";
import { isThinSearchResult } from "@/lib/subject";
import { useBookmarkToggle } from "@/lib/useBookmarkToggle";
import { getTopicTheme } from "@/lib/topicTheme";
import { SubjectLinkList } from "@/components/subject/SubjectLinkList";
import { SubjectSearchAction } from "@/components/subject/SubjectSearchAction";
import { LoadMoreButton } from "@/components/digest/LoadMoreButton";
import { StoryCard } from "@/components/digest/StoryCard";
import {
  TopicChipBar,
  type TopicFilterValue,
} from "@/components/digest/TopicChipBar";
import {
  EmptyState,
  ErrorBanner,
  SkeletonCard,
} from "@/components/feedback/SystemStates";

const CANONICAL_SLUGS = new Set<string>([
  "nasional",
  "ekonomi",
  "teknologi",
  "internasional",
  "olahraga",
  "hiburan",
  "gaya-hidup",
  "otomotif",
]);

function isTopicSlug(val: string | null): val is TopicSlug {
  return val !== null && CANONICAL_SLUGS.has(val);
}

interface SearchState {
  loadedBaseKey: string | null;
  loadedFullKey: string | null;
  items: StoryCardType[];
  total: number;
  totalPages: number;
  subjects: SubjectSummary[];
  subjectCreation: SubjectCreation | null;
  error: string | null;
}

const INITIAL_SEARCH_STATE: SearchState = {
  loadedBaseKey: null,
  loadedFullKey: null,
  items: [],
  total: 0,
  totalPages: 0,
  subjects: [],
  subjectCreation: null,
  error: null,
};

export function SearchClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlQ = searchParams.get("q") ?? "";
  const urlTopicParam = searchParams.get("topic");
  const selectedTopic: TopicFilterValue = isTopicSlug(urlTopicParam)
    ? urlTopicParam
    : "all";

  const { status, accessToken } = useAuth();
  const { pendingIds, bookmarkError, clearBookmarkError, toggleBookmark } =
    useBookmarkToggle();

  const inputRef = useRef<HTMLInputElement>(null);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [inputValue, setInputValue] = useState(urlQ);
  const [page, setPage] = useState(1);
  const [retryCount, setRetryCount] = useState(0);
  const [state, setState] = useState<SearchState>(INITIAL_SEARCH_STATE);

  const syncUrl = useCallback(
    (nextQ: string, nextTopic: TopicFilterValue) => {
      const params = new URLSearchParams();
      const trimmed = nextQ.trim();
      if (trimmed) params.set("q", trimmed);
      if (nextTopic !== "all") {
        params.set("topic", nextTopic);
      }
      const qs = params.toString();
      router.replace(qs ? `/search?${qs}` : "/search", { scroll: false });
    },
    [router],
  );

  useEffect(() => {
    let active = true;
    getTopics()
      .then((res) => {
        if (active) setTopics(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const trimmedInput = inputValue.trim();
    const trimmedUrl = urlQ.trim();
    if (trimmedInput === trimmedUrl) {
      return;
    }

    const timer = setTimeout(() => {
      setPage(1);
      syncUrl(inputValue, selectedTopic);
    }, 350);

    return () => clearTimeout(timer);
  }, [inputValue, selectedTopic, syncUrl, urlQ]);

  const activeQuery = urlQ.trim();
  const isValidQuery = activeQuery.length >= 2 && activeQuery.length <= 100;
  const baseKey = `${activeQuery}|${selectedTopic}|${status === "authenticated" ? "auth" : "guest"}|${retryCount}`;
  const fullKey = `${baseKey}|p${page}`;

  useEffect(() => {
    if (status === "loading" || !isValidQuery) {
      return;
    }

    let cancelled = false;
    const topicParam: TopicSlug | undefined =
      selectedTopic !== "all" ? selectedTopic : undefined;

    searchStories(
      { q: activeQuery, topic: topicParam, page, limit: 15 },
      accessToken,
    )
      .then((res) => {
        if (cancelled) return;
        setState((prev) => {
          const isSameBase = prev.loadedBaseKey === baseKey && page > 1;
          const nextItems = isSameBase
            ? [
                ...prev.items,
                ...res.items.filter(
                  (item) => !prev.items.some((p) => p.id === item.id),
                ),
              ]
            : res.items;

          return {
            loadedBaseKey: baseKey,
            loadedFullKey: fullKey,
            items: nextItems,
            total: res.pagination.total,
            totalPages: res.pagination.totalPages,
            subjects: res.subjects,
            subjectCreation: res.subjectCreation,
            error: null,
          };
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const msg =
          err instanceof Error && err.message
            ? err.message
            : "Gagal mencari berita.";
        setState((prev) => ({
          ...prev,
          loadedBaseKey: page === 1 ? baseKey : prev.loadedBaseKey,
          loadedFullKey: fullKey,
          error: msg,
        }));
      });

    return () => {
      cancelled = true;
    };
  }, [
    accessToken,
    activeQuery,
    baseKey,
    fullKey,
    isValidQuery,
    page,
    selectedTopic,
    status,
  ]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    syncUrl(inputValue, selectedTopic);
  };

  const handleClear = () => {
    setInputValue("");
    setPage(1);
    syncUrl("", selectedTopic);
  };

  const handleTopicChange = (nextTopic: TopicFilterValue) => {
    setPage(1);
    syncUrl(inputValue, nextTopic);
  };

  const handleToggleBookmark = useCallback(
    (story: StoryCardType) => {
      void toggleBookmark({
        storyId: story.id,
        isBookmarked: story.isBookmarked,
        onOptimistic: (nextValue) => {
          setState((prev) => ({
            ...prev,
            items: prev.items.map((item) =>
              item.id === story.id
                ? { ...item, isBookmarked: nextValue }
                : item,
            ),
          }));
        },
      });
    },
    [toggleBookmark],
  );

  const isLoading =
    isValidQuery &&
    (status === "loading" ||
      (state.loadedBaseKey !== baseKey && state.loadedFullKey !== fullKey));
  const isLoadingMore =
    isValidQuery && !isLoading && page > 1 && state.loadedFullKey !== fullKey;
  const hasMore = page < state.totalPages;
  // Existing results come first; the paid action only follows thin ones.
  const subjectAction =
    state.subjectCreation && isThinSearchResult(state.total) ? (
      <div className="mt-5">
        <SubjectSearchAction
          key={activeQuery}
          keyword={activeQuery}
          creation={state.subjectCreation}
        />
      </div>
    ) : null;

  return (
    <div className="px-5 pt-5 lg:px-8 lg:pt-8 xl:px-10">
      <div className="flex items-center gap-3">
        <Link
          href="/"
          aria-label="Kembali ke Beranda"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line-strong bg-card text-ink transition-[border-color,transform] duration-150 hover:border-obsidian active:scale-95"
        >
          <ArrowLeft size={19} strokeWidth={1.9} aria-hidden="true" />
        </Link>
        <h1 className="font-display text-[30px] font-extrabold leading-[1.1] tracking-[-0.03em] text-ink lg:text-[36px]">
          Cari Berita
        </h1>
      </div>

      <form onSubmit={handleSubmit} role="search" className="mt-4">
        <div className="relative flex min-w-0 items-center">
          <Search
            size={19}
            strokeWidth={1.9}
            className="pointer-events-none absolute left-4.5 text-ink-soft"
            aria-hidden="true"
          />
          <label htmlFor="search-stories-input" className="sr-only">
            Cari berita lintas hari
          </label>
          <input
            ref={inputRef}
            id="search-stories-input"
            type="search"
            value={inputValue}
            maxLength={100}
            autoFocus
            onChange={(e) => setInputValue(e.target.value)}
            placeholder="Cari kata kunci judul atau ringkasan lintas hari..."
            className="h-14 w-full rounded-full border border-line-strong bg-card pl-12 pr-12 text-[16px] text-ink placeholder:text-ink-soft transition-colors focus:border-accent focus:ring-2 focus:ring-accent/20 focus:outline-none [&::-webkit-search-cancel-button]:appearance-none"
          />
          {inputValue.length > 0 ? (
            <button
              type="button"
              onClick={handleClear}
              aria-label="Hapus kata kunci"
              className="absolute right-2 inline-flex h-10 w-10 items-center justify-center rounded-full text-ink-soft transition-colors hover:bg-paper hover:text-ink"
            >
              <X size={18} strokeWidth={1.9} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </form>

      <div className="mt-4">
        <TopicChipBar
          topics={topics}
          selected={selectedTopic}
          onSelect={handleTopicChange}
        />
      </div>

      {bookmarkError ? (
        <div className="mt-4">
          <ErrorBanner message={bookmarkError} onRetry={clearBookmarkError} />
        </div>
      ) : null}

      <section className="mt-6">
        {inputValue.trim().length === 0 ? (
          <div className="rounded-hero border border-line bg-card p-6 sm:p-8">
            <h2 className="font-display text-[22px] font-extrabold leading-[1.2] tracking-[-0.02em] text-ink">
              Jelajahi berdasarkan topik
            </h2>
            <p className="mt-1.5 max-w-[56ch] text-[15px] leading-[1.6] text-ink-soft">
              Ketik kata kunci di atas untuk mencari berita lintas edisi, atau
              pilih topik di bawah untuk memfokuskan pencarianmu.
            </p>
            {topics.length > 0 ? (
              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {topics.map((topic) => {
                  const theme = getTopicTheme(topic.slug);
                  const isSelected = selectedTopic === topic.slug;
                  return (
                    <button
                      key={topic.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => {
                        handleTopicChange(isSelected ? "all" : topic.slug);
                        inputRef.current?.focus();
                      }}
                      className={`group flex min-h-14 items-center justify-between gap-2 rounded-[18px] border px-4 py-3 text-left font-display text-[15px] font-bold transition-[transform,box-shadow] duration-200 ease-[var(--ease-expo-out)] motion-safe:hover:-translate-y-0.5 hover:shadow-[var(--shadow-card)] active:scale-[0.98] ${
                        isSelected ? "ring-2 ring-obsidian ring-offset-1" : ""
                      }`}
                      style={{
                        backgroundColor: theme.surface,
                        borderColor: isSelected
                          ? theme.borderStrong
                          : theme.border,
                        color: theme.badgeText,
                      }}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: theme.dot }}
                        />
                        <span className="truncate">{topic.name}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>
        ) : inputValue.trim().length === 1 ? (
          <p className="text-[15px] leading-[23px] text-ink-soft">
            Ketik minimal 2 karakter untuk mulai mencari.
          </p>
        ) : isLoading ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-5">
            <SkeletonCard variant="default" />
            <SkeletonCard variant="default" />
            <SkeletonCard variant="default" />
            <SkeletonCard variant="default" />
          </div>
        ) : state.error && state.items.length === 0 ? (
          <ErrorBanner
            message={state.error}
            onRetry={() => setRetryCount((c) => c + 1)}
          />
        ) : state.items.length === 0 && state.subjects.length === 0 ? (
          <>
            <EmptyState
              title={`Tidak ada berita yang cocok untuk "${activeQuery}"`}
              description={
                selectedTopic !== "all"
                  ? "Coba reset filter topik atau gunakan kata kunci lain."
                  : "Coba gunakan kata kunci yang lebih umum."
              }
              actionLabel={selectedTopic !== "all" ? "Reset filter" : undefined}
              onAction={
                selectedTopic !== "all"
                  ? () => handleTopicChange("all")
                  : undefined
              }
            />
            {subjectAction}
          </>
        ) : (
          <>
            {state.subjects.length > 0 ? (
              <div className="mb-5">
                <SubjectLinkList subjects={state.subjects} />
              </div>
            ) : null}

            {state.items.length > 0 ? (
              <>
                <p className="mb-4 font-mono text-xs font-semibold text-ink-soft">
                  Menampilkan {state.total} hasil untuk &ldquo;{activeQuery}
                  &rdquo;
                </p>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-5">
                  {state.items.map((story) => (
                    <StoryCard
                      key={story.id}
                      story={story}
                      variant="default"
                      showDate
                      bookmarkPending={pendingIds.has(story.id)}
                      onToggleBookmark={handleToggleBookmark}
                    />
                  ))}
                </div>

                <div className="mt-6">
                  <LoadMoreButton
                    hasMore={hasMore}
                    loading={isLoadingMore}
                    onClick={() => setPage((p) => p + 1)}
                  />
                </div>
              </>
            ) : null}

            {subjectAction}
          </>
        )}
      </section>
    </div>
  );
}
