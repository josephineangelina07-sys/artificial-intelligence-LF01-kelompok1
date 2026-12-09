"use client";

interface SourceChipProps {
  name: string;
  href?: string;
}

export function SourceChip({ name, href }: SourceChipProps) {
  const baseClass =
    "inline-flex items-center rounded-source bg-source-bg px-2 py-1 font-mono text-[11px] font-medium uppercase tracking-[0.06em] leading-none text-source-text";

  if (href) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={`${baseClass} transition-opacity hover:opacity-85`}
      >
        {name}
      </a>
    );
  }

  return <span className={baseClass}>{name}</span>;
}
