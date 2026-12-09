# 04: Tanya AI Card Engagement Action, ChatThread Deep-Link & Live Audit Verification

**What to build:** Turn NewsBit's grounded AI Q&A into an inviting, one-tap engagement hook directly from **Story** cards and verify the complete redesigned card experience live in the browser. Add a dedicated secondary `"Tanya AI"` action on primary cards (`lead`, `grid`, and the mobile story deck) that opens the **Story** detail route directly into its **ChatThread** (`?chat=1`), wire the **Story** detail client to auto-open the mobile chat bottom sheet or focus the desktop sticky chat input while preserving guest-first browsing, synchronize design documentation, and run end-to-end visual/a11y verification and a fresh `/impeccable audit`.

**Blocked by:** 02: Desktop Story Card Readability, Bento Rebalance, whatsNew Hook & Topic Scroll Cue; 03: Mobile Story Deck Readability, Touch Ergonomics & IntersectionObserver Tracking

**Status:** resolved

- [x] Primary **Story** cards (`lead`, `grid`, and mobile story deck) render a clear, non-cluttered secondary `"Tanya AI"` interactive link layered above the stretched card link (`relative z-10`) so clicking the card opens the **Story** normally while clicking `"Tanya AI"` navigates to `/stories/[id]?chat=1` without triggering double navigation.
- [x] Opening `/stories/[id]?chat=1` on a mobile viewport automatically expands the **ChatThread** bottom sheet once the **Story** finishes loading.
- [x] Opening `/stories/[id]?chat=1` on a desktop viewport focuses/scrolls to the sticky **ChatThread** panel input once the **Story** finishes loading.
- [x] A **Guest** arriving via `/stories/[id]?chat=1` sees the existing guest-first **ChatThread** sign-in prompt cleanly without blocking reading or breaking navigation.
- [x] Design documentation (`DESIGN.md` and the Beranda surface brief) reflects the updated Bento side-card count, `whatsNew` placement, card elevation/contrast, and `"Tanya AI"` affordance.
- [x] Live browser verification at mobile (`390×844`) and desktop (`1024px`, `1280px`) viewports confirms visible keyboard `Tab` focus rings, >= 44×44px touch targets, clear card separation with real **Story** photography, desktop **Topic** scroll cues, smooth mobile deck indicator updates, and working `?chat=1` deep-links.
- [x] `npm run check`, `node:test` suites (plus any added component tests), and `impeccable detect --json` all pass with zero warnings, and a follow-up `/impeccable audit` confirms improved scores across affected dimensions.

## Comments

- **Landed commit on `main`:** `91d62f8` (`feat(story-card): add Tanya AI card action, ?chat=1 deep-link, and sync design docs`)
- **Automated verification:** `node --test src/lib/storyCard.test.ts src/lib/lib.test.ts src/lib/chat.test.ts` (38/38 passed), `npm run check` (exit 0), `impeccable detect --json frontend/src` (`[]`, exit 0).
- **Live browser verification (`http://localhost:3005`):** Checked `1280×800`, `1024×800`, and `390×844` across `/`, `/search`, `/saved`, and `/stories/[id]?chat=1` — 0 broken images (`0/24`), 3-card `brief` Bento + `TopicChipBar` scroll cue at `1024px`, `44×44px` mobile deck prev/next/bookmark controls, `IntersectionObserver` slide tracking (`Sorotan 1 dari 6` → `Sorotan 2 dari 6`), and `?chat=1` auto-opening `ChatSheet` on mobile and focusing `ChatPanel` on desktop with guest-first prompt intact.
- **Follow-up `/impeccable audit`:** **19/20 (Excellent)** vs baseline `12/20` (A11y `4/4`, Performance `4/4`, Theming `3/4`, Responsive `4/4`, Implementation Integrity `4/4`).
