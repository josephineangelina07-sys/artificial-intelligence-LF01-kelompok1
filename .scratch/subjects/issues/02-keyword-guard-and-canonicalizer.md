# 02: Keyword guard and canonicalizer

**What to build:** A small deep module that turns a raw search keyword into either a refusal or a canonical **Subject** title plus an optional existing **Subject** to reuse. Dependencies are injected so route tests can use a fake. See `.scratch/subjects/spec.md` ("Keyword guard and canonicalizer").

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Normalization trims, collapses whitespace, strips punctuation and lower-cases, yielding the key; "AI", "ai " and "Ai!" produce the same key
- [ ] Length after normalization must be 2–60 characters, otherwise a validation error (no LLM call)
- [ ] An exact key match against the given existing Subjects short-circuits the LLM call and returns that Subject
- [ ] Otherwise one LLM call (the OpenRouter client already used by ingest) does the safety check, the canonical title and the duplicate pick against a bounded list of existing Subject titles; "AI" and "kecerdasan buatan" can resolve to the same Subject
- [ ] Malformed or failed LLM output is handled as a guard failure the caller can report, never as an accepted keyword
- [ ] Logs never contain the keyword
- [ ] Unit tests with a fake LLM cover normalization, length bounds, exact-key short-circuit, refusal, canonical title, duplicate pick and malformed output
