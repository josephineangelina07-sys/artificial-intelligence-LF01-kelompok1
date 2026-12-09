---
version: 1
slug: "frontend-src-app-page-tsx"
primary_target: "frontend/src/app/page.tsx"
related_targets: ["frontend/src/components/digest/HomeFeedClient.tsx","frontend/src/components/digest/DigestDatePicker.tsx","frontend/src/components/digest/TopicChipBar.tsx","frontend/src/components/digest/StoryCard.tsx","frontend/src/components/digest/StoryThumbnail.tsx","frontend/src/components/digest/MobileStoryDeck.tsx","frontend/src/components/shell/AppShell.tsx","frontend/src/components/shell/TopNav.tsx"]
---

# Surface Brief — NewsBit Front Page (`/`)

- **Scope**: Home Digest front page (`/`), `HomeFeedClient`, `StoryCard` front-page variants (`lead`, `brief`, `grid`), `StoryThumbnail`, `MobileStoryDeck`, and `AppShell`/`TopNav` `frontpage` width alignment.
- **Visitor Mode**: `read`
- **Audience & Job**: Indonesian news readers arriving on mobile or desktop who want to scan the breadth of today's multi-topic AI-synthesized Digest in one viewport without endless vertical scrolling, immediately recognize topics through real editorial photography, and tap into any Story for key points, perspective comparison, and AI Q&A.
- **Constraints**: Strictly inherit `DESIGN.md` warm editorial palette (`--paper`, `--card`, `--ink`, `--ink-soft`, `--accent`, `--source-bg`, `--source-text`, `--line`, `--line-strong`), typography (`Fraunces`, `IBM Plex Sans`, `IBM Plex Mono`), and Bahasa Indonesia copy. Real publisher photos (`CNN Indonesia`, `Detik`, `ANTARA`) with `referrerPolicy="no-referrer"` and an editorial print-plate fallback when `imageUrl` is null or fails. No eyebrow kickers above headings, no gradients, no emojis, no nested cards, no `overflow-x-hidden` on `AppShell`. Touch targets >= 40–44px.

## Direction contract

- **THESIS**: Treat `/` as an editorial front-page newsdesk rather than a single-column RSS blog feed — pairing a dense 12-column Front-Page Bento on desktop and a peeking swipeable Story Deck on mobile with real news photography so 5+ stories and multiple topics are scannable in the first screen.
- **OWN-WORLD**: Warm newsprint `--paper` (`#F5F0E6`) canvas with `--card` (`#FBF8F1`) cards, 1px `--line` (`#E3DAC8`) hairlines, `Fraunces` headlines, `IBM Plex Sans` summaries/controls, `IBM Plex Mono` edition/source metadata, terracotta `--accent` (`#A8452B`) for primary actions/bookmarks/active deck pill, and sage `--source-bg`/`--source-text` publisher chips.
- **STORY**: Visitors immediately grasp today's AI-curated edition breadth (headline + photo + source count + topic + inline `Lanjutan`/`whatsNew` update) in one screen on desktop or by swiping horizontally on mobile, then click any card to read the full synthesis or tap the secondary `Tanya AI` link (`/stories/[id]?chat=1`) to jump straight into the grounded AI agent.
- **FIRST VIEWPORT**: News-first entry with no redundant masthead above the feed. On desktop (`>= 1024px`), a single utility row (`TopicChipBar` with `singleRowDesktop` + horizontal overflow edge fade and `<` / `>` scroll cue + hairline divider + `DigestDatePicker` popover button) sits directly above the 12-column Front-Page Bento (`lg:col-span-6 xl:col-span-7` photo `lead` card + `lg:col-span-6 xl:col-span-5` stack of 3 roomier horizontal-thumbnail `brief` cards) and 3-column photo `grid`. Cards use `--shadow-card` elevation with `--shadow-card-hover` + `border-line-strong` hover contrast, inline `whatsNew` (`Lanjutan`) on `lead`/`grid`/`MobileStoryDeck`, and a `relative z-10` `"Tanya AI"` deep-link pill on `lead`, `grid`, and `MobileStoryDeck`. On mobile (`< 1024px`), a compact single-row header (`NewsBit` + `DigestDatePicker` + `Cari` icon button) above `TopicChipBar` leads directly into the horizontal snap-swipeable `MobileStoryDeck` (with `IntersectionObserver` slide tracking, non-interactive progress pills, single `1 / N` counter, and `44×44px` `<` / `>` controls) and compact `brief` list. A thin `Arsip` context strip appears only when viewing a past date, and the update timestamp lives inside the date popover and footer colophon.
- **FORM**: Editorial Front-Page Bento (desktop) & Peeking Story Deck (mobile), `seed: none (user-specified structure in established world)`.
- **FINISH**: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
