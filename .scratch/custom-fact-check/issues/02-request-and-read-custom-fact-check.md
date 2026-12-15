# 02: Request and read a Custom FactCheck (happy path)

**What to build:** A signed-in **User** submits a URL or text, pays, and reads the result. See `.scratch/custom-fact-check/spec.md` and ADR-0016.

**Blocked by:** 01

**Status:** done

- [x] `POST /api/v1/fact-checks` with `{ kind: "URL", url }` or `{ kind: "TEXT", text }` validates, returns 503 when search is not configured, reserves the cost (developer accounts free) and returns `202` with the item and updated quota
- [x] `GET /api/v1/fact-checks` lists the caller's items newest first with `quota`, `quotaCost`, `available`; `GET /api/v1/fact-checks/:id` returns one, 404 for anyone else
- [x] The background run extracts the page (URL mode), runs `runFactCheckPipeline` with the page's own domain excluded, and stores the result
- [x] Logs never contain the URL, text or extracted text
- [x] HTTP-level tests with fake extractor, searcher and LLM: auth, validation, URL and text happy paths, own domain excluded, owner-only 404, unlimited quota

## Notes from the ticket 01 migration review

- Wire `PageExtractor` into `app.ts` here (`pageExtractor` dep, `null` switches it off, unset reads `TAVILY_API_KEY`).
- The service layer must keep `sourceUrl` set for `URL` and null for `TEXT` (the database does not check it).
- The history list must use an explicit `select` that leaves out `inputText`; never expose `inputText`, `sourceUrl`, `unitsCharged` or `refunded` outside the owner's own reads.

## Comments

- `sourceUrl` stores the URL as typed (trimmed), not the comparison form, because the page's own domain is excluded from the evidence and that needs a real URL. `dateWib` was added to the model (as on Custom Digest) so a refund goes back to the day the units were reserved.
- The 409 (one in progress, backed by the partial unique index), the abandoned-lease sweep and the refund on a failed create already landed here with the route; ticket 03 adds the failure paths and their tests.
- `GET /api/v1/fact-checks` also returns `maxTextChars` and `urlAvailable` so the page can show the text limit and switch URL mode off when extraction is unavailable.
