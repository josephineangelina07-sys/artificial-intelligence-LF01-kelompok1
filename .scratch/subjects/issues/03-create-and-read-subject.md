# 03: Create and read a Subject (happy path)

**What to build:** A signed-in **User** posts a keyword, pays the Subject cost from **DailyQuota**, and a background job collects and synthesizes **Story** items into a shared **Subject** that anyone can read. An existing Subject is reused at no cost. Backend only. See `.scratch/subjects/spec.md`.

**Blocked by:** 01, 02

**Status:** done

- [x] `POST /api/v1/subjects` with `{ keyword }` (auth required) returns 503 when web search or the LLM is not configured, 400 on validation errors, and runs the keyword guard
- [x] A guard refusal returns `422` with a plain message, charges nothing and creates no Subject
- [x] An exact-key or canonical-title match returns `200` with the existing Subject and charges nothing
- [x] Otherwise the configurable cost (default 2; `UNLIMITED_QUOTA_EMAILS` accounts free) is reserved through the existing DailyQuota module and the route returns `202` with the new Subject and updated quota; insufficient quota follows the existing 402/429 convention
- [x] Collection and synthesis are shared with the Custom Digest pipeline behind a module parameterized by owner: Tavily search limited to the 3 Publishers' domains, other domains dropped, 48-hour window, at most 20 articles and 5 Stories (all configurable), summary, Editorial Brief and perspective comparison; Custom Digest tests stay green
- [x] Status moves `REQUESTED` → `COLLECTING` → `SYNTHESISING` → `READY`, and last collected time is set
- [x] `GET /api/v1/subjects/:id` (public) returns the Subject, its status, last updated time and Stories in the Digest card shape, most recently updated first up to a configurable limit; the creator is never exposed
- [x] Basic failure handling (FAILED + refund on search or synthesis error) so a job can never hang in progress
- [x] Structured logs for creation, refusal and failure never contain the keyword

## Comments

- Shared module: `backend/src/lib/publisherStories.ts`. It exposes `collectPublisherArticles` (window and caps as options), `savePublisherArticles`, `synthesizePublisherStories` and `writePublisherStories`, all for a `PublisherStoryOwner` (`{ customDigestId }` or `{ subjectId }`). Each caller keeps its own status, lease and refund rules. The Tavily `days` value is `ceil(window / 24 h)`, so the Custom Digest still sends 1 and a Subject sends 2.
- Job entry point: `runSubjectJob(deps, subjectId, job)` in `backend/src/lib/subjects/pipeline.ts`. `SubjectJob` is `{ kind: "create" }` for now. Ticket 06 adds `"refresh"` and its merge branch. Ticket 04 adds the coverage minimum, sweep, retry and ceiling. `failSubjectJob` is exported so the 04 sweep can reuse it.
- Search and synthesis use the canonical title, not the raw keyword.
- No articles fails as `NOT_ENOUGH_COVERAGE`, the only matching reason in the contract. Ticket 04 raises this to the 3-article / 2-Publisher minimum.
- `failSubjectJob` and `failCustomDigest` both change the status, delete half-written rows and refund in one transaction. A reader never sees FAILED or `refunded: true` before the units are back, and a crash cannot lose the refund. The Custom Digest change matches the orchestrator's fix on `subjects`. Before it, the Custom Digest refund tests were flaky under load.
- LLM availability: `createApp` takes `subjectKeywordGuard` (`null` = off). When it is unset, a guard is built only if `OPENROUTER_API_KEY` is set. `subjectConfig` defaults to `DEFAULT_SUBJECT_CONFIG` in `createApp` (same dep name as ticket 07), and `server.ts` passes `readSubjectConfigFromEnv()`, exiting on invalid `SUBJECT_*` values.
- Race on the same new key: the loser refunds its reservation and returns the winner's Subject as `200`, `created: false`.
- New error codes in `envelope.ts`: `SUBJECT_REFUSED`, `SUBJECT_GUARD_FAILED`, `SUBJECTS_UNAVAILABLE`. `SUBJECT_CEILING_REACHED` and `SUBJECT_NOT_FAILED` are left for ticket 04.
- `POST` on an existing FAILED Subject returns it with `200` and does not retry it. Retry is ticket 04.
