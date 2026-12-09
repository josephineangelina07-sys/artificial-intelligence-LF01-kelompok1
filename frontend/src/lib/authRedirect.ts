const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;

export type AuthPageMode = "login" | "register" | "magic-link" | "reset";

/**
 * Validates an internal redirect target for `/auth/callback?next=...` to
 * prevent open-redirect attacks. Only relative single-slash paths are allowed.
 */
export function sanitizeNextPath(raw: string | null | undefined): string {
  if (!raw) {
    return "/";
  }
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    CONTROL_CHAR_RE.test(trimmed)
  ) {
    return "/";
  }
  return trimmed;
}

/** Builds the Supabase OAuth `redirectTo` URL pointing to `/auth/callback`. */
export function buildOAuthCallbackUrl(
  origin: string,
  nextPath?: string | null,
): string {
  const cleanOrigin = origin.replace(/\/+$/, "");
  const safeNext = sanitizeNextPath(nextPath);
  if (safeNext === "/") {
    return `${cleanOrigin}/auth/callback`;
  }
  return `${cleanOrigin}/auth/callback?next=${encodeURIComponent(safeNext)}`;
}

/**
 * Builds a `/login` URL with safe `?next=` and optional `?mode=` parameters,
 * stripping `/login` and `/auth/*` targets to prevent redirect loops.
 */
export function buildLoginUrl(
  nextPath?: string | null,
  mode?: AuthPageMode,
): string {
  const safeNext = sanitizeNextPath(nextPath);
  const params = new URLSearchParams();

  if (
    safeNext !== "/" &&
    !safeNext.startsWith("/login") &&
    !safeNext.startsWith("/auth/")
  ) {
    params.set("next", safeNext);
  }

  if (mode && mode !== "login") {
    params.set("mode", mode);
  }

  const query = params.toString();
  return query ? `/login?${query}` : "/login";
}

/**
 * Maps a sanitized internal route to a concise Bahasa Indonesia context line
 * explaining where the user will return after signing in.
 */
export function describeNextDestination(nextPath: string): string | null {
  const safeNext = sanitizeNextPath(nextPath);
  if (safeNext.startsWith("/saved")) {
    return "Setelah masuk, kamu akan kembali ke daftar berita Tersimpan.";
  }
  if (safeNext.startsWith("/account")) {
    return "Setelah masuk, kamu akan kembali ke pengaturan Akun.";
  }
  if (safeNext.startsWith("/stories/")) {
    return "Setelah masuk, kamu akan kembali ke berita yang sedang kamu baca.";
  }
  if (safeNext.startsWith("/search")) {
    return "Setelah masuk, kamu akan kembali ke halaman Pencarian.";
  }
  return null;
}
