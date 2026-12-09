# 10: Storylines Across Digests ("What's new since yesterday")

**What to build:** Link each new **Story** to the **Story** about the same ongoing event in a recent earlier **Digest**, and say in one or two sentences what changed. The chain of linked Stories is a **Storyline**. During synthesis, the LLM gets the recent Stories in the same **Topic** as candidates and may name one as the predecessor. `GET /api/v1/stories/:id` and Story cards show the link and the "what's new" line, and a new `GET /api/v1/stories/:id/timeline` returns the whole Storyline.

**Why:** Big Indonesian news events (court cases, fuel prices, disasters, DPR bills) run for several days, but every **Digest** starts from zero, so a returning reader reads the same background again. A "since yesterday" line is the fastest useful summary NewsBit can give, which fits the under-15-seconds goal.

**Blocked by:** None (builds on 05 and 09, both done)

**Status:** resolved

## How synthesis works today (context)

- `synthesizeDigestStories` (`backend/src/lib/ingest/synthesizer.ts`) groups new, unassigned **SourceArticle** rows per **Topic**, sends batches of up to `maxArticlesPerTopic` to `StorySynthesizer.synthesizeTopic` (`backend/src/lib/ingest/groq.ts`), validates the JSON with `topicSynthesisResponseSchema`, and creates Stories in one transaction per batch.
- Synthesis never looks at Stories that already exist. That holds across days, and within a day too: an incremental run creates new Stories from new articles only.
- Groq `gpt-oss-120b` has a tight per-minute token limit (~8K TPM). Any extra prompt context must be small and capped.

## Design

### Data model (new Prisma migration)

- `Story.previousStoryId`: nullable, **unique** FK to `Story.id`, `onDelete: SetNull`. A Story continues at most one earlier Story, and an earlier Story has at most one direct successor. This keeps a Storyline a simple linear chain. If an event splits into two, only one branch keeps the link; that's acceptable for now.
- `Story.whatsNew`: nullable `String`. One or two sentences on what changed compared with the predecessor. It is non-null only when `previousStoryId` is set.
- Index on `previousStoryId` (the unique constraint provides one).
- A `{ "force": true }` rebuild deletes that day's Stories. `SetNull` means a later day's Story then loses its link instead of failing. The rebuilt Stories can relink only if they are re-synthesized, so document this behavior instead of trying to repair it.

### Candidates passed to the LLM

- For each Topic being synthesized, load up to `maxStorylineCandidates` (default `10`) Stories in the same Topic from the previous `storylineLookbackDays` (default `2`) WIB **Digest** dates, newest first. Exclude the current Digest. Use the helpers in `backend/src/lib/wib.ts` for the date math.
- Exclude candidates that already have a successor, since the unique constraint would reject a second one.
- Each candidate is sent as `{ id, digestDate, title, summary }` with `summary` cut to `maxCandidateSummaryChars` (default `200`) to stay inside the token budget.
- Read all three limits from `IngestConfig` with defaults, the same way as the existing `maxArticlesPerTopic` and `maxArticlePromptChars`.
- Load the candidates once per Topic, not once per batch. A batch that links to a candidate removes it from the set offered to later batches of the same run.

### LLM contract

- Extend `StorySynthesizer.synthesizeTopic` to take the candidate list (an empty list must behave exactly like today).
- Extend `synthesizedStorySchema` with `continuesStoryId: string | null` and `whatsNew: string | null` (both optional in the schema and defaulting to `null`, so a model that leaves them out still validates).
- Prompt rules in `groq.ts`: set `continuesStoryId` only when the new Story covers the **same specific event** as a candidate (not just the same Topic or the same people). When unsure, use `null`. `whatsNew` describes only new developments compared with that candidate, in Indonesian, at most two sentences, and must be `null` when `continuesStoryId` is `null`.

### Validation (in `validateSynthesisStories` or a step right after it)

A bad link must **never** fail the batch. Drop the link, keep the Story, and log a warning with the reason:

- `continuesStoryId` not in the candidate set offered to this batch (hallucinated id).
- Two Stories in the same batch claim the same candidate. The first keeps it, the rest are dropped.
- `whatsNew` present without a valid link: set it to `null`.
- `continuesStoryId` valid but `whatsNew` empty: keep the link and store `whatsNew = null`.
- A unique-constraint race with a concurrent run: catch it and create the Story without the link, rather than rolling back the transaction. The ingest lock from ticket 08 should make this rare.

## Acceptance criteria

### Ingest

- [x] Migration adds `previousStoryId` (unique, nullable, `SetNull`) and `whatsNew` (nullable) to `Story`. Existing rows get `null`.
- [x] Synthesis passes same-Topic candidates from the previous `storylineLookbackDays` WIB Digests, capped and truncated as described above, and never candidates from the current Digest or other Topics.
- [x] A valid link from the LLM is stored with its `whatsNew`. Every invalid case under **Validation** drops only the link, keeps the Story, and logs a warning.
- [x] With no candidates (first day, empty lookback), the synthesis prompt and result match today's behavior.

### API

- [x] `GET /api/v1/stories/:id` adds `whatsNew: string | null`, `previousStory: { id, digestDate, title } | null` and `nextStory: { id, digestDate, title } | null`.
- [x] Story cards (`toStoryCard` in `backend/src/lib/storyCard.ts`, used by `/digest`, `/bookmarks`, `/history`) add `whatsNew` and `continuesFrom: { id, digestDate } | null`, so the frontend can show a "Lanjutan" badge. Extend `STORY_CARD_SELECT` and don't add a second card shape.
- [x] New `GET /api/v1/stories/:id/timeline` (`optionalAuth`) returns the Storyline containing the Story, oldest first, capped at 14 entries, centred on the requested Story when the chain is longer. Each entry has `id`, `digestDate`, `title`, `whatsNew`, `sourceCount`, `isCurrent`, and, for authenticated callers, `isRead` from **ReadingHistory** (always `false` for guests). Returns `404 NOT_FOUND` for an unknown Story. A Story with no links returns a one-entry timeline.
- [x] The chain walk is bounded (a loop with the cap, or a recursive CTE with a depth limit), so bad data can never cause an endless loop.
- [x] Add the new fields and endpoint to the frontend's typed API client (`frontend/src/lib/api/types.ts`, `endpoints.ts`) and keep `npm run check` green in both packages.

### Docs

- [x] Add **Storyline** to `GLOSSARY.md`: "A chain of **Story** items from successive **Digest**s that cover one ongoing event, each linked to its predecessor with a short note of what changed." _Avoid_: Thread (clashes with **ChatThread**), saga, follow-up.
- [x] Note the force-rebuild link-loss behavior in the endpoint docs.

### Tests (fake `StorySynthesizer`, HTTP seam via `createApp(deps)`)

- [x] Day 1 ingest creates Story A. Day 2 ingest with the fake LLM linking to A creates Story B with `previousStoryId = A` and `whatsNew` set.
- [x] The candidates passed to the fake include only same-Topic Stories inside the lookback window, respect the cap, have truncated summaries, and exclude Stories that already have a successor.
- [x] Hallucinated id, duplicate claim inside one batch, and `whatsNew` without a link each produce an unlinked Story (not a failed batch).
- [x] Deleting Story A (simulated force rebuild) leaves B with `previousStoryId = null`.
- [x] `GET /stories/:id` and `/digest` show the new fields. `/timeline` returns A then B from either id, marks `isCurrent`, and gives `isRead` only to authenticated users who opened that Story. An unknown id returns 404.
- [x] A WIB boundary test: a Story from 2 Digest dates ago is a candidate, and one from 3 dates ago is not (with the default lookback of 2).

## Out of scope

- Merging duplicate Stories about the same event **within one day** across incremental runs (a separate problem; this ticket only links to earlier Digests).
- Using earlier Storyline entries as context for the chat agent ("what happened before?"). That can follow once the links exist.
- "Follow this Storyline" notifications, or turning a **Bookmark** into a follow.
- Backfilling links for Stories that already exist.
- Frontend UI (the frontend has no pages yet). This ticket only extends the typed API client.

## Open questions for triage

- Lookback of 2 days: long enough for news that pauses over a weekend? Consider 3 if the token budget allows.
- Is the extra prompt size (about 10 × 250 chars per Topic batch) acceptable under the current Groq TPM limit, or should candidates be titles only?
- Should a split event (two successors) be supported later via a separate `Storyline` table instead of a self-FK chain?

## Comments

- Implemented in `cddc8d2` (`feat(backend): add Storylines across Digests and timeline API (ticket 10)`).
- Code review fixes in `83af041` (`fix(backend): address code review findings for ticket 10`).
