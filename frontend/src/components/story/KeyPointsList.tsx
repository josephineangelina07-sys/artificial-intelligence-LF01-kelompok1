"use client";

interface KeyPointsListProps {
  keyPoints: string[];
}

export function KeyPointsList({ keyPoints }: KeyPointsListProps) {
  if (keyPoints.length === 0) {
    return null;
  }

  return (
    <section aria-labelledby="key-points-heading" className="mt-7">
      <h2
        id="key-points-heading"
        className="font-display text-[20px] font-semibold leading-[28px] text-ink"
      >
        Poin Inti
      </h2>
      <ul className="mt-3 space-y-2.5">
        {keyPoints.map((point, idx) => (
          <li key={idx} className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-accent"
            />
            <span className="text-[15px] leading-[24px] text-ink">{point}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
