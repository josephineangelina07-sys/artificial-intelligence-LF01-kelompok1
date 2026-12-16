# 03: Failures, refunds and one check at a time

**What to build:** A check can never hang or charge for nothing. See `.scratch/custom-fact-check/spec.md` and ADR-0016.

**Blocked by:** 02

**Status:** done

- [x] A page that cannot be read or has too little text ends `FAILED` with a distinct reason, refunded, with a message that points to text mode
- [x] A pipeline or provider failure ends `FAILED` and refunded; an expired lease is swept and refunded
- [x] A second `POST` while one is in progress returns 409 and is not charged; exhausted quota returns 429 and is not charged
- [x] HTTP-level tests for each case

## Comments

- Implemented together with ticket 02 (same route and runner), tested here: page unreadable, too little text, provider failure, pipeline failure, 409, a simultaneous-request race (refunded loser), 429 with nothing created, an abandoned lease refunded to the WIB day it was charged on, and a swept run that finishes late changing nothing.
- A failed run, and the sweep, mark the row `FAILED` and refund in one transaction (`failCustomFactCheck`), so a row can never be `refunded` without the units going back. `refundDailyQuota` now accepts a transaction client for that. One stuck row no longer stops the sweep or the owner's read.
