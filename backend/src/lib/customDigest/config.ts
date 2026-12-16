import { parsePositiveIntEnv } from "../factCheck/config.js";

/** DailyQuota units one Custom Topic request costs (ADR-0015). */
export const DEFAULT_CUSTOM_DIGEST_QUOTA_COST = 5;
/** Most articles one Custom Digest collects. Tavily returns at most 20. */
export const DEFAULT_CUSTOM_DIGEST_MAX_ARTICLES = 20;
/** Most Stories one Custom Digest holds. */
export const DEFAULT_CUSTOM_DIGEST_MAX_STORIES = 5;
/** Days a Custom Digest is kept before it is hidden and deleted. */
export const DEFAULT_CUSTOM_DIGEST_RETENTION_DAYS = 30;
/**
 * How long a request may stay in progress before it counts as abandoned
 * (failed and refunded). Search, extraction and synthesis normally finish
 * well inside it.
 */
export const CUSTOM_DIGEST_LEASE_MS = 10 * 60_000;
/** Articles are taken from this window before the request. */
export const CUSTOM_DIGEST_FRESHNESS_MS = 24 * 60 * 60_000;
export const CUSTOM_DIGEST_EXTRACT_CONCURRENCY = 5;
export const CUSTOM_TOPIC_MIN_LENGTH = 2;
export const CUSTOM_TOPIC_MAX_LENGTH = 60;

export interface CustomDigestConfig {
  quotaCost: number;
  maxArticles: number;
  maxStories: number;
  retentionDays: number;
}

export function readCustomDigestConfigFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): CustomDigestConfig {
  return {
    quotaCost: parsePositiveIntEnv(
      env["CUSTOM_DIGEST_QUOTA_COST"],
      DEFAULT_CUSTOM_DIGEST_QUOTA_COST,
      "CUSTOM_DIGEST_QUOTA_COST",
    ),
    maxArticles: Math.min(
      parsePositiveIntEnv(
        env["CUSTOM_DIGEST_MAX_ARTICLES"],
        DEFAULT_CUSTOM_DIGEST_MAX_ARTICLES,
        "CUSTOM_DIGEST_MAX_ARTICLES",
      ),
      DEFAULT_CUSTOM_DIGEST_MAX_ARTICLES,
    ),
    maxStories: parsePositiveIntEnv(
      env["CUSTOM_DIGEST_MAX_STORIES"],
      DEFAULT_CUSTOM_DIGEST_MAX_STORIES,
      "CUSTOM_DIGEST_MAX_STORIES",
    ),
    retentionDays: parsePositiveIntEnv(
      env["CUSTOM_DIGEST_RETENTION_DAYS"],
      DEFAULT_CUSTOM_DIGEST_RETENTION_DAYS,
      "CUSTOM_DIGEST_RETENTION_DAYS",
    ),
  };
}

/** Trims and collapses whitespace; case is kept for display. */
export function normalizeCustomTopicSubject(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}
