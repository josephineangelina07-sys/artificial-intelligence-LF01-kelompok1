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
  formatWibTime,
  getTodayWibDate,
  isValidWibDateString,
} from "@/lib/wib";
import {
  EmptyState,
  ErrorBanner,
  SkeletonCard,
} from "../feedback/SystemStates";
import { DigestDatePicker } from "./DigestDatePicker";
import { LoadMoreButton } from "./LoadMoreButton";
import { MobileStoryDeck } from "./MobileStoryDeck";
import { StoryCard } from "./StoryCard";
import { TopicChipBar, type TopicFilterValue } from "./TopicChipBar";

const SIDE_ROWS_CLASS: Record<1 | 2 | 3, string> = {
  1: "grid-rows-1",
  2: "grid-rows-2",
  3: "grid-rows-3",
};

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
  total: number;
  totalPages: number;
  error: string | null;
}

const INITIAL_FEED_STATE: FeedState = {
  loadedBaseKey: null,
  loadedFullKey: null,
  digestDate: null,
  updatedAt: null,
  items: [],
  total: 0,
  totalPages: 0,
  error: null,
};

function FrontPageSkeleton() {
  return (
    <div aria-hidden="true">
      {/* Mobile skeleton */}
      <div className="space-y-3 lg:hidden">
        <SkeletonCard variant="lead" />
        <SkeletonCard variant="brief" />
        <SkeletonCard variant="brief" />
      </div>

      {/* Desktop bento skeleton */}
      <div className="hidden lg:grid lg:grid-cols-12 lg:gap-4">
        <div className="lg:col-span-6 xl:col-span-7">
          <SkeletonCard variant="lead" />
        </div>
        <div className="grid grid-rows-3 gap-4 lg:col-span-6 xl:col-span-5">
          <SkeletonCard variant="brief" />
          <SkeletonCard variant="brief" />
          <SkeletonCard variant="brief" />
        </div>
      </div>
    </div>
  );
}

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
        limit: 21,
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
            total: res.pagination.total,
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

  const todayWib = getTodayWibDate();
  const displayDate =
    selectedDate ?? feed.digestDate ?? availableDates[0] ?? todayWib;
  const isArchiveMode =
    !isInitialLoading &&
    displayDate !== todayWib &&
    (selectedDate !== null || feed.digestDate !== null);
  const showZeroTopicsInfo =
    activeFilter === "for-you" &&
    status === "authenticated" &&
    me !== null &&
    me.topics.length === 0;
  const hasMore = page < feed.totalPages;

  const activeTopicName =
    activeFilter !== "all" && activeFilter !== "for-you"
      ? (topics.find((t) => t.slug === activeFilter)?.name ?? activeFilter)
      : null;

  const mobileDeckStories = feed.items.slice(0, 6);
  const mobileRestStories = feed.items.slice(6);

  const desktopLeadStory = feed.items[0] ?? null;
  const desktopSideStories = feed.items.slice(1, 4);
  const desktopGridStories = feed.items.slice(4);

  return (
    <div className="overflow-x-clip px-5 pt-3.5 lg:px-6 lg:pt-4">
      <h1 className="sr-only hidden lg:block">Berita Hari Ini — NewsBit</h1>

      {/* Mobile compact single-row header */}
      <header className="flex items-center justify-between gap-3 lg:hidden">
        <h1 className="font-display text-[26px] font-bold leading-[32px] tracking-[-0.02em] text-ink">
          NewsBit
        </h1>

        <div className="flex shrink-0 items-center gap-2">
          <DigestDatePicker
            digestDate={feed.digestDate}
            updatedAt={feed.updatedAt}
            availableDates={availableDates}
            selectedDate={selectedDate}
            onDateChange={handleDateChange}
          />
          <Link
            href="/search"
            aria-label="Cari berita"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line-strong bg-card text-ink transition-colors hover:border-ink"
          >
            <Search size={17} strokeWidth={1.7} aria-hidden="true" />
          </Link>
        </div>
      </header>

      {/* Unified topic filter + desktop date picker */}
      <div className="mt-3 lg:mt-0 lg:flex lg:items-center lg:gap-3">
        <div className="min-w-0 lg:flex-1">
          <TopicChipBar
            topics={topics}
            selected={activeFilter}
            showForYou
            singleRowDesktop
            onSelect={handleSelectTopic}
          />
        </div>
        <div className="hidden lg:flex lg:shrink-0 lg:items-center lg:gap-3">
          <span aria-hidden="true" className="h-5 w-px bg-line" />
          <DigestDatePicker
            digestDate={feed.digestDate}
            updatedAt={feed.updatedAt}
            availableDates={availableDates}
            selectedDate={selectedDate}
            onDateChange={handleDateChange}
          />
        </div>
      </div>

      {isArchiveMode ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-y border-line py-2 text-[13px]">
          <p className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-accent">
              Arsip
            </span>
            <span aria-hidden="true" className="text-ink-soft">
              ·
            </span>
            <span className="font-medium text-ink">
              {formatWibFullDate(displayDate)}
            </span>
          </p>
          {selectedDate !== null ? (
            <button
              type="button"
              onClick={() => handleDateChange(null)}
              className="font-semibold text-accent hover:underline"
            >
              Kembali ke hari ini
            </button>
          ) : null}
        </div>
      ) : null}

      {bookmarkError ? (
        <div className="mt-3.5">
          <ErrorBanner message={bookmarkError} onRetry={clearBookmarkError} />
        </div>
      ) : null}

      {showZeroTopicsInfo ? (
        <div className="mt-3.5 flex flex-col gap-3 rounded-card border border-line bg-card p-3.5 sm:flex-row sm:items-center sm:justify-between">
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

      <section aria-label="Daftar berita" className="mt-4">
        {isInitialLoading ? (
          <FrontPageSkeleton />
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
              selectedDate !== null
                ? "Kembali ke hari ini"
                : "Lihat semua topik"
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
            {/* Mobile: Horizontal Swipe Deck + Dense Brief List */}
            <div className="lg:hidden">
              <MobileStoryDeck
                stories={mobileDeckStories}
                pendingIds={pendingIds}
                onToggleBookmark={handleToggleBookmark}
              />

              {mobileRestStories.length > 0 ? (
                <div className="mt-6 border-t border-line pt-4">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h2 className="font-display text-[19px] font-semibold leading-[24px] text-ink">
                      {activeTopicName
                        ? `Berita ${activeTopicName} Lainnya`
                        : "Berita Lainnya"}
                    </h2>
                    <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-ink-soft">
                      {mobileRestStories.length} cerita
                    </span>
                  </div>
                  <div className="space-y-2.5">
                    {mobileRestStories.map((story) => (
                      <StoryCard
                        key={story.id}
                        story={story}
                        variant="brief"
                        headingAs="h3"
                        bookmarkPending={pendingIds.has(story.id)}
                        onToggleBookmark={handleToggleBookmark}
                      />
                    ))}
                  </div>
                </div>
              ) : null}
            </div>

            {/* Desktop: 12-Col Front-Page Bento + 3-Col Dense Grid */}
            <div className="hidden lg:block">
              {desktopLeadStory ? (
                desktopSideStories.length === 0 ? (
                  <div className="max-w-3xl">
                    <StoryCard
                      story={desktopLeadStory}
                      variant="lead"
                      priority
                      bookmarkPending={pendingIds.has(desktopLeadStory.id)}
                      onToggleBookmark={handleToggleBookmark}
                    />
                  </div>
                ) : (
                  <div className="grid grid-cols-12 items-stretch gap-4">
                    <div className="col-span-6 xl:col-span-7">
                      <StoryCard
                        story={desktopLeadStory}
                        variant="lead"
                        priority
                        bookmarkPending={pendingIds.has(desktopLeadStory.id)}
                        onToggleBookmark={handleToggleBookmark}
                      />
                    </div>
                    <div
                      className={`col-span-6 grid gap-4 xl:col-span-5 ${
                        SIDE_ROWS_CLASS[desktopSideStories.length as 1 | 2 | 3]
                      }`}
                    >
                      {desktopSideStories.map((story) => (
                        <StoryCard
                          key={story.id}
                          story={story}
                          variant="brief"
                          bookmarkPending={pendingIds.has(story.id)}
                          onToggleBookmark={handleToggleBookmark}
                        />
                      ))}
                    </div>
                  </div>
                )
              ) : null}

              {desktopGridStories.length > 0 ? (
                <div className="mt-7 border-t border-line pt-5">
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <h2 className="font-display text-[20px] font-semibold leading-[26px] text-ink">
                      {activeTopicName
                        ? `Selengkapnya di ${activeTopicName}`
                        : "Sorotan Lintas Topik"}
                    </h2>
                    <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-ink-soft">
                      {desktopGridStories.length} cerita
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-4 xl:grid-cols-3">
                    {desktopGridStories.map((story) => (
                      <StoryCard
                        key={story.id}
                        story={story}
                        variant="grid"
                        headingAs="h3"
                        bookmarkPending={pendingIds.has(story.id)}
                        onToggleBookmark={handleToggleBookmark}
                      />
                    ))}
                  </div>
                </div>
              ) : null}
            </div>

            {feed.error ? (
              <div className="mt-4">
                <ErrorBanner
                  message={feed.error}
                  onRetry={() => setRetryCount((c) => c + 1)}
                />
              </div>
            ) : null}

            <div className="mt-5">
              <LoadMoreButton
                hasMore={hasMore}
                loading={isLoadingMore}
                onClick={() => setPage((p) => p + 1)}
              />
            </div>

            {!isInitialLoading && feed.items.length > 0 && feed.updatedAt ? (
              <p className="mt-5 border-t border-line pt-3 font-mono text-[11px] text-ink-soft">
                {formatWibFullDate(displayDate)} · Diperbarui{" "}
                {formatWibTime(feed.updatedAt)}
              </p>
            ) : null}
          </>
        )}
      </section>
    </div>
  );
}
