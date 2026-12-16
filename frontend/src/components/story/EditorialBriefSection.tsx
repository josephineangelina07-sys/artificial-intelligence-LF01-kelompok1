"use client";

import type { ResolvedStoryBrief } from "@/lib/storyBrief";

interface EditorialBriefSectionProps {
  brief: ResolvedStoryBrief;
  hasTopDivider?: boolean;
}

export function EditorialBriefSection({
  brief,
  hasTopDivider = false,
}: EditorialBriefSectionProps) {
  if (brief.highlights.length === 0 && !brief.whyItMatters) {
    return null;
  }

  return (
    <section
      aria-labelledby="brief-heading"
      className={hasTopDivider ? "mt-7 border-t border-line pt-7" : ""}
    >
      <h2
        id="brief-heading"
        className="font-display text-[24px] font-extrabold leading-[1.2] tracking-[-0.025em] text-ink lg:text-[26px]"
      >
        Yang Perlu Kamu Tahu
      </h2>

      {brief.highlights.length > 0 ? (
        <div className="mt-5 divide-y divide-line">
          {brief.highlights.map((item, idx) => (
            <div key={idx} className="py-4.5 first:pt-1 last:pb-0">
              {item.heading ? (
                <h3 className="font-display text-[17.5px] font-bold leading-[1.32] tracking-[-0.015em] text-ink">
                  {item.heading}
                </h3>
              ) : null}
              <p
                className={`${
                  item.heading ? "mt-2" : ""
                } max-w-[66ch] text-pretty text-[15.5px] leading-[1.68] text-ink/90 lg:text-[16px] lg:leading-[1.7]`}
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
          className="mt-7 rounded-[22px] border border-line bg-paper p-5 sm:p-6 lg:p-7"
        >
          <h3
            id="why-it-matters-heading"
            className="font-display text-[20px] font-extrabold leading-[1.25] tracking-[-0.02em] text-ink"
          >
            Kenapa ini penting
          </h3>
          <p className="mt-2.5 max-w-[66ch] text-pretty text-[15.5px] leading-[1.68] text-ink/90 lg:text-[16px] lg:leading-[1.7]">
            {brief.whyItMatters}
          </p>
        </aside>
      ) : null}
    </section>
  );
}
