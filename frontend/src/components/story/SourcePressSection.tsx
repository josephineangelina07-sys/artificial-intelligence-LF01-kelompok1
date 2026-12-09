"use client";

import { useId, useState } from "react";
import { ArrowUpRight, ChevronDown, Scale } from "lucide-react";
import type { PerspectiveComparison, SourceArticle } from "@/lib/api";
import { formatPublisherHost } from "@/lib/storyBrief";
import { formatWibTime } from "@/lib/wib";
import { SourceChip } from "@/components/digest/SourceChip";

interface SourcePressSectionProps {
  articles: SourceArticle[];
  perspectives: PerspectiveComparison[];
  sourceCount: number;
}

function getPublisherMonogram(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return "N";
  return cleaned.charAt(0).toUpperCase();
}

function SourcePressCard({
  article,
  featured,
}: {
  article: SourceArticle;
  featured: boolean;
}) {
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);
  const showPhoto =
    Boolean(article.imageUrl) && failedImageUrl !== article.imageUrl;
  const host = formatPublisherHost(article.url);
  const timeLabel = formatWibTime(article.publishedAt);

  return (
    <a
      href={article.url}
      target="_blank"
      rel="noopener noreferrer"
      className={`group overflow-hidden rounded-card border border-line bg-card shadow-[var(--shadow-card)] motion-safe:transition-[transform,box-shadow,border-color] motion-safe:duration-200 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-[var(--shadow-card-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
        featured && showPhoto
          ? "grid grid-cols-1 sm:grid-cols-[220px_minmax(0,1fr)]"
          : "flex h-full flex-col"
      }`}
    >
      {showPhoto && article.imageUrl ? (
        <div
          className={`relative overflow-hidden bg-bubble-agent ${
            featured
              ? "aspect-[16/9] sm:aspect-auto sm:h-full sm:min-h-[168px]"
              : "aspect-[16/9]"
          }`}
        >
          {/* Direct publisher CDN loading avoids Next.js image proxy hotlink/rate-limit failures. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={article.imageUrl}
            alt=""
            referrerPolicy="no-referrer"
            loading="lazy"
            decoding="async"
            onError={() => setFailedImageUrl(article.imageUrl)}
            className="h-full w-full object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out motion-safe:group-hover:scale-[1.03]"
          />
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 border-b border-line/70 bg-bubble-agent/55 px-4 py-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <span
              aria-hidden="true"
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-source-bg font-mono text-[11px] font-medium text-source-text"
            >
              {getPublisherMonogram(article.sourceName)}
            </span>
            <span className="truncate text-[13px] font-semibold text-source-text">
              {article.sourceName}
            </span>
          </div>
          <span className="shrink-0 font-mono text-[11px] uppercase tracking-[0.06em] text-ink-soft">
            {timeLabel}
          </span>
        </div>
      )}

      <div className="flex flex-1 flex-col p-4">
        {showPhoto ? (
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <SourceChip name={article.sourceName} />
              {article.isExcerptOnly ? (
                <span className="inline-flex items-center rounded-source border border-line-strong px-1.5 py-0.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-ink-soft">
                  Cuplikan
                </span>
              ) : null}
            </div>
            <span className="shrink-0 font-mono text-[11px] uppercase tracking-[0.06em] text-ink-soft">
              {timeLabel}
            </span>
          </div>
        ) : article.isExcerptOnly ? (
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center rounded-source border border-line-strong px-1.5 py-0.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-ink-soft">
              Cuplikan
            </span>
          </div>
        ) : null}

        <h3
          className={`${
            showPhoto || article.isExcerptOnly ? "mt-2.5" : "mt-0.5"
          } font-display text-[17px] font-semibold leading-[24px] tracking-[-0.01em] text-ink transition-colors group-hover:text-accent line-clamp-3`}
        >
          {article.title}
        </h3>

        <div className="mt-auto pt-3.5">
          <div className="flex items-center justify-between gap-3 border-t border-line/80 pt-3">
            <span className="min-w-0 truncate font-mono text-[11px] text-ink-soft">
              {host ?? article.sourceName}
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 text-[13px] font-semibold text-accent">
              <span>Baca artikel</span>
              <ArrowUpRight
                size={15}
                strokeWidth={2}
                aria-hidden="true"
                className="motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:translate-x-0.5 motion-safe:group-hover:-translate-y-0.5"
              />
            </span>
          </div>
        </div>
      </div>
    </a>
  );
}

export function SourcePressSection({
  articles,
  perspectives,
  sourceCount,
}: SourcePressSectionProps) {
  const [perspectivesOpen, setPerspectivesOpen] = useState(false);
  const perspectivePanelId = useId();

  const showPerspectives = sourceCount >= 2 && perspectives.length >= 2;
  if (articles.length === 0 && !showPerspectives) {
    return null;
  }

  const isSingleFeatured = articles.length === 1;

  return (
    <section
      aria-labelledby="sources-heading"
      className="mt-9 border-t border-line pt-7"
    >
      <h2
        id="sources-heading"
        className="font-display text-[22px] font-semibold leading-[30px] tracking-[-0.015em] text-ink"
      >
        Baca Sumber Lengkap
      </h2>
      <p className="mt-1 text-[14px] leading-[21px] text-ink-soft">
        Lanjut membaca liputan utuh langsung di halaman penerbit asli.
      </p>

      {articles.length > 0 ? (
        <div
          className={`mt-4 grid gap-3.5 ${
            isSingleFeatured ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2"
          }`}
        >
          {articles.map((article) => (
            <SourcePressCard
              key={article.id}
              article={article}
              featured={isSingleFeatured}
            />
          ))}
        </div>
      ) : null}

      {showPerspectives ? (
        <div className="mt-4">
          <button
            type="button"
            aria-expanded={perspectivesOpen}
            aria-controls={perspectivePanelId}
            onClick={() => setPerspectivesOpen((prev) => !prev)}
            className="flex min-h-11 w-full items-center justify-between gap-3 rounded-card border border-line bg-paper px-4 py-3 text-left transition-colors hover:border-line-strong hover:bg-card/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Scale
                size={16}
                strokeWidth={1.7}
                className="shrink-0 text-ink-soft"
                aria-hidden="true"
              />
              <span className="text-[14px] font-semibold text-ink">
                Lihat beda sudut pandang media
              </span>
              <span className="shrink-0 font-mono text-[11px] text-ink-soft">
                {perspectives.length} media
              </span>
            </span>
            <ChevronDown
              size={16}
              strokeWidth={1.8}
              aria-hidden="true"
              className={`shrink-0 text-ink-soft motion-safe:transition-transform motion-safe:duration-200 ${
                perspectivesOpen ? "rotate-180" : ""
              }`}
            />
          </button>

          {perspectivesOpen ? (
            <div
              id={perspectivePanelId}
              className="mt-2.5 divide-y divide-line/80 rounded-card border border-line bg-bubble-agent/55 px-4 py-1.5"
            >
              {perspectives.map((item, idx) => (
                <div key={`${item.sourceName}-${idx}`} className="py-3">
                  <SourceChip name={item.sourceName} />
                  <p className="mt-1.5 text-[14px] leading-[22px] text-ink/90">
                    {item.angle}
                  </p>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
