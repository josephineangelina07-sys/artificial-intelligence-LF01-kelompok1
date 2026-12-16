# 02: Keyword guard and canonicalizer

**What to build:** A small deep module that turns a raw search keyword into either a refusal or a canonical **Subject** title plus an optional existing **Subject** to reuse. Dependencies are injected so route tests can use a fake. See `.scratch/subjects/spec.md` ("Keyword guard and canonicalizer").

**Blocked by:** None (can start immediately)

**Status:** done

- [x] Normalization trims, collapses whitespace, strips punctuation and lower-cases, yielding the key; "AI", "ai " and "Ai!" produce the same key
- [x] Length after normalization must be 2–60 characters, otherwise a validation error (no LLM call)
- [x] An exact key match against the given existing Subjects short-circuits the LLM call and returns that Subject
- [x] Otherwise one LLM call (the OpenRouter client already used by ingest) does the safety check, the canonical title and the duplicate pick against a bounded list of existing Subject titles; "AI" and "kecerdasan buatan" can resolve to the same Subject
- [x] Malformed or failed LLM output is handled as a guard failure the caller can report, never as an accepted keyword
- [x] Logs never contain the keyword
- [x] Unit tests with a fake LLM cover normalization, length bounds, exact-key short-circuit, refusal, canonical title, duplicate pick and malformed output

## Comments

- Module: `backend/src/lib/subjects/keywordGuard.ts`. `createSubjectKeywordGuard({ classifier, subjects })` returns `invalid`, `refused`, `failed`, `existing` or `new`; routes map `failed` to a no-charge error.
- The guard looks Subjects up itself through a `SubjectLookup` port (`createPrismaSubjectLookup`): exact key first, then the canonical title's key, so the route only passes the raw keyword. Candidates for the LLM are the 50 most recently opened Subjects of any status.
- A new Subject's key is the keyword's key, not the title's, so repeating the same search short-circuits without an LLM call.
- The LLM call reuses the strict JSON completer from `lib/factCheck/openrouter.ts` (operation `subjectKeywordGuard`, one retry on unusable output).
