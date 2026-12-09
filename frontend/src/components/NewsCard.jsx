import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useNewsBit } from '../context/NewsBitContext';
import { useCardTransition } from '../context/CardTransitionContext';
import BlurHighlight from './effects/BlurHighlight';
import DepthCard, { DepthLayer } from './effects/DepthCard';
import { AnimatedBookmarkIcon } from './Icons';
import SourceChips from './SourceChips';

export default function NewsCard({
  article,
  featured = false,
  enableBlurHighlight = true,
  onSourceOpenChange,
  interactive = true,
  depthDisabled = false,
}) {
  const { pins, toggleArticlePin } = useNewsBit();
  const { startArticleTransition } = useCardTransition();
  const [isSourceOpen, setIsSourceOpen] = useState(false);
  const cardRef = useRef(null);
  const isPinned = Boolean(pins[article.id]);

  const targetHref = `/berita/${encodeURIComponent(article.id)}`;

  const titleClass = featured
    ? 'font-headline text-[24px] leading-[32px] tracking-[-0.015em] font-semibold text-ink text-left text-balance'
    : 'font-headline text-[19px] leading-[26px] tracking-[-0.01em] font-semibold text-ink text-left text-balance';

  const bullets = (article.feedBullets || []).slice(0, 3);

  const handleSourceOpen = (open) => {
    setIsSourceOpen(open);
    if (onSourceOpenChange) onSourceOpenChange(open);
  };

  const handleCardLinkClick = (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    const rect = cardRef.current?.getBoundingClientRect();
    startArticleTransition(article, rect, targetHref);
  };

  return (
    <DepthCard
      maxRotation={featured ? 6 : 4.5}
      maxTranslation={featured ? 7 : 5}
      disabled={!interactive || isSourceOpen || depthDisabled}
    >
      <article
        ref={cardRef}
        data-id={article.id}
        className={`news-card relative bg-card border border-line rounded-[16px] p-5 flex flex-col gap-3 ${
          interactive && !isSourceOpen && !depthDisabled
            ? 'transition-transform duration-150 ease-out active:scale-[0.985]'
            : ''
        }`}
      >
        <DepthLayer depth={0.25}>
          <header className="flex items-center justify-between gap-2">
            <span className="font-meta text-[11px] leading-[16px] font-medium uppercase tracking-[0.06em] text-accent">
              {article.category}
            </span>
            <time className="font-meta text-[11px] leading-[16px] uppercase tracking-[0.06em] text-ink-soft tabular-nums shrink-0">
              {article.time}
            </time>
          </header>
        </DepthLayer>

        <h2 className={titleClass}>
          {interactive ? (
            <Link
              to={targetHref}
              onClick={handleCardLinkClick}
              className="after:absolute after:inset-0 after:z-0 focus-visible:outline-none focus-visible:underline"
            >
              <DepthLayer as="span" depth={0.35} className="block">
                {article.headline}
              </DepthLayer>
            </Link>
          ) : (
            <DepthLayer as="span" depth={0.35} className="block">
              {article.headline}
            </DepthLayer>
          )}
        </h2>

        <DepthLayer depth={0.35}>
          <ul className="flex flex-col gap-2 text-left font-body text-[15px] leading-[23px] text-ink">
            {bullets.map((bullet, idx) => {
              const text = typeof bullet === 'string' ? bullet : bullet.text;
              const highlights = typeof bullet === 'string' ? [] : bullet.highlights || [];
              return (
                <li key={idx} className="flex items-start gap-2.5">
                  <span
                    className="size-[6px] rounded-full bg-accent shrink-0 mt-2"
                    aria-hidden="true"
                  />
                  <span className="text-pretty">
                    {enableBlurHighlight && highlights.length > 0 ? (
                      <BlurHighlight
                        highlightedBits={highlights}
                        tone="accent"
                        blurAmount={4}
                        blurDelay={idx * 0.06}
                        highlightDelay={0.2 + idx * 0.1}
                      >
                        {text}
                      </BlurHighlight>
                    ) : (
                      text
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </DepthLayer>

        <footer className="relative z-10 flex items-center justify-between gap-2 pt-1">
          <SourceChips sources={article.sources} onOpenChange={handleSourceOpen} />

          <DepthLayer depth={isSourceOpen ? 0 : 0.35} className="relative z-10">
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                toggleArticlePin(article.id);
              }}
              aria-label={isPinned ? 'Hapus sematan berita' : 'Sematkan berita'}
              aria-pressed={isPinned}
              className={`relative z-10 shrink-0 min-h-11 px-2 -my-2 -mr-2 inline-flex items-center gap-1 rounded-full press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                isPinned ? 'text-accent' : 'text-ink-soft hover:text-ink'
              }`}
            >
              <AnimatedBookmarkIcon pinned={isPinned} size={18} />
              <span className="font-button text-[13px] leading-[16px] font-medium">
                {isPinned ? 'Tersimpan' : 'Pin'}
              </span>
            </button>
          </DepthLayer>
        </footer>
      </article>
    </DepthCard>
  );
}
