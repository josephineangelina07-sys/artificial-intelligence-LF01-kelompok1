# 05: Subject Stories are public Stories and appear in search

**What to build:** Every Story feature works on a **Subject** Story as it does on a **Digest** Story, for Users and Guests, and Story search returns Subject Stories and Subjects together with the creation availability. See `.scratch/subjects/spec.md` ("Domain and schema", "API").

**Blocked by:** 03

**Status:** done

- [x] A Guest can read a Subject Story's detail; chat, Bookmark, ReadingHistory and FactCheck work on it for a User with no privacy filter; the FactCheck is shared and credited as in ADR-0013
- [x] Story search also returns matching Subject Stories, labelled with their Subject and no Topic, plus any Subject whose title matches the keyword
- [x] The search response includes `quotaCost`, `available` (web search + LLM configured and ceiling not reached) and the caller's `quota` when signed in, so the page needs one request
- [x] Subject Stories stay absent from the Digest, Digest dates, Storyline timelines and Topic queries

## Comments

- `visibleStoryWhere` now opens every Digest Story and every Subject Story to everyone (Guests included); the reader's own unexpired Custom Digest Stories stay private. Bookmark, ReadingHistory, chat and FactCheck all go through it, so they work on a Subject Story unchanged; the FactCheck is the shared, credited one of ADR-0013.
- Story detail gains `subject: { id, title } | null`. Chat's Story context uses the Subject title as `topicName` (`topicSlug: "subject"`).
- `GET /stories/:id/timeline` on a Subject Story returns that Story alone (it has no Storyline) instead of 404. Custom Digest Stories keep their previous 404.
- Search: Digest and Subject Stories match; Custom Digest Stories never do. Ordering is unchanged (title match, then rank) with the date tiebreak now `COALESCE(digestDate, WIB date of updatedAt)`, i.e. the same date the card shows. A `topic` filter inner-joins Topic, so it drops Subject Stories.
- Every search response (with or without `topic`) carries `subjects` (READY Subjects whose title contains every query token, `ILIKE` with escaped wildcards, newest `lastCollectedAt` first, max 5) and `subjectCreation { quotaCost, available, quota }`. `quota` is the caller's QuotaStatus, null only for Guests.
- `available` = web searcher configured AND Subject LLM configured AND `countSubjectJobsToday` < `dailyJobCeiling`. `countSubjectJobsToday` (`src/lib/subjects/ceiling.ts`) returns 0 with a TODO for ticket 04, which owns the counter; the ceiling path cannot be tested over HTTP until then.
- "Subject LLM configured" is a new `AppDeps.subjectClassifier?: SubjectClassifier | null` (unset reads `OPENROUTER_API_KEY`, `null` = not configured), mirroring `webSearcher`. `AppDeps.subjectConfig` defaults to `readSubjectConfigFromEnv()`. Ticket 03 should reuse both rather than add parallel deps.
- `SUBJECT_SUMMARY_SELECT` / `toSubjectSummary` live in `src/lib/subjects/summary.ts` for ticket 03 to reuse. `isRefreshing` = READY with a live `leaseExpiresAt`, so jobs must clear or let the lease lapse when they finish.
