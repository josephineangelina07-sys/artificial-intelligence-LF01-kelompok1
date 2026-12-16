# 01: Stories and SourceArticles can belong to a Subject (prefactor)

**What to build:** Introduce the **Subject** record and widen **Story** and **SourceArticle** ownership to exactly one of a **Digest**, a **Custom Digest** or a **Subject**. A Subject Story has no canonical **Topic** and no Storyline link. Nothing is user-visible yet; the point is that every curated read is already safe before any Subject Story can exist. See `.scratch/subjects/spec.md` and ADR-0017.

**Blocked by:** None (can start immediately)

**Status:** done

- [x] A Subject has a normalized key (unique), canonical title, status (`REQUESTED`, `COLLECTING`, `SYNTHESISING`, `READY`, `FAILED`), failure reason, creating User (nullable, `SET NULL` when the User is deleted), last collected time, last opened time, units charged and refunded flag, plus the job lease fields used by the IngestRun / Custom Digest pattern
- [x] The database check constraint enforces that a Story belongs to exactly one of a Digest, a Custom Digest or a Subject, and has a Topic if and only if it belongs to a Digest (raw SQL in the migration)
- [x] SourceArticle has the same exactly-one ownership; URL uniqueness stays global for Digest articles and is per-owner for Custom Digest and Subject articles (partial unique indexes in raw SQL)
- [x] Deleting a Subject cascades to its Stories and SourceArticles, and through them to ChatThreads, ChatMessages, Bookmarks, ReadingHistory and FactCheck; deleting a User only clears the creator link
- [x] The Digest, Digest dates, Storyline timelines and Topic queries exclude Subject Stories (test seeds a Subject directly and checks each one)
- [x] The main ingest's URL dedup and the Custom Digest behaviour are unchanged (existing tests stay green)
- [x] `migration-checker` reviewed the migration

## Comments

- Subject also carries `jobUserId` and `jobDateWib`: a retry of a FAILED Subject may be paid by a User other than its creator, so a refund needs the payer and the WIB date it was charged on.
- Until ticket 05, `visibleStoryWhere` treats only Digest Stories (plus the reader's own Custom Digest Stories) as openable, so a Subject Story is 404 on every per-Story route.
- `migration-checker`: safe to deploy. The `FactCheck.verdict` drop that `prisma migrate diff` proposes is deliberately left for its own ticket. The FK indexes on `creatorId` and `jobUserId` are in a separate migration. Do not ship code that writes Subject rows before this release is deployed, so a rollback lands on code that ignores them.
