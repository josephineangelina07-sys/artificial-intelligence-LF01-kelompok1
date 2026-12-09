# 01: Shared Card Presentation Helpers, Focus/Touch A11y, Motion & Token Hygiene

**What to build:** Establish the shared foundation that makes every **Story** card across the **Digest**, search, and saved views clearly separated from the warm-paper canvas, navigable by keyboard and screen readers, resilient on image updates, and free of design-system drift. Extract pure presentation helpers (compact multi-**Publisher** attribution, **Storyline** `whatsNew` fallback text, **ChatThread** deep-link URL generation, and story-scoped **Bookmark** accessible labels) backed by `node:test` unit tests, restore visible focus rings on every card and control, standardize **Bookmark** touch targets to 44×44px, replace the blanket reduced-motion kill with intentional `motion-safe` rules, replace hard-coded radii/popover shadows with CSS tokens, reset thumbnail error state when `imageUrl` changes, and remove the unused legacy stylesheet.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] A pure **Story** card presentation helper module formats compact multi-**Publisher** summaries (0, 1, 2, 3, and 4+ **Publisher**s), resolves **Storyline** `whatsNew` text with predecessor WIB short-date fallback, builds **ChatThread** deep-link URLs (`?chat=1`), and generates story-scoped **Bookmark** accessible labels for saved and unsaved states.
- [x] Automated `node:test` unit tests cover all behaviors of the shared presentation helper module and pass cleanly.
- [x] Every **Story** card variant (`lead`, `brief`, `grid`, `featured`, `default`, `compact`) and the mobile story deck applies `--shadow-card` elevation consistently with clear separation against `--paper`.
- [x] Keyboard `Tab` navigation renders a high-contrast focus ring (`focus-within` / `focus-visible`) around every **Story** card and interactive button inside it; no card title link or deck control uses `focus:outline-none` without an explicit visible replacement.
- [x] Every **Bookmark** button across `lead`, `grid`, and the mobile story deck has a matching 44×44px visual wrapper and interactive hit area, and announces a story-specific accessible name (e.g., `"Simpan berita: <judul>"` / `"Hapus dari berita tersimpan: <judul>"`).
- [x] OS-level `prefers-reduced-motion` suppresses large transform/scale hover effects, smooth scrolling, and decorative pulsing via targeted rules while preserving short color, opacity, and focus transitions.
- [x] Changing a thumbnail's `imageUrl` after an image load error resets the failed state so a subsequent valid photo loads instead of staying stuck on the fallback plate.
- [x] Hard-coded source/card radii and popover shadows use CSS design tokens (`rounded-source`, `rounded-card`, `--shadow-popover`), and the unreferenced legacy Clean Retro stylesheet (and any orphaned legacy config/mock files if unused) is removed so `impeccable detect --json` reports zero findings/warnings.
- [x] `npm run check` (`lint`, `typecheck`, `build`) passes with zero errors.

## Comments

- **Implementation commit:** `4a38fd3` (`feat(frontend): add story card helpers, a11y focus/touch, motion, and token hygiene`)
- **Review-fix commit:** `8ec71c4` (`refactor(frontend): compute active variant publisher summary once in StoryCard`)
- **Verification:** `node --test src/lib/storyCard.test.ts src/lib/lib.test.ts src/lib/chat.test.ts` (36/36 passed), `impeccable detect --json frontend/src` (`[]`, exit 0), and `npm run check` (`eslint`, `next typegen && tsc --noEmit`, `next build`, exit 0).
