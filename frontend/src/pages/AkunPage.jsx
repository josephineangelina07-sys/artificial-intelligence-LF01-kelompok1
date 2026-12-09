import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useNewsBit } from '../context/NewsBitContext';
import AppShell from '../components/AppShell';
import QuotaRing from '../components/QuotaRing';
import DepthCard, { DepthLayer } from '../components/effects/DepthCard';
import RubberSegment from '../components/effects/RubberSegment';
import { ScrollBendItem } from '../components/effects/ScrollBend';
import { ArrowLeftIcon, EyeIcon, GoogleIcon } from '../components/Icons';

export default function AkunPage() {
  const {
    user,
    isLoggedIn,
    signIn,
    signOut,
    chatRemaining,
    maxChatQuota,
    topicRemaining,
    maxTopicQuota,
  } = useNewsBit();
  const navigate = useNavigate();

  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [emailError, setEmailError] = useState(false);
  const [passwordError, setPasswordError] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);

  const emailRef = useRef(null);
  const passwordRef = useRef(null);

  useEffect(() => {
    document.title = 'Akun — NewsBit';
  }, []);

  const handleModeChange = (nextMode) => {
    setMode(nextMode);
    setEmailError(false);
    setPasswordError(false);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const emailVal = email.trim();
    const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal);
    const pwValid = password.length >= 8;

    setEmailError(!emailValid);
    setPasswordError(!pwValid);

    if (!emailValid) {
      emailRef.current?.focus();
      return;
    }
    if (!pwValid) {
      passwordRef.current?.focus();
      return;
    }

    setSubmitting(true);
    window.setTimeout(() => {
      signIn(emailVal);
      navigate('/');
    }, 450);
  };

  const handleGoogleSignIn = () => {
    setGoogleSubmitting(true);
    window.setTimeout(() => {
      signIn('pembaca@newsbit.id');
      navigate('/');
    }, 450);
  };

  return (
    <AppShell skipLabel="Lewati ke akun">
      {/* Header */}
      <header className="px-[20px] pt-5 pb-3 flex items-center justify-between gap-2">
        <h1 className="font-display text-[32px] leading-[40px] tracking-[-0.02em] font-bold text-ink">
          Akun
        </h1>
        <Link
          to="/"
          className="min-h-11 px-2 -mr-2 inline-flex items-center gap-1.5 font-button text-[14px] font-semibold text-ink-soft hover:text-ink rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <ArrowLeftIcon size={18} />
          <span>Beranda</span>
        </Link>
      </header>

      <main id="main-content" className="flex-1 px-[20px] pb-24 flex flex-col gap-4">
        {isLoggedIn ? (
          <ScrollBendItem index={0}>
            <DepthCard maxRotation={4.5} maxTranslation={4}>
              <section className="bg-card border border-line rounded-[16px] p-5 flex flex-col gap-4 text-left">
                <DepthLayer depth={0.3}>
                  <div className="flex flex-col gap-1">
                    <span className="font-button text-[12px] font-semibold text-source-text">
                      Akun aktif
                    </span>
                    <h2 className="font-headline text-[20px] leading-[28px] tracking-[-0.01em] font-semibold text-ink break-all">
                      {user.email}
                    </h2>
                  </div>
                </DepthLayer>

                <DepthLayer depth={0.45}>
                  <div className="bg-bubble-agent border border-line rounded-[12px] p-3.5 flex flex-col gap-2">
                    <span className="font-button text-[12px] font-semibold text-ink-soft">
                      Kuota harian Anda
                    </span>
                    <div className="flex flex-col gap-1.5">
                      <QuotaRing
                        label="Pertanyaan AI"
                        remaining={chatRemaining}
                        max={maxChatQuota}
                        unit="pertanyaan"
                        size={17}
                        strokeWidth={2.25}
                      />
                      <QuotaRing
                        label="Topik kustom"
                        remaining={topicRemaining}
                        max={maxTopicQuota}
                        unit="topik"
                        size={17}
                        strokeWidth={2.25}
                      />
                    </div>
                    <p className="font-body text-[13px] leading-[19px] text-ink-soft pt-0.5">
                      Simpan &amp; pin berita lintas sesi aktif.
                    </p>
                  </div>
                </DepthLayer>

                <DepthLayer depth={0.3}>
                  <Link
                    to="/tersimpan"
                    className="w-full h-[52px] rounded-[12px] bg-accent text-white shadow-cta font-button text-[15px] font-semibold inline-flex items-center justify-center press-btn"
                  >
                    Lihat berita tersimpan
                  </Link>
                </DepthLayer>

                <button
                  type="button"
                  onClick={signOut}
                  className="w-full h-[48px] rounded-[12px] bg-paper border border-line-strong text-ink font-button text-[14px] font-semibold hover:border-ink press-btn"
                >
                  Keluar dari akun
                </button>
              </section>
            </DepthCard>
          </ScrollBendItem>
        ) : (
          <ScrollBendItem index={0}>
            <section className="bg-card border border-line rounded-[16px] shadow-card p-5 flex flex-col gap-4 text-left">
              <div className="flex flex-col gap-1.5">
                <h2 className="font-heading text-[20px] leading-[28px] tracking-[-0.01em] font-semibold text-ink">
                  Akun NewsBit
                </h2>
                <p className="font-body text-[15px] leading-[23px] text-ink-soft text-pretty">
                  Masuk untuk menyimpan berita penting, menyematkan jawaban AI, dan menambah kuota harian.
                </p>
              </div>

              {/* Mode Toggle (RubberSegment) */}
              <RubberSegment
                options={[
                  { value: 'login', label: 'Masuk' },
                  { value: 'register', label: 'Daftar' },
                ]}
                value={mode}
                onChange={handleModeChange}
                equalWidth
                squash={3}
                ariaLabel="Pilih mode akun"
                className="w-full rounded-[12px] border border-line-strong bg-paper p-1"
                thumbClassName="rounded-[8px] bg-ink"
                itemClassName="min-h-10 rounded-[8px] font-button text-[14px] font-semibold"
                activeItemClassName="text-card"
                inactiveItemClassName="text-ink-soft hover:text-ink"
              />

              {/* Email & Password Form */}
              <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-3.5">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="auth-email" className="font-button text-[14px] font-semibold text-ink">
                    Email
                  </label>
                  <input
                    ref={emailRef}
                    id="auth-email"
                    name="email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    spellCheck={false}
                    autoCapitalize="none"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama@email.com"
                    aria-describedby={emailError ? 'email-error' : undefined}
                    className="h-[48px] w-full rounded-[12px] border border-line-strong bg-paper px-3.5 font-body text-[15px] text-ink placeholder:text-ink-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:border-accent"
                  />
                  {emailError && (
                    <p id="email-error" role="alert" className="font-body text-[13px] text-accent font-semibold">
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
                      ref={passwordRef}
                      id="auth-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      minLength={8}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimal 8 karakter"
                      aria-describedby={passwordError ? 'password-error' : undefined}
                      className="h-[48px] w-full rounded-[12px] border border-line-strong bg-paper pl-3.5 pr-12 font-body text-[15px] text-ink placeholder:text-ink-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:border-accent"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                      aria-pressed={showPassword}
                      className="absolute right-0 size-11 inline-flex items-center justify-center text-ink-soft hover:text-ink rounded-full press-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      <EyeIcon hidden={showPassword} size={20} />
                    </button>
                  </div>
                  {passwordError && (
                    <p id="password-error" role="alert" className="font-body text-[13px] text-accent font-semibold">
                      Kata sandi minimal 8 karakter.
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting || googleSubmitting}
                  className="w-full h-[52px] rounded-[12px] bg-accent text-white shadow-cta font-button text-[15px] font-semibold inline-flex items-center justify-center press-btn disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                >
                  {submitting
                    ? mode === 'login'
                      ? 'Memproses masuk…'
                      : 'Membuat akun…'
                    : mode === 'login'
                      ? 'Masuk dengan email'
                      : 'Buat akun gratis'}
                </button>
              </form>

              {/* Divider */}
              <div className="flex items-center gap-3">
                <div className="flex-1 h-px bg-line" />
                <span className="font-body text-[12px] text-ink-soft">atau</span>
                <div className="flex-1 h-px bg-line" />
              </div>

              {/* Google OAuth */}
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={submitting || googleSubmitting}
                className="w-full h-[48px] rounded-[12px] bg-paper border border-line-strong text-ink font-button text-[14px] font-semibold inline-flex items-center justify-center gap-2 hover:border-ink press-btn disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <GoogleIcon size={18} />
                <span>{googleSubmitting ? 'Menghubungkan ke Google…' : 'Masuk dengan Google'}</span>
              </button>

              {/* Guest Link */}
              <div className="pt-2 border-t border-line text-center">
                <Link
                  to="/"
                  className="min-h-11 w-full inline-flex items-center justify-center font-button text-[14px] font-semibold text-accent hover:underline rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  Lanjut sebagai tamu
                </Link>
              </div>
            </section>
          </ScrollBendItem>
        )}
      </main>
    </AppShell>
  );
}
