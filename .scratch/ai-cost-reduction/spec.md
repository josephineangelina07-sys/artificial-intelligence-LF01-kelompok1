# Reduce OpenRouter AI usage and cost

Status: ready-for-agent

> Assumptions: the grilling round that should have settled these was not answered. This spec uses the recommended answers, so correct them here if they're wrong:
> - "AI usage" means NewsBit's OpenRouter calls, not developer tooling.
> - The goal is lower OpenRouter cost in dollars. Request and token counts matter only because they drive cost.
> - Both surfaces are in scope: ingest synthesis first, then a guardrail on Story chat.
> - Small quality losses are acceptable, provided every reduction stays tunable through an env var.
> - The target is "noticeably less" (about 50% per **IngestRun**), with no hard budget. Measure the baseline first.

## Problem Statement

The maintainer pays for every OpenRouter call NewsBit makes, and these calls have two sources:

1. **Ingest synthesis.** An **IngestRun** happens three times a day (00:00, 05:00 and 11:00 UTC). Each one makes a `classifyTopics` call for each batch of up to 20 uncategorized **SourceArticle**s, plus a `synthesizeTopic` call for each 20-article chunk in each **Topic**.
2. **Story chat.** Every **ChatMessage** a **User** sends starts a streaming completion.

Nobody can say how much a single **IngestRun** costs. Token and cost figures are logged per call ("OpenRouter completion usage"), but never added up, so the only way to know a run's cost is to read the log lines and sum them by hand.

The prompts also carry more than they need:

- Each `synthesizeTopic` call re-sends up to 20 same-day **Story** records in full. For each one it sends `keyPoints`, even though `keyPoints` are derived from the **Editorial Brief** highlights that are also sent.
- Each **SourceArticle** contributes up to 1,500 characters of text.
- Chat sends up to 12,000 characters of article context and 10 history messages, and allows up to 2,048 output tokens per reply.

Several of these limits are hard-coded constants, so they can't be adjusted on the VPS without a redeploy.

## Solution

1. **Measure first.** Each **IngestRun** writes one summary log line with its total AI calls, prompt tokens, completion tokens and cost, broken down by operation. Each chat reply already logs its own usage, and that stays as it is.
2. **Make every cost driver tunable.** Each prompt-size and output-size limit on both surfaces becomes an env var. The current value is the default until step 4.
3. **Remove redundant prompt content without losing quality.** When an existing same-day **Story** has an **Editorial Brief**, its payload omits `keyPoints`.
4. **Lower the defaults.** This happens only after the baseline from step 1 has been recorded for at least one real day of runs. The values are set to reach about 50% lower cost per **IngestRun** and per **ChatMessage**.

No schema change is needed and the external API stays the same. The **Digest** and **Story** shapes do not change.

## User Stories

1. As the maintainer, I want each **IngestRun** to log a single AI usage summary, so that I know what one run costs without summing log lines by hand.
2. As the maintainer, I want the summary split by operation (`classifyTopics` vs `synthesizeTopic`), so that I can see which step drives cost.
3. As the maintainer, I want the summary to include the call count, prompt tokens, completion tokens and cost, so that I can tell whether cost comes from the number of calls or the size of each call.
4. As the maintainer, I want the summary to record which model was used, so that I can compare runs before and after a model change.
5. As the maintainer, I want the summary to say when cost was missing from some responses, so that I don't treat a partial total as the real one.
6. As the maintainer, I want the summary logged even when a run fails partway, so that failed runs still show what they spent.
7. As the maintainer, I want the summary to carry the **IngestRun** id and **Digest** date, so that I can match it with the run status endpoint.
8. As the maintainer, I want to set the per-**SourceArticle** prompt length through an env var, so that I can trade summary depth for cost without a redeploy.
9. As the maintainer, I want to set the classification excerpt length through an env var, so that classification stays cheap.
10. As the maintainer, I want to set the maximum number of same-day **Story** records sent as merge context through an env var, so that late-day runs don't grow without limit.
11. As the maintainer, I want to set the synthesis and classification output-token caps through env vars, so that a runaway response can't burn tokens.
12. As the maintainer, I want an optional separate model for `classifyTopics`, so that the simple classification step can use a cheaper model than synthesis.
13. As the maintainer, I want classification to fall back to the main model when no classify model is set, so that nothing changes unless I opt in.
14. As the maintainer, I want existing same-day **Story** payloads to omit `keyPoints` when an **Editorial Brief** is present, so that I don't pay for the same content twice.
15. As the maintainer, I want legacy **Story** records without an **Editorial Brief** to still send `keyPoints`, so that same-day merge still has content to work from.
16. As the maintainer, I want invalid values for any new env var to fail fast at startup with a clear message, so that a typo doesn't silently change cost or quality.
17. As the maintainer, I want the chat article-context budget to be set through env vars, so that I can shrink chat prompts.
18. As the maintainer, I want the chat history length to be set through an env var, so that long **ChatThread**s don't send ever-growing history.
19. As the maintainer, I want the chat output-token cap to be set through an env var, so that replies stay short and cheap.
20. As the maintainer, I want **DailyQuota** to stay the per-**User** guardrail on chat volume, so that cost control doesn't add a second, overlapping limit.
21. As the maintainer, I want the lower defaults to ship only after a measured baseline, so that I can show how much they saved.
22. As the maintainer, I want the new env vars documented next to the existing `INGEST_*` ones, so that I know what I can change on the VPS.
23. As a **Guest** or **User** reading the **Digest**, I want **Story** titles, summaries and **Editorial Brief**s to stay readable and grounded after the reductions, so that cutting cost doesn't make the product worse.
24. As a **User** in a **ChatThread**, I want answers to stay grounded and cited after the context reductions, so that shorter prompts don't cause hallucinated replies.
25. As a **User**, I want a chat reply cut off by the output cap to still end cleanly, so that I don't see broken citation markup.

## Implementation Decisions

- **Usage aggregation lives in the OpenRouter adapters.** The ingest JSON completer already gets `usage` on every response. Each **IngestRun** creates a usage accumulator and passes it into the `StorySynthesizer` built for that run. The pipeline reads it when the run ends (on success or failure) and logs `"Ingest AI usage summary"` with `{ runId, digestDate, model, byOperation: { classifyTopics, synthesizeTopic }, totals }`. Each operation bucket holds `{ calls, promptTokens, completionTokens, cost, callsMissingCost }`. The `StorySynthesizer` interface stays the same. Only its factory gains an optional accumulator or usage-sink parameter, so test fakes don't change.
- **New env knobs.** Each is parsed with the existing positive-int-env pattern (an invalid value throws at startup) and wired the same way as `INGEST_MAX_ARTICLES_PER_TOPIC`:
  - `INGEST_MAX_ARTICLE_PROMPT_CHARS`: **SourceArticle** text sent to synthesis.
  - `INGEST_CLASSIFY_EXCERPT_CHARS`: excerpt length sent to `classifyTopics`.
  - `INGEST_MAX_EXISTING_STORIES`: how many same-day **Story** records are sent as merge context.
  - `INGEST_SYNTHESIS_MAX_TOKENS` and `INGEST_CLASSIFY_MAX_TOKENS`: output caps.
  - `OPENROUTER_CLASSIFY_MODEL`: optional. When it is unset or blank, classification uses `OPENROUTER_MODEL`.
  - `CHAT_MAX_ARTICLE_CONTEXT_CHARS`, `CHAT_MAX_TOTAL_CONTEXT_CHARS`, `CHAT_MAX_HISTORY_MESSAGES` and `CHAT_MAX_TOKENS`.
- **Redundancy removal.** `ExistingStoryInput` serialization in the synthesis payload leaves out `keyPoints` whenever `brief` is present and non-empty. The same-day merge instruction text is unchanged: it already asks the model to output a full merged brief.
- **Defaults stay where they are until measured.** Ticket order is (1) usage summary, (2) env knobs at current defaults plus the `keyPoints` removal, (3) a separate ticket that lowers defaults. Ticket 3 records the measured baseline and the after numbers in its `## Answer`. Suggested starting values for ticket 3:

  | Limit | Current | Suggested |
  | --- | --- | --- |
  | Article prompt chars | 1,500 | 1,000 |
  | Existing stories | 20 | 10 |
  | Chat total context chars | 12,000 | 8,000 |
  | Chat history messages | 10 | 6 |
  | Chat max tokens | 2,048 | 1,024 |

  The measurements may justify different values.
- **The chat guardrail is DailyQuota.** It stays at its current default of 15 and remains configurable through `DAILY_QUOTA_LIMIT`. No new chat rate limiter is added.
- The reasoning config (`effort: low`, `exclude: true`) and the `gpt-oss-120b` default model are unchanged. ADR 0007 still holds.
- ADR 0005's per-**Topic** clustering and ADR 0008's same-day merge are unchanged. This spec only trims what is sent inside them.

## Testing Decisions

- A good test drives the pipeline through its public entry point and asserts on what crosses the external boundary: the payloads sent to the model and the log output. It doesn't assert on internal helpers or constants.
- **Seam 1: the OpenRouter adapters with `openai` mocked.** This is the existing approach in `openrouter-usage.test.ts` and `story-chat.test.ts`. The tests cover:
  - the usage accumulator summing across calls, including responses without `cost`
  - `keyPoints` being omitted from existing-story payloads only when a brief is present
  - each env knob changing the payload size or `max_tokens` sent
  - classification using `OPENROUTER_CLASSIFY_MODEL` when set, and the main model otherwise
- **Seam 2: `runIngestPipeline` with a fake `StorySynthesizer` and a capturing logger.** This is the existing approach in `ingest-synthesis.test.ts`. The tests check that exactly one `"Ingest AI usage summary"` line is logged per run, on both the success and failure paths, and that it carries the run id and **Digest** date.
- **Env parsing** gets unit tests modelled on the existing `parseMaxArticlesPerTopic` and `parseDailyQuotaLimit` tests: blank input returns the default, and invalid input throws.
- No live-model tests. Ticket 3 measures quality and cost by hand on real runs.

## Out of Scope

- Changing the ingest cron frequency (currently three runs a day). That is a **Digest** freshness decision, not a cost tweak, so it needs its own discussion if the measured savings fall short.
- Replacing OpenRouter or `gpt-oss-120b` as the main model.
- Caching chat replies, or semantic dedup of **ChatMessage** questions.
- Persisting usage to the database or building a cost dashboard. A log line is enough for now.
- Developer-side AI tooling usage (Claude Code subagents).
- Changing the **DailyQuota** default.

## Further Notes

- Each **IngestRun** already sends only newly deduplicated **SourceArticle**s, so the cost of later runs comes mostly from re-sent context: same-day **Story** records and **Storyline** candidates. The usage summary should confirm whether that context is the main cost.
- If ticket 3 can't reach about 50% without visible quality loss, the next options are fewer runs per day and a cheaper classify model. Both need a product decision first.
