import { useCallback, useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { ChevronLeftIcon, ChevronRightIcon, PauseIcon, PlayIcon } from '../Icons';

function normalizeAngleDiff(target, current) {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export default function SpinShutter({
  items = [],
  keyExtractor,
  renderCard,
  renderCaption,
  startIndex = 0,
  tilt = 16,
  roll = -10,
  distance = 3.2,
  speed = 0.2,
  wheel = true,
  captions = true,
  paused: controlledPaused,
  onFocusChange,
  onSelectFocused,
  ariaLabel = 'Galeri orbit tersimpan',
  className = '',
}) {
  const reducedMotion = useReducedMotion();

  const stageRef = useRef(null);
  const slotRefs = useRef([]);
  const stageWidthRef = useRef(350);

  const [internalPaused, setInternalPaused] = useState(false);
  const isPaused = controlledPaused !== undefined ? controlledPaused : internalPaused;
  const isPausedRef = useRef(isPaused);
  isPausedRef.current = isPaused;

  const isHoveredRef = useRef(false);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const safeStartIndex =
    items.length > 0 ? Math.min(Math.max(0, startIndex), items.length - 1) : 0;

  const [focusedIndex, setFocusedIndex] = useState(safeStartIndex);
  const focusedIdxRef = useRef(safeStartIndex);

  const getSlotTargetAngle = useCallback((idx, count) => {
    if (count <= 1) return 0;
    return -((idx / count) * Math.PI * 2);
  }, []);

  const angleRef = useRef(getSlotTargetAngle(safeStartIndex, items.length));
  const targetAngleRef = useRef(null);
  const mountTimeRef = useRef(null);

  const dragRef = useRef({
    pointerId: null,
    active: false,
    startX: 0,
    lastX: 0,
    lastTime: 0,
    velocityAngle: 0,
    didDrag: false,
  });
  const suppressClickRef = useRef(false);
  const suppressTimerRef = useRef(null);
  const wheelCooldownRef = useRef(0);

  const onFocusChangeRef = useRef(onFocusChange);
  onFocusChangeRef.current = onFocusChange;

  // Clamp focused index and reset target angle when items change
  useEffect(() => {
    if (items.length === 0) return;
    const clamped = Math.min(focusedIdxRef.current, items.length - 1);
    if (clamped !== focusedIdxRef.current) {
      focusedIdxRef.current = clamped;
      setFocusedIndex(clamped);
    }
    angleRef.current = getSlotTargetAngle(clamped, items.length);
    targetAngleRef.current = null;
  }, [items.length, getSlotTargetAngle]);

  // Observe stage width
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const updateWidth = () => {
      const w = el.clientWidth;
      if (w > 0) stageWidthRef.current = w;
    };
    updateWidth();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Main 60fps orbital projection loop (direct DOM style mutations, zero per-frame React state)
  useEffect(() => {
    if (items.length === 0) return undefined;
    mountTimeRef.current = performance.now();
    let lastFrameTime = performance.now();
    let rafId = 0;

    const projectFrame = (now) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
      lastFrameTime = now;

      const currItems = itemsRef.current;
      const n = currItems.length;
      if (n === 0) {
        rafId = requestAnimationFrame(projectFrame);
        return;
      }

      // Shutter-open choreography on mount
      let openT = 1;
      if (!reducedMotion) {
        const elapsed = (now - mountTimeRef.current) / 620;
        const clamped = Math.min(1, Math.max(0, elapsed));
        openT = 1 - Math.pow(1 - clamped, 3);
      }
      const radiusScale = 0.28 + 0.72 * openT;
      const shutterTwist = (1 - openT) * 1.15;

      // Update orbital angle when not dragging
      if (!dragRef.current.active && !reducedMotion) {
        if (targetAngleRef.current !== null) {
          const diff = normalizeAngleDiff(targetAngleRef.current, angleRef.current);
          if (Math.abs(diff) < 0.003) {
            angleRef.current = targetAngleRef.current;
            targetAngleRef.current = null;
          } else {
            angleRef.current += diff * Math.min(1, dt * 10);
          }
        } else if (!isPausedRef.current && !isHoveredRef.current && speed !== 0 && n > 1) {
          angleRef.current -= speed * dt;
        }
      }

      const stageW = stageWidthRef.current || 350;
      const rx = (n === 1 ? 0 : Math.min(104, stageW * 0.3)) * radiusScale;
      const tiltRad = (tilt * Math.PI) / 180;
      const rollRad = (roll * Math.PI) / 180;
      const cosRoll = Math.cos(rollRad);
      const sinRoll = Math.sin(rollRad);
      const sinTilt = Math.sin(tiltRad);
      const frontPersp = distance / (distance - 0.85);

      let bestIdx = 0;
      let bestPz = -Infinity;

      for (let i = 0; i < n; i += 1) {
        const slotEl = slotRefs.current[i];
        if (!slotEl) continue;

        const theta =
          n === 1 ? 0 : angleRef.current + shutterTwist + (i / n) * Math.PI * 2;
        const px = Math.sin(theta) * rx;
        const pz = Math.cos(theta);

        if (pz > bestPz) {
          bestPz = pz;
          bestIdx = i;
        }

        const pyTilt = -pz * rx * sinTilt * 0.85;
        const x2d = px * cosRoll - pyTilt * sinRoll;
        const y2d = px * sinRoll + pyTilt * cosRoll;

        const persp = distance / (distance - pz * 0.85);
        const scale = Math.max(0.55, Math.min(1.04, persp / frontPersp));
        const depthNorm = (pz + 1) / 2;

        const yawDeg = n === 1 ? 0 : Math.sin(theta) * 18;
        const rollDeg = n === 1 ? 0 : Math.sin(theta) * (roll * 0.22);

        const opacity = n === 1 ? 1 : 0.44 + depthNorm * 0.56;
        const zIndex = Math.round(depthNorm * 100) + 10;
        const blurPx =
          !reducedMotion && n > 1 && depthNorm < 0.42
            ? ((0.42 - depthNorm) * 2.2).toFixed(1)
            : '0';

        slotEl.style.transform = `translate3d(-50%, -50%, 0) translate3d(${x2d.toFixed(
          2
        )}px, ${y2d.toFixed(2)}px, 0) scale(${scale.toFixed(4)}) rotateY(${yawDeg.toFixed(
          2
        )}deg) rotateZ(${rollDeg.toFixed(2)}deg)`;
        slotEl.style.opacity = opacity.toFixed(3);
        slotEl.style.zIndex = String(zIndex);
        slotEl.style.filter = blurPx !== '0' ? `blur(${blurPx}px)` : 'none';
      }

      if (bestIdx !== focusedIdxRef.current) {
        focusedIdxRef.current = bestIdx;
        setFocusedIndex(bestIdx);
        onFocusChangeRef.current?.(currItems[bestIdx], bestIdx);
      }

      rafId = requestAnimationFrame(projectFrame);
    };

    rafId = requestAnimationFrame(projectFrame);
    return () => cancelAnimationFrame(rafId);
  }, [items.length, tilt, roll, distance, speed, reducedMotion]);

  useEffect(() => {
    return () => {
      if (suppressTimerRef.current) window.clearTimeout(suppressTimerRef.current);
    };
  }, []);

  const focusIndex = useCallback(
    (idx) => {
      const n = itemsRef.current.length;
      if (n === 0) return;
      const wrapped = ((idx % n) + n) % n;
      const desired = getSlotTargetAngle(wrapped, n);
      if (reducedMotion) {
        angleRef.current = desired;
        targetAngleRef.current = null;
        focusedIdxRef.current = wrapped;
        setFocusedIndex(wrapped);
        onFocusChangeRef.current?.(itemsRef.current[wrapped], wrapped);
      } else {
        targetAngleRef.current = angleRef.current + normalizeAngleDiff(desired, angleRef.current);
      }
    },
    [getSlotTargetAngle, reducedMotion]
  );

  const stepOrbit = useCallback(
    (delta) => {
      focusIndex(focusedIdxRef.current + delta);
    },
    [focusIndex]
  );

  const handlePointerDown = (e) => {
    if (items.length <= 1 || e.button !== 0) return;
    // Let dedicated inner buttons (like unpin) work without initiating drag
    if (e.target.closest('button[data-shutter-action="true"]')) return;

    dragRef.current = {
      pointerId: e.pointerId,
      active: false,
      startX: e.clientX,
      lastX: e.clientX,
      lastTime: performance.now(),
      velocityAngle: 0,
      didDrag: false,
    };
  };

  const handlePointerMove = (e) => {
    const dr = dragRef.current;
    if (dr.pointerId !== e.pointerId) return;

    const totalDx = e.clientX - dr.startX;
    if (!dr.active) {
      if (Math.abs(totalDx) < 6) return;
      dr.active = true;
      dr.didDrag = true;
      targetAngleRef.current = null;
      stageRef.current?.setPointerCapture?.(e.pointerId);
    }

    const dx = e.clientX - dr.lastX;
    const now = performance.now();
    const dt = Math.max(8, (now - dr.lastTime) / 1000);
    const dAngle = dx * 0.011;
    angleRef.current += dAngle;
    dr.velocityAngle = dr.velocityAngle * 0.55 + (dAngle / dt) * 0.45;
    dr.lastX = e.clientX;
    dr.lastTime = now;
  };

  const handlePointerEnd = (e) => {
    const dr = dragRef.current;
    if (dr.pointerId !== e.pointerId) return;
    dr.pointerId = null;

    if (!dr.active) return;
    dr.active = false;

    if (stageRef.current?.hasPointerCapture?.(e.pointerId)) {
      stageRef.current.releasePointerCapture(e.pointerId);
    }

    suppressClickRef.current = true;
    if (suppressTimerRef.current) window.clearTimeout(suppressTimerRef.current);
    suppressTimerRef.current = window.setTimeout(() => {
      suppressClickRef.current = false;
    }, 130);

    const n = itemsRef.current.length;
    if (n <= 1) return;

    // Project flick momentum onto nearest slot angle
    const projected = angleRef.current + dr.velocityAngle * 0.14;
    const stepRad = (Math.PI * 2) / n;
    const nearestIdx = (((Math.round(-projected / stepRad) % n) + n) % n);
    const snapped = getSlotTargetAngle(nearestIdx, n);
    targetAngleRef.current = angleRef.current + normalizeAngleDiff(snapped, angleRef.current);
  };

  const handleWheel = (e) => {
    if (!wheel || items.length <= 1) return;
    const now = performance.now();
    if (now - wheelCooldownRef.current < 160) return;
    const dominant = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    if (Math.abs(dominant) < 8) return;
    e.preventDefault();
    wheelCooldownRef.current = now;
    stepOrbit(dominant > 0 ? 1 : -1);
  };

  const handleKeyDown = (e) => {
    if (items.length === 0) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      stepOrbit(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      stepOrbit(-1);
    } else if (e.key === ' ') {
      if (controlledPaused === undefined) {
        e.preventDefault();
        setInternalPaused((p) => !p);
      }
    }
  };

  const togglePaused = () => {
    if (controlledPaused === undefined) {
      setInternalPaused((p) => !p);
    }
  };

  if (items.length === 0) return null;

  const focusedItem = items[focusedIndex] || items[0];

  return (
    <div className={`flex flex-col gap-3 ${className}`.trim()}>
      {/* 3D Orbital Stage */}
      <div
        ref={stageRef}
        role="region"
        aria-roledescription="carousel"
        aria-label={ariaLabel}
        tabIndex={0}
        onKeyDown={handleKeyDown}
        onMouseEnter={() => {
          isHoveredRef.current = true;
        }}
        onMouseLeave={() => {
          isHoveredRef.current = false;
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onWheel={handleWheel}
        onClickCapture={(e) => {
          if (suppressClickRef.current) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        style={{ perspective: '920px', touchAction: 'pan-y' }}
        className="relative w-full h-[296px] rounded-[20px] bg-paper/80 border border-line overflow-hidden select-none cursor-grab active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        {/* Subtle vintage orbital drafting guide */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 w-[264px] h-[112px] rounded-full border border-dashed border-line-strong/75"
          style={{ transform: `translate(-50%, -50%) rotate(${roll}deg)` }}
        />

        {items.map((item, idx) => {
          const key = keyExtractor ? keyExtractor(item, idx) : item.id ?? idx;
          const isFocused = idx === focusedIndex;

          return (
            <div
              key={key}
              ref={(el) => {
                slotRefs.current[idx] = el;
              }}
              onClick={() => {
                if (suppressClickRef.current) return;
                if (isFocused) {
                  onSelectFocused?.(item, idx);
                } else {
                  focusIndex(idx);
                }
              }}
              className="absolute left-1/2 top-1/2 will-change-transform cursor-pointer"
              style={{
                transformOrigin: 'center center',
              }}
            >
              {renderCard(item, { isFocused, index: idx })}
            </div>
          );
        })}
      </div>

      {/* Orbit Controls Bar */}
      {items.length > 1 && (
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => stepOrbit(-1)}
            aria-label="Kartu sebelumnya"
            className="min-h-9 px-3 rounded-full bg-card border border-line-strong text-ink font-button text-[12px] font-semibold inline-flex items-center gap-1 hover:border-ink press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <ChevronLeftIcon size={15} />
            <span>Sebelumnya</span>
          </button>

          <button
            type="button"
            onClick={togglePaused}
            aria-pressed={isPaused}
            aria-label={isPaused ? 'Putar orbit' : 'Jeda orbit'}
            className="min-h-9 px-3 rounded-full bg-card border border-line-strong text-ink-soft hover:text-ink hover:border-ink font-meta text-[11px] uppercase tracking-[0.06em] tabular-nums inline-flex items-center gap-1.5 press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {isPaused || reducedMotion ? <PlayIcon size={12} /> : <PauseIcon size={12} />}
            <span>
              {focusedIndex + 1}/{items.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => stepOrbit(1)}
            aria-label="Kartu berikutnya"
            className="min-h-9 px-3 rounded-full bg-card border border-line-strong text-ink font-button text-[12px] font-semibold inline-flex items-center gap-1 hover:border-ink press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <span>Berikutnya</span>
            <ChevronRightIcon size={15} />
          </button>
        </div>
      )}

      {/* Focused Caption Slot */}
      {captions && focusedItem && renderCaption && renderCaption(focusedItem, {
        index: focusedIndex,
        total: items.length,
      })}
    </div>
  );
}
