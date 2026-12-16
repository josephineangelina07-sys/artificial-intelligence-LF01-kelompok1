---
version: 1
slug: "frontend-src-app-login-page-tsx"
primary_target: "frontend/src/app/login/page.tsx"
related_targets: ["frontend/src/components/auth/LoginClient.tsx","frontend/src/app/auth/callback/CallbackClient.tsx","frontend/src/components/feedback/LoginPromptDialog.tsx"]
---

# Surface Brief — NewsBit Authentication (`/login`)

- **Scope**: Dedicated standalone `/login` page, `/auth/reset-password`, `/auth/callback`, `LoginPromptDialog`, desktop `TopNav` guest CTA, and cohesive guest invite blocks in `/account`, `/saved`, and `ChatThreadView`.
- **Visitor Mode**: `operate`
- **Audience & Job**: Indonesian news readers arriving either intentionally from `Masuk` or mid-flow via `?next=` after tapping personal/AI actions (Bookmark, `Untuk Kamu`, `Tersimpan`, or `Tanya AI agent`). They need fast, trustworthy sign-in/sign-up via Google OAuth or email without losing reading context.
- **Constraints**: Strictly inherit Tactile Pastel SaaS tokens (`#F5F4F0` stone-pearl `--paper` canvas, `#FFFFFF` pure-white `--card` surface, `#151619` `--obsidian` primary CTAs, `#5046E5` electric-indigo `--accent` focus/accents, `#E6E4DD` `--line`, `#D3D0C7` `--line-strong`, `Bricolage Grotesque`, `Hanken Grotesk`, `JetBrains Mono`). All UI copy in Bahasa Indonesia. No gradients, no photos, no emojis, no eyebrow kickers, no nested cards, no hard offset shadows. Touch targets >= 44px.

## Direction contract

- **THESIS**: Treat authentication as a calm, tactile SaaS reading desk rather than a generic centered login box — pairing a guest-first value colophon with a focused pure-white auth card and obsidian/indigo pill controls.
- **OWN-WORLD**: Stone-pearl `--paper` (`#F5F4F0`) canvas with crisp pure-white `--card` (`#FFFFFF`) surface, 1px `--line` (`#E6E4DD`) hairlines, `Bricolage Grotesque` headlines, `Hanken Grotesk` body/controls, `JetBrains Mono` source metadata, `--obsidian` (`#151619`) primary submit/toggle pills, electric-indigo `--accent` (`#5046E5`) focus/feature icons, and a neutral bordered Google pill button.
- **STORY**: Visitors immediately understand that reading news stays free without an account, see where they will return (`?next=`), and complete Google OAuth, email/password sign-in/sign-up, or magic link in one focused view.
- **FIRST VIEWPORT**: Slim standalone top bar (`NewsBit` monogram + `← Kembali ke Beranda` pill), followed on desktop (`>= 1024px`) by a `38% / 62%` Asymmetric Broadsheet split (left colophon with headline, contextual `?next=` note, and 3 hairline-divided feature rows; right `rounded-[24px]` `--card` auth desk with `Masuk`/`Daftar` pill switch, Google pill button, and email form). On mobile (`< 1024px`), the auth desk renders first right under the compact header.
- **FORM**: Asymmetric Broadsheet (dealt lead #7, `seed:90e982a1cb3df603`).
- **FINISH**: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
