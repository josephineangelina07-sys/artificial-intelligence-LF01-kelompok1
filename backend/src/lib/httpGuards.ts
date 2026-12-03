import type { RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { fail } from "./envelope.js";

export const DEFAULT_PUBLIC_RATE_LIMIT_PER_MINUTE = 120;
export const DEFAULT_INGEST_RATE_LIMIT_PER_MINUTE = 6;

export interface RateLimitConfig {
  /** Requests per minute per IP for public read routes. */
  publicPerMinute?: number;
  /** Requests per minute per IP for `/internal/ingest`. */
  ingestPerMinute?: number;
}

/**
 * Per-IP limiter for abuse protection. Distinct from **DailyQuota**: it answers
 * with the standard `RATE_LIMITED` envelope but without `resetsAt`, which is
 * reserved for the per-User AI allowance.
 */
export function createPerMinuteRateLimiter(limit: number): RequestHandler {
  return rateLimit({
    windowMs: 60_000,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, res) => {
      res
        .status(429)
        .json(fail("RATE_LIMITED", "Too many requests, please slow down"));
    },
  });
}

function parsePositiveInt(
  name: string,
  raw: string | undefined,
  fallback: number,
): number {
  if (raw === undefined || raw.trim() === "") {
    return fallback;
  }
  const value = Number(raw.trim());
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(
      `Invalid ${name} value "${raw}"; expected a positive integer`,
    );
  }
  return value;
}

export function parseRateLimitConfig(
  env: NodeJS.ProcessEnv,
): Required<RateLimitConfig> {
  return {
    publicPerMinute: parsePositiveInt(
      "RATE_LIMIT_PUBLIC_PER_MINUTE",
      env["RATE_LIMIT_PUBLIC_PER_MINUTE"],
      DEFAULT_PUBLIC_RATE_LIMIT_PER_MINUTE,
    ),
    ingestPerMinute: parsePositiveInt(
      "RATE_LIMIT_INGEST_PER_MINUTE",
      env["RATE_LIMIT_INGEST_PER_MINUTE"],
      DEFAULT_INGEST_RATE_LIMIT_PER_MINUTE,
    ),
  };
}

/**
 * Parses `TRUST_PROXY` into a value for Express's `trust proxy` setting:
 * unset or "false" disables it, "true" trusts every hop, a number trusts that
 * many hops, and anything else is passed through as an address/subnet list.
 */
export function parseTrustProxy(
  raw: string | undefined,
): boolean | number | string {
  if (raw === undefined || raw.trim() === "") {
    return false;
  }
  const normalized = raw.trim();
  if (normalized.toLowerCase() === "false") {
    return false;
  }
  if (normalized.toLowerCase() === "true") {
    return true;
  }
  if (/^\d+$/.test(normalized)) {
    return Number(normalized);
  }
  return normalized;
}
