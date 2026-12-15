# 05: 30-day retention

**What to build:** A **Custom Digest** disappears 30 days after it was made, with everything attached, and the **User** can see when that will happen. See `.scratch/custom-digest/spec.md` and ADR-0015.

**Blocked by:** 02

**Status:** ready-for-agent

- [ ] Reads treat an expired Custom Digest and its Stories as not found (tested by moving the injected clock forward), before physical deletion
- [ ] The existing secret-protected internal ingest trigger deletes expired Custom Digests and their cascades; a cleanup failure is logged and never fails the ingest
- [ ] Retention days are configurable (default 30)
- [ ] Frontend list shows "kedaluwarsa dalam N hari"; the countdown lives in a pure lib module with tests
