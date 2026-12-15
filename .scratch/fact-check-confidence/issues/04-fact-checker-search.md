# 04: A second search on fact-checker sites

**What to build:** Fact-checker articles often rank low in a general search, so an existing debunk can be missed. Each **FactCheck** run now also searches only the Tier 1 fact-checker domains from the **Source Tier** list, alongside the general search, and merges the results. Readers see Cek Fakta articles as evidence when they exist. It costs one extra Tavily credit per run, and the **User** still spends only one **DailyQuota** unit. See spec: `../spec.md` (domain flow, steps 2–3).

**Blocked by:** 01 (A Story is never confirmed by its own Publisher), 02 (Assessment and Confidence replace the verdict everywhere)

**Status:** ready-for-agent

- [ ] Each run makes two searches in parallel with the same query:
  - a general search with the Publisher sites excluded
  - a search with `includeDomains` set to the fact-checker domains
- [ ] Results are merged and de-duplicated by normalised URL. Fact-checker results are kept first when the 12-site cap applies. The Publisher-site safety filter still applies to both.
- [ ] If the fact-checker search fails or returns nothing, the run continues with the general results alone and logs a warning. If the general search fails, the run fails and refunds quota, as today.
- [ ] The run log records the result count from each search.
- [ ] HTTP seam tests:
  - two searches with the expected domain filters
  - a fact-checker result that appears only in the second search is labelled, counted and returned with `isFactChecker`
  - de-duplication across the two searches
  - a failed fact-checker search still completes
- [ ] `npm run check` passes in `backend/`.
