# 01: A Story is never confirmed by its own Publisher

**What to build:** Today a **FactCheck** only drops the **Story**'s exact **SourceArticle** URLs, so a Detik **Story** can be "confirmed" by other Detik pages. After this ticket, no site belonging to any **Publisher** covering the **Story** can appear as evidence. A site is judged by its registrable domain, so `news.detik.com` and `finance.detik.com` are both `detik.com`. The web search is asked to exclude those domains, and the results are filtered again in case it doesn't. The verdict model is unchanged here: this is a small fix that ticket 02 builds on. See spec: `../spec.md` (Implementation Decisions: domain flow, steps 2–3; Interfaces).

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] A registrable-domain helper built on `tldts` (added as a direct backend dependency) handles `co.id`, `go.id`, `ac.id` and `or.id`. Unparseable or IP hosts fall back to the lower-cased hostname.
- [ ] `WebSearcher.search` accepts optional `includeDomains` and `excludeDomains`. The Tavily adapter sends them as `include_domains` / `exclude_domains` only when they are non-empty.
- [ ] A run passes the registrable domains of every **SourceArticle** linked to the **Story** as `excludeDomains`.
- [ ] Results whose registrable domain matches one of those Publisher sites are dropped before judging, and the count is included in the existing dropped-own-source count and log.
- [ ] HTTP seam tests (existing Story FactCheck suite):
  - another page on the same Publisher's domain, or on a subdomain of it, is never cited
  - the fake web searcher received the expected `excludeDomains`
  - a Story with only own-Publisher results comes back unverified with no evidence
- [ ] Adapter test: the Tavily request body includes the domain filters when given, and leaves them out otherwise.
- [ ] `npm run check` passes in `backend/`.
