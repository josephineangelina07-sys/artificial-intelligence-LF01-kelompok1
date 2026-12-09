# Async IngestRun lease and single-pass same-day Story merge

`POST /api/v1/internal/ingest` now returns `202 Accepted` immediately and tracks execution in a Postgres `IngestRun` table (enforcing single-flight via a partial unique index `WHERE status = 'RUNNING'` with a 3-minute lease, 30-second heartbeat, and 20-minute hard cap), with status polled via `GET /api/v1/internal/ingest/:runId`. On incremental runs within the same **Digest**, `synthesizeTopic` receives existing same-day **Story** summaries for that **Topic** and merges matching new **SourceArticle** records into the existing **Story** in a single LLM pass.

## Considered Options

- **Synchronous HTTP 200 + idle `pg_try_advisory_xact_lock` (dropped)**: Held an idle Postgres transaction for up to 20 minutes (vulnerable to Supabase PgBouncer transaction pooling and `idle_in_transaction_session_timeout`) and risked reverse-proxy HTTP timeouts (30–100s).
- **Synchronous HTTP 200 + Postgres lease table (rejected)**: Removed the idle transaction risk under Supabase, but still broke behind web hosts or reverse proxies with strict HTTP timeouts.
- **Append-only or same-day `Storyline` chaining (rejected)**: Append-only created duplicate **Story** records across the 07:00, 12:00, and 18:00 WIB runs, while same-day `Storyline` links conflicted with the **Storyline** definition (chains across successive **Digest**s).
- **Two-pass full re-synthesis on merge (rejected)**: Reloading all prior full-text articles and issuing extra per-**Story** LLM calls added cost and failure surface without proportionate MVP value.
- **Async `202 Accepted` + `IngestRun` lease + 1-pass same-day merge (chosen)**: Safe under both Supabase transaction pooling and short web-host HTTP timeouts, recovers crashed runs within 3 minutes, and preserves **Story** IDs (keeping attached **ChatThread**, **Bookmark**, and **ReadingHistory** intact) with zero extra LLM calls.

## Consequences

- `POST /api/v1/internal/ingest` stays behind `ingestRateLimiter` (6/min), while `GET /api/v1/internal/ingest/:runId` uses `publicRateLimiter` (120/min) so GitHub Actions polling every 10 seconds does not hit `429`.
- In-process cron shares the same `IngestRun` single-flight table so HTTP and in-process triggers remain mutually exclusive.
- Merging into an existing same-day **Story** preserves its `previousStoryId` and `whatsNew`, bumps `updatedAt`, and recomputes `sourceCount` as distinct publishers across all linked **SourceArticle** records.
