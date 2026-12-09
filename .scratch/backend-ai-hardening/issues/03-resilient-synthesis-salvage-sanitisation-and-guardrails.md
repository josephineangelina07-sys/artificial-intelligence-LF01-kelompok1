# 03: Resilient AI Synthesis Salvage, Sanitisation & Ingest Guardrails

**What to build:** Harden AI topic classification and synthesis so a single bad **Story** cluster never discards an entire **Topic** batch, `keyPoints` and `perspectiveComparison` outputs are strictly sanitized, uncategorized general ANTARA feeds have an independent pre-classification cap (60), and all ingest OpenRouter calls enforce `max_tokens` bounds (parent spec: `backend-ai-hardening`).

**Blocked by:** 01: Async IngestRun Lease, Status Polling & Scheduled Workflow

**Status:** resolved

- [x] Replace all-or-nothing batch rejection in synthesis validation with per-**Story** salvage: strip unknown (out-of-batch) or already-claimed `sourceArticleIds` with a structured `warn` log; retain the **Story** when at least 1 valid `sourceArticleId` remains, and drop only that individual **Story** (never the whole **Topic** chunk) when 0 valid IDs remain. Malformed JSON or top-level schema mismatch still fails the chunk safely with an error log.
- [x] Enforce at most 5 `keyPoints` per **Story** by truncating excess items to the first 5 with a structured `warn` log without discarding the **Story**.
- [x] Filter `perspectiveComparison` entries to retain only those whose `sourceName` matches (case-insensitively trimmed) a publisher present among the **Story**'s linked **SourceArticle**s, logging a `warn` for dropped entries without discarding the **Story**.
- [x] Decouple the uncategorized general ANTARA article pre-classification cap (`classifyGeneralArticles`) from `maxArticlesPerTopic`, defaulting to 60 articles (configurable via ingest config and optional env override), still chunked into batches of 20 per `classifyTopics` call.
- [x] Add explicit `max_tokens` caps on ingest OpenRouter calls: `2_048` for `classifyTopics` and `8_192` for `synthesizeTopic`.
- [x] Verify via HTTP seam tests (mixed valid/invalid/duplicate `sourceArticleIds` chunk saves valid **Story** items and logs warnings; >5 `keyPoints` truncated; invalid `perspectiveComparison` publisher filtered out; >20 general ANTARA articles up to 60 classified across chunks of 20) and OpenRouter adapter seam tests (`max_tokens` passed on both ingest operations). `npm run check` passes.

## Comments

- Implemented in `4678ecf` (`feat(ingest): resilient synthesis salvage, sanitisation, general cap, and max_tokens (ticket 03)`).
- Code-review cleanups applied in `9fbd253` (`refactor(ingest): address ticket 03 code review findings`).
- Verified with `cd backend; npm run check` (lint, typecheck, build, and Vitest: 13/13 test files, 123/123 tests passed). Note: `4678ecf` also included concurrent working-tree edits for Ticket 02 (`sourceCount` distinct-publisher logic in `synthesizer.ts` and `Slice 7` in `ingest-synthesis.test.ts`).
