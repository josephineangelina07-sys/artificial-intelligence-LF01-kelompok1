import { useMemo } from 'react';
import { motion, useReducedMotion } from 'motion/react';

const TONE_MAP = {
  accent: {
    bg: 'rgba(140, 83, 68, 0.14)',
    underline: 'rgba(140, 83, 68, 0.38)',
    textClass: 'text-ink font-medium',
  },
  source: {
    bg: '#EAEEDF',
    underline: 'rgba(63, 91, 59, 0.35)',
    textClass: 'text-source-text font-medium',
  },
  paper: {
    bg: '#F0E9DA',
    underline: 'rgba(107, 96, 85, 0.35)',
    textClass: 'text-ink font-medium',
  },
};

function parseHighlightedSegments(text, highlightedBits = []) {
  if (!text || !highlightedBits || highlightedBits.length === 0) {
    return [{ text, highlighted: false }];
  }

  const lowerText = text.toLowerCase();
  const matches = [];

  highlightedBits.forEach((bit) => {
    const target = typeof bit === 'string' ? bit : bit?.text;
    const occurrence = typeof bit === 'object' && bit !== null ? bit.occurrence : undefined;
    if (!target) return;

    const lowerTarget = target.toLowerCase();
    let searchFrom = 0;
    let count = 0;

    while (searchFrom < lowerText.length) {
      const foundIdx = lowerText.indexOf(lowerTarget, searchFrom);
      if (foundIdx === -1) break;
      count += 1;

      if (!occurrence || count === occurrence) {
        matches.push({
          start: foundIdx,
          end: foundIdx + target.length,
        });
        if (occurrence) break;
      }
      searchFrom = foundIdx + target.length;
    }
  });

  if (matches.length === 0) {
    return [{ text, highlighted: false }];
  }

  matches.sort((a, b) => a.start - b.start || b.end - a.end);

  const nonOverlapping = [];
  let cursor = 0;
  for (const m of matches) {
    if (m.start >= cursor) {
      nonOverlapping.push(m);
      cursor = m.end;
    }
  }

  const segments = [];
  let pos = 0;
  for (const m of nonOverlapping) {
    if (m.start > pos) {
      segments.push({ text: text.slice(pos, m.start), highlighted: false });
    }
    segments.push({ text: text.slice(m.start, m.end), highlighted: true });
    pos = m.end;
  }
  if (pos < text.length) {
    segments.push({ text: text.slice(pos), highlighted: false });
  }

  return segments;
}

function getBackgroundDirection(direction) {
  switch (direction) {
    case 'right':
      return {
        initialSize: '0% 100%',
        targetSize: '100% 100%',
        position: 'right center',
      };
    case 'top':
      return {
        initialSize: '100% 0%',
        targetSize: '100% 100%',
        position: 'center top',
      };
    case 'bottom':
      return {
        initialSize: '100% 0%',
        targetSize: '100% 100%',
        position: 'center bottom',
      };
    case 'left':
    default:
      return {
        initialSize: '0% 100%',
        targetSize: '100% 100%',
        position: 'left center',
      };
  }
}

export default function BlurHighlight({
  children,
  highlightedBits = [],
  blurAmount = 5,
  inactiveOpacity = 0.42,
  blurDuration = 0.42,
  blurDelay = 0.04,
  highlightDuration = 0.48,
  highlightDelay = 0.22,
  highlightDirection = 'left',
  tone = 'accent',
  immediate = false,
  viewportOnce = true,
  className = '',
}) {
  const reducedMotion = useReducedMotion();
  const palette = TONE_MAP[tone] || TONE_MAP.accent;
  const dirConfig = getBackgroundDirection(highlightDirection);

  const segments = useMemo(
    () => parseHighlightedSegments(String(children || ''), highlightedBits),
    [children, highlightedBits]
  );

  if (reducedMotion) {
    return (
      <span className={className}>
        {segments.map((seg, idx) =>
          seg.highlighted ? (
            <mark
              key={idx}
              className={`rounded-[4px] px-[3px] py-[1px] ${palette.textClass}`}
              style={{
                backgroundColor: palette.bg,
                boxShadow: `inset 0 -1.5px 0 ${palette.underline}`,
                boxDecorationBreak: 'clone',
                WebkitBoxDecorationBreak: 'clone',
              }}
            >
              {seg.text}
            </mark>
          ) : (
            <span key={idx}>{seg.text}</span>
          )
        )}
      </span>
    );
  }

  let highlightCounter = 0;

  return (
    <motion.span
      initial={{
        opacity: inactiveOpacity,
        filter: `blur(${blurAmount}px)`,
      }}
      {...(immediate
        ? {
            animate: { opacity: 1, filter: 'blur(0px)' },
          }
        : {
            whileInView: { opacity: 1, filter: 'blur(0px)' },
            viewport: { once: viewportOnce, amount: 0.2 },
          })}
      transition={{
        duration: blurDuration,
        delay: blurDelay,
        ease: [0.22, 1, 0.36, 1],
      }}
      className={className}
    >
      {segments.map((seg, idx) => {
        if (!seg.highlighted) {
          return <span key={idx}>{seg.text}</span>;
        }

        const currentDelay = highlightDelay + highlightCounter * 0.08;
        highlightCounter += 1;

        return (
          <motion.mark
            key={idx}
            initial={{ backgroundSize: dirConfig.initialSize }}
            {...(immediate
              ? {
                  animate: { backgroundSize: dirConfig.targetSize },
                }
              : {
                  whileInView: { backgroundSize: dirConfig.targetSize },
                  viewport: { once: viewportOnce, amount: 0.2 },
                })}
            transition={{
              duration: highlightDuration,
              delay: currentDelay,
              ease: [0.22, 1, 0.36, 1],
            }}
            className={`bg-transparent rounded-[4px] px-[3px] py-[1px] ${palette.textClass}`}
            style={{
              backgroundImage: `linear-gradient(${palette.bg}, ${palette.bg})`,
              backgroundRepeat: 'no-repeat',
              backgroundPosition: dirConfig.position,
              boxShadow: `inset 0 -1.5px 0 ${palette.underline}`,
              boxDecorationBreak: 'clone',
              WebkitBoxDecorationBreak: 'clone',
            }}
          >
            {seg.text}
          </motion.mark>
        );
      })}
    </motion.span>
  );
}
