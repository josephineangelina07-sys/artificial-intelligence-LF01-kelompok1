# 05: Per-Topic Gemini Clustering, Incremental Synthesis & 3x Daily Cron

**What to build:** Completes `POST /api/v1/internal/ingest` by clustering newly ingested **SourceArticle**s per **Topic** via structured Gemini synthesis into multi-source **Story** items (per ADR-0005), supporting incremental append-new refreshes that protect active **ChatThread**s, an explicit `{ "force": true }` rebuild mode, and automated 3x daily scheduling (`07:00`, `12:00`, `18:00` WIB) per ADR-0003.

**Blocked by:** 04: RSS Ingest Collection, Zombie-RSS Guard & SourceArticle Extraction

**Status:** resolved

- [x] Newly ingested unclustered **SourceArticle**s are grouped by **Topic** (with general ANTARA items classified into the 8 canonical **Topic**s) and sent in bounded per-**Topic** calls to an injectable Gemini synthesis adapter whose JSON response is strictly validated with Zod.
- [x] Validated output persists **Story** records (`title`, `summary`, `keyPoints`, `perspectiveComparison`, accurate `sourceCount`) and links the corresponding `SourceArticle.storyId` records.
- [x] Default re-run on an existing `digestDate` operates incrementally: only newly ingested **SourceArticle**s are clustered into new **Story** items, `Digest.updatedAt` is refreshed, and existing **Story** items and any linked **ChatThread**s remain intact.
  - *Follow-up note:* Re-picking orphan `storyId: null` articles left behind by a prior failed/malformed synthesis on subsequent incremental runs remains a minor follow-up.
- [x] Sending `{ "force": true }` rebuilds the target `digestDate` **Digest** cleanly from scratch.
- [x] A GitHub Actions scheduled workflow triggers `POST /api/v1/internal/ingest` with `X-Ingest-Secret` at `07:00`, `12:00`, and `18:00` WIB (`00:00`, `05:00`, `11:00` UTC), and an optional `ENABLE_IN_PROCESS_CRON=false` environment flag is supported for single-host deployments.
- [x] HTTP integration tests via `createApp(deps)` with a fake Gemini adapter verify multi-source `Story` creation, malformed-LLM-output handling, incremental preservation of existing `Story` rows on re-run, and `{ "force": true }` rebuild.

## Comments

- Implemented in `c9575a5` (`feat(backend): add per-topic gemini clustering, incremental synthesis, force rebuild, and 3x daily cron (ticket 05)`).
- Code review fixes in `5a0a7a9` (`fix(backend): address code review findings for ticket 05`).
