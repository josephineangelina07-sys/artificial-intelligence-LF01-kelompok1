# 03: Mobile Story Deck Readability, Touch Ergonomics & IntersectionObserver Tracking

**What to build:** Upgrade the mobile horizontal **Digest** story deck so **Guest**s and **User**s on `390px` viewports can read, swipe, and navigate top **Story** items effortlessly. Clean up duplicated slide counters and heavy metadata on mobile deck cards, surface inline **Storyline** `whatsNew` updates and concise multi-**Publisher** attribution, bring all mobile navigation controls into compliance with 44×44px touch targets and WCAG 2.5.8 spacing, and replace per-frame scroll layout reads with `IntersectionObserver` active-slide tracking.

**Blocked by:** 01: Shared Card Presentation Helpers, Focus/Touch A11y, Motion & Token Hygiene

**Status:** resolved

- [x] Mobile story deck cards show crisp elevation and surface separation on `--paper`, with the `1 / N` slide position counter displayed in one place (bottom control bar) instead of duplicated on the photo overlay.
- [x] Mobile deck cards display readable headlines and high-contrast summaries, compact multi-**Publisher** attribution, and an inline `"Lanjutan"` / `whatsNew` strip whenever `continuesFrom !== null`.
- [x] Previous and next deck buttons measure at least 44×44px visually and interactively, with visible keyboard focus rings and clear disabled states.
- [x] Slide progress indicators no longer expose cramped ~10px interactive tap targets (either rendered as non-interactive visual progress pills paired with an accessible slide status readout and 44×44px prev/next buttons, or spaced to satisfy WCAG 2.5.8).
- [x] Active slide synchronization uses an `IntersectionObserver` scoped to the horizontal track rather than a `scroll` listener querying `offsetLeft` / `offsetWidth` per frame, and native touch swiping is not fought by CSS `scroll-smooth` on the drag container (while programmatic button jumps remain smooth when reduced motion is off).
- [x] Existing `node:test` suites and `npm run check` pass with zero errors.

## Comments

- **Landed commit on `main`:** `8b3a218` (`feat(mobile-deck): improve readability, touch ergonomics, and IntersectionObserver tracking`)
- **Verification on `main`:** `node --test src/lib/storyCard.test.ts src/lib/lib.test.ts src/lib/chat.test.ts` (36/36 passed), `npm run check` (exit 0), and `impeccable detect --json frontend/src` (`[]`, exit 0).
