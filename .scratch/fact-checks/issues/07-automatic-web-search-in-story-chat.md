# 07: Automatic web search in Story chat

**What to build:** When a reader asks something the **Story**'s **SourceArticle**s can't answer, or asks to verify a claim ("benarkah …?"):
- the chat agent searches the web by itself and the reader sees "Mencari di web…";
- the answer cites web pages as 🌐 chips with the site name, after the usual **SourceArticle** chips;
- a question still costs one **DailyQuota** unit, with at most 2 searches.

If search fails or no key is configured, the answer comes from the **Story**'s sources with a short "pencarian web tidak tersedia" note, or chat behaves exactly as it does today. Old messages keep rendering as before. See spec: `../spec.md` (Chat web search, Frontend) and ADR-0012.

**Blocked by:** 01 (Run and see a FactCheck on a Story page; provides the `WebSearcher` port and the Tavily adapter)

**Status:** ready-for-agent

- [ ] The OpenRouter chat adapter runs a tool loop:
  1. a non-streamed call with `tools: [web_search]`;
  2. it executes up to `CHAT_MAX_WEB_SEARCHES` (default 2) searches and appends tool results, numbered after the **SourceArticle** indices and carrying URLs;
  3. it streams the final answer.

  When `webSearcher` is `null`, the tool isn't offered and the request is identical to today's.
- [ ] A throwing or timed-out search becomes a tool message saying the search failed, and the model answers from the **Story**'s sources and mentions it. The system prompt says when to search and treats results as untrusted data.
- [ ] `StoryChatStreamChunk` gains `{ type: "searching", query }`, and citations gain an optional `kind: "SOURCE" | "WEB"` and `siteName`. Citation collection matches `[N]` markers and verbatim URLs against both kinds.
- [ ] The chat route emits `event: searching` (`{ query }`) and sends both kinds in `sources`. It persists `kind` and `siteName` in `ChatMessage.citations`. Entries without `kind` are read as **SourceArticle** citations. The quota and refund behaviour is unchanged.
- [ ] `CHAT_MAX_WEB_SEARCHES` is parsed fail-fast and documented in both `.env.example` files. The chat usage log adds `webSearchCount`, and never logs queries.
- [ ] Frontend:
  - the SSE parser handles `searching`, and the chat hook exposes a searching state that clears on the first `delta`, on `message_end` or on `error`;
  - a "Mencari di web…" status line that respects reduced motion;
  - a pure helper groups citations by kind, treating missing `kind` as source, with unit tests including legacy entries;
  - web chips with a globe icon and the site name, opening in a new tab with `rel="noopener noreferrer"`, in the compact chip style from story-chat-clean-output.
- [ ] Adapter tests with a stubbed client and a fake `WebSearcher`:
  - the cap is enforced;
  - the tool is omitted when the searcher is null;
  - a throwing searcher still streams an answer;
  - web citations come from `[N]` markers.
- [ ] HTTP tests with a fake agent: a `searching` event is streamed, `kind: "WEB"` citations are persisted and returned by `GET /stories/:id/chat`, one unit is spent, and legacy rows still load. The existing story-chat suite passes.
- [ ] README roadmap: tick "Web-search grounding in Story Chat".
- [ ] `npm run check` passes in `backend/`; `npm run check` and `npm test` pass in `frontend/`.
