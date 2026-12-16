const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const MIN_PASSWORD_LENGTH = 8;

const DEFAULT_AUTH_ERROR =
  "Terjadi kendala saat memproses permintaan masuk. Silakan coba lagi.";

/**
 * Maps Supabase Auth error messages into clear, actionable Bahasa Indonesia copy.
 */
export function mapSupabaseAuthError(
  rawMessage: string | null | undefined,
  fallback: string = DEFAULT_AUTH_ERROR,
): string {
  const msg = rawMessage?.trim();
  if (!msg) {
    return fallback;
  }

  const lower = msg.toLowerCase();

  if (lower.includes("invalid login credentials")) {
    return "Email atau kata sandi belum sesuai. Periksa kembali atau gunakan lupa kata sandi.";
  }
  if (lower.includes("email not confirmed")) {
    return "Email belum diverifikasi. Periksa kotak masuk atau folder spam kamu.";
  }
  if (
    lower.includes("user already registered") ||
    lower.includes("already been registered")
  ) {
    return "Email ini sudah terdaftar. Silakan masuk menggunakan kata sandi atau Google.";
  }
  if (
    lower.includes("password should be at least") ||
    lower.includes("weak password")
  ) {
    return `Kata sandi minimal ${MIN_PASSWORD_LENGTH} karakter.`;
  }
  if (
    lower.includes("rate limit") ||
    lower.includes("too many requests") ||
    lower.includes("for security purposes, you can only request this after")
  ) {
    return "Terlalu banyak percobaan dalam waktu singkat. Tunggu sebentar lalu coba lagi.";
  }
  if (
    lower.includes("email logins are disabled") ||
    lower.includes("signups not allowed")
  ) {
    return "Masuk dengan email belum diaktifkan di proyek ini. Gunakan Google untuk sementara.";
  }
  if (
    lower.includes("expired") ||
    lower.includes("otp") ||
    lower.includes("token has expired") ||
    lower.includes("invalid token")
  ) {
    return "Tautan masuk atau verifikasi sudah kedaluwarsa. Silakan minta tautan baru.";
  }
  if (lower.includes("new password should be different")) {
    return "Kata sandi baru harus berbeda dari kata sandi sebelumnya.";
  }
  if (lower.includes("unable to validate email address")) {
    return "Format alamat email belum valid.";
  }

  return msg;
}

/** Validates an email address input and returns a Bahasa Indonesia error or null. */
export function validateEmail(email: string): string | null {
  const trimmed = email.trim();
  if (!trimmed) {
    return "Alamat email wajib diisi.";
  }
  if (!EMAIL_REGEX.test(trimmed)) {
    return "Masukkan alamat email yang valid (contoh: nama@domain.com).";
  }
  return null;
}

/** Validates a password input; enforces minimum length when signing up or resetting. */
export function validatePassword(
  password: string,
  options?: { isSignUp?: boolean },
): string | null {
  if (!password) {
    return "Kata sandi wajib diisi.";
  }
  if (options?.isSignUp && password.length < MIN_PASSWORD_LENGTH) {
    return `Kata sandi minimal ${MIN_PASSWORD_LENGTH} karakter.`;
  }
  return null;
}
