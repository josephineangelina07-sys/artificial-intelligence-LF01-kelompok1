# 02: Two readers at once: claim, wait and recover

**What to build:** When two readers press "Cek fakta" on the same **Story** at the same time:
- only the first is charged;
- the second isn't charged, sees "Sedang diperiksa oleh pembaca lain…", and gets the result as soon as it lands.

If the server crashes mid-run, the **Story** isn't stuck. The claim's lease expires after 2 minutes, the next reader can run the check, and the crashed **Checker**'s unit is refunded. See spec: `../spec.md` (Run state machine).

**Blocked by:** 01 (Run and see a FactCheck on a Story page)

**Status:** ready-for-agent

- [ ] `POST` first claims the **Story** in one transaction by inserting a `PENDING` row with `leaseExpiresAt = now + 2 min` and `checkerId` set to the caller. It reserves quota only after a successful claim.
- [ ] `PENDING` with a valid lease → `202 { status: "PENDING" }`, and no quota is reserved for the second caller.
- [ ] `PENDING` with an expired lease → the stale **Checker**'s unit is refunded (best effort, logged) and the caller reclaims the row.
- [ ] Any failure (`429`, `502`, timeout) releases the claim, so no orphan `PENDING` row is left behind.
- [ ] `GET` reports `pending: true` while a valid lease is held.
- [ ] Frontend: on `202`, or when the page loads with `pending`, the section shows "Sedang diperiksa oleh pembaca lain…" and polls `GET` every 3 seconds until the result arrives. Polling stops on unmount and when the page is hidden.
- [ ] HTTP tests with an injected `now`:
  - a concurrent second `POST` gets `202` and its quota is unchanged;
  - an expired lease is reclaimed and the stale **Checker** refunded;
  - a failure leaves no `PENDING` row;
  - `GET` `pending` toggles.
- [ ] `npm run check` passes in `backend/`; `npm run check` and `npm test` pass in `frontend/`.
