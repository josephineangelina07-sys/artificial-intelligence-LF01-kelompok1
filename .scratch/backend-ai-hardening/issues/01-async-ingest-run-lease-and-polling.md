# 01: Async IngestRun Lease, Status Polling & Scheduled Workflow

**What to build:** Make daily news ingestion asynchronous (`202 Accepted`) and backed by a PostgreSQL **IngestRun** lease table instead of a long-lived idle database transaction lock, with a polling endpoint for status and metrics, shared single-flight coordination with the in-process cron scheduler, and an updated scheduled workflow that polls until completion (parent spec: `backend-ai-hardening`, `ADR-0008`).

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Add an `IngestRun` Prisma model and `IngestRunStatus` enum (`RUNNING`, `COMPLETED`, `FAILED`) storing `id`, `digestDate`, `force`, `status`, `startedAt`, `leaseExpiresAt`, `finishedAt`, `succeededSources`, `failedSources`, `articleCount`, `storyCount`, `durationMs`, `errorMessage`, and timestamps, with a PostgreSQL partial unique index restricting at most one `RUNNING` row cluster-wide (`ADR-0008`). Apply the migration cleanly to development and test databases.
- [x] Replace the idle-transaction PostgreSQL advisory lock with `IngestRun` lease acquisition: before inserting a new `RUNNING` row, atomically mark any stale `RUNNING` row whose `leaseExpiresAt < now` as `FAILED` with a lease-expired error message; throw an already-running conflict error when a live `RUNNING` row blocks insertion.
- [x] Configure a 3-minute initial lease renewed every 30 seconds by a lightweight heartbeat update while the ingest pipeline runs, and enforce a 20-minute hard execution cap that fails the run cleanly if exceeded. Stop the heartbeat timer and persist `COMPLETED` (with `succeededSources`, `failedSources`, `articleCount`, `storyCount`, `durationMs`) or `FAILED` (with `errorMessage` and `durationMs`) in `finally`.
- [x] Update `POST /api/v1/internal/ingest` (`X-Ingest-Secret`, `ingestRateLimiter` 6 req/min) to validate the secret (`403 FORBIDDEN`) before lease acquisition, acquire the `IngestRun` lease synchronously, start the pipeline asynchronously in the background (handling rejections safely), and immediately return `202 Accepted` with `{ runId, status: "RUNNING", digestDate, force, startedAt }` in the standard envelope, or `409 CONFLICT` when another run is active.
- [x] Add `GET /api/v1/internal/ingest/:runId` (`X-Ingest-Secret`, mounted behind `publicRateLimiter` 120 req/min rather than `ingestRateLimiter`) returning `200 OK` with `{ runId, status, digestDate, force, startedAt, finishedAt, succeededSources, failedSources, articleCount, storyCount, durationMs, errorMessage }`, or `404 NOT_FOUND` when unknown.
- [x] Route the in-process cron scheduler through the same `IngestRun` single-flight lease so HTTP and in-process triggers remain mutually exclusive and overlapping cron ticks log a warning and skip cleanly.
- [x] Update the scheduled `daily-ingest` workflow to call `POST /api/v1/internal/ingest` expecting `202`, extract `runId`, poll `GET /api/v1/internal/ingest/:runId` every 10 seconds for up to 9 minutes, succeed on `COMPLETED`, and exit non-zero on `FAILED`, HTTP error, or timeout.
- [x] Migrate existing ingest HTTP integration tests to the async `202` + poll contract and add HTTP seam tests covering: `202` -> `COMPLETED` lifecycle, `FAILED` persistence on pipeline error, `409 CONFLICT` on concurrent trigger, `404 NOT_FOUND` on unknown `runId`, stale-lease recovery (`leaseExpiresAt < now` marks old row `FAILED` and allows a new run), `GET` polling allowed under `publicRateLimiter` while `POST` remains capped at `ingestRateLimiter`, and `npm run check` passes.

## Comments

- Implemented in `2b34ee4` (`feat(ingest): async IngestRun lease, polling endpoint, and workflow`).
- Code-review cleanups applied in `a4993bd` (`refactor(ingest): deduplicate IngestRun lease prep and test fixtures`); `cd backend; npm run check` passed (12/12 test files, 105/105 tests).
- Migration `20261208090000_add_ingest_run` applied to local `newsbit_dev`, local `newsbit_test`, and remote Supabase (`izmslreynfpnlzralkhm`).
