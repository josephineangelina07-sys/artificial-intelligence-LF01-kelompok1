# 01: Backend Story Chat Clean Streaming, Citation Recovery & Concise Prompt

**What to build:** Ensure every new assistant **ChatMessage** streamed in a **ChatThread** arrives as concise, clean Indonesian prose without inline citation tokens or stray pre-punctuation spaces, accurately recovers clickable **SourceArticle** citations from both `[N]` and `【N†...】` model markers (while emitting `citations: []` on refusals), persists clean content to PostgreSQL, and sanitizes legacy dirty assistant **ChatMessage** history before sending follow-up turns to OpenRouter (parent spec: `story-chat-clean-output`).

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Update the Story Chat grounding system instruction (preserving indexed `[1]`, `[2]`, … **SourceArticle** context and ADR-0007 OpenRouter `openai/gpt-oss-120b` configuration) to explicitly forbid OpenAI internal citation syntax (`【...†...】`, line ranges such as `L1-L4`, full-width brackets) and guide concise, direct Indonesian answers without generic opening or closing filler sentences.
- [x] Extend **SourceArticle** citation extraction to collect cited indices from raw (pre-sanitized) assistant output matching standard numeric markers (`[1]`, `[1, 2]`), full-width internal citation tokens (`【1†L4-L9】`, `【2†...】`, `【1】`), and verbatim linked **SourceArticle** URLs, ignoring out-of-range indices and emitting `citations: []` when nothing is cited (including refusals) with no blind fallback.
- [x] Add a stateful streaming sanitizer inside the OpenRouter Story Chat adapter that strips numeric citation markers (`[N]`, `[1, 2]`, `[1][2]`) and full-width citation tokens (`【N†...】`, `【N】`) across chunk boundaries without flashing raw brackets, collapses stray double spaces and horizontal whitespace before sentence punctuation (`.`, `,`, `;`, `:`, `!`, `?`), preserves intentional newlines and legitimate non-citation bracketed text (e.g., `[WIB]`, `[Update]`), and safely flushes any trailing non-citation buffered text at stream end.
- [x] Sanitize legacy assistant **ChatMessage** history entries when assembling upstream OpenRouter messages so pre-existing dirty database rows do not prime the model to emit `【N†...】` tokens in subsequent turns.
- [x] Preserve backward-compatible SSE event contracts (`message_start`, `delta`, `sources`, `message_end`, `error`), REST `ChatMessage` and `{ title, url }` citation shapes, database schema, and **DailyQuota** refund semantics (evaluating against actual emitted non-empty sanitized text so a marker-only or empty response still triggers refund and fails cleanly).
- [x] Verify via OpenRouter chat adapter seam tests (chunk-split `【2` + `†L1-L4】` and `[1` + `]` stripping, consecutive/comma-grouped markers, punctuation spacing cleanup, non-citation bracket preservation, EOF flush, `[N]` and `【N†...】` citation recovery, `citations: []` on refusals, legacy history sanitization, and updated system prompt) and Express HTTP + PostgreSQL seam tests (`POST` streaming clean deltas + populated `sources` + clean persisted `ChatMessage`, `GET` returning clean persisted data, and marker-only empty stream quota refund). Backend `npm run check` passes.

## Comments

- **Commit:** `cbede444242e6ece4041c1a0edb282612f6b3f89` (`cbede44`) on `main`
- **Verification:** `backend/` `npm run check` exited 0 (Prisma generate + lint/typecheck/build + Vitest `17 passed (17)`, `165 passed (165)`, including `tests/openrouter-usage.test.ts` 14/14 and `tests/story-chat.test.ts` 12/12).
- **Code Review:** Two-axis review passed — Standards: 0 hard violations (`CODING_STANDARDS.md`, `GLOSSARY.md`, ADR-0007), 2 minor non-blocking duplicated-regex judgement calls; Spec: 0 missing/partial requirements, 0 scope creep, 0 wrong implementations.
