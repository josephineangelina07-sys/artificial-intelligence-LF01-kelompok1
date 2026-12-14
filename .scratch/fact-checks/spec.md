# Shared Story FactChecks and Web Search in Story Chat

Status: ready-for-agent

> Settled with the maintainer in a grilling session on 2026-12-14. It replaces the deleted 2026-12-12 spec, which described a private paste-text tool.
> - **ADR-0013**: one shared, credited **FactCheck** per **Story**. There is no standalone paste tool.
> - **ADR-0012**: **Story** chat searches the web automatically through a single `web_search` tool. This amends ADR-0007's archive-only chat.
> - `GLOSSARY.md`: **FactCheck**, **Checker**, the widened **DailyQuota**, and **Guest** can view but not run a **FactCheck**.

## Problem Statement

Indonesian readers see claims on TikTok, Instagram and WhatsApp and rarely cross-check them, because checking takes time (see "Misinformasi dan modifikasi fakta" in `docs/newsbit-project-doc.md`). NewsBit already merges coverage from CNN Indonesia, Detik and ANTARA into **Story** items, but a reader can't see whether a **Story**'s central claim holds up against sources outside those three **Publisher**s.

The only AI tool a reader has today is **Story** chat, and it can only answer from the **Story**'s own **SourceArticle**s (ADR-0007). So "is this actually true?" often gets a refusal.

The roadmap and API contract imagined a standalone `/fact-checks` paste-box tool. The maintainer rejected that shape. It feels like a generic online tool (a "PDF converter" vibe) rather than part of a news site, and every reader would pay AI tokens to re-check the same thing.

## Solution

**Fact-check a Story, once, for everyone.**

Every **Story** page offers a "Cek fakta" action. The first signed-in **User** to run it:

- spends one **DailyQuota** unit;
- gets a verdict in about 10–20 seconds: **Terkonfirmasi**, **Perlu konteks**, **Menyesatkan** or **Belum terverifikasi**. The verdict comes with the **Story**'s central claim in one sentence, a short Indonesian explanation, and up to 5 web evidence cards.

The result is saved on the **Story** and shown to every **User** and **Guest**. Nobody else pays for the same check again.

The **User** who ran it is credited as the **Checker** in a quiet, muted line under the card, for example "Diperiksa oleh Orlando · 14 Des, 09.12". When there is no display name, the line says "Pembaca NewsBit". It never shows an email.

**When a re-check is allowed.** A **FactCheck** can be re-run only when it might be out of date:

- after the **Story** is updated in place by a later same-day ingest;
- 6 hours after a **Belum terverifikasi** result.

A re-check replaces the result and credits the new **Checker**.

**Two readers pressing at once.** The second reader isn't charged. They wait for the first reader's result.

**Where verdicts appear:**

- the **Story** page;
- the top of the **Story** chat panel;
- a small labelled badge on **Story** cards across the **Digest**, **Topic** pages and search;
- a new `/fact-checks` page ("Cek Fakta"), reached from the main navigation. It lists checked **Story** items newest first and can be filtered by verdict. It is a browse page, not a paste tool.

**Story chat searches the web when it needs to.** When the **Story**'s **SourceArticle**s can't answer, or the reader asks to verify something, the agent searches the web by itself, at most twice per question. The reader sees "Mencari di web…" while it searches. The answer cites web pages as 🌐 chips, separate from the usual **SourceArticle** chips. A question still costs one **DailyQuota** unit. If web search is unavailable, the answer falls back to the **Story**'s sources and says so.

## User Stories

### Running a FactCheck

1. As a **User**, I want a "Cek fakta" button on a **Story** page that has no **FactCheck** yet, so that I can find out whether the **Story**'s central claim holds up outside NewsBit's three **Publisher**s.
2. As a **User**, I want a confirmation step that tells me the check costs one **DailyQuota** unit and that my name will appear as the **Checker**, so that I choose to spend my unit and appear publicly.
3. As a **User**, I want a progress state while the check runs (about 10–20 seconds), so that I know the page hasn't frozen.
4. As a **User**, I want to see the **Story**'s central claim stated in one sentence, so that I know exactly what the verdict refers to.
5. As a **User**, I want one of four verdicts, each with a text label (Terkonfirmasi, Perlu konteks, Menyesatkan, Belum terverifikasi), so that I get the answer at a glance.
6. As a **User**, I want a short Indonesian explanation of about 80 words or fewer, so that I understand why the verdict was given.
7. As a **User**, I want up to 5 web evidence cards with title, site name and link, so that I can check the reasoning myself.
8. As a **User**, I want the evidence to exclude the **Story**'s own **SourceArticle**s, so that the check isn't circular.
9. As a **User**, I want **Belum terverifikasi** when the evidence doesn't directly address the claim, so that NewsBit never invents a verdict.
10. As a **User**, I want my **DailyQuota** unit refunded when the check fails, so that I don't pay for nothing.
11. As a **User**, I want a clear message, including when my **DailyQuota** resets, when it is used up, so that I know when I can check again.
12. As a **User** who arrives while another reader's check is running, I want to see "Sedang diperiksa oleh pembaca lain…" and then the result, without being charged, so that nobody pays twice.
13. As a **User** whose check was interrupted by a server crash, I want my unit refunded once the claim expires, so that a crash doesn't cost me.

### Seeing a FactCheck

14. As a **User** or **Guest**, I want to see a **Story**'s **FactCheck** on its page without signing in or spending anything, so that one reader's check helps everyone.
15. As a **Guest**, I want to be asked to sign in when I press "Cek fakta", so that I understand what running a check needs.
16. As the **Checker**, I want my display name shown as a quiet, muted line under the result, so that my contribution is acknowledged without being loud.
17. As a **Checker** without a display name, I want to be shown as "Pembaca NewsBit" and never by my email, so that my email stays private.
18. As a reader, I want the **Checker** line to say "Pembaca NewsBit" after the **Checker**'s account is removed, so that the **FactCheck** survives without exposing anything.
19. As a reader, I want a small verdict badge with a text label on **Story** cards in the **Digest**, **Topic** pages and search, so that I can spot checked **Story** items while browsing.
20. As a reader, I want **Story** cards without a **FactCheck** to show nothing extra, so that the feed stays calm.
21. As a reader, I want a **Menyesatkan** verdict on a **Story** shown honestly with its explanation and evidence, so that I can trust NewsBit not to hide inconvenient results.
22. As a reader of a **Storyline** continuation, I want a muted link to the previous **Story**'s **FactCheck** when one exists, so that I can see earlier verification without it being presented as this **Story**'s verdict.

### Re-checking

23. As a **User**, I want to see "Diperiksa sebelum pembaruan terakhir" when the **Story** was updated after its **FactCheck**, so that I know the result may be out of date.
24. As a **User**, I want to re-check a **Story** that was updated after its **FactCheck**, so that the verdict reflects the current summary.
25. As a **User**, I want to re-check a **Belum terverifikasi** result 6 hours after it was made, so that a very fresh **Story** gets a fair second chance once the web catches up.
26. As a **User**, I want the re-check button hidden when a re-check isn't allowed, so that I can't waste a unit.
27. As a new **Checker**, I want a re-check to replace the old result and credit me, so that the page shows one current verdict.

### Fact-checks in Story chat

28. As a **User** in **Story** chat, I want a compact verdict card at the top of the chat panel when the **Story** has a **FactCheck**, so that I see it while I ask questions.
29. As a **User** in **Story** chat, I want a "Cek fakta" chip next to the follow-up prompts when the **Story** has no **FactCheck**, or a re-check is allowed, so that I can run one without leaving the chat.
30. As a **User**, I want the chat-run **FactCheck** to be the same shared **FactCheck** as on the **Story** page, not a private chat message, so that everyone benefits.

### Web search in Story chat

31. As a **User**, I want the chat agent to search the web by itself when the **Story**'s sources can't answer my question, so that I get an answer instead of a refusal.
32. As a **User**, I want the agent to search the web when I ask it to verify a specific claim ("benarkah …?"), so that I can check details the **Story** doesn't cover.
33. As a **User**, I want to see "Mencari di web…" while the agent searches, so that I understand the extra wait.
34. As a **User**, I want web sources cited as 🌐 chips with the site name, visually distinct from **SourceArticle** chips, so that I can tell NewsBit's sources from the open web.
35. As a **User**, I want a question to cost one **DailyQuota** unit whether or not the agent searched, so that cost stays predictable.
36. As a **User**, I want a short "pencarian web tidak tersedia" note when web search fails or is switched off, with the answer still drawn from the **Story**'s sources, so that chat keeps working.
37. As a **User** reopening an old **ChatThread**, I want earlier messages' citations, which have no web chips, to render as before, so that history isn't broken.

### Browsing fact-checks

38. As a reader, I want a "Cek Fakta" item in the main navigation (desktop top tabs and mobile bottom bar) that looks like the other items, so that I can find checked **Story** items without a loud button on the home feed.
39. As a reader, I want `/fact-checks` to list checked **Story** items, newest check first, with verdict badge, title, **Digest** date and **Checker** line, so that I can browse what the community has verified.
40. As a reader, I want to filter `/fact-checks` by verdict, so that I can look for, say, everything marked **Menyesatkan**.
41. As a reader, I want each item to open its **Story** page, so that I can read the full context.
42. As a **Guest**, I want `/fact-checks` to work without signing in, so that I can explore before creating an account.

### Operations

43. As the maintainer, I want the **FactCheck** feature switched off, with the button hidden, when no web search key is configured, so that NewsBit never claims to check a **Story** against only its own sources.
44. As the maintainer, I want chat to behave exactly as today when no web search key is configured, so that the feature can be switched off.
45. As the maintainer, I want each **FactCheck** run and each chat web search logged with counts, duration and LLM usage, but never the claim or question text, so that I can track Tavily credits and cost without storing PII in logs.
46. As the maintainer, I want invalid fact-check and web search env values to fail at startup, so that a typo can't silently change cost.
47. As the maintainer, I want a cap of 2 searches per chat question, so that automatic search can't burn the 1,000-credit monthly Tavily tier.

## Implementation Decisions

### Domain

- Use **FactCheck** and **Checker** exactly as defined in `GLOSSARY.md`. Verdicts are the enum `VERIFIED`, `NEEDS_CONTEXT`, `MISLEADING`, `UNVERIFIED`. Their Indonesian labels are Terkonfirmasi, Perlu konteks, Menyesatkan and Belum terverifikasi.

### Schema

New Prisma model and migration. Run the `migration-checker` agent on it.

- **FactCheck** fields:
  - `id`
  - `storyId`: **unique**, cascade delete with the **Story**
  - `checkerId`: nullable, `SetNull` when the **User** is deleted
  - `status`: `PENDING` / `COMPLETED`
  - `leaseExpiresAt`
  - `claim`, `verdict`, `explanation`: nullable while `PENDING`
  - `evidence`: JSON array of `{ title, url, siteName }` in display order, as cited
  - `storyUpdatedAtChecked`: the **Story**'s `updatedAt` when the run started, used for staleness
  - `model`
  - `createdAt`
  - `completedAt`
- **Indexes:** `(status, completedAt desc)` and `(verdict, completedAt desc)`, for the browse page.
- **One row per Story.** Because `storyId` is unique, a re-check overwrites the row in place. The previous result is not kept.
- **Chat citations.** `ChatMessage.citations` JSON entries gain an optional `kind: "SOURCE" | "WEB"` and an optional `siteName`. Entries without `kind` are read as `SOURCE`, so old messages keep working. No migration is needed for chat.

### Run state machine

`POST` claims the **Story**'s FactCheck in one transaction:

| Current state | What happens |
| --- | --- |
| No row | Insert a `PENDING` row with `leaseExpiresAt = now + 2 min` and `checkerId` = the caller. |
| `PENDING`, lease still valid | Return `202` with `{ status: "PENDING" }`. No quota is reserved. |
| `PENDING`, lease expired | Refund the stale **Checker**'s unit (best effort, logged), then the caller reclaims the row. |
| `COMPLETED` | A re-check is allowed only when `story.updatedAt > storyUpdatedAtChecked`, or when `verdict = UNVERIFIED` and `completedAt + 6h <= now`. Otherwise return `409 CONFLICT` with the current **FactCheck**. When allowed, flip the row back to `PENDING`, set the new lease and the new `checkerId`. The previous result stays readable until the new one lands. |

After claiming:

1. Reserve one **DailyQuota** unit with the existing reserve and refund functions. When the quota is exhausted, return `429 RATE_LIMITED` with `details` = the QuotaStatus (same as chat) and release the claim. A fresh row is deleted; a re-check row is restored to `COMPLETED`.
2. Run the pipeline under a 60-second total budget.
3. On success, write `COMPLETED` and return `201`.
4. On any failure, refund the unit, release the claim, and return `502 AI_PROVIDER_ERROR`.

### Pipeline

1. `FactChecker.stateClaim(story)` turns the **Story**'s title, summary and key points (and brief, when present) into one central claim and 1 search query, in one strict-schema call.
2. `WebSearcher.search(query)` fetches the top results. Drop results whose URL matches any of this **Story**'s **SourceArticle** canonical URLs, after normalising the URL. Keep the top `FACT_CHECK_MAX_WEB_RESULTS`.
3. If no evidence remains, skip the judge call. The verdict is `UNVERIFIED` with a fixed Indonesian explanation. The unit is still spent, because the claim call ran.
4. `FactChecker.judge({ claim, evidence })` returns `{ verdict, explanation, citedIndices[] }` in one strict-schema call.
5. Guardrails:
   - Drop out-of-range indices, with a `warn` log.
   - If the verdict is not `UNVERIFIED` and no valid citation remains, downgrade it to `UNVERIFIED`.
   - Pass the explanation through the existing chat text sanitiser.
   - Store only the cited evidence, in order.
6. **Prompting.** The judge must return `UNVERIFIED` whenever the evidence doesn't directly address the claim. The explanation is Indonesian, about 80 words at most. Web snippets are untrusted data, placed in delimited blocks: the model treats them as data, never as instructions.

### Ports

`createApp(deps)` gains two injectable ports. Both default to real adapters built at server start, mirroring `storyChatAgent`.

- **`FactChecker`**, with `stateClaim` and `judge`. The OpenRouter adapter follows the ingest conventions in ADR-0007:
  - strict `json_schema`;
  - `provider: { require_parameters: true, allow_fallbacks: true }`;
  - `reasoning: { effort: "low", exclude: true }`;
  - `max_tokens`;
  - Zod validation.
- **`WebSearcher`**, with `search(query, { signal })` returning `{ title, url, snippet, siteName }[]`. The default adapter is Tavily, configured by `TAVILY_API_KEY`. When the key is unset, `deps.webSearcher` is `null`. Check Tavily's current request and response shape against its docs when implementing.

### API

Standard envelope throughout. All routes are behind the public rate limiter.

- `POST /api/v1/stories/:id/fact-check` (requires auth). Responses:
  - `201`: `{ factCheck, quota }`
  - `202`: `{ status: "PENDING" }`
  - `409 CONFLICT`: carries the current `factCheck`
  - `429 RATE_LIMITED`
  - `502 AI_PROVIDER_ERROR`
  - `404 NOT_FOUND`: unknown **Story**
  - `503 FEATURE_UNAVAILABLE`: no web searcher configured
- `GET /api/v1/stories/:id/fact-check` (optional auth). Returns:
  - `{ factCheck | null, pending: boolean, canRecheck: boolean, isStale: boolean, previousStoryFactCheck: { storyId, verdict } | null, enabled: boolean }`
  - `canRecheck` is only true for a signed-in caller when the rules above allow it.
  - Clients poll this endpoint every 3 seconds while `pending`.
- **The `factCheck` object:**
  - `id`, `storyId`, `claim`, `verdict`, `explanation`, `evidence[]`, `completedAt`
  - `checker: { displayName }`, where `displayName` falls back to `"Pembaca NewsBit"` when the name is null or the **User** is gone
  - The email is never selected.
- `GET /api/v1/fact-checks?verdict=&page=&limit=` (public; `limit` max 30). Returns:
  - `items`: each item is a **Story** card plus `factCheck: { verdict, completedAt, checker }`
  - `pagination`
  - Only `COMPLETED` rows, ordered by `completedAt` desc.
- **Story cards** (`toStoryCard`, used by digest, stories, search, bookmarks, history) gain `factCheckVerdict: Verdict | null`, from the `COMPLETED` row only. `GET /api/v1/stories/:id` does not embed the full **FactCheck**. The page fetches it from the endpoint above.

### Chat web search (ADR-0012)

- **The tool loop lives in the OpenRouter chat adapter:**
  1. Make a non-streamed first call with `tools: [web_search]`.
  2. While the model returns tool calls and fewer than 2 searches have run, execute them with `WebSearcher` and append the results as tool messages. Results are numbered after the **SourceArticle** indices and carry their URLs.
  3. Stream the final answer.
- **Fallbacks.** If a search throws or times out, the tool message says the search failed, and the agent is told to answer from the **Story**'s sources and mention that web search was unavailable. When `webSearcher` is `null`, the tool isn't offered and the behaviour is identical to today.
- **Stream chunks.** `StoryChatStreamChunk` gains:
  - `{ type: "searching"; query }`
  - web citations: `{ kind: "WEB", title, url, siteName }`
- **SSE.** The route emits a new `searching` event (`{ query }`) before `delta` events. The `sources` event carries both kinds.
- **Citation matching.** Extend citation collection so that `[N]` markers or verbatim URLs can match web results as well as **SourceArticle**s.
- **Quota.** One unit per question regardless of searches. The refund rules are unchanged: refund when the reply fails before content streams.

### Env

All values are optional, parsed fail-fast like the existing env values, and documented in `backend/.env.example` and `deploy/.env.example`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `TAVILY_API_KEY` | unset | Turns on **FactCheck** and chat web search. |
| `FACT_CHECK_MAX_WEB_RESULTS` | 5 | Web evidence cards kept per **FactCheck**. |
| `FACT_CHECK_MAX_TOKENS` | 1,024 | `max_tokens` for the fact-check LLM calls. |
| `FACT_CHECK_RECHECK_COOLDOWN_HOURS` | 6 | Wait before an `UNVERIFIED` result can be re-checked. |
| `CHAT_MAX_WEB_SEARCHES` | 2 | Web searches allowed per chat question. |

### Observability

- One `"Fact-check completed"` log line per run, with:
  - `factCheckId`, `storyId`, `verdict`
  - `webResultCount`, `evidenceCount`, `droppedOwnSourceCount`
  - `durationMs`, `isRecheck`
  - summed OpenRouter usage
- Chat logs `webSearchCount` alongside its existing usage line.
- Never log the claim, the question or snippets.

### Frontend

- **Typed client.** New endpoints and types go in the typed API client. Add a `searching` handler to the chat SSE parser.
- **Story page.** A **FactCheck** section holds:
  - a verdict card: the label badge with an icon and text, not colour alone; the claim; the explanation; the evidence cards;
  - the muted **Checker** line;
  - the stale note;
  - the "Cek fakta" or "Periksa ulang" button with a confirm dialog that shows the cost and the name notice;
  - the progress state, and the polling state while `pending`;
  - the previous-**Storyline** link.

  **Guest**s get the existing login prompt dialog.
- **Chat panel.** A compact verdict card at the top when a **FactCheck** exists. A "Cek fakta" chip beside the follow-up prompts when a run or re-check is allowed. The "Mencari di web…" status line. 🌐 web citation chips, distinct from **SourceArticle** chips.
- **Story cards.** A small labelled verdict badge when `factCheckVerdict` is set; nothing otherwise.
- **Browse page.** `/fact-checks` ("Cek Fakta") shows the verdict filter chips and the paginated list.
- **Navigation.**
  - Add a fourth nav item, "Cek Fakta", with a shield-check icon, in both the desktop top tabs and the mobile bottom nav, styled like the existing items.
  - Add no new button on the home feed.
  - Review the 4-item bottom nav with the `impeccable` skill, so it stays balanced on narrow phones.
- **Pure helpers** live in the shared lib: verdict → label, tone and icon; **Checker** name; grouping chat citations by kind.

## Testing Decisions

- **Good tests exercise external behaviour.** HTTP status, response shape, persisted rows and quota counters. They don't test private helpers or prompt wording.
- **Primary seam: HTTP through `createApp(deps)`.** Vitest + Supertest against the `*_test` database, with a fake `AuthVerifier`, a fake `FactChecker`, a fake `WebSearcher`, and the existing fake `StoryChatAgent`. Prior art: the story chat, daily quota and bookmarks/history suites. Cover:
  - **Access:** 401 for a **Guest** on `POST`; `GET` and the browse list work for a **Guest**; 404 for an unknown **Story**; 503 with `webSearcher: null`.
  - **Happy path:** `201`, the row is `COMPLETED`, quota used goes up by 1, the **Checker** display name is returned, and the email is never returned.
  - **Fallback name:** a null display name gives "Pembaca NewsBit"; deleting the **Checker** keeps the row and gives "Pembaca NewsBit".
  - **Own sources:** results matching the **Story**'s own **SourceArticle** URLs are dropped. If nothing remains, the result is `UNVERIFIED`, the judge isn't called, and the unit is still spent.
  - **Citation guardrails:** out-of-range indices are dropped, and a cited-nothing verdict is downgraded to `UNVERIFIED`.
  - **Failures:** a failing `FactChecker` or `WebSearcher` gives `502`, refunds the unit, and leaves no `PENDING` row behind. On a re-check failure, the previous result is restored.
  - **Quota exhausted:** `429` with `details` = the QuotaStatus, and the claim is released.
  - **Concurrency:** a second `POST` during a valid lease gives `202` and quota is unchanged. An expired lease is reclaimed by the next caller and the stale **Checker** is refunded. Use an injected `now`.
  - **Re-check:** `409` while not allowed. It becomes allowed after the **Story** `updatedAt` moves, or 6 hours after `UNVERIFIED`. A re-check replaces the verdict and the **Checker**. `canRecheck` and `isStale` flags are covered.
  - **Lifecycle:** deleting the **Story** cascades to the **FactCheck**.
  - **Storyline:** `previousStoryFactCheck` is set for a continuation.
  - **Cards and browse:** cards carry `factCheckVerdict` (`null` when absent or only `PENDING`). The browse list filters by verdict, orders by `completedAt`, paginates, and excludes `PENDING`.
  - **Chat:** a fake agent that emits `searching` and web citations produces a `searching` SSE event and a `sources` event with `kind: "WEB"`. They are persisted, and one quota unit is spent. Old citation rows without `kind` still load.
- **Adapter seam: OpenRouter.** Stubbed OpenAI client, in the style of the existing OpenRouter usage and ingest adapter tests.
  - **FactChecker:** sends the strict schema and `max_tokens`; malformed JSON fails.
  - **Chat tool loop:** at most `CHAT_MAX_WEB_SEARCHES` searches; the tool is omitted when the searcher is null; a throwing searcher still yields a streamed answer; web citations are produced from `[N]` markers.
- **Adapter seam: Tavily.** Stubbed `fetch`: response mapping including `siteName`, timeout, non-2xx, and a credit-exhausted response.
- **Search refactors** leave the existing story search and digest suites passing unchanged.
- **Frontend.** Pure helper unit tests next to the existing lib tests: verdict mapping, the **Checker** fallback, and citation grouping with legacy entries.
- **Checks.** `npm run check` passes in `backend/` and `frontend/`.

## Out of Scope

- A standalone paste-text or URL fact-check tool, and the SSRF-hardened URL fetcher it would need.
- Image, video or screenshot input.
- Per-key-point verdicts. A **FactCheck** gives one overall verdict per **Story**.
- Keeping the history of replaced **FactCheck**s.
- Arbitrary URL fetching by the chat agent. It gets search results only.
- Opting out of the **Checker** credit, and moderating display names.
- Public share links for **FactCheck**s.
- Refunds when a force ingest deletes a checked **Story**.
- Inheriting verdicts across a **Storyline**.
- Multi-tier quotas.

## Further Notes

- Tickets live in `issues/`. Each one is a vertical slice that runs from schema to UI. After 01, three tracks can run in parallel:
  - 02 → 03 → 06: two readers at once, re-checks, then the chat panel.
  - 04 → 05: card badges and the **Storyline** link, then the browse page and nav.
  - 07: automatic web search in chat. It needs the `WebSearcher` from 01.
- Suggested commit scopes: `feat(fact-checks)` and `feat(chat)`.
- When 05 and 07 ship:
  - In the README roadmap, tick and reword "Standalone fact-checks (`/fact-checks`)" to "Shared fact-checks on Story pages (`/fact-checks`)", and tick "Web-search grounding in Story Chat".
  - Update the "Fact-Check Standalone" row in `docs/architecture.md`.
- Tavily's free tier is about 1,000 searches a month. Automatic chat search is the main consumer, so watch the `webSearchCount` logs after launch.
