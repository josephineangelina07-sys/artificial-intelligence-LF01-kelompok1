# 01: Custom FactCheck record, page extractor and input rules (prefactor)

**What to build:** The storage, extractor and pure input rules the rest builds on. Nothing is user-visible yet. See `.scratch/custom-fact-check/spec.md` and ADR-0016.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] A `CustomFactCheck` model exists (owner User with cascade, input kind `URL`/`TEXT`, normalised source URL, capped input text, title, status `PENDING`/`COMPLETED`/`FAILED`, failure reason, lease, units charged, refunded flag, result fields mirroring `FactCheck`, expiry), with an index on user and creation time, and `migration-checker` reviewed the migration
- [ ] `PageExtractor` with a Tavily Extract implementation beside `tavily.ts` (timeout, zod-parsed response, injectable fetch), wired in `app.ts` and disabled without `TAVILY_API_KEY`
- [ ] Pure input module: URL rules (http/https only, no credentials, no IP literal or localhost, length cap, normalised), text length rules, and building `FactCheckStoryInput` from a page or text, with the text sent to the model strictly as data
- [ ] `STANDALONE_FACT_CHECK_QUOTA_COST` (default 4), text limit and retention are configurable in `lib/factCheck/config.ts`
- [ ] Unit tests for the input module and the extractor client against a fake fetch
