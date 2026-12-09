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
- **Constraints**: Strictly inherit `DESIGN.md` tokens (`--paper`, `--card`, `--ink`, `--ink-soft`, `--accent`, `--line`, `--line-strong`, `Fraunces`, `IBM Plex Sans`, `IBM Plex Mono`). All UI copy in Bahasa Indonesia. No gradients, no photos, no emojis, no eyebrow kickers, no nested cards, no hard offset shadows. Touch targets >= 44px.

## Direction contract

- **THESIS**: Treat authentication as an editorial broadsheet reading desk rather than a generic centered SaaS login box — pairing a calm guest-first colophon with a focused single-accent auth desk.
- **OWN-WORLD**: Warm newsprint `--paper` (`#F5F0E6`) canvas with `--card` (`#FBF8F1`) surface, 1px `--line` (`#E3DAC8`) hairlines, `Fraunces` headlines, `IBM Plex Sans` body/controls, `IBM Plex Mono` source metadata, single terracotta `--accent` (`#A8452B`) for primary submit actions, and a neutral bordered Google button.
- **STORY**: Visitors immediately understand that reading news stays free without an account, see where they will return (`?next=`), and complete Google OAuth, email/password sign-in/sign-up, or magic link in one focused view.
- **FIRST VIEWPORT**: Slim standalone top bar (`NewsBit` + `← Kembali ke Beranda`), followed on desktop (`>= 1024px`) by a `38% / 62%` Asymmetric Broadsheet split (left colophon with headline, contextual `?next=` note, and 3 hairline-divided feature rows; right `--card` auth desk with `Masuk`/`Daftar` switch, Google button, and email form). On mobile (`< 1024px`), the auth desk renders first right under the compact header.
- **FORM**: Asymmetric Broadsheet (dealt lead #7, `seed:90e982a1cb3df603`).
- **FINISH**: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
