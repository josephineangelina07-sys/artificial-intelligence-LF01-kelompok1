# Subjects API contract

Shared by tickets 03–08 so backend and frontend can be built in parallel. All
responses use the existing `ok()` / `AppError` envelope (`{ data }` or
`{ error: { code, message, details } }`). Field names here are binding; change
this file first if one must change.

## SubjectSummary

```ts
type SubjectStatus = "REQUESTED" | "COLLECTING" | "SYNTHESISING" | "READY" | "FAILED";
type SubjectFailureReason = "NOT_ENOUGH_COVERAGE" | "SEARCH_FAILED" | "SYNTHESIS_FAILED" | "ABANDONED";

interface SubjectSummary {
  id: string;
  title: string;
  status: SubjectStatus;
  failureReason: SubjectFailureReason | null; // only when FAILED
  lastCollectedAt: string | null;             // ISO; null until first READY
  isRefreshing: boolean;                      // READY and a refresh job holds the lease
  storyCount: number;
}
```

The creator, payer, key, units and lease are never exposed.

## Story card

The existing Story card (`toStoryCard`, `STORY_CARD_SELECT`) gains:

```ts
subject: { id: string; title: string } | null; // set for a Subject Story
```

A Subject Story has `topic: null`, `customTopic: null`, `continuesFrom: null`,
and `digestDate` = the WIB date of the Story's `updatedAt`.

`GET /stories/:id` (Story detail) also returns `subject: { id, title } | null`
(ticket 05); the frontend uses it to label the detail page.

A failed or skipped refresh of a READY Subject must leave it READY with
`isRefreshing: false` (ticket 06), or the Subject page keeps polling.

## Endpoints (under `/api/v1`)

### `POST /subjects` (auth) — ticket 03, 04
Body `{ keyword: string }`.

| Status | When | `data` |
| --- | --- | --- |
| 200 | existing Subject reused (no charge; may start a free refresh if stale) | `{ subject: SubjectSummary, created: false, quota: QuotaStatus }` |
| 202 | new Subject created, units reserved | `{ subject: SubjectSummary, created: true, quota: QuotaStatus }` |
| 400 `VALIDATION_ERROR` | keyword too short/long after normalization | details `{ reason: "too_short" \| "too_long" }` |
| 422 `SUBJECT_REFUSED` | guard refused | — |
| 502 `SUBJECT_GUARD_FAILED` | guard LLM failed (no charge) | — |
| 503 `SUBJECTS_UNAVAILABLE` | no web search key or no LLM configured | — |
| 503 `SUBJECT_CEILING_REACHED` | global daily job ceiling reached (ticket 04) | — |
| 429 `RATE_LIMITED` | not enough DailyQuota (existing convention) | `QuotaStatus` |

### `GET /subjects/:id` (public, optional auth) — ticket 03, 06
`200 { subject: SubjectSummary, stories: StoryCard[] }`, Stories most recently
updated first, at most `SUBJECT_STORY_LIMIT`. 404 `NOT_FOUND` if missing.
A signed-in open updates `lastOpenedAt` and may start a refresh (ticket 06).

### `POST /subjects/:id/retry` (auth) — ticket 04
Only on a FAILED Subject. `202 { subject, created: false, quota }`. 409
`SUBJECT_NOT_FAILED` otherwise (including while a job runs). Same 429/503
rules as creation.

### `GET /stories?q=` (search, existing) — ticket 05
Adds to the existing `{ items, pagination }`, on every response including
with a `topic` filter (where `subjects` may be `[]`); `quota` is never null for
a signed-in caller:

```ts
subjects: SubjectSummary[];            // READY Subjects whose title matches q, at most 5
subjectCreation: {
  quotaCost: number;
  available: boolean;                  // web search + LLM configured and ceiling not reached
  quota: QuotaStatus | null;           // null for Guests
};
```

`items` also includes matching Subject Stories (card `subject` set).

## Frontend status labels (ticket 08)

REQUESTED → "menunggu", COLLECTING → "mengumpulkan", SYNTHESISING →
"merangkum", READY → "siap", FAILED → "gagal". NOT_ENOUGH_COVERAGE shows
"belum ada cukup berita terbaru tentang ini". Poll every few seconds while
status is not READY/FAILED or `isRefreshing` is true.
