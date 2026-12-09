"use client";

import type { ResolvedStoryBrief } from "@/lib/storyBrief";

interface EditorialBriefSectionProps {
  brief: ResolvedStoryBrief;
}

export function EditorialBriefSection({ brief }: EditorialBriefSectionProps) {
  if (brief.highlights.length === 0 && !brief.whyItMatters) {
    return null;
  }

  return (
    <section
      aria-labelledby="brief-heading"
      className="mt-8 border-t border-line pt-7"
    >
      <h2
        id="brief-heading"
        className="font-display text-[22px] font-semibold leading-[30px] tracking-[-0.015em] text-ink"
      >
        Yang Perlu Kamu Tahu
      </h2>

      {brief.highlights.length > 0 ? (
        <div className="mt-4 divide-y divide-line/80">
          {brief.highlights.map((item, idx) => (
            <div key={idx} className="py-4 first:pt-1 last:pb-0">
              {item.heading ? (
                <h3 className="font-sans text-[16px] font-semibold leading-[24px] tracking-[-0.01em] text-ink">
                  {item.heading}
                </h3>
              ) : null}
              <p
                className={`${
                  item.heading ? "mt-1.5" : ""
                } max-w-[66ch] text-[15.5px] leading-[26px] text-ink/85`}
              >
                {item.body}
              </p>
            </div>
          ))}
        </div>
      ) : null}

      {brief.whyItMatters ? (
        <aside
          aria-labelledby="why-it-matters-heading"
          className="mt-6 rounded-card border border-line bg-card p-5"
        >
          <h3
            id="why-it-matters-heading"
            className="font-display text-[18px] font-semibold leading-[25px] text-ink"
          >
            Kenapa ini penting
          </h3>
          <p className="mt-2 max-w-[65ch] text-[15.5px] leading-[26px] text-ink/90">
            {brief.whyItMatters}
          </p>
        </aside>
      ) : null}
    </section>
  );
}
