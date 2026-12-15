# 03: Reason line, dissent line and evidence chips on the Story page

**What to build:** Under the FactCheck badge on a **Story** page, readers see:
- **a one-line reason** for the Confidence, for example "4 situs independen sepakat, termasuk 1 pemeriksa fakta"
- **a dissent line** whenever any **Independent Source** disagrees, for example "1 sumber membantah"
- **evidence cards** that each show the site's stance (supports or disputes) and its **Source Tier** (fact-checker, foreign wire service or outlet, verified newsroom, or unknown), with contradicting sources first

Readers can see what the Confidence rests on and are never hidden from a minority source. There is never a percentage. The text is formatted by the frontend from the evidence that ticket 02 returns. See spec: `../spec.md` (Solution, API contract, Frontend).

**Blocked by:** 02 (Assessment and Confidence replace the verdict everywhere)

**Status:** ready-for-agent

- [ ] Pure helpers format the reason line from evidence, covering:
  - the counts of agreeing sites
  - the counts of fact-checkers and foreign wire services
  - "Hanya didukung situs yang belum dikenal" when only Unknown sites agree
  - a sensible line for Diperdebatkan and Dibantah sumber
- [ ] A pure helper formats the dissent line ("1 sumber membantah", "2 sumber membantah", and the supporting-side equivalent on Dibantah sumber). It returns nothing when there's no dissent.
- [ ] A Belum jelas FactCheck shows no reason and no Confidence. If there is some evidence, it is still listed.
- [ ] Each evidence card shows a stance chip and a tier chip, with text labels, not colour alone. Contradicting sources come first, and every contradicting source is always shown.
- [ ] Review the section with the `impeccable` skill against the current design, on a 360 px wide screen and on desktop.
- [ ] Frontend helper tests cover both line formats across counts, tiers and each Assessment.
- [ ] `npm run check` and `npm test` pass in `frontend/`.
