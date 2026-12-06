# NewsBit Backend MVP (Wave 1)

**Status:** ready-for-agent

> **Provider update (ADR-0007, superseding ADR-0006):** Gemini (and later Groq) has been replaced by OpenRouter `openai/gpt-oss-120b`. Read "Gemini" below as "the LLM". Google Search Grounding is no longer used, so the chat agent is grounded only in the **Story** and its **SourceArticle** texts.

## Problem Statement

Indonesian readers face information overload from verbose, repetitive, and sometimes misleading news coverage, making it time-consuming to understand the core events of the day or verify claims across publishers. Many resort to headline-only skimming, missing important context and cross-source perspectives. They need a way to grasp trustworthy daily news in under 15 seconds and ask follow-up questions grounded in verified reporting.

## Solution

NewsBit pre-generates and incrementally refreshes a daily **Digest** in PostgreSQL from multiple Indonesian publishers so read requests return immediately from the database. Each **Story** synthesizes one or more **SourceArticle** records into a concise summary, key points, and cross-source perspective comparison under a canonical **Topic**. Authenticated **User**s can open a persistent **ChatThread** on any **Story** to ask follow-up questions via an SSE-streaming AI agent grounded in the **Story**, internal **SourceArticle** text, and Gemini Google Search Grounding, bounded by a configurable **DailyQuota**.

## User Stories

1. As a guest visitor, I want to check service and database readiness via a health endpoint, so that monitoring and frontend proxies can verify backend availability.
2. As a guest visitor, I want to fetch the list of the 8 canonical **Topic**s, so that I can browse or filter news by interest.
3. As a guest visitor, I want to view today's **Digest** without logging in, so that I can understand the day's top events in under 15 seconds.
4. As a guest visitor opening the app before the first scheduled ingest of the day, I want the default **Digest** request to fall back to the most recent available **Digest**, so that the home view is never blank.
5. As a guest visitor requesting a specific past or future calendar date in WIB (`YYYY-MM-DD`), I want an empty list when no **Digest** exists for that date, so that date filtering stays accurate.
6. As a guest visitor, I want **Story** items with two or more **SourceArticle**s prioritized at the top of the **Digest**, so that multi-source verified events appear first.
7. As a guest visitor, I want to filter a **Digest** by a single **Topic** slug and paginate results up to 30 items per page, so that browsing remains fast and focused.
8. As a guest visitor, I want to open a **Story** detail view showing its summary, key points, cross-source perspective comparison, and attributed **SourceArticle** links, so that I can compare how different publishers cover the same event.
9. As a guest visitor who clicks a personalized **Digest** toggle while logged out, I want the API to gracefully fall back to all **Topic**s rather than failing with an authorization error, so that browsing is uninterrupted.
10. As an authenticated **User**, I want my Supabase Auth identity to be mirrored automatically on my first authenticated request, so that I can save preferences and start conversations without a separate backend registration step.
11. As an authenticated **User**, I want to retrieve my **User** info, selected **Topic** preferences, and current **DailyQuota** status, so that the UI can display my preferences and remaining daily questions.
12. As an authenticated **User**, I want to update my preferred **Topic**s using canonical slugs, so that my personalized **Digest** reflects my interests.
13. As an authenticated **User** with no **Topic** preferences saved yet, I want a personalized **Digest** request to fall back to all **Topic**s, so that I never see an empty feed after signing in.
14. As an authenticated **User**, I want to load my existing **ChatThread** for a **Story**—or receive an empty `ChatMessage` list with `threadId: null` and my current **DailyQuota** when I have not asked anything yet—so that the chat panel opens cleanly without errors.
15. As an authenticated **User**, I want to send a follow-up question (1–2,000 characters) on a **Story** and receive a streamed SSE response with source citations, so that I get fast, verifiable answers.
16. As an authenticated **User**, I want the AI agent to answer using the **Story** context, internal **SourceArticle** text, recent **ChatMessage** history, and Gemini Google Search Grounding—and to refuse inventing facts when no evidence exists—so that I can trust its answers.
17. As an authenticated **User**, I want to see my updated **DailyQuota** at the end of each streamed AI answer and receive a clear `429 RATE_LIMITED` JSON error with `resetsAt` (00:00 WIB) when my daily allowance is exhausted, so that I know when my allowance resets.
18. As an authenticated **User**, I want a failed AI provider stream not to permanently consume my **DailyQuota**, so that transient upstream errors do not penalize my daily allowance.
19. As an operator or scheduled cron job, I want to trigger `POST /internal/ingest` with `X-Ingest-Secret`, so that the daily **Digest** is populated and refreshed three times a day (`07:00`, `12:00`, `18:00` WIB).
20. As an operator, I want repeated ingest runs on the same `digestDate` to incrementally append only new **SourceArticle**s and new **Story** items while updating `Digest.updatedAt`, so that existing **Story** IDs and active **ChatThread**s are preserved.
21. As an operator, I want an explicit `{ "force": true }` option on `POST /internal/ingest` to rebuild a day's **Digest** from scratch when needed, so that broken syntheses can be regenerated intentionally.
22. As an operator, I want the ingest pipeline to skip unreachable, zombie (stale `pubDate`), or malformed RSS sources while succeeding partially with the remaining sources and reporting per-source results, so that one publisher outage never blocks the daily **Digest**.

## Implementation Decisions

### Runtime, Architecture & Boundary Conventions
- **Stack**: Dedicated `backend/` application using TypeScript, Node.js, Express, and Prisma ORM over Supabase PostgreSQL. `@supabase/supabase-js` is used solely to verify Supabase Auth JWTs.
- **Composition Root**: Application assembly uses dependency injection (`createApp(deps)`) so external boundaries (RSS fetcher, article extractor, Gemini client, Supabase Auth verifier) are swappable in tests.
- **API Conventions**: Base path `/api/v1`, `application/json` payloads in `camelCase`, ISO 8601 UTC timestamps, and `YYYY-MM-DD` `Asia/Jakarta` (WIB) calendar dates for **Digest** queries. Standard envelope: `{ success: true, data, error: null }` on success and `{ success: false, data: null, error: { code, message, details? } }` on errors (except SSE streams once opened).
- **Local Dev & Naming**: Express listens on port `3006` with CORS configured via `CORS_ORIGIN` (defaulting to `http://localhost:3005`, compatible with Vite `/api/*` proxy). Uniform `newsbit` naming throughout (dropping any `newsbyte` references).

### Data Model (PostgreSQL via Prisma)
- **`User`**: `id` (UUID PK mirroring Supabase `auth.users.id`), `email` (unique), `displayName` (nullable), timestamps. Created/updated via lazy upsert in auth middleware on the first authenticated request (per ADR-0004).
- **`Topic`**: Seeded table with `id`, `slug` (unique), `name`, `isCustom` (boolean, default `false`), `createdAt`. Wave 1 seeds the 8 canonical slugs: `nasional`, `ekonomi`, `teknologi`, `internasional`, `olahraga`, `hiburan`, `gaya-hidup`, `otomotif`. Using a table instead of a database enum preserves future on-demand custom **Topic** extensibility without breaking foreign keys.
- **`UserTopic`**: Join table (`userId`, `topicId` composite PK) linking a **User** to preferred **Topic**s.
- **`Digest`**: `id`, `digestDate` (unique `YYYY-MM-DD` in WIB), `createdAt`, `updatedAt`.
- **`Story`**: `id`, `digestId` (FK), `topicId` (FK), `title`, `summary`, `keyPoints` (JSON string array), `perspectiveComparison` (JSON array of `{ sourceName, angle }`), `sourceCount` (integer), `createdAt`, `updatedAt`.
- **`SourceArticle`**: `id`, `digestId` (FK), `storyId` (nullable FK), `sourceName`, `canonicalUrl` (unique), `title`, `extractedText` (nullable text, internal-only, capped at 15,000 characters and never serialized in API responses), `isExcerptOnly` (boolean), `publishedAt`, `fetchedAt`.
- **`ChatThread`**: `id`, `userId` (FK), `storyId` (FK), unique on `(userId, storyId)`, timestamps. Created lazily on the first `POST /stories/:id/chat/messages` request.
- **`ChatMessage`**: `id`, `threadId` (FK), `role` (`USER` | `ASSISTANT`), `content`, `citations` (nullable JSON array of `{ title, url }`), `createdAt`.
- **`DailyQuota`**: `id`, `userId` (FK), `dateWib` (`YYYY-MM-DD` in `Asia/Jakarta`), `usedCount` (integer), `updatedAt`, unique on `(userId, dateWib)`. Reset at 00:00 WIB is automatic by key rollover without a reset cron.

### Wave 1 HTTP & SSE Endpoints (`/api/v1`)
1. **`GET /health`** (Public): Verifies server and PostgreSQL connectivity.
2. **`GET /topics`** (Public): Returns the 8 canonical **Topic**s (`isCustom: false`).
3. **`GET /digest`** (Public, optional Bearer): Accepts `date` (`YYYY-MM-DD` WIB), `topic` (slug), `personalized` (boolean), `page`, `limit` (max 30). Orders **Story** items with `sourceCount >= 2` first, then `updatedAt` descending. When `date` is omitted, targets today WIB and falls back to the latest available **Digest** if today's does not exist yet; when `date` is explicitly provided and missing, returns empty `items: []`. When `personalized=true` and the **User** is unauthenticated or has zero saved **Topic**s, falls back to all **Topic**s. Returns `items` plus `pagination: { page, limit, total, totalPages }`.
4. **`GET /stories/:id`** (Public, optional Bearer): Returns full **Story** details, `topic`, `sourceCount`, attributed `sourceArticles` (without `extractedText`), `whatsNew`, `previousStory`, `nextStory`, `isBookmarked`, and records **ReadingHistory** for authenticated callers.
5. **`GET /stories/:id/timeline`** (Public, optional Bearer): Returns the **Storyline** containing the **Story** (oldest first, capped at 14 entries centred on the requested **Story**), with `isCurrent` and `isRead` (from **ReadingHistory** for authenticated callers; `false` for guests).
5. **`GET /users/me`** (Bearer): Returns **User** details, selected `topics`, and current `quota` (`{ used, limit, remaining, resetsAt }`).
6. **`PATCH /users/me/topics`** (Bearer): Validates `topicSlugs` against the 8 canonical **Topic**s via Zod and replaces the **User**'s **Topic** selection atomically.
7. **`GET /stories/:id/chat`** (Bearer): Returns `200` with `threadId` (or `null` if no conversation exists yet), `messages` (each including `isPinned: false` stub), and current `quota`. Returns `404 NOT_FOUND` if the **Story** does not exist.
8. **`POST /stories/:id/chat/messages`** (Bearer, SSE): Validates `content` (1–2,000 chars). Checks and atomically reserves **DailyQuota** before opening the SSE stream; returns `429 RATE_LIMITED` JSON with `details: { limit, used, remaining: 0, resetsAt }` if exhausted. Opens SSE stream and emits events in order: `message_start` (`userMessageId`, `assistantMessageId`), repeated `delta` (`text`), `sources` (`citations[]` with `title` and `url`), and `message_end` (`messageId`, `createdAt`, `quota`), or `error` (`code`, `message`) on mid-stream failure. Automatically refunds the reserved **DailyQuota** increment if the Gemini call fails before `message_end`.
9. **`POST /internal/ingest`** (`X-Ingest-Secret` header): Validates secret with constant-time comparison (`403 FORBIDDEN` on mismatch). Runs the ingest pipeline and returns per-source partial-success summary (`succeededSources`, `failedSources` with reasons, `articleCount`, `storyCount`, `durationMs`). Note: a `{ "force": true }` rebuild deletes that day's **Story** items, so downstream **Storyline** links (`previousStoryId`) pointing to them are cleared via `SetNull` and can relink only if re-synthesized.

### Error Codes
- `VALIDATION_ERROR` (400/422), `UNAUTHORIZED` (401), `TOKEN_EXPIRED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404), `CONFLICT` (409), `RATE_LIMITED` (429), `AI_PROVIDER_ERROR` (502), `INTERNAL_ERROR` (500).

### Ingest Pipeline & Scheduling
- **Feed Registry**: Config-driven registry mapping publisher RSS section URLs to the 8 canonical **Topic**s across CNN Indonesia, Detik, and ANTARA (Kompas.com excluded per ADR-0003). Live verification confirmed `robots.txt` `Allow: /` and full HTML availability across all three publishers, all 8 CNN Indonesia feeds live, all 8 Detik section feeds live, and ANTARA's `top-news.xml`, `terkini.xml`, `politik.xml`, `ekonomi-finansial.xml`, `hiburan.xml`, `lifestyle.xml`, and `otomotif.xml` live—while explicitly excluding stale/zombie ANTARA feeds (`dunia.xml`, `olahraga.xml`, `tekno.xml`, `hukum.xml`) and 404 `nasional.xml`.
- **Resilience & Extraction**: Parallel RSS fetching with per-source timeout, up to 2 retries with backoff, and a 24-hour WIB `pubDate` freshness guard to drop zombie feeds. Canonical URL normalization deduplicates articles. Full article text is extracted via Mozilla Readability + `jsdom` (capped at 15,000 chars); if extraction fails or is too short, falls back to feed `title` + `description` with `isExcerptOnly: true`.
- **Clustering & Synthesis**: Per-**Topic** structured Gemini call (validated via Zod) clusters cross-source **SourceArticle**s into **Story** items (`title`, `summary`, `keyPoints`, `perspectiveComparison`, `sourceArticleIds`) (per ADR-0005).
- **Incremental Refresh & Cron**: Default ingest behavior on an existing `digestDate` is incremental append-new (skipping `canonicalUrl`s already ingested, adding new **Story** items, updating `Digest.updatedAt`, preserving existing **Story** and **ChatThread** records). Passing `{ "force": true }` rebuilds the target date's **Digest** (deleting that day's **Story** items; downstream **Storyline** links to those **Story** items are cleared via `SetNull` and can relink only if re-synthesized). Triggered 3x daily (`07:00`, `12:00`, `18:00` WIB) via GitHub Actions scheduled workflow calling `POST /internal/ingest`, with an optional `ENABLE_IN_PROCESS_CRON=false` toggle for single-host deployments.

### AI Agent Grounding & Quota
- **Context Window**: Includes the **Story** (`title`, `summary`, `keyPoints`, `perspectiveComparison`), capped internal `extractedText` from linked **SourceArticle**s, the last 10 **ChatMessage**s (5 turns), and Gemini Google Search Grounding enabled.
- **Anti-Hallucination Rules**: System instructions require source citations and explicitly instruct the model to state when evidence is not found in either the **SourceArticle**s or web search rather than fabricating details.
- **Quota Configuration**: Daily limit is read from an environment variable (default `15` per **User** per WIB day) and enforced via atomic reserve-then-refund transactions in `DailyQuota`.

### Security & Guardrails
- Constant-time comparison for `X-Ingest-Secret`, HTTPS-only domain-allowlisted fetching for RSS and article URLs, Zod validation at all HTTP boundaries, and structured logging without secrets, tokens, or PII.

## Testing Decisions

- **Testing Seam**: A single highest-level seam at the Express HTTP boundary (`createApp(deps)`) tested with Vitest + Supertest against a real test PostgreSQL database via Prisma, with dependency-injected fakes/stubs for external boundaries (RSS fetcher, Readability extractor, Gemini client, and Supabase JWT verifier).
- **Test Philosophy**: Tests exercise external HTTP/SSE responses and observable database state changes only—never internal helper functions or private implementation details.
- **Coverage Scope**: Health & **Topic** listing; Supabase JWT verification and lazy `User` upsert; `GET /digest` multi-source ordering, fallback to latest **Digest**, explicit missing date behavior, and `personalized=true` fallback; `GET /stories/:id` response shape without `extractedText`; `PATCH /users/me/topics` validation; `GET /stories/:id/chat` empty state; `POST /stories/:id/chat/messages` SSE event sequence, citation persistence, `429 RATE_LIMITED` enforcement, concurrent burst safety, and quota refund on provider failure; `POST /internal/ingest` secret guard, incremental vs `force: true` behavior, zombie-RSS skipping, and partial-source failure reporting.
- **Prior Art**: Greenfield repository; this establishes the initial backend test suite.

## Out of Scope

- Custom `/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout` endpoints (replaced by Supabase Auth per ADR-0001).
- Guest (unauthenticated) AI agent chat.
- On-demand custom **Topic** creation and query endpoints (data model keeps `Topic.isCustom` ready for future waves).
- All 10 Tambahan endpoints: `PATCH /chat/messages/:id/pin`, `POST /stories/:id/share`, `GET /share/stories/:slug`, `POST/GET /fact-checks`, `GET/POST/DELETE /bookmarks`, `GET /history`, plus `ReadingHistory` persistence. (Bookmarks, history and real `isBookmarked` have since moved into ticket 09.)
- Kompas.com scraping or ingestion.
- Backup news APIs (Currents API, GDELT DOC 2.0, Google News RSS) and backup LLM providers (Groq, OpenRouter).
- Pro subscription billing, payments, and frontend React/Vite implementation.

## Further Notes

- Live RSS & `robots.txt` verification was completed on `2026-12-03`, directly shaping the publisher section list and 24-hour zombie-RSS guard.
- Domain vocabulary and architectural trade-offs are documented in `GLOSSARY.md` and ADRs `0001`–`0005`.
