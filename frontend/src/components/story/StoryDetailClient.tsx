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
import { formatWibShortDate, formatWibTime } from "@/lib/wib";
import { ChatPanel } from "@/components/chat/ChatPanel";
import { ChatSheet } from "@/components/chat/ChatSheet";
import { EmptyState, ErrorBanner } from "@/components/feedback/SystemStates";
import { FactCheckSection } from "./FactCheckSection";
import { EditorialBriefSection } from "./EditorialBriefSection";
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

      <div className="mx-auto max-w-5xl px-[22px] pt-6 lg:px-6 lg:pt-8">
        {bookmarkError ? (
          <div className="mb-5">
            <ErrorBanner message={bookmarkError} onRetry={clearBookmarkError} />
          </div>
        ) : null}

        {isLoading ? (
          <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-8">
            <div aria-hidden="true" className="animate-pulse space-y-4">
              <div className="h-9 w-full rounded bg-line/90" />
              <div className="h-9 w-4/5 rounded bg-line/90" />
              <div className="h-3.5 w-60 rounded bg-line/75" />
              <div className="mt-4 space-y-2">
                <div className="h-4 w-full rounded bg-line/75" />
                <div className="h-4 w-5/6 rounded bg-line/75" />
              </div>
              <div className="mt-5 aspect-[16/9] w-full rounded-card bg-line/65" />
              <div className="mt-6 space-y-3 border-t border-line pt-6">
                <div className="h-6 w-44 rounded bg-line/85" />
                <div className="h-4 w-full rounded bg-line/70" />
                <div className="h-4 w-11/12 rounded bg-line/70" />
              </div>
            </div>
            <div className="hidden lg:block h-80 animate-pulse rounded-card border border-line bg-card" />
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
          <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-8">
            <article className="min-w-0 pb-24 lg:pb-8">
              <h1 className="text-left font-display text-[30px] font-bold leading-[37px] tracking-[-0.025em] text-ink text-balance sm:text-[36px] sm:leading-[43px]">
                {story.title}
              </h1>

              <div className="mt-3.5 flex flex-wrap items-center gap-x-2 gap-y-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-ink-soft">
                <span className="text-accent">
                  {resolveCardTopic(story).name}
                </span>
                <span aria-hidden="true">·</span>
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
              </div>

              <p className="mt-5 max-w-[65ch] text-left text-[17px] leading-[28px] text-ink/90 sm:text-[18px] sm:leading-[30px]">
                {story.summary}
              </p>

              <StoryHeroMedia
                imageUrl={story.imageUrl}
                captionSource={heroCaptionSource}
                storyTitle={story.title}
              />

              {story.whatsNew && hasStoryline ? (
                <div className="mt-6">
                  <WhatsNewBox whatsNew={story.whatsNew} />
                </div>
              ) : null}

              {resolvedBrief ? (
                <EditorialBriefSection brief={resolvedBrief} />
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
          <div className="lg:hidden fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper/95 px-5 pb-4 pt-2.5 backdrop-blur-xs">
            <button
              type="button"
              onClick={() => setChatSheetOpen(true)}
              className="inline-flex h-[52px] w-full items-center justify-center gap-2 rounded-card bg-accent px-5 text-[15px] font-semibold text-white shadow-[var(--shadow-cta)] transition-opacity hover:opacity-95"
            >
              <MessageSquare size={20} strokeWidth={1.7} aria-hidden="true" />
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
