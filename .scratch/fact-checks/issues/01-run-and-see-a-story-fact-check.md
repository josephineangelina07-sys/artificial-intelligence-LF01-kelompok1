# 01: Run and see a FactCheck on a Story page

**What to build:** On a **Story** page, a signed-in **User** presses "Cek fakta", confirms that it costs one **DailyQuota** unit and that their name will be shown, and about 10–20 seconds later sees:
- the **Story**'s central claim;
- a verdict badge with icon and text label (Terkonfirmasi, Perlu konteks, Menyesatkan, Belum terverifikasi);
- a short Indonesian explanation;
- up to 5 web evidence cards;
- a quiet, muted **Checker** line ("Diperiksa oleh Orlando · 14 Des, 09.12").

Every **User** and **Guest** who opens the **Story** afterwards sees the same result for free. **Guest**s pressing the button get the login prompt. Without a web search key, the feature is hidden.

This ticket is the single-runner path. Handling two readers at once is ticket 02; re-checks are ticket 03. See spec: `../spec.md` (Schema, Run state machine, Pipeline, Ports, API, Env, Observability, Frontend). This ticket also covers ADR-0013.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Prisma `FactCheck` model and migration, as in the spec:
  - unique `storyId`, cascade delete with the **Story**;
  - nullable `checkerId`, `SetNull` when the **User** is deleted;
  - `PENDING`/`COMPLETED` status with `leaseExpiresAt`;
  - `storyUpdatedAtChecked`, evidence JSON, and the browse indexes.

  The `migration-checker` agent passes it.
- [ ] `FactChecker` and `WebSearcher` ports are injectable through `createApp(deps)`, and the real adapters are built at server start. `webSearcher` is `null` when `TAVILY_API_KEY` is unset.
- [ ] The OpenRouter `FactChecker` adapter (`stateClaim`, `judge`) follows ADR-0007's conventions: strict `json_schema`, `require_parameters`, low reasoning excluded, `max_tokens`, and Zod validation. Web snippets are delimited as untrusted data.
- [ ] The Tavily `WebSearcher` adapter returns `{ title, url, snippet, siteName }`, honours the abort signal and a timeout, and throws on non-2xx and credit-exhausted responses. Verify the request and response shape against Tavily's current docs.
- [ ] `POST /api/v1/stories/:id/fact-check` (requires auth). Responses:
  - `201 { factCheck, quota }`
  - `409 CONFLICT` with the current `factCheck` when one is already `COMPLETED`
  - `429 RATE_LIMITED` with `details` = the QuotaStatus (same as chat), with no row left behind
  - `502 AI_PROVIDER_ERROR`, refunding the unit and leaving no `PENDING` row
  - `404` for an unknown **Story**
  - `503 FEATURE_UNAVAILABLE` when there is no web searcher
- [ ] Guardrails:
  - Evidence matching the **Story**'s own **SourceArticle** URLs is dropped, after normalising the URL.
  - No evidence gives `UNVERIFIED` with a fixed Indonesian explanation; the judge isn't called and the unit is still spent.
  - Out-of-range cited indices are dropped, with a `warn` log.
  - A cited-nothing verdict is downgraded to `UNVERIFIED`.
  - The explanation is sanitised.
  - Only cited evidence is stored, in order.
  - Everything runs under a 60-second total budget.
- [ ] `GET /api/v1/stories/:id/fact-check` (optional auth, open to **Guest**s) returns `{ factCheck | null, pending, enabled }`.
- [ ] The `factCheck` object includes `checker: { displayName }`, falling back to "Pembaca NewsBit" when the name is null or the **User** was deleted. The email is never selected.
- [ ] Env values `TAVILY_API_KEY`, `FACT_CHECK_MAX_WEB_RESULTS` and `FACT_CHECK_MAX_TOKENS` are parsed fail-fast and documented in `backend/.env.example` and `deploy/.env.example`.
- [ ] One `"Fact-check completed"` log line per run, with the counts, `durationMs` and summed usage from the spec. It never includes the claim or snippets.
- [ ] Frontend:
  - typed API client functions and types for both endpoints;
  - pure helpers (verdict → label, tone and icon; **Checker** display text; completed time in WIB) with unit tests next to the existing lib tests;
  - a **Story** page **FactCheck** section with the empty state and "Cek fakta" button, the confirm dialog ("Pemeriksaan ini memakai 1 kuota harian" and "Nama kamu akan tampil sebagai pemeriksa"), the progress state, and the result card;
  - error handling: `409` shows the returned result, `429` shows the quota message with reset time (matching chat), and `502` is a retryable error;
  - the quota badge updates after a run;
  - the section is hidden when `enabled` is false, and **Guest**s get the existing login prompt dialog.
- [ ] Verdict colours are distinct, meet contrast requirements, and are never the only signal. Review the section with the `impeccable` skill.
- [ ] HTTP tests through `createApp(deps)` with fake `FactChecker`, `WebSearcher` and `AuthVerifier`, covering every backend bullet above, including **Story** deletion cascading and **User** deletion keeping the row with the fallback name.
- [ ] Adapter tests: the OpenRouter `FactChecker` with a stubbed client (schema sent, `max_tokens`, malformed JSON fails), and Tavily with a stubbed `fetch`.
- [ ] `npm run check` passes in `backend/`; `npm run check` and `npm test` pass in `frontend/`.

## Comments

**2026-12-14, implementation.** Built by two Sonnet subagents, one for the backend and one for the frontend, against a fixed API contract. Afterwards a migration check, a code review, and a fetch of Tavily's docs were run.

- **Migration:** `20261214090000_add_fact_check`. The `migration-checker` result is SAFE: purely additive, Story FK cascades, User FK `SET NULL`.
- **Backend:** a fact-check module (config, OpenRouter `FactChecker`, Tavily `WebSearcher`, pipeline) and a fact-check router mounted under `/api/v1/stories`. New error code `FEATURE_UNAVAILABLE`.
  - `citedIndices` are 1-based.
  - Tavily is asked for 10 results so that dropping own sources still leaves candidates. The request uses `topic: "general"` and `country: "indonesia"`.
- **Frontend:** a `FactCheckSection` on the Story page, placed after the editorial brief with anchor `#cek-fakta`. Also added: verdict and Checker helpers with tests, and a small quota-sync event so the chat quota badge updates after a run.
- **Review fixes applied:**
  - Prompt snippets are collapsed to one line, so a snippet can't forge extra lines.
  - The confirm dialog no longer steals focus back on re-render, and it restores focus when it closes.
  - The spec's 429 wording is corrected: `details` is the QuotaStatus itself.
- **Results:** `npm run check` in `backend/` passes, 206 of 206 tests, run with `DATABASE_URL` pointed at the local `newsbit_test`. `npm run check` and `npm test` in `frontend/` pass, 60 of 60.

Known gaps:
- **Do not deploy without ticket 02.** A process crash mid-run leaves a `PENDING` row that nothing reclaims yet, so that Story's button stays disabled.
- **Pending state:** the frontend shows "muat ulang halaman" until ticket 02 adds polling.
- **Retry:** "Coba lagi" after a 502 skips the confirm dialog. The unit was refunded, so this is acceptable for now.
- **Verdict colours** are hard-coded hex values. Their contrast hasn't been measured and the `impeccable` design pass hasn't been run.
- **Not yet manually checked** in a browser or with a real Tavily key.
