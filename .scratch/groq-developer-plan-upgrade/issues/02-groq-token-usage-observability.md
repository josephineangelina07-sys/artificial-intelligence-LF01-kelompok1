# 02: Structured Groq Token Usage Observability (Ingest & Story Chat)

**What to build:** Emit privacy-safe structured `logger.info` token-usage records (`promptTokens`, `completionTokens`, `totalTokens`, `operation`, `model`, plus `topicSlug`/`articleCount` or `storyId`) for every Groq completion across non-streaming ingest (`response.usage`) and streaming **Story** chat (`chunk.x_groq?.usage`), update ADR-0006 with token-usage observability, and preserve existing `SourceArticle`-only grounding, SSE event ordering, citations, and `DailyQuota = 15`.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

## Acceptance criteria

- [x] Ingest topic classification and per-**Topic** synthesis log `promptTokens`, `completionTokens`, and `totalTokens` from non-streaming `response.usage` via structured `logger.info`.
- [x] Streaming **Story** chat captures `chunk.x_groq?.usage` from the final stream chunk and logs `promptTokens`, `completionTokens`, and `totalTokens` with `storyId` via structured `logger.info`.
- [x] Logger is wired into both Groq client factories from application composition and server startup (including the in-process cron fallback).
- [x] Usage logs never include article titles, article bodies, user messages, assistant responses, or PII, and missing usage metadata is skipped cleanly without error.
- [x] ADR-0006 documents token-usage observability across ingest and streaming **Story** chat.
- [x] Adapter-boundary unit tests (mocked Groq SDK) and existing **Story** chat HTTP/SSE integration tests pass.

## Comments

- Implemented (uncommitted at time of writing) and verified with `npm run check` in `backend/` (10/10 test files, 82/82 tests passing).
