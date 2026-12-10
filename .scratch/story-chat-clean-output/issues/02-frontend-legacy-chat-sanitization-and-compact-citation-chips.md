# 02: Frontend Legacy Chat Sanitization & Compact Citation Chips

**What to build:** Render legacy persisted **ChatMessage** rows in existing **ChatThread** conversations cleanly without inline citation noise or a database backfill migration, and display clickable **SourceArticle** citation chips beneath assistant **ChatMessage** items in a compact, single-line truncated layout with full titles accessible on hover (parent spec: `story-chat-clean-output`).

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Add a pure fallback citation sanitization pass to the frontend chat text formatter before block and inline parsing so legacy persisted assistant **ChatMessage** rows containing `【N†L1-L4】`, `【N】`, `[N]`, or `[1, 2]` markers render as clean prose with collapsed stray spaces before sentence punctuation (`.`, `,`, `;`, `:`, `!`, `?`).
- [x] Preserve all existing chat formatting behavior during fallback sanitization: `**bold**` spans, paragraphs, unordered and ordered lists, unclosed streaming `**` literals, and legitimate non-citation bracketed text (e.g., `[WIB]`, `[Update]`).
- [x] Keep the `{ title, url }` citation API contract unchanged and refine **SourceArticle** citation chip presentation beneath assistant **ChatMessage** items so each clickable chip constrains width to the message container with single-line ellipsis truncation, exposes the full `citation.title` via the native `title` attribute, retains safe external link attributes (`target="_blank"`, `rel="noopener noreferrer"`), and leaves **Digest** and **Story** card **Publisher** chips unchanged.
- [x] Verify via frontend chat formatter unit tests covering legacy `【N†...】`, `【N】`, `[N]`, and `[1, 2]` stripping, punctuation spacing cleanup, bold/list preservation, and non-citation bracket preservation. Frontend `npm run check` passes.

## Comments

- **Commit:** `cbede444242e6ece4041c1a0edb282612f6b3f89` (`cbede44`) on `main`
- **Verification:** `frontend/` `node --test src/lib/chat.test.ts` exited 0 (`9 pass / 0 fail` across `2 suites`); `frontend/` `npm run check` exited 0 (Next.js 16.5.0 Turbopack build, TypeScript, and 10/10 static pages generated).
- **Code Review:** Two-axis review passed — Standards: 0 hard violations (`CODING_STANDARDS.md`, `GLOSSARY.md`, ADR-0007), 2 minor non-blocking judgement calls (cross-package sanitization regexes and inlined chip styling keeping `SourceChip` untouched); Spec: 0 missing/partial requirements, 0 scope creep, 0 wrong implementations.
