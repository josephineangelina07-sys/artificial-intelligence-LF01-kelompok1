# 07: Auth Conditional User Upsert, /api/v1/users Rate Limit & Runtime Hardening

**What to build:** Protect `/api/v1/users` with the public per-IP rate limiter, eliminate redundant `User` database writes on unchanged authenticated requests, add a 10-second force-exit timeout to graceful shutdown for open SSE streams, include structured `errorMessage` and `stack` on unexpected 500 logs without PII, and remove the leftover empty legacy JS entrypoint (parent spec: `backend-ai-hardening`).

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Mount `publicRateLimiter` on `/api/v1/users` alongside `/topics`, `/digest`, `/stories`, `/bookmarks`, and `/history`, keeping `/api/v1/health` outside all rate limiters.
- [x] Retain `supabase.auth.getUser(token)` verification per `ADR-0001` and switch lazy **User** mirroring to read-first conditional upsert: query **User** by `id` first and return immediately without any DB write when `email` and `displayName` match the verified token; create or update only when missing or changed, preserving existing `P2002` email conflict handling (`409 CONFLICT`).
- [x] Add an `unref()`'d 10-second force-exit timeout to the graceful server shutdown handler so open SSE connections cannot prevent process exit on `SIGTERM`/`SIGINT`.
- [x] Include structured `errorMessage` and `stack` fields on unexpected `500` error logs in the Express error handler, without logging request bodies, headers, authorization tokens, or PII.
- [x] Remove the leftover empty (0-byte) legacy JavaScript entrypoint file from backend source.
- [x] Verify via HTTP seam tests (`/api/v1/users/me` enforces `publicRateLimiter` with `429 RATE_LIMITED`; unchanged authenticated requests do not mutate `User.updatedAt` or execute a write; changed `email`/`displayName` updates the row and duplicate email still yields `409 CONFLICT`; unexpected 500 logs `errorName`, `errorMessage`, and `stack` without leaking auth headers or body) and a focused graceful-shutdown seam test verifying the 10-second force-exit timer fires when open connections hold `server.close()`. `npm run check` passes.

## Comments

- Implemented in `ec5e90ac5d22099502dee4451c971bbc4a853b91` (`feat(backend): conditional user upsert, users rate limit, and runtime hardening (ticket 07)`).
- Removal of the empty `backend/src/index.js` entrypoint was recorded in `f479c0a6d44b863f91f755b9a801c8abacaf9ba3` (`backend/src/index.js` is absent from `HEAD`).
