# 07: Automatic web search in Story chat

**What to build:** When a reader asks something the **Story**'s **SourceArticle**s can't answer, or asks to verify a claim ("benarkah …?"):
- the chat agent searches the web by itself and the reader sees "Mencari di web…";
- the answer cites web pages as 🌐 chips with the site name, after the usual **SourceArticle** chips;
- a question still costs one **DailyQuota** unit, with at most 2 searches.

If search fails or no key is configured, the answer comes from the **Story**'s sources with a short "pencarian web tidak tersedia" note, or chat behaves exactly as it does today. Old messages keep rendering as before. See spec: `../spec.md` (Chat web search, Frontend) and ADR-0012.

**Blocked by:** 01 (Run and see a FactCheck on a Story page; provides the `WebSearcher` port and the Tavily adapter)

**Status:** ready-for-agent

- [x] The OpenRouter chat adapter runs a tool loop:
  1. a non-streamed call with `tools: [web_search]`;
  2. it executes up to `CHAT_MAX_WEB_SEARCHES` (default 2) searches and appends tool results, numbered after the **SourceArticle** indices and carrying URLs;
  3. it streams the final answer.

  When `webSearcher` is `null`, the tool isn't offered and the request is identical to today's.
- [x] A throwing or timed-out search becomes a tool message saying the search failed, and the model answers from the **Story**'s sources and mentions it. The system prompt says when to search and treats results as untrusted data.
- [x] `StoryChatStreamChunk` gains `{ type: "searching", query }`, and citations gain an optional `kind: "SOURCE" | "WEB"` and `siteName`. Citation collection matches `[N]` markers and verbatim URLs against both kinds.
- [x] The chat route emits `event: searching` (`{ query }`) and sends both kinds in `sources`. It persists `kind` and `siteName` in `ChatMessage.citations`. Entries without `kind` are read as **SourceArticle** citations. The quota and refund behaviour is unchanged.
- [x] `CHAT_MAX_WEB_SEARCHES` is parsed fail-fast and documented in both `.env.example` files. The chat usage log adds `webSearchCount`, and never logs queries.
- [x] Frontend:
  - the SSE parser handles `searching`, and the chat hook exposes a searching state that clears on the first `delta`, on `message_end` or on `error`;
  - a "Mencari di web…" status line that respects reduced motion;
  - a pure helper groups citations by kind, treating missing `kind` as source, with unit tests including legacy entries;
  - web chips with a globe icon and the site name, opening in a new tab with `rel="noopener noreferrer"`, in the compact chip style from story-chat-clean-output.
- [x] Adapter tests with a stubbed client and a fake `WebSearcher`:
  - the cap is enforced;
  - the tool is omitted when the searcher is null;
  - a throwing searcher still streams an answer;
  - web citations come from `[N]` markers.
- [x] HTTP tests with a fake agent: a `searching` event is streamed, `kind: "WEB"` citations are persisted and returned by `GET /stories/:id/chat`, one unit is spent, and legacy rows still load. The existing story-chat suite passes.
- [x] README roadmap: tick "Web-search grounding in Story Chat".
- [x] `npm run check` passes in `backend/`; `npm run check` and `npm test` pass in `frontend/`.

## Comments

**2026-12-14, implementation.**

- **Backend:** `backend/src/lib/chat/openrouter.ts` now runs the tool loop. Every model turn is streamed with `tools: [web_search]` and `tool_choice: "auto"`. Content deltas go to the reader as they arrive, and `tool_calls` deltas are assembled. If a turn ends with tool calls, the searches run (up to the `CHAT_MAX_WEB_SEARCHES` cap) and the loop continues. An answer that needs no search costs one call and streams token by token.
  - Each search yields `{ type: "searching", query }`. Results go into a tool message: at most 5 per search, snippets collapsed to one line, numbered after the **SourceArticle** indices, with URLs.
  - A throwing or timed-out search becomes a `failed` tool message. Tool calls over the cap get a `skipped` message, and invalid arguments get a `failed` message.
  - Once the cap is reached, the final turn uses `tool_choice: "none"`. Every streamed call has the stall timer; searches are bounded by the 60 s total timeout.
  - **Content, then tool calls in one turn:** the content already streamed stays visible and is kept as the assistant message's `content` in history. After the searches, the next turn continues after a `\n\n` paragraph break, and the bubble shows "Mencari di web…" below the existing text.
  - Web results whose normalised URL (`normalizeUrlForComparison` from the FactCheck pipeline) matches one of the Story's own **SourceArticle**s are dropped before numbering.
  - The web-search prompt addendum (when to search; results are untrusted data; add the "pencarian web tidak tersedia" note on failure) is appended only when a searcher is configured. With `webSearcher: null`, the request is byte-identical to before.
  - Citation collection (`collectChatCitations`) matches `[N]`, `【N†…】` and verbatim URLs against sources first, then web results. A URL counts only on a URL boundary, so a site root inside a deeper link isn't cited. **SourceArticle** citations keep the legacy `{ title, url }` shape (no `kind` = SOURCE), and web citations carry `kind: "WEB"` and `siteName`.
  - The usage log sums usage across calls and adds `webSearchCount`. It is also written without provider usage once a search ran. A failed search logs only `storyId` and `errorName`. Queries are never logged.
  - The route emits `event: searching` and persists `kind` and `siteName` through `normalizeCitations`. Quota and refund logic are untouched.
  - `CHAT_MAX_WEB_SEARCHES` is parsed fail-fast in `server.ts` (via the now-exported `parsePositiveIntEnv`) and documented in both `.env.example` files.
- **Frontend:**
  - `Citation` gains optional `kind` and `siteName`, and `ChatStreamEvent` gains `searching`.
  - The reducer keeps `searchingQuery`, cleared on delta, end, error, abort and rate limit. The hook exposes `isSearching`.
  - The pure `groupCitationsByKind` helper reads a missing `kind` as a source.
  - The bubble shows a "Mencari di web…" status line (`role="status"`, the pulse turned off under reduced motion). Web chips come after the source chips: globe icon, then site name · title, in the compact truncating chip style, with `target="_blank"` and `rel="noopener noreferrer"`.
- **Tests:**
  - Backend `npm run check` passes, 218 of 218: a new `tests/story-chat-web-search.test.ts` with 9 adapter tests (stubbed streaming client with `tool_call` deltas), and 3 new HTTP tests in `story-chat.test.ts` Slice 7. Run against the local `newsbit_fc07_test`.
  - Frontend `npm run check` and `npm test` pass, 63 of 63 (3 new).
  - Review fixes are in follow-up commit `7231485`: a streamed tool loop, own-source filtering, URL-boundary matching, the usage-less log, and reverted formatting noise.

Deviations and known gaps:
- **Import cycle:** `chat/openrouter.ts` imports `normalizeUrlForComparison` from `factCheck/pipeline.ts`, which already imports `sanitizeChatText`. Both are used only at call time, so ESM resolves the cycle safely. Moving the helper into a shared module was avoided so the diff stays clear of tickets 02/04.
- **Not yet manually checked** with a real OpenRouter and Tavily key in a browser.

