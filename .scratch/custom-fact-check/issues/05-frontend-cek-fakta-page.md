# 05: Cek Fakta page and navigation

**What to build:** The `/cek-fakta` page: URL and text modes, cost, history, polled status and result view. See `.scratch/custom-fact-check/spec.md` and ADR-0016.

**Blocked by:** 02, 03

**Status:** done

- [x] Typed API client (`listFactChecks`, `createFactCheck`, `getFactCheck`) and types; the stale "1 DailyQuota unit" comment on `runStoryFactCheck` is fixed
- [x] Pure `lib/standaloneFactCheck.ts` with tests: validation mirroring the backend, status and failure copy in Bahasa Indonesia, request-block resolver, cost text
- [x] `app/cek-fakta` and `app/cek-fakta/[id]`: Tautan/Teks switch, cost and quota before confirming, provider disclosure, Guest sign-in card, history with status pills (icon plus text), polling, result view reusing `AssessmentBadge` and `EvidenceChips`
- [x] A fifth "Cek Fakta" tab in `BottomNav` and `TopNav`, balanced and tappable at 360 px; `DESIGN.md` nav section updated
- [x] `npm run check` passes in `frontend/`

## Comments

- The page asks for a confirmation that states the cost and the provider disclosure before any units are spent (an inline step, not a dialog), then polls like Topik Kustom.
- Bottom nav: five equal columns with 10.5 px labels fit at 360 px (checked in a 360 px frame in headless Chrome). At 320 px "Topik Kustom" wraps to two lines; the row grows a little but stays usable.
- Not covered: the frontend has no component or end-to-end test tooling, so the signed-in form, polling and result view were not exercised in a browser here. Only the pure `lib/standaloneFactCheck.ts` module is unit-tested.
