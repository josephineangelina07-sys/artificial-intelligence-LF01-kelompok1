# 04: Single-Pass Same-Day Story Merge Across Multi-Slot Runs

**What to build:** Prevent duplicate same-day **Story** items across the `07:00`, `12:00`, and `18:00` WIB runs by passing existing same-day **Story** summaries into `synthesizeTopic` so matching new **SourceArticle**s merge into the existing **Story** in a single LLM pass while preserving `Story.id`, **Storyline** links, **ChatThread**, **Bookmark**, and **ReadingHistory** (parent spec: `backend-ai-hardening`, `ADR-0008`).

**Blocked by:** 02: Distinct-Publisher Story.sourceCount & Historical Backfill, 03: Resilient AI Synthesis Salvage, Sanitisation & Ingest Guardrails

**Status:** resolved

- [x] On incremental ingest runs for an existing **Digest**, load up to the 20 most recently updated existing same-day **Story** items per **Topic** (`id`, `title`, `summary`, `keyPoints`, `perspectiveComparison`, and deduplicated `sourceNames` from linked **SourceArticle**s) and pass them as `existingStories` into `synthesizeTopic` (`ADR-0008`). On `{ "force": true }` rebuilds, `existingStories` is empty.
- [x] Extend the synthesis prompt, `StorySynthesizer.synthesizeTopic` options, and strict JSON schema with nullable `mergeIntoStoryId`, instructing the LLM to output the merged updated `title`, `summary`, `keyPoints`, and `perspectiveComparison` in the same single pass when new articles cover an existing same-day **Story** (zero extra LLM calls).
- [x] On valid `mergeIntoStoryId`: attach the newly linked **SourceArticle** rows to the existing **Story**, update `title`, `summary`, `keyPoints`, `perspectiveComparison`, bump `updatedAt` to `runNow`, recompute `sourceCount` as the count of distinct publishers across all linked **SourceArticle**s (existing + new), and preserve `Story.id`, existing `previousStoryId`, `whatsNew`, **ChatThread**, **Bookmark**, and **ReadingHistory**.
- [x] Enforce merge edge-case rules: if both `mergeIntoStoryId` and `continuesStoryId` are returned on one cluster, `mergeIntoStoryId` wins and `continuesStoryId`/`whatsNew` are ignored with a `warn` log; validate `perspectiveComparison` publishers against the union of existing and newly attached publishers; allow at most one cluster per chunk to claim a given `mergeIntoStoryId` (second claim or unknown target ID logs a `warn` and falls back to creating a new **Story**).
- [x] Verify via HTTP seam tests (slot 1 creates **Story** with CNN + existing **Storyline** link, **Bookmark**, **ReadingHistory**, and **ChatThread**; slot 2 merges Detik article into the same `Story.id`, updates summary/perspectives, bumps `sourceCount` to 2 and `updatedAt`, preserves `previousStoryId`/`whatsNew`/user state; duplicate/unknown `mergeIntoStoryId` falls back to creating a new **Story** with a warning; `{ "force": true }` passes empty `existingStories`) and OpenRouter adapter seam tests (`existingStories` serialized and strict schema includes `mergeIntoStoryId`). `npm run check` passes.

## Comments

- Implemented single-pass same-day **Story** merge in `1b957e7` (`feat(ingest): single-pass same-day Story merge across multi-slot runs (ticket 04)`):
  - `backend/src/lib/ingest/openrouter.ts`: added `ExistingStoryInput`, `SynthesizeTopicOptions.existingStories`, dynamic strict JSON schema (`mergeIntoStoryId`), and merge instructions.
  - `backend/src/lib/ingest/synthesizer.ts` & `backend/src/lib/ingest/pipeline.ts`: loaded up to 20 most recently updated same-day **Story** items per **Topic** (empty on `{ "force": true }`), enforced single-claim + precedence + publisher validation rules, and merged in-place preserving `Story.id`, `previousStoryId`, `whatsNew`, `ChatThread`, `Bookmark`, and `ReadingHistory`.
  - `backend/tests/openrouter-usage.test.ts` & `backend/tests/ingest-synthesis.test.ts` (`Slice 9`): added adapter and HTTP seam tests covering merge, state preservation, precedence, duplicate/unknown fallback, 20-story cap, and `{ "force": true }`.
- `cd backend; npm run check` passed (`lint`, `typecheck`, `build`, `13/13` test files, `129/129` tests).
- Two-axis code review vs `8844f22`: Standards passed (0 hard violations; 1 minor Duplicated Code judgement call left as-is) and Spec passed (0 missing, 0 scope creep, 0 wrong).
