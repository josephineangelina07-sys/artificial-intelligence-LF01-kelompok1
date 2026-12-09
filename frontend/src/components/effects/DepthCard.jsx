import { createContext, useContext, useEffect, useState } from 'react';
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'motion/react';

const DepthCardContext = createContext(null);

const SPRING_CONFIG = { stiffness: 260, damping: 24, mass: 0.6 };

export function DepthLayer({ depth = 0.4, as = 'div', className = '', children }) {
  const ctx = useContext(DepthCardContext);
  const reducedMotion = useReducedMotion();

  // Always call hooks unconditionally in the same order
  const fallbackX = useMotionValue(0);
  const fallbackY = useMotionValue(0);
  const sourceX = ctx ? ctx.springX : fallbackX;
  const sourceY = ctx ? ctx.springY : fallbackY;
  const maxTranslation = ctx ? ctx.maxTranslation : 0;

  const x = useTransform(sourceX, [-0.5, 0.5], [-maxTranslation * depth, maxTranslation * depth]);
  const y = useTransform(sourceY, [-0.5, 0.5], [-maxTranslation * depth, maxTranslation * depth]);

  const PlainTag = as === 'span' ? 'span' : 'div';
  const MotionTag = as === 'span' ? motion.span : motion.div;

  if (!ctx || !ctx.active || reducedMotion) {
    return <PlainTag className={className}>{children}</PlainTag>;
  }

  return (
    <MotionTag style={{ x, y }} className={className}>
      {children}
    </MotionTag>
  );
}

export default function DepthCard({
  children,
  maxRotation = 6,
  maxTranslation = 6,
  perspective = 900,
  disabled = false,
  disableOnMobile = false,
  respectReducedMotion = true,
  className = '',
  cardClassName = '',
}) {
  const systemReducedMotion = useReducedMotion();
  const [isHovered, setIsHovered] = useState(false);
  const [isCoarsePointer, setIsCoarsePointer] = useState(false);

  useEffect(() => {
    if (!disableOnMobile || typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(hover: none), (pointer: coarse)');
    const sync = () => setIsCoarsePointer(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, [disableOnMobile]);

  const isMotionOff =
    disabled ||
    (respectReducedMotion && systemReducedMotion) ||
    (disableOnMobile && isCoarsePointer);

  const normX = useMotionValue(0);
  const normY = useMotionValue(0);

  const springX = useSpring(normX, SPRING_CONFIG);
  const springY = useSpring(normY, SPRING_CONFIG);

  const rotateX = useTransform(springY, [-0.5, 0.5], [maxRotation, -maxRotation]);
  const rotateY = useTransform(springX, [-0.5, 0.5], [-maxRotation, maxRotation]);

  useEffect(() => {
    if (isMotionOff) {
      normX.set(0);
      normY.set(0);
      setIsHovered(false);
    }
  }, [isMotionOff, normX, normY]);

  const handlePointerMove = (e) => {
    if (isMotionOff) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const px = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const py = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    normX.set(px - 0.5);
    normY.set(py - 0.5);
  };

  const handlePointerEnter = (e) => {
    if (isMotionOff) return;
    setIsHovered(true);
    handlePointerMove(e);
  };

  const handlePointerLeave = () => {
    normX.set(0);
    normY.set(0);
    setIsHovered(false);
  };

  return (
    <DepthCardContext.Provider
      value={{
        springX,
        springY,
        maxTranslation,
        active: !isMotionOff,
      }}
    >
      <div
        className={`relative ${className}`.trim()}
        style={isMotionOff ? undefined : { perspective: `${perspective}px` }}
        onPointerEnter={handlePointerEnter}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
      >
        <motion.div
          style={
            isMotionOff
              ? undefined
              : {
                  rotateX,
                  rotateY,
                  boxShadow: isHovered
                    ? '0 10px 24px rgba(42, 36, 32, 0.08), 0 2px 6px rgba(42, 36, 32, 0.05)'
                    : 'var(--shadow-card)',
                }
          }
          transition={{ duration: 0.18, ease: 'easeOut' }}
          className={`relative rounded-[16px] ${cardClassName}`.trim()}
        >
          {children}
        </motion.div>
      </div>
    </DepthCardContext.Provider>
  );
}
