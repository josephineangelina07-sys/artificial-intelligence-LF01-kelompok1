# 02: Fact-check history and detail API

**What to build:** `GET /api/v1/fact-checks` and `GET /api/v1/fact-checks/:id`, so a **User** can list their past **FactCheck**s newest first and reopen one. Other **User**s' fact-checks stay invisible. See spec: `../spec.md`.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] `GET /` takes `page` and `limit` (default 20, max 30), sits behind `requireAuth` and `publicRateLimiter`, and returns `items` and `pagination` ordered by `createdAt DESC, id DESC`, using the `[userId, createdAt]` index.
- [ ] List items return `id`, `claim`, `verdict`, `createdAt` and `evidenceCount`. They leave out `inputText` and `evidence`.
- [ ] `GET /:id` returns the full **FactCheck** (`inputText`, `claim`, `verdict`, `explanation`, `evidence`, `createdAt`). It returns `404 NOT_FOUND` when the id is missing, malformed, or belongs to another **User**.
- [ ] `docs/architecture.md` documents the three endpoints, and the "Fact-Check Standalone" row is marked in progress.
- [ ] HTTP tests cover:
  - 401
  - empty history
  - ordering and pagination across 2 pages
  - list items without `inputText`
  - detail for the owner
  - 404 for another **User** and for an unknown id
- [ ] `npm run check` passes in `backend/`.
