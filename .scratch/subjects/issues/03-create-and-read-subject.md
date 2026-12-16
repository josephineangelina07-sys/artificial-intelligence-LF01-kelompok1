# 03: Create and read a Subject (happy path)

**What to build:** A signed-in **User** posts a keyword, pays the Subject cost from **DailyQuota**, and a background job collects and synthesizes **Story** items into a shared **Subject** that anyone can read. An existing Subject is reused at no cost. Backend only. See `.scratch/subjects/spec.md`.

**Blocked by:** 01, 02

**Status:** ready-for-agent

- [ ] `POST /api/v1/subjects` with `{ keyword }` (auth required) returns 503 when web search or the LLM is not configured, 400 on validation errors, and runs the keyword guard
- [ ] A guard refusal returns `422` with a plain message, charges nothing and creates no Subject
- [ ] An exact-key or canonical-title match returns `200` with the existing Subject and charges nothing
- [ ] Otherwise the configurable cost (default 2; `UNLIMITED_QUOTA_EMAILS` accounts free) is reserved through the existing DailyQuota module and the route returns `202` with the new Subject and updated quota; insufficient quota follows the existing 402/429 convention
- [ ] Collection and synthesis are shared with the Custom Digest pipeline behind a module parameterized by owner: Tavily search limited to the 3 Publishers' domains, other domains dropped, 48-hour window, at most 20 articles and 5 Stories (all configurable), summary, Editorial Brief and perspective comparison; Custom Digest tests stay green
- [ ] Status moves `REQUESTED` → `COLLECTING` → `SYNTHESISING` → `READY`, and last collected time is set
- [ ] `GET /api/v1/subjects/:id` (public) returns the Subject, its status, last updated time and Stories in the Digest card shape, most recently updated first up to a configurable limit; the creator is never exposed
- [ ] Basic failure handling (FAILED + refund on search or synthesis error) so a job can never hang in progress
- [ ] Structured logs for creation, refusal and failure never contain the keyword
