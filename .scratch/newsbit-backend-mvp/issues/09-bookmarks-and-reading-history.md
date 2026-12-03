# 09: Bookmarks & Reading History

**What to build:** Let an authenticated **User** save **Story** items as **Bookmark**s and see their **ReadingHistory**. Add `GET /api/v1/bookmarks` (optional `topic` filter, paginated), idempotent `POST /api/v1/bookmarks/:storyId`, `DELETE /api/v1/bookmarks/:storyId`, and `GET /api/v1/history` (most recent first, optional `date` filter, paginated). `GET /api/v1/stories/:id` returns a real `isBookmarked` instead of the Wave 1 stub, and records **ReadingHistory** when the caller is authenticated.

**Blocked by:** 07: Atomic DailyQuota Enforcement, Burst Protection & Failure Refund

**Status:** ready-for-agent

## Data model (new Prisma migration)

- **`Bookmark`**: `userId` (UUID FK → `User`, cascade), `storyId` (FK → `Story`, cascade), `createdAt`. Composite PK `(userId, storyId)`. Index `(userId, createdAt desc)`.
- **`ReadingHistory`**: `userId` (UUID FK → `User`, cascade), `storyId` (FK → `Story`, cascade), `firstReadAt`, `lastReadAt`. Composite PK `(userId, storyId)`. Index `(userId, lastReadAt desc)`. There is one row per **User**/**Story**: re-opening a Story bumps `lastReadAt` instead of adding a row, so the table stays bounded.
- Cascade on **Story** deletion matches existing **ChatThread** behavior: a `{ "force": true }` ingest rebuild deletes that day's Stories, and their Bookmarks and history rows go with them. This is acceptable for Wave 2. Note it in the endpoint docs.

## Acceptance criteria

### Bookmarks (all Bearer, via `requireAuth`)

- [ ] `POST /api/v1/bookmarks/:storyId` returns `201` with the bookmark when newly created, and `200` with the same shape when it already existed (idempotent). Returns `404 NOT_FOUND` when the **Story** does not exist. Concurrent duplicate requests must not produce a `500`: handle the unique violation, following the pattern in `findOrCreateChatThread` (`backend/src/routes/chat.ts`).
- [ ] `DELETE /api/v1/bookmarks/:storyId` returns `200` with `{ storyId, removed: true }` when a bookmark was deleted and `{ storyId, removed: false }` when none existed (idempotent). Returns `404 NOT_FOUND` only when the **Story** itself does not exist.
- [ ] `GET /api/v1/bookmarks` accepts `topic` (canonical slug, validated with the same Zod enum as `/digest`), `page`, and `limit` (default 20, max 30). Results are ordered by `Bookmark.createdAt` desc and returned as `{ items, pagination: { page, limit, total, totalPages } }`, matching `/digest`.
- [ ] Each item is a **Story** card: `id`, `digestDate`, `title`, `summary`, `topic`, `sourceCount`, `updatedAt`, plus `bookmarkedAt`. Reuse the digest item selection/shape from `backend/src/routes/digest.ts` instead of defining a new one, and never include `extractedText`.

### Reading history

- [ ] `GET /api/v1/stories/:id` with a valid Bearer token upserts **ReadingHistory** (`lastReadAt = now`, `firstReadAt` set only on insert). Guests and requests with no token record nothing. A failure to record history is logged and must not fail the Story response.
- [ ] `GET /api/v1/stories/:id` returns `isBookmarked: true|false` for authenticated callers, and always `false` for guests.
- [ ] `GET /api/v1/history` (Bearer) accepts `date` (`YYYY-MM-DD`, meaning the WIB calendar day of `lastReadAt`, computed with the helpers in `backend/src/lib/wib.ts`), `page`, and `limit` (default 20, max 30). Results are ordered by `lastReadAt` desc. Items use the same Story card shape plus `lastReadAt` and `isBookmarked`.
- [ ] An invalid `date`, `topic`, `page`, or `limit` returns `400 VALIDATION_ERROR`.

### Wiring & docs

- [ ] New routers are mounted in `createApp` (`backend/src/app.ts`) under `/api/v1/bookmarks` and `/api/v1/history`, with `requireAuth`.
- [ ] Add **Bookmark** and **ReadingHistory** to `GLOSSARY.md` using the existing format (definition plus _Avoid_ line).
- [ ] Update `spec.md` "Out of Scope" to note that bookmarks and history moved into ticket 09.

### Tests (HTTP seam via `createApp(deps)`, fake `AuthVerifier`)

- [ ] Bookmark lifecycle: POST → 201, POST again → 200, list shows one item, DELETE → `removed: true`, DELETE again → `removed: false`, list empty.
- [ ] POST/DELETE on an unknown story id → 404. Every bookmark/history endpoint without a token → 401.
- [ ] `topic` filter and pagination on `GET /bookmarks`. User A never sees User B's bookmarks or history.
- [ ] `GET /stories/:id` as guest → `isBookmarked: false` and no history row. As an authenticated user → history row created, and reopening bumps `lastReadAt` without a new row. `isBookmarked` reflects the bookmark state.
- [ ] `GET /history?date=` returns only stories last read on that WIB day, with a boundary test around 00:00 WIB (17:00 UTC).
- [ ] Deleting a Story (simulated force rebuild) removes its Bookmark and ReadingHistory rows.

## Out of scope

- Pinning chat messages, share links, fact-checks (later tickets).
- Deleting or clearing reading history (can follow if the frontend needs it).

## Comments
