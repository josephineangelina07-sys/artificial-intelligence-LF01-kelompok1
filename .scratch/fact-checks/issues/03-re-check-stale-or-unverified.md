# 03: Re-check a stale or unverified FactCheck

**What to build:** When a **Story** has been updated in place since its **FactCheck**, readers see "Diperiksa sebelum pembaruan terakhir", and any signed-in **User** can press "Periksa ulang". A **Belum terverifikasi** result can also be re-checked once 6 hours have passed.

A re-check:
- costs the new **Checker** one unit;
- replaces the verdict and credits the new **Checker**;
- leaves the old result visible until the new one lands, and restores it if the re-check fails.

When no rule allows a re-check, the button doesn't appear. See spec: `../spec.md` (Run state machine, API).

**Blocked by:** 02 (Two readers at once)

**Status:** ready-for-agent

- [ ] `POST` on a `COMPLETED` row returns `409 CONFLICT` unless a rule allows a re-check:
  - `story.updatedAt > storyUpdatedAtChecked`; or
  - `verdict = UNVERIFIED` and `completedAt + FACT_CHECK_RECHECK_COOLDOWN_HOURS <= now`.

  When allowed, the row flips to `PENDING` with a new lease and `checkerId`. Ticket 02's concurrency rules apply.
- [ ] A failed re-check (LLM or search error, quota exhausted, expired lease) refunds the unit and restores the previous `COMPLETED` result and **Checker**.
- [ ] `GET` adds two flags:
  - `isStale`;
  - `canRecheck`: true only for a signed-in caller when a rule allows it.
- [ ] `FACT_CHECK_RECHECK_COOLDOWN_HOURS` (default 6) is parsed fail-fast and documented in both `.env.example` files. The completion log carries `isRecheck`.
- [ ] Frontend:
  - the muted stale note when `isStale`;
  - "Periksa ulang" only when `canRecheck`, using the same confirm dialog and progress flow;
  - the old card stays visible while the re-check runs.
- [ ] HTTP tests with an injected `now`:
  - `409` before the rules allow a re-check;
  - allowed after `updatedAt` moves, and 6 hours after `UNVERIFIED`;
  - a re-check replaces the verdict and **Checker**, and quota rises for the new **Checker** only;
  - a failed re-check restores the previous result;
  - the flags for a **User** and a **Guest**.
- [ ] `npm run check` passes in `backend/`; `npm run check` and `npm test` pass in `frontend/`.

## Comments

**2026-12-15:** Superseded by `../../fact-check-confidence/issues/05-re-check-rule.md`. ADR-0014 replaces the verdict with an **Assessment** plus a **Confidence**. The re-check rule now allows a re-check after the **Story** is updated, or 6 hours after a Belum jelas or Rendah result. Do not build this ticket.
