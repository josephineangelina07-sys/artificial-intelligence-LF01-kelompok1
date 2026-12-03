# 01: Backend Bootstrap, Health Check & Seeded Topic Catalog

**What to build:** End-to-end runnable `backend/` Express + TypeScript + Prisma service on port `3006` exposing `GET /api/v1/health` and `GET /api/v1/topics` with the `createApp(deps)` testing seam, standard `{ success, data, error }` JSON envelope (`camelCase`, UTC timestamps), CORS (`CORS_ORIGIN`, default `http://localhost:3005`), centralized error mapping, and seeded 8 canonical **Topic**s (`isCustom: false`).

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] `backend/` initializes cleanly with TypeScript, Express, Prisma over PostgreSQL, and Vitest + Supertest integration test harness against a real test Postgres database.
- [ ] `Topic` model exists with unique `slug`, `name`, and `isCustom` (default `false`), seeded idempotently with the 8 canonical slugs (`nasional`, `ekonomi`, `teknologi`, `internasional`, `olahraga`, `hiburan`, `gaya-hidup`, `otomotif`).
- [ ] `GET /api/v1/health` verifies database connectivity and returns `{ success: true, data: ..., error: null }` (and `500 INTERNAL_ERROR` envelope on DB failure).
- [ ] `GET /api/v1/topics` returns all 8 canonical **Topic**s (`isCustom: false`) wrapped in the standard envelope.
- [ ] CORS allows configured `CORS_ORIGIN` (default `http://localhost:3005`) and unknown routes/errors return the standard error envelope without leaking secrets or stack traces.
- [ ] Integration tests hit `createApp(deps)` via Supertest against test Postgres and pass.
