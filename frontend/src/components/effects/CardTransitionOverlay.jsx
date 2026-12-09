import { AnimatePresence, motion } from 'motion/react';
import { useCardTransition } from '../../context/CardTransitionContext';

export default function CardTransitionOverlay() {
  const { transition, clearTransition } = useCardTransition();

  const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 390;
  const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 844;
  const colWidth = Math.min(viewportWidth, 390);
  const colLeft = Math.max(0, (viewportWidth - colWidth) / 2);

  return (
    <AnimatePresence>
      {transition && (
        <>
          <motion.div
            key={`veil-${transition.key}`}
            aria-hidden="true"
            initial={{
              top: 0,
              left: colLeft,
              width: colWidth,
              height: viewportHeight,
              opacity: 0,
              backdropFilter: 'blur(0px)',
              WebkitBackdropFilter: 'blur(0px)',
              backgroundColor: 'rgba(245, 240, 230, 0)',
            }}
            animate={{
              opacity: [0, 1, 0],
              backdropFilter: ['blur(0px)', 'blur(7px)', 'blur(0px)'],
              WebkitBackdropFilter: ['blur(0px)', 'blur(7px)', 'blur(0px)'],
              backgroundColor: [
                'rgba(245, 240, 230, 0)',
                'rgba(245, 240, 230, 0.45)',
                'rgba(245, 240, 230, 0)',
              ],
            }}
            exit={{ opacity: 0 }}
            transition={{
              duration: 0.44,
              times: [0, 0.42, 1],
              ease: [0.22, 1, 0.36, 1],
            }}
            className="fixed z-40 pointer-events-none"
          />

          <motion.div
            key={transition.key}
            aria-hidden="true"
            initial={{
              top: transition.fromRect.top,
              left: transition.fromRect.left,
              width: transition.fromRect.width,
              height: transition.fromRect.height,
              borderRadius: 16,
              backgroundColor: '#FBF8F1',
              borderColor: '#E3DAC8',
              opacity: 1,
              filter: 'blur(0px)',
            }}
            animate={{
              top: 0,
              left: colLeft,
              width: colWidth,
              height: viewportHeight,
              borderRadius: 0,
              backgroundColor: '#F5F0E6',
              borderColor: '#E3DAC8',
              opacity: [1, 1, 0],
              filter: ['blur(0px)', 'blur(1px)', 'blur(6px)'],
            }}
            transition={{
              duration: 0.46,
              ease: [0.22, 1, 0.36, 1],
              opacity: {
                duration: 0.46,
                times: [0, 0.58, 1],
                ease: 'easeOut',
              },
              filter: {
                duration: 0.46,
                times: [0, 0.58, 1],
                ease: 'easeOut',
              },
            }}
            onAnimationComplete={() => clearTransition(transition.key)}
            className="fixed z-50 pointer-events-none overflow-hidden border shadow-[0_12px_32px_rgba(42,36,32,0.12)] p-5 flex flex-col gap-3"
          >
            <motion.div
              initial={{ y: 0, opacity: 1, filter: 'blur(0px)' }}
              animate={{
                y: -10,
                opacity: [1, 0.72, 0],
                filter: ['blur(0px)', 'blur(4px)', 'blur(10px)'],
              }}
              transition={{
                duration: 0.38,
                times: [0, 0.52, 1],
                ease: [0.22, 1, 0.36, 1],
              }}
              className="flex flex-col gap-3 text-left"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-meta text-[11px] leading-[16px] font-medium uppercase tracking-[0.06em] text-accent">
                  {transition.article.category}
                </span>
                <time className="font-meta text-[11px] leading-[16px] uppercase tracking-[0.06em] text-ink-soft tabular-nums shrink-0">
                  {transition.article.time}
                </time>
              </div>

              <p className="font-headline text-[24px] leading-[32px] tracking-[-0.015em] font-semibold text-ink text-left text-balance">
                {transition.article.headline}
              </p>
            </motion.div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
