import { motion, useReducedMotion } from 'motion/react';

/**
 * Circular quota/usage ring indicator with percentage remaining label.
 */
export default function QuotaRing({
  remaining,
  max,
  label,
  unit = 'kuota',
  size = 18,
  strokeWidth = 2.5,
  compact = false,
  className = '',
}) {
  const reducedMotion = useReducedMotion();

  const safeMax = Math.max(1, max);
  const clampedRemaining = Math.min(safeMax, Math.max(0, remaining));
  const percent = Math.round((clampedRemaining / safeMax) * 100);

  const center = size / 2;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - percent / 100);

  const progressStroke = percent > 25 ? 'var(--source-text)' : 'var(--accent)';
  const percentTextClass = percent === 0 ? 'text-accent' : 'text-ink-soft';
  const textSizeClass = compact
    ? 'text-[12px] leading-[16px]'
    : 'text-[13px] leading-[18px]';
  const titleText = `${clampedRemaining}/${safeMax} ${unit} hari ini`;
  const ariaLabel = `Sisa kuota ${unit}: ${clampedRemaining} dari ${safeMax} (${percent}% tersisa)`;

  const ringNode = (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      aria-label={ariaLabel}
      className="shrink-0 overflow-visible"
    >
      <circle
        cx={center}
        cy={center}
        r={radius}
        fill="none"
        stroke="var(--line-strong)"
        strokeWidth={strokeWidth}
      />
      <motion.circle
        cx={center}
        cy={center}
        r={radius}
        fill="none"
        stroke={progressStroke}
        strokeWidth={strokeWidth}
        strokeLinecap="butt"
        strokeDasharray={circumference}
        initial={false}
        animate={{ strokeDashoffset: dashOffset }}
        transition={
          reducedMotion
            ? { duration: 0.01 }
            : { duration: 0.35, ease: [0.22, 1, 0.36, 1] }
        }
        transform={`rotate(-90 ${center} ${center})`}
      />
    </svg>
  );

  const statusGroup = (
    <span className="inline-flex items-center gap-2 shrink-0">
      <span className={`font-body font-medium tabular-nums ${textSizeClass} ${percentTextClass}`}>
        {percent}% tersisa
      </span>
      {ringNode}
    </span>
  );

  if (compact) {
    return (
      <div
        title={titleText}
        className={`inline-flex items-center gap-1.5 flex-wrap ${className}`.trim()}
      >
        {label && (
          <span className={`font-body ${textSizeClass} text-ink-soft`}>
            {label} ·
          </span>
        )}
        {statusGroup}
      </div>
    );
  }

  return (
    <div
      title={titleText}
      className={`flex items-center gap-2 ${label ? 'justify-between' : 'justify-end'} ${className}`.trim()}
    >
      {label && (
        <span className="font-body text-[13px] leading-[18px] text-ink-soft">
          {label}
        </span>
      )}
      {statusGroup}
    </div>
  );
}
