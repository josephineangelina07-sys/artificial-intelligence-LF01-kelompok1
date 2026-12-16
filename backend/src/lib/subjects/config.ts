import { parsePositiveIntEnv } from "../factCheck/config.js";

// Tunable knobs for shared Subjects (ADR-0017). Every value can be set by
// environment variable without a deploy.

/** DailyQuota units one Subject creation or retry costs. */
export const DEFAULT_SUBJECT_QUOTA_COST = 2;
/** A READY Subject older than this is refreshed when a signed-in User opens it. */
export const DEFAULT_SUBJECT_FRESHNESS_HOURS = 6;
/** Articles are collected from this window before the job starts. */
export const DEFAULT_SUBJECT_WINDOW_HOURS = 48;
/** Most articles one job collects. Tavily returns at most 20. */
export const DEFAULT_SUBJECT_MAX_ARTICLES = 20;
/** Most Stories one job synthesizes. */
export const DEFAULT_SUBJECT_MAX_STORIES = 5;
/** Minimum coverage: fewer usable articles fails as NOT_ENOUGH_COVERAGE. */
export const DEFAULT_SUBJECT_MIN_ARTICLES = 3;
/** Minimum coverage: fewer distinct Publishers fails as NOT_ENOUGH_COVERAGE. */
export const DEFAULT_SUBJECT_MIN_PUBLISHERS = 2;
/** A Subject nobody opens for this long is deleted. */
export const DEFAULT_SUBJECT_RETENTION_DAYS = 30;
/** Jobs (creations, retries and refreshes) allowed per WIB day, system-wide. */
export const DEFAULT_SUBJECT_DAILY_JOB_CEILING = 50;
/** Most Stories `GET /subjects/:id` lists, most recently updated first. */
export const DEFAULT_SUBJECT_STORY_LIMIT = 20;
/** How long a job may hold its lease before it counts as abandoned. */
export const SUBJECT_LEASE_MS = 10 * 60_000;

export interface SubjectConfig {
  quotaCost: number;
  freshnessMs: number;
  windowMs: number;
  maxArticles: number;
  maxStories: number;
  minArticles: number;
  minPublishers: number;
  retentionDays: number;
  dailyJobCeiling: number;
  storyLimit: number;
}

export const DEFAULT_SUBJECT_CONFIG: SubjectConfig = {
  quotaCost: DEFAULT_SUBJECT_QUOTA_COST,
  freshnessMs: DEFAULT_SUBJECT_FRESHNESS_HOURS * 3_600_000,
  windowMs: DEFAULT_SUBJECT_WINDOW_HOURS * 3_600_000,
  maxArticles: DEFAULT_SUBJECT_MAX_ARTICLES,
  maxStories: DEFAULT_SUBJECT_MAX_STORIES,
  minArticles: DEFAULT_SUBJECT_MIN_ARTICLES,
  minPublishers: DEFAULT_SUBJECT_MIN_PUBLISHERS,
  retentionDays: DEFAULT_SUBJECT_RETENTION_DAYS,
  dailyJobCeiling: DEFAULT_SUBJECT_DAILY_JOB_CEILING,
  storyLimit: DEFAULT_SUBJECT_STORY_LIMIT,
};

export function readSubjectConfigFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): SubjectConfig {
  const int = (name: string, fallback: number) =>
    parsePositiveIntEnv(env[name], fallback, name);
  return {
    quotaCost: int("SUBJECT_QUOTA_COST", DEFAULT_SUBJECT_QUOTA_COST),
    freshnessMs:
      int("SUBJECT_FRESHNESS_HOURS", DEFAULT_SUBJECT_FRESHNESS_HOURS) *
      3_600_000,
    windowMs:
      int("SUBJECT_WINDOW_HOURS", DEFAULT_SUBJECT_WINDOW_HOURS) * 3_600_000,
    maxArticles: Math.min(
      int("SUBJECT_MAX_ARTICLES", DEFAULT_SUBJECT_MAX_ARTICLES),
      DEFAULT_SUBJECT_MAX_ARTICLES,
    ),
    maxStories: int("SUBJECT_MAX_STORIES", DEFAULT_SUBJECT_MAX_STORIES),
    minArticles: int("SUBJECT_MIN_ARTICLES", DEFAULT_SUBJECT_MIN_ARTICLES),
    minPublishers: int(
      "SUBJECT_MIN_PUBLISHERS",
      DEFAULT_SUBJECT_MIN_PUBLISHERS,
    ),
    retentionDays: int(
      "SUBJECT_RETENTION_DAYS",
      DEFAULT_SUBJECT_RETENTION_DAYS,
    ),
    dailyJobCeiling: int(
      "SUBJECT_DAILY_JOB_CEILING",
      DEFAULT_SUBJECT_DAILY_JOB_CEILING,
    ),
    storyLimit: int("SUBJECT_STORY_LIMIT", DEFAULT_SUBJECT_STORY_LIMIT),
  };
}
