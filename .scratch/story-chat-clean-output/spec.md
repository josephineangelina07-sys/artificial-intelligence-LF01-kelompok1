# Story Chat Clean Output, Citation Recovery & Readable Source Chips

**Status:** ready-for-agent

## Problem Statement

When a **User** asks questions in a **ChatThread** on a **Story**, assistant **ChatMessage** outputs look broken and cluttered:

1. **Leaked internal citation tokens:** The language model (`openai/gpt-oss-120b`) frequently emits raw internal browsing citation markers such as `【2†L1-L4】` and `【1†L19-L22】` inline in Indonesian answers instead of clean prose. These markers wrap awkwardly across lines and leave stray spaces before punctuation (e.g., ` .`).
2. **Missing source attribution below the answer:** Because citation extraction only recognizes numeric `[N]` markers or verbatim URLs, answers that emit `【N†...】` markers produce empty citation lists, causing the clickable **SourceArticle** attribution chips beneath the assistant **ChatMessage** to disappear entirely.
3. **Self-reinforcing dirty conversation history:** Unsanitized assistant **ChatMessage** text is persisted to the database and sent back as conversation history on subsequent turns, encouraging the model to repeat the leaked `【N†...】` format.
4. **Verbose, boilerplate-heavy responses:** Without concise-style guidance in the chat system instruction, answers open and close with generic filler sentences and long walls of numbered prose that feel cramped inside the narrow desktop and mobile chat panels.
5. **Cramped citation chips for long titles:** When **SourceArticle** citations are returned, each citation title combines **Publisher** name and full article headline in an uppercase monospace chip with tight line-height, causing long titles to wrap awkwardly across multiple cramped lines in the chat panel.

## Solution

Deliver clean, concise, scannable Indonesian assistant **ChatMessage** responses with zero inline citation noise, reliable clickable **SourceArticle** attribution chips below each grounded answer, and automatic cleanup for legacy persisted **ChatMessage** history:

- Keep inline source indexing internally between the backend and the model so the backend accurately determines which linked **SourceArticle** records grounded each answer (while preserving empty citations on refusals), then strip inline citation markers cleanly during streaming before sending SSE deltas or persisting **ChatMessage** content.
- Guide the model toward direct, concise, easy-to-scan Indonesian answers without generic opening or closing filler.
- Apply a defensive frontend fallback sanitizer so previously saved **ChatMessage** rows in existing **ChatThread** conversations render cleanly without requiring a database backfill migration.
- Present **SourceArticle** citation chips below assistant **ChatMessage** items in a compact, single-line truncated layout with the full title accessible on hover/title attribute.

## User Stories

1. As a **User** reading an assistant **ChatMessage** in a **ChatThread**, I want inline model citation tokens (`【N†L1-L4】`, `【N】`, `[N]`, `[1, 2]`) to never appear in the streamed or saved answer text, so that the response reads like natural, clean Indonesian prose.
2. As a **User** reading an assistant **ChatMessage**, I want stray spaces before punctuation caused by removed citation markers (such as ` .`, ` ,`, ` ;`, ` :`, ` !`, ` ?`) to be collapsed cleanly, so that sentences do not contain awkward visual gaps.
3. As a **User** reading an assistant **ChatMessage** that contains legitimate bracketed text (such as `[WIB]` or `[Update]`), I want non-citation bracketed expressions to remain intact, so that meaningful journalistic context is never accidentally deleted.
4. As a **User** asking a grounded question in a **ChatThread**, I want clickable **SourceArticle** citation chips to appear below the assistant **ChatMessage** even when the underlying model emitted `【N†L1-L4】` tokens instead of `[N]`, so that I can always verify which **Publisher** articles backed the answer.
5. As a **User** asking a question whose answer is not present in the **Story** or its linked **SourceArticle** records, I want the assistant **ChatMessage** to state clearly that the information is unavailable and emit zero citation chips, so that I am never shown misleading attribution on a refusal.
6. As a **User** watching an assistant **ChatMessage** stream live over SSE, I want citation tokens that arrive split across multiple stream chunks (such as `【2` followed by `†L1-L4】`, or `[1` followed by `]`) to be stripped seamlessly without flashing raw brackets on screen, so that the live typing experience looks polished.
7. As a **User** whose chat stream stalls or fails before any visible sanitized text is emitted, I want **DailyQuota** refund semantics to continue evaluating against actual emitted non-empty text, so that an empty or marker-only failure does not consume my daily allowance.
8. As a **User** continuing a multi-turn **ChatThread**, I want persisted assistant **ChatMessage** content saved cleanly without inline citation markers, so that reloading the page or continuing the conversation later remains clean.
9. As a **User** continuing an existing **ChatThread** that already contains legacy dirty assistant **ChatMessage** rows in the database, I want the backend to sanitize legacy markers when assembling conversation history for the model, so that old turns do not cause the model to revert to emitting `【N†...】` tokens.
10. As a **User** opening an existing **ChatThread** containing legacy persisted **ChatMessage** rows with `【N†...】` or `[N]` markers, I want the frontend chat formatter to strip those markers at render time, so that historical conversations immediately look clean without a database migration.
11. As a **User** asking a question inside the narrow desktop sidebar or mobile chat sheet, I want the assistant **ChatMessage** to answer concisely and directly without generic filler intros or outros, so that I can scan the key answer quickly without excessive scrolling.
12. As a **User** reading structured assistant **ChatMessage** answers with bold emphasis and bulleted or numbered lists, I want markdown-lite formatting (`**bold**`, unordered lists, ordered lists, paragraphs) to keep working cleanly alongside marker stripping, so that structured readability is preserved.
13. As a **User** viewing **SourceArticle** citation chips beneath an assistant **ChatMessage**, I want each clickable chip to stay compact on a single line with clean truncation and the full title available via tooltip, so that long headlines do not turn into tall, cramped uppercase blocks.
14. As a **User** tapping or clicking a **SourceArticle** citation chip beneath an assistant **ChatMessage**, I want it to open the canonical external **Publisher** article URL safely in a new tab, so that I can inspect the original reporting directly.
15. As a developer maintaining NewsBit's API contracts, I want the SSE event schema (`message_start`, `delta`, `sources`, `message_end`, `error`) and REST `ChatMessage` / citation JSON shapes (`{ title, url }`) to remain backward-compatible, so that no breaking contract changes or database migrations are required.

## Implementation Decisions

### Backend: OpenRouter Story Chat Adapter & Streaming Sanitizer
- Retain `openai/gpt-oss-120b` on OpenRouter with `reasoning: { effort: "low", exclude: true }` and strict **Story** + linked **SourceArticle** grounding per ADR-0007.
- Keep indexed `[1]`, `[2]`, … markers in the **Story** grounding payload so the model continues identifying which **SourceArticle** records it relied on, and update the chat system instruction to:
  - Explicitly forbid OpenAI internal citation syntax (`【...†...】`, line-range references such as `L1-L4`, or full-width brackets) while instructing simple `[N]` inline citations internally for backend attribution tracking.
  - Guide concise, scannable Indonesian answers suited to a narrow chat panel: lead directly with the answer, avoid generic filler openings (e.g., "Berikut detail-detail...") and generic closing summaries (e.g., "Detail-detail di atas merupakan..."), and prefer short paragraphs or brief bullet points when listing multiple facts.
- Extract **SourceArticle** citations from the raw (pre-sanitized) accumulated assistant output before stripping, matching:
  - Standard numeric bracket markers (`[1]`, `[2]`, comma/range groups such as `[1, 2]`),
  - Full-width OpenAI internal citation tokens (`【1†L4-L9】`, `【2†...】`, `【1】`), and
  - Verbatim linked **SourceArticle** URLs.
  - Keep strict grounding semantics: out-of-range indices are ignored, and if no linked **SourceArticle** is cited (including refusals), emit `citations: []` with no blind fallback.
- Introduce a small stateful streaming sanitizer inside the OpenRouter chat adapter that processes raw token deltas before yielding `delta` chunks:
  - Holds only minimal tail characters when a chunk ends mid-marker (an unclosed `【...` or `[...` that could still become a numeric citation marker) or ends with whitespace right before a potential marker/punctuation sequence, flushing immediately once resolved or when the stream finishes.
  - Strips numeric citation markers (`[1]`, `[1, 2]`, `[1][2]`) and full-width citation tokens (`【1†L1-L4】`, `【2】`), while preserving non-citation bracketed text (e.g., `[WIB]`, `[Update]`).
  - Collapses residual double spaces created by removed markers and removes stray horizontal whitespace immediately before sentence punctuation (`.`, `,`, `;`, `:`, `!`, `?`), without collapsing intentional newlines or list structure.
  - Flushes any buffered non-citation text safely at stream end (for example, an unclosed non-citation `[` at EOF is never silently dropped).
- Sanitize legacy assistant `ChatMessage` entries when mapping **ChatThread** history into upstream model messages so pre-existing dirty database rows cannot prime the model to emit `【N†...】` tokens in future turns.
- Keep the existing **ChatThread** HTTP route contract, SSE event types, **DailyQuota** `firstDeltaEmitted` / `messagesPersisted` accounting, and database schema unchanged; because the adapter yields already-sanitized `delta` text, both streamed SSE deltas and persisted `ChatMessage.content` are clean automatically.

### Frontend: Chat Formatter Fallback & Readable Citation Chips
- Extend the frontend chat text parser with a pure fallback sanitization pass before block/inline parsing so legacy persisted **ChatMessage** rows containing `【N†...】` or numeric `[N]` citation markers render cleanly with proper punctuation spacing, while keeping non-citation brackets, `**bold**`, paragraphs, and ordered/unordered lists intact.
- Keep the backend `{ title, url }` citation API payload unchanged, and improve citation chip presentation beneath assistant **ChatMessage** items so each chip stays readable inside the narrow chat panel: constrain chip width to the bubble container with single-line ellipsis truncation and expose the full `citation.title` via the native `title` attribute (preserving external link safety attributes `target="_blank"` and `rel="noopener noreferrer"` and leaving **Digest** / **Story** card **Publisher** chips unchanged).

### Database & API Contracts
- No Prisma schema changes or SQL migrations are required.
- No breaking changes to `GET /api/v1/stories/:id/chat`, `POST /api/v1/stories/:id/chat/messages`, or SSE event payloads.

## Testing Decisions

- **Testing Philosophy:** Tests verify observable external behavior only (streamed deltas, emitted citations, HTTP/SSE payloads, persisted database rows, upstream request payloads, and parsed chat output blocks) and never assert against private helper internals.
- **Seam 1 — Backend OpenRouter Chat Adapter (existing seam):** Contract tests on the OpenRouter story chat adapter with mocked `openai` SDK streaming responses (prior art: existing OpenRouter usage and chat streaming test suite).
  - Covers chunk-split `【2` + `†L1-L4】` and `[1` + `]` markers stripped seamlessly from emitted `delta` chunks; comma-grouped `[1, 2]` and consecutive `【1†L4-L9】【1†L13-L16】` markers; punctuation spacing cleanup (` .` → `.`); preservation of non-citation bracket text (`[WIB]`) and unclosed trailing non-citation text at EOF; accurate `citations` emission for both `[N]` and `【N†...】` sources; `citations: []` on uncited/refusal replies; sanitization of dirty legacy assistant `history` messages sent to the SDK; and concise/anti-internal-token instructions in the system prompt.
- **Seam 2 — Backend Express HTTP + PostgreSQL (existing seam):** Integration tests through the Express app with Supertest against the `*_test` database (prior art: existing Story **ChatThread** HTTP/SSE integration test suite).
  - Covers end-to-end `POST /api/v1/stories/:id/chat/messages` streaming clean `delta` chunks, emitting non-empty `sources` citations, persisting clean `ChatMessage.content` and `citations` in Postgres, and returning them via `GET /api/v1/stories/:id/chat`, plus unchanged **DailyQuota** refund behavior if a stream produces only stripped markers / empty text.
- **Seam 3 — Frontend Chat Formatter (existing seam):** Unit tests on the chat block/inline parser (prior art: existing frontend chat helper test suite).
  - Covers fallback stripping of legacy `【N†L1-L4】`, `【N】`, `[N]`, and `[1, 2]` markers and punctuation spacing cleanup while preserving bold spans, ordered/unordered lists, and non-citation brackets.

## Out of Scope

- Switching away from `openai/gpt-oss-120b` or changing the OpenRouter provider configuration (ADR-0007).
- Running a one-off database backfill migration to rewrite historical `ChatMessage` rows in PostgreSQL (handled cleanly by frontend render fallback + backend history sanitization).
- Rendering clickable inline superscript citation badges inside the answer body (explicitly opted for clean prose + citation chips below the assistant **ChatMessage**).
- Full CommonMark/GFM markdown rendering (tables, fenced code blocks, headings, raw HTML) in the chat UI.
- Changing **Digest** or **Story** card **Publisher** chip styling outside the chat panel.

## Further Notes

- Aligned with `GLOSSARY.md` and ADR-0007 (amending citation handling behavior to also recognize and strip `gpt-oss` internal `【N†...】` markers while retaining strict `[N]`/URL grounding and empty citations on refusal).
- No environment variable changes or deployment steps are needed beyond normal backend and frontend builds.
