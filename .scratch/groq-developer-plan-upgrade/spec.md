# Groq Developer Plan Upgrade & Pre-LLM Ingest Selection

**Status:** ready-for-agent

## Problem Statement

NewsBit's ingest synthesis and **Story** Q&A pipeline was tuned for Groq's free tier (~8K TPM / 200K TPD / 30 RPM) on `openai/gpt-oss-120b`. Those tight limits forced compromises—at most 8 **SourceArticle** items per synthesis chunk, 700-character article excerpts, and sequential concurrency of 1—that split single-**Topic** events across separate LLM calls, starved **Story** summaries and `perspectiveComparison` of context, slowed down ingest runs, and provided no per-**Topic** cost guardrail or token usage visibility when moving to paid API usage.

## Solution

Upgrade Groq API usage to the pay-as-you-go Developer Plan (~250K TPM / 1,000 RPM, with a monthly spend cap configured in Groq Console) while keeping `openai/gpt-oss-120b` as the single LLM and preserving `SourceArticle`-only grounding in **ChatThread**. Relax synthesis defaults to 20 **SourceArticle** items per chunk, 1,500-character excerpts, and concurrency 3; introduce a configurable per-**Topic** run cap (`INGEST_MAX_ARTICLES_PER_TOPIC`, default `20`) backed by a zero-LLM-cost deterministic pre-LLM selector (cross-publisher title-token overlap, full-text preference, 24-hour recency, and publisher round-robin); cap uncategorized ANTARA topic classification to the newest `maxArticlesPerTopic` **SourceArticle** items; keep overflow **SourceArticle** rows persisted unlinked (`storyId: null`) for incremental deduplication; and emit structured token-usage logs on every ingest and streaming **Story** chat completion without logging content or PII.

## User Stories

1. As a NewsBit reader, I want **Story** summaries and key points synthesized from fuller 1,500-character **SourceArticle** excerpts, so that I get accurate, informative summaries without missing key context.
2. As a NewsBit reader, I want **SourceArticle** items within a **Topic** clustered together in a single batch (up to 20 per run by default), so that related coverage from multiple publishers is merged into one **Story** instead of fragmented across tiny chunks.
3. As a NewsBit reader, I want multi-publisher events prioritized when a **Topic** receives a high volume of **SourceArticle** items, so that cross-source `perspectiveComparison` remains rich and representative.
4. As a NewsBit reader, I want publisher diversity preserved across CNN Indonesia, Detik, and ANTARA even when one publisher floods a **Topic**, so that a single noisy publisher cannot crowd out other perspectives.
5. As a NewsBit reader, I want full-text Readability **SourceArticle** extractions preferred over excerpt-only fallbacks during overflow selection, so that **Story** synthesis relies on complete reporting.
6. As a NewsBit reader, I want **ChatThread** answers to remain strictly grounded in the **Story** and its linked **SourceArticle** texts, so that AI responses stay trustworthy and cite verifiable sources.
7. As an authenticated **User**, I want my **DailyQuota** allowance to remain 15 questions per day (resetting at 00:00 WIB), so that my daily Q&A experience stays predictable.
8. As an operator, I want to upgrade to the Groq Developer Plan using the existing `openai/gpt-oss-120b` model without changing providers or adding model-switching complexity, so that throughput scales to ~250K TPM / 1,000 RPM with minimal code risk.
9. As an operator, I want ingest synthesis to run up to 3 **Topic** batches concurrently, so that scheduled **Digest** runs complete faster.
10. As an operator, I want a configurable `INGEST_MAX_ARTICLES_PER_TOPIC` environment variable (default `20`), so that I can tune per-**Topic** volume and LLM spend without code changes.
11. As an operator, I want invalid `INGEST_MAX_ARTICLES_PER_TOPIC` values (zero, negative, non-integer, or non-numeric) to fail fast at server startup, so that misconfigurations are caught immediately.
12. As an operator, I want uncategorized ANTARA **SourceArticle** classification capped to the newest `maxArticlesPerTopic` items per run, so that a default ingest run is bounded to at most 9 LLM calls.
13. As an operator, I want overflow **SourceArticle** rows that miss the per-**Topic** cap to remain persisted in PostgreSQL with `storyId: null`, so that subsequent incremental runs deduplicate them by canonical URL and never re-fetch or re-pay for them.
14. As an operator, I want structured `logger.info` logs when **Topic** synthesis or uncategorized classification caps drop articles, so that I can observe when the guardrail triggers.
15. As an operator, I want structured `logger.info` token-usage logs (`promptTokens`, `completionTokens`, `totalTokens`) emitted for every ingest classification, ingest synthesis, and streaming **Story** chat call, so that I can monitor Groq Developer Plan spend.
16. As an operator, I want token-usage logs to exclude article titles, article bodies, chat messages, and user PII, so that logs remain privacy-safe.
17. As an operator, I want the 3x daily WIB ingest schedule (`07:00`, `12:00`, `18:00` WIB) preserved, so that incremental **Digest** updates continue without extra cron cost.
18. As a maintainer, I want Architecture Decision Record 0006 updated to document the Developer Plan limits, per-**Topic** guardrail, pre-LLM selection, and token-usage logging while keeping the domain glossary free of implementation details.

## Implementation Decisions

### Provider, Model & Continuity
- Keep Groq as the sole LLM provider with `openai/gpt-oss-120b` across topic classification, per-**Topic** **Story** synthesis, and streaming **Story** chat.
- Operate under the Groq Developer Plan (pay-as-you-go, ~250K TPM / 1,000 RPM, with monthly spend cap managed in Groq Console).
- Preserve `SourceArticle`-only grounding in **ChatThread**, the `DailyQuota` default of `15` per WIB day, and the 3x daily WIB ingest schedule (`07:00`, `12:00`, `18:00` WIB).
- Update Architecture Decision Record 0006 to reflect the Developer Plan assumptions, relaxed synthesis parameters, per-**Topic** cap + pre-LLM selection, and token usage observability; leave the domain glossary and database schema unchanged.

### Synthesis Defaults & Environment Contract
- Raise the synthesizer defaults from `(8 articles/chunk, 700 chars, concurrency 1)` to `DEFAULT_MAX_ARTICLES_PER_TOPIC = 20`, `DEFAULT_SYNTHESIS_CHUNK_SIZE = 20`, `DEFAULT_MAX_ARTICLE_PROMPT_CHARS = 1_500`, and `DEFAULT_SYNTHESIS_CONCURRENCY = 3`, keeping the 120-second per-call timeout.
- Expose a single new environment variable, `INGEST_MAX_ARTICLES_PER_TOPIC` (default `20`), parsed by a dedicated parser that treats undefined or whitespace-only values as `20` and throws an error on any non-integer or `< 1` value.
- Wire `INGEST_MAX_ARTICLES_PER_TOPIC` into application composition (overridable via injected ingest config for tests) and validate it at server startup with fail-fast exit on invalid values, passing the resolved config to both HTTP-triggered ingest and the in-process cron scheduler.
- If an operator configures `INGEST_MAX_ARTICLES_PER_TOPIC` above `20`, chunk the selected articles in groups of `20` (`DEFAULT_SYNTHESIS_CHUNK_SIZE`) to guard structured JSON outputs against truncation.

### Deterministic Pre-LLM Selection Algorithm
- When a **Topic** has `<= maxArticlesPerTopic` **SourceArticle** items in a run, pass all of them (sorted newest first, tie-broken deterministically) with no selection truncation.
- When a **Topic** overflows `maxArticlesPerTopic`, score each **SourceArticle** deterministically with zero extra LLM calls:
  - **Cross-publisher signal**: normalize titles to lowercase alphanumeric tokens (length >= 3, excluding Indonesian function stopwords) and count distinct other publishers in the same **Topic** with at least one article sharing `>= 2` tokens or `>= 0.25` Jaccard overlap (`+10` per matched publisher).
  - **Content completeness**: `+3` when full Readability extraction succeeded (`isExcerptOnly === false`), `+0` for RSS excerpt fallbacks.
  - **Recency**: linear score up to `+2` across the 24-hour freshness window relative to `runNow`.
- Group scored items by publisher (sorted by score descending, then `publishedAt` descending, then `id` ascending), order publisher queues by their top item, and pick round-robin across publishers until `maxArticlesPerTopic` items are reached so one high-volume publisher cannot crowd out others.
- Sort the final selected list by score descending so the highest-signal cross-publisher candidates remain together in the first synthesis chunk.

### Overflow Persistence & Uncategorized Classification Cap
- Leave overflow **SourceArticle** rows that are not selected in Postgres with `storyId: null` so subsequent incremental runs deduplicate them by `canonicalUrl` and never re-fetch or re-synthesize them.
- Sort uncategorized ANTARA **SourceArticle** items newest first and cap classification to `maxArticlesPerTopic` items per run (chunked at `20`), bounding a default run to at most 9 LLM calls (1 classification + 8 **Topic** synthesis calls).
- Emit structured `logger.info` logs recording total, selected, and dropped counts whenever either the uncategorized classification cap or per-**Topic** synthesis cap drops articles.

### Structured Token Usage Observability
- Add an optional `Logger` parameter to both the Groq story synthesizer factory and the Groq streaming chat agent factory (and their lazy default wrappers), wired from application composition and server startup.
- Ingest calls (`classifyTopics` and `synthesizeTopic`) read `response.usage` from non-streaming Groq completions; streaming **Story** chat reads `chunk.x_groq?.usage` from the final stream chunk.
- When usage metadata is present, emit `logger.info("Groq completion usage", ...)` containing `operation` (`classifyTopics` | `synthesizeTopic` | `storyChat`), `model`, `promptTokens`, `completionTokens`, `totalTokens`, plus `topicSlug`/`articleCount` (ingest) or `storyId` (chat). Never log article titles, article text, user messages, assistant responses, or PII; skip logging cleanly when usage metadata is absent.

## Testing Decisions

- **Test Philosophy**: Verify external observable behavior—HTTP responses, PostgreSQL row state (`Story`, `SourceArticle.storyId`), inputs passed to LLM boundaries, and structured log records—rather than internal helper mechanics.
- **Confirmed Seams**:
  1. **Primary HTTP + PostgreSQL ingest seam**: Exercise `POST /api/v1/internal/ingest` (and downstream **Digest** / **Story** reads) via `createApp(deps)` against a `*_test` PostgreSQL database with fake RSS, extractor, and synthesizer adapters to verify per-**Topic** capping, deterministic pre-LLM selection under overflow, overflow persistence (`storyId: null`) and incremental deduplication, uncategorized ANTARA capping, and 1,500-character prompt truncation.
  2. **Primary HTTP/SSE + PostgreSQL chat seam**: Exercise `POST /api/v1/stories/:id/chat/messages` via `createApp(deps)` against `*_test` PostgreSQL to verify `SourceArticle`-only grounding, SSE event ordering, citations, and `DailyQuota = 15` remain intact.
  3. **Groq SDK adapter seam**: Mock `groq-sdk` at the client boundary to verify structured token-usage logging (`response.usage` for ingest, `chunk.x_groq.usage` for streaming chat), absence of content/PII in logs, and graceful handling when usage metadata is omitted—paired with direct unit tests for `INGEST_MAX_ARTICLES_PER_TOPIC` parsing and `selectArticlesForTopic` ranking edge cases.
- **Prior Art**: Follows the existing backend HTTP/SSE integration test suites against `*_test` Postgres using `createApp(deps)` dependency injection.

## Out of Scope

- Adding additional LLM providers, multi-model routing/fallback switches, or web-search grounding in **ChatThread**.
- Embedding-based vector clustering or two-stage LLM pre-filtering.
- Database schema changes, Prisma migrations, or adding implementation details to `GLOSSARY.md`.
- Changing the 3x/day WIB ingest schedule, `DailyQuota` limit (`15`), or frontend UI.
- Exposing additional environment variables for prompt character limits, synthesis concurrency, or chunk size beyond `INGEST_MAX_ARTICLES_PER_TOPIC`.

## Further Notes

- Before enabling production ingest with a Developer Plan `GROQ_API_KEY`, configure a monthly spending cap in Groq Console.
- Live Groq API verification remains a manual check once the Developer Plan API key is provisioned.
