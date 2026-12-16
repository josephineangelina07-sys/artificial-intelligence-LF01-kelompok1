---
version: 1
slug: "frontend-src-app-stories-id-page-tsx"
primary_target: "frontend/src/app/stories/[id]/page.tsx"
related_targets: ["frontend/src/components/story/StoryDetailClient.tsx","frontend/src/components/story/StoryHeroMedia.tsx","frontend/src/components/story/EditorialBriefSection.tsx","frontend/src/components/story/SourcePressSection.tsx","frontend/src/components/story/WhatsNewBox.tsx","frontend/src/components/story/StorylineTimeline.tsx","frontend/src/components/story/StoryTopBar.tsx","frontend/src/components/chat/ChatPanel.tsx","frontend/src/components/chat/ChatSheet.tsx","frontend/src/components/chat/ChatThreadView.tsx"]
---

# Surface Brief — NewsBit Story Detail (`/stories/[id]`)

- **Scope**: Story Detail route (`/stories/[id]`), `StoryDetailClient`, `StoryHeroMedia`, `EditorialBriefSection`, `SourcePressSection`, `WhatsNewBox`, `StorylineTimeline`, `StoryTopBar`, and `ChatPanel`/`ChatSheet`/`ChatThreadView` story-specific starter prompts.
- **Visitor Mode**: `read`
- **Audience & Job**: Indonesian news readers arriving from the Digest front page, Search, or Saved lists who want to understand the full context of a single multi-source Story in 20–30 seconds of pleasant editorial reading, jump directly to original publisher coverage via tactile press cards, optionally inspect differing media angles, or ask follow-up questions in `Tanya AI`.
- **Constraints**: Full light canvas (`#F5F4F0`), crisp pure-white (`#FFFFFF`) calm reading sheet and sticky AI workspace, Topic pastel hero header (`rounded-[28px]`), obsidian (`#151619`) primary pills and circular action controls, electric indigo (`#5046E5`) strictly for `Tanya AI`, citation chips, and active `Storyline` node, typography (`Bricolage Grotesque`, `Hanken Grotesk`, `JetBrains Mono`), and 100% Bahasa Indonesia copy. Real publisher photos (`CNN Indonesia`, `Detik`, `ANTARA`) with `referrerPolicy="no-referrer"`, hiding the hero slot cleanly if `imageUrl` is null or fails. Touch targets >= 44px. Unchanged backend/API contracts.

## Direction contract

- **THESIS**: Pair a tactile Topic-tinted pastel Hero Dossier header (echoing Z News's organic reading sheet) with a calm pure-white `Editorial Brief` reading surface, a subtle desktop vertical reading-progress ruler (echoing `references/mobile-version-web-reference.webp`), tactile multi-`Publisher` press cards, and a crisp SaaS-grade sticky `ChatThread` workspace.
- **OWN-WORLD**: Same Tactile Pastel SaaS token system (`#F5F4F0` ground, `#FFFFFF` calm reading sheet & AI panel, Topic pastel hero header `rounded-[28px]`, obsidian `#151619` primary pills & circular action buttons, electric indigo `#5046E5` strictly for `Tanya AI`, citation chips, and active `Storyline` node, `Bricolage Grotesque` + `Hanken Grotesk` + `JetBrains Mono`).
- **STORY**: Readers orient instantly from the Topic-tinted hero dossier (headline, tabular WIB dateline, `summary` deck, `20px`-rounded hero photo), read flowing `Editorial Brief` prose on calm white without visual noise, verify original `SourceArticle` cards or compare `Publisher` perspectives, follow multi-day `Storyline` continuity, and interrogate the story via cited `Tanya AI`.
- **FIRST VIEWPORT**: Headline-first inside a rounded `28px` Topic-tinted hero card (`StoryTopBar` with circular back/bookmark/share controls), concise `summary` deck, conditional `20px`-rounded hero photograph, flanked on desktop by a subtle vertical reading ruler and sticky white `ChatPanel` (mobile: floating obsidian/indigo `Tanya AI` pill CTA opening `ChatSheet`).
- **FORM**: Pastel Hero Dossier + Calm Reading Sheet + Vertical Reading Ruler + Sticky SaaS AI Panel, `seed: none (pinned)` — user confirmed hybrid of Z News reading sheet and `references/mobile-version-web-reference.webp` reading ruler in full light mode with `Bricolage Grotesque` + `Hanken Grotesk` + `JetBrains Mono`.
- **FINISH**: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
