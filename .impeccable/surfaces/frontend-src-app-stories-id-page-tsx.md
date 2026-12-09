---
version: 1
slug: "frontend-src-app-stories-id-page-tsx"
primary_target: "frontend/src/app/stories/[id]/page.tsx"
related_targets: ["frontend/src/components/story/StoryDetailClient.tsx","frontend/src/components/story/StoryHeroMedia.tsx","frontend/src/components/story/EditorialBriefSection.tsx","frontend/src/components/story/SourcePressSection.tsx","frontend/src/components/story/WhatsNewBox.tsx","frontend/src/components/story/StorylineTimeline.tsx","frontend/src/components/story/StoryTopBar.tsx","frontend/src/components/chat/ChatPanel.tsx","frontend/src/components/chat/ChatSheet.tsx","frontend/src/components/chat/ChatThreadView.tsx"]
---

# Surface Brief — NewsBit Story Detail (`/stories/[id]`)

- **Scope**: Story Detail route (`/stories/[id]`), `StoryDetailClient`, `StoryHeroMedia`, `EditorialBriefSection`, `SourcePressSection`, `WhatsNewBox`, `StorylineTimeline`, and `ChatPanel`/`ChatSheet`/`ChatThreadView` story-specific starter prompts.
- **Visitor Mode**: `read`
- **Audience & Job**: Indonesian news readers arriving from the Digest front page, Search, or Saved lists who want to understand the full context of a single multi-source Story in 20–30 seconds of pleasant editorial reading, jump directly to original publisher coverage via tactile press cards, optionally inspect differing media angles, or ask follow-up questions in `Tanya AI`.
- **Constraints**: Strictly inherit `DESIGN.md` warm editorial palette (`--paper`, `--card`, `--ink`, `--ink-soft`, `--accent`, `--source-bg`, `--source-text`, `--line`, `--line-strong`, `--bubble-agent`), typography (`Fraunces`, `IBM Plex Sans`, `IBM Plex Mono`), and active modern Indonesian editorial copy. Real publisher photos (`CNN Indonesia`, `Detik`, `ANTARA`) with `referrerPolicy="no-referrer"`, hiding the hero slot cleanly if `imageUrl` is null or fails. No eyebrows above headings, no rigid bullet-dot lists, no thick left borders, no nested cards, no gradients, no emojis. Touch targets >= 44px.

## Direction contract

- **THESIS**: Treat `/stories/[id]` as an authored editorial briefing (Smart Brevity meets warm Indonesian broadsheet journalism) — leading with headline, dateline, and editorial deck, followed by conditional hero photography, flowing thematic prose blocks (`Yang Perlu Kamu Tahu` + `Kenapa ini penting`), tactile publisher press cards (`Baca Sumber Lengkap`), and a secondary collapsed `Perbandingan Sumber` disclosure only when `>= 2` publishers cover the Story.
- **OWN-WORLD**: Warm newsprint `--paper` (`#F5F0E6`) reading canvas with `--card` (`#FBF8F1`) press cards and `Kenapa ini penting` callout, 1px `--line` (`#E3DAC8`) hairlines, `Fraunces` headlines, `IBM Plex Sans` editorial prose (`max-w-[65ch]`–`66ch`), `IBM Plex Mono` dateline/source metadata, terracotta `--accent` (`#A8452B`) for reading actions and bookmark/share/AI CTAs, and sage `--source-bg`/`--source-text` publisher chips.
- **STORY**: Readers orient in seconds from headline + dateline (`~30 dtk baca · N media`) + deck, scan thematic narrative highlights without bullet fatigue, click directly into original publisher reporting via rich press cards, optionally expand cross-publisher framing differences, or tap story-specific `suggestedQuestions` in `Tanya AI`.
- **FIRST VIEWPORT**: Headline-first (`30–36px` `Fraunces`), compact dateline below, crisp 1–2 sentence editorial deck (`summary`), and immediate visual entry into the `16:9` hero photograph (when available) alongside the sticky `Tanya AI agent` panel on desktop (`>= 1024px`) or fixed bottom `Tanya AI agent` CTA on mobile.
- **FORM**: Two-column editorial reading desk + sticky AI panel (desktop) / single-column editorial brief + bottom-sheet AI (mobile), `seed: none (established world)`.
- **FINISH**: Verified via backend/frontend `npm run check`, `node --test`, and `impeccable detect` with all findings resolved.
