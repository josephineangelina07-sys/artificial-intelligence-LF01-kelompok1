import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react';
import { ChevronDownIcon } from '../Icons';

export default function GlideSelect({
  options = [],
  value,
  onChange,
  prefix = '',
  triggerIcon = null,
  ariaLabel = 'Pilih filter',
  align = 'left',
  footer = null,
  defaultOpen = false,
  className = '',
  triggerClassName = '',
  menuClassName = '',
}) {
  const autoId = useId();
  const groupId = `glide-select-${autoId}`;
  const reducedMotion = useReducedMotion();

  const [isOpen, setIsOpen] = useState(defaultOpen);
  const lastHighlightRef = useRef(value);
  const [activeHighlight, setActiveHighlight] = useState(value);
  const [menuPos, setMenuPos] = useState(null);

  const wrapRef = useRef(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  const updateMenuPos = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setMenuPos({
      top: rect.bottom + 6,
      left: align === 'right' ? undefined : rect.left,
      right: align === 'right' ? window.innerWidth - rect.right : undefined,
      width: rect.width,
      maxHeight: Math.max(180, window.innerHeight - rect.bottom - 20),
    });
  }, [align]);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) || options[0],
    [options, value]
  );

  // Sync position memory when value changes externally
  useEffect(() => {
    lastHighlightRef.current = value;
    if (!isOpen) {
      setActiveHighlight(value);
    }
  }, [value, isOpen]);

  const openMenu = useCallback(() => {
    const remembered = options.some((opt) => opt.value === lastHighlightRef.current)
      ? lastHighlightRef.current
      : value;
    setActiveHighlight(remembered);
    updateMenuPos();
    setIsOpen(true);
  }, [options, value, updateMenuPos]);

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

  const closeMenu = useCallback((restoreFocus = false) => {
    setIsOpen(false);
    if (restoreFocus) {
      window.setTimeout(() => triggerRef.current?.focus(), 20);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return undefined;

    function handleOutside(e) {
      const inWrap = wrapRef.current && wrapRef.current.contains(e.target);
      const inMenu = menuRef.current && menuRef.current.contains(e.target);
      if (!inWrap && !inMenu) {
        closeMenu(false);
      }
    }

    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeMenu(true);
        return;
      }

      if (!options.length) return;
      const currentIdx = Math.max(
        0,
        options.findIndex((o) => o.value === activeHighlight)
      );

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const nextOpt = options[(currentIdx + 1) % options.length];
        lastHighlightRef.current = nextOpt.value;
        setActiveHighlight(nextOpt.value);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prevOpt = options[(currentIdx - 1 + options.length) % options.length];
        lastHighlightRef.current = prevOpt.value;
        setActiveHighlight(prevOpt.value);
      } else if (e.key === 'Home') {
        e.preventDefault();
        lastHighlightRef.current = options[0].value;
        setActiveHighlight(options[0].value);
      } else if (e.key === 'End') {
        e.preventDefault();
        const lastOpt = options[options.length - 1];
        lastHighlightRef.current = lastOpt.value;
        setActiveHighlight(lastOpt.value);
      } else if (e.key === 'Enter' || e.key === ' ') {
        const activeEl = document.activeElement;
        const inControl =
          activeEl === triggerRef.current ||
          wrapRef.current?.contains(activeEl) ||
          menuRef.current?.contains(activeEl);
        if (inControl) {
          const picked = options.find((o) => o.value === activeHighlight);
          if (picked && activeEl === triggerRef.current) {
            e.preventDefault();
            onChange?.(picked.value);
            closeMenu(true);
          }
        }
      }
    }

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, options, activeHighlight, onChange, closeMenu]);

  const handleSelectOption = (optValue) => {
    lastHighlightRef.current = optValue;
    setActiveHighlight(optValue);
    onChange?.(optValue);
    closeMenu(true);
  };

  const portaledMenu = (
    <AnimatePresence>
      {isOpen && menuPos && (
        <motion.div
          ref={menuRef}
          role="listbox"
          aria-label={ariaLabel}
          initial={reducedMotion ? false : { opacity: 0, scale: 0.92, y: -6 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: -4 }}
          transition={
            reducedMotion
              ? { duration: 0.01 }
              : { type: 'spring', stiffness: 420, damping: 30 }
          }
          style={{
            top: menuPos.top,
            left: menuPos.left,
            right: menuPos.right,
            minWidth: menuPos.width,
            maxHeight: menuPos.maxHeight,
            transformOrigin: align === 'right' ? 'top right' : 'top left',
          }}
          className={`fixed z-[70] rounded-[16px] bg-card border border-line-strong shadow-[0_8px_20px_rgba(42,36,32,0.12)] overflow-y-auto overscroll-contain text-left ${menuClassName}`.trim()}
        >
          <LayoutGroup id={groupId}>
            <div className="py-1 divide-y divide-line/60">
              {options.map((opt) => {
                const isSelected = opt.value === value;
                const isHighlighted = opt.value === activeHighlight;

                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => {
                      lastHighlightRef.current = opt.value;
                      setActiveHighlight(opt.value);
                    }}
                    onFocus={() => {
                      lastHighlightRef.current = opt.value;
                      setActiveHighlight(opt.value);
                    }}
                    onClick={() => handleSelectOption(opt.value)}
                    className="relative min-h-[44px] w-full px-4 py-2 flex items-center justify-between gap-2 text-left focus-visible:outline-none"
                  >
                    {isHighlighted && (
                      <motion.span
                        layoutId={reducedMotion ? undefined : `${groupId}-glide-pill`}
                        transition={
                          reducedMotion
                            ? { duration: 0.01 }
                            : { type: 'spring', stiffness: 460, damping: 34 }
                        }
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-1.5 inset-y-1 rounded-[10px] bg-paper border border-line/80"
                      />
                    )}

                    <span className="relative z-10 font-button text-[14px] font-semibold text-ink truncate">
                      {opt.label}
                    </span>

                    <span className="relative z-10 inline-flex items-center gap-2 shrink-0">
                      {opt.meta && (
                        <span className="font-meta text-[10px] uppercase tracking-[0.06em] text-ink-soft">
                          {opt.meta}
                        </span>
                      )}
                      {isSelected && (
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

          {footer && (
            <div className="border-t border-line bg-paper/50">
              {typeof footer === 'function' ? footer({ close: () => closeMenu(false) }) : footer}
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );

  return (
    <div ref={wrapRef} className={`relative ${className}`.trim()}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={ariaLabel}
        onClick={() => (isOpen ? closeMenu(false) : openMenu())}
        className={`h-[44px] w-full rounded-full border bg-card pl-4 pr-3.5 shadow-card flex items-center justify-between gap-2 text-left press-btn hover:border-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:border-accent ${
          isOpen ? 'border-accent' : 'border-line-strong'
        } ${triggerClassName}`.trim()}
      >
        <span className="inline-flex items-center gap-2 min-w-0">
          {triggerIcon}
          <span className="font-button text-[14px] font-semibold text-ink truncate">
            {prefix}
            {selectedOption?.label || ''}
          </span>
        </span>
        <ChevronDownIcon
          size={18}
          className={`text-ink-soft shrink-0 transition-transform duration-150 ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {typeof document !== 'undefined' ? createPortal(portaledMenu, document.body) : null}
    </div>
  );
}
