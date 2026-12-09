import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { splitSources } from '../data/articles';

export default function SourceChips({ sources = [], onOpenChange }) {
  const reducedMotion = useReducedMotion();
  const [isOpen, setIsOpen] = useState(false);
  const wrapRef = useRef(null);

  const { visible, extra } = splitSources(sources);

  const updateOpen = (next) => {
    setIsOpen(next);
    if (onOpenChange) onOpenChange(next);
  };

  useEffect(() => {
    if (!isOpen) return;
    function handleOutside(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        updateOpen(false);
      }
    }
    function handleEscape(e) {
      if (e.key === 'Escape') {
        updateOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen]);

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {visible.map((src) => {
        const name = typeof src === 'string' ? src : src.name;
        return (
          <span
            key={name}
            translate="no"
            className="inline-flex items-center gap-1.5 rounded-full bg-source-bg text-source-text border border-source-text/15 px-[10px] py-[4px] font-meta text-[11px] leading-[14px] font-medium uppercase tracking-[0.06em]"
          >
            {name}
          </span>
        );
      })}

      {extra.length > 0 && (
        <div
          ref={wrapRef}
          className="relative z-20 inline-flex items-center"
          onMouseEnter={() => {
            if (window.matchMedia('(hover: hover)').matches) {
              updateOpen(true);
            }
          }}
          onMouseLeave={() => {
            if (window.matchMedia('(hover: hover)').matches) {
              updateOpen(false);
            }
          }}
        >
          <button
            type="button"
            aria-expanded={isOpen}
            aria-label={`Lihat ${extra.length} sumber lainnya`}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              updateOpen(!isOpen);
            }}
            className="relative after:absolute after:-inset-2 rounded-full bg-source-bg text-source-text border border-source-text/25 px-[8px] py-[4px] font-meta text-[11px] leading-[14px] font-medium tabular-nums cursor-pointer press-btn hover:border-source-text/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            +{extra.length}
          </button>

          <AnimatePresence>
            {isOpen && (
              <motion.div
                role="region"
                aria-label="Sumber lainnya"
                onClick={(e) => e.stopPropagation()}
                initial={
                  reducedMotion
                    ? false
                    : { opacity: 0, scale: 0.78 }
                }
                animate={{ opacity: 1, scale: 1 }}
                exit={
                  reducedMotion
                    ? { opacity: 0 }
                    : { opacity: 0, scale: 0.78 }
                }
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                style={{ transformOrigin: 'top left' }}
                className="absolute top-0 left-0 z-30 min-w-[172px] max-w-[204px] rounded-[12px] bg-source-bg border border-source-text/30 p-2.5 flex flex-col gap-1.5 text-left shadow-[0_8px_18px_rgba(42,36,32,0.12)]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-button text-[11px] leading-[14px] font-semibold text-source-text">
                    +{extra.length} sumber lain
                  </span>
                </div>
                <div className="flex flex-col gap-1">
                  {extra.map((src) => {
                    const name = typeof src === 'string' ? src : src.name;
                    return (
                      <span
                        key={name}
                        translate="no"
                        className="bg-card border border-source-text/15 rounded-full px-2.5 py-[4px] font-meta text-[11px] leading-[14px] font-medium uppercase tracking-[0.06em] text-source-text w-fit"
                      >
                        {name}
                      </span>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
