# Handoff: NewsBit "Tactile Pastel SaaS" Redesign

**Status:** Design direction pinned & approved by user. Ready for Phase 1 implementation on branch `matt`.  
**Last updated:** 2026-12-13

---

## 1. Git & Workspace Constraints (CRITICAL)

- **Active branch:** `matt` (branched off `main`). **NEVER touch, merge into, or commit directly to `main`.**
- **Backend / API contracts:** Do **NOT** modify backend API contracts, routes, or database schemas. All endpoints in `docs/architecture.md` and `frontend/src/lib/api/` stay intact.
- **Language & Content:** 100% Bahasa Indonesia UI copy and `Asia/Jakarta` (WIB) timestamps.
- **Imagery:** Keep real `Publisher` photos (`imageUrl` with `referrerPolicy="no-referrer"`) and provide a clean topic-tinted editorial fallback in `StoryThumbnail` when missing/failed.
- **Entry flow:** Keep `/` **product-first** (guest-first `Digest` immediately—no marketing hero or login wall).
- **Pre-edit mandatory reads (Impeccable):**
  1. Confirm `git branch --show-current` outputs `matt`.
  2. Read `C:\Users\Lenovo\.agents\skills\impeccable\reference\craft-floor.md` **immediately before the first UI edit**.
  3. Read `.impeccable/surfaces/frontend-src-app-page-tsx.md` and `.impeccable/surfaces/frontend-src-app-stories-id-page-tsx.md`.
  4. **Do NOT edit `DESIGN.md` mid-build**—update `DESIGN.md` and `.impeccable/design.json` at finish via `impeccable-documenter` after `impeccable-finish-reviewer` passes.

---

## 2. Locked User Decisions & Visual References

### User Decisions (Rounds 1 & 2)
1. **Replace Visual World:** Full visual world replacement away from warm newsprint/terracotta (`#F5F0E6` / `#A8452B` / `Fraunces` / `IBM Plex`), preserving 100% of existing UX flows and features.
2. **Mode:** **Full Light Mode** (`#F5F4F0` stone-pearl canvas + `#FFFFFF` crisp white reading surfaces).
3. **Typography:** **Modern Expressive Sans** — `Bricolage Grotesque` (display/headlines) + `Hanken Grotesk` (body/UI) + `JetBrains Mono` (tabular WIB metadata, source counts, quota).
4. **Credibility & "Wow" Anchors:** Elevate **multi-`Publisher` synthesis**, **grounded AI `ChatThread` with citations**, and **cross-day `Storyline`** as the unmistakable SaaS intelligence core, while keeping `< 15s` reading clarity.
5. **Scope & Freedom:** Desktop (`>= 1024px`) and Mobile (`390px`) are equally important. Full-app phased rollout (`/` -> `/stories/[id]` -> `/saved`, `/search`, `/account`, `/login`). Card design details are open to the agent's craft within this pinned language.

### Visual Reference Synthesis
- **Reference A — Uploaded "Z News" Mobile Mockup:**
  - Soft pastel color-coded cards (buttercream, blush, sky, lavender) with generous `24–28px` corners that feel organic and non-rigid.
  - Tactile peeking mobile card deck with circular corner actions (`Bookmark`, `Tanya AI`) and high-contrast **obsidian (`#151619`) pill buttons**.
  - **Floating obsidian pill dock** (`BottomNav`) with circular active white highlight—not a flat full-width bar.
  - Pastel-tinted Story Detail hero header sheet transitioning cleanly into reading content + `20px`-rounded media.
- **Reference B — `references/mobile-version-web-reference.webp` ("The Gazette"):**
  - Credible light-mode editorial canvas.
  - **Subtly tilted (`±1°`) archive clipping cards** on `/saved` with corner bookmark flags (straightening smoothly on hover/focus, `motion-safe` only).
  - **Vertical reading-progress ruler** on the right margin of Story Detail (`StoryDetailClient`).

---

## 3. Complete Design Token Specification ("Tactile Pastel SaaS")

### Core CSS Variables (`frontend/src/app/globals.css`)
Keep semantic Tailwind v4 `@theme inline` variable names (`--paper`, `--card`, `--ink`, `--ink-soft`, `--accent`, `--source-bg`, `--source-text`, `--line`, `--line-strong`, `--bubble-agent`, `--scrim`) mapped so existing classes migrate cleanly, and add the new tactile SaaS tokens:

```css
:root {
  /* Core Surfaces & Ink */
  --paper: #f5f4f0;            /* Light stone-pearl canvas */
  --card: #ffffff;             /* Crisp pure-white reading sheets, ChatPanel, popovers */
  --ink: #151619;              /* Obsidian charcoal (>12:1 on #FFFFFF, >10:1 on pastels) */
  --ink-soft: #5c616b;         /* Muted slate (>=5.4:1 on #FFFFFF & #F5F4F0) */

  /* Interactive & AI Intelligence Accents */
  --obsidian: #151619;         /* Primary dark pill CTAs & floating mobile dock */
  --obsidian-hover: #272930;
  --accent: #5046e5;           /* Electric Indigo (>=5.9:1 w/ white) — AI, citations, active Storyline */
  --accent-soft: #eef0ff;      /* Soft indigo tint for AI chips & active indicators */

  /* Publisher Verification Chips (neutral crisp pill or subtle sage) */
  --source-bg: #eef2ef;        /* Cool sage-mist pill */
  --source-text: #1f4d3a;      /* Deep forest (>=8:1 on #EEF2EF) */

  /* Borders & Overlays */
  --line: #e6e4dd;
  --line-strong: #d3d0c7;
  --bubble-agent: #f7f7fa;     /* Calm cool-white AI bubble */
  --scrim: rgba(21, 22, 25, 0.48);

  /* Radii (Non-rigid, tactile geometry) */
  --radius-card: 24px;
  --radius-deck: 26px;
  --radius-hero: 28px;
  --radius-media: 18px;
  --radius-bubble: 18px;
  --radius-sheet: 28px;
  --radius-source: 9999px;

  /* Elevation (Soft multi-layer tactile shadows) */
  --shadow-card: 0 1px 2px rgba(21, 22, 25, 0.05), 0 4px 12px rgba(21, 22, 25, 0.04);
  --shadow-card-hover: 0 6px 20px rgba(21, 22, 25, 0.09), 0 2px 6px rgba(21, 22, 25, 0.05);
  --shadow-dock: 0 12px 32px rgba(21, 22, 25, 0.22), 0 2px 8px rgba(21, 22, 25, 0.12);
  --shadow-popover: 0 12px 32px rgba(21, 22, 25, 0.12);
  --shadow-cta: 0 8px 20px rgba(80, 70, 229, 0.24);
}
```

### 8 Canonical `Topic` Pastel Theme (`frontend/src/lib/topicTheme.ts`)
Create a pure helper `getTopicTheme(slug?: string | null)` returning `{ surface, border, badgeBg, badgeText, dot }`, with all text/surface pairs maintaining WCAG AA+ contrast against `#151619` and `#5C616B`:

| `TopicSlug` | Label | `surface` | `border` | `badgeBg` | `badgeText` |
|---|---|---|---|---|---|
| `nasional` | Buttercream | `#FDF2CE` | `#EFE0A8` | `#F7E4A6` | `#5C4305` |
| `ekonomi` | Mint Sage | `#E0F3EA` | `#C3E4D4` | `#CBEAD9` | `#124B36` |
| `teknologi` | Powder Sky | `#DFEEFE` | `#BEDAF9` | `#C9E2FC` | `#164273` |
| `internasional` | Soft Lavender | `#EAE4FF` | `#D2C6FA` | `#DBD1FE` | `#3B287A` |
| `olahraga` | Warm Peach | `#FCE7D8` | `#F4CEB3` | `#F8D8C1` | `#6E3211` |
| `hiburan` | Blush Rose | `#FDE3E8` | `#F5C4CE` | `#FAD0D9` | `#721C32` |
| `gaya-hidup` | Pistachio | `#ECF4DC` | `#D4E4B5` | `#DFECC4` | `#354F11` |
| `otomotif` | Mist Periwinkle | `#E3EBF5` | `#C7D6EA` | `#D2E0F0` | `#233B5C` |
| *fallback* | Warm Pearl | `#FFFFFF` | `#E6E4DD` | `#F1F0EC` | `#151619` |

### Typography (`frontend/src/app/layout.tsx`)
Replace `Fraunces`, `IBM_Plex_Sans`, `IBM_Plex_Mono` with:
- `Bricolage_Grotesque` (`weight: ["600", "700"]`, `variable: "--font-display"`)
- `Hanken_Grotesk` (`weight: ["400", "500", "600", "700"]`, `variable: "--font-sans"`)
- `JetBrains_Mono` (`weight: ["400", "500"]`, `variable: "--font-mono"`, apply `font-variant-numeric: tabular-nums` on `.font-mono` / timestamps / counts)

---

## 4. Phased Implementation Plan

### Phase 1 — Foundation, Tokens, Fonts & Floating Shell
1. Update `frontend/src/app/layout.tsx` (fonts + `lang="id"`).
2. Update `frontend/src/app/globals.css` (new `:root` tokens, `@theme inline`, radii, shadows, tabular-nums utility).
3. Create `frontend/src/lib/topicTheme.ts` + unit test `frontend/src/lib/topicTheme.test.ts` covering all 8 canonical slugs and unknown fallback.
4. Update `frontend/src/components/shell/AppShell.tsx`, `TopNav.tsx`, `BottomNav.tsx`:
   - `TopNav`: Airy SaaS bar (`bg-paper/85 backdrop-blur-md`), crisp `NewsBit` mark + centered floating pill tab group (`Beranda`, `Tersimpan`, `Akun`), `Cari` pill, obsidian `Masuk` pill.
   - `BottomNav`: Floating obsidian (`#151619`) pill dock centered near bottom (`bottom-4`, `rounded-full`, `--shadow-dock`, safe-area padding) with circular white active indicator (`bg-white text-[#151619]`) and `44x44px+` touch targets.
- **Verify Phase 1:** `cd frontend; node --test src/lib/topicTheme.test.ts; npm run check`

### Phase 2 — Beranda `/` (Tactile Pastel Bento & Mobile Deck)
1. `frontend/src/components/digest/StoryCard.tsx`:
   - `lead` & `grid`: Pastel topic surface (`getTopicTheme`), `rounded-[24px]`, `18px`-rounded `StoryThumbnail`, floating circular `BookmarkButton`, multi-`Publisher` consensus badge, `Lanjutan` callout pill, obsidian/indigo `Tanya AI` pill.
   - `brief`: Crisp white (`#FFFFFF`) or subtle tinted row with `14px`-rounded thumbnail, clean metadata, and `BookmarkButton`.
2. `frontend/src/components/digest/MobileStoryDeck.tsx`:
   - Z News–inspired peeking `rounded-[26px]` pastel card deck (`84vw`, `max-w-[344px]`), subtle `scale-[0.98] opacity-90` on non-active slides (`motion-safe`), circular `BookmarkButton` + `Tanya AI` pill, clean progress pills + `1 / N` + `44x44px` `<` `>` buttons.
3. `HomeFeedClient.tsx`, `TopicChipBar.tsx`, `DigestDatePicker.tsx`, `SourceChip.tsx`, `StoryThumbnail.tsx`, `BookmarkButton.tsx`, `LoadMoreButton.tsx`, `SystemStates.tsx`.
- **Verify Phase 2:** `cd frontend; npm run check` + `node --test src/lib/storyCard.test.ts src/lib/lib.test.ts`

### Phase 3 — Detail `Story` `/stories/[id]` & Grounded AI `ChatThread`
1. `StoryDetailClient.tsx`:
   - Wrap top dossier (headline, dateline, `summary` deck, `StoryHeroMedia`) inside a `rounded-[28px]` Topic-tinted pastel hero sheet (`getTopicTheme(story.topic.slug)`).
   - Transition cleanly to a calm pure-white (`#FFFFFF`) `rounded-[24px]` reading sheet for `WhatsNewBox` + `EditorialBriefSection` + `SourcePressSection` + `StorylineTimeline`.
   - Add a subtle desktop-only vertical reading-progress ruler on the right margin of the article column (inspired by `references/mobile-version-web-reference.webp`).
2. `StoryTopBar.tsx`, `StoryHeroMedia.tsx`, `WhatsNewBox.tsx`, `EditorialBriefSection.tsx`, `SourcePressSection.tsx`, `StorylineTimeline.tsx`.
3. `ChatPanel.tsx`, `ChatSheet.tsx`, `ChatThreadView.tsx`, `ChatMessageBubble.tsx`, `QuotaBadge.tsx`:
   - Crisp white SaaS panel (`rounded-[24px]`), electric-indigo `#5046E5` AI badges & citation chips, obsidian `#151619` user bubbles, clean `suggestedQuestions` pills, `48px` input pill.
- **Verify Phase 3:** `cd frontend; npm run check` + `node --test src/lib/storyBrief.test.ts src/lib/chat.test.ts`

### Phase 4 — Rollout (`/saved`, `/search`, `/account`, `/login`) + Finish Review & `DESIGN.md`
1. `/saved` (`SavedClient.tsx`, `SavedTabs.tsx`, `HistoryDateFilter.tsx`):
   - Pastel-tinted `compact` clipping cards with **subtle organic tilt (`motion-safe:odd:-rotate-[0.8deg] motion-safe:even:rotate-[0.8deg] hover:rotate-0 focus-within:rotate-0`)** and top-right bookmark ribbon/icon.
2. `/search` (`SearchClient.tsx`), `/account` (`AccountClient.tsx`, `QuotaCard.tsx`, `TopicPreferencesForm.tsx`), `/login` & auth (`LoginClient.tsx`, `AuthStandaloneShell.tsx`, `AuthField.tsx`, `GoogleAuthButton.tsx`, `ResetPasswordClient.tsx`, `LoginPromptDialog.tsx`).
3. **Final Verification & Documentation:**
   - Run `cd frontend; npm run check` and all `node --test` suites.
   - Run `C:\Users\Lenovo\.agents\skills\impeccable\scripts\impeccable.cmd detect --json` on modified targets.
   - Visual verification at Desktop (`1440x900`) and Mobile (`390x844`) via `browser` subagent / `impeccable first-viewport`.
   - Spawn `impeccable-finish-reviewer` and `impeccable-documenter` (confirming `overwrite` on `DESIGN.md` and writing `.impeccable/design.json`).
