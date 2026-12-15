"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type RefObject,
} from "react";
import Link from "next/link";
import {
  ChevronDown,
  Clock,
  ExternalLink,
  History,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Split,
  X,
} from "lucide-react";
import {
  ApiError,
  getStoryFactCheck,
  runStoryFactCheck,
  type FactCheck,
  type FactCheckRecheckStatus,
  type FactCheckState,
  type PreviousStoryFactCheck,
  type Quota,
} from "@/lib/api";
import { useAuth } from "@/components/auth/AuthProvider";
import { QuotaBadge } from "@/components/chat/QuotaBadge";
import { extractRateLimitQuota } from "@/lib/chatHelpers";
import {
  buildFactCheckUrl,
  canAffordFactCheck,
  DEFAULT_FACT_CHECK_QUOTA_COST,
  extractConflictFactCheck,
  FACT_CHECK_POLL_INTERVAL_MS,
  FACT_CHECK_SECTION_ID,
  formatCheckerLine,
  formatConfirmCostText,
  formatFactCheckDissent,
  formatFactCheckReason,
  formatPreviousStoryFactCheckText,
  formatFactCheckCostLine,
  formatQuotaShortfallText,
  formatRecheckCooldownHint,
  formatRecheckProgressText,
  getRecheckOffer,
  isFactCheckPendingResponse,
  parseQuotaCost,
  parseRecheckStatus,
  RECHECK_NOT_ALLOWED,
  shouldShowStaleNote,
  splitShownEvidence,
  STALE_FACT_CHECK_NOTE,
} from "@/lib/factCheck";
import { isQuotaUnlimited } from "@/lib/quota";
import { broadcastQuota } from "@/lib/quotaSync";
import { AssessmentBadge } from "./AssessmentBadge";
import { EvidenceChips } from "./EvidenceChips";

type LoadState = "loading" | "ready" | "hidden";
type RunState =
  | { kind: "idle" }
  | { kind: "running" }
  | { kind: "error"; message: string }
  | { kind: "rate-limited"; quota: Quota | null };

const LOGIN_REASON_RUN = "Masuk ke NewsBit untuk menjalankan cek fakta.";
const LOGIN_REASON_RECHECK =
  "Masuk ke NewsBit untuk memeriksa ulang cek fakta.";

interface FactCheckSectionProps {
  storyId: string;
  /**
   * A Story in the reader's own Custom Digest: the result is private to them,
   * so the copy never promises it to other readers.
   */
  isPrivate?: boolean;
}

const FactCheckPrivateContext = createContext(false);

const PUBLIC_RESULT_TEXT = "bisa dilihat semua pembaca.";
const PRIVATE_RESULT_TEXT = "hanya bisa kamu lihat.";

export function FactCheckSection({
  storyId,
  isPrivate = false,
}: FactCheckSectionProps) {
  const { status, accessToken, runWithAuth, openLoginPrompt } = useAuth();
  const [load, setLoad] = useState<LoadState>("loading");
  const [factCheck, setFactCheck] = useState<FactCheck | null>(null);
  const [pending, setPending] = useState(false);
  const [recheck, setRecheck] =
    useState<FactCheckRecheckStatus>(RECHECK_NOT_ALLOWED);
  // When `recheck` was last read, so the cooldown hint compares against a
  // stable time rather than the render clock.
  const [recheckReadAt, setRecheckReadAt] = useState(0);
  const [previousStoryFactCheck, setPreviousStoryFactCheck] =
    useState<PreviousStoryFactCheck | null>(null);
  const [run, setRun] = useState<RunState>({ kind: "idle" });
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [quota, setQuota] = useState<Quota | null>(null);
  const [quotaCost, setQuotaCost] = useState(DEFAULT_FACT_CHECK_QUOTA_COST);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const authed = status === "authenticated";

  const applyState = useCallback((data: FactCheckState) => {
    if (!data.enabled) {
      setLoad("hidden");
      return;
    }
    setFactCheck(data.factCheck);
    setPending(data.pending);
    setRecheck(parseRecheckStatus(data.recheck));
    setRecheckReadAt(Date.now());
    setPreviousStoryFactCheck(data.previousStoryFactCheck);
    setQuotaCost(parseQuotaCost(data.quotaCost));
    setLoad("ready");
  }, []);

  const refetch = useCallback(
    async (signal?: AbortSignal) => {
      const data = await getStoryFactCheck(storyId, accessToken, signal);
      if (signal?.aborted) return;
      applyState(data);
    },
    [accessToken, applyState, storyId],
  );

  useEffect(() => {
    if (status === "loading") return;
    const controller = new AbortController();
    getStoryFactCheck(storyId, accessToken, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) applyState(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoad("hidden");
      });
    return () => controller.abort();
  }, [accessToken, applyState, status, storyId]);

  // While another reader's run (or re-check) holds the claim, re-read every
  // few seconds until its result lands (or its claim is released). Paused while the page
  // is hidden; stopped on unmount.
  const polling = load === "ready" && pending;
  useEffect(() => {
    if (!polling) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let inFlight: AbortController | null = null;
    let stopped = false;

    const schedule = () => {
      clearTimeout(timer);
      if (stopped || document.visibilityState !== "visible") return;
      timer = setTimeout(() => void tick(), FACT_CHECK_POLL_INTERVAL_MS);
    };
    const tick = async () => {
      inFlight?.abort();
      const controller = new AbortController();
      inFlight = controller;
      try {
        await refetch(controller.signal);
      } catch {
        // Keep polling through transient errors.
      }
      if (inFlight === controller) inFlight = null;
      schedule();
    };
    const onVisibilityChange = () => {
      clearTimeout(timer);
      if (document.visibilityState === "visible") void tick();
    };

    schedule();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      stopped = true;
      clearTimeout(timer);
      inFlight?.abort();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [polling, refetch]);

  // One flow for the first run and a re-check: the backend decides which
  // from the row it holds. The previous result stays in state throughout, so
  // a failed re-check (502: restored and refunded) leaves it on screen.
  const startRun = useCallback(async () => {
    setConfirmOpen(false);
    setRun({ kind: "running" });
    try {
      const result = await runWithAuth(
        (token) => runStoryFactCheck(storyId, token),
        { promptReason: LOGIN_REASON_RUN },
      );
      if (!result) {
        setRun({ kind: "idle" });
        return;
      }
      if (isFactCheckPendingResponse(result)) {
        // Another reader got there first; nothing was charged.
        setPending(true);
        setRecheck(RECHECK_NOT_ALLOWED);
        setRun({ kind: "idle" });
        return;
      }
      setFactCheck(result.factCheck);
      setPending(false);
      setRecheck(RECHECK_NOT_ALLOWED);
      setQuota(result.quota);
      broadcastQuota(result.quota);
      setRun({ kind: "idle" });
      // The 201 body has no `recheck`; re-read it (e.g. a weak result's
      // cooldown hint).
      refetch().catch(() => {});
    } catch (err: unknown) {
      if (!(err instanceof ApiError)) {
        setRun({
          kind: "error",
          message: "Cek fakta gagal. Coba lagi sebentar lagi.",
        });
        return;
      }
      if (err.status === 503 || err.code === "FEATURE_UNAVAILABLE") {
        setLoad("hidden");
        setRun({ kind: "idle" });
      } else if (err.status === 409 || err.code === "CONFLICT") {
        const conflict = extractConflictFactCheck(err.details);
        setQuotaCost(conflict.quotaCost);
        setRun({ kind: "idle" });
        if (conflict.factCheck) {
          setFactCheck(conflict.factCheck);
          setPending(conflict.pending);
          setRecheck(conflict.recheck);
          setRecheckReadAt(Date.now());
        } else {
          setPending(conflict.pending);
          refetch().catch(() => {});
        }
      } else if (err.status === 429 || err.code === "RATE_LIMITED") {
        const q = extractRateLimitQuota(err.details);
        if (q) {
          setQuota(q);
          broadcastQuota(q);
        }
        // Nothing was charged; `remaining` may still be above 0.
        setRun({ kind: "rate-limited", quota: q });
      } else if (err.status === 502 || err.code === "AI_PROVIDER_ERROR") {
        setRun({
          kind: "error",
          message:
            "Pemeriksaan belum berhasil. Kuota kamu dikembalikan, coba lagi.",
        });
      } else {
        setRun({ kind: "error", message: err.message });
      }
    }
  }, [refetch, runWithAuth, storyId]);

  // Only a signed-in reader with a known quota can fall short; the
  // backend still answers 429 when the quota isn't known yet.
  const affordable = !authed || canAffordFactCheck(quota, quotaCost);
  // The 429 alert already says it; don't repeat it as the quiet line.
  const shortfall =
    !affordable && run.kind !== "rate-limited"
      ? formatQuotaShortfallText(quota, quotaCost)
      : null;
  // A 429 always carries a limited quota, so this is never null in practice.
  const rateLimitedText =
    run.kind === "rate-limited"
      ? formatQuotaShortfallText(run.quota, quotaCost)
      : null;

  const handlePress = () => {
    if (!authed) {
      openLoginPrompt(factCheck ? LOGIN_REASON_RECHECK : LOGIN_REASON_RUN);
      return;
    }
    if (!affordable) return;
    setConfirmOpen(true);
  };

  if (load === "hidden") return null;

  const running = run.kind === "running";
  // A re-check in flight, ours or another reader's: the old result stays.
  const rechecking = factCheck !== null && (running || pending);
  const recheckOffer = getRecheckOffer(recheck, {
    signedIn: authed,
    pending,
    now: new Date(recheckReadAt),
  });

  return (
    <FactCheckPrivateContext.Provider value={isPrivate}>
      <section
        id={FACT_CHECK_SECTION_ID}
        aria-labelledby="cek-fakta-heading"
        className="mt-8 scroll-mt-20 border-t border-line pt-7"
      >
        <h2
          id="cek-fakta-heading"
          className="font-display text-[22px] font-semibold leading-[30px] tracking-[-0.015em] text-ink"
        >
          Cek Fakta
        </h2>

        {load === "loading" ? (
          <div
            aria-hidden="true"
            className="mt-4 h-28 rounded-card bg-line/60 motion-safe:animate-pulse"
          />
        ) : factCheck ? (
          <>
            <div aria-live="polite" role="status" className="mt-4 empty:hidden">
              {rechecking ? (
                <p className="flex max-w-[60ch] items-start gap-2 rounded-card bg-bubble-agent px-4 py-3 text-[14px] leading-5 text-ink">
                  <Loader2
                    size={16}
                    strokeWidth={1.7}
                    className="mt-0.5 shrink-0 text-ink-soft motion-safe:animate-spin"
                    aria-hidden="true"
                  />
                  <span>{formatRecheckProgressText(!running)}</span>
                </p>
              ) : null}
            </div>
            <FactCheckCard
              factCheck={factCheck}
              stale={shouldShowStaleNote(recheck)}
              busy={rechecking}
            />
            <RecheckOffer
              offer={recheckOffer}
              availableAt={recheck.availableAt}
              running={running}
              quota={quota}
              quotaCost={quotaCost}
              affordable={affordable}
              shortfall={shortfall}
              triggerRef={triggerRef}
              onPress={handlePress}
            />
          </>
        ) : (
          <div className="mt-3">
            {pending ? (
              <p
                role="status"
                className="flex max-w-[60ch] items-center gap-2 text-[15px] leading-6 text-ink-soft"
              >
                <Loader2
                  size={16}
                  strokeWidth={1.7}
                  className="shrink-0 motion-safe:animate-spin"
                  aria-hidden="true"
                />
                <span>Sedang diperiksa oleh pembaca lain…</span>
              </p>
            ) : (
              <p className="max-w-[60ch] text-[15px] leading-6 text-ink-soft">
                Periksa klaim utama berita ini terhadap sumber web lain.
                Hasilnya {isPrivate ? PRIVATE_RESULT_TEXT : PUBLIC_RESULT_TEXT}
              </p>
            )}
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                ref={triggerRef}
                type="button"
                onClick={handlePress}
                disabled={running || pending || !affordable}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-card bg-accent px-5 text-[15px] font-semibold text-white shadow-[var(--shadow-cta)] transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {running ? (
                  <Loader2
                    size={18}
                    strokeWidth={1.7}
                    className="motion-safe:animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <ShieldCheck size={18} strokeWidth={1.7} aria-hidden="true" />
                )}
                <span>{running ? "Memeriksa…" : "Cek fakta"}</span>
              </button>
              {quota ? <QuotaBadge quota={quota} cost={quotaCost} /> : null}
            </div>
            {shortfall && !pending ? (
              <QuotaShortfallNote text={shortfall} />
            ) : null}
          </div>
        )}

        {load === "ready" && previousStoryFactCheck ? (
          <p className="mt-3 px-1 text-[13px] leading-5 text-ink-soft">
            <Link
              href={buildFactCheckUrl(previousStoryFactCheck.storyId)}
              className="underline decoration-line-strong underline-offset-[3px] transition-colors hover:text-ink hover:decoration-current"
            >
              {formatPreviousStoryFactCheckText(previousStoryFactCheck)}
            </Link>
          </p>
        ) : null}

        <div aria-live="polite" role="status" className="mt-3 empty:hidden">
          {running && !factCheck ? (
            <p className="text-sm text-ink-soft">
              Memeriksa fakta… ini bisa memakan waktu 10–20 detik.
            </p>
          ) : null}
        </div>

        {run.kind === "error" ? (
          <div
            role="alert"
            className="mt-3 flex flex-col gap-3 rounded-card border border-accent/35 bg-card p-4 text-sm text-ink sm:flex-row sm:items-center sm:justify-between"
          >
            <p className="leading-5">{run.message}</p>
            <button
              type="button"
              onClick={() => void startRun()}
              className="inline-flex h-10 shrink-0 items-center justify-center rounded-full border border-line-strong bg-paper px-4 text-sm font-semibold text-ink transition-colors hover:border-ink"
            >
              Coba lagi
            </button>
          </div>
        ) : null}

        {rateLimitedText ? (
          <p
            role="alert"
            className="mt-3 rounded-card border border-accent/35 bg-card p-4 text-sm leading-5 text-ink"
          >
            {rateLimitedText}
          </p>
        ) : null}

        <ConfirmDialog
          open={confirmOpen}
          recheck={factCheck !== null}
          quotaCost={quotaCost}
          unlimited={isQuotaUnlimited(quota)}
          onCancel={() => {
            setConfirmOpen(false);
            triggerRef.current?.focus();
          }}
          onConfirm={() => void startRun()}
        />
      </section>
    </FactCheckPrivateContext.Provider>
  );
}

/** Evidence cards shown before "show more"; contradicting ones never hide. */
const EVIDENCE_LIMIT = 6;

interface FactCheckCardProps {
  factCheck: FactCheck;
  /** The Story was updated in place after this check. */
  stale: boolean;
  /** A re-check is running; this result is about to be replaced. */
  busy: boolean;
}

function FactCheckCard({ factCheck, stale, busy }: FactCheckCardProps) {
  const [showAll, setShowAll] = useState(false);
  const { shown, hidden } = splitShownEvidence(
    factCheck.evidence,
    EVIDENCE_LIMIT,
  );
  const evidence = showAll ? factCheck.evidence : shown;
  const reason = formatFactCheckReason(
    factCheck.assessment,
    factCheck.evidence,
  );
  const dissent = formatFactCheckDissent(
    factCheck.assessment,
    factCheck.evidence,
  );

  return (
    <div className="mt-4" aria-busy={busy || undefined}>
      <div className="rounded-card border border-line bg-card p-5 shadow-[var(--shadow-card)]">
        {stale ? (
          <p className="mb-3 flex items-center gap-1.5 text-[13px] leading-5 text-ink-soft">
            <History
              size={14}
              strokeWidth={1.7}
              className="shrink-0"
              aria-hidden="true"
            />
            <span>{STALE_FACT_CHECK_NOTE}</span>
          </p>
        ) : null}
        <AssessmentBadge summary={factCheck} />

        {reason || dissent ? (
          <div className="mt-2.5 space-y-1 text-[14px] leading-5">
            {reason ? <p className="text-ink-soft">{reason}</p> : null}
            {dissent ? (
              <p className="flex items-start gap-1.5 font-medium text-ink">
                <Split
                  size={16}
                  strokeWidth={1.7}
                  className="mt-0.5 shrink-0 text-ink-soft"
                  aria-hidden="true"
                />
                <span>{dissent}</span>
              </p>
            ) : null}
          </div>
        ) : null}

        <p className="mt-4 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-ink-soft">
          Klaim yang diperiksa
        </p>
        <p className="mt-1 max-w-[65ch] font-display text-[18px] font-semibold leading-[27px] text-ink">
          {factCheck.claim}
        </p>

        <p className="mt-3 max-w-[66ch] text-[15.5px] leading-[26px] text-ink/85">
          {factCheck.explanation}
        </p>

        {evidence.length > 0 ? (
          <div className="mt-5">
            <h3 className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-ink-soft">
              Bukti dari web
            </h3>
            <ul className="mt-2 grid gap-2.5 sm:grid-cols-2">
              {evidence.map((item) => (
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
            {hidden.length > 0 ? (
              <button
                type="button"
                onClick={() => setShowAll((v) => !v)}
                aria-expanded={showAll}
                className="mt-2.5 inline-flex h-11 items-center gap-1.5 rounded-full px-1 text-[14px] font-semibold text-ink-soft underline decoration-line-strong underline-offset-[3px] transition-colors hover:text-ink hover:decoration-current"
              >
                {showAll
                  ? "Tampilkan lebih sedikit"
                  : `Tampilkan ${hidden.length} sumber lainnya`}
                <ChevronDown
                  size={16}
                  strokeWidth={1.7}
                  className={showAll ? "rotate-180" : undefined}
                  aria-hidden="true"
                />
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      <p className="mt-2.5 px-1 text-[12px] leading-4 text-ink-soft/80">
        {formatCheckerLine(factCheck.checker, factCheck.completedAt)}
      </p>
    </div>
  );
}

interface RecheckOfferProps {
  offer: ReturnType<typeof getRecheckOffer>;
  availableAt: string | null;
  running: boolean;
  quota: Quota | null;
  quotaCost: number;
  /** False when a signed-in reader's known quota is below the cost. */
  affordable: boolean;
  /** Why the reader can't re-check now; null to show the cost line. */
  shortfall: string | null;
  triggerRef: RefObject<HTMLButtonElement | null>;
  onPress: () => void;
}

/** "Periksa ulang", a Guest's sign-in link, or the weak-result cooldown hint. */
function RecheckOffer(props: RecheckOfferProps) {
  const isPrivate = useContext(FactCheckPrivateContext);
  return <RecheckOfferBody {...props} isPrivate={isPrivate} />;
}

function RecheckOfferBody({
  offer,
  availableAt,
  running,
  quota,
  quotaCost,
  affordable,
  shortfall,
  triggerRef,
  onPress,
  isPrivate,
}: RecheckOfferProps & { isPrivate: boolean }) {
  if (offer === "button") {
    return (
      <div className="mt-4">
        <div className="flex flex-wrap items-center gap-3">
          <button
            ref={triggerRef}
            type="button"
            onClick={onPress}
            disabled={running || !affordable}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-card border border-line-strong bg-card px-4 text-[15px] font-semibold text-ink transition-colors hover:border-ink disabled:cursor-not-allowed disabled:opacity-60"
          >
            {running ? (
              <Loader2
                size={18}
                strokeWidth={1.7}
                className="motion-safe:animate-spin"
                aria-hidden="true"
              />
            ) : (
              <RefreshCw size={18} strokeWidth={1.7} aria-hidden="true" />
            )}
            <span>{running ? "Memeriksa ulang…" : "Periksa ulang"}</span>
          </button>
          {quota ? <QuotaBadge quota={quota} cost={quotaCost} /> : null}
        </div>
        {shortfall ? (
          <QuotaShortfallNote text={shortfall} />
        ) : affordable ? (
          <p className="mt-2 max-w-[60ch] px-1 text-[13px] leading-5 text-ink-soft">
            {formatFactCheckCostLine(quota, quotaCost)}. Hasil baru{" "}
            {isPrivate ? PRIVATE_RESULT_TEXT : PUBLIC_RESULT_TEXT}
          </p>
        ) : null}
      </div>
    );
  }

  if (offer === "sign-in") {
    return (
      <p className="mt-3 px-1 text-[13px] leading-5 text-ink-soft">
        <button
          ref={triggerRef}
          type="button"
          onClick={onPress}
          className="font-semibold text-ink underline decoration-line-strong underline-offset-[3px] transition-colors hover:decoration-current"
        >
          Masuk
        </button>{" "}
        untuk memeriksa ulang cek fakta ini.
      </p>
    );
  }

  const hint =
    offer === "cooldown" && availableAt
      ? formatRecheckCooldownHint(availableAt)
      : null;
  if (!hint) return null;
  return (
    <p className="mt-1.5 flex items-center gap-1.5 px-1 text-[12px] leading-4 text-ink-soft/80">
      <Clock
        size={13}
        strokeWidth={1.7}
        className="shrink-0"
        aria-hidden="true"
      />
      <span>{hint}</span>
    </p>
  );
}

/** Quiet line under a disabled run or re-check button. */
function QuotaShortfallNote({ text }: { text: string }) {
  return (
    <p className="mt-2 flex max-w-[60ch] items-start gap-1.5 px-1 text-[13px] leading-5 text-ink-soft">
      <Clock
        size={14}
        strokeWidth={1.7}
        className="mt-[3px] shrink-0"
        aria-hidden="true"
      />
      <span>{text}</span>
    </p>
  );
}

interface ConfirmDialogProps {
  open: boolean;
  /** Re-checking an existing result rather than running the first one. */
  recheck: boolean;
  /** DailyQuota units this run costs. */
  quotaCost: number;
  /** Developer account: show the no-limit line instead of the cost. */
  unlimited: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

function ConfirmDialog(props: ConfirmDialogProps) {
  if (!props.open) return null;
  return <ConfirmModal {...props} />;
}

function ConfirmModal(props: ConfirmDialogProps) {
  const isPrivate = useContext(FactCheckPrivateContext);
  return <ConfirmModalBody {...props} isPrivate={isPrivate} />;
}

function ConfirmModalBody({
  recheck,
  quotaCost,
  unlimited,
  onCancel,
  onConfirm,
  isPrivate,
}: Omit<ConfirmDialogProps, "open"> & { isPrivate: boolean }) {
  const titleId = useId();
  const descId = useId();
  const confirmRef = useRef<HTMLButtonElement | null>(null);
  // Keep the latest onCancel without re-running the mount effect, so a parent
  // re-render never steals focus back to the confirm button.
  const onCancelRef = useRef(onCancel);
  useEffect(() => {
    onCancelRef.current = onCancel;
  }, [onCancel]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";
    confirmRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancelRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
      previouslyFocused?.focus?.();
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--scrim)] p-4 sm:items-center"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        className="w-full max-w-md rounded-card border border-line bg-card p-6 text-left shadow-[var(--shadow-card)]"
      >
        <div className="flex items-start justify-between gap-4">
          <h2
            id={titleId}
            className="font-display text-xl font-semibold leading-7 text-ink"
          >
            {recheck ? "Periksa ulang cek fakta?" : "Jalankan cek fakta?"}
          </h2>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Tutup dialog"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-ink-soft transition-colors hover:bg-bubble-agent hover:text-ink"
          >
            <X size={20} strokeWidth={1.7} />
          </button>
        </div>
        <div
          id={descId}
          className="mt-2 space-y-1.5 text-[15px] leading-6 text-ink-soft"
        >
          {recheck ? (
            <>
              <p>{formatConfirmCostText(quotaCost, true, unlimited)}</p>
              <p>
                {isPrivate
                  ? `Hasil baru menggantikan hasil saat ini dan ${PRIVATE_RESULT_TEXT}`
                  : `Hasil baru menggantikan hasil saat ini dan ${PUBLIC_RESULT_TEXT} Nama kamu akan tampil sebagai pemeriksa.`}
              </p>
            </>
          ) : (
            <>
              <p>{formatConfirmCostText(quotaCost, false, unlimited)}</p>
              <p>
                {isPrivate
                  ? `Hasilnya ${PRIVATE_RESULT_TEXT}`
                  : "Nama kamu akan tampil sebagai pemeriksa."}
              </p>
            </>
          )}
        </div>
        <div className="mt-5 flex flex-col gap-2.5 sm:flex-row-reverse">
          <button
            ref={confirmRef}
            type="button"
            onClick={onConfirm}
            className="inline-flex h-11 flex-1 items-center justify-center rounded-card bg-accent px-5 text-[15px] font-semibold text-white shadow-[var(--shadow-cta)] transition-opacity hover:opacity-95"
          >
            {recheck ? "Ya, periksa ulang" : "Ya, periksa"}
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex h-11 flex-1 items-center justify-center rounded-card border border-line-strong bg-card px-4 text-sm font-semibold text-ink-soft transition-colors hover:text-ink"
          >
            Batal
          </button>
        </div>
      </div>
    </div>
  );
}
