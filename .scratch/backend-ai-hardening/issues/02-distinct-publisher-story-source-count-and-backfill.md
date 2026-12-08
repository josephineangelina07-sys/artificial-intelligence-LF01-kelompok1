# 02: Distinct-Publisher Story.sourceCount & Historical Backfill

**What to build:** Ensure `Story.sourceCount` measures the number of distinct publishers covering an event rather than raw **SourceArticle** row count, and backfill historical **Story** records via migration so multi-source ranking in `GET /api/v1/digest` is accurate for both past and newly synthesized **Digest**s (parent spec: `backend-ai-hardening`).

**Blocked by:** 01: Async IngestRun Lease, Status Polling & Scheduled Workflow

**Status:** resolved

- [x] Compute `Story.sourceCount` during ingest synthesis as the count of distinct publisher names (`sourceName`) among the **SourceArticle** records actually linked to that **Story** (`sourceCount === sourceNames.length`), both on initial creation and whenever linked article counts adjust during persistence.
- [x] Add a Prisma SQL migration that backfills `Story.sourceCount` on all existing **Story** rows using `COUNT(DISTINCT "sourceName")` across their linked **SourceArticle** records (`0` when none are linked).
- [x] Verify via HTTP seam tests (using the async `202` + poll ingest contract): a **Story** backed by 2 **SourceArticle**s from the same publisher stores `sourceCount: 1` and ranks in the single-source tier of `GET /api/v1/digest`; a **Story** backed by 2 distinct publishers stores `sourceCount: 2` (`sourceCount === sourceNames.length`) and ranks in the multi-source tier (`sourceCount >= 2`); and a backfill test confirms legacy rows with stale article-based `sourceCount` are corrected. `npm run check` passes.

## Comments

- Distinct-publisher `Story.sourceCount` calculation in `backend/src/lib/ingest/synthesizer.ts` and `Slice 7` HTTP seam tests in `backend/tests/ingest-synthesis.test.ts` landed alongside ticket 03 in `4678ecf` / `9fbd253`.
- Backfill SQL migration (`backend/prisma/migrations/20261208100000_backfill_story_source_count/migration.sql`) and backfill + idempotency test added in `d37d75a` (`feat(ingest): add Story.sourceCount backfill migration and test (ticket 02)`).
- Code review (Standards + Spec) passed with 0 hard violations and 0 spec gaps; `cd backend; npm run check` passed (13/13 test files, 124/124 tests).
- Migration `20261208100000_backfill_story_source_count` applied to local `newsbit_dev` and `newsbit_test`; remote Supabase not applied.
