import { ApiError } from "./api";

/** Reader-facing message for a failed API call. */
export function describeError(err: unknown): string {
  if (err instanceof ApiError) {
    switch (err.code) {
      case "UNAUTHORIZED":
      case "TOKEN_EXPIRED":
        return "Sesi Anda berakhir. Silakan masuk lagi.";
      case "NOT_FOUND":
        return "Data tidak ditemukan.";
      case "RATE_LIMITED":
        return "Terlalu banyak permintaan. Coba lagi sebentar lagi.";
      case "VALIDATION_ERROR":
        return `Permintaan tidak valid: ${err.message}`;
      case "AI_PROVIDER_ERROR":
        return "Layanan AI sedang bermasalah. Coba lagi nanti.";
      default:
        return `Server bermasalah (${err.status}). Coba lagi nanti.`;
    }
  }
  return "Tidak bisa terhubung ke server. Periksa koneksi Anda lalu coba lagi.";
}

export function isAuthError(err: unknown): boolean {
  return (
    err instanceof ApiError &&
    (err.code === "UNAUTHORIZED" || err.code === "TOKEN_EXPIRED")
  );
}
