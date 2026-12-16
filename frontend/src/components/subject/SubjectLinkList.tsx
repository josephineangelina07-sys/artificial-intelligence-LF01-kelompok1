import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { SubjectSummary } from "@/lib/api";
import { buildSubjectUrl } from "@/lib/subject";

/** Subjects whose title matches a search, as links to their pages. */
export function SubjectLinkList({ subjects }: { subjects: SubjectSummary[] }) {
  if (subjects.length === 0) return null;
  return (
    <section aria-labelledby="search-subjects">
      <h2
        id="search-subjects"
        className="mb-2.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-ink-soft"
      >
        Subjek
      </h2>
      <ul className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
        {subjects.map((subject) => (
          <li key={subject.id}>
            <Link
              href={buildSubjectUrl(subject.id)}
              className="group flex min-h-14 items-center justify-between gap-3 rounded-card border border-line bg-card px-4 py-3 shadow-[var(--shadow-card)] transition-colors hover:border-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <div className="min-w-0">
                <p className="truncate font-display text-[17px] font-semibold leading-6 text-ink group-hover:text-accent">
                  {subject.title}
                </p>
                <p className="mt-0.5 font-mono text-[11px] uppercase tracking-[0.06em] text-ink-soft">
                  {subject.storyCount} berita
                </p>
              </div>
              <ChevronRight
                size={18}
                strokeWidth={1.7}
                aria-hidden="true"
                className="shrink-0 text-ink-soft"
              />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
