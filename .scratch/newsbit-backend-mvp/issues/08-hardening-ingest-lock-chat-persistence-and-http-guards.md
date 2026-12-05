# 08: Hardening — Ingest Lock, Atomic Chat Persistence & HTTP Guards

**What to build:** Close the robustness gaps found after Wave 1. Make `POST /api/v1/internal/ingest` single-flight across processes. Persist a chat turn's `USER` and `ASSISTANT` **ChatMessage**s only when the stream succeeds, so failed AI calls leave no orphaned user turns. Add baseline HTTP guards: per-IP rate limiting and security headers. Restore root repo hygiene files.

**Blocked by:** 07: Atomic DailyQuota Enforcement, Burst Protection & Failure Refund

**Status:** ready-for-agent

## Background

- Single-flight protection exists only inside the in-process cron (`isRunning` in `backend/src/lib/ingest/cron.ts`). The GitHub Actions schedule, a manual `workflow_dispatch` or a curl retry can all hit `POST /internal/ingest` at the same time. Overlapping runs on the same `digestDate` race during clustering and can create duplicate **Story** rows.
- `POST /stories/:id/chat/messages` creates the `USER` **ChatMessage** before the stream opens (`backend/src/routes/chat.ts`, `userMessage = await deps.prisma.chatMessage.create(...)`). When the LLM fails, quota is refunded but the `USER` message stays without a reply. The next request's history then holds two consecutive `user` turns, and `GET /stories/:id/chat` shows an unanswered question.
- No request rate limiting exists outside **DailyQuota**, and no security headers are set.
- Root `README.md` is deleted in the working tree, and the root `.gitignore` was removed in `9164fdd`. Only `backend/.gitignore` protects secrets, so a root-level `.env` would not be ignored.

## Acceptance criteria

### Ingest single-flight
- [x] `runIngestPipeline` (`backend/src/lib/ingest/pipeline.ts`) acquires a Postgres session-level advisory lock with `pg_try_advisory_lock` and a fixed app-wide key before doing any work, and always releases it in `finally`. The lock must be acquired and released on the same connection: use one interactive transaction with `pg_try_advisory_xact_lock`, or a dedicated connection.
- [x] When the lock is already held, `POST /api/v1/internal/ingest` returns `409 CONFLICT` with message `"Ingest already running"` and does no RSS or LLM work.
- [x] The in-process cron goes through the same lock. A cron tick that finds the lock held logs a warning and skips, and is not reported as an error.
- [x] The secret check (`403`) still runs before the lock is attempted.

### Atomic chat turn persistence
- [x] The `USER` message id is pre-generated with `randomUUID()` and sent in `message_start.userMessageId` as today. The `USER` row is **not** inserted before streaming.
- [x] On success, the `USER` and `ASSISTANT` **ChatMessage**s are inserted in the same transaction that bumps `ChatThread.updatedAt`. `USER` must sort before `ASSISTANT` (keep using the existing `sequence` ordering).
- [x] On any failure before `message_end` (pre-stream error, mid-stream error, empty answer, client disconnect), no **ChatMessage** rows are written for that turn. The existing **DailyQuota** refund behavior is unchanged.
- [x] A **ChatThread** created lazily for a first turn that then fails may remain with zero messages. `GET /stories/:id/chat` must still return its `threadId` with `messages: []`.

### HTTP guards
- [x] Add `helmet` with defaults suitable for a JSON API, mounted in `createApp` before routes.
- [x] Add per-IP rate limiting with `express-rate-limit`, using the standard envelope `429 RATE_LIMITED` and no `resetsAt` (that field is reserved for **DailyQuota**):
  - public read routes (`/digest`, `/stories/:id`, `/topics`): default 120 requests/minute
  - `/internal/ingest`: default 6 requests/minute
  - `/health`: excluded
- [x] Limits are configurable through `createApp(deps)` so tests can inject small values. Optional env overrides: `RATE_LIMIT_PUBLIC_PER_MINUTE`, `RATE_LIMIT_INGEST_PER_MINUTE`.
- [x] `app.set("trust proxy", ...)` is configurable via env `TRUST_PROXY` (default off), so the limiter keys on the real client IP behind a reverse proxy.

### Repo hygiene
- [x] Restore `README.md` at the repo root with a short project description and a pointer to `backend/` setup (`.env`, migrate, seed, `npm run dev`, `npm test` with a `*_test` `DATABASE_URL`).
- [x] Add a root `.gitignore` covering at least `.env`, `.env.*` (except `.env.example`), `node_modules/`, and OS/editor noise.

### Tests (HTTP seam via `createApp(deps)`)
- [x] Two concurrent `POST /internal/ingest` calls with a slow fake **StorySynthesizer**: exactly one runs, the other gets `409 CONFLICT`. A third call after the first completes succeeds.
- [x] Chat with a fake agent that throws mid-stream: no `USER` or `ASSISTANT` row exists for that turn, and quota is refunded. A following successful turn's history passed to the agent has no dangling `user` turn.
- [x] Successful chat turn: both rows exist, ordered `USER` then `ASSISTANT`, with ids matching `message_start`.
- [x] Public rate limit: with an injected limit of 2/minute, the 3rd request to `/api/v1/topics` returns `429 RATE_LIMITED` in the standard envelope. `/api/v1/health` is never limited.
- [x] Response headers include helmet defaults (for example `x-content-type-options: nosniff`).

## Out of scope

- Distributed or Redis-backed rate limiting (single instance for now).
- Changing **DailyQuota** semantics.

## Comments

- Implemented (uncommitted at time of writing): advisory lock via `pg_try_advisory_xact_lock` in `withIngestLock` (`backend/src/lib/ingest/pipeline.ts`), atomic USER+ASSISTANT persistence in `backend/src/routes/chat.ts`, guards in `backend/src/lib/httpGuards.ts`, tests in `backend/tests/hardening.test.ts`. Full suite: 67/67 passing.
