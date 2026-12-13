# 03: Branded offline page through a minimal service worker

**What to build:** When a reader opens or moves between NewsBit pages with no connection, in the installed app or on the website, they see a NewsBit page in Indonesian ("Kamu sedang offline" / "Periksa koneksi internet, lalu coba lagi.") with a "Coba lagi" button that reloads, not the browser's generic error page. A minimal service worker, registered only in production builds, pre-caches just the `/offline` page and serves it only when a page navigation fails on the network. It caches nothing else and never intercepts `/api/*` (including **ChatThread** streaming and **DailyQuota**), `/_next/*` or cross-origin requests, so every **Digest**, **Story** and piece of per-**User** data always comes live from the network. See spec: `../spec.md` (Implementation Decisions → Service worker, Offline page).

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] A static `/offline` route: logo, the heading "Kamu sedang offline", the text "Periksa koneksi internet, lalu coba lagi." and a "Coba lagi" button that reloads the current page. It uses the existing design tokens, fetches no data, depends on no auth state, leaves out the top navigation, and sets `robots: noindex`.
- [ ] A plain-JavaScript service worker served from the site root with scope `/`:
  - [ ] **Install:** pre-caches `/offline` (and anything it strictly needs to render) in one versioned cache, then calls `skipWaiting()`.
  - [ ] **Activate:** deletes caches that don't match the current version name, then calls `clients.claim()`.
  - [ ] **Fetch:** only for `request.mode === "navigate"`, tries the network first and returns the cached `/offline` page only if the network request throws. It never stores what the network returns, and calls `respondWith` for nothing else.
- [ ] A small client component mounted once in the root layout registers the worker after page load, only when the browser supports service workers and only in production builds. `next dev` registers nothing.
- [ ] Confirm that the service worker file is served with no long-lived cache headers, both by Next.js and through the production Caddy setup (ADR-0011), so updates reach readers on their next page load. Note the finding under `## Comments`.
- [ ] Manual checks against a production build (`npm run build && npm run start`), with results recorded under `## Comments`:
  - [ ] DevTools → Application → Service workers shows the worker activated with scope `/`. Cache Storage holds only the offline page entry.
  - [ ] With network throttling set to "Offline", navigating to any page shows `/offline`. Going back online and pressing "Coba lagi" loads the page.
  - [ ] A **ChatThread** reply still streams word by word with the worker active. `/api/*` requests are not served by the service worker.
  - [ ] `npm run dev` registers no service worker.
  - [ ] Firefox desktop loads the site with no console errors.
- [ ] `npm run check` in `frontend/` passes.

## Comments

**2026-12-13, implementation (agent).**

Files: `frontend/public/sw.js`, `frontend/src/app/offline/page.tsx`, `frontend/src/components/offline/OfflineNotice.tsx`, `frontend/src/components/offline/offlineLogo.ts`, `frontend/src/components/pwa/ServiceWorkerRegistrar.tsx`, `frontend/src/app/layout.tsx` (mounts the registrar).

Design notes:
- The worker never serves `/_next/*`, so the cached `/offline` HTML can't count on its CSS, JS or font chunks. The page is self-contained: an inline `<style>` (design tokens as `var(--token, #hex)` fallbacks, font stacks falling back to Georgia / system-ui / ui-monospace), the logo inlined as a 160px WebP data URI (~3 KB), and "Coba lagi" wired by a tiny inline script (`location.reload()` through event delegation on `document`), so it works without React hydration. If the chunks do load from the HTTP cache, hydration doesn't break the button.
- AuthProvider: the HTML is fully prerendered (static `○ /offline`), so the page shows before any JS runs. Without JS, AuthProvider never runs. With JS, it only reads the Supabase session and its failures are caught. The page reads no auth state and has no TopNav or AppShell, so it doesn't hang or show auth UI.
- Because the page doesn't rely on hashed chunk URLs, a cached copy from an older deploy still renders correctly. Any change to `sw.js` reinstalls the worker and refreshes the cached copy.

Verified locally (`npm run build && npm run start`, curl):
- `npm run check` passes (lint, typecheck, 46 unit tests, build). `/offline` builds as static (`○`).
- `GET /offline` → 200 with `<meta name="robots" content="noindex, nofollow"/>`, "Kamu sedang offline", "Periksa koneksi internet, lalu coba lagi.", the "Coba lagi" button, the inline style, the retry script and the data-URI logo. No nav markup.
- `GET /sw.js` → 200, `Content-Type: application/javascript; charset=UTF-8`, `Cache-Control: public, max-age=0` (Next's default for `public/`), body identical to the source file.
- The registrar's client chunk (`navigator.serviceWorker.register("/sw.js",{scope:"/"})`) is referenced from the `/` and `/offline` HTML. In the production chunk, the `NODE_ENV` guard has been compiled away. In `next dev` it becomes an early return.

Cache headers: `deploy/Caddyfile` is only `reverse_proxy frontend:3005` (no `header` or `encode` directives), so Caddy passes Next's `Cache-Control: public, max-age=0` through unchanged and doesn't cache responses itself. Browsers also skip the HTTP cache for worker script update checks by default (`updateViaCache: "imports"`). No `next.config.ts` header override needed.

Pending manual checks (browser only, not done by the agent):
- [ ] DevTools → Application → Service workers: activated, scope `/`. Cache Storage holds only `newsbit-offline-v1` with the `/offline` entry.
- [ ] Throttling "Offline" + navigate to any page → offline page (check its styling and logo look right with no network). Back online + "Coba lagi" → the page loads.
- [ ] ChatThread reply streams word by word with the worker active. Network panel shows `/api/*` not served by the service worker.
- [ ] `npm run dev` registers no service worker.
- [ ] Firefox desktop: no console errors.
