import { createContext, useContext, useEffect, useMemo, useRef } from 'react';
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  useVelocity,
} from 'motion/react';

const ScrollBendContext = createContext(null);

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

export function ScrollBendItem({
  children,
  index = 0,
  disabled = false,
  className = '',
}) {
  const ctx = useContext(ScrollBendContext);
  const reducedMotion = useReducedMotion();

  const fallbackBend = useMotionValue(0);
  const smoothBend = ctx ? ctx.smoothBend : fallbackBend;
  const bend = ctx ? ctx.bend : 0;
  const lensRadius = ctx ? ctx.lensRadius : 1;

  const lagFactor = 0.72 + (index % 4) * 0.12;
  const lensScale = Math.max(0.5, lensRadius);

  const rotateX = useTransform(smoothBend, [-1, 1], [3.2 * bend, -3.2 * bend]);
  const scaleY = useTransform(
    smoothBend,
    [-1, 0, 1],
    [1 + (0.014 * bend) / lensScale, 1, 1 + (0.014 * bend) / lensScale]
  );
  const scaleX = useTransform(
    smoothBend,
    [-1, 0, 1],
    [1 - (0.006 * bend) / lensScale, 1, 1 - (0.006 * bend) / lensScale]
  );
  const y = useTransform(
    smoothBend,
    [-1, 1],
    [-5.5 * bend * lagFactor, 5.5 * bend * lagFactor]
  );

  if (!ctx || !ctx.active || disabled || reducedMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <div style={{ perspective: '1200px' }} className={className}>
      <motion.div
        style={{
          rotateX,
          scaleY,
          scaleX,
          y,
          transformOrigin: 'center center',
        }}
      >
        {children}
      </motion.div>
    </div>
  );
}

export default function ScrollBend({
  children,
  bend = 0.3,
  lensRadius = 1.15,
  response = 0.26,
  wobble = 0.08,
  wheelImpulse = 0.14,
  containerRef,
  disabled = false,
  className = '',
}) {
  const reducedMotion = useReducedMotion();
  const active = !disabled && !reducedMotion && bend !== 0;

  const { scrollY } = useScroll(containerRef ? { container: containerRef } : undefined);
  const scrollVelocity = useVelocity(scrollY);
  const bendDrive = useMotionValue(0);
  const settleTimerRef = useRef(null);

  const springConfig = useMemo(() => {
    const safeResponse = Math.max(0.12, response);
    const safeWobble = clamp(wobble, 0, 1);
    return {
      stiffness: Math.round(75 / safeResponse),
      damping: Math.round(34 - safeWobble * 12),
      mass: 0.7,
    };
  }, [response, wobble]);

  const smoothBend = useSpring(bendDrive, springConfig);

  useEffect(() => {
    if (!active) {
      bendDrive.set(0);
      return undefined;
    }

    const scheduleSettle = () => {
      if (settleTimerRef.current) window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = window.setTimeout(() => {
        bendDrive.set(0);
      }, 120);
    };

    const unsubscribe = scrollVelocity.on('change', (vel) => {
      const normalized = clamp(vel / 2600, -1, 1);
      bendDrive.set(normalized);
      scheduleSettle();
    });

    const wheelTarget = containerRef?.current || window;
    const handleWheel = (e) => {
      if (e.defaultPrevented || !wheelImpulse || Math.abs(e.deltaY) < 2) return;

      const scroller = containerRef?.current;
      let scrollTop = 0;
      let maxScroll = 0;
      if (scroller) {
        scrollTop = scroller.scrollTop;
        maxScroll = scroller.scrollHeight - scroller.clientHeight;
      } else {
        const doc = document.documentElement;
        scrollTop = window.scrollY || doc.scrollTop || 0;
        maxScroll = doc.scrollHeight - window.innerHeight;
      }

      if (maxScroll <= 1) return;
      if (e.deltaY < 0 && scrollTop <= 0) return;
      if (e.deltaY > 0 && scrollTop >= maxScroll - 1) return;

      const impulse = clamp((e.deltaY / 260) * wheelImpulse, -0.45, 0.45);
      const next = clamp(bendDrive.get() * 0.45 + impulse, -1, 1);
      bendDrive.set(next);
      scheduleSettle();
    };

    wheelTarget.addEventListener('wheel', handleWheel, { passive: true });

    return () => {
      unsubscribe();
      wheelTarget.removeEventListener('wheel', handleWheel);
      if (settleTimerRef.current) window.clearTimeout(settleTimerRef.current);
    };
  }, [active, scrollVelocity, bendDrive, containerRef, wheelImpulse]);

  const contextValue = useMemo(
    () => ({
      smoothBend,
      bend,
      lensRadius,
      active,
    }),
    [smoothBend, bend, lensRadius, active]
  );

  return (
    <ScrollBendContext.Provider value={contextValue}>
      {className ? <div className={className}>{children}</div> : children}
    </ScrollBendContext.Provider>
  );
}
