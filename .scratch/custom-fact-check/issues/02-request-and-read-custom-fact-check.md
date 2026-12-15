# 02: Request and read a Custom FactCheck (happy path)

**What to build:** A signed-in **User** submits a URL or text, pays, and reads the result. See `.scratch/custom-fact-check/spec.md` and ADR-0016.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] `POST /api/v1/fact-checks` with `{ kind: "URL", url }` or `{ kind: "TEXT", text }` validates, returns 503 when search is not configured, reserves the cost (developer accounts free) and returns `202` with the item and updated quota
- [ ] `GET /api/v1/fact-checks` lists the caller's items newest first with `quota`, `quotaCost`, `available`; `GET /api/v1/fact-checks/:id` returns one, 404 for anyone else
- [ ] The background run extracts the page (URL mode), runs `runFactCheckPipeline` with the page's own domain excluded, and stores the result
- [ ] Logs never contain the URL, text or extracted text
- [ ] HTTP-level tests with fake extractor, searcher and LLM: auth, validation, URL and text happy paths, own domain excluded, owner-only 404, unlimited quota

## Notes from the ticket 01 migration review

- Wire `PageExtractor` into `app.ts` here (`pageExtractor` dep, `null` switches it off, unset reads `TAVILY_API_KEY`).
- The service layer must keep `sourceUrl` set for `URL` and null for `TEXT` (the database does not check it).
- The history list must use an explicit `select` that leaves out `inputText`; never expose `inputText`, `sourceUrl`, `unitsCharged` or `refunded` outside the owner's own reads.
