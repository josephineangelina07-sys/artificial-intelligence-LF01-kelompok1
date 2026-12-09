# Additive Editorial Brief JSON column on Story

Add a nullable `Story.brief Json?` column to hold the structured **Editorial Brief** (`highlights`, `whyItMatters`, and `suggestedQuestions`) while continuing to populate `Story.keyPoints` automatically from `brief.highlights` in the backend. This keeps the v1 API contract, grounded **ChatThread** context, and legacy **Story** records intact without requiring a destructive backfill.

## Considered Options

- **Mutate `Story.keyPoints` JSON shape in place**: Avoids a schema migration, but breaks existing `string[]` consumers, API v1 compatibility, and legacy rows in the database.
- **Encode headings inside `keyPoints` strings (`"Heading: Body"`)**: Keeps the schema unchanged, but relies on brittle string parsing for LLM output, loses typed `whyItMatters` and `suggestedQuestions`, and cannot distinguish authored headings from natural colons in prose.
- **Additive nullable `Story.brief Json?` column (chosen)**: Zero breaking changes for existing **Story** rows (`brief: null`), strict Zod/JSON-schema validation for new syntheses, and automatic `keyPoints` derivation at zero extra LLM token cost.

## Consequences

- **Dual representation on new stories**: New **Story** rows store structured `brief` alongside derived `keyPoints` strings so existing endpoints and chat grounding continue working unchanged.
- **Graceful legacy fallback**: Older **Story** rows with `brief === null` remain valid and are rendered by the frontend using the editorial prose layout derived from `keyPoints`.
