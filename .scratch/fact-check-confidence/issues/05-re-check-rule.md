# 05: Re-check after an update, or 6 hours after Belum jelas or Rendah

**What to build:**
- **When the Story changed:** when a **Story** has been updated in place since its **FactCheck**, readers see "Diperiksa sebelum pembaruan terakhir", and any signed-in **User** can press "Periksa ulang".
- **When the result was weak:** a result that is **Belum jelas** or **Rendah** can also be re-checked once 6 hours have passed, because evidence on breaking news improves over a few hours.
- **Otherwise:** a Sedang or Tinggi result on an unchanged **Story** can't be re-checked, and the button doesn't appear.

A re-check:
- costs the new **Checker** one **DailyQuota** unit
- replaces the Assessment and Confidence, and credits the new **Checker**
- leaves the old result visible until the new one lands, and restores it if the re-check fails

This replaces the unbuilt ticket `fact-checks/03`, using the rule from ADR-0014. See spec: `../spec.md` (Re-check rule).

**Blocked by:** 02 (Assessment and Confidence replace the verdict everywhere)

**Status:** ready-for-agent

- [ ] `POST` on a `COMPLETED` row returns `409 CONFLICT` with the existing result unless one of these holds:
  - `story.updatedAt > storyUpdatedAtChecked`
  - (`assessment = UNCLEAR` or `confidence = LOW`) and `completedAt + FACT_CHECK_RECHECK_COOLDOWN_HOURS (default 6) <= now`

  When allowed, the row flips to `PENDING` with a new lease and `checkerId`. The concurrency rules for two readers at once still apply.
- [ ] A failed re-check restores the previous result and **Checker**, and refunds the unit.
- [ ] `GET` tells the frontend whether a re-check is allowed now and why (Story updated, or a weak result after the cooldown), so the button and the "Diperiksa sebelum pembaruan terakhir" note show only when allowed.
- [ ] HTTP seam tests:
  - re-check after an update
  - re-check of `UNCLEAR` and of `LOW` before and after 6 hours
  - `MEDIUM` and `HIGH` refused
  - a failed re-check restores the old result
  - quota is spent and refunded
- [ ] `npm run check` passes in `backend/`; `npm run check` and `npm test` pass in `frontend/`.
