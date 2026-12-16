# 07: Delete idle Subjects

**What to build:** The existing secret-protected internal ingest trigger also deletes **Subject**s nobody has opened for the retention period. See `.scratch/subjects/spec.md` ("Retention") and the Custom Digest retention ticket for the pattern.

**Blocked by:** 06

**Status:** done

- [x] Subjects whose last opened time (or creation time if never opened) is older than the configurable retention (default 30 days, injected clock) are physically deleted, cascading to Stories, SourceArticles, ChatThreads, ChatMessages, Bookmarks, ReadingHistory and FactCheck
- [x] Recently opened Subjects are kept
- [x] A failed cleanup is logged and never fails the ingest
- [x] Cleanup logs carry counts only, never keywords

## Comments

- Built ahead of 06: the schema it needs already existed. `lastOpenedAt` is NOT NULL and set at creation, so "creation time if never opened" needs no special case.
- `backend/src/lib/subjects/retention.ts`: `deleteIdleSubjects` deletes Subjects with `lastOpenedAt` older than `now - retentionDays`, skipping any whose job holds a live lease (`leaseExpiresAt > now`), so a running refresh never writes into a deleted Subject. `runSubjectHousekeeping` wraps it, logs `{ deleted }` or `{ errorName }` only, and swallows failures. The internal ingest trigger calls it after the Custom Digest and Custom FactCheck housekeeping.
- Retention comes from the new `subjectConfig` dep of `createApp`, defaulting to `DEFAULT_SUBJECT_CONFIG` (shared with ticket 03). Until a caller passes `readSubjectConfigFromEnv()`, `SUBJECT_RETENTION_DAYS` is not read in production.
- Tests: `backend/tests/subject-retention.test.ts` (idle deleted with all cascades via the trigger, recent kept, configured period, live lease kept and expired lease deleted, cleanup failure keeps the ingest at 202, logs hold no keyword or title).
