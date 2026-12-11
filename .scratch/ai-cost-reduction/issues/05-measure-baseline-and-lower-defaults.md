# 05: Measure the baseline and lower the defaults

**What to build:** Using the usage summaries from 01, record the cost baseline for at least one real day of **IngestRun**s (three runs) on the current defaults. Then lower the defaults for the knobs from 02 and 04 so that cost per **IngestRun** and per **ChatMessage** drops by about 50%, while **Story** titles, summaries, **Editorial Brief**s and chat answers stay grounded and readable. Record the before and after numbers in this ticket. See spec: `../spec.md`.

Suggested starting values. The measurements may justify different ones:

| Limit | Current | Suggested |
| --- | --- | --- |
| `INGEST_MAX_ARTICLE_PROMPT_CHARS` | 1,500 | 1,000 |
| `INGEST_MAX_EXISTING_STORIES` | 20 | 10 |
| `CHAT_MAX_TOTAL_CONTEXT_CHARS` | 12,000 | 8,000 |
| `CHAT_MAX_HISTORY_MESSAGES` | 10 | 6 |
| `CHAT_MAX_TOKENS` | 2,048 | 1,024 |

**Blocked by:** 01 (Ingest AI usage summary), 02 (Tunable ingest prompt limits), 04 (Tunable Story chat limits)

**Status:** ready-for-agent

- [ ] The baseline is taken from real `"Ingest AI usage summary"` lines, not estimated: at least three IngestRuns, with per-operation totals and cost per run. Chat cost per **ChatMessage** comes from the existing chat usage log lines.
- [ ] The defaults are lowered in code, and the docs and tests are updated to match.
- [ ] After-numbers come from at least three IngestRuns on the new defaults and are recorded next to the baseline.
- [ ] A short quality spot-check of a sample of **Story** records and chat answers before and after is recorded, noting any visible regressions.
- [ ] If about 50% isn't reachable without visible quality loss, record the gap and the next options (fewer runs per day, a cheaper classify model via 03) instead of pushing the defaults lower.
- [ ] `npm run check` passes in `backend/`.

## Answer

_Record the baseline, the new defaults, the after-numbers and the quality notes here._
