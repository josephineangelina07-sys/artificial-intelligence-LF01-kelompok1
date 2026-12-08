# 01: Cross-Digest Story Search (`GET /api/v1/stories`)

**What to build:** Add `GET /api/v1/stories` (`optionalAuth`, `publicRateLimiter`) to search **Story** items across all **Digest**s over `Story.title` and `Story.summary` using hybrid PostgreSQL Full-Text Search (`'indonesian'` Snowball stemmer + GIN expression index) and per-token `ILIKE`, ranked relevance-first (`title` above `summary`, tie-broken by `digestDate DESC, updatedAt DESC, id ASC`). Extend `frontend/src/lib/api/` with `searchStories`, update `docs/architecture.md` and `docs/frontend-blueprint.md`, and add HTTP integration tests.

**Blocked by:** None

**Status:** resolved

## Design

### Migration (SQL-only, no `schema.prisma` change)
- Create a SQL-only migration via `npx prisma migrate dev --create-only --name add_story_search_index`:
  ```sql
  CREATE INDEX "Story_search_tsv_idx" ON "Story" USING GIN (
    (
      setweight(to_tsvector('indonesian', coalesce("title", '')), 'A') ||
      setweight(to_tsvector('indonesian', coalesce("summary", '')), 'B')
    )
  );
  ```
- Apply to both dev DB (`npx prisma migrate deploy` / `npm run db:migrate`) and `*_test` DB (`npm run db:migrate:test`).
- **Prisma 7 caveat**: Because `backend/prisma/schema.prisma` does not declare expression indexes, do **not** run `prisma db push` and verify future `prisma migrate dev` runs do not emit a spurious `DROP INDEX "Story_search_tsv_idx"`.

### Route, Auth & Validation (`backend/src/routes/stories.ts`)
- Mount `router.get("/", deps.optionalAuth, ...)` at the top of `createStoriesRouter` (before `/:id/timeline` and `/:id`). It inherits `publicRateLimiter` (`120 req/min`) from `backend/src/app.ts` and must **not** record **ReadingHistory**.
- Validate `req.query` with Zod (`z.flattenError` -> `400 VALIDATION_ERROR`):
  - `q`: `z.string().trim().min(2).max(100)` (required).
  - `topic`: `z.enum(CANONICAL_TOPIC_SLUGS).optional()`.
  - `page`: `positiveIntStringSchema.optional()` (default `1`).
  - `limit`: `positiveIntStringSchema.optional()` (default `20`, clamped at max `30` via `resolvePaging`).

### Hybrid Search, Ranking & Hydration
- **Tokenization & LIKE escaping**:
  - Split trimmed `q` on `/\s+/`, lowercase for deduplication, deduplicate preserving order, and cap at `10` tokens (`MAX_SEARCH_TOKENS = 10`).
  - Escape `\`, `%`, `_` (`\\`, `\%`, `\_`) and wrap each token as `%<escaped>%`.
- **SQL predicate**:
  - `tsv = setweight(to_tsvector('indonesian', coalesce(s."title", '')), 'A') || setweight(to_tsvector('indonesian', coalesce(s."summary", '')), 'B')`
  - `tsq.query = websearch_to_tsquery('indonesian', $q)`
  - Match when `(numnode(tsq.query) > 0 AND tsv @@ tsq.query)` **OR** every token satisfies `(s."title" ILIKE $pat ESCAPE '\' OR s."summary" ILIKE $pat ESCAPE '\')`.
  - When `topic` is provided, filter with `JOIN "Topic" t ON t."id" = s."topicId"` and `t."slug" = $topic`.
- **Relevance-first ordering**:
  - Primary tier `title_hit`: `1` if `(numnode(tsq.query) > 0 AND to_tsvector('indonesian', coalesce(s."title", '')) @@ tsq.query)` OR every token matches `s."title" ILIKE $pat ESCAPE '\'`, else `0`.
  - Secondary score `fts_rank`: `CASE WHEN numnode(tsq.query) > 0 AND tsv @@ tsq.query THEN ts_rank_cd(tsv, tsq.query) ELSE 0 END`.
  - Order by `title_hit DESC, fts_rank DESC, d."digestDate" DESC, s."updatedAt" DESC, s."id" ASC`.
- **Safe parameterization & hydration**:
  - Import `{ Prisma, type PrismaClient }` from `../generated/prisma/client.js` (`Prisma.sql`, `Prisma.join`, `Prisma.empty`).
  - Run two parallel `$queryRaw` queries sharing the same `whereClause` (`COUNT(*)::int AS total` and paged `SELECT s."id" ... LIMIT $limit OFFSET $skip`) so `total` and `totalPages` stay accurate when `page > totalPages`.
  - Hydrate non-empty `ids` via `prisma.story.findMany({ where: { id: { in: ids } }, select: STORY_CARD_SELECT })`, reorder in memory to match the SQL rank order, overlay `isBookmarked` via `findBookmarkedStoryIds`, map via `toStoryCard`, and return `ok({ items, pagination: buildPagination(page, limit, total) })`. Never expose `SourceArticle.extractedText`.

### Frontend Client & Docs Sync
- `frontend/src/lib/api/types.ts`: update `StoryCard` doc comment to include search.
- `frontend/src/lib/api/endpoints.ts`: export `SearchStoriesQuery` and `searchStories(query: SearchStoriesQuery, accessToken?: Token): Promise<Paginated<StoryCard>>` calling `GET /stories`.
- `docs/architecture.md`: document `GET /api/v1/stories` in the API Surface table (total endpoint count reaches 16 once ticket 02 is also merged).
- `docs/frontend-blueprint.md`: move `GET /api/v1/stories` (`searchStories`) from §5.2 to §5.1 (*As-Built*), update search ordering notes to relevance-first (`title` > `summary`, tie-break `digestDate DESC, updatedAt DESC`) and `q` length `2..100`.

## Acceptance criteria

### Migration
- [x] SQL migration adds GIN expression index `"Story_search_tsv_idx"` on `"Story"` (`'indonesian'` stemmer, weight `'A'` on `"title"`, `'B'` on `"summary"`) without modifying `backend/prisma/schema.prisma`.
- [x] Migration applies cleanly to both dev DB and `*_test` DB (`npm run db:migrate:test`).

### Backend API (`GET /api/v1/stories`)
- [x] Route `GET /` is mounted on `/api/v1/stories` with `optionalAuth` and inherits `publicRateLimiter`, without recording **ReadingHistory**.
- [x] Invalid `q` (missing, whitespace-only, `< 2` or `> 100` chars after trim), invalid `topic`, or invalid `page`/`limit` returns `400 VALIDATION_ERROR`.
- [x] Hybrid FTS + per-token `ILIKE` matches across all **Digest**s over `title` and `summary` only, handles Indonesian stemming (`"kenaikan"` <-> `"naik"`, `"pajak"` <-> `"perpajakan"`), partial-word queries (`"ekon"`), multi-word order-independent AND (capped at 10 deduped tokens), escaped LIKE wildcards (`%`, `_`, `\`), and stopword/punctuation-only queries (`numnode(tsq.query) = 0`).
- [x] Ranking places title hits above summary-only hits, with `digestDate DESC, updatedAt DESC, id ASC` tie-breakers.
- [x] Response returns `200 OK` with `ok({ items, pagination })`, `STORY_CARD_SELECT` shape (`toStoryCard`), accurate `isBookmarked` for authenticated **User**s (`false` for guests), `limit` capped at `30`, accurate `total`/`totalPages` when `page > totalPages`, and no `SourceArticle.extractedText`.

### Frontend Client & Docs
- [x] `searchStories` and `SearchStoriesQuery` added to `frontend/src/lib/api/endpoints.ts` (re-exported by `index.ts`) and `StoryCard` comment updated in `types.ts`.
- [x] `docs/architecture.md` and `docs/frontend-blueprint.md` updated for `GET /api/v1/stories`.

### Tests (`backend/tests/story-search.test.ts`, HTTP seam via `createApp(deps)`)
- [x] Validation errors (`400 VALIDATION_ERROR`) for missing/short/long `q`, invalid `topic`, invalid `page`/`limit`.
- [x] Indonesian bidirectional stemming (`"kenaikan"` <-> `"naik"`, `"pajak"` <-> `"perpajakan"`), partial-word `ILIKE`, and multi-word order-independent AND matching.
- [x] LIKE wildcard escaping (`%`, `_`, `\`) and stopword/punctuation-only query safety.
- [x] Relevance-first ordering (`title` > `summary` even when summary repeats term) and `digestDate DESC, updatedAt DESC` tie-breaking.
- [x] `topic` filter, pagination (`limit` cap at `30`, `page > totalPages` preserving `total`/`totalPages`), `optionalAuth` `isBookmarked` without **ReadingHistory** writes, invalid Bearer token `401`, and no `extractedText` leak.

## Verification

Ensure `backend-postgres` Docker container is running, then run:
- From `backend/`:
  - `npm run db:migrate`
  - `npm run db:migrate:test`
  - `npm run check`
- From `frontend/`:
  - `npm run check`

## Out of scope

- Frontend `/search` UI page/components.
- Searching `SourceArticle.extractedText`, `Story.keyPoints`, or `Story.perspectiveComparison`.
- Fuzzy typo matching (`pg_trgm`), autocomplete, or date-range filters on `/stories`.

## Comments

- Frontend typed client (`frontend/src/lib/api/types.ts`, `frontend/src/lib/api/endpoints.ts`) and docs sync (`docs/architecture.md`, `docs/frontend-blueprint.md`) landed in `4d33526`.
- SQL GIN index migration (`backend/prisma/migrations/20261208110000_add_story_search_index/migration.sql`), `GET /api/v1/stories` in `backend/src/routes/stories.ts`, and HTTP integration tests (`backend/tests/story-search.test.ts`) landed in `5e79228`.
- Two-axis code review (`4e8092d...HEAD`): Standards passed with 0 hard violations (4 minor judgement calls); Spec passed with 0 missing/partial requirements, 0 scope creep, and 0 wrong implementations. Extracted shared `fromAndWhere` `Prisma.sql` fragment in `c473abd` (`refactor(stories): extract shared search FROM/WHERE SQL fragment`).
- Verification: `cd backend; npm run check` passed (15/15 test files, 153/153 tests); `cd frontend; npm run check` passed (`lint`, `typecheck`, `next build`).
- Migration `20261208110000_add_story_search_index` applied to local `newsbit_dev` and `newsbit_test`; remote Supabase not applied.
