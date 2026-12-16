# 02: Record the settings snapshot on each IngestRun

**What to build:** Every **IngestRun** records the effective **Ingest Settings** it used, so maintainers can compare runs before and after a change. The existing **IngestRun** status endpoint returns this snapshot. See spec: `../spec.md`.

**Blocked by:** 01 (Ingest Settings resolver)

**Status:** ready-for-agent

- [ ] **IngestRun** gains a nullable JSON `settingsSnapshot` column in an additive migration that passes the migration-checker.
- [ ] When an **IngestRun** starts, it stores its resolved settings as `{ <key>: { value, source } }`.
- [ ] The **IngestRun** status endpoint includes `settingsSnapshot` when it is present, and older runs return `null`.
- [ ] Pipeline test with a fake `StorySynthesizer`: the snapshot is stored and matches what collection and synthesis used.
- [ ] HTTP test: the status endpoint returns the snapshot.
- [ ] `npm run check` passes in `backend/`.
