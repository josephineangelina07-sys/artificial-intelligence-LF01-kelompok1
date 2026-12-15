"use client";

import Link from "next/link";
import { AlertCircle, RotateCw } from "lucide-react";

interface SkeletonCardProps {
  variant?: "featured" | "default" | "compact" | "lead" | "brief" | "grid";
}

export function SkeletonCard({ variant = "default" }: SkeletonCardProps) {
  if (variant === "lead") {
    return (
      <div
        aria-hidden="true"
        className="animate-pulse overflow-hidden rounded-card border border-line bg-card shadow-[var(--shadow-card)]"
      >
        <div className="aspect-[16/9] w-full bg-line/75" />
        <div className="p-5">
          <div className="h-3 w-24 rounded bg-line/80" />
          <div className="mt-3 h-7 w-11/12 rounded bg-line/90" />
          <div className="mt-2 h-6 w-3/4 rounded bg-line/80" />
          <div className="mt-3 h-4 w-full rounded bg-line/70" />
          <div className="mt-4 flex gap-2 border-t border-line pt-3">
            <div className="h-5 w-20 rounded-source bg-line/75" />
            <div className="h-5 w-16 rounded-source bg-line/75" />
          </div>
        </div>
      </div>
    );
  }

  if (variant === "brief") {
    return (
      <div
        aria-hidden="true"
        className="flex animate-pulse items-stretch gap-3 rounded-card border border-line bg-card p-3 shadow-[var(--shadow-card)]"
      >
        <div className="h-[78px] w-[88px] shrink-0 rounded-[8px] bg-line/75 lg:h-[84px] lg:w-[104px]" />
        <div className="flex flex-1 flex-col justify-between py-0.5">
          <div className="h-3 w-16 rounded bg-line/80" />
          <div className="h-4 w-11/12 rounded bg-line/90" />
          <div className="h-3 w-24 rounded bg-line/70" />
        </div>
      </div>
    );
  }

  if (variant === "grid") {
    return (
      <div
        aria-hidden="true"
        className="animate-pulse overflow-hidden rounded-card border border-line bg-card shadow-[var(--shadow-card)]"
      >
        <div className="aspect-[16/10] w-full bg-line/75" />
        <div className="p-3.5">
          <div className="h-3 w-20 rounded bg-line/80" />
          <div className="mt-2.5 h-5 w-11/12 rounded bg-line/90" />
          <div className="mt-2 h-4 w-full rounded bg-line/70" />
        </div>
      </div>
    );
  }

  const paddingClass =
    variant === "featured"
      ? "p-[18px]"
      : variant === "compact"
        ? "p-3.5"
        : "p-4";

  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-card border border-line bg-card shadow-[var(--shadow-card)] ${paddingClass}`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="h-3 w-20 rounded bg-line/80" />
        <div className="h-6 w-6 rounded bg-line/60" />
      </div>
      <div
        className={`mt-3 rounded bg-line/90 ${
          variant === "featured" ? "h-7 w-11/12" : "h-5 w-4/5"
        }`}
      />
      <div className="mt-2 h-5 w-3/5 rounded bg-line/80" />
      {variant !== "compact" ? (
        <div className="mt-3 space-y-2">
          <div className="h-3.5 w-full rounded bg-line/70" />
          <div className="h-3.5 w-5/6 rounded bg-line/70" />
        </div>
      ) : null}
      <div className="mt-4 flex items-center justify-between gap-2">
        <div className="flex gap-2">
          <div className="h-5 w-20 rounded-source bg-line/75" />
          <div className="h-5 w-16 rounded-source bg-line/75" />
        </div>
        <div className="h-3 w-14 rounded bg-line/60" />
      </div>
    </div>
  );
}

interface ErrorBannerProps {
  message: string;
  onRetry?: () => void;
}

export function ErrorBanner({ message, onRetry }: ErrorBannerProps) {
  return (
    <div
      role="alert"
      className="flex flex-col gap-3 rounded-card border border-accent/35 bg-card p-4 shadow-[var(--shadow-card)] sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-2.5 text-sm text-ink">
        <AlertCircle
          size={18}
          strokeWidth={1.7}
          className="mt-0.5 shrink-0 text-accent"
          aria-hidden="true"
        />
        <p className="leading-5">{message}</p>
      </div>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-full border border-line-strong bg-paper px-4 text-sm font-semibold text-ink hover:border-ink transition-colors"
        >
          <RotateCw size={15} strokeWidth={1.7} aria-hidden="true" />
          <span>Coba lagi</span>
        </button>
      ) : null}
    </div>
  );
}

interface EmptyStateProps {
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  actionHref?: string;
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
  actionHref,
}: EmptyStateProps) {
  return (
    <div className="rounded-card border border-line bg-card p-6 text-left shadow-[var(--shadow-card)]">
      <h2 className="font-display text-lg font-semibold leading-6 text-ink">
        {title}
      </h2>
      {description ? (
        <p className="mt-1.5 text-[15px] leading-6 text-ink-soft">
          {description}
        </p>
      ) : null}
      {actionLabel && actionHref ? (
        <Link
          href={actionHref}
          className="mt-4 inline-flex h-10 items-center justify-center rounded-full border border-line-strong bg-paper px-4 text-sm font-semibold text-ink hover:border-ink transition-colors"
        >
          {actionLabel}
        </Link>
      ) : actionLabel && onAction ? (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 inline-flex h-10 items-center justify-center rounded-full border border-line-strong bg-paper px-4 text-sm font-semibold text-ink hover:border-ink transition-colors"
        >
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}
