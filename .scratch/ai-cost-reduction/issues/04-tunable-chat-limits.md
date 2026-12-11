# 04: Tunable Story chat context and output limits

**What to build:** The maintainer can shrink what each **ChatMessage** sends to OpenRouter through env vars, without a redeploy. Each limit defaults to today's value. **DailyQuota** stays the per-**User** guardrail on chat volume, with no new rate limiter. A reply cut off by the output cap still ends cleanly for the **User**, with no broken citation markup. See spec: `../spec.md`.

New env vars. Each is a positive integer that defaults to its current value and makes startup fail on an invalid value:
- `CHAT_MAX_ARTICLE_CONTEXT_CHARS`: per-**SourceArticle** context (today 3,000).
- `CHAT_MAX_TOTAL_CONTEXT_CHARS`: total article context (today 12,000).
- `CHAT_MAX_HISTORY_MESSAGES`: **ChatThread** history sent (today 10).
- `CHAT_MAX_TOKENS`: output cap (today 2,048).

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] All four env vars are parsed with the positive-int env pattern and wired through the chat agent factory instead of module constants.
- [ ] Unset or blank → today's default. Invalid → startup error that names the variable.
- [ ] Each knob, when set, changes the request sent to OpenRouter: context length, history count, or `max_tokens`.
- [ ] When the per-article value is larger than the total budget, the total budget still wins.
- [ ] A streamed reply ended by `max_tokens` is still sanitized, so no partial citation markup reaches the client, and is persisted as a normal assistant **ChatMessage**.
- [ ] **DailyQuota** behaviour is unchanged.
- [ ] The new env vars are documented.
- [ ] Tests with mocked `openai` (same pattern as the existing Story chat tests) assert the request shape under custom limits and clean output on truncation.
- [ ] `npm run check` passes in `backend/`.
