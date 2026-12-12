# 05: URL input with an SSRF-hardened fetcher (later)

**What to build:** Let a **User** submit a public `https` URL instead of text. The backend fetches the page with a new SSRF-hardened fetcher, extracts its text with Readability, and runs the normal fact-check on that text. This is deferred from v1 by decision on 2026-12-12. See spec: `../spec.md`.

**Blocked by:** 01, 04

**Status:** needs-triage

- [ ] `POST /api/v1/fact-checks` accepts exactly one of `{ text }` or `{ url }`. A nullable `FactCheck.inputUrl` column is added in a migration (run the `migration-checker` agent on it).
- [ ] A new fetcher, separate from the publisher-allowlisted `fetchAllowedHttpsText`, applies these rules:
  - https only, default port only, no credentials
  - DNS is resolved and loopback, private, link-local, CGNAT and metadata addresses (IPv4 and IPv6) are rejected, and the connection is pinned to the checked IP
  - the same checks run on every redirect hop, with at most 3 redirects
  - a 10-second timeout and a 2 MB body cap
  - `text/html` only
- [ ] When the fetch, extraction or text-length check fails, the response is `422 EXTERNAL_FETCH_FAILED`, the quota unit is refunded, and the UI suggests pasting the text instead. Pages known not to extract, such as TikTok, Instagram and X, fail fast with the same code.
- [ ] Frontend: a Text/URL toggle on `/fact-checks`, and the URL is shown on the result and detail pages.
- [ ] Tests:
  - unit tests for the address classifier, including IPv4-mapped IPv6 and decimal or octal IP forms
  - HTTP tests with a fake fetcher for the `422` path and the refund
  - an adapter test showing that a redirect to a private IP is blocked
- [ ] `npm run check` passes in `backend/` and `frontend/`.
