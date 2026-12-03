# 02: Supabase Auth Verification, Lazy User Upsert & Topic Preferences

**What to build:** Authenticated **User** flow using Supabase Auth JWT verification (injected via an `AuthVerifier` seam, per ADR-0001 and ADR-0004), lazy `public.User` upsert on first authenticated request, `GET /api/v1/users/me` returning **User** info, selected **Topic**s, and current **DailyQuota** status, and `PATCH /api/v1/users/me/topics` replacing the **User**'s **Topic** selection atomically.

**Blocked by:** 01: Backend Bootstrap, Health Check & Seeded Topic Catalog

**Status:** resolved

- [x] `User` (`id` UUID PK mirroring Supabase `auth.users.id`, unique `email`, nullable `displayName`), `UserTopic`, and `DailyQuota` (unique `(userId, dateWib)`) models are migrated in Prisma.
- [x] Auth middleware verifies Bearer JWT via injectable `AuthVerifier` (defaulting to `@supabase/supabase-js`), returning `401 UNAUTHORIZED` when missing/invalid and `401 TOKEN_EXPIRED` when expired.
- [x] First authenticated request lazily upserts the **User** row in `public.User`; repeated requests update/reuse the same row idempotently without Postgres triggers on `auth.users`.
- [x] `GET /api/v1/users/me` returns the **User**, selected `topics`, and current WIB `quota: { used, limit, remaining, resetsAt }` (reading limit from env var, default `15`, with `resetsAt` at next `00:00` WIB in ISO 8601 UTC).
- [x] `PATCH /api/v1/users/me/topics` validates `topicSlugs` with Zod against the 8 canonical **Topic** slugs (rejecting unknown slugs with `400`/`422 VALIDATION_ERROR`) and atomically replaces the **User**'s **Topic** preferences.
- [x] Optional-auth middleware variant parses a valid Bearer token when present and treats absent tokens as guest without failing.
- [x] HTTP integration tests via `createApp(deps)` with a fake `AuthVerifier` verify all success and error cases against test Postgres.

## Comments

- Implemented in `894154e` (`feat(backend): add supabase auth verification, lazy user upsert, and topic preferences (ticket 02)`).
- Code review fixes in `30a4705` (`fix(backend): address code review findings for ticket 02`).
