# 02: Available Digest Archive Dates (`GET /api/v1/digest/dates`)

**What to build:** Add `GET /api/v1/digest/dates` to `backend/src/routes/digest.ts` (zero-migration slice) returning ISO `YYYY-MM-DD` WIB dates newest first for **Digest**s that contain at least one **Story**. Extend `frontend/src/lib/api/` with `getDigestDates`, update `docs/architecture.md` and `docs/frontend-blueprint.md`, and add HTTP integration tests.

**Blocked by:** None

**Status:** resolved

## Design

### Route, Auth & Validation (`backend/src/routes/digest.ts`)
- Add `router.get("/dates", ...)` to `createDigestRouter`.
- Inherits `optionalAuth` and `publicRateLimiter` (`120 req/min`) mounted on `/api/v1/digest` in `backend/src/app.ts` (public; invalid or expired Bearer headers still return `401` per `optionalAuth`).
- Validate `req.query` with Zod (`z.flattenError` -> `400 VALIDATION_ERROR`):
  - `limit`: `positiveIntStringSchema.optional()`, default `90`, clamped at max `365` (`DEFAULT_ARCHIVE_DATES_LIMIT = 90`, `MAX_ARCHIVE_DATES_LIMIT = 365`).

### Query & Response (Zero Migration)
- Query `Digest`s that have at least one **Story**:
  ```ts
  const digests = await deps.prisma.digest.findMany({
    where: { stories: { some: {} } },
    orderBy: { digestDate: "desc" },
    take: limit,
    select: { digestDate: true },
  });
  ```
- Covered by existing `Digest.digestDate` unique index and `Story(digestId, topicId)` index; no Prisma schema change or migration needed.
- Return `200 OK` with `ok({ dates: digests.map((d) => d.digestDate) })` (newest first, `{ dates: [] }` when none exist).

### Frontend Client & Docs Sync
- `frontend/src/lib/api/types.ts`: export `DigestDatesResponse { dates: string[] }`.
- `frontend/src/lib/api/endpoints.ts`: export `DigestDatesQuery` (`{ limit?: number }`) and `getDigestDates(query: DigestDatesQuery = {}): Promise<DigestDatesResponse>` calling `GET /digest/dates`.
- `docs/architecture.md`: document `GET /api/v1/digest/dates` in the API Surface table (and update total endpoint count to 16 once ticket 01 is also merged).
- `docs/frontend-blueprint.md`: add `GET /api/v1/digest/dates` (`getDigestDates()`) to §5.1 (*As-Built*).

## Acceptance criteria

### Backend API (`GET /api/v1/digest/dates`)
- [x] `GET /api/v1/digest/dates` is mounted via `createDigestRouter` and inherits `optionalAuth` + `publicRateLimiter`.
- [x] `limit` defaults to `90`, clamps at max `365`, and rejects invalid values (`0`, negative, non-numeric) with `400 VALIDATION_ERROR`.
- [x] Returns `200 OK` with `ok({ dates: string[] })` ordered newest first (`digestDate` descending), excluding **Digest**s with zero **Story** items, and returning `{ dates: [] }` when empty.
- [x] Invalid or expired Bearer token returns `401` per `optionalAuth`.

### Frontend Client & Docs
- [x] `DigestDatesResponse`, `DigestDatesQuery`, and `getDigestDates` added to `frontend/src/lib/api/` (`types.ts`, `endpoints.ts`, re-exported via `index.ts`).
- [x] `docs/architecture.md` and `docs/frontend-blueprint.md` updated for `GET /api/v1/digest/dates`.

### Tests (`backend/tests/digest-dates.test.ts`, HTTP seam via `createApp(deps)`)
- [x] Returns populated **Digest** dates newest first and excludes empty **Digest**s.
- [x] Respects `limit` default (`90`) and max clamp (`365`), and rejects invalid `limit` with `400 VALIDATION_ERROR`.
- [x] Empty database returns `{ dates: [] }`.
- [x] Invalid Bearer token returns `401`.

## Verification

Ensure `backend-postgres` Docker container is running, then run:
- From `backend/`:
  - `npm run check`
- From `frontend/`:
  - `npm run check`

## Out of scope

- Frontend archive date picker UI on `/`.
- Per-**Topic** date filtering or **Story** counts per date.

## Comments

- Implemented in `4d33526` (no review-fix commit required).
