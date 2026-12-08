# 05: Story Chat Storyline Context, Indexed Citations & Streaming Guardrails

**What to build:** Give Story Chat **Storyline** continuity (`whatsNew` and `previousStory` summary), replace blind citation fallbacks with `[1]`/`[2]`-indexed citation matching returning `[]` on refusals (per amended `ADR-0007`), and enforce `max_tokens`, `include_usage`, total timeout, and idle stall timeout on streaming responses (parent spec: `backend-ai-hardening`).

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Extend Story Chat context loading and `ChatStoryContext` to include `whatsNew` and `previousStory` (`{ digestDate, title, summary } | null`), without loading `previousStory`'s full-text **SourceArticle** records so the 12,000-character source budget and single-**Story** scope remain intact.
- [x] Update the Story Chat grounding system prompt (per amended `ADR-0007`) to index each linked **SourceArticle** as `[1]`, `[2]`, … and instruct the model to cite sources with `[N]` markers and omit all citation markers when refusing to answer due to insufficient evidence.
- [x] Replace the blind fallback-to-all citation extractor with matching explicit `[N]` markers (valid 1-based indices within bounds) and/or verbatim linked **SourceArticle** URLs in the assistant response; return `citations: []` when neither matches (eliminating false citations on refusals).
- [x] Configure Story Chat OpenRouter streaming calls with `max_tokens: 2_048`, `stream_options: { include_usage: true }`, a 60-second total stream timeout, and a 20-second idle stall timeout between chunks (aborting the upstream request cleanly on timeout).
- [x] Verify via HTTP seam tests (`whatsNew` and `previousStory` summary forwarded to `StoryChatAgent`; empty citations `[]` persisted and emitted cleanly) and OpenRouter adapter seam tests (`[1]`/`[2]` prompt indexing, `[N]` and URL citation extraction, `citations: []` on refusal/uncited text, `max_tokens` and `stream_options.include_usage` sent, total 60s timeout and 20s stall timeout abort hanging streams, and `whatsNew`/`previousStory` included in system prompt). `npm run check` passes.

## Comments

- Implemented in `6b9adff72965c1d5a2dac3b4ca90995fe7adee13` (`feat(backend): add Storyline context, indexed citations, and stream guardrails to Story Chat (ticket 05)`).
- Code review fixes committed in `be3c95c247f18c5a409e853d061568a17dd09647` (`fix(backend): address code review findings for ticket 05`).
