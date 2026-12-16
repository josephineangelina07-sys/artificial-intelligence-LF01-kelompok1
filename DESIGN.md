---
name: NewsBit
description: "Tactile Pastel SaaS Newsdesk — daily multi-source Indonesian news synthesis with grounded AI Q&A."
colors:
  paper: "#f5f4f0"
  card: "#ffffff"
  ink: "#151619"
  ink-soft: "#5c616b"
  obsidian: "#151619"
  obsidian-hover: "#272930"
  accent: "#5046e5"
  accent-soft: "#eef0ff"
  source-bg: "#eef2ef"
  source-text: "#1f4d3a"
  line: "#e6e4dd"
  line-strong: "#d3d0c7"
  bubble-agent: "#f7f7fa"
  topic-nasional: "#fdf2ce"
  topic-ekonomi: "#e0f3ea"
  topic-teknologi: "#dfeefe"
  topic-internasional: "#eae4ff"
  topic-olahraga: "#fce7d8"
  topic-hiburan: "#fde3e8"
  topic-gaya-hidup: "#ecf4dc"
  topic-otomotif: "#e3ebf5"
typography:
  display:
    fontFamily: "Bricolage Grotesque, system-ui, sans-serif"
    fontSize: "2rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.025em"
  headline:
    fontFamily: "Bricolage Grotesque, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.28
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Hanken Grotesk, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Hanken Grotesk, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: "Hanken Grotesk, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.25
  mono:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.35
    fontFeature: "tnum"
rounded:
  card: "24px"
  deck: "26px"
  hero: "28px"
  media: "18px"
  bubble: "18px"
  sheet: "28px"
  pill: "9999px"
spacing:
  screen: "20px"
  card-gap: "14px"
components:
  button-primary:
    backgroundColor: "{colors.obsidian}"
    textColor: "{colors.card}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "12px 20px"
    height: "48px"
  button-primary-hover:
    backgroundColor: "{colors.obsidian-hover}"
    textColor: "{colors.card}"
  button-ai:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.card}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "10px 16px"
    height: "40px"
  chip-source:
    backgroundColor: "{colors.source-bg}"
    textColor: "{colors.source-text}"
    typography: "{typography.mono}"
    rounded: "{rounded.pill}"
    padding: "4px 10px"
  card-story:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    padding: "18px"
  dock-mobile:
    backgroundColor: "{colors.obsidian}"
    textColor: "{colors.card}"
    rounded: "{rounded.pill}"
    padding: "6px"
  input-auth:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "16px"
    padding: "0 14px"
    height: "48px"
---

# Design System: NewsBit

## Overview

**Creative North Star: "The Tactile Pastel Newsdesk"**

NewsBit pairs calm, high-legibility Indonesian editorial journalism with a tactile pastel SaaS surface language. Readers land directly on a guest-first stone-pearl canvas (`#F5F4F0`) where every `Story` carries a daylight pastel tint keyed to its canonical `Topic`, framed by generous `24–28px` rounded geometry, obsidian charcoal (`#151619`) interactive pills, and pure-white (`#FFFFFF`) reading sheets.

Visual energy is strictly disciplined: pastel cards organize breadth across the `Digest`, crisp white sheets hold long-form `Editorial Brief` comprehension and `ChatThread` dialogue, and electric indigo (`#5046E5`) is reserved exclusively for AI intelligence (`Tanya AI`, `citations`, active `Storyline` nodes) and keyboard focus. Warm-newsprint nostalgia, rigid sharp-cornered boxes, decorative gradients, uppercase eyebrow kickers, and one-sided callout bars are explicitly rejected.

**Key Characteristics:**
- Full light-mode stone-pearl canvas (`#F5F4F0`) with pure-white (`#FFFFFF`) calm reading sheets and AI panels
- Eight WCAG-verified pastel `Topic` card tints (`nasional`, `ekonomi`, `teknologi`, `internasional`, `olahraga`, `hiburan`, `gaya-hidup`, `otomotif`) with warm-pearl fallback
- High-contrast obsidian (`#151619`) pill CTAs and floating mobile `BottomNav` dock
- Electric indigo (`#5046E5`) scoped strictly to AI intelligence, citation chips, reading-progress ruler, and focus states
- Real `Publisher` editorial photography (`referrerPolicy="no-referrer"`) with topic-tinted `StoryThumbnail` fallback

## Colors

The palette balances warm stone-pearl ground, crisp white reading sheets, high-contrast obsidian controls, eight daylight topic pastels, and a single electric-indigo intelligence accent.

### Primary & Intelligence
- **Obsidian** (`#151619`): Primary pill buttons (`Masuk`, `Tanya AI` card CTA, active filter pills), floating mobile `BottomNav` dock, and user chat bubbles.
- **Obsidian Hover** (`#272930`): Hover state for obsidian pill actions.
- **Electric Indigo** (`#5046E5`): AI intelligence accent (`Tanya AI agent` mobile pill, `citations` chips, active `Storyline` indicator, `ReadingRuler` progress bar, and `:focus-visible` outlines).
- **Accent Soft** (`#EEF0FF`): Soft indigo tint behind AI icons, `Arsip` badge, and active AI chips.

### Neutral & Verification
- **Stone Pearl Paper** (`#F5F4F0`): Global page canvas (`html`, `body`) and subtle input field fill.
- **Pure White Card** (`#FFFFFF`): `Editorial Brief` reading sheet, `ChatPanel` / `ChatSheet`, `StoryCard` (`brief` variant), `TopNav` pill bar, and auth desk.
- **Ink** (`#151619`): Primary headlines and body copy (>12:1 contrast on `#FFFFFF`, >10:1 on pastels).
- **Ink Soft** (`#5C616B`): Secondary metadata, datelines, inactive nav labels, and input placeholders (>=5.4:1 on `#FFFFFF` and `#F5F4F0`).
- **Source Background / Text** (`#EEF2EF` / `#1F4D3A`): Cool sage-mist `Publisher` attribution chips (`CNN Indonesia`, `Detik`, `ANTARA`) with >=8:1 contrast.
- **Hairline Borders** (`#E6E4DD` `--line`, `#D3D0C7` `--line-strong`): Subtle card, divider, and input borders.
- **Bubble Agent** (`#F7F7FA`): Calm cool-white assistant reply bubble inside `ChatThread`.

### Canonical Topic Pastels
- **Nasional (Buttercream)** (`#FDF2CE` / border `#EFE0A8` / badge `#F7E4A6` / text `#5C4305` / dot `#B4840B`)
- **Ekonomi (Mint Sage)** (`#E0F3EA` / border `#C3E4D4` / badge `#CBEAD9` / text `#124B36` / dot `#1D7A56`)
- **Teknologi (Powder Sky)** (`#DFEEFE` / border `#BEDAF9` / badge `#C9E2FC` / text `#164273` / dot `#246BCE`)
- **Internasional (Soft Lavender)** (`#EAE4FF` / border `#D2C6FA` / badge `#DBD1FE` / text `#3B287A` / dot `#6044C9`)
- **Olahraga (Warm Peach)** (`#FCE7D8` / border `#F4CEB3` / badge `#F8D8C1` / text `#6E3211` / dot `#C25B22`)
- **Hiburan (Blush Rose)** (`#FDE3E8` / border `#F5C4CE` / badge `#FAD0D9` / text `#721C32` / dot `#C4375C`)
- **Gaya Hidup (Pistachio)** (`#ECF4DC` / border `#D4E4B5` / badge `#DFECC4` / text `#354F11` / dot `#5B871F`)
- **Otomotif (Mist Periwinkle)** (`#E3EBF5` / border `#C7D6EA` / badge `#D2E0F0` / text `#233B5C` / dot `#3D6499`)

**The Scoped Intelligence Rule.** Electric indigo (`#5046E5`) signals AI intelligence, source citations, active `Storyline` continuity, and keyboard focus—never general navigation or routine buttons, which belong to obsidian (`#151619`).

## Typography

**Display / Body / Mono Fonts:** `Bricolage Grotesque` (display and headlines), `Hanken Grotesk` (body copy, UI controls, chat), and `JetBrains Mono` (tabular WIB timestamps, `DailyQuota`, and `ReadingRuler` percentages).

### Hierarchy
- **Display** (`Bricolage Grotesque` 700, 28–36px, line-height 1.15–1.2, tracking `-0.025em`): Screen titles (`NewsBit`, `Tersimpan`) and Story Detail headlines.
- **Headline** (`Bricolage Grotesque` 700, 22–26px, line-height 1.25–1.3, tracking `-0.02em`): `lead` Bento headline and section headings (`Yang Perlu Kamu Tahu`, `Sorotan Lintas Topik`).
- **Title** (`Hanken Grotesk` 600, 16–18px, line-height 1.35–1.4, tracking `-0.01em`): `grid` / `brief` / `compact` card titles and `Editorial Brief` subheadings.
- **Body** (`Hanken Grotesk` 400, 15.5–16px, line-height 1.55–1.65, measure `max-w-[66ch]`): `Editorial Brief` narrative prose (`text-pretty`), `summary` decks, and `ChatMessage` replies.
- **Label** (`Hanken Grotesk` 600, 13–14px): Pill buttons, `TopicChipBar` items, and navigation tabs.
- **Meta / Mono** (`JetBrains Mono` 400/500, 12px, `font-variant-numeric: tabular-nums`): `WIB` timestamps, `DailyQuota` counters, `ReadingRuler` percentage, and colophon dates.

## Layout

- **Desktop (`>= 1024px`)**: Sticky `TopNav` (`h-16`, `bg-paper/85 backdrop-blur-md`) unified at `max-w-[var(--container-desktop)]` (`1520px`) across all primary routes. Home (`/`) renders the Front-Page Bento (`lead` + 3 `brief` cards) and 3-column `Sorotan Lintas Topik` grid. Story Detail (`/stories/[id]`) uses a full-bleed sticky `StoryTopBar` (`maxWidth="full"`) and pairs the wide reading column (`~780–864px` with `max-w-[70ch]` prose measure) and `ReadingRuler` (`36–40px` on `xl+`) with a sticky right `ChatPanel` (`390px` on `lg`, `440px` on `xl`, `480px` on `2xl`). Secondary views (`/saved`, `/search`, `/account`) share the `1520px` container with 3-column clippings on `/saved`, 2-column results on `/search`, and a 2-column workspace (`440px` profile/quota + 4×2 topic matrix) on `/account`. Auth (`/login`) uses `max-w-[var(--container-auth)]` (`1360px`).
- **Mobile (`390 × 844`)**: Compact header (`NewsBit` + `DigestDatePicker` + search icon), horizontally scrollable `TopicChipBar`, peeking `MobileStoryDeck` (`84vw`, `max-w-[344px]`), and floating obsidian `BottomNav` pill dock with `pb-28` main clearance so bottom content never collides with the dock.
- **Spacing rhythm**: `20px` screen horizontal padding (`px-5` mobile; `px-8` on `lg`, `px-10` on `xl` desktop) and `14px` card gap (`--space-card-gap`).

## Elevation & Depth

Surfaces rely on soft, multi-layer ambient shadows paired with crisp 1px pastel or hairline borders (`--line`) rather than heavy drop shadows.

- **Card Resting (`--shadow-card`)**: `0 1px 2px rgba(21, 22, 25, 0.05), 0 4px 12px rgba(21, 22, 25, 0.04)` — applied to `StoryCard`, `TopNav` pill group, and reading sheets.
- **Card Hover (`--shadow-card-hover`)**: `0 6px 20px rgba(21, 22, 25, 0.09), 0 2px 6px rgba(21, 22, 25, 0.05)` with `motion-safe:hover:-translate-y-0.5`.
- **Floating Dock (`--shadow-dock`)**: `0 12px 32px rgba(21, 22, 25, 0.22), 0 2px 8px rgba(21, 22, 25, 0.12)` — grounds the floating obsidian `BottomNav` above scrolling cards.
- **Popover (`--shadow-popover`)**: `0 12px 32px rgba(21, 22, 25, 0.12)` — `DigestDatePicker` and dropdowns.
- **AI CTA (`--shadow-cta`)**: `0 8px 20px rgba(80, 70, 229, 0.24)` — mobile `Tanya AI agent` pill button.

## Shapes

Generous, non-rigid corner radii unify cards, media, and floating shells:
- **Cards (`--radius-card`)**: `24px` (`StoryCard`, `ChatPanel`, pure-white reading sheet, auth desk).
- **Mobile Deck (`--radius-deck`)**: `26px` (`MobileStoryDeck` cards).
- **Hero & Bottom Sheet (`--radius-hero`, `--radius-sheet`)**: `28px` (Story Detail pastel Hero Dossier and `ChatSheet` top corners).
- **Media & Chat Bubbles (`--radius-media`, `--radius-bubble`)**: `18px` (`StoryThumbnail`, `StoryHeroMedia`, `ChatMessageBubble`).
- **Controls (`--radius-source`, pills)**: `9999px` (`rounded-full`) for buttons, `TopicChipBar`, `SourceChip`, `TopNav` tabs, and `BottomNav` dock; `16px` (`rounded-[16px]`) for `AuthField` inputs.

## Components

- **Navigation (`TopNav` & `BottomNav`)**: `TopNav` renders `N` monogram + `NewsBit`, centered white pill tab bar (`Beranda`, `Topik Kustom`, `Cek Fakta`, `Tersimpan`, `Akun` with obsidian active pill), `Cari` pill, and obsidian `Masuk` pill for `Guest`s. `BottomNav` floats at `bottom-4` as a 5-column obsidian pill dock (`rounded-[28px]`, `min-h-12` targets) with a pure-white active pill.
- **Story Cards (`StoryCard` & `MobileStoryDeck`)**: `lead`, `grid`, and `MobileStoryDeck` wear `getTopicTheme(resolveCardTopic(story).slug)` pastel backgrounds, `18px`-rounded `StoryThumbnail`, floating circular `BookmarkButton` (`44×44px`), `TopicBadge` with color dot, multi-`Publisher` consensus badge, optional `AssessmentBadgeLink` pill directly below the headline linking to `/stories/[id]#cek-fakta`, inline `Lanjutan` pill (`whatsNew`), `SourceChip` pills, tabular `WIB` timestamp, and `Tanya AI` (`?chat=1`) pill. `brief` renders compact horizontal rows on pure white.
- **Topic & Date Controls (`TopicChipBar` & `DigestDatePicker`)**: Single utility row with `Untuk Kamu`, `Semua`, and 8 `Topic` pills (`h-10`, color dot + label) plus `DigestDatePicker` (`Hari ini` or short WIB date) and conditional `Arsip` banner.
- **Detail `Story` & `ReadingRuler`**: Top `rounded-[28px]` Topic-tinted pastel Hero Dossier (`StoryTopBar`, tabular dateline, `Bricolage Grotesque` headline, `summary` deck, `StoryHeroMedia`), transitioning to a pure-white `rounded-[24px]` `Editorial Brief` sheet (`Yang Perlu Kamu Tahu` + `Kenapa ini penting`). `SourcePressSection` (`Baca Sumber Lengkap` + collapsed `Lihat beda sudut pandang media`) and `StorylineTimeline` sit directly on the `#F5F4F0` canvas without nested outer cards. Desktop (`xl`) displays the vertical `ReadingRuler` (`calculateReadingProgress`) tracking `0–100%`.
- **Grounded AI (`ChatPanel` & `ChatSheet`)**: Pure-white sticky desktop panel (`rounded-[24px]`) or mobile `ChatSheet` (`rounded-t-[28px]`), electric-indigo AI header badge, `DailyQuota` pill, obsidian user bubbles, cool-white (`#F7F7FA`) assistant bubbles with clickable electric-indigo `citations`, and `suggestedQuestions` pills.
- **Tersimpan (`/saved`)**: `Disimpan` and `Riwayat Baca` tabs with pastel `compact` clipping cards featuring subtle organic tilt (`motion-safe:odd:-rotate-[0.8deg] motion-safe:even:rotate-[0.8deg]`) that straighten smoothly on hover/focus.
- **Autentikasi (`/login`)**: Asymmetric Broadsheet split (value colophon on left, pure-white `rounded-[24px]` auth card on right; auth card first on mobile) with `Masuk`/`Daftar` pill switch, Google pill button, `AuthField` (`h-12`), and passwordless email link action.
- **System States**: Skeleton cards matching Bento/deck geometry, concise empty states with recovery CTAs, and inline error alerts with `Coba lagi`.

## Do's and Don'ts

### Do:
- **Do** apply `getTopicTheme(story.topic.slug)` pastels to `lead`, `grid`, `MobileStoryDeck`, `compact` (/saved), and Story Detail Hero Dossier so topics scan immediately.
- **Do** keep long-form `Editorial Brief` prose and `ChatThread` workspaces on crisp pure-white (`#FFFFFF`) surfaces with `max-w-[66ch]` measure and `text-pretty`.
- **Do** reserve electric indigo (`#5046E5`) for AI intelligence (`Tanya AI`, `citations`, `ReadingRuler`, active `Storyline`) and focus rings; use obsidian (`#151619`) for primary CTAs and active nav pills.
- **Do** enforce `>= 40–44px` touch targets, `tabular-nums` on `.font-mono` timestamps/counts, and `12px` (`text-xs`) minimum body/meta text size.

### Don't:
- **Don't** use uppercase eyebrow kickers above headings, one-sided `border-l-*` callout bars, gradient text, or hard offset shadows.
- **Don't** nest `SourcePressSection` or `StorylineTimeline` inside extra outer card wrappers on Detail `Story`.
- **Don't** place emojis or decorative stock illustrations in place of Lucide line icons (`strokeWidth={1.7}`) or real `Publisher` photos (`referrerPolicy="no-referrer"`).
- **Don't** render `text-[11px]` or lower-opacity placeholders (`placeholder:text-ink-soft/75`) that fail `>= 4.5:1` WCAG AA contrast.
