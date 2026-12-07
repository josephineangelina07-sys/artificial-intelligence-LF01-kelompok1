"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { browser } from "react-dom";
import { primaryButton, StateCard } from "@/components/AppShell";
import {
  ArrowLeftIcon,
  ChatIcon,
  ExternalIcon,
  ShareIcon,
} from "@/components/icons";
import { PinButton, SourcePill } from "@/components/StoryCard";
import { ApiError, getStory, type StoryDetail } from "@/lib/api";
import { authKey, tokenOf, useAuth } from "@/lib/auth";
import { describeError } from "@/lib/errors";
import { formatWibTime } from "@/lib/format";
import { useApi } from "@/lib/useApi";
import { useBookmarkToggle } from "@/lib/useBookmarkToggle";
import { ChatSheet } from "./ChatSheet";

export function sourceAnchor(articleId: string) {
  return `source-${articleId}`;
}

export function StoryDetailView({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  use(browser("The Story is loaded with the reader's login session."));
  const { id } = use(params);

  const auth = useAuth();
  const who = authKey(auth);
  const story = useApi(who === null ? null : `story:${who}:${id}`, () =>
    getStory(id, tokenOf(auth)),
  );
  const { isBookmarked, toggle } = useBookmarkToggle();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [shared, setShared] = useState(false);
  const [highlight, setHighlight] = useState<string | null>(null);

  const data = story.data;
  const notFound =
    story.error instanceof ApiError && story.error.code === "NOT_FOUND";
  useEffect(() => {
    if (data) document.title = `${data.title} — NewsBit`;
  }, [data]);

  function share() {
    void navigator.clipboard?.writeText(window.location.href).catch(() => {});
    setShared(true);
    window.setTimeout(() => setShared(false), 1600);
  }

  function showSource(articleId: string) {
    setSheetOpen(false);
    window.setTimeout(() => {
      document
        .getElementById(sourceAnchor(articleId))
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
      setHighlight(articleId);
      window.setTimeout(() => setHighlight(null), 1400);
    }, 220);
  }

  return (
    <>
      <header className="sticky top-0 z-10 bg-paper/95 backdrop-blur-sm border-b border-line px-5 py-3 flex items-center justify-between gap-2">
        <Link
          href="/"
          className="min-h-11 -ml-2 px-2 inline-flex items-center gap-1.5 text-ink font-button text-[14px] font-semibold rounded-full press-btn hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <ArrowLeftIcon />
          <span>Kembali</span>
        </Link>
        {data && (
          <div className="flex items-center gap-1">
            <PinButton
              pinned={isBookmarked(data)}
              onToggle={() => void toggle(data)}
              className="px-2.5"
            />
            <button
              type="button"
              onClick={share}
              aria-label="Bagikan berita"
              className="min-h-11 px-2.5 -mr-2 rounded-full inline-flex items-center gap-1.5 text-ink-soft hover:text-ink press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <ShareIcon size={18} />
              <span className="font-button text-[13px] font-semibold">
                {shared ? "Disalin" : "Bagikan"}
              </span>
            </button>
          </div>
        )}
      </header>

      <main
        id="main-content"
        className="flex-1 px-5 pt-5 pb-28 flex flex-col gap-6"
      >
        {story.loading && <DetailSkeleton />}
        {story.error !== undefined && (
          <StateCard
            label={notFound ? "Berita tidak ditemukan" : "Galat koneksi"}
            tone="accent"
            action={
              notFound ? (
                <Link href="/" className={primaryButton}>
                  Kembali ke Beranda
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={story.reload}
                  className={primaryButton}
                >
                  Coba lagi
                </button>
              )
            }
          >
            {describeError(story.error)}
          </StateCard>
        )}
        {data && <StoryBody story={data} highlight={highlight} />}
      </main>

      {data && (
        <>
          <div className="fixed inset-x-0 bottom-0 z-20 mx-auto w-full max-w-[390px] bg-paper/95 backdrop-blur-sm border-t border-line px-5 pt-3 pb-[max(16px,env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={() => setSheetOpen(true)}
              className="w-full h-[52px] rounded-[12px] bg-accent text-white shadow-cta font-button text-[15px] font-semibold inline-flex items-center justify-center gap-2.5 press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
            >
              <ChatIcon />
              <span>Tanya AI agent</span>
            </button>
          </div>
          <ChatSheet
            story={data}
            open={sheetOpen}
            onClose={() => setSheetOpen(false)}
            onShowSource={showSource}
          />
        </>
      )}
    </>
  );
}

function StoryBody({
  story,
  highlight,
}: {
  story: StoryDetail;
  highlight: string | null;
}) {
  const angleOf = (sourceName: string) =>
    story.perspectiveComparison.find(
      (p) => p.sourceName.toLowerCase() === sourceName.toLowerCase(),
    )?.angle;

  return (
    <>
      <article className="flex flex-col gap-3 text-left">
        <div className="flex items-center justify-between gap-2">
          <span className="font-meta text-[11px] leading-[16px] font-medium uppercase tracking-[0.06em] text-accent">
            {story.topic.name}
          </span>
          <time
            dateTime={story.updatedAt}
            className="font-meta text-[11px] leading-[16px] uppercase tracking-[0.06em] text-ink-soft tabular-nums"
          >
            {formatWibTime(story.updatedAt)} · {story.sourceCount} SUMBER
          </time>
        </div>
        <h1 className="font-headline text-[28px] leading-[36px] tracking-[-0.015em] font-semibold text-ink text-left text-balance">
          {story.title}
        </h1>
        <p className="font-body text-[16px] leading-[26px] text-ink text-pretty">
          {story.summary}
        </p>
      </article>

      {story.keyPoints.length > 0 && (
        <section
          aria-label="Poin inti"
          className="flex flex-col gap-3 text-left"
        >
          <h2 className="font-heading text-[20px] leading-[28px] tracking-[-0.01em] font-semibold text-ink">
            Poin inti
          </h2>
          <ul className="flex flex-col gap-2.5 font-body text-[16px] leading-[26px] text-ink">
            {story.keyPoints.map((point) => (
              <li key={point} className="flex items-start gap-2.5">
                <span
                  aria-hidden="true"
                  className="size-[6px] rounded-full bg-accent shrink-0 mt-2.5"
                />
                <span className="text-pretty">{point}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section
        aria-label="Perbandingan sumber"
        className="border-t border-line pt-6 flex flex-col gap-3 text-left"
      >
        <h2 className="font-heading text-[20px] leading-[28px] tracking-[-0.01em] font-semibold text-ink">
          Perbandingan sumber
        </h2>
        <div className="flex flex-col gap-3">
          {story.sourceArticles.map((article) => (
            <div
              key={article.id}
              id={sourceAnchor(article.id)}
              className={`scroll-mt-20 border border-line rounded-[16px] shadow-card p-4 flex flex-col gap-2 transition-colors duration-150 ${
                highlight === article.id ? "bg-bubble-agent" : "bg-card"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <SourcePill name={article.sourceName} />
                <time
                  dateTime={article.publishedAt}
                  className="font-meta text-[11px] leading-[16px] uppercase tracking-[0.06em] text-ink-soft tabular-nums"
                >
                  {formatWibTime(article.publishedAt)}
                </time>
              </div>
              <p className="font-body text-[14px] leading-[22px] text-ink text-pretty">
                {angleOf(article.sourceName) ?? article.title}
              </p>
              <a
                href={article.url}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-11 -my-2 inline-flex items-center gap-1.5 font-button text-[13px] font-semibold text-accent hover:underline self-start"
              >
                <span>Baca artikel asli</span>
                <ExternalIcon size={16} />
              </a>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

function DetailSkeleton() {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-3">
      <span className="sr-only">Memuat berita…</span>
      <div className="flex justify-between">
        <div className="h-3.5 w-20 bg-line rounded" />
        <div className="h-3.5 w-28 bg-line rounded" />
      </div>
      <div className="h-8 w-full bg-line rounded" />
      <div className="h-8 w-2/3 bg-line rounded" />
      <div className="h-4 w-full bg-line rounded mt-3" />
      <div className="h-4 w-11/12 bg-line rounded" />
      <div className="h-4 w-4/5 bg-line rounded" />
    </div>
  );
}
