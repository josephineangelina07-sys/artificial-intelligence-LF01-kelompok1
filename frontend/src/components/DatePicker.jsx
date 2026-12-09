import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react';
import { DATE_PRESETS, formatCustomDateLabel } from '../data/articles';
import { useNewsBit } from '../context/NewsBitContext';
import { ClockIcon } from './Icons';

export default function DatePicker({ onDateChange, className = '' }) {
  const { dateFilter, setDateFilter } = useNewsBit();
  const reducedMotion = useReducedMotion();
  const autoId = useId();
  const groupId = `date-glide-${autoId}`;

  const [isOpen, setIsOpen] = useState(false);
  const [customDate, setCustomDate] = useState(dateFilter.date || '2026-12-06');
  const lastHighlightRef = useRef(dateFilter.preset || DATE_PRESETS[0].key);
  const [activeHighlight, setActiveHighlight] = useState(
    dateFilter.preset || DATE_PRESETS[0].key
  );
  const [menuPos, setMenuPos] = useState(null);
  const wrapRef = useRef(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  const updateMenuPos = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const width = Math.min(288, window.innerWidth - 40);
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
    setMenuPos({
      top: rect.bottom + 6,
      left,
      width,
    });
  }, []);

  useLayoutEffect(() => {
    if (!isOpen) return undefined;
    updateMenuPos();
    window.addEventListener('scroll', updateMenuPos, { capture: true, passive: true });
    window.addEventListener('resize', updateMenuPos, { passive: true });
    return () => {
      window.removeEventListener('scroll', updateMenuPos, true);
      window.removeEventListener('resize', updateMenuPos);
    };
  }, [isOpen, updateMenuPos]);

  useEffect(() => {
    setCustomDate(dateFilter.date || '2026-12-06');
    const nextPreset = DATE_PRESETS.some((p) => p.key === dateFilter.preset)
      ? dateFilter.preset
      : DATE_PRESETS[0].key;
    lastHighlightRef.current = nextPreset;
    if (!isOpen) setActiveHighlight(nextPreset);
  }, [dateFilter.date, dateFilter.preset, isOpen]);

  useEffect(() => {
    function handleOutside(e) {
      const inWrap = wrapRef.current && wrapRef.current.contains(e.target);
      const inMenu = menuRef.current && menuRef.current.contains(e.target);
      if (!inWrap && !inMenu) {
        setIsOpen(false);
      }
    }
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleToggle = () => {
    if (isOpen) {
      setIsOpen(false);
    } else {
      const remembered = DATE_PRESETS.some((p) => p.key === lastHighlightRef.current)
        ? lastHighlightRef.current
        : DATE_PRESETS[0].key;
      setActiveHighlight(remembered);
      updateMenuPos();
      setIsOpen(true);
    }
  };

  const handleSelectPreset = (preset) => {
    lastHighlightRef.current = preset.key;
    setActiveHighlight(preset.key);
    const next = { preset: preset.key, label: preset.label, date: preset.date };
    setDateFilter(next);
    setIsOpen(false);
    if (onDateChange) onDateChange(next);
  };

  const handleApplyCustom = () => {
    const val = customDate || '2026-12-06';
    const next = { preset: 'custom', label: formatCustomDateLabel(val), date: val };
    setDateFilter(next);
    setIsOpen(false);
    if (onDateChange) onDateChange(next);
  };

  const portaledDialog = (
    <AnimatePresence>
      {isOpen && menuPos && (
        <motion.div
          ref={menuRef}
          role="dialog"
          aria-label="Pilih tanggal berita"
          initial={reducedMotion ? false : { opacity: 0, y: -6, scale: 0.92 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.94 }}
          transition={
            reducedMotion
              ? { duration: 0.01 }
              : { type: 'spring', stiffness: 420, damping: 30 }
          }
          style={{
            top: menuPos.top,
            left: menuPos.left,
            width: menuPos.width,
            transformOrigin: 'top left',
          }}
          className="fixed z-[75] max-h-[calc(100dvh-24px)] overflow-y-auto overscroll-contain rounded-[16px] bg-card border border-line-strong shadow-[0_8px_20px_rgba(42,36,32,0.12)] text-left"
        >
          <div className="px-3.5 py-2.5 border-b border-line bg-paper/60">
            <span className="font-button text-[12px] leading-[16px] font-semibold text-ink-soft">
              Pilih tanggal berita
            </span>
          </div>

          <LayoutGroup id={groupId}>
            <div className="py-1 divide-y divide-line/60">
              {DATE_PRESETS.map((preset) => {
                const active = dateFilter.preset === preset.key;
                const highlighted = activeHighlight === preset.key;
                return (
                  <button
                    key={preset.key}
                    type="button"
                    onMouseEnter={() => {
                      lastHighlightRef.current = preset.key;
                      setActiveHighlight(preset.key);
                    }}
                    onFocus={() => {
                      lastHighlightRef.current = preset.key;
                      setActiveHighlight(preset.key);
                    }}
                    onClick={() => handleSelectPreset(preset)}
                    className="relative min-h-[44px] w-full px-3.5 py-2 flex items-center justify-between gap-2 text-left focus-visible:outline-none"
                  >
                    {highlighted && (
                      <motion.span
                        layoutId={reducedMotion ? undefined : `${groupId}-pill`}
                        transition={
                          reducedMotion
                            ? { duration: 0.01 }
                            : { type: 'spring', stiffness: 460, damping: 34 }
                        }
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-1.5 inset-y-1 rounded-[10px] bg-paper border border-line/80"
                      />
                    )}

                    <span className="relative z-10 font-button text-[13px] font-semibold text-ink">
                      {preset.title}
                    </span>
                    <span className="relative z-10 inline-flex items-center gap-2 shrink-0">
                      <span className="font-meta text-[10px] uppercase tracking-[0.06em] text-ink-soft">
                        {preset.shortDate}
                      </span>
                      {active && (
                        <span
                          className="size-[6px] rounded-full bg-accent shrink-0"
                          aria-hidden="true"
                        />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </LayoutGroup>

          <div className="p-3 border-t border-line bg-paper/50 flex flex-col gap-2.5">
            <span className="font-button text-[12px] leading-[16px] font-semibold text-ink-soft">
              Pilih tanggal lain
            </span>
            <input
              type="date"
              value={customDate}
              max="2026-12-06"
              onChange={(e) => setCustomDate(e.target.value)}
              aria-label="Pilih tanggal"
              className="h-10 w-full min-w-0 rounded-[12px] border border-line-strong bg-card px-3 font-meta text-[12px] text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
            />
            <button
              type="button"
              onClick={handleApplyCustom}
              className="h-10 w-full rounded-[12px] bg-accent text-white font-button text-[13px] font-semibold press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
            >
              Terapkan tanggal
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return (
    <div ref={wrapRef} className={`relative inline-block ${className}`.trim()}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-label="Pilih tanggal berita"
        onClick={handleToggle}
        className={`inline-flex items-center gap-2 min-h-[36px] -ml-1.5 px-2 py-1 rounded-full border text-ink hover:bg-card hover:border-line-strong press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
          isOpen ? 'bg-card border-line-strong' : 'border-transparent'
        }`}
      >
        <ClockIcon
          size={18}
          className={`shrink-0 transition-colors ${isOpen ? 'text-accent' : 'text-ink'}`}
        />
        <span className="font-meta text-[11px] leading-[16px] font-medium uppercase tracking-[0.06em] text-ink-soft tabular-nums">
          {dateFilter.label}
        </span>
      </button>

      {typeof document !== 'undefined' ? createPortal(portaledDialog, document.body) : null}
    </div>
  );
}
