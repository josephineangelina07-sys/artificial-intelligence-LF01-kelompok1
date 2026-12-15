# 02: Request and read a Custom Digest (happy path)

**What to build:** A signed-in **User** types a **Custom Topic** subject on a new "Topik Kustom" page, pays 5 **DailyQuota** units, watches the status move to ready, and reads the resulting **Custom Digest**'s **Story** cards. Guests see a sign-in prompt. See `.scratch/custom-digest/spec.md`.

**Blocked by:** 01

**Status:** done

- [x] `POST /api/v1/custom-digests` with `{ subject }` normalizes (trim, collapse whitespace) and validates 2–60 characters, returns 503 when no web search key is configured, reserves the configurable cost (default 5; developer accounts free) and returns `202` with the Custom Digest and updated quota
- [x] `GET /api/v1/custom-digests` lists the caller's Custom Digests newest first; `GET /api/v1/custom-digests/:id` returns one with its Stories when ready, 404 for anyone else
- [x] The background custom ingest searches only the 3 Publishers' domains over the 24 hours before the request, drops other domains, keeps at most 20 articles (configurable), and synthesizes at most 5 Stories (configurable) through a new synthesizer method for a free-text subject, with summary, Editorial Brief and perspective comparison
- [x] Status moves `REQUESTED` → `COLLECTING` → `SYNTHESISING` → `READY`
- [x] A request keeps the WIB date it was made; a repeat request for the same subject on the same day creates a second Custom Digest
- [x] An article already in the main Digest also appears in the Custom Digest
- [x] The Custom Topic cost is exposed alongside the FactCheck cost on the quota payload
- [x] Logs never contain the subject text
- [x] Frontend: "Topik Kustom" page with request box, cost and remaining quota, polled status, list and detail views reusing the Story card; Guest sign-in prompt; typed API client; pure lib tests for status labels and affordability

## Comments

- The Custom Topic cost is exposed on `GET /api/v1/custom-digests` (`quotaCost`, `available`, `quota`) rather than on `/users/me`, so the page needs one request.
- Basic failure handling (FAILED + refund for no articles, search or synthesis failure) landed here so a request can never hang in progress; ticket 03 adds the 409, the abandoned-lease sweep and their tests.
