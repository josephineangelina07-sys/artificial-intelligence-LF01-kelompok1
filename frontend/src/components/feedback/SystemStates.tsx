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
        className="animate-pulse overflow-hidden rounded-hero border border-line bg-card"
      >
        <div className="p-3.5 pb-0">
          <div className="aspect-[16/9] w-full rounded-[20px] bg-line/75" />
        </div>
        <div className="p-6 pt-5">
          <div className="h-6 w-28 rounded-full bg-line/80" />
          <div className="mt-3.5 h-8 w-11/12 rounded-lg bg-line/90" />
          <div className="mt-2 h-7 w-3/4 rounded-lg bg-line/80" />
          <div className="mt-3.5 h-4 w-full rounded bg-line/70" />
          <div className="mt-2 h-4 w-5/6 rounded bg-line/65" />
          <div className="mt-5 flex items-center justify-between gap-2 border-t border-line pt-4">
            <div className="flex gap-2">
              <div className="h-6 w-24 rounded-full bg-line/75" />
              <div className="h-6 w-16 rounded-full bg-line/75" />
            </div>
            <div className="h-10 w-28 rounded-full bg-line/80" />
          </div>
        </div>
      </div>
    );
  }

  if (variant === "brief") {
    return (
      <div
        aria-hidden="true"
        className="flex animate-pulse items-stretch gap-3.5 rounded-[20px] border border-line bg-card p-4"
      >
        <div className="h-[82px] w-[90px] shrink-0 rounded-[14px] bg-line/75 lg:h-[92px] lg:w-[108px]" />
        <div className="flex flex-1 flex-col justify-between py-0.5">
          <div className="h-5 w-20 rounded-full bg-line/80" />
          <div className="h-4 w-11/12 rounded bg-line/90" />
          <div className="h-3.5 w-28 rounded bg-line/70" />
        </div>
      </div>
    );
  }

  if (variant === "grid") {
    return (
      <div
        aria-hidden="true"
        className="animate-pulse overflow-hidden rounded-card border border-line bg-card"
      >
        <div className="p-3 pb-0">
          <div className="aspect-[16/10] w-full rounded-[16px] bg-line/75" />
        </div>
        <div className="p-5 pt-4">
          <div className="h-5 w-24 rounded-full bg-line/80" />
          <div className="mt-3 h-5 w-11/12 rounded bg-line/90" />
          <div className="mt-2 h-4 w-full rounded bg-line/70" />
        </div>
      </div>
    );
  }

  const paddingClass =
    variant === "featured" ? "p-5" : variant === "compact" ? "p-4" : "p-5";

  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-card border border-line bg-card ${paddingClass}`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="h-5 w-24 rounded-full bg-line/80" />
        <div className="h-8 w-8 rounded-full bg-line/60" />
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
          <div className="h-6 w-20 rounded-source bg-line/75" />
          <div className="h-6 w-16 rounded-source bg-line/75" />
        </div>
        <div className="h-3.5 w-14 rounded bg-line/60" />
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
      className="flex flex-col gap-3 rounded-card border border-accent/35 bg-card p-4.5 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-3 text-sm text-ink">
        <span
          aria-hidden="true"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent"
        >
          <AlertCircle size={17} strokeWidth={1.9} />
        </span>
        <p className="pt-1 leading-5 font-medium">{message}</p>
      </div>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-full bg-obsidian px-4.5 text-sm font-semibold text-white transition-[background-color,transform] duration-150 hover:bg-obsidian-hover active:scale-[0.98]"
        >
          <RotateCw size={15} strokeWidth={1.8} aria-hidden="true" />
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
    <div className="rounded-card border border-line bg-card p-6 sm:p-8 text-left">
      <h2 className="font-display text-[22px] font-bold leading-[28px] tracking-[-0.02em] text-ink">
        {title}
      </h2>
      {description ? (
        <p className="mt-2 max-w-[54ch] text-[15px] leading-6 text-ink-soft">
          {description}
        </p>
      ) : null}
      {actionLabel && actionHref ? (
        <Link
          href={actionHref}
          className="mt-5 inline-flex h-11 items-center justify-center rounded-full bg-obsidian px-5 text-sm font-semibold text-white transition-[background-color,transform] duration-150 hover:bg-obsidian-hover active:scale-[0.98]"
        >
          {actionLabel}
        </Link>
      ) : actionLabel && onAction ? (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 inline-flex h-11 items-center justify-center rounded-full bg-obsidian px-5 text-sm font-semibold text-white transition-[background-color,transform] duration-150 hover:bg-obsidian-hover active:scale-[0.98]"
        >
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}
