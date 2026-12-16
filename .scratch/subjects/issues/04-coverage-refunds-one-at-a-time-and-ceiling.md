# 04: Minimum coverage, refunds, one job at a time, retry and the global ceiling

**What to build:** The cost-control and failure rules around Subject jobs, so a User never pays for nothing and one busy day cannot overspend. See `.scratch/subjects/spec.md` ("Quota and cost control").

**Blocked by:** 03

**Status:** ready-for-agent

- [ ] Fewer than 3 usable articles, or fewer than 2 distinct Publishers, ends in `FAILED` with reason "not enough coverage", refunds once and creates no Story (tests: 2 articles; 3 articles from one Publisher)
- [ ] Only one job runs per Subject, enforced with a lease; a double request while a job runs creates one job and charges once
- [ ] An abandoned lease is swept: the job is marked `FAILED` and refunded exactly once
- [ ] `POST /api/v1/subjects/:id/retry` (auth required) starts a new job on a `FAILED` Subject with the same quota rules; it is refused on any other status
- [ ] A global daily ceiling (configurable) counts jobs per WIB day, creations and refreshes together; when reached, creation is refused without charge, and reads are unaffected
- [ ] Structured logs for refund and ceiling refusals never contain the keyword
