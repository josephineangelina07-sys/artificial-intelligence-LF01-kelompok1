# 06: Drop the old verdict column

**What to build:** Ticket 02 adds **Assessment** and **Confidence** next to the old `verdict` column, because a migration must stay compatible with the previous release (`docs/dev-setup.md`). Once ticket 02 has been deployed to production, and the release before it can no longer be rolled back to, this ticket removes the old `verdict` column, its index and the `FactCheckVerdict` enum. Readers see no change. See ADR-0014.

**Blocked by:** 02 (Assessment and Confidence replace the verdict everywhere), and ticket 02 must already be deployed in a previous release. Ship this in a separate release, not the same push as 02.

**Status:** ready-for-agent

- [ ] Migration drops the `verdict` index, the `verdict` column and the `FactCheckVerdict` enum. Reviewed by `migration-checker`.
- [ ] Nothing in `backend/` or `frontend/` refers to `verdict` or `FactCheckVerdict` any more (grep is clean, apart from migration history).
- [ ] The `COMPLETED`-with-null-`assessment` fallback from ticket 02 stays, because it still covers corrupt rows.
- [ ] `npm run check` passes in `backend/`; `npm run check` and `npm test` pass in `frontend/`.

## Comments

**2026-12-15 (migration review of ticket 02):** If production rolls back from ticket 02 to the previous release, Stories checked by the new release show no fact-check. Those rows have `verdict` NULL, and the old code answers a new run with 409. They stay that way until ticket 02 is redeployed. This is acceptable degradation for the expand step. Don't ship this ticket while a rollback past ticket 02 is still possible.

**2026-12-15 (split into two releases):** The code from tickets 01–05 still had `verdict` in its Prisma schema and read it, so dropping the column in the next release would have broken that code during the deploy window. The ticket is now two commits:
1. **Stop using `verdict`** (schema and code, no migration). This is merged into `main` with tickets 01–05, so the release that ships them never touches the column.
2. **Drop the column** (migration only). It stays on branch `fact-check-drop-verdict`. Merge it in a later release, once production runs step 1 and a rollback past it is no longer needed.
