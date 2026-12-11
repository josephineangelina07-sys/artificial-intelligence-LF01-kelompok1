# 05: Make the ai-cost-reduction knobs editable

**What to build:** An **Admin** can tune the cost knobs introduced by `.scratch/ai-cost-reduction/` from the **Ingest Settings** page, without a restart. This makes that effort's ticket 05 (measure and lower the defaults) fast to iterate. See spec: `../spec.md`.

Knobs to add to the registry, with their env vars and conservative cost-guard maximums:
- article prompt chars
- classify excerpt chars
- max existing stories
- synthesis max tokens
- classify max tokens
- classify model: a string that must be in `provider/model` form, or blank, which means use the main model

**Blocked by:** 04 (Admin can override and reset Ingest Settings); ai-cost-reduction 02 (Tunable ingest prompt limits); ai-cost-reduction 03 (Optional cheaper model for topic classification)

**Status:** ready-for-agent

- [ ] Each knob is a registry entry with description, env var, default and bounds, and appears on the page with its source.
- [ ] The `IngestSettings` table gains the matching nullable columns in an additive migration that passes the migration-checker.
- [ ] The resolver supports a string knob with format validation. An invalid model string is rejected by `PUT` and fails startup if it comes from env.
- [ ] Overrides reach the run: the `StorySynthesizer` for an **IngestRun** uses the overridden token caps, prompt lengths and classify model, and the **IngestRun** `settingsSnapshot` records them.
- [ ] Pipeline and adapter tests (fake `StorySynthesizer` and mocked `openai`) show the overridden values in the outgoing requests.
- [ ] HTTP tests cover validation of the new knobs, including the model string.
- [ ] `npm run check` passes in `backend/` and `frontend/`.
