"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { MessageSquare } from "lucide-react";
import {
  ApiError,
  getStory,
  getStoryTimeline,
  type StoryDetail,
  type StorylineEntry,
} from "@/lib/api";
import { useAuth } from "@/components/auth/AuthProvider";
import { useBookmarkToggle } from "@/lib/useBookmarkToggle";
import {
  isChatDeepLinkParam,
  isPrivateStory,
  resolveCardTopic,
} from "@/lib/storyCard";
import {
  estimateReadingSeconds,
  getHeroPhotoAttribution,
  resolveStoryBrief,
} from "@/lib/storyBrief";
import { getTopicTheme } from "@/lib/topicTheme";
import { formatWibShortDate, formatWibTime } from "@/lib/wib";
import { ChatPanel } from "@/components/chat/ChatPanel";
import { ChatSheet } from "@/components/chat/ChatSheet";
import { EmptyState, ErrorBanner } from "@/components/feedback/SystemStates";
import { FactCheckSection } from "./FactCheckSection";
import { EditorialBriefSection } from "./EditorialBriefSection";
import { ReadingRuler } from "./ReadingRuler";
import { SourcePressSection } from "./SourcePressSection";
import { StoryHeroMedia } from "./StoryHeroMedia";
import { StorylineTimeline } from "./StorylineTimeline";
import { StoryTopBar } from "./StoryTopBar";
import { WhatsNewBox } from "./WhatsNewBox";

interface StoryState {
  loadedKey: string | null;
  story: StoryDetail | null;
  timeline: StorylineEntry[];
  notFound: boolean;
  error: string | null;
}

const INITIAL_STORY_STATE: StoryState = {
  loadedKey: null,
  story: null,
  timeline: [],
  notFound: false,
  error: null,
};

interface StoryDetailClientProps {
  storyId: string;
}

export function StoryDetailClient({ storyId }: StoryDetailClientProps) {
  const searchParams = useSearchParams();
  const hasChatDeepLink = isChatDeepLinkParam(searchParams.get("chat"));
  const { status, accessToken } = useAuth();
  const { pendingIds, bookmarkError, clearBookmarkError, toggleBookmark } =
    useBookmarkToggle();

  const [retryCount, setRetryCount] = useState(0);
  const [chatSheetOpen, setChatSheetOpen] = useState(false);
  const [state, setState] = useState<StoryState>(INITIAL_STORY_STATE);
  const chatIntentHandledRef = useRef<string | null>(null);
  const chatPanelRef = useRef<HTMLElement | null>(null);
  const articleRef = useRef<HTMLElement | null>(null);

  const fetchKey = `${storyId}|${status === "authenticated" ? "auth" : "guest"}|${retryCount}`;

  useEffect(() => {
    if (status === "loading") {
      return;
    }

    let cancelled = false;

    getStory(storyId, accessToken)
      .then(async (story) => {
        if (cancelled) return;
        let timeline: StorylineEntry[] = [];
        if (story.previousStory || story.nextStory) {
          try {
            timeline = await getStoryTimeline(storyId, accessToken);
          } catch {
            timeline = [];
          }
        }
        if (cancelled) return;
        setState({
          loadedKey: fetchKey,
          story,
          timeline,
          notFound: false,
          error: null,
        });
        if (
          hasChatDeepLink &&
          chatIntentHandledRef.current !== story.id &&
          typeof window !== "undefined" &&
          !window.matchMedia("(min-width: 1024px)").matches
        ) {
          chatIntentHandledRef.current = story.id;
          setChatSheetOpen(true);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const isNotFound = err instanceof ApiError && err.status === 404;
        const msg =
          err instanceof Error && err.message
            ? err.message
            : "Gagal memuat detail berita.";
        setState({
          loadedKey: fetchKey,
          story: null,
          timeline: [],
          notFound: isNotFound,
          error: isNotFound ? null : msg,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [accessToken, fetchKey, hasChatDeepLink, status, storyId]);

  const handleToggleBookmark = useCallback(() => {
    if (!state.story) return;
    const current = state.story;
    void toggleBookmark({
      storyId: current.id,
      isBookmarked: current.isBookmarked,
      onOptimistic: (nextValue) => {
        setState((prev) =>
          prev.story
            ? { ...prev, story: { ...prev.story, isBookmarked: nextValue } }
            : prev,
        );
      },
    });
  }, [state.story, toggleBookmark]);

  const isLoading = status === "loading" || state.loadedKey !== fetchKey;
  const story = state.story;
  const hasStoryline =
    story !== null &&
    (story.previousStory !== null || story.nextStory !== null);
  const resolvedBrief = story ? resolveStoryBrief(story) : null;
  const readingTime = story ? estimateReadingSeconds(story) : null;
  const heroCaptionSource = story ? getHeroPhotoAttribution(story) : null;
  const cardTopic = story ? resolveCardTopic(story) : null;
  const theme = cardTopic ? getTopicTheme(cardTopic.slug) : null;
  const hasReadingSheetContent =
    story !== null &&
    ((Boolean(story.whatsNew) && hasStoryline) || resolvedBrief !== null);

  useEffect(() => {
    if (
      !hasChatDeepLink ||
      isLoading ||
      !story ||
      chatIntentHandledRef.current === story.id
    ) {
      return;
    }
    if (
      typeof window === "undefined" ||
      !window.matchMedia("(min-width: 1024px)").matches
    ) {
      return;
    }

    chatIntentHandledRef.current = story.id;

    const rafId = window.requestAnimationFrame(() => {
      const panel = chatPanelRef.current;
      if (!panel) return;
      const prefersReducedMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      panel.scrollIntoView({
        behavior: prefersReducedMotion ? "auto" : "smooth",
        block: "nearest",
      });

      const input = document.getElementById(
        `chat-input-${story.id}`,
      ) as HTMLInputElement | null;
      if (input && !input.disabled) {
        input.focus({ preventScroll: true });
      } else {
        panel.focus({ preventScroll: true });
      }
    });

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [hasChatDeepLink, isLoading, story]);

  return (
    <>
      <StoryTopBar
        storyTitle={story?.title ?? "Detail Berita"}
        isBookmarked={story?.isBookmarked ?? false}
        bookmarkPending={story ? pendingIds.has(story.id) : false}
        onToggleBookmark={handleToggleBookmark}
      />

      <div className="mx-auto max-w-[var(--container-desktop)] px-[22px] pt-6 lg:px-8 lg:pt-8 xl:px-10">
        {bookmarkError ? (
          <div className="mb-5">
            <ErrorBanner message={bookmarkError} onRetry={clearBookmarkError} />
          </div>
        ) : null}

        {isLoading ? (
          <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_390px] xl:grid-cols-[minmax(0,1fr)_40px_440px] 2xl:grid-cols-[minmax(0,1fr)_44px_480px] lg:gap-6 2xl:gap-7">
            <div aria-hidden="true" className="animate-pulse space-y-5">
              <div className="rounded-hero border border-line bg-card p-6 sm:p-8 space-y-4">
                <div className="h-6 w-52 rounded-full bg-line/80" />
                <div className="h-10 w-full rounded-lg bg-line/90" />
                <div className="h-10 w-4/5 rounded-lg bg-line/90" />
                <div className="space-y-2 pt-2">
                  <div className="h-4 w-full rounded bg-line/75" />
                  <div className="h-4 w-5/6 rounded bg-line/75" />
                </div>
                <div className="aspect-[16/9] w-full rounded-[20px] bg-line/65" />
              </div>
              <div className="rounded-hero border border-line bg-card p-6 sm:p-8 space-y-3">
                <div className="h-6 w-48 rounded bg-line/85" />
                <div className="h-4 w-full rounded bg-line/70" />
                <div className="h-4 w-11/12 rounded bg-line/70" />
              </div>
            </div>
            <div className="hidden lg:block xl:col-start-3 h-96 animate-pulse rounded-hero border border-line bg-card" />
          </div>
        ) : state.notFound ? (
          <EmptyState
            title="Berita tidak ditemukan"
            description="Cerita yang kamu cari mungkin sudah dihapus atau tautannya tidak valid."
            actionLabel="Kembali ke Beranda"
            actionHref="/"
          />
        ) : state.error || !story ? (
          <ErrorBanner
            message={state.error ?? "Gagal memuat detail berita."}
            onRetry={() => setRetryCount((c) => c + 1)}
          />
        ) : (
          <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_390px] xl:grid-cols-[minmax(0,1fr)_40px_440px] 2xl:grid-cols-[minmax(0,1fr)_44px_480px] lg:items-start lg:gap-6 2xl:gap-7">
            <article ref={articleRef} className="min-w-0 pb-28 lg:pb-12">
              <div
                className="rounded-hero border p-5 sm:p-8 lg:p-9 xl:p-10"
                style={
                  theme
                    ? {
                        backgroundColor: theme.surface,
                        borderColor: theme.border,
                      }
                    : undefined
                }
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold leading-none"
                    style={
                      theme
                        ? {
                            backgroundColor: theme.badgeBg,
                            color: theme.badgeText,
                          }
                        : undefined
                    }
                  >
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-full"
                      style={
                        theme ? { backgroundColor: theme.dot } : undefined
                      }
                    />
                    <span>{cardTopic?.name}</span>
                  </span>

                  <span
                    className="inline-flex flex-wrap items-center gap-1.5 rounded-full bg-white/85 px-3 py-1.5 font-mono text-xs font-medium leading-none"
                    style={theme ? { color: theme.badgeText } : undefined}
                  >
                    <span>{formatWibShortDate(story.digestDate)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatWibTime(story.updatedAt)}</span>
                    {readingTime ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{readingTime}</span>
                      </>
                    ) : null}
                    <span aria-hidden="true">·</span>
                    <span>{story.sourceCount} media</span>
                  </span>
                </div>

                <h1 className="mt-4.5 text-left font-display text-[30px] font-extrabold leading-[1.12] tracking-[-0.03em] text-ink text-balance sm:text-[38px] lg:text-[44px]">
                  {story.title}
                </h1>

                <p className="mt-4 max-w-[66ch] text-left text-[17px] leading-[1.6] text-ink/90 sm:text-[18.5px] lg:text-[19px]">
                  {story.summary}
                </p>

                <StoryHeroMedia
                  imageUrl={story.imageUrl}
                  captionSource={heroCaptionSource}
                  captionColor={theme?.mutedText}
                  storyTitle={story.title}
                />
              </div>

              {hasReadingSheetContent ? (
                <div className="mt-5 rounded-hero border border-line bg-card p-6 sm:p-8 lg:p-9 xl:p-10">
                  {story.whatsNew && hasStoryline ? (
                    <WhatsNewBox whatsNew={story.whatsNew} />
                  ) : null}

                  {resolvedBrief ? (
                    <EditorialBriefSection
                      brief={resolvedBrief}
                      hasTopDivider={Boolean(story.whatsNew && hasStoryline)}
                    />
                  ) : null}
                </div>
              ) : null}

              <FactCheckSection
                storyId={story.id}
                isPrivate={isPrivateStory(story)}
              />
              <SourcePressSection
                articles={story.sourceArticles}
                perspectives={story.perspectiveComparison}
                sourceCount={story.sourceCount}
              />

              {hasStoryline ? (
                <StorylineTimeline
                  previousStory={story.previousStory}
                  nextStory={story.nextStory}
                  entries={state.timeline}
                />
              ) : null}
            </article>

            <ReadingRuler targetRef={articleRef} />

            <ChatPanel
              storyId={story.id}
              panelRef={chatPanelRef}
              suggestedQuestions={resolvedBrief?.suggestedQuestions}
            />
          </div>
        )}
      </div>

      {story ? (
        <>
          <div className="lg:hidden pointer-events-none fixed inset-x-0 bottom-0 z-30 px-5 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={() => setChatSheetOpen(true)}
              className="pointer-events-auto inline-flex h-[54px] w-full items-center justify-center gap-2 rounded-full bg-accent px-5 text-[15px] font-semibold text-white shadow-[var(--shadow-cta)] transition-[opacity,transform] duration-150 hover:opacity-95 active:scale-[0.985]"
            >
              <MessageSquare size={19} strokeWidth={2} aria-hidden="true" />
              <span>Tanya AI agent</span>
            </button>
          </div>
          <ChatSheet
            storyId={story.id}
            open={chatSheetOpen}
            onClose={() => setChatSheetOpen(false)}
            suggestedQuestions={resolvedBrief?.suggestedQuestions}
          />
        </>
      ) : null}
    </>
  );
}
