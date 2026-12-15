"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ExternalLink } from "lucide-react";
import {
  ApiError,
  getCustomFactCheck,
  type CustomFactCheckDetail,
} from "@/lib/api";
import { useAuth } from "@/components/auth/AuthProvider";
import { formatCustomDigestExpiry } from "@/lib/customDigest";
import {
  describeCheckedItem,
  describeCustomFactCheckFailure,
  isCustomFactCheckInProgress,
  STANDALONE_FACT_CHECK_POLL_INTERVAL_MS,
} from "@/lib/standaloneFactCheck";
import { formatWibShortDate, formatWibTime, getTodayWibDate } from "@/lib/wib";
import {
  EmptyState,
  ErrorBanner,
  SkeletonCard,
} from "@/components/feedback/SystemStates";
import { AssessmentBadge } from "@/components/story/AssessmentBadge";
import { EvidenceChips } from "@/components/story/EvidenceChips";
import { StandaloneFactCheckStatusPill } from "./StandaloneFactCheckStatusPill";

const LIST_PATH = "/cek-fakta";
/** The server sends this many characters of the checked text. */
const EXCERPT_CHARS = 280;

const SECTION_LABEL =
  "font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-ink-soft";

export function StandaloneFactCheckDetailClient({ id }: { id: string }) {
  const { status, accessToken } = useAuth();
  const [check, setCheck] = useState<CustomFactCheckDetail | null>(null);
  // When the check was last read, so the expiry countdown uses a stable time.
  const [readAt, setReadAt] = useState(0);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const load = useCallback(async () => {
    if (!accessToken) return;
    try {
      setCheck(await getCustomFactCheck(id, accessToken));
      setReadAt(Date.now());
      setError(null);
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 404) {
        setNotFound(true);
        return;
      }
      setError(
        err instanceof Error && err.message
          ? err.message
          : "Gagal memuat hasil Cek Fakta.",
      );
    }
  }, [accessToken, id]);

  useEffect(() => {
    if (status !== "authenticated") return;
    // Deferred so no state is set synchronously inside the effect.
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [status, load, retryCount]);

  const inProgress = check ? isCustomFactCheckInProgress(check.status) : false;
  useEffect(() => {
    if (!inProgress) return;
    const timer = setInterval(
      () => void load(),
      STANDALONE_FACT_CHECK_POLL_INTERVAL_MS,
    );
    return () => clearInterval(timer);
  }, [inProgress, load]);

  return (
    <div className="px-5 pt-5 lg:px-6 lg:pt-8">
      <Link
        href={LIST_PATH}
        className="inline-flex min-h-11 items-center gap-1 text-[13px] font-semibold text-ink-soft hover:text-ink"
      >
        <ChevronLeft size={16} strokeWidth={1.8} aria-hidden="true" />
        Cek Fakta
      </Link>

      {status === "guest" || notFound ? (
        <div className="mt-4">
          <EmptyState
            title="Hasil tidak ditemukan"
            description="Mungkin sudah kedaluwarsa, atau milik akun lain."
            actionLabel="Kembali ke Cek Fakta"
            actionHref={LIST_PATH}
          />
        </div>
      ) : !check ? (
        error ? (
          <div className="mt-4">
            <ErrorBanner
              message={error}
              onRetry={() => setRetryCount((c) => c + 1)}
            />
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3">
            <SkeletonCard variant="compact" />
            <SkeletonCard variant="compact" />
          </div>
        )
      ) : (
        <>
          <h1 className="mt-3 font-display text-[28px] font-bold leading-[36px] tracking-[-0.02em] text-ink [overflow-wrap:anywhere]">
            {describeCheckedItem(check)}
          </h1>
          <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.06em] text-ink-soft">
            {formatWibShortDate(getTodayWibDate(new Date(check.createdAt)))} ·{" "}
            {formatWibTime(check.createdAt)} · hanya terlihat olehmu
            {check.status === "FAILED" ? null : (
              <>
                {" "}
                · {formatCustomDigestExpiry(check.expiresAt, new Date(readAt))}
              </>
            )}
          </p>

          {check.inputKind === "URL" && check.sourceUrl ? (
            <p className="mt-3 text-[14px] leading-6 text-ink-soft [overflow-wrap:anywhere]">
              Tautan yang dicek:{" "}
              <a
                href={check.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-ink underline underline-offset-2 hover:text-accent"
              >
                {check.sourceUrl}
                <ExternalLink size={13} strokeWidth={1.7} aria-hidden="true" />
                <span className="sr-only">(buka di tab baru)</span>
              </a>
            </p>
          ) : null}

          <section className="mt-5" aria-live="polite">
            {inProgress ? (
              <div className="rounded-card border border-line bg-card p-5 shadow-[var(--shadow-card)]">
                <StandaloneFactCheckStatusPill check={check} />
                <p className="mt-3 text-[15px] leading-[23px] text-ink-soft">
                  NewsBit sedang membaca dan mencari sumber independen. Ini
                  memakan waktu sekitar satu menit. Halaman ini diperbarui
                  otomatis; kamu boleh meninggalkannya.
                </p>
              </div>
            ) : check.status === "FAILED" ? (
              <EmptyState
                title="Pengecekan gagal"
                description={describeCustomFactCheckFailure(check)}
                actionLabel="Kembali ke Cek Fakta"
                actionHref={LIST_PATH}
              />
            ) : check.assessment ? (
              <article className="rounded-card border border-line bg-card p-5 shadow-[var(--shadow-card)]">
                <AssessmentBadge
                  summary={{
                    assessment: check.assessment,
                    confidence: check.confidence,
                  }}
                />
                {check.claim ? (
                  <>
                    <h2 className={`mt-4 ${SECTION_LABEL}`}>
                      Klaim yang dicek
                    </h2>
                    <p className="mt-1 text-[16px] font-semibold leading-6 text-ink">
                      {check.claim}
                    </p>
                  </>
                ) : null}
                {check.explanation ? (
                  <p className="mt-3 max-w-[66ch] text-[15.5px] leading-[26px] text-ink/85">
                    {check.explanation}
                  </p>
                ) : null}

                {check.evidence.length > 0 ? (
                  <div className="mt-5">
                    <h2 className={SECTION_LABEL}>Bukti dari web</h2>
                    <ul className="mt-2 grid gap-2.5 sm:grid-cols-2">
                      {check.evidence.map((item) => (
                        <li key={item.url}>
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="group flex h-full items-start justify-between gap-2 rounded-[10px] border border-line bg-paper px-3.5 py-3 transition-colors hover:border-line-strong"
                          >
                            <span className="min-w-0">
                              <span className="line-clamp-2 text-[14px] font-semibold leading-5 text-ink group-hover:underline">
                                {item.title}
                              </span>
                              <span className="mt-1 block truncate text-[12.5px] text-ink-soft">
                                {item.siteName}
                              </span>
                              <EvidenceChips item={item} />
                            </span>
                            <ExternalLink
                              size={14}
                              strokeWidth={1.7}
                              className="mt-1 shrink-0 text-ink-soft"
                              aria-hidden="true"
                            />
                            <span className="sr-only">(buka di tab baru)</span>
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                <p className="mt-5 text-[13px] leading-5 text-ink-soft">
                  Penilaian ini menunjukkan apa kata sumber independen di web,
                  bukan putusan benar atau salah.
                  {check.inputKind === "URL"
                    ? " Situs dari tautan yang kamu cek tidak dihitung sebagai bukti."
                    : ""}
                </p>
              </article>
            ) : (
              <EmptyState
                title="Hasil belum lengkap"
                description="Muat ulang halaman ini sebentar lagi."
                actionLabel="Kembali ke Cek Fakta"
                actionHref={LIST_PATH}
              />
            )}
          </section>

          {check.excerpt && check.status === "COMPLETED" ? (
            <section className="mt-5" aria-labelledby="checked-excerpt">
              <h2 id="checked-excerpt" className={SECTION_LABEL}>
                {check.inputKind === "URL"
                  ? "Cuplikan halaman"
                  : "Teks yang dicek"}
              </h2>
              <p className="mt-1.5 whitespace-pre-line rounded-[10px] border border-line bg-paper p-3.5 text-[14px] leading-6 text-ink-soft [overflow-wrap:anywhere]">
                {check.excerpt}
                {check.excerpt.length >= EXCERPT_CHARS ? "…" : ""}
              </p>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
