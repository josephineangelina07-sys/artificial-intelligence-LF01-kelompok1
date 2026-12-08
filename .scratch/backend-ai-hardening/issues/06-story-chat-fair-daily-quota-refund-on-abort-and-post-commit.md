# 06: Story Chat Fair DailyQuota Refund on Client Abort & Post-Commit

**What to build:** Close **DailyQuota** refund loopholes in Story Chat SSE streaming so client aborts after tokens have started flowing and errors occurring after **ChatMessage** persistence never refund quota, while keeping **ChatThread** history clean of partial turns and preserving refunds for genuine pre-stream or upstream failures (parent spec: `backend-ai-hardening`).

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Track `firstDeltaEmitted` (set once the first non-empty `delta` SSE event is emitted) and `messagesPersisted` (set once the DB transaction inserting `USER` and `ASSISTANT` **ChatMessage** rows commits) in the Story Chat streaming handler.
- [x] Do not refund **DailyQuota** if the client disconnects/aborts after `firstDeltaEmitted` is `true`, and do not persist partial `USER` or `ASSISTANT` **ChatMessage** rows to the **ChatThread** on abort (preserving complete-turn thread hygiene).
- [x] Do not refund **DailyQuota** if an error occurs after `messagesPersisted` is `true` (for example, if fetching updated quota status before `message_end` fails).
- [x] Preserve **DailyQuota** refund for pre-stream errors, client aborts before any non-empty `delta` is emitted, empty AI responses, and provider/timeout failures occurring before DB commit (when not caused by a post-first-delta client abort).
- [x] Verify via HTTP/SSE integration tests covering: (a) client abort after receiving first `delta` -> quota stays consumed and 0 `ChatMessage` rows persisted, (b) client abort before any `delta` -> quota refunded and 0 rows persisted, (c) failure after DB commit (e.g., quota status lookup throws) -> quota NOT refunded and committed messages remain, and (d) provider error mid-stream (not client abort) before commit -> quota refunded and 0 rows persisted. `npm run check` passes.

## Comments

- Implemented in `f479c0a6d44b863f91f755b9a801c8abacaf9ba3` (`feat(backend): prevent unfair DailyQuota refunds on post-delta abort and post-commit errors (ticket 06)`).
- Code review fix (`waitForAbort` helper extraction in `backend/tests/daily-quota.test.ts`) was committed in `5b94de191aa286c5ac162a74c3fa1830365a5e42` (`docs: mark issue 07 resolved with commit SHAs`) due to a concurrent commit in the shared index.
