# Per-Topic structured LLM clustering and synthesis for multi-source Stories

`POST /api/v1/internal/ingest` runs deterministic deduplication (canonical URL normalization, 24-hour WIB freshness filter, Mozilla Readability extraction with feed excerpt fallback) grouped by **Topic** via a config-driven channel feed registry, followed by one Zod-validated structured LLM call per **Topic** (using OpenRouter `openai/gpt-oss-120b`, see ADR-0007) to cluster cross-source **SourceArticle** records into **Story** items (`title`, `summary`, `keyPoints`, `perspectiveComparison`). On incremental runs for an existing **Digest**, the call also receives that **Topic**'s existing same-day **Story** items so matching new articles merge in place (see ADR-0008).

## Considered Options

- **Title-similarity heuristics**: Brittle on Indonesian headline paraphrasing across publishers.
- **Embedding vector clustering + separate synthesis pass**: Adds extra API calls, similarity threshold tuning, and pipeline complexity unnecessary for Wave 1.
- **Deterministic dedup + per-Topic structured LLM clustering & synthesis (chosen)**: Produces accurate cross-source grouping, perspective comparisons, and same-day **Story** merges (ADR-0008) while bounding LLM usage to roughly 8 calls per ingest run.
