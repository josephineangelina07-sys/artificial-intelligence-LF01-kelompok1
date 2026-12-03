# 07: Atomic DailyQuota Enforcement, Burst Protection & Failure Refund

**What to build:** Atomic **DailyQuota** enforcement on `POST /api/v1/stories/:id/chat/messages` using a configurable daily limit (env var, default `15`, automatic `00:00` WIB rollover via `(userId, dateWib)`), blocking concurrent burst bypasses, returning JSON `429 RATE_LIMITED` when exhausted, and refunding reserved quota automatically when Gemini fails before `message_end`.

**Blocked by:** 06: Story ChatThread & Grounded AI Agent SSE Streaming

**Status:** resolved

- [x] Before opening the SSE stream on `POST /api/v1/stories/:id/chat/messages`, backend atomically checks and reserves 1 unit in `DailyQuota` for `(userId, todayWib)` against the env-configured daily limit (default `15`).
- [x] When `usedCount >= limit`, responds with JSON `429 RATE_LIMITED` (not SSE) containing `error.details: { limit, used, remaining: 0, resetsAt }` where `resetsAt` is the next `00:00` WIB in ISO 8601 UTC.
- [x] Concurrent burst requests when only 1 unit remains allow at most 1 request through and reject the rest with `429 RATE_LIMITED` (no race-condition over-consumption).
- [x] If the Gemini provider throws before `message_end` is emitted (either pre-stream or mid-stream), the reserved **DailyQuota** unit is automatically decremented (refunded).
- [x] Accurate live `quota: { used, limit, remaining, resetsAt }` is returned in SSE `message_end`, `GET /api/v1/stories/:id/chat`, and `GET /api/v1/users/me`, and naturally resets to `used: 0` when the WIB calendar date rolls over.
- [x] HTTP integration tests via `createApp(deps)` verify limit exhaustion (`429`), concurrent burst safety, automatic refund on injected Gemini failure, and WIB date boundary rollover.

## Comments

- Implemented in `8608171` (`feat(backend): add atomic daily quota enforcement, burst protection, and failure refund (ticket 07)`).
- Code review fixes in `bb8a35d` (`fix(backend): address code review findings for ticket 07`).
