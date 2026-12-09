import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

const ENTRANCE_VARIANTS = {
  blur: {
    initial: { opacity: 0, y: 12, filter: 'blur(5px)', scale: 0.985 },
    animate: { opacity: 1, y: 0, filter: 'blur(0px)', scale: 1 },
    exit: { opacity: 0, y: -8, filter: 'blur(4px)', scale: 0.985 },
  },
  slide: {
    initial: { opacity: 0, y: 16 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: -10 },
  },
  morph: {
    initial: { opacity: 0, scale: 0.95, y: 8 },
    animate: { opacity: 1, scale: 1, y: 0 },
    exit: { opacity: 0, scale: 0.96, y: -6 },
  },
};

export default function AnimatedList({
  items = [],
  keyExtractor,
  renderItem,
  entrance = 'blur',
  staggerDelay = 0.055,
  className = 'flex flex-col gap-4',
  itemClassName = '',
  getItemClassName,
  dimInactive = false,
  layout = true,
}) {
  const reducedMotion = useReducedMotion();
  const [hoveredKey, setHoveredKey] = useState(null);
  const preset = ENTRANCE_VARIANTS[entrance] || ENTRANCE_VARIANTS.blur;

  return (
    <div className={className}>
      <AnimatePresence mode="popLayout" initial={false}>
        {items.map((item, index) => {
          const key = keyExtractor ? keyExtractor(item, index) : item.id ?? index;
          const isDimmed =
            !reducedMotion && dimInactive && hoveredKey !== null && hoveredKey !== key;
          const extraItemClass = getItemClassName ? getItemClassName(item, index) : '';

          return (
            <motion.div
              key={key}
              layout={layout && !reducedMotion ? 'position' : false}
              initial={reducedMotion ? false : preset.initial}
              animate={
                reducedMotion
                  ? { opacity: 1 }
                  : {
                      ...preset.animate,
                      opacity: isDimmed ? 0.78 : 1,
                    }
              }
              exit={reducedMotion ? { opacity: 0 } : preset.exit}
              transition={
                reducedMotion
                  ? { duration: 0.01 }
                  : {
                      duration: 0.3,
                      delay: Math.min(index, 6) * staggerDelay,
                      ease: [0.22, 1, 0.36, 1],
                    }
              }
              onMouseEnter={dimInactive ? () => setHoveredKey(key) : undefined}
              onMouseLeave={dimInactive ? () => setHoveredKey(null) : undefined}
              className={`relative ${itemClassName} ${extraItemClass}`.trim()}
            >
              {renderItem(item, index)}
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
