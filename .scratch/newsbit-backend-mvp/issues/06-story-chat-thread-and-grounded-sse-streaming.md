# 06: Story ChatThread & Grounded AI Agent SSE Streaming

**What to build:** Persistent per-**User**, per-**Story** **ChatThread** history (`GET /api/v1/stories/:id/chat`) and SSE-streaming grounded AI Q&A (`POST /api/v1/stories/:id/chat/messages`) powered by Gemini + Google Search Grounding with mandatory citations and anti-hallucination prompt rules.

**Blocked by:** 02: Supabase Auth Verification, Lazy User Upsert & Topic Preferences, 03: Daily Digest & Story Read API

**Status:** resolved

- [x] `ChatThread` (unique `(userId, storyId)`) and `ChatMessage` (`role`: `USER` | `ASSISTANT`, `content`, nullable JSON `citations`) models are migrated in Prisma.
- [x] Both chat endpoints require a valid Supabase Bearer token (`401 UNAUTHORIZED` otherwise) and return `404 NOT_FOUND` when the target **Story** does not exist.
- [x] `GET /api/v1/stories/:id/chat` returns `200` with `threadId: null`, `messages: []`, and current `quota` when no **ChatThread** exists yet; when one exists, returns ordered **ChatMessage**s with `citations` and stable stub `isPinned: false`.
- [x] `POST /api/v1/stories/:id/chat/messages` validates `content` (1–2,000 characters, returning `400`/`422 VALIDATION_ERROR` as JSON before opening SSE), lazily creates the **ChatThread**, persists the `USER` **ChatMessage**, and calls an injectable Gemini chat adapter with **Story** fields, capped internal `SourceArticle.extractedText`, the last 10 **ChatMessage**s, Google Search Grounding enabled, and system instructions requiring source citations and explicit refusal when unsupported.
- [x] Streams SSE events in exact order: `message_start` (`userMessageId`, `assistantMessageId`), repeated `delta` (`text`), `sources` (`citations[]` of `{ title, url }`), and `message_end` (`messageId`, `createdAt`, `quota`), persisting the completed `ASSISTANT` **ChatMessage** and its `citations`.
- [x] On mid-stream Gemini error, emits SSE `error` event with `{ code: "AI_PROVIDER_ERROR", message }` cleanly without crashing the process.
- [x] HTTP/SSE integration tests via `createApp(deps)` with a fake streaming Gemini adapter verify auth, `404`, empty thread state, validation, SSE event ordering, context grounding inputs, citation persistence, and error event handling.

## Comments

- Implemented in `ddc8bd9` (`feat(backend): add story chat thread and grounded sse streaming (ticket 06)`).
- Code review fixes in `b59d111` (`fix(backend): address code review findings for ticket 06`).
