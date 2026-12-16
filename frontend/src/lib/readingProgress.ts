export interface ReadingProgressInput {
  scrollY: number;
  elementTop: number;
  elementHeight: number;
  viewportHeight: number;
  offsetPx?: number;
}

/**
 * Calculates integer reading progress (0–100) for a Story reading column.
 */
export function calculateReadingProgress({
  scrollY,
  elementTop,
  elementHeight,
  viewportHeight,
  offsetPx = 140,
}: ReadingProgressInput): number {
  if (
    !Number.isFinite(scrollY) ||
    !Number.isFinite(elementTop) ||
    !Number.isFinite(elementHeight) ||
    !Number.isFinite(viewportHeight) ||
    !Number.isFinite(offsetPx) ||
    elementHeight <= 0 ||
    viewportHeight <= 0
  ) {
    return 0;
  }

  const maxScrollable = Math.max(1, elementHeight - viewportHeight * 0.65);
  const raw = (scrollY - elementTop + offsetPx) / maxScrollable;
  const clamped = Math.max(0, Math.min(1, raw));
  return Math.round(clamped * 100);
}
