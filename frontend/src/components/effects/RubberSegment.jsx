import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { animate, motion, useMotionValue, useReducedMotion } from 'motion/react';

export default function RubberSegment({
  options = [],
  value,
  onChange,
  squash = 3,
  speed = 1,
  glide = 75,
  draggable = true,
  disabled = false,
  equalWidth = false,
  ariaLabel = 'Kontrol segmen',
  role = 'radiogroup',
  className = '',
  thumbClassName = 'rounded-full bg-ink',
  thumbInsetClassName = 'top-1 bottom-1',
  itemClassName = '',
  activeItemClassName = 'text-card',
  inactiveItemClassName = 'text-ink-soft hover:text-ink',
}) {
  const reducedMotion = useReducedMotion();

  const trackRef = useRef(null);
  const itemRefs = useRef(new Map());
  const metricsRef = useRef([]); // [{ value, left, width, center }]
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const valueRef = useRef(value);
  valueRef.current = value;
  const hasMeasuredRef = useRef(false);
  const lastTrackWidthRef = useRef(0);
  const [hasMeasured, setHasMeasured] = useState(false);
  const [dragPreviewValue, setDragPreviewValue] = useState(null);

  const optionsKey = options.map((o) => String(o.value)).join('|');

  const thumbLeft = useMotionValue(0);
  const thumbWidth = useMotionValue(0);
  const thumbScaleY = useMotionValue(1);

  const prevValueRef = useRef(value);
  const animRefs = useRef({ left: null, width: null, scaleY: null });

  const dragStateRef = useRef({
    active: false,
    pointerId: null,
    startClientX: 0,
    startThumbLeft: 0,
    thumbW: 0,
    lastClientX: 0,
    lastTime: 0,
    velocityX: 0,
    didDrag: false,
  });
  const suppressClickRef = useRef(false);
  const suppressTimerRef = useRef(null);

  const stopAnimations = useCallback(() => {
    animRefs.current.left?.stop?.();
    animRefs.current.width?.stop?.();
    animRefs.current.scaleY?.stop?.();
  }, []);

  const measureSlots = useCallback(() => {
    const trackEl = trackRef.current;
    if (!trackEl) return [];
    const nextMetrics = [];
    for (const opt of optionsRef.current) {
      const btn = itemRefs.current.get(opt.value);
      if (!btn) continue;
      const left = btn.offsetLeft;
      const width = btn.offsetWidth;
      if (width > 0) {
        nextMetrics.push({
          value: opt.value,
          left,
          width,
          center: left + width / 2,
        });
      }
    }
    metricsRef.current = nextMetrics;
    return nextMetrics;
  }, []);

  const snapThumbImmediate = useCallback(
    (targetValue, metricsList) => {
      const list = metricsList || metricsRef.current;
      const slot = list.find((m) => m.value === targetValue) || list[0];
      if (!slot) return;
      stopAnimations();
      thumbLeft.set(slot.left);
      thumbWidth.set(slot.width);
      thumbScaleY.set(1);
      hasMeasuredRef.current = true;
      setHasMeasured(true);
    },
    [stopAnimations, thumbLeft, thumbWidth, thumbScaleY]
  );

  // Measure on mount, option-set change, and real container resize (including <details> expansion)
  useLayoutEffect(() => {
    const trackEl = trackRef.current;
    const list = measureSlots();
    if (list.length > 0 && !dragStateRef.current.active) {
      lastTrackWidthRef.current = trackEl?.offsetWidth || 0;
      snapThumbImmediate(valueRef.current, list);
      prevValueRef.current = valueRef.current;
    }

    if (!trackEl || typeof ResizeObserver === 'undefined') return undefined;

    const ro = new ResizeObserver(() => {
      const nextW = trackEl.offsetWidth;
      if (nextW === 0 || nextW === lastTrackWidthRef.current) return;
      lastTrackWidthRef.current = nextW;
      const updated = measureSlots();
      if (updated.length > 0 && !dragStateRef.current.active) {
        snapThumbImmediate(valueRef.current, updated);
      }
    });
    ro.observe(trackEl);
    return () => ro.disconnect();
  }, [optionsKey, measureSlots, snapThumbImmediate]);

  // Animate rubber stretch -> squash -> relax when value changes
  useEffect(() => {
    const list = measureSlots();
    if (list.length === 0) return;

    const prevVal = prevValueRef.current;
    prevValueRef.current = value;

    const nextSlot = list.find((m) => m.value === value);
    if (!nextSlot) return;

    if (!hasMeasuredRef.current || reducedMotion || prevVal === value) {
      snapThumbImmediate(value, list);
      return;
    }

    const currLeft = thumbLeft.get();
    const currW = thumbWidth.get() || nextSlot.width;
    const minLeft = list[0].left;
    const lastSlot = list[list.length - 1];
    const maxRight = lastSlot.left + lastSlot.width;

    const dur = 0.38 / Math.max(0.2, speed);
    const baseSq = Math.max(0, squash);
    const sq =
      baseSq > 0
        ? Math.min(14, Math.max(baseSq, Math.round(nextSlot.width * 0.085 * (baseSq / 3))))
        : 0;
    const movingRight = nextSlot.left >= currLeft;
    const squashW = Math.max(16, nextSlot.width - sq);

    let stretchLeft;
    let stretchW;
    let squashLeft;

    if (movingRight) {
      stretchLeft = currLeft + (nextSlot.left - currLeft) * 0.16;
      const stretchRight = Math.min(
        maxRight,
        nextSlot.left + nextSlot.width + Math.round(sq * 0.35)
      );
      stretchW = Math.min(
        maxRight - stretchLeft,
        Math.max(nextSlot.width, stretchRight - stretchLeft)
      );
      squashLeft = Math.min(maxRight - squashW, nextSlot.left + sq);
    } else {
      stretchLeft = Math.max(minLeft, nextSlot.left - Math.round(sq * 0.35));
      const stretchRight = currLeft + currW - (currLeft - nextSlot.left) * 0.16;
      stretchW = Math.min(
        maxRight - stretchLeft,
        Math.max(nextSlot.width, stretchRight - stretchLeft)
      );
      squashLeft = nextSlot.left;
    }

    stopAnimations();
    const transitionOpts = {
      duration: dur,
      times: [0, 0.36, 0.7, 1],
      ease: [
        [0.2, 0.9, 0.3, 1],
        [0.35, 0, 0.25, 1],
        [0.22, 1, 0.36, 1],
      ],
    };

    animRefs.current.left = animate(
      thumbLeft,
      [currLeft, stretchLeft, squashLeft, nextSlot.left],
      transitionOpts
    );
    animRefs.current.width = animate(
      thumbWidth,
      [currW, stretchW, squashW, nextSlot.width],
      transitionOpts
    );
    animRefs.current.scaleY = animate(
      thumbScaleY,
      sq > 0 ? [1, 0.88, 1.07, 1] : [1, 0.94, 1, 1],
      transitionOpts
    );
  }, [
    value,
    reducedMotion,
    speed,
    squash,
    measureSlots,
    snapThumbImmediate,
    stopAnimations,
    thumbLeft,
    thumbWidth,
    thumbScaleY,
  ]);

  useEffect(() => {
    return () => {
      stopAnimations();
      if (suppressTimerRef.current) window.clearTimeout(suppressTimerRef.current);
    };
  }, [stopAnimations]);

  const handlePointerDown = (e) => {
    if (!draggable || disabled || reducedMotion || e.button !== 0) return;
    const list = measureSlots();
    if (list.length < 2) return;

    const currentSlot = list.find((m) => m.value === value) || list[0];
    dragStateRef.current = {
      active: false,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startThumbLeft: thumbLeft.get() || currentSlot.left,
      thumbW: thumbWidth.get() || currentSlot.width,
      lastClientX: e.clientX,
      lastTime: performance.now(),
      velocityX: 0,
      didDrag: false,
    };
  };

  const handlePointerMove = (e) => {
    const ds = dragStateRef.current;
    if (ds.pointerId !== e.pointerId) return;
    const list = metricsRef.current;
    if (list.length < 2) return;

    const deltaX = e.clientX - ds.startClientX;
    if (!ds.active) {
      if (Math.abs(deltaX) < 6) return;
      ds.active = true;
      ds.didDrag = true;
      stopAnimations();
      trackRef.current?.setPointerCapture?.(e.pointerId);
    }

    const now = performance.now();
    const dt = Math.max(8, now - ds.lastTime);
    const instantVel = ((e.clientX - ds.lastClientX) / dt) * 1000;
    ds.velocityX = ds.velocityX * 0.55 + instantVel * 0.45;
    ds.lastClientX = e.clientX;
    ds.lastTime = now;

    const minLeft = list[0].left;
    const lastSlot = list[list.length - 1];
    const maxRight = lastSlot.left + lastSlot.width;

    const rawLeft = ds.startThumbLeft + deltaX;
    const clampedLeft = Math.min(Math.max(minLeft, rawLeft), maxRight - ds.thumbW);

    // Subtle velocity stretch while dragging
    const velStretch = Math.min(10, Math.abs(ds.velocityX) * 0.012);
    const stretchedW = Math.min(maxRight - clampedLeft, ds.thumbW + velStretch);
    thumbLeft.set(clampedLeft);
    thumbWidth.set(stretchedW);
    thumbScaleY.set(1 - Math.min(0.05, velStretch * 0.005));

    const center = clampedLeft + stretchedW / 2;
    let nearest = list[0];
    let minDist = Infinity;
    for (const slot of list) {
      const dist = Math.abs(slot.center - center);
      if (dist < minDist) {
        minDist = dist;
        nearest = slot;
      }
    }
    setDragPreviewValue(nearest.value);
  };

  const finishDrag = (e) => {
    const ds = dragStateRef.current;
    if (ds.pointerId !== e.pointerId) return;
    ds.pointerId = null;

    if (!ds.active) {
      return;
    }

    ds.active = false;
    setDragPreviewValue(null);
    if (trackRef.current?.hasPointerCapture?.(e.pointerId)) {
      trackRef.current.releasePointerCapture(e.pointerId);
    }

    suppressClickRef.current = true;
    if (suppressTimerRef.current) window.clearTimeout(suppressTimerRef.current);
    suppressTimerRef.current = window.setTimeout(() => {
      suppressClickRef.current = false;
    }, 120);

    const list = metricsRef.current;
    if (list.length === 0) return;

    const center = thumbLeft.get() + thumbWidth.get() / 2;
    const projectedCenter = center + ds.velocityX * (glide / 1000);

    let nearest = list[0];
    let minDist = Infinity;
    for (const slot of list) {
      const dist = Math.abs(slot.center - projectedCenter);
      if (dist < minDist) {
        minDist = dist;
        nearest = slot;
      }
    }

    if (nearest.value !== value) {
      onChange?.(nearest.value);
    } else {
      // Bounce cleanly back to the current slot
      prevValueRef.current = '__rebound__';
      const dur = 0.24 / Math.max(0.2, speed);
      stopAnimations();
      animRefs.current.left = animate(thumbLeft, nearest.left, {
        type: 'spring',
        stiffness: 420,
        damping: 30,
      });
      animRefs.current.width = animate(thumbWidth, nearest.width, {
        type: 'spring',
        stiffness: 420,
        damping: 30,
      });
      animRefs.current.scaleY = animate(thumbScaleY, [thumbScaleY.get(), 1.03, 1], {
        duration: dur,
        ease: 'easeOut',
      });
      prevValueRef.current = value;
    }
  };

  const handleKeyDown = (e, idx) => {
    if (disabled || options.length === 0) return;
    let nextIdx = null;
    if (e.key === 'ArrowRight') {
      nextIdx = (idx + 1) % options.length;
    } else if (e.key === 'ArrowLeft') {
      nextIdx = (idx - 1 + options.length) % options.length;
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = options.length - 1;
    }
    if (nextIdx === null) return;

    e.preventDefault();
    const targetOpt = options[nextIdx];
    itemRefs.current.get(targetOpt.value)?.focus();
    if (targetOpt.value !== value) {
      onChange?.(targetOpt.value);
    }
  };

  const displayActiveValue = dragPreviewValue !== null ? dragPreviewValue : value;
  const resolvedThumbClass =
    typeof thumbClassName === 'function'
      ? thumbClassName(displayActiveValue)
      : thumbClassName;

  return (
    <div
      ref={trackRef}
      role={role}
      aria-label={ariaLabel}
      aria-disabled={disabled || undefined}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      onClickCapture={(e) => {
        if (suppressClickRef.current) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
      style={{ touchAction: draggable ? 'pan-y' : undefined }}
      className={`relative select-none ${
        equalWidth ? 'grid grid-flow-col auto-cols-[minmax(0,1fr)]' : 'inline-flex items-center'
      } ${disabled ? 'opacity-50 pointer-events-none' : ''} ${className}`.trim()}
    >
      {hasMeasured && (
        <motion.span
          aria-hidden="true"
          style={{
            left: thumbLeft,
            width: thumbWidth,
            scaleY: thumbScaleY,
            transformOrigin: 'center center',
          }}
          className={`pointer-events-none absolute ${thumbInsetClassName} z-0 ${resolvedThumbClass}`.trim()}
        />
      )}

      {options.map((opt, idx) => {
        const isActive = opt.value === displayActiveValue;
        const isChecked = opt.value === value;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              if (el) {
                itemRefs.current.set(opt.value, el);
              } else {
                itemRefs.current.delete(opt.value);
              }
            }}
            type="button"
            role={
              role === 'radiogroup'
                ? 'radio'
                : role === 'tablist'
                  ? 'tab'
                  : undefined
            }
            aria-checked={role === 'radiogroup' ? isChecked : undefined}
            aria-selected={role === 'tablist' ? isChecked : undefined}
            aria-pressed={
              role !== 'radiogroup' && role !== 'tablist' ? isChecked : undefined
            }
            aria-label={opt.ariaLabel}
            title={opt.title}
            disabled={disabled}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            onClick={() => {
              if (!disabled && opt.value !== value) {
                onChange?.(opt.value);
              }
            }}
            className={`relative z-10 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${itemClassName} ${
              isActive ? activeItemClassName : inactiveItemClassName
            }`.trim()}
          >
            {opt.render ? opt.render(isActive) : opt.label}
          </button>
        );
      })}
    </div>
  );
}
