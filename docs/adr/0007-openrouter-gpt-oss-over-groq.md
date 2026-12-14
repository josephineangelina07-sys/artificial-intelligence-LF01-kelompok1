# OpenRouter `openai/gpt-oss-120b` replaces Groq for synthesis and Story chat

All LLM calls (topic classification, per-`Topic` `Story` synthesis in ingest, and the streaming `Story` chat agent) now go through OpenRouter's OpenAI-compatible API (`https://openrouter.ai/api/v1`) with the `openai/gpt-oss-120b` model via the official `openai` SDK, configured by `OPENROUTER_API_KEY` and `OPENROUTER_MODEL` (plus static `X-OpenRouter-Title: "NewsBit"` attribution header). `groq-sdk` is removed completely; there is no provider switch.

## Considered Options

- **Direct Groq API via `groq-sdk` (previous ADR-0006, dropped)**: We previously used Groq Developer Plan for `openai/gpt-oss-120b`, and dropped it because Groq Developer Plan was experiencing issues and OpenRouter offers lower per-token pricing plus automatic multi-provider fallback while keeping the same model.
- **Gemini via `@google/genai` (earlier, dropped)**: Replaced earlier when moving to `openai/gpt-oss-120b`.
- **OpenRouter via `openai` SDK (chosen)**: Keeps `openai/gpt-oss-120b` across multiple inference providers with minimal SDK migration risk and built-in retry/streaming support.

## Consequences

- **Provider parameter enforcement for structured outputs.** Several OpenRouter endpoints serving `openai/gpt-oss-120b` do not support `structured_outputs` / `response_format`. Ingest calls (`classifyTopics` and `synthesizeTopic`) pass `provider: { require_parameters: true, allow_fallbacks: true }` alongside strict `json_schema` (`strict: true`, every property `required`, `additionalProperties: false`), with Zod validation in the synthesizer remaining the final check.
- **Reasoning exclusion.** All calls pass `reasoning: { effort: "low", exclude: true }` so reasoning tokens stay out of responses and token usage stays bounded.
- **No web grounding in chat** (superseded by ADR-0012, which adds an automatic `web_search` tool). Streaming **Story** chat remains grounded strictly in the **Story** (including its `whatsNew` and `previousStory` summary) and its **SourceArticle** texts (OpenRouter `:online` web search is not enabled). Sources are indexed (`[1]`, `[2]`, …) in the prompt; citations match either explicit `[N]` markers or verbatim **SourceArticle** URLs in the answer, returning `[]` when none are cited (e.g., on refusal) rather than falling back to every linked **SourceArticle**.
- **Ingest guardrails unchanged.** Per-`Topic` cap (`INGEST_MAX_ARTICLES_PER_TOPIC=20`, chunked at `20`), `1,500`-character excerpts, synthesis concurrency `3` with `openai` SDK retries (`retry-after` on 429/5xx), 120-second per-call timeout, deterministic pre-LLM selection under overflow, and overflow **SourceArticle** persistence (`storyId: null`) remain unchanged.
- **Token & cost observability.** Both ingest (`response.usage`) and streaming **Story** chat (`chunk.usage`) emit structured `logger.info` logs (`"OpenRouter completion usage"`) with `promptTokens`, `completionTokens`, `totalTokens`, and optional `cost` (when returned by OpenRouter), without logging message content or PII.
