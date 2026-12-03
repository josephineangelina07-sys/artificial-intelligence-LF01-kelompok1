# Groq `openai/gpt-oss-120b` replaces Gemini for synthesis and Story chat

All LLM calls (topic classification, per-Topic Story synthesis in ingest, and the streaming Story chat agent) now go to Groq's OpenAI-compatible API with the `openai/gpt-oss-120b` model via `groq-sdk`, configured by `GROQ_API_KEY` and `GROQ_MODEL`. Gemini and `@google/genai` are removed entirely; there is no provider switch.

## Consequences

- **No web grounding in chat.** Gemini Google Search Grounding is dropped. Groq's `browser_search` tool is not documented to work with streaming and returns no structured source URLs, so the chat agent answers only from the **Story** and its **SourceArticle** texts and must say when the answer is not in those sources. Citations are the linked **SourceArticle**s whose URLs appear in the answer, falling back to all of the Story's **SourceArticle**s.
- **Structured outputs** use `response_format: json_schema` with `strict: true`, which requires every property to be `required` and every object to set `additionalProperties: false`. Zod validation in the synthesizer stays as the final check.
- **Tight rate limits.** Groq's base limits for this model are about 30 RPM and 8K tokens per minute. Ingest therefore sends at most 8 articles per call with 700-character excerpts, runs synthesis calls one at a time, and relies on `groq-sdk` retries (which honor `retry-after` on 429) with a 120-second per-call timeout. A full ingest run takes longer than before, so the GitHub Actions trigger allows up to 9 minutes.
- Reasoning tokens come back in `message.reasoning`, not `content`, so they never reach users; `reasoning_effort: "low"` keeps latency and token use down.
