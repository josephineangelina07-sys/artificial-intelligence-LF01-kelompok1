"use client";

import { useEffect, useState, type RefObject } from "react";
import { calculateReadingProgress } from "@/lib/readingProgress";

interface ReadingRulerProps {
  targetRef: RefObject<HTMLElement | null>;
}

const TICK_INDICES = Array.from({ length: 11 }, (_, idx) => idx);

export function ReadingRuler({ targetRef }: ReadingRulerProps) {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    let rafId = 0;

    const updateProgress = () => {
      rafId = 0;
      const el = targetRef.current;
      if (!el) return;

      const rect = el.getBoundingClientRect();
      const scrollTop = window.scrollY;
      const elementTop = rect.top + scrollTop;
      setProgress(
        calculateReadingProgress({
          scrollY: scrollTop,
          elementTop,
          elementHeight: el.offsetHeight,
          viewportHeight: window.innerHeight,
        }),
      );
    };

    const scheduleUpdate = () => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(updateProgress);
    };

    scheduleUpdate();
    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate, { passive: true });

    return () => {
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
      }
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
    };
  }, [targetRef]);

  return (
    <div
      aria-hidden="true"
      className="hidden xl:flex sticky top-[146px] h-64 flex-col items-center justify-between py-1 select-none"
    >
      <div className="relative flex h-52 w-6 items-center justify-center">
        <div className="absolute inset-y-0 left-1/2 w-[2px] -translate-x-1/2 rounded-full bg-line-strong/80" />
        <div
          className="absolute top-0 left-1/2 w-[2.5px] -translate-x-1/2 rounded-full bg-accent transition-[height] duration-100"
          style={{ height: `${progress}%` }}
        />

        <div className="relative flex h-full w-full flex-col justify-between">
          {TICK_INDICES.map((idx) => {
            const tickPercent = idx * 10;
            const isPassed = progress >= tickPercent && progress > 0;
            const isMajor = idx % 5 === 0;
            return (
              <span
                key={idx}
                className={`block self-end rounded-full transition-colors duration-150 ${
                  isMajor ? "h-[2px] w-3" : "h-px w-1.5"
                } ${isPassed ? "bg-accent" : "bg-line-strong"}`}
              />
            );
          })}
        </div>

        <span
          className="absolute left-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-accent ring-4 ring-accent-soft transition-[top] duration-100"
          style={{ top: `${progress}%` }}
        />
      </div>

      <span
        className={`font-mono text-xs font-semibold transition-colors duration-150 ${
          progress > 0 ? "text-accent" : "text-ink-soft"
        }`}
      >
        {progress}%
      </span>
    </div>
  );
}
