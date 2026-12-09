"use client";

import Link from "next/link";
import { useState } from "react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { AuthField } from "@/components/auth/AuthField";
import { AuthStandaloneShell } from "@/components/auth/AuthStandaloneShell";
import { MIN_PASSWORD_LENGTH, validatePassword } from "@/lib/authErrors";

export function ResetPasswordClient() {
  const { status, updatePassword } = useAuth();
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const pErr = validatePassword(newPassword, { isSignUp: true });
    const cErr =
      confirmPassword !== newPassword
        ? "Konfirmasi kata sandi tidak cocok."
        : null;

    setPasswordError(pErr);
    setConfirmError(cErr);
    setFormError(null);
    if (pErr || cErr) return;

    setSubmitting(true);
    const res = await updatePassword(newPassword);
    setSubmitting(false);

    if (res.error) {
      setFormError(res.error);
      return;
    }
    setDone(true);
  }

  return (
    <AuthStandaloneShell>
      <div className="mx-auto flex w-full max-w-5xl flex-1 items-center justify-center px-5 py-10">
        <div className="w-full max-w-[460px] rounded-card border border-line bg-card p-6 shadow-[var(--shadow-card)] sm:p-8">
          {status === "loading" ? (
            <div aria-hidden="true" className="animate-pulse space-y-4">
              <div className="h-7 w-48 rounded bg-line/80" />
              <div className="h-12 w-full rounded-card bg-line/60" />
              <div className="h-12 w-full rounded-card bg-line/60" />
            </div>
          ) : done ? (
            <div className="space-y-5">
              <div className="flex items-start gap-3">
                <CheckCircle2
                  size={20}
                  strokeWidth={1.7}
                  className="mt-0.5 shrink-0 text-source-text"
                  aria-hidden="true"
                />
                <div>
                  <h1 className="font-display text-2xl font-bold leading-8 text-ink">
                    Kata sandi diperbarui
                  </h1>
                  <p className="mt-1.5 text-[15px] leading-6 text-ink-soft">
                    Kata sandi baru kamu sudah aktif dan sesi masuk tetap
                    tersambung.
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row">
                <Link
                  href="/account"
                  className="inline-flex h-12 flex-1 items-center justify-center rounded-card bg-accent px-4 text-sm font-semibold text-white shadow-[var(--shadow-cta)] transition-opacity hover:opacity-95"
                >
                  Ke Pengaturan Akun
                </Link>
                <Link
                  href="/"
                  className="inline-flex h-12 flex-1 items-center justify-center rounded-card border border-line-strong bg-paper px-4 text-sm font-semibold text-ink transition-colors hover:border-ink"
                >
                  Ke Beranda
                </Link>
              </div>
            </div>
          ) : status === "guest" ? (
            <div className="space-y-5">
              <div className="flex items-start gap-3">
                <AlertCircle
                  size={20}
                  strokeWidth={1.7}
                  className="mt-0.5 shrink-0 text-accent"
                  aria-hidden="true"
                />
                <div>
                  <h1 className="font-display text-2xl font-bold leading-8 text-ink">
                    Tautan tidak aktif
                  </h1>
                  <p className="mt-1.5 text-[15px] leading-6 text-ink-soft">
                    Sesi pemulihan kata sandi tidak ditemukan atau sudah
                    kedaluwarsa. Minta tautan baru melalui halaman masuk.
                  </p>
                </div>
              </div>

              <Link
                href="/login?mode=reset"
                className="inline-flex h-12 w-full items-center justify-center rounded-card bg-accent px-5 text-[15px] font-semibold text-white shadow-[var(--shadow-cta)] transition-opacity hover:opacity-95"
              >
                Minta Tautan Reset Baru
              </Link>
            </div>
          ) : (
            <>
              <h1 className="font-display text-[26px] font-bold leading-[34px] tracking-[-0.02em] text-ink">
                Tetapkan kata sandi baru
              </h1>
              <p className="mt-2 text-sm leading-6 text-ink-soft">
                Buat kata sandi baru minimal {MIN_PASSWORD_LENGTH} karakter
                untuk akun NewsBit kamu.
              </p>

              {formError ? (
                <p
                  role="alert"
                  className="mt-4 rounded-[10px] border border-accent/30 bg-accent/10 px-3.5 py-2.5 text-sm leading-5 text-accent"
                >
                  {formError}
                </p>
              ) : null}

              <form
                noValidate
                onSubmit={(e) => void handleSubmit(e)}
                className="mt-5 space-y-4"
              >
                <AuthField
                  label="Kata sandi baru"
                  type="password"
                  name="newPassword"
                  value={newPassword}
                  onChange={(v) => {
                    setNewPassword(v);
                    if (passwordError) setPasswordError(null);
                  }}
                  placeholder={`Minimal ${MIN_PASSWORD_LENGTH} karakter`}
                  autoComplete="new-password"
                  error={passwordError}
                  required
                  disabled={submitting}
                />

                <AuthField
                  label="Konfirmasi kata sandi baru"
                  type="password"
                  name="confirmPassword"
                  value={confirmPassword}
                  onChange={(v) => {
                    setConfirmPassword(v);
                    if (confirmError) setConfirmError(null);
                  }}
                  placeholder="Ulangi kata sandi baru"
                  autoComplete="new-password"
                  error={confirmError}
                  required
                  disabled={submitting}
                />

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex h-[52px] w-full items-center justify-center gap-2 rounded-card bg-accent px-5 text-[15px] font-semibold text-white shadow-[var(--shadow-cta)] transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-60"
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
                    {submitting ? "Menyimpan..." : "Simpan Kata Sandi Baru"}
                  </span>
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </AuthStandaloneShell>
  );
}
