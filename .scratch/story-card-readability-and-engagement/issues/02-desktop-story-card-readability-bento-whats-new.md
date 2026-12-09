# 02: Desktop Story Card Readability, Bento Rebalance, whatsNew Hook & Topic Scroll Cue

**What to build:** Make desktop **Digest**, search, and saved **Story** cards fast to scan in under 15 seconds and clearly responsive to pointer and keyboard interaction. Rebalance the desktop Front-Page Bento so side `brief` cards are roomy and legible at `1024px` and under browser text zoom, consolidate uppercase monospace metadata to eliminate competing labels and duplicated **Publisher** counts, raise `grid` summary legibility, surface inline **Storyline** `whatsNew` hooks on homepage cards, fix section/card heading hierarchy (`h2` sections with `h3` cards), and add a clear horizontal overflow cue to the single-row desktop **Topic** filter bar.

**Blocked by:** 01: Shared Card Presentation Helpers, Focus/Touch A11y, Motion & Token Hygiene

**Status:** resolved

- [x] Hovering any desktop **Story** card produces a clear, editorial interactive response (subtle `motion-safe` lift, stronger border contrast, and terracotta headline shift) while resting cards stand out crisply against `--paper`.
- [x] Uppercase monospace metadata on `lead`, `brief`, and `grid` cards is consolidated into a single calm top eyebrow line and a compact footer attribution zone; `lead` no longer duplicates **Publisher** count on both the photo overlay and footer.
- [x] `grid` cards render summaries in high-contrast primary-tinted ink (not muted secondary ink) with balanced 3-line readability so a **Guest** grasps the takeaway before clicking.
- [x] The desktop Front-Page Bento displays 3 roomier `brief` cards beside the `lead` card (moving the 4th **Story** cleanly into the `grid` below) with wider text space and non-rigid container height so headlines remain legible at `1024px` and under browser font zoom.
- [x] Continuing **Storyline** items (`continuesFrom !== null`) display a compact `"Lanjutan"` / `whatsNew` highlight inline on desktop `lead` and `grid` cards (falling back to the predecessor's WIB short date when `whatsNew` is null), matching search cards.
- [x] **Story** cards rendered beneath a section `<h2>` (`Berita Lainnya`, `Sorotan Lintas Topik`) render their titles as `<h3>` while top-level cards remain `<h2>`, producing a valid document heading outline.
- [x] When the single-row desktop **Topic** filter bar overflows horizontally at `1024px`, a visible edge fade and/or scroll affordance indicates that additional **Topic** chips (`Gaya Hidup`, `Otomotif`) are reachable.
- [x] Existing `node:test` suites (plus any optional lightweight DOM behavior tests if added) and `npm run check` pass with zero errors.

## Comments

- **Landed commit on `main`:** `4f73c5d` (`feat(digest): improve desktop StoryCard readability, bento rebalance, whatsNew hook, and topic scroll cue`)
- **Verification on `main`:** `node --test src/lib/storyCard.test.ts src/lib/lib.test.ts src/lib/chat.test.ts` (36/36 passed), `npm run check` (exit 0), and `impeccable detect --json frontend/src` (`[]`, exit 0).
