# Per-Topic structured LLM clustering and synthesis for multi-source Stories

`POST /internal/ingest` runs deterministic deduplication (canonical URL normalization, 24-hour WIB freshness filter, Mozilla Readability extraction with feed excerpt fallback) grouped by **Topic** via a config-driven channel feed registry, followed by one Zod-validated structured Gemini call per **Topic** to cluster cross-source **SourceArticle** records into **Story** items (`title`, `summary`, `keyPoints`, `perspectiveComparison`).

## Considered Options

- **Title-similarity heuristics**: Brittle on Indonesian headline paraphrasing across publishers.
- **Embedding vector clustering + separate synthesis pass**: Adds extra API calls, similarity threshold tuning, and pipeline complexity unnecessary for Wave 1.
- **Deterministic dedup + per-Topic structured Gemini clustering & synthesis (chosen)**: Produces accurate cross-source grouping and perspective comparisons while bounding LLM usage to roughly 8 calls per ingest run.

> **Provider update:** the LLM provider is now OpenRouter `openai/gpt-oss-120b` (see ADR-0007). The per-Topic structured clustering design is unchanged; "Gemini" above reads as "the LLM".

> **Same-day merge update:** Incremental runs on an existing **Digest** also pass that **Topic**'s existing same-day **Story** items into the single per-**Topic** synthesis call so matching new articles update the existing **Story** in place (see ADR-0008).
