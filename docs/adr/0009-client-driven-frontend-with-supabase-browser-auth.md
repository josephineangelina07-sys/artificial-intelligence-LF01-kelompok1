# Use client-driven data fetching with Supabase browser auth

Frontend pages fetch `/api/v1/*` on the client through a React `AuthProvider` backed by `@supabase/supabase-js` browser sessions rather than Server Components with `@supabase/ssr` cookie auth.

## Considered Options

- **Hybrid SSR + `@supabase/ssr` cookie auth**: Better initial HTML/SEO for public `Story` pages, but adds cookie-sync middleware, complicates Next.js 16 `cacheComponents: true` dynamic boundaries, and risks double-recording `ReadingHistory` across SSR and client hydration.
- **Client-driven fetching with `AuthProvider` (chosen)**: Matches existing `frontend/src/lib/supabase.ts` (`localStorage` session), avoids `cacheComponents` server-auth friction, simplifies optimistic `Bookmark` updates and SSE `ChatThread` streaming, and enables rapid MVP delivery.

## Consequences

Public `Digest` and `Story` pages render a shell/skeleton on initial HTML before client fetch, so search-engine indexing of story text is deferred until a future SSR migration if SEO becomes a requirement.
