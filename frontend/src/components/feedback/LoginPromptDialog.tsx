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
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-[var(--scrim)]"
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
        className="w-full max-w-md bg-card border border-line rounded-card shadow-[var(--shadow-card)] p-6 text-left"
      >
        <div className="flex items-start justify-between gap-4">
          <h2
            id={titleId}
            className="font-display text-xl font-semibold leading-7 text-ink"
          >
            Masuk ke NewsBit
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog masuk"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-ink-soft hover:bg-bubble-agent hover:text-ink transition-colors"
          >
            <X size={20} strokeWidth={1.7} />
          </button>
        </div>

        <p id={descId} className="mt-2 text-[15px] leading-6 text-ink-soft">
          {reason}
        </p>

        {errorMessage ? (
          <p
            role="alert"
            className="mt-3 rounded-[10px] border border-accent/30 bg-accent/10 px-3.5 py-2.5 text-sm text-accent"
          >
            {errorMessage}
          </p>
        ) : null}

        <div className="mt-5 flex flex-col gap-2.5">
          <GoogleAuthButton
            buttonRef={primaryButtonRef}
            loading={submitting}
            onClick={() => void handleGoogleLogin()}
          />

          <Link
            href={buildLoginUrl(nextPath)}
            onClick={onClose}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-card bg-accent px-5 text-[15px] font-semibold text-white shadow-[var(--shadow-cta)] transition-opacity hover:opacity-95"
          >
            <Mail size={18} strokeWidth={1.7} aria-hidden="true" />
            <span>Masuk atau daftar dengan email</span>
          </Link>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-11 w-full items-center justify-center rounded-card border border-line-strong bg-card px-4 text-sm font-semibold text-ink-soft hover:text-ink transition-colors"
          >
            Nanti saja
          </button>
        </div>
      </div>
    </div>
  );
}
