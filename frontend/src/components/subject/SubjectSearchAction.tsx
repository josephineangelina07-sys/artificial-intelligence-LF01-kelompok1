"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogIn, Newspaper } from "lucide-react";
import { ApiError, createSubject, type SubjectCreation } from "@/lib/api";
import { useAuth } from "@/components/auth/AuthProvider";
import { broadcastQuota } from "@/lib/quotaSync";
import {
  buildSubjectUrl,
  describeSubjectRequestError,
  formatSubjectCost,
  normalizeSubjectKeyword,
  resolveSubjectCreationBlock,
  validateSubjectKeyword,
} from "@/lib/subject";

const SIGN_IN_REASON =
  "Masuk untuk meminta NewsBit mencari berita terbaru tentang kata kunci ini.";

/**
 * "Cari berita terbaru tentang <keyword>" under thin search results. Creates
 * (or reuses, for free) a Subject and opens its page.
 */
export function SubjectSearchAction({
  keyword,
  creation,
}: {
  keyword: string;
  creation: SubjectCreation;
}) {
  const router = useRouter();
  const { status, me, runWithAuth, openLoginPrompt } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const normalized = normalizeSubjectKeyword(keyword);
  const heading = `Cari berita terbaru tentang “${normalized}”`;

  if (status !== "authenticated") {
    return (
      <div className="rounded-card border border-line bg-card p-5 shadow-[var(--shadow-card)]">
        <h2 className="font-display text-[18px] font-semibold leading-[26px] text-ink">
          {heading}
        </h2>
        <p className="mt-1.5 text-[15px] leading-[23px] text-ink-soft">
          Masuk agar NewsBit mengumpulkan berita 48 jam terakhir dari CNN
          Indonesia, Detik, dan ANTARA. Hasilnya bisa dibaca semua pembaca.
        </p>
        <button
          type="button"
          onClick={() => openLoginPrompt(SIGN_IN_REASON)}
          className="mt-4 inline-flex h-11 items-center justify-center gap-2 rounded-full border border-line-strong bg-paper px-4 text-sm font-semibold text-ink transition-colors hover:border-ink"
        >
          <LogIn size={16} strokeWidth={1.7} aria-hidden="true" />
          <span>Masuk untuk mencari</span>
        </button>
      </div>
    );
  }

  const quota = creation.quota ?? me?.quota ?? null;
  const block =
    validateSubjectKeyword(keyword) ??
    (quota
      ? resolveSubjectCreationBlock({
          available: creation.available,
          quota,
          quotaCost: creation.quotaCost,
        })
      : null);
  const costLine = quota
    ? formatSubjectCost(creation.quotaCost, quota)
    : `Biaya ${creation.quotaCost} kuota`;

  async function handleCreate() {
    setSubmitting(true);
    setError(null);
    try {
      const res = await runWithAuth(
        (token) => createSubject(normalized, token),
        { promptReason: SIGN_IN_REASON },
      );
      if (!res) {
        setSubmitting(false);
        return;
      }
      broadcastQuota(res.quota);
      // 200 (existing Subject, free) and 202 (new Subject) both open its page.
      router.push(buildSubjectUrl(res.subject.id));
    } catch (err: unknown) {
      setError(
        err instanceof ApiError
          ? describeSubjectRequestError(err)
          : "Permintaan gagal dikirim. Silakan coba lagi.",
      );
      setSubmitting(false);
    }
  }

  return (
    <div className="rounded-card border border-line bg-card p-5 shadow-[var(--shadow-card)]">
      <p className="text-[15px] leading-[23px] text-ink-soft">
        Belum banyak berita yang cocok. NewsBit bisa mengumpulkan berita 48 jam
        terakhir dari CNN Indonesia, Detik, dan ANTARA. Hasilnya bisa dibaca
        semua pembaca, tanpa menyebut namamu.
      </p>
      <button
        type="button"
        onClick={() => void handleCreate()}
        disabled={submitting || block !== null}
        aria-describedby="subject-action-cost"
        className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-card bg-accent px-5 py-2.5 text-left text-[15px] font-semibold text-white shadow-[var(--shadow-cta)] transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
      >
        <Newspaper
          size={18}
          strokeWidth={1.7}
          aria-hidden="true"
          className="shrink-0"
        />
        <span className="min-w-0 break-words">
          {submitting ? "Memeriksa kata kunci…" : heading}
        </span>
      </button>
      <p
        id="subject-action-cost"
        className="mt-2 text-[13px] leading-5 text-ink-soft"
      >
        {block ?? costLine}
      </p>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-accent">
          {error}
        </p>
      ) : null}
    </div>
  );
}
