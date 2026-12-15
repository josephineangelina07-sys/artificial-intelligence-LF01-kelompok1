# 03: Failures, refunds and one check at a time

**What to build:** A check can never hang or charge for nothing. See `.scratch/custom-fact-check/spec.md` and ADR-0016.

**Blocked by:** 02

**Status:** ready-for-agent

- [ ] A page that cannot be read or has too little text ends `FAILED` with a distinct reason, refunded, with a message that points to text mode
- [ ] A pipeline or provider failure ends `FAILED` and refunded; an expired lease is swept and refunded
- [ ] A second `POST` while one is in progress returns 409 and is not charged; exhausted quota returns 429 and is not charged
- [ ] HTTP-level tests for each case
