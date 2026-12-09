"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Info, Search } from "lucide-react";
import {
  getDigest,
  getDigestDates,
  getTopics,
  type DigestResponse,
  type StoryCard as StoryCardType,
  type Topic,
  type TopicSlug,
} from "@/lib/api";
import { useAuth } from "@/components/auth/AuthProvider";
import { useBookmarkToggle } from "@/lib/useBookmarkToggle";
import {
  formatWibFullDate,
  getTodayWibDate,
  isValidWibDateString,
} from "@/lib/wib";
import { EmptyState, ErrorBanner, SkeletonCard } from "../feedback/SystemStates";
import { DigestStatusBar } from "./DigestStatusBar";
import { LoadMoreButton } from "./LoadMoreButton";
import { StoryCard } from "./StoryCard";
import { TopicChipBar, type TopicFilterValue } from "./TopicChipBar";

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

interface FeedState {
  loadedBaseKey: string | null;
  loadedFullKey: string | null;
  digestDate: string | null;
  updatedAt: string | null;
  items: StoryCardType[];
  totalPages: number;
  error: string | null;
}

const INITIAL_FEED_STATE: FeedState = {
  loadedBaseKey: null,
  loadedFullKey: null,
  digestDate: null,
  updatedAt: null,
  items: [],
  totalPages: 0,
  error: null,
};

export function HomeFeedClient() {
  const searchParams = useSearchParams();
  const initialTopicParam = searchParams.get("topic");
  const initialDateParam = searchParams.get("date");

  const { status, accessToken, me, openLoginPrompt } = useAuth();
  const { pendingIds, bookmarkError, clearBookmarkError, toggleBookmark } =
    useBookmarkToggle();

  const [topics, setTopics] = useState<Topic[]>([]);
  const [availableDates, setAvailableDates] = useState<string[]>([]);
  const [selectedDate, setSelectedDate] = useState<string | null>(() =>
    initialDateParam && isValidWibDateString(initialDateParam)
      ? initialDateParam
      : null,
  );
  const [manualFilter, setManualFilter] = useState<TopicFilterValue | null>(
    () => (isTopicSlug(initialTopicParam) ? initialTopicParam : null),
  );
  const [page, setPage] = useState(1);
  const [retryCount, setRetryCount] = useState(0);
  const [feed, setFeed] = useState<FeedState>(INITIAL_FEED_STATE);

  const activeFilter: TopicFilterValue =
    manualFilter ??
    (status === "authenticated" && (me?.topics.length ?? 0) >= 1
      ? "for-you"
      : "all");

  const baseKey = `${selectedDate ?? "latest"}|${activeFilter}|${status === "authenticated" ? "auth" : "guest"}|${retryCount}`;
  const fullKey = `${baseKey}|p${page}`;

  useEffect(() => {
    let active = true;
    getTopics()
      .then((res) => {
        if (active) setTopics(res);
      })
      .catch(() => {});

    getDigestDates({ limit: 90 })
      .then((res) => {
        if (active) setAvailableDates(res.dates);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (status === "loading") {
      return;
    }

    let cancelled = false;
    const topicParam =
      activeFilter !== "all" && activeFilter !== "for-you"
        ? activeFilter
        : undefined;
    const personalizedParam = activeFilter === "for-you" ? true : undefined;

    getDigest(
      {
        date: selectedDate ?? undefined,
        topic: topicParam,
        personalized: personalizedParam,
        page,
        limit: 15,
      },
      accessToken,
    )
      .then((res: DigestResponse) => {
        if (cancelled) return;
        setFeed((prev) => {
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
            digestDate: res.digestDate,
            updatedAt: res.updatedAt,
            items: nextItems,
            totalPages: res.pagination.totalPages,
            error: null,
          };
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const msg =
          err instanceof Error && err.message
            ? err.message
            : "Gagal memuat rangkuman berita hari ini.";
        setFeed((prev) => ({
          ...prev,
          loadedBaseKey: page === 1 ? baseKey : prev.loadedBaseKey,
          loadedFullKey: fullKey,
          error: msg,
        }));
      });

    return () => {
      cancelled = true;
    };
  }, [accessToken, activeFilter, baseKey, fullKey, page, selectedDate, status]);

  const isInitialLoading =
    status === "loading" ||
    (feed.loadedBaseKey !== baseKey && feed.loadedFullKey !== fullKey);
  const isLoadingMore =
    !isInitialLoading && page > 1 && feed.loadedFullKey !== fullKey;

  const handleSelectTopic = useCallback(
    (next: TopicFilterValue) => {
      if (next === "for-you" && status !== "authenticated") {
        openLoginPrompt(
          "Masuk ke NewsBit untuk memfilter berita berdasarkan topik minatmu.",
        );
        return;
      }
      setManualFilter(next);
      setPage(1);
    },
    [openLoginPrompt, status],
  );

  const handleDateChange = useCallback((nextDate: string | null) => {
    setSelectedDate(nextDate);
    setPage(1);
  }, []);

  const handleToggleBookmark = useCallback(
    (story: StoryCardType) => {
      void toggleBookmark({
        storyId: story.id,
        isBookmarked: story.isBookmarked,
        onOptimistic: (nextValue) => {
          setFeed((prev) => ({
            ...prev,
            items: prev.items.map((item) =>
              item.id === story.id ? { ...item, isBookmarked: nextValue } : item,
            ),
          }));
        },
      });
    },
    [toggleBookmark],
  );

  const displayDate =
    selectedDate ?? feed.digestDate ?? availableDates[0] ?? getTodayWibDate();
  const showZeroTopicsInfo =
    activeFilter === "for-you" &&
    status === "authenticated" &&
    me !== null &&
    me.topics.length === 0;
  const hasMore = page < feed.totalPages;

  return (
    <div className="px-5 pt-5 lg:px-6 lg:pt-8">
      <header className="flex items-start justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-ink-soft">
            {formatWibFullDate(displayDate)}
          </p>
          <h1 className="mt-1 font-display text-[32px] font-bold leading-[40px] tracking-[-0.02em] text-ink">
            <span className="lg:hidden">NewsBit</span>
            <span className="hidden lg:inline">Rangkuman Hari Ini</span>
          </h1>
        </div>

        <Link
          href="/search"
          aria-label="Cari berita"
          className="lg:hidden inline-flex h-11 items-center gap-2 rounded-full border border-line-strong bg-card px-4 text-sm font-semibold text-ink transition-colors hover:border-ink"
        >
          <Search size={18} strokeWidth={1.7} aria-hidden="true" />
          <span>Cari</span>
        </Link>
      </header>

      <div className="mt-4">
        <DigestStatusBar
          digestDate={feed.digestDate}
          updatedAt={feed.updatedAt}
          availableDates={availableDates}
          selectedDate={selectedDate}
          onDateChange={handleDateChange}
        />
      </div>

      <div className="mt-4">
        <TopicChipBar
          topics={topics}
          selected={activeFilter}
          showForYou
          onSelect={handleSelectTopic}
        />
      </div>

      {bookmarkError ? (
        <div className="mt-4">
          <ErrorBanner message={bookmarkError} onRetry={clearBookmarkError} />
        </div>
      ) : null}

      {showZeroTopicsInfo ? (
        <div className="mt-4 flex flex-col gap-3 rounded-card border border-line bg-card p-4 shadow-[var(--shadow-card)] sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5 text-sm text-ink">
            <Info
              size={18}
              strokeWidth={1.7}
              className="mt-0.5 shrink-0 text-accent"
              aria-hidden="true"
            />
            <p className="leading-5">
              Kamu belum memilih topik minat. Semua topik ditampilkan sementara.
            </p>
          </div>
          <Link
            href="/account"
            className="inline-flex h-10 shrink-0 items-center justify-center rounded-full border border-line-strong bg-paper px-4 text-sm font-semibold text-ink transition-colors hover:border-ink"
          >
            Atur Topik
          </Link>
        </div>
      ) : null}

      <section aria-label="Daftar berita" className="mt-4 space-y-[14px]">
        {isInitialLoading ? (
          <>
            <SkeletonCard variant="featured" />
            <SkeletonCard variant="default" />
            <SkeletonCard variant="default" />
            <SkeletonCard variant="default" />
          </>
        ) : feed.error && feed.items.length === 0 ? (
          <ErrorBanner
            message={feed.error}
            onRetry={() => setRetryCount((c) => c + 1)}
          />
        ) : feed.items.length === 0 ? (
          <EmptyState
            title="Belum ada rangkuman untuk tanggal ini"
            description="Pilih tanggal edisi lain atau tampilkan semua topik berita."
            actionLabel={
              selectedDate !== null ? "Kembali ke hari ini" : "Lihat semua topik"
            }
            onAction={() => {
              if (selectedDate !== null) {
                handleDateChange(null);
              } else {
                setManualFilter("all");
                setPage(1);
              }
            }}
          />
        ) : (
          <>
            {feed.items.map((story, idx) => (
              <StoryCard
                key={story.id}
                story={story}
                variant={idx === 0 ? "featured" : "default"}
                bookmarkPending={pendingIds.has(story.id)}
                onToggleBookmark={handleToggleBookmark}
              />
            ))}

            {feed.error ? (
              <ErrorBanner
                message={feed.error}
                onRetry={() => setRetryCount((c) => c + 1)}
              />
            ) : null}

            <div className="pt-1">
              <LoadMoreButton
                hasMore={hasMore}
                loading={isLoadingMore}
                onClick={() => setPage((p) => p + 1)}
              />
            </div>
          </>
        )}
      </section>
    </div>
  );
}
