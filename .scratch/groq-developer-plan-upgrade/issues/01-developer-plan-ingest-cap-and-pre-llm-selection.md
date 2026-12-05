# 01: Developer Plan Ingest Defaults, Per-Topic Cap & Pre-LLM Selection

**What to build:** Upgrade ingest synthesis defaults for the Groq Developer Plan (20 **SourceArticle** items per chunk, 1,500-character prompt excerpts, and synthesis concurrency 3), introduce `INGEST_MAX_ARTICLES_PER_TOPIC` (default `20`, fail-fast startup validation) as a run cap for both per-**Topic** synthesis and uncategorized ANTARA classification, add zero-LLM-cost deterministic pre-LLM selection under overflow (cross-publisher title-token overlap, full-text Readability preference, 24-hour recency, and publisher round-robin), leave overflow **SourceArticle** rows persisted with `storyId: null` for incremental deduplication, update ADR-0006 with these ingest parameters and guardrails without modifying the domain glossary, and verify end-to-end via the HTTP + PostgreSQL ingest seam.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

## Acceptance criteria

- [x] Synthesis defaults are raised to 20 **SourceArticle** items per chunk, 1,500-character prompt excerpts, and synthesis concurrency 3 while retaining the 120-second per-call timeout.
- [x] `INGEST_MAX_ARTICLES_PER_TOPIC` defaults to `20`, is validated as a strictly positive integer (failing fast on startup for invalid values), and is wired into both HTTP-triggered ingest and the in-process cron scheduler.
- [x] When a **Topic** overflows `maxArticlesPerTopic`, deterministic pre-LLM selection prioritizes cross-publisher title-token overlap, full-text extractions (`isExcerptOnly === false`), and 24-hour recency, then balances selection round-robin across publishers; when `<= maxArticlesPerTopic`, all articles are kept.
- [x] If `INGEST_MAX_ARTICLES_PER_TOPIC` is configured above 20, selected articles are chunked into batches of 20 with highest-signal cross-publisher candidates kept together in the first chunk.
- [x] Overflow **SourceArticle** rows remain persisted in PostgreSQL with `storyId: null` and are deduplicated on subsequent incremental runs without re-extraction or re-synthesis.
- [x] Uncategorized ANTARA topic classification is capped to the newest `maxArticlesPerTopic` **SourceArticle** items per run, bounding a default run to at most 9 LLM calls, and structured info logs record dropped counts when capping occurs.
- [x] ADR-0006 documents the Developer Plan ingest limits, per-**Topic** cap, and pre-LLM selection; `GLOSSARY.md` and the database schema remain unchanged.
- [x] Unit and HTTP + PostgreSQL integration tests verify env parsing, overflow selection ranking and publisher diversity, unlinked overflow persistence and incremental deduplication, ANTARA classification capping, and 1,500-character excerpt truncation.

## Comments

- Implemented (uncommitted at time of writing) and verified with `npm run check` in `backend/` (10/10 test files, 82/82 tests passing).
