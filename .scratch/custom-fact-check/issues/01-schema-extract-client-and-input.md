# 01: Custom FactCheck record, page extractor and input rules (prefactor)

**What to build:** The storage, extractor and pure input rules the rest builds on. Nothing is user-visible yet. See `.scratch/custom-fact-check/spec.md` and ADR-0016.

**Blocked by:** None (can start immediately)

**Status:** done

- [x] A `CustomFactCheck` model exists (owner User with cascade, input kind `URL`/`TEXT`, normalised source URL, capped input text, title, status `PENDING`/`COMPLETED`/`FAILED`, failure reason, lease, units charged, refunded flag, result fields mirroring `FactCheck`, expiry), with an index on user and creation time, and `migration-checker` reviewed the migration
- [x] `PageExtractor` with a Tavily Extract implementation beside `tavily.ts` (timeout, zod-parsed response, injectable fetch); wiring in `app.ts` (off without `TAVILY_API_KEY`) lands in ticket 02, where it is first used
- [x] Pure input module: URL rules (http/https only, no credentials, no IP literal or localhost, length cap, normalised), text length rules, and building `FactCheckStoryInput` from a page or text, with the text sent to the model strictly as data
- [x] `STANDALONE_FACT_CHECK_QUOTA_COST` (default 4), text limit and retention are configurable in `lib/factCheck/config.ts`
- [x] Unit tests for the input module and the extractor client against a fake fetch

## Comments

- The partial unique index `CustomFactCheck_one_pending_per_user_key` (one PENDING row per User) is in the migration, so ticket 03's 409 is backed by the database.
- Extraction is capped at 30 s and the whole run at 90 s (`STANDALONE_FACT_CHECK_TOTAL_BUDGET_MS`), with a 3-minute lease. The cost is `STANDALONE_FACT_CHECK_QUOTA_COST`, default 4.
