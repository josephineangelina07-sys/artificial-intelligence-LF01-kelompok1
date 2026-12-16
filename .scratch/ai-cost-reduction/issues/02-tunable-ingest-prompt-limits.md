# 02: Tunable ingest prompt limits + drop redundant keyPoints

**What to build:** The maintainer can tune every ingest prompt-size and output-size limit on the VPS through env vars, without a redeploy. Each limit defaults to today's value, so behaviour doesn't change until someone sets it. Existing same-day **Story** records sent as merge context also stop carrying `keyPoints` when an **Editorial Brief** is present: `keyPoints` are derived from the brief highlights, so this saves tokens without losing quality. See spec: `../spec.md`.

New env vars. Each is a positive integer that defaults to its current value and makes startup fail on an invalid value:
- `INGEST_MAX_ARTICLE_PROMPT_CHARS`: **SourceArticle** text sent to `synthesizeTopic` (today 1,500).
- `INGEST_CLASSIFY_EXCERPT_CHARS`: excerpt sent to `classifyTopics` (today 500).
- `INGEST_MAX_EXISTING_STORIES`: same-day **Story** records sent as merge context (today 20).
- `INGEST_SYNTHESIS_MAX_TOKENS`: output cap for `synthesizeTopic` (today's constant).
- `INGEST_CLASSIFY_MAX_TOKENS`: output cap for `classifyTopics` (today's constant).

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] All five env vars are parsed with the existing positive-int env pattern and wired the same way as `INGEST_MAX_ARTICLES_PER_TOPIC`.
- [ ] Unset or blank → today's default. Non-integer, zero or negative → startup error that names the variable.
- [ ] Each knob, when set, changes what is sent to OpenRouter: the payload text length, the number of existing stories, or `max_tokens`.
- [ ] An existing-story payload leaves out `keyPoints` when its brief has at least one highlight, and still includes `keyPoints` for legacy **Story** records without a brief.
- [ ] The same-day merge instruction text is unchanged. ADR 0005 and ADR 0008 behaviour is preserved.
- [ ] The new env vars are documented next to the existing `INGEST_*` env vars, including in the example env file and the deployment docs where those exist.
- [ ] Unit tests for env parsing (blank → default, invalid → throws).
- [ ] Adapter tests with mocked `openai` assert payload sizes, `max_tokens`, and whether `keyPoints` is present or absent.
- [ ] `npm run check` passes in `backend/`.
