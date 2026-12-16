# Editable Ingest Settings

Status: ready-for-agent

> Assumptions: the grilling round was not answered, so this spec uses its recommended answers. Correct them here if they're wrong:
> - **Q1, the pain:** changing a setting today means SSH to the VPS, editing `.env` and restarting the backend. The goal is to change settings without SSH or a restart, effective on the next **IngestRun**.
> - **Q2, scope of who it applies to:** settings are system-wide. No **User** or **Guest** can see or change them.
> - **Q3, who may edit:** only **Admin**s, which are signed-in **User**s whose ids are on an env allowlist. No role column.
> - **Q4, which settings:** ingest knobs only. No secrets, no schedule, no feed list. Chat knobs and **DailyQuota** may come in a later version.
> - **Q5, precedence:** a stored value beats the env var, which beats the code default. An empty store behaves exactly like today.
> - **Q6, when changes apply:** each **IngestRun** snapshots the settings at start and records that snapshot.

## Problem Statement

The maintainers tune how much each **IngestRun** collects and sends to the AI model. Today, changing a value like max articles per **Topic** means:

1. SSH into the VPS.
2. Edit `.env`.
3. Restart the backend container.
4. Hope the change was typed correctly. A typo stops the backend at startup.

The ai-cost-reduction effort (`.scratch/ai-cost-reduction/`) is about to add several more of these knobs, and finding cheaper values means trying several of them in a row. The restart loop makes that slow and risky. It is also hard to tell afterwards which values a given **IngestRun** actually used.

## Solution

A signed-in **Admin** opens an **Ingest Settings** page in the NewsBit web app. The page shows each ingest knob with:
- its **effective value**
- where that value comes from: a stored override, an env var, or the built-in default
- a short explanation

The **Admin** can set or clear an override. Overrides are validated, stored in the database, and apply from the next **IngestRun**, with no restart. Each **IngestRun** records the effective settings it used. When no overrides are stored, behaviour is identical to today.

## User Stories

1. As an **Admin**, I want an **Ingest Settings** page in the web app, so that I can change ingest knobs without SSH.
2. As an **Admin**, I want to see every knob's effective value, so that I know what the next **IngestRun** will use.
3. As an **Admin**, I want to see whether each value comes from an override, an env var or the default, so that I understand why it has that value.
4. As an **Admin**, I want a short description and the allowed range for each knob, so that I can tune it without reading code.
5. As an **Admin**, I want to set an override for a knob, so that the next **IngestRun** uses my value.
6. As an **Admin**, I want to clear an override, so that the knob falls back to the env var or default.
7. As an **Admin**, I want invalid values rejected with a clear message naming the knob and the allowed range, so that a typo can't break ingest.
8. As an **Admin**, I want upper bounds on cost-driving knobs, so that a fat-fingered value can't run up a big OpenRouter bill.
9. As an **Admin**, I want my change to apply on the next **IngestRun** without restarting the backend, so that I can iterate quickly.
10. As an **Admin**, I want a change made during a running **IngestRun** to leave that run unaffected, so that a single run never mixes two configurations.
11. As an **Admin**, I want to see who last changed the settings and when, so that the team knows whom to ask about a change.
12. As an **Admin**, I want each **IngestRun** to record the effective settings it used, so that I can compare runs before and after a change.
13. As an **Admin**, I want to see the settings snapshot on the existing **IngestRun** status response, so that I can check what a run used without database access.
14. As an **Admin**, I want the classify model override (from ai-cost-reduction ticket 03) to be editable here, so that I can try a cheaper model without a restart.
15. As a maintainer, I want the **Admin** allowlist kept in env, so that granting **Admin** access stays a deliberate change on the VPS.
16. As a maintainer, I want env vars to keep working as defaults, so that existing deployments, tests and local setups need no changes.
17. As a maintainer, I want an empty settings store to behave exactly like today, so that shipping this feature changes nothing until someone sets an override.
18. As a maintainer, I want secrets such as API keys and `INGEST_SECRET` never stored or shown on this page, so that the database and the UI can't leak them.
19. As a **User** who is not an **Admin**, I want the **Ingest Settings** page and API to be refused, so that only the team can change ingest.
20. As a **Guest**, I want the **Ingest Settings** page and API to require sign-in, so that anonymous visitors can't see operational settings.
21. As an **Admin**, I want an entry point to **Ingest Settings** in the account area that only **Admin**s see, so that regular **User**s never see an admin link.
22. As the ingest pipeline, I want one place that resolves the effective settings, so that collection and synthesis always agree on the values.
23. As the ingest pipeline, I want a failure reading stored overrides to fall back to env and defaults with a logged warning, so that a settings problem never stops the daily **Digest**.
24. As an **Admin**, I want saving to be all-or-nothing, so that a rejected field doesn't leave half my changes applied.
25. As an **Admin**, I want to be told when another **Admin** saved changes since I loaded the page, so that I don't silently overwrite their change.

## Implementation Decisions

- **New glossary terms** (once confirmed):
  - **Admin**: a **User** allowed to manage operational settings.
  - **Ingest Settings**: the system-wide knobs that shape every **IngestRun**.
- **Admin identity.** An `ADMIN_USER_IDS` env var holds a comma-separated list of Supabase user ids. Ids are used because they are stable and emails can change. Admin checks reuse the existing auth middleware: authenticate as today, then check the allowlist. When the user is not an **Admin**, the request fails with 403. When the user is not signed in, it fails with 401. The current-user response gains an `isAdmin` boolean so the frontend can show the entry point.
- **Settings resolver.** This is a single backend module that owns the list of knobs. For each knob it holds: key, type, description, min, max, env var name and code default. Given the stored overrides plus env, it produces the effective settings and the source of each value (`override` | `env` | `default`). The existing env parsing in server startup moves behind this resolver, so there is one source of truth.
- **Knobs in v1:**
  - **Current:** max articles per **Topic**; max general articles.
  - **From ai-cost-reduction ticket 02:** article prompt chars, classify excerpt chars, max existing stories, synthesis max tokens, classify max tokens.
  - **From ai-cost-reduction ticket 03:** classify model. This is a string that must match the `provider/model` form. Blank means "use the main model".

  Knobs from 02 and 03 join the resolver only once those tickets land. The resolver is built so that adding a knob means adding one entry.
- **Bounds.** Every integer knob has a min and a max. The maxes are deliberately conservative cost guards, for example max articles per **Topic** ≤ 100 and prompt chars ≤ 5,000. The exact values are chosen in the implementing ticket and listed in the knob registry.
- **Schema.** Add a single-row `IngestSettings` table with one nullable typed column per knob, where null means "no override, inherit". It also has `updatedAt` and `updatedByUserId`, and a version used for optimistic concurrency. Add a nullable JSON `settingsSnapshot` column on `IngestRun`. Both changes are purely additive. Both migrations must pass the migration-checker.
- **Admin API** under `/api/v1/admin/ingest-settings`, protected by the public rate limiter:
  - `GET` returns the effective value, source, override, description and bounds per knob, plus `updatedAt`, `updatedBy` and `version`.
  - `PUT` takes `{ version, overrides: { <key>: value | null } }`. `null` clears an override. The request is validated as a whole and saved all-or-nothing. A stale `version` returns 409. Errors use the existing envelope format.
- **Snapshot at run start.** When an **IngestRun** acquires its lease, the pipeline resolves the effective settings and stores them on the run as `settingsSnapshot`. It then passes them to collection and synthesis through the existing `IngestConfig`, and the classify model and token caps reach the `StorySynthesizer` for that run. If reading overrides fails, the pipeline logs a warning and resolves from env and defaults only.
- **Run status.** The existing **IngestRun** status endpoint includes `settingsSnapshot` when it is present.
- **Frontend.** Add an **Admin**-only **Ingest Settings** page under the account area, built on the typed API client. For each knob it shows the effective value, a source badge, the description and the range. It has per-field "override" and "reset to inherited" controls and a single Save button. Server validation errors are shown next to their fields, and on a 409 the page offers a reload. The entry point is only rendered when `isAdmin` is true. The server enforces access regardless.
- **Never in settings:** secrets, `OPENROUTER_API_KEY`, `INGEST_SECRET`, Supabase keys, `ADMIN_USER_IDS` itself, the cron schedule and the feed registry.

## Testing Decisions

- A good test drives the feature through its public boundary: HTTP requests against the app, or a full `runIngestPipeline` call. It asserts on responses, stored state and what the fake synthesizer received, not on resolver internals.
- **Seam 1: HTTP through the app factory with an injected auth verifier and the test DB.** This is the existing pattern in the route test suites, such as the auth, users and hardening tests. Tests cover:
  - 401 for **Guest**s, 403 for non-**Admin**s
  - `GET` showing the correct source per knob, across the override, env and default cases
  - `PUT` validation: bounds, unknown keys, wrong types, and all-or-nothing saving
  - clearing an override with `null`
  - 409 on a stale version
  - `isAdmin` on the current-user response
- **Seam 2: `runIngestPipeline` with a fake `StorySynthesizer`.** This is the existing pattern in the ingest synthesis tests. Tests cover:
  - overrides stored before a run are reflected in what the fake received, such as article count per **Topic** and prompt text length
  - `settingsSnapshot` is stored on the **IngestRun**
  - an override changed after a run starts doesn't affect that run
  - when the settings read fails, the run still completes with env and default values
- **Frontend.** `npm run check` must pass. Testing follows whatever frontend testing conventions exist, with no new test infrastructure. A manual check uses the run skill: an **Admin** edits a value, and a non-**Admin** doesn't see the link.
- No tests talk to real OpenRouter.

## Out of Scope

- Chat knobs (ai-cost-reduction ticket 04) and the **DailyQuota** limit. These are candidates for a v2 once the resolver exists.
- Editing the ingest schedule (GitHub Actions cron) or the in-process cron.
- Editing the feed registry or **Publisher** list.
- Any secret, API key or the **Admin** allowlist itself.
- A role or permission system, admin user management, or a full change-history audit log. Only "last updated by and at" is kept.
- Starting an **IngestRun** from the settings page.
- Per-**Topic** or per-**User** settings.

## Further Notes

- This builds on `.scratch/ai-cost-reduction/`. Tickets 02 and 03 there introduce the env knobs this page overrides, and ticket 05's tuning gets much faster once overrides apply without a restart. Ticket 01's usage summary together with this spec's `settingsSnapshot` gives a clean "settings → cost" comparison per **IngestRun**.
- No ADR is proposed. Precedence and the single-row table are easy to reverse.
- `GLOSSARY.md` gets the **Admin** and **Ingest Settings** entries once the assumptions above are confirmed.
