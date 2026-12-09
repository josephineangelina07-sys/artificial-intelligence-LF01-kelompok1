# NewsBit — Backend Story Search & Digest Archive Dates

**Status:** ready-for-agent

## Problem Statement

1. **Cross-Digest Story Search**: Readers on `/search` need to find **Story** items across all historical **Digest**s by keyword, including Indonesian inflected word forms (e.g., `"kenaikan"` matching `"naik"`) and partial-word typing, filtered optionally by **Topic**. Currently, `GET /api/v1/digest` only returns **Story** items for a single calendar date, and `docs/frontend-blueprint.md` §5.2 marks `GET /api/v1/stories` as not yet implemented.
2. **Available Digest Archive Dates**: Readers browsing past **Digest**s via the archive date picker on `/` currently have no lightweight way to discover which `Asia/Jakarta` (WIB) calendar dates actually contain **Story** items, forcing blind date queries that return empty `items: []` payloads on dates without a populated **Digest**.

## Solution

Add two non-breaking, public read endpoints under `/api/v1` (with `optionalAuth` and `publicRateLimiter`), extend the frontend typed API client (`frontend/src/lib/api/`), and synchronize architecture and frontend blueprint docs:

1. **`GET /api/v1/stories`**: Cross-**Digest** keyword search over `Story.title` and `Story.summary` powered by a hybrid PostgreSQL Full-Text Search (`'indonesian'` Snowball stemmer with a GIN expression index) plus per-token `ILIKE` matching, ranked relevance-first (`title` above `summary`, tie-broken by `digestDate DESC, updatedAt DESC, id ASC`), paginated up to 30 items per page, and hydrated with `STORY_CARD_SELECT` and `isBookmarked`.
2. **`GET /api/v1/digest/dates`**: Zero-migration endpoint returning available WIB `YYYY-MM-DD` dates (newest first, default `90`, clamped max `365`) for **Digest**s that have at least one **Story**.

No changes to `GLOSSARY.md` and no new ADRs are needed (the endpoints reuse existing **Digest** and **Story** concepts, and the search implementation is reversible behind the HTTP contract).

## User Stories

1. As a guest visitor, I want to search **Story** items across all **Digest**s by keyword—including Indonesian inflected forms, partial-word queries, and order-independent multi-word queries—so that I can find past coverage quickly.
2. As a guest visitor, I want to filter **Story** search results by a single canonical **Topic** slug and paginate up to 30 items per page, so that search results stay focused and fast.
3. As a guest visitor, I want **Story** items matching in `title` to rank above summary-only matches, with newer **Digest**s breaking ties, so that the most relevant and recent coverage appears first.
4. As an authenticated **User**, I want search results to include accurate `isBookmarked` flags without recording **ReadingHistory**, so that browsing search results does not pollute my reading log.
5. As a guest visitor or authenticated **User**, I want to fetch the list of WIB **Digest** archive dates that contain at least one **Story**, so that the archive date picker only offers populated dates.

## Implementation Decisions

### Endpoint 1: `GET /api/v1/stories` (Cross-Digest Story Search)

#### Route, Auth & Rate Limiting
- Add `router.get("/", deps.optionalAuth, ...)` at the top of `createStoriesRouter` in `backend/src/routes/stories.ts` (before `/:id/timeline` and `/:id`).
- Inherits `publicRateLimiter` (`120 req/min`) mounted on `/api/v1/stories` in `backend/src/app.ts`.
- Does **not** write **ReadingHistory** (only `GET /api/v1/stories/:id` records **ReadingHistory**).

#### Query Validation (Zod -> `400 VALIDATION_ERROR`)
Validate `req.query` with Zod and format errors via `z.flattenError`:
- `q`: `z.string().trim().min(2).max(100)` (required).
- `topic`: `z.enum(CANONICAL_TOPIC_SLUGS).optional()`.
- `page`: `positiveIntStringSchema.optional()` (default `1`).
- `limit`: `positiveIntStringSchema.optional()` (default `20`, clamped at max `30` via `resolvePaging` from `backend/src/lib/storyCard.ts`).

#### SQL Migration (GIN Expression Index)
Create one SQL-only migration via `npx prisma migrate dev --create-only --name add_story_search_index` and apply it to both the dev DB and `*_test` DB (`npm run db:migrate:test`):

```sql
CREATE INDEX "Story_search_tsv_idx" ON "Story" USING GIN (
  (
    setweight(to_tsvector('indonesian', coalesce("title", '')), 'A') ||
    setweight(to_tsvector('indonesian', coalesce("summary", '')), 'B')
  )
);
```

- **Prisma 7 caveat**: `backend/prisma/schema.prisma` does not declare expression indexes, so **no** changes are made to `schema.prisma`. Do **not** run `prisma db push` (which would drop the unmanaged index), and verify that future `prisma migrate dev` diffs do not emit a spurious `DROP INDEX "Story_search_tsv_idx"`.

#### Hybrid Matching Logic (over `Story.title` and `Story.summary` only)
- **Tokenization & Escaping**:
  - Split trimmed `q` on `/\s+/`.
  - Lowercase tokens for deduplication, deduplicate while preserving order, and cap at `10` tokens (`MAX_SEARCH_TOKENS = 10`).
  - Escape LIKE wildcards in each token (`\` -> `\\`, `%` -> `\%`, `_` -> `\_`) and wrap as `%<escaped>%`.
- **Match Predicate**: A **Story** matches when either branch holds:
  1. **FTS branch**: `numnode(tsq.query) > 0 AND tsv @@ tsq.query`, where `tsq.query = websearch_to_tsquery('indonesian', $q)` and `tsv = setweight(to_tsvector('indonesian', coalesce(s."title", '')), 'A') || setweight(to_tsvector('indonesian', coalesce(s."summary", '')), 'B')`.
  2. **Per-token `ILIKE` branch**: Every token satisfies `(s."title" ILIKE $pat ESCAPE '\' OR s."summary" ILIKE $pat ESCAPE '\')`.
- **Optional `Topic` Filter**: Applied on top of the search predicate via `JOIN "Topic" t ON t."id" = s."topicId"` and `t."slug" = $topic`.

#### Relevance-First Ranking & Tie-Break
- **Primary tier (`title_hit`)**: `1` if `(numnode(tsq.query) > 0 AND to_tsvector('indonesian', coalesce(s."title", '')) @@ tsq.query)` OR every token matches `s."title" ILIKE $pat ESCAPE '\'`, else `0`. This guarantees full title hits always outrank summary-only hits—even when a summary repeats a term many times or on `ILIKE`-only partial hits.
- **Secondary score (`fts_rank`)**: `CASE WHEN numnode(tsq.query) > 0 AND tsv @@ tsq.query THEN ts_rank_cd(tsv, tsq.query) ELSE 0 END` (weights A=`title` `1.0`, B=`summary` `0.4`).
- **Deterministic tie-breakers**: `d."digestDate" DESC, s."updatedAt" DESC, s."id" ASC`.

#### Safe Parameterization & Hydration
- Import `{ Prisma, type PrismaClient }` from `../generated/prisma/client.js` (Prisma 7 value export provides `Prisma.sql`, `Prisma.join`, `Prisma.empty` for safe parameterization, following the `$queryRaw` pattern in `GET /:id/timeline`).
- Execute two parallel `$queryRaw` queries sharing the same `whereClause` fragment:
  1. `COUNT(*)::int AS total`
  2. Paged `SELECT s."id" ... ORDER BY title_hit DESC, fts_rank DESC, d."digestDate" DESC, s."updatedAt" DESC, s."id" ASC LIMIT $limit OFFSET $skip`
  Running count and paged IDs separately ensures `total` and `totalPages` remain accurate even when `page > totalPages` (avoiding `COUNT(*) OVER()` returning 0 rows on out-of-range pages).
- If paged `ids` is non-empty, hydrate with `prisma.story.findMany({ where: { id: { in: ids } }, select: STORY_CARD_SELECT })`, reorder in memory to match the SQL rank order, overlay `isBookmarked` via `findBookmarkedStoryIds`, map via `toStoryCard`, and return `200 OK` with `ok({ items, pagination: buildPagination(page, limit, total) })`. Never expose `SourceArticle.extractedText`.

---

### Endpoint 2: `GET /api/v1/digest/dates` (Available Archive Dates)

#### Route, Auth & Rate Limiting
- Add `router.get("/dates", ...)` to `createDigestRouter` in `backend/src/routes/digest.ts`.
- Inherits `optionalAuth` and `publicRateLimiter` (`120 req/min`) mounted on `/api/v1/digest` in `backend/src/app.ts` (public; invalid or expired Bearer header still returns `401` per `optionalAuth`).

#### Query Validation (Zod -> `400 VALIDATION_ERROR`)
- `limit`: `positiveIntStringSchema.optional()`, default `90`, clamped at max `365` (`DEFAULT_ARCHIVE_DATES_LIMIT = 90`, `MAX_ARCHIVE_DATES_LIMIT = 365`).

#### Behavior & Response
- Query `Digest`s that have at least one **Story**:
  ```ts
  deps.prisma.digest.findMany({
    where: { stories: { some: {} } },
    orderBy: { digestDate: "desc" },
    take: limit,
    select: { digestDate: true },
  })
  ```
- Reuses existing `Digest.digestDate` unique index and `Story(digestId, topicId)` index—zero migration needed.
- **Response `200 OK`**: `ok({ dates: rows.map((row) => row.digestDate) })` (ISO `YYYY-MM-DD` WIB strings, newest first; empty DB returns `{ dates: [] }`).

---

### Frontend Typed API Client (`frontend/src/lib/api/`)
- `frontend/src/lib/api/types.ts`:
  - Update the `StoryCard` doc comment to include search.
  - Add `DigestDatesResponse`: `{ dates: string[] }`.
- `frontend/src/lib/api/endpoints.ts`:
  - Add `SearchStoriesQuery` (`{ q: string; topic?: TopicSlug; page?: number; limit?: number }`) and `searchStories(query: SearchStoriesQuery, accessToken?: Token): Promise<Paginated<StoryCard>>` calling `GET /stories`.
  - Add `DigestDatesQuery` (`{ limit?: number }`) and `getDigestDates(query: DigestDatesQuery = {}): Promise<DigestDatesResponse>` calling `GET /digest/dates`.
- Automatically re-exported via `frontend/src/lib/api/index.ts`.

### Docs Sync
- `docs/architecture.md`: Update the status table and API Surface section from 14 to 16 endpoints by adding `GET /api/v1/stories` and `GET /api/v1/digest/dates`.
- `docs/frontend-blueprint.md`:
  - Move `GET /api/v1/stories` (`searchStories`) from §5.2 ("Belum Ada di Backend") to §5.1 (*As-Built*).
  - Add `GET /api/v1/digest/dates` (`getDigestDates`) to §5.1.
  - Remove or repurpose §5.2 since both backend endpoints are now built.
  - Update search notes to reflect relevance-first ordering (`title` > `summary`, tie-break `digestDate DESC, updatedAt DESC`) and `q` length `2..100`.

## Edge Cases

1. **Indonesian bidirectional stemming**: `'indonesian'` Snowball stemmer matches `"kenaikan"` <-> `"naik"` and `"pajak"` <-> `"perpajakan"` in both query and indexed document directions.
2. **Partial-word typing**: Query `"ekon"` misses FTS stemmer (`"ekonomi"`) but matches via the per-token `ILIKE` branch (`%ekon%`), returning matching **Story** items.
3. **Multi-word order-independent AND + token cap**: Query `"bank indonesia"` matches `"Indonesia dan Bank Dunia"` because every token must match `title` or `summary`; tokens are deduplicated case-insensitively and capped at `10` (`MAX_SEARCH_TOKENS`) to bound query cost.
4. **LIKE wildcard escaping**: Characters `%`, `_`, and `\` in `q` are escaped (`\%`, `\_`, `\\`) with `ESCAPE '\'` so `%` or `_` never acts as a wildcard matching arbitrary **Story** rows.
5. **Stopword- or punctuation-only queries**: Queries such as `"yang di"` or `"!!"` produce an empty `tsquery` (`numnode(tsq.query) = 0`). Guarding FTS checks with `numnode(tsq.query) > 0` prevents `ts_rank_cd` or `@@` edge-case surprises while allowing valid 2+ char tokens (e.g. `"di"`) to fall back cleanly to `ILIKE` if present.
6. **Out-of-range pagination (`page > totalPages`)**: Separate `COUNT(*)::int` and paged `SELECT` queries preserve accurate `total` and `totalPages` alongside `items: []`.
7. **Empty `Digest` exclusion**: `GET /api/v1/digest/dates` excludes **Digest** rows with zero **Story** items (`stories: { some: {} }`), returning `{ dates: [] }` when none exist.
8. **`optionalAuth` behavior**: `isBookmarked` is populated accurately for authenticated **User**s on `GET /api/v1/stories` and always `false` for guests; an invalid or expired Bearer token returns `401 UNAUTHORIZED` / `401 TOKEN_EXPIRED` on both endpoints.
9. **Test DB requirement**: Integration tests require the `backend-postgres` Docker container running and migrations applied to the `*_test` database (`npm run db:migrate:test`).

## Testing Decisions

- **Testing Seam**: HTTP seam via `createApp(deps)` (Vitest + Supertest) against the real `*_test` PostgreSQL database (`backend-postgres`), using a fake `AuthVerifier` for `optionalAuth` tests.
- **Test Philosophy**: Assert only external HTTP status codes, JSON envelopes, ordering, pagination, and absence of `extractedText`—never internal helper functions.
- **Test Suites**:
  - `backend/tests/story-search.test.ts`: validation (`400 VALIDATION_ERROR` on missing/short/long `q`, invalid `topic`, invalid `page`/`limit`), Indonesian stemming, partial-word `ILIKE`, multi-word order-independent AND, LIKE wildcard escaping (`%`, `_`, `\`), stopword/punctuation-only queries, `title` > `summary` relevance ranking + `digestDate DESC, updatedAt DESC` tie-break, `topic` filter, pagination + `page > totalPages` + `limit` cap at 30, `optionalAuth` `isBookmarked` without recording **ReadingHistory**, invalid token `401`, and no `extractedText` leak.
  - `backend/tests/digest-dates.test.ts`: newest-first ordering, empty **Digest** exclusion, `limit` default (`90`) and max clamp (`365`), `400 VALIDATION_ERROR` on invalid `limit`, empty DB returning `{ dates: [] }`, and invalid Bearer token returning `401`.

## Out of Scope

- Frontend UI pages or components (`/search` page, archive date picker UI).
- Searching `SourceArticle.extractedText`, `Story.keyPoints`, or `Story.perspectiveComparison`.
- Fuzzy typo tolerance (`pg_trgm` / Levenshtein), autocomplete/suggestions, or date-range filters on `GET /api/v1/stories`.
- Custom **Topic**s (`Topic.isCustom = true`) or external search engines (Meilisearch, Typesense, Elasticsearch).

## Ticket Breakdown

Split into 2 independent vertical-slice tickets (`Blocked by: None`):
- [01-story-search.md](issues/01-story-search.md) — Postgres GIN expression index migration, `GET /api/v1/stories`, `searchStories` typed client, docs sync, and integration tests.
- [02-digest-archive-dates.md](issues/02-digest-archive-dates.md) — `GET /api/v1/digest/dates` (zero migration), `getDigestDates` typed client, docs sync, and integration tests.
