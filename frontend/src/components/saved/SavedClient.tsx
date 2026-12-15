"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Mail } from "lucide-react";
import {
  getBookmarks,
  getDigestDates,
  getHistory,
  getTopics,
  type BookmarkItem,
  type HistoryItem,
  type Topic,
  type TopicSlug,
} from "@/lib/api";
import { useAuth } from "@/components/auth/AuthProvider";
import { GoogleAuthButton } from "@/components/auth/GoogleAuthButton";
import { buildLoginUrl } from "@/lib/authRedirect";
import { useBookmarkToggle } from "@/lib/useBookmarkToggle";
import { formatWibTime } from "@/lib/wib";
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
import { HistoryDateFilter } from "./HistoryDateFilter";
import { SavedTabs, type SavedTabValue } from "./SavedTabs";

interface SavedListState {
  loadedBaseKey: string | null;
  loadedFullKey: string | null;
  bookmarks: BookmarkItem[];
  history: HistoryItem[];
  totalPages: number;
  error: string | null;
}

const INITIAL_STATE: SavedListState = {
  loadedBaseKey: null,
  loadedFullKey: null,
  bookmarks: [],
  history: [],
  totalPages: 0,
  error: null,
};

export function SavedClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeTab: SavedTabValue =
    searchParams.get("tab") === "history" ? "history" : "bookmarks";

  const { status, accessToken, signInWithGoogle } = useAuth();
  const { pendingIds, bookmarkError, clearBookmarkError, toggleBookmark } =
    useBookmarkToggle();

  const [topics, setTopics] = useState<Topic[]>([]);
  const [availableDates, setAvailableDates] = useState<string[]>([]);
  const [selectedTopic, setSelectedTopic] = useState<TopicFilterValue>("all");
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [page, setPage] = useState(1);
  const [retryCount, setRetryCount] = useState(0);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [state, setState] = useState<SavedListState>(INITIAL_STATE);

  const baseKey = `${activeTab}|${selectedTopic}|${selectedDate}|${status === "authenticated" ? "auth" : "guest"}|${retryCount}`;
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
    if (status !== "authenticated" || !accessToken) {
      return;
    }

    let cancelled = false;

    if (activeTab === "bookmarks") {
      const topicParam: TopicSlug | undefined =
        selectedTopic !== "all" && selectedTopic !== "for-you"
          ? selectedTopic
          : undefined;

      getBookmarks({ topic: topicParam, page, limit: 12 }, accessToken)
        .then((res) => {
          if (cancelled) return;
          setState((prev) => {
            const isSameBase = prev.loadedBaseKey === baseKey && page > 1;
            const nextBookmarks = isSameBase
              ? [
                  ...prev.bookmarks,
                  ...res.items.filter(
                    (i) => !prev.bookmarks.some((b) => b.id === i.id),
                  ),
                ]
              : res.items;
            return {
              ...prev,
              loadedBaseKey: baseKey,
              loadedFullKey: fullKey,
              bookmarks: nextBookmarks,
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
              : "Gagal memuat daftar berita tersimpan.";
          setState((prev) => ({
            ...prev,
            loadedBaseKey: page === 1 ? baseKey : prev.loadedBaseKey,
            loadedFullKey: fullKey,
            error: msg,
          }));
        });
    } else {
      getHistory(
        { date: selectedDate || undefined, page, limit: 12 },
        accessToken,
      )
        .then((res) => {
          if (cancelled) return;
          setState((prev) => {
            const isSameBase = prev.loadedBaseKey === baseKey && page > 1;
            const nextHistory = isSameBase
              ? [
                  ...prev.history,
                  ...res.items.filter(
                    (i) => !prev.history.some((h) => h.id === i.id),
                  ),
                ]
              : res.items;
            return {
              ...prev,
              loadedBaseKey: baseKey,
              loadedFullKey: fullKey,
              history: nextHistory,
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
              : "Gagal memuat riwayat baca.";
          setState((prev) => ({
            ...prev,
            loadedBaseKey: page === 1 ? baseKey : prev.loadedBaseKey,
            loadedFullKey: fullKey,
            error: msg,
          }));
        });
    }

    return () => {
      cancelled = true;
    };
  }, [
    accessToken,
    activeTab,
    baseKey,
    fullKey,
    page,
    selectedDate,
    selectedTopic,
    status,
  ]);

  const handleTabChange = useCallback(
    (tab: SavedTabValue) => {
      setPage(1);
      const nextUrl = tab === "history" ? "/saved?tab=history" : "/saved";
      router.replace(nextUrl, { scroll: false });
    },
    [router],
  );

  async function handleGuestLogin() {
    setSigningIn(true);
    setAuthError(null);
    const nextPath = activeTab === "history" ? "/saved?tab=history" : "/saved";
    const res = await signInWithGoogle(nextPath);
    if (res.error) {
      setAuthError(res.error);
      setSigningIn(false);
    }
  }

  const handleToggleBookmarkItem = useCallback(
    (item: BookmarkItem | HistoryItem) => {
      const snapshotBookmarks = state.bookmarks;
      void toggleBookmark({
        storyId: item.id,
        isBookmarked: item.isBookmarked,
        onOptimistic: (nextValue) => {
          setState((prev) => ({
            ...prev,
            bookmarks: nextValue
              ? snapshotBookmarks
              : prev.bookmarks.filter((b) => b.id !== item.id),
            history: prev.history.map((h) =>
              h.id === item.id ? { ...h, isBookmarked: nextValue } : h,
            ),
          }));
        },
      });
    },
    [state.bookmarks, toggleBookmark],
  );

  const isLoading =
    status === "authenticated" &&
    state.loadedBaseKey !== baseKey &&
    state.loadedFullKey !== fullKey;
  const isLoadingMore =
    !isLoading && page > 1 && state.loadedFullKey !== fullKey;
  const activeItems =
    activeTab === "bookmarks" ? state.bookmarks : state.history;
  const hasMore = page < state.totalPages;

  return (
    <div className="px-5 pt-5 lg:px-6 lg:pt-8">
      <h1 className="font-display text-[32px] font-bold leading-[40px] tracking-[-0.02em] text-ink">
        Tersimpan
      </h1>

      {status === "loading" ? (
        <div className="mt-5 grid grid-cols-1 gap-3 lg:grid-cols-2">
          <SkeletonCard variant="compact" />
          <SkeletonCard variant="compact" />
        </div>
      ) : status === "guest" ? (
        <div className="mt-5 rounded-card border border-line bg-card p-6 shadow-[var(--shadow-card)]">
          <h2 className="font-display text-[20px] font-semibold leading-[28px] text-ink">
            Simpan berita penting dan pantau riwayat bacamu
          </h2>
          <p className="mt-2 text-[15px] leading-[23px] text-ink-soft">
            Masuk dengan Google atau email agar daftar berita yang kamu simpan
            dan riwayat baca tersinkron di semua perangkat.
          </p>

          {authError ? (
            <p role="alert" className="mt-3 text-sm text-accent">
              {authError}
            </p>
          ) : null}

          <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
            <GoogleAuthButton
              loading={signingIn}
              onClick={() => void handleGuestLogin()}
              className="sm:w-auto sm:px-5"
            />
            <Link
              href={buildLoginUrl(
                activeTab === "history" ? "/saved?tab=history" : "/saved",
              )}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-card bg-accent px-5 text-[15px] font-semibold text-white shadow-[var(--shadow-cta)] transition-opacity hover:opacity-95"
            >
              <Mail size={18} strokeWidth={1.7} aria-hidden="true" />
              <span>Masuk dengan email</span>
            </Link>
          </div>
        </div>
      ) : (
        <>
          <div className="mt-4">
            <SavedTabs activeTab={activeTab} onChange={handleTabChange} />
          </div>

          <div className="mt-4">
            {activeTab === "bookmarks" ? (
              <TopicChipBar
                topics={topics}
                selected={selectedTopic}
                onSelect={(val) => {
                  setSelectedTopic(val);
                  setPage(1);
                }}
              />
            ) : (
              <HistoryDateFilter
                availableDates={availableDates}
                selectedDate={selectedDate}
                onChange={(d) => {
                  setSelectedDate(d);
                  setPage(1);
                }}
              />
            )}
          </div>

          {bookmarkError ? (
            <div className="mt-4">
              <ErrorBanner
                message={bookmarkError}
                onRetry={clearBookmarkError}
              />
            </div>
          ) : null}

          <section className="mt-4">
            {isLoading ? (
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                <SkeletonCard variant="compact" />
                <SkeletonCard variant="compact" />
                <SkeletonCard variant="compact" />
                <SkeletonCard variant="compact" />
              </div>
            ) : state.error && activeItems.length === 0 ? (
              <ErrorBanner
                message={state.error}
                onRetry={() => setRetryCount((c) => c + 1)}
              />
            ) : activeItems.length === 0 ? (
              activeTab === "bookmarks" ? (
                <EmptyState
                  title="Belum ada berita yang disimpan"
                  description={
                    selectedTopic !== "all"
                      ? "Tidak ada berita tersimpan untuk topik ini."
                      : "Ketuk ikon simpan pada berita di Beranda untuk membacanya kembali nanti."
                  }
                  actionLabel={
                    selectedTopic !== "all"
                      ? "Lihat semua topik"
                      : "Jelajahi Beranda"
                  }
                  actionHref={selectedTopic !== "all" ? undefined : "/"}
                  onAction={
                    selectedTopic !== "all"
                      ? () => {
                          setSelectedTopic("all");
                          setPage(1);
                        }
                      : undefined
                  }
                />
              ) : (
                <EmptyState
                  title={
                    selectedDate
                      ? "Tidak ada berita dibaca pada tanggal ini"
                      : "Belum ada riwayat baca"
                  }
                  description="Berita yang kamu buka akan tercatat otomatis di sini."
                  actionLabel={
                    selectedDate ? "Reset tanggal" : "Baca berita hari ini"
                  }
                  actionHref={selectedDate ? undefined : "/"}
                  onAction={
                    selectedDate
                      ? () => {
                          setSelectedDate("");
                          setPage(1);
                        }
                      : undefined
                  }
                />
              )
            ) : (
              <>
                <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                  {activeTab === "bookmarks"
                    ? state.bookmarks.map((item) => (
                        <StoryCard
                          key={item.id}
                          story={item}
                          variant="compact"
                          showDate
                          timestampLabel={`Disimpan ${formatWibTime(item.bookmarkedAt)}`}
                          bookmarkPending={pendingIds.has(item.id)}
                          onToggleBookmark={() =>
                            handleToggleBookmarkItem(item)
                          }
                        />
                      ))
                    : state.history.map((item) => (
                        <StoryCard
                          key={item.id}
                          story={item}
                          variant="compact"
                          showDate
                          timestampLabel={`Dibaca ${formatWibTime(item.lastReadAt)}`}
                          bookmarkPending={pendingIds.has(item.id)}
                          onToggleBookmark={() =>
                            handleToggleBookmarkItem(item)
                          }
                        />
                      ))}
                </div>

                <div className="mt-4">
                  <LoadMoreButton
                    hasMore={hasMore}
                    loading={isLoadingMore}
                    onClick={() => setPage((p) => p + 1)}
                  />
                </div>
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}
