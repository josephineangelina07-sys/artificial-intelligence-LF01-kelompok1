# Linear emergent Storyline via unique previousStoryId self-link

Model **Storyline** as an emergent, non-branching linear chain via a unique self-referencing `Story.previousStoryId` foreign key rather than a dedicated `Storyline` table. During per-**Topic** synthesis, the LLM matches new **Story** items against a 2-day WIB lookback of prior **Story** candidates (capped at 10 candidates) and sets `previousStoryId` and `whatsNew`, while `GET /api/v1/stories/:id/timeline` walks ancestors and descendants via a recursive CTE capped at 14 entries.

## Considered Options

- **Dedicated `Storyline` entity table**: Enables branching, stable Storyline IDs/URLs, and survival across force rebuilds, but adds extra CRUD, merge/split semantics, and LLM ID-management complexity unnecessary for MVP.
- **Unique `Story.previousStoryId` self-link (chosen)**: Zero extra tables, database-enforced linear chain (`@unique`), and simple single-pass LLM linking during per-**Topic** synthesis.

## Consequences

- **No branching**: `@unique` on `Story.previousStoryId` enforces at most one successor per **Story** (with `mergeIntoStoryId` taking precedence for same-day merges per ADR-0008).
- **No standalone Storyline ID or URL**: Timelines are always anchored to a **Story** (`GET /api/v1/stories/:id/timeline`).
- **Force rebuilds break downstream links**: `{ "force": true }` rebuilds delete that day's **Story** records and clear downstream `previousStoryId` links via `onDelete: SetNull` until re-synthesized.
