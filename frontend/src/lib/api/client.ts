import type { ApiEnvelope, ApiErrorCode } from "./types";

/** Thrown for any non-success API response, carrying the backend error code. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly details?: unknown;

  constructor(
    status: number,
    code: ApiErrorCode,
    message: string,
    details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/**
 * In the browser, call this app's own origin: `next.config.ts` proxies
 * `/api/*` to the backend. On the server (Server Components, Route Handlers)
 * there is no origin to be relative to, so call the backend directly.
 */
export function apiBaseUrl(): string {
  if (typeof window !== "undefined") {
    return "";
  }
  return (process.env.BACKEND_URL ?? "http://localhost:3006").replace(
    /\/+$/,
    "",
  );
}

export interface ApiRequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  /** Supabase access token; required by endpoints that need login. */
  accessToken?: string | null;
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  signal?: AbortSignal;
}

export function buildApiUrl(
  path: string,
  query?: ApiRequestOptions["query"],
): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined) {
      params.set(key, String(value));
    }
  }
  const qs = params.toString();
  return `${apiBaseUrl()}/api/v1${path}${qs ? `?${qs}` : ""}`;
}

export function buildHeaders(options: ApiRequestOptions): HeadersInit {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (options.accessToken) {
    headers["Authorization"] = `Bearer ${options.accessToken}`;
  }
  return headers;
}

/** Calls `/api/v1${path}` and unwraps the `{ success, data, error }` envelope. */
export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const response = await fetch(buildApiUrl(path, options.query), {
    method: options.method ?? "GET",
    headers: buildHeaders(options),
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: options.signal,
    cache: "no-store",
  });

  let envelope: ApiEnvelope<T> | null = null;
  try {
    envelope = (await response.json()) as ApiEnvelope<T>;
  } catch {
    // Non-JSON body (e.g. backend down behind the proxy): handled below.
  }

  if (!envelope) {
    throw new ApiError(
      response.status,
      "INTERNAL_ERROR",
      `Unexpected response from API (HTTP ${response.status})`,
    );
  }
  if (!envelope.success) {
    throw new ApiError(
      response.status,
      envelope.error.code,
      envelope.error.message,
      envelope.error.details,
    );
  }
  return envelope.data;
}
