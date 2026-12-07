"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, use, useState } from "react";
import { browser } from "react-dom";
import { FeedSkeleton, StateCard } from "@/components/AppShell";
import { EyeIcon, EyeOffIcon } from "@/components/icons";
import { getMe } from "@/lib/api";
import { authKey, tokenOf, useAuth } from "@/lib/auth";
import { describeError } from "@/lib/errors";
import { formatWibTime } from "@/lib/format";
import { getSupabase } from "@/lib/supabase";
import { useApi } from "@/lib/useApi";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const bigPrimary =
  "w-full h-[52px] rounded-[12px] bg-accent text-white shadow-cta font-button text-[15px] font-semibold inline-flex items-center justify-center press-btn disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-card";
const bigSecondary =
  "w-full h-[48px] rounded-[12px] bg-paper border border-line-strong text-ink font-button text-[14px] font-semibold inline-flex items-center justify-center gap-2 hover:border-ink press-btn disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

export function MasukView() {
  use(browser("The Akun page shows the reader's login session."));
  const auth = useAuth();

  return (
    <main
      id="main-content"
      className="flex-1 px-[20px] pb-24 flex flex-col gap-4"
    >
      {auth.status === "loading" ? (
        <FeedSkeleton label="Memuat akun…" />
      ) : auth.status === "unavailable" ? (
        <StateCard label="Login belum dikonfigurasi" tone="accent">
          Salin frontend/.env.example ke .env.local lalu isi
          NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_ANON_KEY. Halaman
          publik (Beranda, Topik, Detail Berita) tetap bisa dipakai tanpa login.
        </StateCard>
      ) : auth.status === "signed-in" ? (
        <SignedIn />
      ) : (
        <SignInForm />
      )}
    </main>
  );
}

function SignedIn() {
  const auth = useAuth();
  const token = tokenOf(auth);
  const me = useApi(token ? `me:${authKey(auth)}` : null, () => getMe(token));
  const email =
    me.data?.email ??
    (auth.status === "signed-in" ? auth.session.user.email : undefined);

  return (
    <section className="bg-card border border-line rounded-[16px] shadow-card p-5 flex flex-col gap-4 text-left">
      <div className="flex flex-col gap-1">
        <span className="font-button text-[12px] font-semibold text-source-text">
          Akun aktif
        </span>
        <h2 className="font-headline text-[20px] leading-[28px] tracking-[-0.01em] font-semibold text-ink break-all">
          {me.data?.displayName ?? email}
        </h2>
        {me.data?.displayName && (
          <span className="font-meta text-[12px] text-ink-soft break-all">
            {email}
          </span>
        )}
      </div>

      <div className="bg-bubble-agent border border-line rounded-[12px] p-3.5 flex flex-col gap-1">
        <span className="font-button text-[12px] font-semibold text-ink-soft">
          Kuota harian Anda
        </span>
        {me.loading ? (
          <p className="font-body text-[14px] text-ink-soft">Memuat…</p>
        ) : me.error !== undefined ? (
          <p className="font-body text-[14px] leading-[22px] text-accent">
            {describeError(me.error)}{" "}
            <button
              type="button"
              onClick={me.reload}
              className="underline font-semibold"
            >
              Coba lagi
            </button>
          </p>
        ) : (
          me.data && (
            <>
              <p className="font-body text-[14px] leading-[22px] text-ink">
                Sisa {me.data.quota.remaining}/{me.data.quota.limit} pertanyaan
                AI hari ini · direset {formatWibTime(me.data.quota.resetsAt)}
              </p>
              <p className="font-body text-[14px] leading-[22px] text-ink">
                Topik saya:{" "}
                {me.data.topics.length > 0
                  ? me.data.topics.map((t) => t.name).join(", ")
                  : "belum ada"}{" "}
                ·{" "}
                <Link
                  href="/topik"
                  className="font-semibold text-accent underline"
                >
                  atur
                </Link>
              </p>
            </>
          )
        )}
      </div>

      <Link href="/tersimpan" className={bigPrimary}>
        Lihat berita tersimpan
      </Link>
      <button
        type="button"
        onClick={() => void getSupabase().auth.signOut()}
        className={bigSecondary}
      >
        Keluar dari akun
      </button>
    </section>
  );
}

function SignInForm() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<{ email?: boolean; password?: boolean }>(
    {},
  );
  const [busy, setBusy] = useState<"form" | "google" | null>(null);
  const [message, setMessage] = useState<{
    tone: "error" | "info";
    text: string;
  } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const emailOk = EMAIL_RE.test(email.trim());
    const passwordOk = password.length >= 8;
    setErrors({ email: !emailOk, password: !passwordOk });
    if (!emailOk || !passwordOk) return;

    setBusy("form");
    setMessage(null);
    const supabase = getSupabase();
    const credentials = { email: email.trim(), password };
    const { data, error } =
      mode === "login"
        ? await supabase.auth.signInWithPassword(credentials)
        : await supabase.auth.signUp(credentials);
    setBusy(null);
    if (error) {
      setMessage({ tone: "error", text: error.message });
      return;
    }
    if (!data.session) {
      setMessage({
        tone: "info",
        text: "Akun dibuat. Cek email Anda untuk konfirmasi, lalu masuk.",
      });
      setMode("login");
      return;
    }
    router.push("/");
  }

  async function google() {
    setBusy("google");
    setMessage(null);
    const { error } = await getSupabase().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/` },
    });
    if (error) {
      setBusy(null);
      setMessage({ tone: "error", text: error.message });
    }
  }

  const inputClass =
    "h-[48px] w-full rounded-[12px] border border-line-strong bg-paper px-3.5 font-body text-[15px] text-ink placeholder:text-ink-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:border-accent";

  return (
    <section className="bg-card border border-line rounded-[16px] shadow-card p-5 flex flex-col gap-4 text-left">
      <div className="flex flex-col gap-1.5">
        <h2 className="font-heading text-[20px] leading-[28px] tracking-[-0.01em] font-semibold text-ink">
          Akun NewsBit
        </h2>
        <p className="font-body text-[15px] leading-[23px] text-ink-soft text-pretty">
          Masuk untuk menyimpan berita penting, bertanya ke AI agent, dan
          memilih topik favorit.
        </p>
      </div>

      <div
        role="group"
        aria-label="Pilih mode akun"
        className="grid grid-cols-2 rounded-[12px] border border-line-strong bg-paper p-1 gap-1"
      >
        {(
          [
            ["login", "Masuk"],
            ["register", "Daftar"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={mode === value}
            onClick={() => {
              setMode(value);
              setErrors({});
              setMessage(null);
            }}
            className="min-h-10 rounded-[8px] font-button text-[14px] font-semibold text-ink-soft aria-pressed:bg-ink aria-pressed:text-card press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {label}
          </button>
        ))}
      </div>

      <form noValidate onSubmit={submit} className="flex flex-col gap-3.5">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="auth-email"
            className="font-button text-[14px] font-semibold text-ink"
          >
            Email
          </label>
          <input
            id="auth-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            spellCheck={false}
            autoCapitalize="none"
            placeholder="nama@email.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={errors.email || undefined}
            aria-describedby={errors.email ? "email-error" : undefined}
            className={inputClass}
          />
          {errors.email && (
            <p
              id="email-error"
              role="alert"
              className="font-body text-[13px] text-accent font-semibold"
            >
              Masukkan alamat email yang valid.
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="auth-password"
            className="font-button text-[14px] font-semibold text-ink"
          >
            Kata sandi
          </label>
          <div className="relative flex items-center">
            <input
              id="auth-password"
              type={showPassword ? "text" : "password"}
              autoComplete={
                mode === "login" ? "current-password" : "new-password"
              }
              placeholder="Minimal 8 karakter"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={errors.password || undefined}
              aria-describedby={errors.password ? "password-error" : undefined}
              className={`${inputClass} pr-12`}
            />
            <button
              type="button"
              aria-pressed={showPassword}
              aria-label={
                showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"
              }
              onClick={() => setShowPassword((s) => !s)}
              className="absolute right-0 size-11 inline-flex items-center justify-center text-ink-soft hover:text-ink rounded-full press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {showPassword ? <EyeOffIcon size={18} /> : <EyeIcon size={18} />}
            </button>
          </div>
          {errors.password && (
            <p
              id="password-error"
              role="alert"
              className="font-body text-[13px] text-accent font-semibold"
            >
              Kata sandi minimal 8 karakter.
            </p>
          )}
        </div>

        {message && (
          <p
            role={message.tone === "error" ? "alert" : "status"}
            className={`font-body text-[13px] leading-[20px] font-semibold ${
              message.tone === "error" ? "text-accent" : "text-source-text"
            }`}
          >
            {message.text}
          </p>
        )}

        <button type="submit" disabled={busy !== null} className={bigPrimary}>
          {busy === "form"
            ? mode === "login"
              ? "Memproses masuk…"
              : "Membuat akun…"
            : mode === "login"
              ? "Masuk dengan email"
              : "Buat akun gratis"}
        </button>
      </form>

      <div className="flex items-center gap-3">
        <div className="flex-1 h-px bg-line" />
        <span className="font-body text-[12px] text-ink-soft">atau</span>
        <div className="flex-1 h-px bg-line" />
      </div>

      <button
        type="button"
        disabled={busy !== null}
        onClick={() => void google()}
        className={bigSecondary}
      >
        {busy === "google" ? "Menghubungkan ke Google…" : "Masuk dengan Google"}
      </button>

      <div className="pt-2 border-t border-line text-center">
        <Link
          href="/"
          className="min-h-11 w-full inline-flex items-center justify-center font-button text-[14px] font-semibold text-accent hover:underline rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Lanjut sebagai tamu
        </Link>
      </div>
    </section>
  );
}
