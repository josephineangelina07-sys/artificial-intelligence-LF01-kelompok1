"use client";

import { ExternalLink } from "lucide-react";
import type { SourceArticle } from "@/lib/api";
import { formatWibTime } from "@/lib/wib";
import { SourceChip } from "@/components/digest/SourceChip";

interface SourceArticleListProps {
  articles: SourceArticle[];
}

export function SourceArticleList({ articles }: SourceArticleListProps) {
  if (articles.length === 0) {
    return null;
  }

  return (
    <section aria-labelledby="sources-heading" className="mt-7">
      <h2
        id="sources-heading"
        className="font-display text-[20px] font-semibold leading-[28px] text-ink"
      >
        Sumber Asli
      </h2>
      <div className="mt-3 space-y-2.5">
        {articles.map((article) => (
          <a
            key={article.id}
            href={article.url}
            target="_blank"
            rel="noopener noreferrer"
            className="group block rounded-card border border-line bg-card p-4 shadow-[var(--shadow-card)] transition-colors hover:border-line-strong"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <SourceChip name={article.sourceName} />
                {article.isExcerptOnly ? (
                  <span className="inline-flex items-center rounded-source border border-line-strong px-1.5 py-0.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-ink-soft">
                    Cuplikan
                  </span>
                ) : null}
              </div>

              <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-ink-soft">
                {formatWibTime(article.publishedAt)}
              </span>
            </div>

            <div className="mt-2.5 flex items-start justify-between gap-3">
              <p className="text-[15px] font-semibold leading-[22px] text-ink transition-colors group-hover:text-accent">
                {article.title}
              </p>
              <ExternalLink
                size={16}
                strokeWidth={1.7}
                className="mt-1 shrink-0 text-ink-soft transition-colors group-hover:text-accent"
                aria-hidden="true"
              />
            </div>
          </a>
        ))}
      </div>
    </section>
  );
}
