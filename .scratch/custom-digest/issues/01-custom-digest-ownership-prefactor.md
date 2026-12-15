# 01: Stories and SourceArticles can belong to a Custom Digest (prefactor)

**What to build:** Introduce the **Custom Digest** record and let a **Story** or **SourceArticle** belong to exactly one of a **Digest** or a **Custom Digest**. A custom Story has no canonical **Topic** and no Storyline link. Nothing is user-visible yet; the point is that every shared read is already safe before any custom Story can exist. See `.scratch/custom-digest/spec.md` and ADR-0015.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] A Custom Digest has an owner User, normalized subject, WIB date, request time, status (`REQUESTED`, `COLLECTING`, `SYNTHESISING`, `READY`, `FAILED`), failure reason, units charged, refunded flag and expiry time; it is deleted with its User
- [ ] A database check constraint enforces that a Story belongs to exactly one of a Digest or a Custom Digest, and has a Topic if and only if it belongs to a Digest
- [ ] SourceArticle has the same exactly-one ownership; URL uniqueness stays global for Digest articles (partial unique index in raw SQL) and is per Custom Digest for custom ones
- [ ] Deleting a Custom Digest cascades to its Stories and SourceArticles, and through them to ChatThreads, Bookmarks, ReadingHistory and FactCheck
- [ ] The Digest, Digest dates, search, Storyline timeline and FactCheck browse reads exclude custom Stories (test seeds a Custom Digest directly and checks every one)
- [ ] The main ingest's URL dedup behaves exactly as before (existing ingest tests stay green)
- [ ] `migration-checker` reviewed the migration
