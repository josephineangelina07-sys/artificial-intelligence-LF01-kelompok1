"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { Mail, X } from "lucide-react";
import { GoogleAuthButton } from "@/components/auth/GoogleAuthButton";
import { buildLoginUrl } from "@/lib/authRedirect";

interface LoginPromptDialogProps {
  open: boolean;
  reason: string;
  nextPath: string;
  onClose: () => void;
  onSignIn: (nextPath?: string) => Promise<{ error: string | null }>;
}

export function LoginPromptDialog(props: LoginPromptDialogProps) {
  if (!props.open) {
    return null;
  }
  return <LoginPromptModal {...props} />;
}

function LoginPromptModal({
  reason,
  nextPath,
  onClose,
  onSignIn,
}: Omit<LoginPromptDialogProps, "open">) {
  const titleId = useId();
  const descId = useId();
  const primaryButtonRef = useRef<HTMLButtonElement | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    primaryButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  async function handleGoogleLogin() {
    setSubmitting(true);
    setErrorMessage(null);
    const result = await onSignIn(nextPath);
    if (result.error) {
      setErrorMessage(result.error);
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-[var(--scrim)] backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        className="animate-surface-in w-full max-w-md rounded-hero bg-card p-6 sm:p-7 text-left shadow-[var(--shadow-popover)]"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-obsidian font-display text-[17px] font-extrabold text-white"
            >
              N
            </span>
            <h2
              id={titleId}
              className="font-display text-[23px] font-extrabold leading-[28px] tracking-[-0.025em] text-ink"
            >
              Masuk ke NewsBit
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog masuk"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-ink-soft transition-colors hover:bg-paper hover:text-ink"
          >
            <X size={20} strokeWidth={1.8} />
          </button>
        </div>

        <p id={descId} className="mt-3 text-[15px] leading-6 text-ink-soft">
          {reason}
        </p>

        {errorMessage ? (
          <p
            role="alert"
            className="mt-3 rounded-[14px] border border-accent/30 bg-accent-soft px-3.5 py-2.5 text-sm font-medium text-accent"
          >
            {errorMessage}
          </p>
        ) : null}

        <div className="mt-6 flex flex-col gap-2.5">
          <GoogleAuthButton
            buttonRef={primaryButtonRef}
            loading={submitting}
            onClick={() => void handleGoogleLogin()}
          />

          <Link
            href={buildLoginUrl(nextPath)}
            onClick={onClose}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-obsidian px-5 text-[15px] font-semibold text-white transition-[background-color,transform] duration-150 hover:bg-obsidian-hover active:scale-[0.985]"
          >
            <Mail size={18} strokeWidth={1.8} aria-hidden="true" />
            <span>Masuk atau daftar dengan email</span>
          </Link>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-11 w-full items-center justify-center rounded-full border border-line-strong bg-card px-4 text-sm font-semibold text-ink-soft transition-colors hover:border-obsidian hover:text-ink"
          >
            Nanti saja
          </button>
        </div>
      </div>
    </div>
  );
}
