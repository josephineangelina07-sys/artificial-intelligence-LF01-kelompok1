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
  formatWibShortDate,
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
      <div className="space-y-3.5 lg:hidden">
        <SkeletonCard variant="lead" />
        <SkeletonCard variant="brief" />
        <SkeletonCard variant="brief" />
      </div>

      {/* Desktop bento skeleton */}
      <div className="hidden lg:grid lg:grid-cols-12 lg:items-stretch lg:gap-5 xl:gap-6">
        <div className="lg:col-span-6 xl:col-span-7">
          <SkeletonCard variant="lead" />
        </div>
        <div className="flex flex-col overflow-hidden rounded-hero border border-line bg-card lg:col-span-6 xl:col-span-5">
          <div className="flex items-center justify-between border-b border-line px-6 py-4">
            <div className="h-5 w-36 animate-pulse rounded bg-line/85" />
            <div className="h-5 w-20 animate-pulse rounded-full bg-line/70" />
          </div>
          <div className="flex flex-1 flex-col divide-y divide-line">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="flex flex-1 animate-pulse items-stretch gap-4 px-6 py-4.5"
              >
                <div className="h-[92px] w-[108px] shrink-0 rounded-[14px] bg-line/75" />
                <div className="flex flex-1 flex-col justify-between py-0.5">
                  <div className="h-5 w-20 rounded-full bg-line/80" />
                  <div className="space-y-2">
                    <div className="h-4 w-11/12 rounded bg-line/90" />
                    <div className="h-4 w-3/4 rounded bg-line/80" />
                  </div>
                  <div className="h-3.5 w-28 rounded bg-line/70" />
                </div>
              </div>
            ))}
          </div>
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

  const editionHeadline = activeTopicName
    ? activeTopicName
    : activeFilter === "for-you"
      ? "Untuk Kamu"
      : isArchiveMode
        ? "Arsip Edisi"
        : "Edisi Hari Ini";

  const mobileDeckStories = feed.items.slice(0, 6);
  const mobileRestStories = feed.items.slice(6);

  const desktopLeadStory = feed.items[0] ?? null;
  const desktopSideStories = feed.items.slice(1, 4);
  const desktopGridStories = feed.items.slice(4);

  return (
    <div className="overflow-x-clip px-5 pt-4 lg:px-8 lg:pt-6 xl:px-10">
      {/* Mobile compact header */}
      <header className="flex items-center justify-between gap-3 lg:hidden">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            aria-hidden="true"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-obsidian font-display text-[17px] font-extrabold text-white"
          >
            N
          </span>
          <div className="min-w-0">
            <h1 className="font-display text-[22px] font-extrabold leading-none tracking-[-0.03em] text-ink">
              NewsBit
            </h1>
            <p className="mt-1 truncate font-mono text-xs font-medium leading-none text-ink-soft">
              {formatWibShortDate(displayDate, { includeYear: false })}
            </p>
          </div>
        </div>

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
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line-strong bg-card text-ink transition-colors hover:border-obsidian"
          >
            <Search size={17} strokeWidth={1.9} aria-hidden="true" />
          </Link>
        </div>
      </header>

      {/* Desktop editorial masthead */}
      <header className="hidden lg:flex lg:items-end lg:justify-between lg:gap-6">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1.5">
          <h1 className="font-display text-[34px] font-extrabold leading-[1.08] tracking-[-0.03em] text-ink xl:text-[40px]">
            {editionHeadline}
          </h1>
          <p className="inline-flex flex-wrap items-center gap-2 font-mono text-xs font-medium text-ink-soft">
            <span>{formatWibFullDate(displayDate)}</span>
            {!isInitialLoading && feed.total > 0 ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="rounded-full border border-line bg-card px-2.5 py-0.5 text-ink">
                  {feed.total} cerita
                </span>
              </>
            ) : null}
          </p>
        </div>

        <div className="shrink-0">
          <DigestDatePicker
            digestDate={feed.digestDate}
            updatedAt={feed.updatedAt}
            availableDates={availableDates}
            selectedDate={selectedDate}
            onDateChange={handleDateChange}
          />
        </div>
      </header>

      {/* Topic filter rail */}
      <div className="mt-3.5 lg:mt-4">
        <TopicChipBar
          topics={topics}
          selected={activeFilter}
          showForYou
          singleRowDesktop
          onSelect={handleSelectTopic}
        />
      </div>

      {isArchiveMode ? (
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-[18px] border border-accent/25 bg-accent-soft/75 px-4 py-2.5 text-[13.5px]">
          <p className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-accent px-2.5 py-0.5 text-xs font-semibold text-white">
              Arsip
            </span>
            <span className="font-semibold text-ink">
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
        <div className="mt-4">
          <ErrorBanner message={bookmarkError} onRetry={clearBookmarkError} />
        </div>
      ) : null}

      {showZeroTopicsInfo ? (
        <div className="mt-4 flex flex-col gap-3 rounded-card border border-line bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5 text-sm text-ink">
            <Info
              size={18}
              strokeWidth={1.8}
              className="mt-0.5 shrink-0 text-accent"
              aria-hidden="true"
            />
            <p className="leading-5">
              Kamu belum memilih topik minat. Semua topik ditampilkan sementara.
            </p>
          </div>
          <Link
            href="/account"
            className="inline-flex h-10 shrink-0 items-center justify-center rounded-full border border-line-strong bg-paper px-4 text-sm font-semibold text-ink transition-colors hover:border-obsidian"
          >
            Atur Topik
          </Link>
        </div>
      ) : null}

      <section aria-label="Daftar berita" className="mt-4 lg:mt-5">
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
            {/* Mobile: Horizontal Swipe Deck + Clean Editorial Brief Sheet */}
            <div className="lg:hidden">
              <MobileStoryDeck
                stories={mobileDeckStories}
                pendingIds={pendingIds}
                onToggleBookmark={handleToggleBookmark}
              />

              {mobileRestStories.length > 0 ? (
                <div className="mt-7">
                  <div className="mb-3 flex items-baseline justify-between gap-2">
                    <h2 className="font-display text-[22px] font-extrabold leading-[1.2] tracking-[-0.025em] text-ink">
                      {activeTopicName
                        ? `Berita ${activeTopicName} Lainnya`
                        : "Berita Lainnya"}
                    </h2>
                    <span className="rounded-full border border-line bg-card px-2.5 py-0.5 font-mono text-xs font-medium text-ink-soft">
                      {mobileRestStories.length} cerita
                    </span>
                  </div>
                  <div className="overflow-hidden rounded-card border border-line bg-card divide-y divide-line">
                    {mobileRestStories.map((story) => (
                      <StoryCard
                        key={story.id}
                        story={story}
                        variant="brief"
                        headingAs="h3"
                        embedded
                        bookmarkPending={pendingIds.has(story.id)}
                        onToggleBookmark={handleToggleBookmark}
                      />
                    ))}
                  </div>
                </div>
              ) : null}
            </div>

            {/* Desktop: 12-Col Front-Page Bento (Pastel Lead Hero + Pure-White Briefs Ledger) + 3-Col Pastel Grid */}
            <div className="hidden lg:block">
              {desktopLeadStory ? (
                desktopSideStories.length === 0 ? (
                  <div className="max-w-4xl">
                    <StoryCard
                      story={desktopLeadStory}
                      variant="lead"
                      priority
                      bookmarkPending={pendingIds.has(desktopLeadStory.id)}
                      onToggleBookmark={handleToggleBookmark}
                    />
                  </div>
                ) : (
                  <div className="grid grid-cols-12 items-stretch gap-5 xl:gap-6">
                    <div className="col-span-6 xl:col-span-7">
                      <StoryCard
                        story={desktopLeadStory}
                        variant="lead"
                        priority
                        bookmarkPending={pendingIds.has(desktopLeadStory.id)}
                        onToggleBookmark={handleToggleBookmark}
                      />
                    </div>
                    <div className="col-span-6 flex flex-col overflow-hidden rounded-hero border border-line bg-card xl:col-span-5">
                      <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-4 lg:px-6">
                        <h2 className="font-display text-[19px] font-extrabold leading-none tracking-[-0.02em] text-ink">
                          Sekilas Hari Ini
                        </h2>
                        <span className="rounded-full bg-paper px-2.5 py-1 font-mono text-xs font-medium leading-none text-ink-soft">
                          {desktopSideStories.length} sorotan
                        </span>
                      </div>
                      <div className="flex flex-1 flex-col divide-y divide-line">
                        {desktopSideStories.map((story) => (
                          <StoryCard
                            key={story.id}
                            story={story}
                            variant="brief"
                            headingAs="h3"
                            embedded
                            bookmarkPending={pendingIds.has(story.id)}
                            onToggleBookmark={handleToggleBookmark}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                )
              ) : null}

              {desktopGridStories.length > 0 ? (
                <div className="mt-9 border-t border-line pt-7">
                  <div className="mb-5 flex items-baseline justify-between gap-3">
                    <h2 className="font-display text-[26px] font-extrabold leading-[1.15] tracking-[-0.025em] text-ink xl:text-[28px]">
                      {activeTopicName
                        ? `Selengkapnya di ${activeTopicName}`
                        : "Sorotan Lintas Topik"}
                    </h2>
                    <span className="rounded-full border border-line bg-card px-3 py-1 font-mono text-xs font-medium text-ink-soft">
                      {desktopGridStories.length} cerita
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-5 xl:grid-cols-3 xl:gap-6">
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
              <div className="mt-5">
                <ErrorBanner
                  message={feed.error}
                  onRetry={() => setRetryCount((c) => c + 1)}
                />
              </div>
            ) : null}

            <div className="mt-7">
              <LoadMoreButton
                hasMore={hasMore}
                loading={isLoadingMore}
                onClick={() => setPage((p) => p + 1)}
              />
            </div>

            {!isInitialLoading && feed.items.length > 0 && feed.updatedAt ? (
              <p className="mt-7 border-t border-line pt-4 font-mono text-xs text-ink-soft">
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
