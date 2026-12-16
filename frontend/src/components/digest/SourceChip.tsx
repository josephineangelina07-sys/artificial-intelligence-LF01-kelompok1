"use client";

interface SourceChipProps {
  name: string;
  href?: string;
  variant?: "default" | "onPastel";
}

export function SourceChip({
  name,
  href,
  variant = "default",
}: SourceChipProps) {
  const surfaceClass =
    variant === "onPastel"
      ? "border border-black/10 bg-white/90 text-ink"
      : "bg-source-bg text-source-text";

  const baseClass = `inline-flex items-center rounded-full px-2.5 py-1 font-mono text-xs font-medium leading-none ${surfaceClass}`;

  if (href) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={`${baseClass} transition-opacity hover:opacity-80`}
      >
        {name}
      </a>
    );
  }

  return <span className={baseClass}>{name}</span>;
}
