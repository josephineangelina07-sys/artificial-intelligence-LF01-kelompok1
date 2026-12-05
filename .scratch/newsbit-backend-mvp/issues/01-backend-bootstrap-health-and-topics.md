# 01: Backend Bootstrap, Health Check & Seeded Topic Catalog

**What to build:** End-to-end runnable `backend/` Express + TypeScript + Prisma service on port `3006` exposing `GET /api/v1/health` and `GET /api/v1/topics` with the `createApp(deps)` testing seam, standard `{ success, data, error }` JSON envelope (`camelCase`, UTC timestamps), CORS (`CORS_ORIGIN`, default `http://localhost:3005`), centralized error mapping, and seeded 8 canonical **Topic**s (`isCustom: false`).

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] `backend/` initializes cleanly with TypeScript, Express, Prisma over PostgreSQL, and Vitest + Supertest integration test harness against a real test Postgres database.
- [x] `Topic` model exists with unique `slug`, `name`, and `isCustom` (default `false`), seeded idempotently with the 8 canonical slugs (`nasional`, `ekonomi`, `teknologi`, `internasional`, `olahraga`, `hiburan`, `gaya-hidup`, `otomotif`).
- [x] `GET /api/v1/health` verifies database connectivity and returns `{ success: true, data: ..., error: null }` (and `500 INTERNAL_ERROR` envelope on DB failure).
- [x] `GET /api/v1/topics` returns all 8 canonical **Topic**s (`isCustom: false`) wrapped in the standard envelope.
- [x] CORS allows configured `CORS_ORIGIN` (default `http://localhost:3005`) and unknown routes/errors return the standard error envelope without leaking secrets or stack traces.
- [x] Integration tests hit `createApp(deps)` via Supertest against test Postgres and pass.

## Comments

- Implemented in `b367adf` (`feat(backend): bootstrap express prisma service with health and topics (ticket 01)`).
- Code review fixes in `0eee6fb` (`fix(backend): address code review findings for ticket 01`).
