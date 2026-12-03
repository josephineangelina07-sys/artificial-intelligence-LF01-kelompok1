# 03: Daily Digest & Story Read API

**What to build:** Public and optionally personalized reading endpoints (`GET /api/v1/digest` and `GET /api/v1/stories/:id`) backed by `Digest`, `Story`, and `SourceArticle` tables in PostgreSQL so readers can browse prioritized multi-source summaries and inspect cross-source perspectives without touching an LLM.

**Blocked by:** 01: Backend Bootstrap, Health Check & Seeded Topic Catalog, 02: Supabase Auth Verification, Lazy User Upsert & Topic Preferences

**Status:** resolved

- [x] `Digest` (`digestDate` unique `YYYY-MM-DD` WIB, `updatedAt`), `Story` (`title`, `summary`, `keyPoints`, `perspectiveComparison`, `sourceCount`, linked to `Digest` and `Topic`), and `SourceArticle` (`canonicalUrl` unique, `sourceName`, `title`, internal-only `extractedText`, `isExcerptOnly`, `publishedAt`, `fetchedAt`, linked to `Digest` and nullable `storyId`) models are migrated in Prisma.
- [x] `GET /api/v1/digest` supports `date` (`YYYY-MM-DD` WIB), `topic` (canonical slug), `personalized` (boolean), `page`, and `limit` (capped at `30`), returning `items` and `pagination: { page, limit, total, totalPages }`.
- [x] **Story** items in `GET /api/v1/digest` are ordered with `sourceCount >= 2` prioritized first, then `updatedAt` descending.
- [x] When `date` is omitted, `GET /api/v1/digest` targets today in WIB and falls back to the latest available **Digest** if today's does not exist yet; when an explicit `date` has no **Digest**, it returns `200` with `items: []` and zero pagination totals.
- [x] When `personalized=true`, authenticated **User**s with saved **Topic**s see only matching **Topic**s; unauthenticated visitors or **User**s with zero saved **Topic**s gracefully fall back to all **Topic**s (never `401` or empty feed due to unset preferences).
- [x] `GET /api/v1/stories/:id` returns full **Story** details (`title`, `summary`, `keyPoints`, `perspectiveComparison`, `topic`, `sourceCount`, `updatedAt`, attributed `sourceArticles`, and stable stub `isBookmarked: false`), returns `404 NOT_FOUND` for unknown IDs, never serializes internal `extractedText`, and does not write reading history.
- [x] HTTP integration tests via `createApp(deps)` cover ordering, WIB fallback, explicit missing date, `personalized=true` fallback, pagination bounds, `404`, and `extractedText` non-leakage.

## Comments

- Implemented in `f8c577b` (`feat(backend): add daily digest and story read api (ticket 03)`).
- Code review fixes in `cb68e95` (`fix(backend): address code review findings for ticket 03`).
