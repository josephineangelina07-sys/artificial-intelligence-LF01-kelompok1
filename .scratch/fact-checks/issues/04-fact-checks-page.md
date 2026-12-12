# 04: `/fact-checks` page, result card and history

**What to build:** The "Cek Fakta" page. A **User** pastes text, sees a progress state while the check runs, and gets a result card with the verdict, the claim, the explanation and the evidence. Below that is their history, and each entry opens a detail page. **Guest**s see an explainer and a sign-in prompt. See spec: `../spec.md`.

**Blocked by:** 01, 02

**Status:** ready-for-agent

- [ ] Typed client functions in `frontend/src/lib/api`: `createFactCheck`, `listFactChecks` and `getFactCheck`, plus the `FactCheck`, `FactCheckListItem`, `FactCheckEvidence` and `FactCheckVerdict` types.
- [ ] A "Cek Fakta" entry in `TopNav` and `BottomNav`.
- [ ] `/fact-checks` has:
  - a textarea with a live counter out of 15,000
  - a submit button that is disabled when the text is empty or over the limit
  - a progress state of about 10–20 seconds that says the check can take a few seconds
  - `QuotaBadge`
- [ ] Error handling:
  - `429` shows the reset time.
  - `502` asks the **User** to try again, and says no quota was used.
  - `VALIDATION_ERROR` errors are shown inline.
- [ ] The result card shows:
  - a verdict badge with four distinct colours, an icon and an Indonesian text label (Terverifikasi, Perlu Konteks, Menyesatkan, Belum Terverifikasi), so colour is never the only signal
  - the extracted claim and the explanation
  - evidence cards. A `STORY` card links to `/stories/[id]` and falls back to plain text when the **Story** is gone. A `WEB` card links out with `rel="noopener noreferrer"` and shows the site name.
- [ ] A history list (newest first, "Muat lagi" pagination) below the form. `/fact-checks/[id]` is the detail page and shows the original pasted text, collapsed by default.
- [ ] **Guest**s see a short explainer of the four verdicts. Submitting opens the existing `LoginPromptDialog`.
- [ ] Keyboard focus is visible, touch targets are at least 44×44px, and the page works at 360px and 1024px wide.
- [ ] The README roadmap ticks "Standalone fact-checks", and the "Fact-Check Standalone" row in `docs/architecture.md` is marked built. `docs/frontend-blueprint.md` lists the route.
- [ ] `npm run check` passes in `frontend/`.
