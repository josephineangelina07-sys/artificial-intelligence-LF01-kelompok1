# 04: Thirty-day retention

**What to build:** Expired Custom FactChecks, with their pasted text, are physically deleted. See `.scratch/custom-fact-check/spec.md` and ADR-0016.

**Blocked by:** 02

**Status:** done

- [x] The existing secret-protected ingest trigger that purges expired Custom Digests also deletes expired Custom FactChecks (and sweeps abandoned ones, refunding them)
- [x] The list and detail reads hide an expired item even before it is purged
- [x] The test seeds an expired and a live item and checks both the purge and the reads

## Notes

- The stored page or pasted text is the sensitive part, so purging it on time matters more than for a Custom Digest.
- If a future `prisma migrate dev` generates a `DROP INDEX "CustomFactCheck_one_pending_per_user_key"` (Prisma does not manage that partial index), delete that line.
