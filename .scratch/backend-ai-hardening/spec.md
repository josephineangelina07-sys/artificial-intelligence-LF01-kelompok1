# NewsBit Backend & AI Flow Hardening

**Status:** ready-for-agent

## Problem Statement

Across daily multi-slot runs (`07:00`, `12:00`, and `18:00` WIB), readers and operators encounter several reliability and accuracy gaps:

1. **Duplicate same-day Story items:** Later scheduled ingest runs only synthesize newly fetched **SourceArticle** items without considering **Story** items already published in today's **Digest**, splitting one event covered by different publishers across the day into separate **Story** cards.
2. **Fragile synchronous ingest & idle database locks:** Holding a transaction-scoped PostgreSQL advisory lock idle for up to 20 minutes risks `idle_in_transaction_session_timeout` and Supabase PgBouncer transaction-pooler disconnects, while a synchronous HTTP ingest endpoint lasting 1–3 minutes risks `504` timeouts behind reverse proxies or web hosts.
3. **Misleading multi-source counts:** **Story** `sourceCount` counts **SourceArticle** rows instead of distinct publishers, allowing two articles from one publisher to rank in the multi-source **Digest** tier (`sourceCount >= 2`).
4. **Brittle AI synthesis & truncated general feeds:** One invalid or duplicate `sourceArticleId` in a topic chunk discards every **Story** in that chunk; uncategorized general ANTARA feeds are capped at `maxArticlesPerTopic` (20) before topic classification, starving `teknologi`, `internasional`, and `olahraga`; and ingest LLM calls lack explicit `max_tokens`, `keyPoints` length bounds, and `perspectiveComparison` publisher validation.
5. **Story Chat grounding, citation, and quota gaps:** Refusal answers still emit every linked **SourceArticle** as a citation due to blind fallback; Story Chat lacks `whatsNew` and `previousStory` summary context for **Storyline** follow-up questions; streaming chat lacks `max_tokens`, total/stall timeouts, and `stream_options.include_usage`; client aborts mid-stream refund **DailyQuota** even after tokens were streamed; and post-commit errors can still trigger a quota refund.
6. **Runtime & endpoint hardening gaps:** `/api/v1/users` lacks per-IP rate limiting; every authenticated/optionalAuth request unconditionally writes `User` rows to Postgres; 500 error logs omit message and stack trace; graceful shutdown can hang on open SSE connections; and an empty legacy JS file remains in source control.

## Solution

Harden the NewsBit backend and AI pipeline so multi-slot ingestion is safe on Supabase and strict HTTP hosts, same-day coverage merges cleanly into existing **Story** items without breaking **ChatThread**, **Bookmark**, or **ReadingHistory** references, AI outputs are salvaged and bounded with explicit guardrails, Story Chat provides accurate citations and **Storyline** context with fair **DailyQuota** accounting, and runtime endpoints are protected and observable.

## User Stories

1. As a reader browsing today's **Digest** after the 12:00 or 18:00 WIB run, I want newly published **SourceArticle** items about an already-covered event to merge into the existing **Story**, so that I do not see duplicate **Story** cards for the same news.
2. As an authenticated **User** with an active **ChatThread**, **Bookmark**, or **ReadingHistory** on a morning **Story**, I want same-day merges to update that **Story** in place without changing its ID, so that my conversation and saved state remain intact.
3. As a reader viewing a **Digest**, I want a merged **Story**'s `updatedAt` timestamp bumped to the latest run time, so that freshly updated events surface appropriately within their tier.
4. As a reader browsing a **Digest**, I want `Story.sourceCount` to equal the number of distinct publishers covering the event, so that single-publisher multi-article clusters do not masquerade as multi-source verified **Story** items.
5. As a reader interested in `teknologi`, `internasional`, or `olahraga`, I want general ANTARA feeds to have a larger pre-classification cap (default 60) independent of `maxArticlesPerTopic`, so that cross-publisher coverage in those **Topic**s is not prematurely dropped.
6. As a reader opening a **Story** that continues a **Storyline**, I want Story Chat to know `whatsNew` and the `previousStory` summary, so that I can ask what changed compared with yesterday and receive an accurate grounded answer.
7. As an authenticated **User** asking a question in Story Chat, I want citations to reflect only the **SourceArticle** items actually cited (`[1]`, `[2]`, or verbatim URL) and be empty on refusals, so that I am never shown misleading citations when information is not found.
8. As an authenticated **User** using Story Chat, I want streaming responses bounded by total and idle stall timeouts and token limits, so that stalled upstream providers fail cleanly instead of hanging indefinitely.
9. As an authenticated **User** whose Story Chat stream fails before any response token is sent, I want my **DailyQuota** refunded automatically, so that upstream or pre-stream errors do not waste my daily allowance.
10. As a platform operator, I want **DailyQuota** not to be refunded once the first response token has streamed or after `ChatMessage` rows are committed, so that mid-stream client aborts cannot bypass daily limits and post-commit errors never grant phantom refunds.
11. As an authenticated **User** whose client aborts a Story Chat stream mid-way, I want partial turns not to be saved to the **ChatThread**, so that my conversation history only contains complete question-and-answer pairs.
12. As an authenticated **User** browsing **Digest** or **Story** endpoints, I want unchanged **User** profiles not to trigger redundant database writes on every request, while profile updates (`email` or `displayName`) still sync automatically.
13. As a platform operator, I want `/api/v1/users` protected by the public per-IP rate limiter, so that profile and **Topic** preference endpoints have the same abuse protection as other routes.
14. As an operator or scheduled GitHub Actions workflow, I want `POST /api/v1/internal/ingest` to return `202 Accepted` immediately with an **IngestRun** ID, so that reverse proxies and web hosts never time out waiting for RSS extraction and LLM synthesis.
15. As an operator, I want `GET /api/v1/internal/ingest/:runId` to report the **IngestRun** status (`RUNNING`, `COMPLETED`, `FAILED`) and metrics behind `X-Ingest-Secret` and the 120/min rate limiter, so that scheduled workflows can poll every 10 seconds until completion without hitting `429`.
16. As an operator, I want concurrent triggers to `POST /api/v1/internal/ingest` (HTTP or in-process cron) to be mutually exclusive via a Postgres **IngestRun** lease table, so that no idle transaction lock is held open under Supabase PgBouncer.
17. As an operator, I want a crashed **IngestRun** whose 3-minute lease expires without heartbeat renewal to be marked `FAILED` automatically on the next trigger, so that the pipeline recovers without manual DB intervention.
18. As an operator, I want the scheduled workflow to fail loudly if an **IngestRun** finishes as `FAILED` or exceeds the 9-minute polling window, so that broken runs are surfaced immediately in CI alerts.
19. As an operator, I want synthesis validation to salvage valid **Story** items when a single **Story** in a chunk has invalid or duplicate `sourceArticleIds`, truncate `keyPoints` to 5, and strip unrecognized `perspectiveComparison` publishers, so that one bad cluster never discards an entire **Topic** batch.
20. As an operator, I want explicit `max_tokens` caps on topic classification and topic synthesis calls plus guaranteed `usage` chunks on streaming chat, so that LLM token consumption and cost telemetry are bounded and observable.
21. As an operator, I want unexpected `500` errors to log structured `errorName`, `errorMessage`, and `stack` (without request bodies, headers, tokens, or PII), so that production failures are diagnosable.
22. As an operator, I want graceful shutdown to enforce a 10-second force-exit timeout when SSE connections remain open, and the leftover empty legacy JS entrypoint removed, so that deployments restart cleanly without hanging.

## Implementation Decisions

### Async Ingest Execution & `IngestRun` Single-Flight Lease (ADR-0008)
- Introduce an `IngestRun` model and `IngestRunStatus` enum (`RUNNING`, `COMPLETED`, `FAILED`) in Prisma, storing `id`, `digestDate`, `force`, `status`, `startedAt`, `leaseExpiresAt`, `finishedAt`, `succeededSources`, `failedSources`, `articleCount`, `storyCount`, `durationMs`, `errorMessage`, and timestamps.
- Enforce single-flight execution via a PostgreSQL partial unique index on `IngestRun` restricting at most one row where `status = 'RUNNING'`.
- Before inserting a new `RUNNING` row, atomically expire any stale `RUNNING` row whose `leaseExpiresAt < now` by transitioning it to `FAILED` with a lease-expired reason. If an active `RUNNING` row exists, throw an already-running conflict error.
- Set the initial lease to 3 minutes, renew `leaseExpiresAt` every 30 seconds via a lightweight heartbeat update while the pipeline runs, and enforce a 20-minute hard execution cap.
- Update `POST /api/v1/internal/ingest` (`X-Ingest-Secret`, `ingestRateLimiter` 6 req/min) to acquire the `IngestRun` row synchronously, start the pipeline asynchronously in the background, and return `202 Accepted` with `{ runId, status, digestDate, force, startedAt }` (or `409 CONFLICT` if already running).
- Add `GET /api/v1/internal/ingest/:runId` (`X-Ingest-Secret`, `publicRateLimiter` 120 req/min) returning the `IngestRun` record (`runId`, `status`, `digestDate`, `force`, `startedAt`, `finishedAt`, `succeededSources`, `failedSources`, `articleCount`, `storyCount`, `durationMs`, `errorMessage`) or `404 NOT_FOUND`.
- Update the scheduled ingest workflow to trigger `POST /api/v1/internal/ingest` and poll `GET /api/v1/internal/ingest/:runId` every 10 seconds for up to 9 minutes, exiting non-zero on `FAILED` or timeout.
- Route the in-process cron scheduler through the same `IngestRun` lease acquisition and completion/failure lifecycle so HTTP and in-process triggers remain mutually exclusive.

### Single-Pass Same-Day `Story` Merge (ADR-0008)
- On incremental runs for an existing **Digest**, load up to the 20 most recently updated existing same-day **Story** records per **Topic** (`id`, `title`, `summary`, `keyPoints`, `perspectiveComparison`, and deduplicated `sourceNames` from linked **SourceArticle**s). On `{ "force": true }` rebuilds, the existing same-day set is empty.
- Pass `existingStories` into `synthesizeTopic` and extend the strict synthesis JSON schema and system instructions with a nullable `mergeIntoStoryId` field.
- When the LLM sets `mergeIntoStoryId` to an existing same-day **Story** ID in that **Topic**, it produces the updated merged `title`, `summary`, `keyPoints`, and `perspectiveComparison` in the same single LLM pass (zero additional LLM calls).
- Enforce these merge rules in persistence:
  - Preserve `Story.id` (keeping attached **ChatThread**, **Bookmark**, and **ReadingHistory** intact), preserve existing `previousStoryId` and `whatsNew` (`mergeIntoStoryId` takes precedence if `continuesStoryId` is also set), bump `updatedAt` to `runNow`, attach newly linked **SourceArticle**s, and recompute `sourceCount` across all linked **SourceArticle**s.
  - Allow each `mergeIntoStoryId` to be claimed by at most one output cluster per chunk; subsequent claims or unknown `mergeIntoStoryId` values fall back to creating a new **Story** with a warning log.

### Distinct-Publisher `Story.sourceCount` & Backfill
- Compute `Story.sourceCount` as the number of distinct `sourceName` values across all **SourceArticle** rows linked to that **Story** (`sourceCount === sourceNames.length`) on both creation and same-day merge.
- Include a Prisma SQL migration backfilling existing **Story** rows using `COUNT(DISTINCT "sourceName")` across linked **SourceArticle** records so historical **Digest** multi-source ordering (`sourceCount >= 2`) is consistent.

### AI Synthesis Resilience, Sanitisation & Ingest Guardrails
- Replace all-or-nothing chunk rejection in synthesis validation with per-**Story** salvage: strip unknown or already-claimed `sourceArticleIds` with a warning log; keep the **Story** if at least one valid ID remains, and drop only that **Story** if zero valid IDs remain. Malformed JSON or top-level schema mismatch still fails the chunk safely.
- Truncate `keyPoints` to at most 5 items with a warning log when the LLM returns more than 5.
- Filter `perspectiveComparison` items to keep only entries whose `sourceName` matches (case-insensitively trimmed) a publisher present among the **Story**'s linked **SourceArticle**s (including previously linked articles on same-day merge), logging a warning for dropped entries without discarding the **Story**.
- Decouple the uncategorized general ANTARA article cap from `maxArticlesPerTopic`, introducing a separate configurable cap defaulting to 60 articles (still chunked in batches of 20 for `classifyTopics`).
- Add explicit `max_tokens` caps on ingest OpenRouter calls: `2_048` for `classifyTopics` and `8_192` for `synthesizeTopic`.

### Story Chat Grounding, Citations, Quota & Streaming Guardrails (ADR-0007 Amendment)
- Extend the Story Chat context query and `ChatStoryContext` to include `whatsNew` and `previousStory` (`digestDate`, `title`, `summary` only — never loading prior **Story** full-text **SourceArticle**s).
- Index linked **SourceArticle**s in the Story Chat grounding prompt as `[1]`, `[2]`, … and instruct the model to cite using `[N]` markers (and omit markers when refusing due to insufficient evidence).
- Update citation extraction to match `[N]` markers or verbatim linked **SourceArticle** URLs in the response, returning `citations: []` when neither matches and removing the blind fallback to all linked **SourceArticle**s.
- Configure Story Chat OpenRouter streaming calls with `max_tokens: 2_048`, `stream_options: { include_usage: true }`, a 60-second total stream timeout, and a 20-second idle stall timeout between chunks.
- Refine **DailyQuota** refund logic in Story Chat using explicit `firstDeltaEmitted` and `messagesPersisted` flags:
  - Refund quota on pre-stream failures, aborts before the first non-empty `delta`, empty responses, or provider/timeout errors before DB commit.
  - Do not refund quota once the first non-empty `delta` has been emitted or after the `USER`/`ASSISTANT` **ChatMessage** transaction has committed.
  - Keep partial aborted turns out of `ChatThread` (only persist complete `USER` + `ASSISTANT` pairs).

### Auth Middleware, Rate Limiting & Runtime Hardening
- Mount `publicRateLimiter` on `/api/v1/users` alongside the other public/user route prefixes, keeping `/api/v1/health` outside all rate limiters.
- Retain `supabase.auth.getUser(token)` verification per ADR-0001, and change lazy **User** mirroring to read-first conditional upsert: query `User` by `id` first and skip writing when `email` and `displayName` are unchanged; create or update only when missing or changed, preserving `P2002` email conflict handling.
- Add an `unref()`'d 10-second force-exit timeout to graceful server shutdown so open SSE connections cannot prevent process exit.
- Include `errorMessage` and `stack` in structured 500 error logs while never logging request bodies, headers, tokens, or PII.
- Delete the leftover empty legacy JavaScript entrypoint file.

## Testing Decisions

- **Testing Philosophy:** Tests exercise external observable behavior only (HTTP status codes, JSON/SSE payloads, persisted database rows, structured logger outputs, and SDK request parameters) and never private internal helpers.
- **Primary Seam (Express HTTP + real test PostgreSQL):** Integration tests through `createApp(deps)` with Vitest + Supertest against the `*_test` database and dependency-injected fakes for external boundaries (`AuthVerifier`, `RssFetcher`, `ArticleExtractor`, `StorySynthesizer`, `StoryChatAgent`, `Logger`, `now`). Prior art: existing backend HTTP/SSE integration test files.
  - Covers async `POST /api/v1/internal/ingest` (`202` / `409`), `GET /api/v1/internal/ingest/:runId` (`200` / `404`, polling rate limit, stale lease expiry recovery, cron mutual exclusion), same-day `Story` merge preserving IDs/`previousStoryId`/`whatsNew`/`ChatThread`/`Bookmark`/`ReadingHistory` and bumping `updatedAt`, distinct-publisher `sourceCount` + backfill migration, per-**Story** salvage/`keyPoints` cap/`perspectiveComparison` filtering/general ANTARA 60-article cap, `/api/v1/users` rate limiting and conditional **User** upsert, Story Chat no-refund after first `delta` or post-commit, no partial message persistence on abort, `whatsNew`/`previousStory` context forwarding, and structured 500 logging.
- **Secondary Seam (OpenRouter Adapters with mocked `openai` SDK):** Unit/contract tests on `createOpenRouterStorySynthesizer` and `createOpenRouterStoryChatAgent`. Prior art: existing OpenRouter usage test suite.
  - Covers `max_tokens` (`2_048` / `8_192` / `2_048`), `stream_options.include_usage`, 60s total and 20s stall stream timeouts, `[1]`/`[2]` source indexing and `citations: []` on uncited/refusal answers, `existingStories` payload in `synthesizeTopic`, and `whatsNew`/`previousStory` payload in `streamReply`.
- **Minimal Additional Seam (Graceful Shutdown):** Focused test on the server shutdown handler verifying the 10-second force-exit timer triggers when open connections keep `server.close()` from completing.

## Out of Scope

- Replacing `supabase.auth.getUser(token)` with local JWKS/JWT verification.
- Two-pass full-text re-synthesis for same-day merged **Story** items.
- External job queues or Redis-backed workers.
- Persisting partial assistant replies when a user aborts a Story Chat stream mid-way.
- Loading full-text **SourceArticle** records of `previousStory` into Story Chat context.
- Kompas.com ingestion and frontend UI changes.

## Further Notes

- Aligned with `GLOSSARY.md` and ADRs `0001`–`0008`.
- Adding `IngestRun` and backfilling `Story.sourceCount` requires applying the new Prisma migration to both development and test databases (`npm run db:migrate:test`).
- Existing ingest integration tests that expect synchronous `200` from `POST /api/v1/internal/ingest` will be updated to the async `202` + `GET /api/v1/internal/ingest/:runId` polling contract.
