# 01: Ingest AI usage summary per IngestRun

**What to build:** Every **IngestRun** writes one `"Ingest AI usage summary"` log line when it ends, whether it succeeded or failed partway. The maintainer can then read what a single run cost without summing per-call `"OpenRouter completion usage"` lines by hand. The line includes the run id, the **Digest** date and the model. It also includes per-operation buckets (`classifyTopics`, `synthesizeTopic`) and totals. Each bucket holds `calls`, `promptTokens`, `completionTokens`, `cost` and `callsMissingCost`.

Usage is collected in the OpenRouter ingest adapter through an accumulator, or usage sink, passed to the `StorySynthesizer` factory for that run. The `StorySynthesizer` interface itself stays the same, so existing test fakes keep working. See spec: `../spec.md`.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Each IngestRun logs exactly one `"Ingest AI usage summary"` line, on both the success path and the failure path.
- [ ] The summary includes `runId`, `digestDate`, `model`, `byOperation.classifyTopics`, `byOperation.synthesizeTopic` and `totals`.
- [ ] Tokens and cost are summed across all calls in the run. A response without `cost` increments `callsMissingCost` and adds nothing to `cost`.
- [ ] A run where no AI call is made, because there are no new **SourceArticle**s, still logs a summary with zero counts.
- [ ] The existing per-call usage log lines are unchanged.
- [ ] Adapter test with mocked `openai` (same pattern as the existing OpenRouter usage test): the accumulator sums several calls correctly, including calls with missing cost.
- [ ] Pipeline test via `runIngestPipeline` with a fake `StorySynthesizer` and a capturing logger: exactly one summary line per run, with the correct `runId` and `digestDate`, on both success and failure.
- [ ] `npm run check` passes in `backend/`.
