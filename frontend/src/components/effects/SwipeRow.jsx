import { useCallback, useEffect, useRef, useState } from 'react';
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from 'motion/react';

const VARIANT_CLASSES = {
  accent: 'bg-accent text-white',
  ink: 'bg-ink text-card',
  paper: 'bg-bubble-agent text-ink border-r border-line',
};

const VARIANT_BG_CLASSES = {
  accent: 'bg-accent',
  ink: 'bg-ink',
  paper: 'bg-bubble-agent',
};

export default function SwipeRow({
  children,
  actions = [],
  onAction,
  onCommit,
  commitMode = 'snap',
  commitThreshold = -165,
  closeOnAction = true,
  haptic = true,
  disabled = false,
  roundedClassName = 'rounded-[16px]',
  className = '',
}) {
  const reducedMotion = useReducedMotion();
  const x = useMotionValue(0);
  const opacity = useMotionValue(1);

  const [isDragging, setIsDragging] = useState(false);
  const [isRevealed, setIsRevealed] = useState(false);
  const [isCommitReady, setIsCommitReady] = useState(false);

  const wrapRef = useRef(null);
  const hasDraggedRef = useRef(false);
  const clearDragTimerRef = useRef(null);
  const commitReadyRef = useRef(false);

  const actionTrayWidth =
    actions.length <= 1 ? 92 : Math.min(168, actions.length * 80);

  const trayOpacity = useTransform(x, [-8, -1, 0], [1, 0.35, 0]);
  const revealedTrayWidth = useTransform(x, (latest) =>
    Math.max(actionTrayWidth, Math.ceil(-latest))
  );

  const snapClosed = useCallback(() => {
    setIsRevealed(false);
    setIsCommitReady(false);
    commitReadyRef.current = false;
    animate(x, 0, {
      type: 'spring',
      stiffness: 380,
      damping: 32,
    });
  }, [x]);

  const snapOpen = useCallback(() => {
    setIsRevealed(true);
    animate(x, -actionTrayWidth, {
      type: 'spring',
      stiffness: 380,
      damping: 32,
    });
  }, [x, actionTrayWidth]);

  useEffect(() => {
    if (!isRevealed) return undefined;
    function handleOutside(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        snapClosed();
      }
    }
    function handleEscape(e) {
      if (e.key === 'Escape') {
        snapClosed();
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isRevealed, snapClosed]);

  useEffect(() => {
    return () => {
      if (clearDragTimerRef.current) window.clearTimeout(clearDragTimerRef.current);
    };
  }, []);

  const triggerCommit = useCallback(() => {
    if (commitMode === 'remove') {
      animate(x, -400, { duration: 0.19, ease: 'easeOut' });
      animate(opacity, 0, {
        duration: 0.19,
        ease: 'easeOut',
        onComplete: () => {
          onCommit?.();
        },
      });
    } else {
      onCommit?.();
      snapClosed();
    }
  }, [commitMode, x, opacity, onCommit, snapClosed]);

  const handleDragStart = () => {
    setIsDragging(true);
    hasDraggedRef.current = false;
    if (clearDragTimerRef.current) window.clearTimeout(clearDragTimerRef.current);
  };

  const handleDrag = (_, info) => {
    if (Math.abs(info.offset.x) > 8) {
      hasDraggedRef.current = true;
    }
    const ready = x.get() <= commitThreshold;
    if (ready !== commitReadyRef.current) {
      commitReadyRef.current = ready;
      setIsCommitReady(ready);
      if (ready && haptic && typeof navigator !== 'undefined' && navigator.vibrate) {
        try {
          navigator.vibrate(12);
        } catch {
          // ignore vibrate unsupported
        }
      }
    }
  };

  const handleDragEnd = (_, info) => {
    setIsDragging(false);

    if (Math.abs(info.offset.x) > 8) {
      hasDraggedRef.current = true;
      clearDragTimerRef.current = window.setTimeout(() => {
        hasDraggedRef.current = false;
      }, 140);
    } else {
      hasDraggedRef.current = false;
    }

    const currentX = x.get();
    if (currentX <= commitThreshold || info.velocity.x < -700) {
      triggerCommit();
      return;
    }

    if (currentX <= -44 || info.velocity.x < -280) {
      snapOpen();
    } else {
      snapClosed();
    }
  };

  const handleActionClick = (act) => {
    if (act.onClick) {
      act.onClick();
    } else {
      onAction?.(act.id);
    }
    if (closeOnAction) {
      snapClosed();
    }
  };

  const handleClickCapture = (e) => {
    if (hasDraggedRef.current) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const showTray = isDragging || isRevealed;
  const leadingAction = isCommitReady ? actions[actions.length - 1] : actions[0];
  const trayBgClass = VARIANT_BG_CLASSES[leadingAction?.variant || 'accent'] || 'bg-accent';

  return (
    <div ref={wrapRef} className={`relative ${className}`.trim()}>
      {/* Action Tray */}
      <motion.div
        aria-hidden={!showTray}
        style={{ opacity: trayOpacity }}
        className={`absolute inset-0 ${roundedClassName} overflow-hidden flex items-stretch justify-end ${trayBgClass} ${
          showTray ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
      >
        <motion.div
          className="flex items-stretch"
          style={isCommitReady ? { width: '100%' } : { width: revealedTrayWidth }}
        >
          {actions.map((act, idx) => {
            const isPrimaryCommit = idx === actions.length - 1;
            const variantCls = VARIANT_CLASSES[act.variant || 'accent'] || VARIANT_CLASSES.accent;
            if (isCommitReady && !isPrimaryCommit) return null;

            return (
              <button
                key={act.id}
                type="button"
                tabIndex={isRevealed ? 0 : -1}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleActionClick(act);
                }}
                aria-label={act.label}
                className={`flex-1 min-w-[76px] px-3 flex flex-col items-center justify-center gap-1 font-button text-[12px] leading-[15px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-card ${variantCls}`}
              >
                {act.icon}
                <span>{act.label}</span>
              </button>
            );
          })}
        </motion.div>
      </motion.div>

      {/* Draggable Foreground Row */}
      <motion.div
        style={{ x, opacity }}
        drag={disabled || reducedMotion ? false : 'x'}
        dragDirectionLock
        dragConstraints={{ left: -220, right: 0 }}
        dragElastic={{ left: 0.16, right: 0.04 }}
        onDragStart={handleDragStart}
        onDrag={handleDrag}
        onDragEnd={handleDragEnd}
        onClickCapture={handleClickCapture}
        className="relative z-10"
      >
        {typeof children === 'function'
          ? children({ isDragging, isRevealed })
          : children}
      </motion.div>
    </div>
  );
}
