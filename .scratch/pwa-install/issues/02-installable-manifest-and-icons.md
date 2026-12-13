# 02: Installable NewsBit: web app manifest and icons

**What to build:** Make newsbit.site installable. Chrome and Edge, on desktop and Android, show their own install button. One click installs NewsBit, which then opens in its own `standalone` window on today's **Digest**, labelled "NewsBit", with a sharp icon (maskable on Android) and a cream `#f5f0e6` title bar and splash screen. Browsing as a **Guest**, sign-in (including Google sign-in through the auth callback), **Bookmark**s and **ChatThread** keep working inside the installed window. This ticket has no service worker and no offline page (that is ticket 03). See spec: `../spec.md` (Implementation Decisions → Web app manifest, Icons).

**Blocked by:** 01 (Run the frontend unit tests locally and in CI)

**Status:** ready-for-agent

- [ ] The manifest content is defined in a pure, typed module in the frontend `lib` folder (Next.js `MetadataRoute.Manifest` shape) and served through the App Router manifest convention as `/manifest.webmanifest`. Every page links it automatically.
- [ ] The manifest values match the spec: `name` "NewsBit — Berita Hari Ini", `short_name` "NewsBit", the existing site description, `lang` "id", `start_url` "/", `scope` "/", `display` "standalone", and `theme_color` / `background_color` `#f5f0e6`.
- [ ] Icons: the existing 192×192 (`any`), a new 512×512 (`any`) and a new 512×512 `maskable` icon with the logo inside the central 80% safe zone on a solid `#f5f0e6` background. They are made from the existing 500×500 logo scaled up to 512 (the maintainer confirmed on 2026-12-13 that this is good enough). The favicon, Apple touch icon and Open Graph image are unchanged.
- [ ] The root layout sets the theme color `#f5f0e6` through the Next.js viewport export.
- [ ] A `node:test` suite next to the manifest module checks: non-empty `name` and `short_name` (`short_name` at most 12 characters), `display` is `standalone`, `start_url` is inside `scope`, the 192 `any`, 512 `any` and 512 `maskable` icons are present and all `image/png`, both colors equal `#f5f0e6`, and `lang` is `id`. It runs under ticket 01's `npm test`.
- [ ] Manual checks against a production build (`npm run build && npm run start`), with results recorded under `## Comments`:
  - [ ] Chrome DevTools → Application → Manifest shows no errors or warnings, and every icon, including the maskable preview, renders correctly.
  - [ ] Chrome desktop shows the install button in the address bar. Installing opens a standalone window on `/`.
  - [ ] Google sign-in started inside the installed window completes and returns to the app window.
  - [ ] Lighthouse reports the page as installable.
- [ ] `npm run check` and `npm test` in `frontend/` pass.
