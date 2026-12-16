# 05: Subject Stories are public Stories and appear in search

**What to build:** Every Story feature works on a **Subject** Story as it does on a **Digest** Story, for Users and Guests, and Story search returns Subject Stories and Subjects together with the creation availability. See `.scratch/subjects/spec.md` ("Domain and schema", "API").

**Blocked by:** 03

**Status:** ready-for-agent

- [ ] A Guest can read a Subject Story's detail; chat, Bookmark, ReadingHistory and FactCheck work on it for a User with no privacy filter; the FactCheck is shared and credited as in ADR-0013
- [ ] Story search also returns matching Subject Stories, labelled with their Subject and no Topic, plus any Subject whose title matches the keyword
- [ ] The search response includes `quotaCost`, `available` (web search + LLM configured and ceiling not reached) and the caller's `quota` when signed in, so the page needs one request
- [ ] Subject Stories stay absent from the Digest, Digest dates, Storyline timelines and Topic queries
