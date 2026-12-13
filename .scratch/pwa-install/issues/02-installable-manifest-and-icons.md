# 02: Installable NewsBit: web app manifest and icons

**What to build:** Make newsbit.site installable. Chrome and Edge, on desktop and Android, show their own install button. One click installs NewsBit, which then opens in its own `standalone` window on today's **Digest**, labelled "NewsBit", with a sharp icon (maskable on Android) and a cream `#f5f0e6` title bar and splash screen. Browsing as a **Guest**, sign-in (including Google sign-in through the auth callback), **Bookmark**s and **ChatThread** keep working inside the installed window. This ticket has no service worker and no offline page (that is ticket 03). See spec: `../spec.md` (Implementation Decisions → Web app manifest, Icons).

**Blocked by:** 01 (Run the frontend unit tests locally and in CI)

**Status:** ready-for-agent

- [ ] The manifest content is defined in a pure, typed module in the frontend `lib` folder (Next.js `MetadataRoute.Manifest` shape) and served through the App Router manifest convention as `/manifest.webmanifest`. Every page links it automatically.
- [ ] The manifest values match the spec: `name` "NewsBit — Berita Hari Ini", `short_name` "NewsBit", the existing site description, `lang` "id", `start_url` "/", `scope` "/", `display` "standalone", and `theme_color` / `background_color` `#f5f0e6`.
- [ ] Icons, all made from the maintainer-supplied NewsBit app logo (512×512, solid `#f5f0e6` background, supplied 2026-12-13): a 192×192 (`any`) and a 512×512 (`any`) taken directly from it, and a 512×512 `maskable` icon with the tile scaled to about 85% on the same `#f5f0e6` background so the whole tile fits the central 80% safe zone. The Apple touch icon (180×180) is regenerated from the same logo. The browser-tab favicon (`favicon.ico` and the app `icon.png`) and the Open Graph image are unchanged.
- [ ] The root layout sets the theme color `#f5f0e6` through the Next.js viewport export.
- [ ] A `node:test` suite next to the manifest module checks: non-empty `name` and `short_name` (`short_name` at most 12 characters), `display` is `standalone`, `start_url` is inside `scope`, the 192 `any`, 512 `any` and 512 `maskable` icons are present and all `image/png`, both colors equal `#f5f0e6`, and `lang` is `id`. It runs under ticket 01's `npm test`.
- [ ] Manual checks against a production build (`npm run build && npm run start`), with results recorded under `## Comments`:
  - [ ] Chrome DevTools → Application → Manifest shows no errors or warnings, and every icon, including the maskable preview, renders correctly.
  - [ ] Chrome desktop shows the install button in the address bar. Installing opens a standalone window on `/`.
  - [ ] Google sign-in started inside the installed window completes and returns to the app window.
  - [ ] Lighthouse reports the page as installable.
- [ ] `npm run check` and `npm test` in `frontend/` pass.

## Comments

**2026-12-13, implementation.**

- The manifest lives in a pure module in the frontend `lib` folder (`appManifest`). That module also now holds the shared site title and description, which the root layout imports. The App Router `manifest.ts` route returns it as `/manifest.webmanifest`. The root layout exports `viewport.themeColor` `#f5f0e6`.
- Icons are generated from the maintainer-supplied logo with sharp into `public/icons/` (`icon-192.png`, `icon-512.png`, and `icon-maskable-512.png` with the tile at 85%, about 436px, centred on `#f5f0e6`). `app/apple-icon.png` is regenerated at 180×180 from the same logo. The favicon and `app/icon.png` are unchanged.
- A `node:test` suite (6 tests) sits next to the manifest module. `npm test` runs 52 of 52, and `npm run check` passes. The build lists `○ /manifest.webmanifest`.
- Checked with curl on a production build: `/manifest.webmanifest` returns 200, `application/manifest+json`, with every expected value. The home page HTML has `<link rel="manifest">`, `<meta name="theme-color" content="#f5f0e6">` and the 180×180 apple-touch-icon. All three icons return 200 `image/png`.

Pending manual checks (browser only):
- [ ] DevTools → Application → Manifest: no errors, and icons and the maskable preview look right.
- [ ] Chrome desktop shows the install button. Installing opens a standalone window on `/`.
- [ ] Google sign-in inside the installed window returns to the app window.
- [ ] Lighthouse reports installable.

**2026-12-13, production fix.** On newsbit.site the manifest loaded but `/icons/*.png`, `/sw.js` and `/logo.png` returned 404, so Chrome showed no install button. The cause: the frontend Dockerfile's runtime stage never copied `public/` (Next.js standalone output leaves it out). The `COPY ... /app/public ./public` line is now active. Docker wasn't running locally, so the image was not rebuilt here. Verify after the next deploy.
