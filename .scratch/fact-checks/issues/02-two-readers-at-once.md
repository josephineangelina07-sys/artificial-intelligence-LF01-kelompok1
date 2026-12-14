# 02: Two readers at once: claim, wait and recover

**What to build:** When two readers press "Cek fakta" on the same **Story** at the same time:
- only the first is charged;
- the second isn't charged, sees "Sedang diperiksa oleh pembaca lain…", and gets the result as soon as it lands.

If the server crashes mid-run, the **Story** isn't stuck. The claim's lease expires after 2 minutes, the next reader can run the check, and the crashed **Checker**'s unit is refunded. See spec: `../spec.md` (Run state machine).

**Blocked by:** 01 (Run and see a FactCheck on a Story page)

**Status:** ready-for-agent

- [x] `POST` first claims the **Story** in one transaction by inserting a `PENDING` row with `leaseExpiresAt = now + 2 min` and `checkerId` set to the caller. It reserves quota only after a successful claim.
- [x] `PENDING` with a valid lease → `202 { status: "PENDING" }`, and no quota is reserved for the second caller.
- [x] `PENDING` with an expired lease → the stale **Checker**'s unit is refunded (best effort, logged) and the caller reclaims the row.
- [x] Any failure (`429`, `502`, timeout) releases the claim, so no orphan `PENDING` row is left behind.
- [x] `GET` reports `pending: true` while a valid lease is held.
- [x] Frontend: on `202`, or when the page loads with `pending`, the section shows "Sedang diperiksa oleh pembaca lain…" and polls `GET` every 3 seconds until the result arrives. Polling stops on unmount and when the page is hidden.
- [x] HTTP tests with an injected `now`:
  - a concurrent second `POST` gets `202` and its quota is unchanged;
  - an expired lease is reclaimed and the stale **Checker** refunded;
  - a failure leaves no `PENDING` row;
  - `GET` `pending` toggles.
- [x] `npm run check` passes in `backend/`; `npm run check` and `npm test` pass in `frontend/`.

## Comments

**2026-12-14, implementation.**

- **Backend** (`backend/src/routes/factChecks.ts`): `POST` now goes through `claimStory`, which returns `claimed`, `pending` or `completed`.
  - No row: insert a `PENDING` row (lease `now + 2 min`, `checkerId` = caller). A lost insert race (unique `storyId`) re-reads the row.
  - `PENDING` with a valid lease: `202 { status: "PENDING" }`, before any quota is reserved.
  - `PENDING` with an expired lease: compare-and-set `updateMany` on the old `leaseExpiresAt`, so only one reader can reclaim it. Then the stale **Checker** is refunded (best effort; `warn` "Reclaimed expired FactCheck lease", plus `error` if the refund fails). No refund when the stale `checkerId` is null.
  - `COMPLETED`: `409` as before.
  - `releaseClaim` now also matches `checkerId = caller`, so a failing run can never delete a claim that someone else holds.
  - `GET` `pending` is true only while the lease is valid (`leaseExpiresAt > now`).
- **Frontend:** `runStoryFactCheck` returns `FactCheckRunResult | FactCheckPendingResult`, and the new `isFactCheckPendingResponse` guard tells them apart. `FactCheckSection` shows "Sedang diperiksa oleh pembaca lain…" (spinner, `role="status"`) on `202` or a `pending` load. It polls `GET` every 3 s (`FACT_CHECK_POLL_INTERVAL_MS`). Polling pauses while `document.visibilityState` is hidden, re-reads at once when the page becomes visible again, aborts on unmount, and stops when `pending` turns false. If the other run failed, the button comes back.
- **Tests:** 6 new HTTP tests in `backend/tests/fact-check.test.ts` ("two readers at once"), using an injected, movable `now`. They replace the ticket-01 test that expected `409` for a pending row. Backend `npm run check`: 211 of 211. Frontend `npm run check` and `npm test`: 62 of 62 (2 new helper tests).

Deviations and known gaps:
- **"One transaction"** is a single atomic statement for each transition: an insert guarded by the unique key, or a compare-and-set update. There is no interactive `$transaction` with `FOR UPDATE`. The effect is the same: only one reader wins.
- **Stale refund day:** the schema doesn't store the reservation's `dateWib`. The refund uses the WIB day of `leaseExpiresAt - 2 min`, which is when the claim was made. A crashed run that was claimed but never reserved (a crash between the two steps) could refund a unit that the **Checker** spent elsewhere that day. That's rare and best effort.
- **Not manually checked** in a browser. Polling is covered by code review only; there is no component-test harness in `frontend/`.

**2026-12-14, review fixes.** No schema change.

- **Ownership invariant:** a `PENDING` row whose `checkerId` is set means "this **Checker** may still hold a reserved unit". The reader that reclaims the row refunds it.
- **Giving up a claim** (on `429`, a reserve error, or a failed run): the runner first disowns the claim with a compare-and-set, setting `checkerId` to null where `{ id, status: PENDING, checkerId: me, leaseExpiresAt: myLease }`. Only then does it delete the row.
  - The runner refunds itself only when the disown succeeded.
  - If the delete fails, the row is left with no **Checker**, so a later reclaim refunds nobody.
  - If the disown finds nothing, someone already reclaimed the row and refunded the unit.
  - If the disown itself errors, the runner doesn't refund itself, and the eventual reclaimer refunds the unit.
- **Completion write:** it is now an `updateMany` with the same ownership guard. A `count` of 0 means a reader reclaimed the row after the lease ran out. That counts as a failure (`LostClaimError`): `502`, and no self-refund, because the reclaimer already refunded this unit. The reclaimer's result is left untouched.
- **Tests:** 4 more.
  - A simultaneous first-claim race. A spy forces both readers into the insert, so one hits the unique-key branch: one `201`, one `202`, one unit spent.
  - Two readers reclaiming one expired lease: exactly one stale refund.
  - A failed release followed by a later reclaim: no second refund.
  - A late completion after losing the lease: it doesn't overwrite, and there's no double refund.

  The last two fail against the previous commit. Backend: 215 of 215. Frontend: 62 of 62.
- **Test DB** is now `newsbit_fc02_test`.

