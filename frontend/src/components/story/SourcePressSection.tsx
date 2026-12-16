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
      className="group block h-full rounded-[22px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <div
        className={`tactile-card-surface h-full overflow-hidden rounded-[22px] border border-line bg-card hover:border-line-strong ${
          featured && showPhoto
            ? "grid grid-cols-1 sm:grid-cols-[240px_minmax(0,1fr)]"
            : "flex flex-col"
        }`}
      >
        {showPhoto && article.imageUrl ? (
          <div
            className={`relative overflow-hidden bg-bubble-agent ${
              featured
                ? "aspect-[16/9] sm:aspect-auto sm:h-full sm:min-h-[180px]"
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
              className="h-full w-full object-cover motion-safe:transition-transform motion-safe:duration-500 motion-safe:ease-[var(--ease-expo-out)] motion-safe:group-hover:scale-[1.04]"
            />
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 border-b border-line bg-paper/60 px-4.5 py-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                aria-hidden="true"
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-source-bg font-mono text-xs font-semibold text-source-text"
              >
                {getPublisherMonogram(article.sourceName)}
              </span>
              <span className="truncate text-[13.5px] font-semibold text-source-text">
                {article.sourceName}
              </span>
            </div>
            <span className="shrink-0 font-mono text-xs text-ink-soft">
              {timeLabel}
            </span>
          </div>
        )}

        <div className="flex flex-1 flex-col p-4.5">
          {showPhoto ? (
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <SourceChip name={article.sourceName} />
                {article.isExcerptOnly ? (
                  <span className="inline-flex items-center rounded-source border border-line-strong px-2 py-0.5 font-mono text-xs font-medium text-ink-soft">
                    Cuplikan
                  </span>
                ) : null}
              </div>
              <span className="shrink-0 font-mono text-xs text-ink-soft">
                {timeLabel}
              </span>
            </div>
          ) : article.isExcerptOnly ? (
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center rounded-source border border-line-strong px-2 py-0.5 font-mono text-xs font-medium text-ink-soft">
                Cuplikan
              </span>
            </div>
          ) : null}

          <h3
            className={`${
              showPhoto || article.isExcerptOnly ? "mt-3" : "mt-0.5"
            } font-display text-[17.5px] font-bold leading-[1.3] tracking-[-0.015em] text-ink transition-colors group-hover:text-accent line-clamp-3`}
          >
            {article.title}
          </h3>

          <div className="mt-auto pt-4">
            <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
              <span className="min-w-0 truncate font-mono text-xs text-ink-soft">
                {host ?? article.sourceName}
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 text-[13px] font-semibold text-accent">
                <span>Baca artikel</span>
                <ArrowUpRight
                  size={15}
                  strokeWidth={2.1}
                  aria-hidden="true"
                  className="motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:translate-x-0.5 motion-safe:group-hover:-translate-y-0.5"
                />
              </span>
            </div>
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
    <section aria-labelledby="sources-heading" className="mt-9">
      <h2
        id="sources-heading"
        className="font-display text-[24px] font-extrabold leading-[1.2] tracking-[-0.025em] text-ink lg:text-[26px]"
      >
        Baca Sumber Lengkap
      </h2>
      <p className="mt-1.5 text-[14.5px] leading-[22px] text-ink-soft">
        Lanjut membaca liputan utuh langsung di halaman penerbit asli.
      </p>

      {articles.length > 0 ? (
        <div
          className={`mt-4.5 grid gap-4 ${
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
        <div className="mt-4.5">
          <button
            type="button"
            aria-expanded={perspectivesOpen}
            aria-controls={perspectivePanelId}
            onClick={() => setPerspectivesOpen((prev) => !prev)}
            className="flex min-h-12 w-full items-center justify-between gap-3 rounded-[20px] border border-line bg-card px-4.5 py-3 text-left transition-colors hover:border-obsidian focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <span
                aria-hidden="true"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-paper text-ink"
              >
                <Scale size={15} strokeWidth={1.9} />
              </span>
              <span className="text-[14.5px] font-semibold text-ink">
                Lihat beda sudut pandang media
              </span>
              <span className="shrink-0 rounded-full bg-paper px-2.5 py-0.5 font-mono text-xs font-medium text-ink-soft">
                {perspectives.length} media
              </span>
            </span>
            <ChevronDown
              size={17}
              strokeWidth={2}
              aria-hidden="true"
              className={`shrink-0 text-ink-soft motion-safe:transition-transform motion-safe:duration-200 ${
                perspectivesOpen ? "rotate-180" : ""
              }`}
            />
          </button>

          {perspectivesOpen ? (
            <div
              id={perspectivePanelId}
              className="animate-surface-in mt-3 divide-y divide-line rounded-[22px] border border-line bg-card px-5 py-1.5"
            >
              {perspectives.map((item, idx) => (
                <div key={`${item.sourceName}-${idx}`} className="py-3.5">
                  <SourceChip name={item.sourceName} />
                  <p className="mt-2 max-w-[66ch] text-[14.5px] leading-[1.6] text-ink/90">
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
