import { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import RubberSegment from './RubberSegment';
import { ScrollBendItem } from './ScrollBend';

export default function CardSpread({
  cards = [],
  keyExtractor,
  renderCard,
  spread: controlledSpread,
  defaultSpread = false,
  onSpreadChange,
  activeId: controlledActiveId,
  onSelectCard,
  headerTitle,
  spreadLabel = 'Bentangkan',
  stackLabel = 'Tumpuk',
  showControls = true,
  getItemBendDisabled,
  getItemClassName,
  className = '',
}) {
  const reducedMotion = useReducedMotion();
  const [internalSpread, setInternalSpread] = useState(defaultSpread);
  const [internalActiveId, setInternalActiveId] = useState(() => {
    if (!cards.length) return null;
    return keyExtractor ? keyExtractor(cards[0], 0) : cards[0].id;
  });
  const [isHovered, setIsHovered] = useState(false);

  const isSpread = controlledSpread !== undefined ? controlledSpread : internalSpread;
  const setSpread = (next) => {
    if (controlledSpread === undefined) setInternalSpread(next);
    if (onSpreadChange) onSpreadChange(next);
  };

  const keys = useMemo(
    () => cards.map((card, idx) => (keyExtractor ? keyExtractor(card, idx) : card.id ?? idx)),
    [cards, keyExtractor]
  );

  const activeKey = useMemo(() => {
    if (controlledActiveId !== undefined && keys.includes(controlledActiveId)) {
      return controlledActiveId;
    }
    if (internalActiveId !== null && keys.includes(internalActiveId)) {
      return internalActiveId;
    }
    return keys[0] ?? null;
  }, [controlledActiveId, internalActiveId, keys]);

  const activeIndex = Math.max(0, keys.indexOf(activeKey));

  const selectCardByKey = (key) => {
    if (controlledActiveId === undefined) setInternalActiveId(key);
    if (onSelectCard) onSelectCard(key);
  };

  if (cards.length === 0) return null;

  // Order cards so active card is at depth 0, followed by remaining cards cyclically
  const orderedWithDepth = cards.map((card, idx) => {
    const key = keys[idx];
    const depth = (idx - activeIndex + cards.length) % cards.length;
    return { card, key, depth, originalIndex: idx };
  });

  const visibleBehindCount = Math.min(cards.length - 1, 3);
  const deckBottomPadding = isSpread
    ? 0
    : visibleBehindCount === 0
      ? 0
      : visibleBehindCount * (isHovered && !reducedMotion ? 22 : 13) + 8;

  const hideHeaderTitle = headerTitle === null || headerTitle === false;
  const showNumberSegment = showControls && cards.length > 1 && !isSpread;
  const numberSegment = showNumberSegment ? (
    <RubberSegment
      options={cards.map((_, idx) => ({
        value: keys[idx],
        label: String(idx + 1),
        ariaLabel: `Kartu ${idx + 1}`,
      }))}
      value={activeKey}
      onChange={selectCardByKey}
      squash={3}
      role="tablist"
      ariaLabel="Pilih kartu di tumpukan"
      className="rounded-full bg-paper border border-line p-1 gap-1 shrink-0"
      thumbInsetClassName="top-1 bottom-1"
      thumbClassName="rounded-full bg-ink"
      itemClassName="h-6 min-w-6 px-1.5 rounded-full font-meta text-[11px] tabular-nums inline-flex items-center justify-center"
      activeItemClassName="text-card font-medium"
      inactiveItemClassName="text-ink-soft hover:text-ink"
    />
  ) : null;

  return (
    <div className={`flex flex-col gap-3 ${className}`.trim()}>
      {(headerTitle || (showControls && cards.length > 1)) && (
        <div
          className={`flex items-center gap-2 ${
            hideHeaderTitle && isSpread ? 'justify-end' : 'justify-between'
          }`}
        >
          {hideHeaderTitle ? (
            numberSegment
          ) : headerTitle ? (
            <div className="min-w-0">{headerTitle}</div>
          ) : (
            <span className="font-meta text-[11px] leading-[16px] uppercase tracking-[0.06em] text-ink-soft tabular-nums">
              {activeIndex + 1}/{cards.length} kartu
            </span>
          )}

          {showControls && cards.length > 1 && (
            <div className="flex items-center gap-1.5 shrink-0">
              {!hideHeaderTitle && numberSegment}

              <button
                type="button"
                onClick={() => setSpread(!isSpread)}
                aria-pressed={isSpread}
                className="min-h-9 px-3 rounded-full border border-line-strong bg-card text-ink font-button text-[12px] font-semibold hover:border-ink press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                {isSpread ? stackLabel : spreadLabel}
              </button>
            </div>
          )}
        </div>
      )}

      {isSpread ? (
        <div className="flex flex-col gap-3">
          {cards.map((card, idx) => {
            const key = keys[idx];
            const isSelected = key === activeKey;
            return (
              <motion.div
                key={key}
                layout={!reducedMotion}
                initial={reducedMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0, rotate: 0, x: 0, scale: 1 }}
                transition={
                  reducedMotion
                    ? { duration: 0.01 }
                    : { type: 'spring', stiffness: 320, damping: 28, delay: idx * 0.03 }
                }
                className={getItemClassName ? getItemClassName(card, idx) : undefined}
              >
                <ScrollBendItem
                  index={idx}
                  disabled={
                    getItemBendDisabled ? Boolean(getItemBendDisabled(card, idx)) : false
                  }
                >
                  {renderCard(card, {
                    index: idx,
                    isActive: isSelected,
                    isSpread: true,
                    depth: 0,
                    selectCard: () => selectCardByKey(key),
                  })}
                </ScrollBendItem>
              </motion.div>
            );
          })}
        </div>
      ) : (
        <div
          className="relative transition-[padding-bottom] duration-200"
          style={{ paddingBottom: `${deckBottomPadding}px` }}
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
        >
          {/* Active card renders in normal flow so container height stays natural */}
          {(() => {
            const activeEntry = orderedWithDepth.find((entry) => entry.depth === 0);
            if (!activeEntry) return null;

            return (
              <motion.div
                key={activeEntry.key}
                layout={!reducedMotion}
                animate={
                  reducedMotion
                    ? { opacity: 1 }
                    : {
                        x: 0,
                        y: 0,
                        rotate: 0,
                        scale: 1,
                        opacity: 1,
                      }
                }
                transition={
                  reducedMotion
                    ? { duration: 0.01 }
                    : { type: 'spring', stiffness: 320, damping: 28 }
                }
                className="relative"
                style={{ zIndex: cards.length + 10 }}
              >
                {renderCard(activeEntry.card, {
                  index: activeEntry.originalIndex,
                  isActive: true,
                  isSpread: false,
                  depth: 0,
                  selectCard: () => selectCardByKey(activeEntry.key),
                })}
              </motion.div>
            );
          })()}

          {/* Peeking cards tucked behind the active card */}
          {orderedWithDepth
            .filter((entry) => entry.depth > 0 && entry.depth <= 3)
            .map((entry) => {
              const d = entry.depth;
              const sign = d % 2 === 1 ? -1 : 1;
              const yOffset = d * (isHovered && !reducedMotion ? 22 : 13);
              const xOffset = reducedMotion ? 0 : sign * (isHovered ? 10 : 5);
              const rotateDeg = reducedMotion ? 0 : sign * (isHovered ? 3.5 : 2);
              const scaleVal = 1 - d * (isHovered ? 0.02 : 0.03);
              const opacityVal = Math.max(0.76, 1 - d * 0.1);

              return (
                <motion.div
                  key={entry.key}
                  layout={!reducedMotion}
                  animate={
                    reducedMotion
                      ? { opacity: opacityVal, y: d * 10 }
                      : {
                          x: xOffset,
                          y: yOffset,
                          rotate: rotateDeg,
                          scale: scaleVal,
                          opacity: opacityVal,
                        }
                  }
                  transition={
                    reducedMotion
                      ? { duration: 0.01 }
                      : { type: 'spring', stiffness: 300, damping: 26 }
                  }
                  onClick={() => selectCardByKey(entry.key)}
                  role="button"
                  tabIndex={0}
                  aria-label={`Buka kartu ke-${entry.originalIndex + 1}`}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      selectCardByKey(entry.key);
                    }
                  }}
                  className="absolute inset-x-0 top-0 cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-[16px]"
                  style={{
                    zIndex: cards.length + 10 - d,
                    transformOrigin: 'center bottom',
                  }}
                >
                  <div className="pointer-events-none">
                    {renderCard(entry.card, {
                      index: entry.originalIndex,
                      isActive: false,
                      isSpread: false,
                      depth: d,
                      selectCard: () => selectCardByKey(entry.key),
                    })}
                  </div>
                </motion.div>
              );
            })}
        </div>
      )}
    </div>
  );
}
