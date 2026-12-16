# 04: Admin can override and reset Ingest Settings

**What to build:** An **Admin** can set an override for any **Ingest Settings** knob, or reset it to the inherited value, and save. Overrides are validated, stored in the database, and used from the next **IngestRun**, with no restart. Precedence is override > env > default. A change made while a run is in progress doesn't affect that run. If overrides can't be read, ingest falls back to env and defaults instead of failing. See spec: `../spec.md`.

**Blocked by:** 03 (Admin can view Ingest Settings)

**Status:** ready-for-agent

- [ ] Additive single-row `IngestSettings` table with one nullable column per knob (null means inherit), plus `updatedAt`, `updatedByUserId` and `version`. The migration passes the migration-checker.
- [ ] The resolver reads stored overrides, reports the `override` source, and falls back to env and default for nulls.
- [ ] `PUT /api/v1/admin/ingest-settings` takes `{ version, overrides: { <key>: value | null } }`. It validates the whole request (unknown key, wrong type, out of range) and saves all-or-nothing. `null` clears an override. Errors name the knob and its range in the standard envelope.
- [ ] A stale `version` returns 409 and changes nothing.
- [ ] `GET` additionally returns the override value, `updatedAt`, `updatedBy` and `version`.
- [ ] **Admin**-only, with the same 401 and 403 rules as ticket 03.
- [ ] Each **IngestRun** resolves overrides once at start. If reading them fails, it logs a warning and resolves from env and defaults, and the run completes.
- [ ] Frontend: each field has override and reset-to-inherited controls and there is a single Save. Validation errors show next to their fields. On a 409 the page offers to reload. The page shows the last-updated-by and last-updated-at details.
- [ ] HTTP tests: all-or-nothing validation, clearing an override, the 409, and the source switching to `override`.
- [ ] Pipeline test with a fake `StorySynthesizer`: an override stored before the run is reflected in what the fake receives (for example, articles per **Topic**). An override changed after the run starts is not. A failed settings read falls back to env and defaults.
- [ ] `npm run check` passes in `backend/` and `frontend/`.
