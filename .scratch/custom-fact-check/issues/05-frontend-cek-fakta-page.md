# 05: Cek Fakta page and navigation

**What to build:** The `/cek-fakta` page: URL and text modes, cost, history, polled status and result view. See `.scratch/custom-fact-check/spec.md` and ADR-0016.

**Blocked by:** 02, 03

**Status:** ready-for-agent

- [ ] Typed API client (`listFactChecks`, `createFactCheck`, `getFactCheck`) and types; the stale "1 DailyQuota unit" comment on `runStoryFactCheck` is fixed
- [ ] Pure `lib/standaloneFactCheck.ts` with tests: validation mirroring the backend, status and failure copy in Bahasa Indonesia, request-block resolver, cost text
- [ ] `app/cek-fakta` and `app/cek-fakta/[id]`: Tautan/Teks switch, cost and quota before confirming, provider disclosure, Guest sign-in card, history with status pills (icon plus text), polling, result view reusing `AssessmentBadge` and `EvidenceChips`
- [ ] A fifth "Cek Fakta" tab in `BottomNav` and `TopNav`, balanced and tappable at 360 px; `DESIGN.md` nav section updated
- [ ] `npm run check` passes in `frontend/`
