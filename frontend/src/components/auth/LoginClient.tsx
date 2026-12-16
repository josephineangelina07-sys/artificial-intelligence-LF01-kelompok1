"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Bookmark,
  CheckCircle2,
  Loader2,
  Mail,
  MessageSquareText,
  SlidersHorizontal,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { AuthField } from "@/components/auth/AuthField";
import { AuthStandaloneShell } from "@/components/auth/AuthStandaloneShell";
import { GoogleAuthButton } from "@/components/auth/GoogleAuthButton";
import { SourceChip } from "@/components/digest/SourceChip";
import {
  MIN_PASSWORD_LENGTH,
  validateEmail,
  validatePassword,
} from "@/lib/authErrors";
import {
  describeNextDestination,
  sanitizeNextPath,
  type AuthPageMode,
} from "@/lib/authRedirect";

const LEDGER_FEATURES = [
  {
    Icon: SlidersHorizontal,
    title: "Filter Untuk Kamu (8 topik)",
    description:
      "Prioritaskan Nasional, Ekonomi, Teknologi, hingga Olahraga di Beranda.",
  },
  {
    Icon: Bookmark,
    title: "Simpan & Riwayat Baca",
    description:
      "Tandai berita penting dan lanjutkan membaca dari perangkat mana saja.",
  },
  {
    Icon: MessageSquareText,
    title: "Tanya AI Bersumber",
    description:
      "Ajukan pertanyaan lanjutan dengan kutipan artikel resmi. Kuota reset setiap 00:00 WIB.",
  },
] as const;

function parseMode(raw: string | null): AuthPageMode {
  if (raw === "register" || raw === "magic-link" || raw === "reset") {
    return raw;
  }
  return "login";
}

function getHeading(mode: AuthPageMode): string {
  switch (mode) {
    case "register":
      return "Buat akun NewsBit";
    case "magic-link":
      return "Masuk dengan tautan email";
    case "reset":
      return "Atur ulang kata sandi";
    default:
      return "Masuk ke NewsBit";
  }
}

export function LoginClient() {
  const searchParams = useSearchParams();
  const safeNext = sanitizeNextPath(searchParams.get("next"));
  const initialMode = parseMode(searchParams.get("mode"));

  return (
    <LoginClientContent
      key={initialMode}
      initialMode={initialMode}
      safeNext={safeNext}
    />
  );
}

function LoginClientContent({
  initialMode,
  safeNext,
}: {
  initialMode: AuthPageMode;
  safeNext: string;
}) {
  const router = useRouter();
  const {
    status,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    sendMagicLink,
    requestPasswordReset,
  } = useAuth();

  const destinationNote = describeNextDestination(safeNext);

  const [mode, setMode] = useState<AuthPageMode>(initialMode);
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [googleLoading, setGoogleLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [sentNotice, setSentNotice] = useState<{
    kind: "register-confirm" | "magic-link" | "reset";
    email: string;
    alreadyRegisteredHint?: boolean;
  } | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (status === "authenticated") {
      router.replace(safeNext);
    }
  }, [router, safeNext, status]);

  useEffect(() => {
    if (cooldown <= 0) {
      return;
    }
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  function switchMode(nextMode: AuthPageMode) {
    setMode(nextMode);
    setFormError(null);
    setEmailError(null);
    setPasswordError(null);
    setConfirmError(null);
    setSentNotice(null);
  }

  async function handleGoogleSignIn() {
    setGoogleLoading(true);
    setFormError(null);
    const res = await signInWithGoogle(safeNext);
    if (res.error) {
      setFormError(res.error);
      setGoogleLoading(false);
    }
  }

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    const eErr = validateEmail(email);
    const pErr = validatePassword(password);
    setEmailError(eErr);
    setPasswordError(pErr);
    setFormError(null);
    if (eErr || pErr) return;

    setSubmitting(true);
    const res = await signInWithEmail(email, password);
    if (res.error) {
      setFormError(res.error);
      setSubmitting(false);
      return;
    }
    router.replace(safeNext);
  }

  async function handleRegisterSubmit(e: React.FormEvent) {
    e.preventDefault();
    const eErr = validateEmail(email);
    const pErr = validatePassword(password, { isSignUp: true });
    const cErr =
      confirmPassword !== password
        ? "Konfirmasi kata sandi tidak cocok."
        : null;

    setEmailError(eErr);
    setPasswordError(pErr);
    setConfirmError(cErr);
    setFormError(null);
    if (eErr || pErr || cErr) return;

    setSubmitting(true);
    const res = await signUpWithEmail({
      email,
      password,
      displayName,
      nextPath: safeNext,
    });
    setSubmitting(false);

    if (res.error) {
      setFormError(res.error);
      return;
    }
    if (res.needsEmailConfirmation) {
      setSentNotice({
        kind: "register-confirm",
        email: email.trim(),
        alreadyRegisteredHint: res.alreadyRegisteredHint,
      });
      setCooldown(60);
      return;
    }
    router.replace(safeNext);
  }

  async function sendMagicLinkRequest() {
    const eErr = validateEmail(email);
    setEmailError(eErr);
    setFormError(null);
    if (eErr) return;

    setSubmitting(true);
    const res = await sendMagicLink(email, safeNext);
    setSubmitting(false);
    if (res.error) {
      setFormError(res.error);
      return;
    }
    setSentNotice({ kind: "magic-link", email: email.trim() });
    setCooldown(60);
  }

  async function sendPasswordResetRequest() {
    const eErr = validateEmail(email);
    setEmailError(eErr);
    setFormError(null);
    if (eErr) return;

    setSubmitting(true);
    const res = await requestPasswordReset(email);
    setSubmitting(false);
    if (res.error) {
      setFormError(res.error);
      return;
    }
    setSentNotice({ kind: "reset", email: email.trim() });
    setCooldown(60);
  }

  if (status === "authenticated") {
    return (
      <AuthStandaloneShell>
        <div className="mx-auto flex w-full max-w-[var(--container-auth)] flex-1 items-center justify-center px-5 py-12 lg:px-8 xl:px-10">
          <div className="w-full max-w-md rounded-card border border-line bg-card p-6 shadow-[var(--shadow-card)]">
            <div className="flex items-center gap-3">
              <Loader2
                size={20}
                strokeWidth={1.7}
                className="animate-spin text-accent"
                aria-hidden="true"
              />
              <div>
                <h1 className="font-display text-lg font-semibold text-ink">
                  Kamu sudah masuk
                </h1>
                <p className="mt-0.5 text-sm text-ink-soft">
                  Mengarahkan kembali ke halaman tujuan...
                </p>
              </div>
            </div>
          </div>
        </div>
      </AuthStandaloneShell>
    );
  }

  const isBusy = googleLoading || submitting;

  return (
    <AuthStandaloneShell>
      <div className="mx-auto w-full max-w-[var(--container-auth)] flex-1 px-5 py-7 lg:px-8 lg:py-12 xl:px-10">
        <div className="flex flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,480px)] lg:items-start lg:gap-16 xl:gap-24">
          <section
            aria-labelledby="auth-desk-heading"
            className="order-1 mx-auto w-full max-w-[480px] rounded-hero border border-line bg-card p-6 sm:p-8 lg:order-2 lg:mx-0 lg:ml-auto"
          >
            {mode === "magic-link" || mode === "reset" ? (
              <button
                type="button"
                onClick={() => switchMode("login")}
                className="mb-4 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-ink-soft transition-colors hover:text-ink"
              >
                <ArrowLeft size={16} strokeWidth={1.7} aria-hidden="true" />
                <span>
                  {mode === "magic-link"
                    ? "Kembali ke masuk dengan kata sandi"
                    : "Kembali ke Masuk"}
                </span>
              </button>
            ) : null}

            <h1
              id="auth-desk-heading"
              className="font-display text-[28px] font-extrabold leading-[1.15] tracking-[-0.025em] text-ink"
            >
              {getHeading(mode)}
            </h1>

            {mode === "login" || mode === "register" ? (
              <>
                <div
                  role="tablist"
                  aria-label="Mode akun"
                  className="mt-5 grid grid-cols-2 gap-1 rounded-full border border-line bg-paper p-1"
                >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === "login"}
                      onClick={() => switchMode("login")}
                      className={`min-h-10 rounded-full px-3 text-sm font-semibold transition-[background-color,color,transform] duration-150 active:scale-[0.98] ${
                        mode === "login"
                          ? "bg-obsidian text-white"
                          : "text-ink-soft hover:text-ink"
                      }`}
                    >
                      Masuk
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === "register"}
                      onClick={() => switchMode("register")}
                      className={`min-h-10 rounded-full px-3 text-sm font-semibold transition-[background-color,color,transform] duration-150 active:scale-[0.98] ${
                        mode === "register"
                          ? "bg-obsidian text-white"
                          : "text-ink-soft hover:text-ink"
                      }`}
                    >
                      Daftar
                    </button>
                </div>

                <div className="mt-5">
                  <GoogleAuthButton
                    onClick={() => void handleGoogleSignIn()}
                    loading={googleLoading}
                    disabled={submitting}
                  />
                </div>

                <div className="my-5 flex items-center gap-3">
                  <span className="h-px flex-1 bg-line" aria-hidden="true" />
                  <span className="text-[12px] font-medium text-ink-soft">
                    atau dengan email
                  </span>
                  <span className="h-px flex-1 bg-line" aria-hidden="true" />
                </div>
              </>
            ) : (
              <p className="mt-2 text-sm leading-6 text-ink-soft">
                {mode === "magic-link"
                  ? "Kami akan mengirim tautan masuk sekali pakai langsung ke kotak masuk emailmu."
                  : "Masukkan alamat email akunmu untuk menerima tautan pengaturan ulang kata sandi."}
              </p>
            )}

            {formError ? (
              <p
                role="alert"
                className="mb-4 rounded-[10px] border border-accent/30 bg-accent/10 px-3.5 py-2.5 text-sm leading-5 text-accent"
              >
                {formError}
              </p>
            ) : null}

            {sentNotice ? (
              <div className="mt-4 space-y-4 rounded-card border border-line bg-paper p-5">
                <div className="flex items-start gap-3">
                  <CheckCircle2
                    size={20}
                    strokeWidth={1.7}
                    className="mt-0.5 shrink-0 text-source-text"
                    aria-hidden="true"
                  />
                  <div>
                    <h2 className="font-display text-lg font-semibold text-ink">
                      {sentNotice.kind === "register-confirm"
                        ? "Periksa kotak masuk emailmu"
                        : sentNotice.kind === "magic-link"
                          ? "Tautan masuk telah dikirim"
                          : "Tautan atur ulang telah dikirim"}
                    </h2>
                    <p className="mt-1.5 text-sm leading-6 text-ink-soft">
                      {sentNotice.kind === "register-confirm" ? (
                        <>
                          Kami mengirim tautan verifikasi ke{" "}
                          <span className="font-semibold text-ink">
                            {sentNotice.email}
                          </span>
                          . Buka tautan tersebut untuk mengaktifkan akun NewsBit
                          kamu.
                        </>
                      ) : sentNotice.kind === "magic-link" ? (
                        <>
                          Buka tautan masuk yang kami kirim ke{" "}
                          <span className="font-semibold text-ink">
                            {sentNotice.email}
                          </span>
                          . Periksa folder spam bila belum terlihat.
                        </>
                      ) : (
                        <>
                          Ikuti tautan dari{" "}
                          <span className="font-semibold text-ink">
                            {sentNotice.email}
                          </span>{" "}
                          untuk membuat kata sandi baru.
                        </>
                      )}
                    </p>
                    {sentNotice.alreadyRegisteredHint ? (
                      <p className="mt-2 text-sm leading-5 text-ink">
                        Jika email ini sudah pernah terdaftar, silakan langsung{" "}
                        <button
                          type="button"
                          onClick={() => switchMode("login")}
                          className="font-semibold text-accent underline underline-offset-4"
                        >
                          masuk di sini
                        </button>
                        .
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  {sentNotice.kind !== "register-confirm" ? (
                    <button
                      type="button"
                      disabled={cooldown > 0 || submitting}
                      onClick={() =>
                        void (sentNotice.kind === "magic-link"
                          ? sendMagicLinkRequest()
                          : sendPasswordResetRequest())
                      }
                      className="inline-flex min-h-11 items-center justify-center rounded-full border border-line-strong bg-card px-4 text-sm font-semibold text-ink transition-colors hover:border-obsidian disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {cooldown > 0
                        ? `Kirim ulang (${cooldown}d)`
                        : "Kirim ulang tautan"}
                    </button>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => setSentNotice(null)}
                    className="inline-flex min-h-11 items-center justify-center px-2 text-sm font-semibold text-ink-soft transition-colors hover:text-ink"
                  >
                    Ganti email
                  </button>
                </div>
              </div>
            ) : mode === "login" ? (
              <form
                noValidate
                onSubmit={(e) => void handleLoginSubmit(e)}
                className="space-y-4"
              >
                <AuthField
                  label="Email"
                  type="email"
                  name="email"
                  value={email}
                  onChange={(v) => {
                    setEmail(v);
                    if (emailError) setEmailError(null);
                  }}
                  placeholder="nama@email.com"
                  autoComplete="email"
                  error={emailError}
                  required
                  disabled={isBusy}
                />

                <AuthField
                  label="Kata sandi"
                  type="password"
                  name="password"
                  value={password}
                  onChange={(v) => {
                    setPassword(v);
                    if (passwordError) setPasswordError(null);
                  }}
                  placeholder="Masukkan kata sandi"
                  autoComplete="current-password"
                  error={passwordError}
                  required
                  disabled={isBusy}
                  labelAction={
                    <button
                      type="button"
                      onClick={() => switchMode("reset")}
                      className="inline-flex min-h-9 items-center text-xs font-semibold text-ink-soft underline-offset-4 transition-colors hover:text-accent hover:underline"
                    >
                      Lupa kata sandi?
                    </button>
                  }
                />

                <button
                  type="submit"
                  disabled={isBusy}
                  className="inline-flex h-[52px] w-full items-center justify-center gap-2 rounded-full bg-obsidian px-5 text-[15px] font-semibold text-white transition-colors hover:bg-obsidian-hover disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? (
                    <Loader2
                      size={18}
                      strokeWidth={1.8}
                      className="animate-spin"
                      aria-hidden="true"
                    />
                  ) : null}
                  <span>{submitting ? "Memproses..." : "Masuk"}</span>
                </button>

                <div className="pt-1 text-left">
                  <button
                    type="button"
                    onClick={() => switchMode("magic-link")}
                    className="inline-flex min-h-11 items-center gap-2 text-left text-sm font-semibold text-ink-soft transition-colors hover:text-accent"
                  >
                    <Mail size={16} strokeWidth={1.7} className="shrink-0" aria-hidden="true" />
                    <span>Kirim tautan masuk ke email tanpa kata sandi</span>
                  </button>
                </div>
              </form>
            ) : mode === "register" ? (
              <form
                noValidate
                onSubmit={(e) => void handleRegisterSubmit(e)}
                className="space-y-4"
              >
                <AuthField
                  label="Nama tampilan (opsional)"
                  type="text"
                  name="displayName"
                  value={displayName}
                  onChange={setDisplayName}
                  placeholder="Misal: Jose Pratama"
                  autoComplete="name"
                  disabled={isBusy}
                />

                <AuthField
                  label="Email"
                  type="email"
                  name="email"
                  value={email}
                  onChange={(v) => {
                    setEmail(v);
                    if (emailError) setEmailError(null);
                  }}
                  placeholder="nama@email.com"
                  autoComplete="email"
                  error={emailError}
                  required
                  disabled={isBusy}
                />

                <AuthField
                  label="Kata sandi"
                  type="password"
                  name="password"
                  value={password}
                  onChange={(v) => {
                    setPassword(v);
                    if (passwordError) setPasswordError(null);
                  }}
                  placeholder={`Minimal ${MIN_PASSWORD_LENGTH} karakter`}
                  autoComplete="new-password"
                  helperText={`Gunakan minimal ${MIN_PASSWORD_LENGTH} karakter.`}
                  error={passwordError}
                  required
                  disabled={isBusy}
                />

                <AuthField
                  label="Konfirmasi kata sandi"
                  type="password"
                  name="confirmPassword"
                  value={confirmPassword}
                  onChange={(v) => {
                    setConfirmPassword(v);
                    if (confirmError) setConfirmError(null);
                  }}
                  placeholder="Ulangi kata sandi"
                  autoComplete="new-password"
                  error={confirmError}
                  required
                  disabled={isBusy}
                />

                <button
                  type="submit"
                  disabled={isBusy}
                  className="inline-flex h-[52px] w-full items-center justify-center gap-2 rounded-full bg-obsidian px-5 text-[15px] font-semibold text-white transition-colors hover:bg-obsidian-hover disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? (
                    <Loader2
                      size={18}
                      strokeWidth={1.8}
                      className="animate-spin"
                      aria-hidden="true"
                    />
                  ) : null}
                  <span>{submitting ? "Membuat akun..." : "Buat Akun"}</span>
                </button>
              </form>
            ) : mode === "magic-link" ? (
              <form
                noValidate
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendMagicLinkRequest();
                }}
                className="mt-5 space-y-4"
              >
                <AuthField
                  label="Email"
                  type="email"
                  name="email"
                  value={email}
                  onChange={(v) => {
                    setEmail(v);
                    if (emailError) setEmailError(null);
                  }}
                  placeholder="nama@email.com"
                  autoComplete="email"
                  error={emailError}
                  required
                  disabled={isBusy}
                />

                <button
                  type="submit"
                  disabled={isBusy}
                  className="inline-flex h-[52px] w-full items-center justify-center gap-2 rounded-full bg-obsidian px-5 text-[15px] font-semibold text-white transition-colors hover:bg-obsidian-hover disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? (
                    <Loader2
                      size={18}
                      strokeWidth={1.8}
                      className="animate-spin"
                      aria-hidden="true"
                    />
                  ) : null}
                  <span>
                    {submitting ? "Mengirim tautan..." : "Kirim Tautan Masuk"}
                  </span>
                </button>
              </form>
            ) : (
              <form
                noValidate
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendPasswordResetRequest();
                }}
                className="mt-5 space-y-4"
              >
                <AuthField
                  label="Email"
                  type="email"
                  name="email"
                  value={email}
                  onChange={(v) => {
                    setEmail(v);
                    if (emailError) setEmailError(null);
                  }}
                  placeholder="nama@email.com"
                  autoComplete="email"
                  error={emailError}
                  required
                  disabled={isBusy}
                />

                <button
                  type="submit"
                  disabled={isBusy}
                  className="inline-flex h-[52px] w-full items-center justify-center gap-2 rounded-full bg-obsidian px-5 text-[15px] font-semibold text-white transition-colors hover:bg-obsidian-hover disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? (
                    <Loader2
                      size={18}
                      strokeWidth={1.8}
                      className="animate-spin"
                      aria-hidden="true"
                    />
                  ) : null}
                  <span>
                    {submitting ? "Mengirim tautan..." : "Kirim Tautan Reset"}
                  </span>
                </button>
              </form>
            )}

            <p className="mt-6 border-t border-line pt-4 text-xs leading-5 text-ink-soft">
              Akun hanya digunakan untuk menyimpan preferensi topik, daftar
              simpan, riwayat baca, dan kuota AI agent harian kamu.
            </p>
          </section>

          <aside className="order-2 max-w-[580px] lg:order-1 lg:pt-4">
            <h2 className="font-display text-[32px] font-extrabold leading-[1.08] tracking-[-0.03em] text-ink text-balance lg:text-[42px]">
              Berita harian lebih personal, tetap ringkas.
            </h2>

            {destinationNote ? (
              <p className="mt-5 rounded-[16px] border border-accent/25 bg-accent-soft/75 px-4 py-3 text-sm font-semibold leading-6 text-ink">
                {destinationNote}
              </p>
            ) : null}

            <p className="mt-4 max-w-[56ch] text-[16px] leading-[1.6] text-ink-soft">
              Membaca rangkuman berita harian di NewsBit tetap gratis tanpa
              perlu akun. Masuk saat kamu ingin menyimpan bacaan atau bertanya
              ke AI agent.
            </p>

            <ul className="mt-7 divide-y divide-line border-y border-line">
              {LEDGER_FEATURES.map(({ Icon, title, description }) => (
                <li key={title} className="flex items-start gap-4 py-4.5">
                  <span
                    aria-hidden="true"
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent"
                  >
                    <Icon size={18} strokeWidth={1.9} />
                  </span>
                  <div>
                    <p className="font-display text-[16.5px] font-bold leading-5 text-ink">
                      {title}
                    </p>
                    <p className="mt-1.5 text-sm leading-[1.55] text-ink-soft">
                      {description}
                    </p>
                  </div>
                </li>
              ))}
            </ul>

            <div className="mt-6 flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-ink-soft">
                Sumber resmi:
              </span>
              <SourceChip name="CNN Indonesia" />
              <SourceChip name="Detik" />
              <SourceChip name="ANTARA" />
            </div>
          </aside>
        </div>
      </div>
    </AuthStandaloneShell>
  );
}
