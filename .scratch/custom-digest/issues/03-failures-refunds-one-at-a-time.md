# 03: Failures, refunds and one request at a time

**What to build:** A **User** never pays for a **Custom Digest** that produced nothing, and can't be charged twice by double-clicking. See `.scratch/custom-digest/spec.md`.

**Blocked by:** 02

**Status:** ready-for-agent

- [ ] Zero usable articles → `FAILED` with reason "no articles", units refunded once
- [ ] Search failure or synthesis failure → `FAILED` with a reason, units refunded once
- [ ] A refund lands on the request's WIB date even if processing ends after midnight
- [ ] While the User has a Custom Digest in progress, a new request returns 409 and charges nothing
- [ ] A request abandoned by a process restart is failed and refunded after a lease timeout (IngestRun / FactCheck lease pattern)
- [ ] Frontend shows the failure reason and that units were refunded; the request button is disabled with an explanation when units are insufficient or a request is in progress
