# Installable NewsBit (PWA)

Status: ready-for-agent

> Decisions settled with the maintainer on 2026-12-13:
> - **Goal:** Chromium browsers (Chrome, Edge) show their own install button in the address bar for newsbit.site. Firefox desktop (no install support) and Safari (manual "Add to Dock" / "Add to Home Screen") are accepted as they are.
> - **Offline:** a minimal service worker that only shows a branded offline page when a page load fails. It caches nothing else.
> - **Window style:** `standalone` (no browser address bar or back button).
> - **No in-page install button**, no in-app back button and no offline reading in this spec. Each is a possible follow-up.
> - **Domain docs:** installability is a delivery concern, so there is no glossary term and no ADR.

## Problem Statement

Readers who check NewsBit every day have to open a browser, find the tab or type the address, and read inside the browser's interface. NewsBit is built around a daily habit: a **Digest** they can take in within 15 seconds. But nothing invites a reader to keep NewsBit on their home screen, taskbar or dock. Chrome and Edge show an install button in the address bar only for sites that declare themselves installable, and newsbit.site doesn't: it has no web app manifest, no 512px icon and no service worker. The browser treats it as an ordinary website.

## Solution

newsbit.site becomes an installable web app. In Chrome and Edge, on desktop and Android, the browser shows its own install button (in the address bar, or in the menu on Android). One click installs NewsBit, which then:

- has its own icon on the home screen, taskbar, dock or start menu, with the name "NewsBit";
- opens in its own window, with no address bar, on today's **Digest**;
- uses NewsBit's cream paper color for the title bar and splash screen;
- keeps working exactly like the website: browsing as a **Guest**, signing in (including Google sign-in), **Bookmark**s, **ChatThread** streaming and **DailyQuota** all behave the same;
- shows a branded Indonesian "Kamu sedang offline" page with a "Coba lagi" button when there's no connection, instead of the browser's generic error page.

## User Stories

1. As a **Guest** on Chrome desktop, I want an install button in the address bar, so that I can add NewsBit to my computer in one click.
2. As a **Guest** on Edge desktop, I want the same install button, so that installing doesn't depend on which Chromium browser I use.
3. As a **Guest** on Chrome for Android, I want an "Install app" option in the browser menu (or the install banner), so that NewsBit gets a home screen icon.
4. As a reader who installed NewsBit, I want it to open in its own window without browser chrome, so that it feels like a native news app.
5. As a reader who installed NewsBit, I want it to open on today's **Digest**, so that my daily habit starts in the right place.
6. As a reader on Android, I want a properly shaped icon (circle, squircle and so on, depending on my launcher), so that NewsBit doesn't look like a cropped or boxed-in logo among my other apps.
7. As a reader on desktop, I want a sharp, high-resolution icon in my taskbar, dock and start menu, so that NewsBit looks polished.
8. As a reader, I want the app name to appear as "NewsBit" under the icon, so that the label isn't cut off.
9. As a reader, I want the app's title bar and splash screen to use NewsBit's cream paper color, so that launching it looks seamless rather than flashing white or a mismatched color.
10. As an installed-app **User**, I want Google sign-in to finish and return me to the app, so that signing in works the same as on the website.
11. As an installed-app **User**, I want email/password sign-in and password reset links to keep working, so that no sign-in method breaks when I install.
12. As an installed-app **User**, I want **ChatThread** replies to keep streaming word by word, so that installing doesn't break chat.
13. As an installed-app **User**, I want my **DailyQuota**, **Bookmark**s and **ReadingHistory** to always reflect the live server state, so that I never see someone else's or stale personal data from a cache.
14. As an installed-app reader, I want each **Digest** and **Story** to load fresh from the network, so that I never read yesterday's news thinking it's today's.
15. As an installed-app reader with no connection, I want a NewsBit page saying "Kamu sedang offline" instead of the browser's error page, so that the app doesn't look broken.
16. As an installed-app reader who has just regained connection, I want a "Coba lagi" button on the offline page, so that I can reload without hunting for a reload control (there is no address bar in standalone mode).
17. As a website reader who never installs, I want the site to behave exactly as before, so that the change costs me nothing.
18. As a reader whose connection drops while on the website (not installed), I want the same branded offline page on page loads, so that the experience is consistent.
19. As a reader, I want new versions of NewsBit to reach me without uninstalling or clearing data, so that updates are invisible.
20. As a developer running `next dev`, I want no service worker registered, so that hot reload never fights a cached worker and my changes always show.
21. As a developer, I want the manifest content checked by automated tests against Chromium's install requirements, so that a future edit can't silently remove the install button.
22. As a maintainer, I want the service worker to never intercept `/api/*` or `/_next/*` requests, so that it can never break chat streaming, auth or static assets.
23. As a reader on Firefox desktop, I want the site to work exactly as before, with no errors or broken prompts, even though Firefox can't install it.
24. As a reader on Safari (iPhone or Mac), I want "Add to Home Screen" / "Add to Dock" to use NewsBit's proper icon and name, so that installing by hand still looks right.
25. As a reader sharing a NewsBit link, I want existing social previews (Open Graph image, title, description) to stay unchanged, so that this feature has no side effects on sharing.

## Implementation Decisions

**Web app manifest**

- The manifest is served through the Next.js App Router metadata convention for manifests (the route that produces `/manifest.webmanifest` and links it automatically from every page), not as a hand-written static file.
- The manifest content is defined in a pure module under the frontend's `lib` folder and exported as a typed object (the Next.js `MetadataRoute.Manifest` shape). The App Router manifest route just returns it. This module is the test seam.
- Manifest values:
  - `name`: "NewsBit — Berita Hari Ini" (the same title as the root layout's site title)
  - `short_name`: "NewsBit"
  - `description`: the existing site description ("Rangkuman berita Indonesia dari berbagai sumber, bisa dipahami dalam 15 detik.")
  - `lang`: "id"
  - `start_url`: "/" (today's **Digest**)
  - `scope`: "/" (so the OAuth callback and password reset routes stay inside the app window)
  - `display`: "standalone"
  - `theme_color` and `background_color`: `#f5f0e6` (the `--paper` design token). The accent color was rejected as too loud for a title bar.
  - `icons`: 192×192 (`purpose: any`), 512×512 (`purpose: any`) and 512×512 (`purpose: maskable`).
- The root layout's metadata also sets the theme color through the Next.js viewport export, so browsers color the window chrome before the manifest loads.

**Icons**

- Source: a dedicated NewsBit app logo supplied by the maintainer on 2026-12-13 (512×512, a paper-tile illustration on a solid `#f5f0e6` background). It replaces the earlier plan to scale up the 500×500 site logo.
- The manifest's 192×192 and 512×512 `any` icons come straight from it.
- The 512×512 `maskable` icon has the tile scaled to about 85% on the same `#f5f0e6` background. At full size the tile's rounded corners poke slightly outside the 80% safe circle.
- The Apple touch icon (180×180, used by Safari's "Add to Home Screen") is regenerated from the same logo, so installed icons match on every platform.
- The browser-tab favicon and the Open Graph image are unchanged.

**Service worker**

- A single plain-JavaScript service worker is served from the site root with scope `/`. It is a static file, not bundled.
- **Install:** it pre-caches only the `/offline` page (plus anything that page strictly needs to render, if anything) in one versioned cache, then calls `skipWaiting()`.
- **Activate:** it deletes any cache that doesn't match the current version name, then calls `clients.claim()`.
- **Fetch:** it handles only navigation requests (`request.mode === "navigate"`). For those it tries the network first and returns the cached `/offline` page only if the network request throws. It never stores what the network returns.
- It never calls `respondWith` for any other request: `/api/*` (including **ChatThread** SSE streaming and **DailyQuota** calls), `/_next/*` assets, images, fonts and cross-origin requests (Supabase auth) all go straight to the network as if no worker existed.
- **Registration:** a small client component, mounted once in the root layout, registers the worker after page load, and only when the browser supports service workers and the build is a production build. It does nothing in `next dev`.
- Because nothing except the offline page is cached, taking over immediately can't serve stale content. An update reaches readers on their next page load.

**Offline page**

- A new static route, `/offline`, in Indonesian. It shows the NewsBit logo, the heading "Kamu sedang offline", the text "Periksa koneksi internet, lalu coba lagi." and a "Coba lagi" button that reloads the current page.
- It fetches no data and depends on no auth state, so it renders from the service worker cache with no network.
- It follows the existing design tokens (paper background, ink text, accent for the button) and doesn't use the top navigation, which would trigger network-dependent auth UI.
- It's excluded from search indexing (`robots: noindex`).

**Infrastructure**

- No backend, Prisma or Compose changes. The production deployment (ADR-0011) already serves the site over HTTPS through Caddy, which installation requires.
- The service worker file must not be cached for long by browsers or Caddy, or updates would stall. The default Next.js headers for `public/` files (`max-age=0`) already satisfy this. The implementer should confirm Caddy doesn't override them.

## Testing Decisions

**What a good test is here:** it asserts what the browser sees (the manifest's values against Chromium's install requirements), not how the module builds them. A test should fail only if a change would remove the install button or degrade how the installed app looks.

**Seam 1: the manifest module (automated).**

- A `node:test` + `node:assert/strict` suite next to the manifest module, following the prior art in the frontend's `lib` tests (for example the storyCard and storyBrief tests), checks that:
  - `name` and `short_name` are present and non-empty, and `short_name` is at most 12 characters (so launchers don't cut it off);
  - `display` is `standalone`;
  - `start_url` is inside `scope`;
  - the icons include a 192×192 icon and a 512×512 icon with `purpose` `any` (or no purpose), plus a 512×512 icon with `purpose` `maskable`, and every icon has a `type` of `image/png`;
  - `theme_color` and `background_color` equal the paper token `#f5f0e6`;
  - `lang` is `id`.
- The suite runs with Node's built-in test runner, the same way the existing frontend `lib` tests run.

**Service worker and installed behavior (manual checklist, no automated test).** A browser test harness such as Playwright was rejected as too heavy for about 30 lines of worker logic. Before merge, the implementer checks the following against a production build (`npm run build && npm run start`) and records the results under `## Comments` in this spec:

1. Chrome DevTools → Application → Manifest shows no errors or warnings, with every icon (including the maskable preview) rendering correctly.
2. Chrome desktop shows the install button in the address bar. Installing opens a standalone window on `/`.
3. DevTools → Application → Service workers shows the worker activated with scope `/`. Cache Storage holds only the offline page entry.
4. Network throttling set to "Offline", then navigating to any page, shows `/offline`. Going back online and pressing "Coba lagi" loads the page.
5. A **ChatThread** reply still streams word by word with the worker active. The Network panel shows `/api/*` requests not served by the service worker.
6. Google sign-in started inside the installed window completes and returns into the app window.
7. `npm run dev` registers no service worker.
8. Firefox desktop loads the site with no console errors.
9. Lighthouse in Chrome DevTools reports the page as installable.

`npm run check` in `frontend/` must still pass.

## Out of Scope

- An in-page "Install NewsBit" button or banner (Chromium's `beforeinstallprompt` event), and written install instructions for Safari users.
- An in-app back button for the standalone window. Navigation relies on the existing top navigation links and the operating system's back gesture.
- Offline reading: caching **Digest**, **Story** or any API data, background sync, or stale-while-revalidate.
- Push notifications (for example, "today's **Digest** is ready").
- Manifest extras: `shortcuts`, `screenshots` (the richer install dialog), `share_target`, protocol handlers, and window controls overlay.
- Publishing to app stores (Trusted Web Activity for Play Store, and similar).
- A dark-mode theme color.
- Any backend or database change.

## Further Notes

- Browser support at the time of writing: Chromium browsers (Chrome, Edge, Samsung Internet, Opera, Brave) on desktop and Android show an install button. Firefox desktop has no install feature. Safari installs only by hand ("Add to Dock" on macOS Sonoma or later; Share → "Add to Home Screen" on iOS), using the Apple touch icon and page title rather than every manifest field.
- Chrome no longer requires a service worker with a fetch handler before it shows the install button. The worker here exists for the offline experience, not to meet that requirement. If it's ever removed, the install button stays.
- This is the foundation for the follow-ups listed in Out of Scope. Offline reading in particular would mean revisiting the decision that the worker caches nothing, together with the per-**User** data concerns behind it (**DailyQuota**, **Bookmark**s, **ReadingHistory**).
