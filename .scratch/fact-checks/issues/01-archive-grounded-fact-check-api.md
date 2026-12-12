# 01: Archive-grounded fact-check API (text input)

**What to build:** `POST /api/v1/fact-checks`. A signed-in **User** posts pasted text, and the backend reserves one **DailyQuota** unit, extracts the main claim and search queries, retrieves evidence from the **Story** archive, judges the claim, and saves and returns a **FactCheck**. This ticket has no web search (that is ticket 03) and no history endpoints (ticket 02). See spec: `../spec.md`.

**Blocked by:** None

**Status:** ready-for-agent

- [ ] `GLOSSARY.md` gains **FactCheck**, and **DailyQuota** is updated to cover **FactCheck**s.
- [ ] A Prisma `FactCheckVerdict` enum and a `FactCheck` model, as in the spec, with a migration and a `User.factChecks` relation. Run the `migration-checker` agent on the migration.
- [ ] The hybrid FTS + `ILIKE` search moves from `routes/stories.ts` into `lib/storySearch.ts`. The existing `GET /api/v1/stories` tests pass unchanged.
- [ ] A `FactChecker` port (`extractClaim` and `judge`) is injected through `createApp(deps)`. The default OpenRouter adapter uses strict `json_schema`, `require_parameters`, low or excluded reasoning, `max_tokens` (`FACT_CHECK_MAX_TOKENS`, default 1,024) and Zod validation.
- [ ] The system prompts treat the pasted text as untrusted data, require `UNVERIFIED` when the evidence does not address the claim, and ask for an Indonesian explanation of no more than about 80 words.
- [ ] The service runs each query through `storySearch`, merges results by **Story** id, keeps the top `FACT_CHECK_MAX_ARCHIVE_STORIES` (default 5), and builds numbered evidence that includes capped **SourceArticle** text, reusing the chat context caps.
- [ ] The guardrails from the spec:
  - Zero evidence skips the judge and returns `UNVERIFIED` with a fixed explanation, and the quota is still spent.
  - Out-of-range indices are dropped with a `warn` log.
  - A non-`UNVERIFIED` verdict with no valid citation is downgraded.
  - The explanation goes through `sanitizeChatText`.
- [ ] `POST /` takes `{ text }`, trimmed, 1–15,000 characters, behind `requireAuth` and `publicRateLimiter`. It returns `201 { factCheck, quota }`.
- [ ] Quota uses `reserveDailyQuota` and `refundDailyQuota`. It returns `429 RATE_LIMITED` with `details.quota` when the quota is used up. Any failure before the save, including the 60-second total timeout, returns `502 AI_PROVIDER_ERROR` with a refund and no row saved.
- [ ] One `"Fact-check completed"` log line, with no `inputText` or `claim`.
- [ ] The env vars are parsed fail-fast and documented in `backend/.env.example` and `deploy/.env.example`.
- [ ] HTTP tests with a fake `AuthVerifier` and a fake `FactChecker` cover:
  - 401 and validation errors
  - the happy path and the persisted row
  - no evidence
  - dropped indices and the downgrade
  - a failure followed by a refund
  - `429`
- [ ] Adapter tests cover the schema sent, `max_tokens`, and malformed JSON.
- [ ] `npm run check` passes in `backend/`.
