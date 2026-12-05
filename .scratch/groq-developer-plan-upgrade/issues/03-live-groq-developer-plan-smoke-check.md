# 03: Live Groq Developer Plan Activation & Smoke Check

**What to build:** Provision the Groq Developer Plan API key with a monthly spending cap in Groq Console and run a live smoke verification of incremental **Digest** ingest and streaming **Story** chat to confirm real-world latency, clustering quality, `perspectiveComparison` diversity, and structured token-usage log output.

**Blocked by:** 01: Developer Plan Ingest Defaults, Per-Topic Cap & Pre-LLM Selection, 02: Structured Groq Token Usage Observability (Ingest & Story Chat)

**Status:** ready-for-human

## Acceptance criteria

- [ ] Groq Developer Plan is enabled with a monthly spending cap configured in Groq Console and `GROQ_API_KEY` updated in local and deployment environment secrets.
- [ ] One live `POST /api/v1/internal/ingest` run succeeds without 429 rate-limit failures, populates **Story** items with cross-source `perspectiveComparison`, and completes within the scheduled workflow timeout.
- [ ] Structured `Groq completion usage` logs appear for ingest (`classifyTopics`, `synthesizeTopic`) with `promptTokens`, `completionTokens`, and `totalTokens` and without article content or PII.
- [ ] One live streaming **Story** chat question (`POST /api/v1/stories/:id/chat/messages`) returns a grounded Indonesian answer with citations and emits a `Groq completion usage` log with `storyId` and token counts.
- [ ] Observed per-run token consumption is reviewed against the monthly budget and `INGEST_MAX_ARTICLES_PER_TOPIC` is adjusted only if needed.
