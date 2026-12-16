# 07: Delete idle Subjects

**What to build:** The existing secret-protected internal ingest trigger also deletes **Subject**s nobody has opened for the retention period. See `.scratch/subjects/spec.md` ("Retention") and the Custom Digest retention ticket for the pattern.

**Blocked by:** 06

**Status:** ready-for-agent

- [ ] Subjects whose last opened time (or creation time if never opened) is older than the configurable retention (default 30 days, injected clock) are physically deleted, cascading to Stories, SourceArticles, ChatThreads, ChatMessages, Bookmarks, ReadingHistory and FactCheck
- [ ] Recently opened Subjects are kept
- [ ] A failed cleanup is logged and never fails the ingest
- [ ] Cleanup logs carry counts only, never keywords
