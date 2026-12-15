# 04: Thirty-day retention

**What to build:** Expired Custom FactChecks, with their pasted text, are physically deleted. See `.scratch/custom-fact-check/spec.md` and ADR-0016.

**Blocked by:** 02

**Status:** ready-for-agent

- [ ] The existing secret-protected cleanup that purges expired Custom Digests also deletes expired Custom FactChecks
- [ ] The list and detail reads hide an expired item even before it is purged
- [ ] The test seeds an expired and a live item and checks both the purge and the reads
