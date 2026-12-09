import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react';
import { CloseIcon } from '../Icons';

const SPEED_PRESETS = {
  slow: { type: 'spring', stiffness: 220, damping: 28 },
  normal: { type: 'spring', stiffness: 320, damping: 30 },
  fast: { type: 'spring', stiffness: 440, damping: 34 },
  none: { duration: 0.01 },
};

export default function ModalCards({
  cards = [],
  keyExtractor,
  renderCard,
  renderModal,
  activeId: controlledActiveId,
  onActiveChange,
  animationVariant = 'scale',
  animationSpeed = 'normal',
  springStiffness,
  springDamping,
  closeOnBackdropClick = true,
  closeOnEscape = true,
  showCloseButton = true,
  ariaLabel = 'Detail kartu',
  className = '',
  itemClassName = '',
  modalClassName = '',
  backdropClassName = '',
  groupId,
}) {
  const autoId = useId();
  const resolvedGroupId = groupId || `modal-cards-${autoId}`;
  const reducedMotion = useReducedMotion();

  const [internalActiveId, setInternalActiveId] = useState(null);
  const activeKey =
    controlledActiveId !== undefined ? controlledActiveId : internalActiveId;

  const setActiveKey = useCallback(
    (nextKey) => {
      if (controlledActiveId === undefined) {
        setInternalActiveId(nextKey);
      }
      if (onActiveChange) {
        onActiveChange(nextKey);
      }
    },
    [controlledActiveId, onActiveChange]
  );

  const lastTriggerRef = useRef(null);
  const closeBtnRef = useRef(null);

  const keys = useMemo(
    () =>
      cards.map((item, idx) =>
        keyExtractor ? keyExtractor(item, idx) : item.id ?? idx
      ),
    [cards, keyExtractor]
  );

  const activeIndex = activeKey !== null ? keys.indexOf(activeKey) : -1;
  const activeItem = activeIndex >= 0 ? cards[activeIndex] : null;

  const handleOpen = useCallback(
    (key) => {
      if (typeof document !== 'undefined') {
        lastTriggerRef.current = document.activeElement;
      }
      setActiveKey(key);
    },
    [setActiveKey]
  );

  const handleClose = useCallback(() => {
    setActiveKey(null);
    window.setTimeout(() => {
      if (lastTriggerRef.current && typeof lastTriggerRef.current.focus === 'function') {
        lastTriggerRef.current.focus();
      }
    }, 40);
  }, [setActiveKey]);

  // Body scroll lock + Escape key handling while modal is open
  useEffect(() => {
    if (!activeItem) return undefined;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 50);

    function onKeyDown(e) {
      if (closeOnEscape && e.key === 'Escape') {
        e.preventDefault();
        handleClose();
      }
    }

    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [activeItem, closeOnEscape, handleClose]);

  const isInstant = reducedMotion || animationSpeed === 'none';
  const useMorph = animationVariant === 'scale' && !isInstant;

  const springTransition = useMemo(() => {
    if (isInstant) return SPEED_PRESETS.none;
    const base = SPEED_PRESETS[animationSpeed] || SPEED_PRESETS.normal;
    return {
      ...base,
      ...(springStiffness !== undefined ? { stiffness: springStiffness } : {}),
      ...(springDamping !== undefined ? { damping: springDamping } : {}),
    };
  }, [isInstant, animationSpeed, springStiffness, springDamping]);

  const modalVariants = useMemo(() => {
    if (isInstant) {
      return {
        initial: { opacity: 1 },
        animate: { opacity: 1 },
        exit: { opacity: 0 },
      };
    }
    if (animationVariant === 'fade') {
      return {
        initial: { opacity: 0 },
        animate: { opacity: 1 },
        exit: { opacity: 0 },
      };
    }
    if (animationVariant === 'slide') {
      return {
        initial: { opacity: 0, y: 24 },
        animate: { opacity: 1, y: 0 },
        exit: { opacity: 0, y: 16 },
      };
    }
    return {};
  }, [animationVariant, isInstant]);

  return (
    <LayoutGroup id={resolvedGroupId}>
      <div className={className}>
        {cards.map((item, idx) => {
          const key = keys[idx];
          const isOpen = activeKey === key;

          if (isOpen && useMorph) {
            // Keep grid/list geometry locked without holding a duplicate layoutId
            return (
              <div
                key={key}
                aria-hidden="true"
                className={`opacity-0 pointer-events-none select-none ${itemClassName}`.trim()}
              >
                {renderCard(item, {
                  open: () => handleOpen(key),
                  isOpen: true,
                  index: idx,
                })}
              </div>
            );
          }

          return (
            <motion.div
              key={key}
              layoutId={useMorph ? `${resolvedGroupId}-card-${key}` : undefined}
              transition={springTransition}
              className={itemClassName}
            >
              {renderCard(item, {
                open: () => handleOpen(key),
                isOpen,
                index: idx,
              })}
            </motion.div>
          );
        })}
      </div>

      <AnimatePresence>
        {activeItem && (
          <>
            <motion.div
              key="modal-cards-backdrop"
              aria-hidden="true"
              onClick={closeOnBackdropClick ? handleClose : undefined}
              initial={isInstant ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: isInstant ? 0.01 : 0.2, ease: 'easeOut' }}
              className={`fixed inset-0 z-40 bg-[rgba(42,36,32,0.45)] ${backdropClassName}`.trim()}
            />

            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
              <motion.div
                key={`modal-${activeKey}`}
                role="dialog"
                aria-modal="true"
                aria-label={ariaLabel}
                layoutId={useMorph ? `${resolvedGroupId}-card-${activeKey}` : undefined}
                initial={useMorph ? undefined : modalVariants.initial}
                animate={useMorph ? undefined : modalVariants.animate}
                exit={useMorph ? undefined : modalVariants.exit}
                transition={springTransition}
                className={`pointer-events-auto relative w-full max-w-[358px] max-h-[82dvh] overflow-y-auto overscroll-contain rounded-[20px] bg-card border border-line shadow-[0_16px_40px_rgba(42,36,32,0.18)] text-left ${modalClassName}`.trim()}
              >
                {showCloseButton && (
                  <button
                    ref={closeBtnRef}
                    type="button"
                    onClick={handleClose}
                    aria-label="Tutup pratinjau kartu"
                    className="absolute top-3 right-3 z-20 size-11 rounded-full bg-paper/80 border border-line text-ink-soft hover:text-ink hover:border-ink inline-flex items-center justify-center press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <CloseIcon size={18} />
                  </button>
                )}

                {renderModal(activeItem, {
                  close: handleClose,
                  selectId: (nextId) => setActiveKey(nextId),
                  index: activeIndex,
                })}
              </motion.div>
            </div>
          </>
        )}
      </AnimatePresence>
    </LayoutGroup>
  );
}
