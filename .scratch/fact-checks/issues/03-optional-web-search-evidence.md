# 03: Optional web search evidence (Tavily)

**What to build:** Add web results to the evidence a **FactCheck** is judged against, through an injectable `WebSearcher` port with a Tavily adapter. Web search is switched on only when `TAVILY_API_KEY` is set. Fact-checks must keep working from the archive alone when the key is unset or the search fails. See spec: `../spec.md`.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] Write `docs/adr/0012-web-search-evidence-for-fact-checks.md`. It records that Tavily is called directly and not through OpenRouter `:online`, and why: retrieval stays a separate, testable step, and the strict-schema judge call keeps `require_parameters`. It also records that Story Chat stays archive-grounded per ADR-0007.
- [ ] A `WebSearcher` port with `search(query, { signal })` returning `{ title, url, snippet, siteName }[]`. `deps.webSearcher` is `null` when `TAVILY_API_KEY` is unset, and startup logs once that web search is disabled.
- [ ] The Tavily adapter checks the request and response shape against Tavily's current docs, uses a 15-second timeout, returns up to `FACT_CHECK_MAX_WEB_RESULTS` results (default 5), and caps snippets.
- [ ] One web query per fact-check, using the extracted claim. Web evidence is numbered after the archive evidence. A web URL that matches an archive **SourceArticle** URL is dropped in favour of the archive **Story**.
- [ ] A failing or timed-out web search is logged as `warn` and the check continues on the archive alone. It is not a `502`.
- [ ] Web evidence is saved as `{ kind: "WEB", title, url, siteName }`. The completion log adds `webEvidenceCount` and `webSearchUsed`.
- [ ] `TAVILY_API_KEY` and `FACT_CHECK_MAX_WEB_RESULTS` are documented in `backend/.env.example` and `deploy/.env.example`.
- [ ] HTTP tests with a fake `WebSearcher` cover:
  - mixed archive and web evidence, and their order
  - de-duplication against archive URLs
  - `webSearcher: null`
  - a searcher that throws, which degrades to archive only
  - web-only evidence still producing a cited verdict
- [ ] Tavily adapter tests with a stubbed `fetch` cover response mapping, a non-2xx response and the timeout.
- [ ] `npm run check` passes in `backend/`.
