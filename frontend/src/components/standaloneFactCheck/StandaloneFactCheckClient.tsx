"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { ChevronRight, Mail } from "lucide-react";
import {
  ApiError,
  getCustomFactChecks,
  requestCustomFactCheck,
  type CustomFactCheckList,
} from "@/lib/api";
import { useAuth } from "@/components/auth/AuthProvider";
import { GoogleAuthButton } from "@/components/auth/GoogleAuthButton";
import { buildLoginUrl } from "@/lib/authRedirect";
import { formatCustomDigestExpiry } from "@/lib/customDigest";
import { broadcastQuota } from "@/lib/quotaSync";
import {
  buildCheckRequest,
  cleanCheckText,
  DEFAULT_STANDALONE_FACT_CHECK_MAX_TEXT_CHARS,
  describeCheckedItem,
  describeCustomFactCheckFailure,
  formatCheckConfirmText,
  formatCheckCost,
  isCustomFactCheckInProgress,
  looksLikeUrl,
  resolveCheckBlock,
  STANDALONE_FACT_CHECK_DISCLOSURE,
  STANDALONE_FACT_CHECK_MAX_URL_CHARS,
  STANDALONE_FACT_CHECK_MIN_TEXT_CHARS,
  STANDALONE_FACT_CHECK_POLL_INTERVAL_MS,
  validateCheckInput,
  type CheckMode,
} from "@/lib/standaloneFactCheck";
import { formatWibShortDate, formatWibTime, getTodayWibDate } from "@/lib/wib";
import {
  EmptyState,
  ErrorBanner,
  SkeletonCard,
} from "@/components/feedback/SystemStates";
import { AssessmentBadge } from "@/components/story/AssessmentBadge";
import { StandaloneFactCheckStatusPill } from "./StandaloneFactCheckStatusPill";

const PAGE_PATH = "/cek-fakta";

const MODES: Array<{ id: CheckMode; label: string }> = [
  { id: "URL", label: "Tautan" },
  { id: "TEXT", label: "Teks" },
];

export function StandaloneFactCheckClient() {
  const { status, accessToken, signInWithGoogle } = useAuth();
  const [list, setList] = useState<CustomFactCheckList | null>(null);
  // When the list was last read, so the expiry countdown uses a stable time.
  const [listReadAt, setListReadAt] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [chosenMode, setChosenMode] = useState<CheckMode>("URL");
  const [value, setValue] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  // Units used as last seen, so a refund noticed while polling is broadcast.
  const lastUsedRef = useRef<number | null>(null);

  const load = useCallback(async () => {
    if (!accessToken) return;
    try {
      const res = await getCustomFactChecks(accessToken);
      if (
        lastUsedRef.current !== null &&
        lastUsedRef.current !== res.quota.used
      ) {
        broadcastQuota(res.quota);
      }
      lastUsedRef.current = res.quota.used;
      setList(res);
      setListReadAt(Date.now());
      setLoadError(null);
    } catch (err: unknown) {
      setLoadError(
        err instanceof Error && err.message
          ? err.message
          : "Gagal memuat Cek Fakta.",
      );
    }
  }, [accessToken]);

  useEffect(() => {
    if (status !== "authenticated") return;
    // Deferred so no state is set synchronously inside the effect.
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [status, load, retryCount]);

  const hasInProgress =
    list?.items.some((item) => isCustomFactCheckInProgress(item.status)) ??
    false;

  useEffect(() => {
    if (!hasInProgress) return;
    const timer = setInterval(
      () => void load(),
      STANDALONE_FACT_CHECK_POLL_INTERVAL_MS,
    );
    return () => clearInterval(timer);
  }, [hasInProgress, load]);

  // Links can be switched off on the server: then only text can be sent.
  const mode: CheckMode = list && !list.urlAvailable ? "TEXT" : chosenMode;
  const maxTextChars =
    list?.maxTextChars ?? DEFAULT_STANDALONE_FACT_CHECK_MAX_TEXT_CHARS;

  function chooseMode(next: CheckMode) {
    setChosenMode(next);
    setConfirming(false);
    setSubmitError(null);
  }

  function handleChange(next: string) {
    setValue(next);
    setConfirming(false);
    setSubmitError(null);
  }

  // Step 1: validate, then ask for a confirmation that states the cost.
  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!list) return;
    const invalid = validateCheckInput(mode, value, maxTextChars);
    if (invalid) {
      setSubmitError(invalid);
      return;
    }
    setSubmitError(null);
    setConfirming(true);
  }

  // Step 2: the User has seen the cost and confirmed.
  async function handleConfirm() {
    if (!accessToken || !list) return;
    // The list is re-read while polling: re-check the input against the mode
    // now in force before anything is sent.
    const invalid = validateCheckInput(mode, value, maxTextChars);
    if (invalid) {
      setConfirming(false);
      setSubmitError(invalid);
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await requestCustomFactCheck(
        buildCheckRequest(mode, value),
        accessToken,
      );
      broadcastQuota(res.quota);
      lastUsedRef.current = res.quota.used;
      setList((prev) =>
        prev
          ? {
              ...prev,
              quota: res.quota,
              items: [res.customFactCheck, ...prev.items],
            }
          : prev,
      );
      setValue("");
      setConfirming(false);
    } catch (err: unknown) {
      setConfirming(false);
      setSubmitError(
        err instanceof ApiError && err.code === "RATE_LIMITED"
          ? "Kuota harianmu tidak cukup untuk Cek Fakta."
          : err instanceof ApiError && err.code === "CONFLICT"
            ? "Tunggu pengecekan sebelumnya selesai."
            : err instanceof Error && err.message
              ? err.message
              : "Permintaan gagal dikirim.",
      );
      void load();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGuestLogin() {
    setSigningIn(true);
    setAuthError(null);
    const res = await signInWithGoogle(PAGE_PATH);
    if (res.error) {
      setAuthError(res.error);
      setSigningIn(false);
    }
  }

  const block = list
    ? resolveCheckBlock({
        available: list.available,
        urlAvailable: list.urlAvailable,
        mode,
        hasInProgress,
        quota: list.quota,
        quotaCost: list.quotaCost,
      })
    : null;
  const textLength = cleanCheckText(value).length;

  return (
    <div className="px-5 pt-5 lg:px-6 lg:pt-8">
      <h1 className="font-display text-[32px] font-bold leading-[40px] tracking-[-0.02em] text-ink">
        Cek Fakta
      </h1>
      <p className="mt-1.5 max-w-2xl text-[15px] leading-[23px] text-ink-soft">
        Tempel tautan artikel atau teks kabar yang beredar. NewsBit mencari apa
        kata sumber independen di web, lalu menilai arah buktinya. Ini bukan
        putusan benar atau salah.
      </p>

      {status === "loading" ? (
        <div className="mt-5 grid grid-cols-1 gap-3 lg:grid-cols-2">
          <SkeletonCard variant="compact" />
          <SkeletonCard variant="compact" />
        </div>
      ) : status === "guest" ? (
        <div className="mt-5 rounded-card border border-line bg-card p-6 shadow-[var(--shadow-card)]">
          <h2 className="font-display text-[20px] font-semibold leading-[28px] text-ink">
            Masuk untuk mengecek fakta
          </h2>
          <p className="mt-2 text-[15px] leading-[23px] text-ink-soft">
            Setiap pengecekan memakai kuota harianmu, jadi kamu perlu masuk
            terlebih dahulu.
          </p>
          {authError ? (
            <p role="alert" className="mt-3 text-sm text-accent">
              {authError}
            </p>
          ) : null}
          <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
            <GoogleAuthButton
              loading={signingIn}
              onClick={() => void handleGuestLogin()}
              className="sm:w-auto sm:px-5"
            />
            <Link
              href={buildLoginUrl(PAGE_PATH)}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-card bg-accent px-5 text-[15px] font-semibold text-white shadow-[var(--shadow-cta)] transition-opacity hover:opacity-95"
            >
              <Mail size={18} strokeWidth={1.7} aria-hidden="true" />
              <span>Masuk dengan email</span>
            </Link>
          </div>
        </div>
      ) : !list ? (
        loadError ? (
          <div className="mt-5">
            <ErrorBanner
              message={loadError}
              onRetry={() => setRetryCount((c) => c + 1)}
            />
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-1 gap-3 lg:grid-cols-2">
            <SkeletonCard variant="compact" />
            <SkeletonCard variant="compact" />
          </div>
        )
      ) : (
        <>
          <form
            onSubmit={handleSubmit}
            noValidate
            className="mt-5 rounded-card border border-line bg-card p-5 shadow-[var(--shadow-card)]"
          >
            <div
              role="group"
              aria-label="Jenis masukan"
              className="inline-flex rounded-card border border-line bg-paper p-1"
            >
              {MODES.map(({ id, label }) => {
                const selected = mode === id;
                const disabled =
                  submitting || (id === "URL" && !list.urlAvailable);
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={selected}
                    disabled={disabled}
                    onClick={() => chooseMode(id)}
                    className={`h-11 min-w-24 rounded-[10px] px-4 text-[14px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                      selected
                        ? "bg-accent text-white"
                        : "text-ink-soft hover:text-ink"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <label
              htmlFor="fact-check-input"
              className="mt-4 block font-sans text-[13px] font-semibold text-ink"
            >
              {mode === "URL" ? "Tautan artikel" : "Teks yang ingin dicek"}
            </label>
            {mode === "URL" ? (
              <input
                id="fact-check-input"
                type="url"
                inputMode="url"
                autoComplete="off"
                value={value}
                readOnly={submitting}
                maxLength={STANDALONE_FACT_CHECK_MAX_URL_CHARS + 100}
                onChange={(e) => handleChange(e.target.value)}
                placeholder="https://contoh.com/berita/…"
                className="mt-2 h-12 w-full min-w-0 rounded-card border border-line bg-paper px-4 text-[15px] text-ink placeholder:text-ink-soft/70 focus:border-accent focus:outline-none"
                aria-describedby="fact-check-help"
              />
            ) : (
              <>
                <textarea
                  id="fact-check-input"
                  rows={7}
                  value={value}
                  readOnly={submitting}
                  onChange={(e) => handleChange(e.target.value)}
                  placeholder="Tempel pesan berantai, unggahan media sosial, atau isi artikel di sini."
                  className="mt-2 w-full min-w-0 resize-y rounded-card border border-line bg-paper px-4 py-3 text-[15px] leading-6 text-ink placeholder:text-ink-soft/70 focus:border-accent focus:outline-none"
                  aria-describedby="fact-check-help fact-check-count"
                />
                <p
                  id="fact-check-count"
                  className="mt-1 text-right font-mono text-[11px] text-ink-soft"
                >
                  {textLength.toLocaleString("id-ID")} /{" "}
                  {maxTextChars.toLocaleString("id-ID")}
                </p>
              </>
            )}
            {mode === "TEXT" && looksLikeUrl(value) && list.urlAvailable ? (
              <p className="mt-2 text-[13px] leading-5 text-ink-soft">
                Yang kamu tempel hanya satu tautan.{" "}
                <button
                  type="button"
                  onClick={() => chooseMode("URL")}
                  className="inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-2"
                >
                  Cek sebagai tautan
                </button>
              </p>
            ) : null}
            <p
              id="fact-check-help"
              className="mt-2 text-[13px] leading-5 text-ink-soft"
            >
              {mode === "URL"
                ? "Halaman berbayar atau yang butuh login mungkin tidak bisa dibaca. Jika begitu, tempel teksnya."
                : `Minimal ${STANDALONE_FACT_CHECK_MIN_TEXT_CHARS} karakter agar klaimnya jelas.`}
            </p>

            {confirming ? (
              <div
                role="group"
                aria-label="Konfirmasi pengecekan"
                className="mt-4 rounded-[10px] border border-line-strong bg-paper p-4"
              >
                <p className="text-[14px] font-semibold leading-5 text-ink">
                  {formatCheckConfirmText(list.quotaCost, list.quota)}
                </p>
                <p className="mt-1.5 text-[13px] leading-5 text-ink-soft">
                  {STANDALONE_FACT_CHECK_DISCLOSURE}
                </p>
                <div className="mt-3 flex flex-col gap-2.5 sm:flex-row">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleConfirm()}
                    className="inline-flex h-12 items-center justify-center rounded-card bg-accent px-5 text-[15px] font-semibold text-white shadow-[var(--shadow-cta)] transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {submitting ? "Mengirim…" : "Ya, cek sekarang"}
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setConfirming(false)}
                    className="inline-flex h-12 items-center justify-center rounded-card border border-line bg-card px-5 text-[15px] font-semibold text-ink transition-colors hover:border-line-strong disabled:opacity-50"
                  >
                    Batal
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center">
                <button
                  type="submit"
                  disabled={block !== null}
                  aria-describedby="fact-check-cost"
                  className="inline-flex h-12 items-center justify-center rounded-card bg-accent px-5 text-[15px] font-semibold text-white shadow-[var(--shadow-cta)] transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Cek fakta
                </button>
                <p
                  id="fact-check-cost"
                  className="text-[13px] leading-5 text-ink-soft"
                >
                  {block ?? formatCheckCost(list.quotaCost, list.quota)}
                </p>
              </div>
            )}
            {submitError ? (
              <p role="alert" className="mt-2 text-sm text-accent">
                {submitError}
              </p>
            ) : null}
          </form>

          <section className="mt-6" aria-labelledby="fact-check-list">
            <h2
              id="fact-check-list"
              className="font-display text-[20px] font-semibold leading-[28px] text-ink"
            >
              Pengecekanmu
            </h2>
            {list.items.length === 0 ? (
              <div className="mt-3">
                <EmptyState
                  title="Belum ada pengecekan"
                  description="Hasil yang kamu minta akan muncul di sini selama 30 hari."
                />
              </div>
            ) : (
              <ul className="mt-3 grid grid-cols-1 gap-3">
                {list.items.map((item) => (
                  <li key={item.id}>
                    <Link
                      href={`${PAGE_PATH}/${item.id}`}
                      className="group flex items-start justify-between gap-3 rounded-card border border-line bg-card p-4 shadow-[var(--shadow-card)] transition-colors hover:border-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                      <div className="min-w-0">
                        <p className="line-clamp-2 font-display text-[17px] font-semibold leading-6 text-ink [overflow-wrap:anywhere]">
                          {describeCheckedItem(item)}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] uppercase tracking-[0.06em] text-ink-soft">
                          {item.inputKind === "URL" ? "Tautan" : "Teks"} ·{" "}
                          {formatWibShortDate(
                            getTodayWibDate(new Date(item.createdAt)),
                          )}{" "}
                          · {formatWibTime(item.createdAt)}
                          {item.status === "FAILED" ? null : (
                            <>
                              {" "}
                              ·{" "}
                              {formatCustomDigestExpiry(
                                item.expiresAt,
                                new Date(listReadAt),
                              )}
                            </>
                          )}
                        </p>
                        {item.status === "FAILED" ? (
                          <p className="mt-1.5 text-[13px] leading-5 text-ink-soft">
                            {describeCustomFactCheckFailure(item)}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {item.status === "COMPLETED" && item.assessment ? (
                          <AssessmentBadge
                            summary={{
                              assessment: item.assessment,
                              confidence: item.confidence,
                            }}
                          />
                        ) : (
                          <StandaloneFactCheckStatusPill check={item} />
                        )}
                        <ChevronRight
                          size={18}
                          strokeWidth={1.7}
                          aria-hidden="true"
                          className="text-ink-soft"
                        />
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
