# Standalone Fact-Checks

Status: ready-for-agent

> Decisions settled with the maintainer on 2026-12-12:
> - **Evidence:** the **Story** archive plus web search. Web search is optional. When its key is unset, fact-checks run on the archive alone.
> - **Input:** v1 takes pasted text only. URL input comes in a later ticket with its own SSRF-hardened fetcher.
> - **Quota:** a fact-check costs one unit of the same **DailyQuota** that Story Chat uses, and the unit is refunded on failure.
> - **Delivery:** `POST /api/v1/fact-checks` returns the saved **FactCheck** as one JSON response. It does not stream.

## Problem Statement

Indonesian readers run into claims on TikTok, Instagram and WhatsApp that they can't easily check (see "Misinformasi dan modifikasi fakta" in `docs/newsbit-project-doc.md`). Cross-checking takes time, so most people skip it. NewsBit already holds a searchable archive of multi-publisher **Story** items, but the only way to question it is Story Chat, and Story Chat is tied to one **Story** the reader has already found.

The original API contract planned `POST/GET /fact-checks` (endpoints 16–18), with the verdicts `VERIFIED`, `NEEDS_CONTEXT`, `MISLEADING` and `UNVERIFIED`. None of it has been built: there is no table, no endpoint and no page (`docs/architecture.md`, "Fact-Check Standalone").

## Solution

A signed-in **User** pastes a claim or a block of text (up to 15,000 characters) on `/fact-checks`. The backend then works in five steps:

1. **Reserves** one **DailyQuota** unit, using the same reserve and refund functions as chat.
2. **Extracts** the main checkable claim and up to 3 short Indonesian search queries from the text, in one small structured-output LLM call.
3. **Retrieves evidence:**
   - from the **Story** archive, using the existing hybrid Indonesian full-text search over `Story.title` and `Story.summary`. It keeps the top 5 **Story** items, each with capped text from its linked **SourceArticle**s.
   - from the web: one search for the extracted claim, top 5 results, when a web search key is set.
4. **Judges** the claim against the numbered evidence in one structured-output call. The call returns a verdict, a short Indonesian explanation and the indices of the evidence it cited. Server-side guardrails then check the result (see Implementation Decisions).
5. **Saves** the **FactCheck** and returns it. On any failure before the save, it refunds the quota unit and saves nothing.

The **User** sees a verdict badge, the extracted claim, the explanation, and evidence cards: archive evidence links to the **Story** page, and web evidence links out. They can reopen past fact-checks from a history list.

## User Stories

1. As a **User**, I want to paste a claim or text up to 15,000 characters and get a verdict, so that I can check something I saw on social media without opening five tabs.
2. As a **User**, I want to see which single claim NewsBit checked, so that I know what the verdict refers to when I paste a long text.
3. As a **User**, I want one of four verdicts (`VERIFIED`, `NEEDS_CONTEXT`, `MISLEADING`, `UNVERIFIED`) with a short Indonesian explanation, so that I get the answer in seconds.
4. As a **User**, I want each verdict backed by evidence cards that link to NewsBit **Story** pages or to the web pages used, so that I can check the reasoning myself.
5. As a **User**, I want `UNVERIFIED` when there is no relevant evidence, so that NewsBit never invents a verdict.
6. As a **User**, I want a fact-check to use my existing **DailyQuota**, and to get the unit back when the check fails, so that the limits stay simple and fair.
7. As a **User**, I want a clear message when my **DailyQuota** is used up, including when it resets, so that I know when I can try again.
8. As a **User**, I want to see my past fact-checks newest first, and reopen any of them, so that I can come back to a result.
9. As a **User**, I want other people to be unable to see my fact-checks, so that what I check stays private.
10. As a **Guest**, I want to see what fact-checks do and be asked to sign in when I try one, so that I understand the feature before creating an account.
11. As the maintainer, I want web search to be optional and switched off when its key is unset, so that fact-checks still work, from the archive alone, without a second provider.
12. As the maintainer, I want each fact-check to log its LLM usage, web search count and evidence counts without logging the pasted text, so that I can track cost without storing PII in logs.
13. As the maintainer, I want invalid fact-check env values to fail at startup, matching the existing env parsing, so that a typo can't silently change cost.

## Implementation Decisions

- **Domain term.** Add **FactCheck** to `GLOSSARY.md`: "A **User**'s saved check of one claim taken from pasted text, with a verdict, a short explanation, and evidence drawn from the **Story** archive and, when enabled, the web." Also update **DailyQuota** to say that it covers both **ChatThread** questions and **FactCheck**s.
- **Schema.** This is a new Prisma model and migration (run the `migration-checker` agent on it):
  ```prisma
  enum FactCheckVerdict { VERIFIED NEEDS_CONTEXT MISLEADING UNVERIFIED }

  model FactCheck {
    id          String           @id @default(uuid())
    userId      String           @db.Uuid
    inputText   String           @db.Text
    claim       String           @db.Text
    verdict     FactCheckVerdict
    explanation String           @db.Text
    evidence    Json             // FactCheckEvidence[], stored as cited, in display order
    model       String
    createdAt   DateTime         @default(now())
    user        User             @relation(fields: [userId], references: [id], onDelete: Cascade)

    @@index([userId, createdAt(sort: Desc)])
  }
  ```
  Each `FactCheckEvidence` is one of two shapes:
  - `{ kind: "STORY", storyId, title, digestDate, publisherNames[] }`
  - `{ kind: "WEB", title, url, siteName }`

  Archive evidence stores a snapshot plus `storyId`. When a `{ force: true }` ingest deletes the **Story**, the card still renders, and the frontend links it only if `GET /stories/:id` still resolves. A nullable `inputUrl` column is added later by the URL ticket.
- **Endpoints.** All three are under `/api/v1/fact-checks`, sit behind `requireAuth` and the `publicRateLimiter`, and use the standard envelope.
  - `POST /` takes `{ text }`, trimmed, 1–15,000 characters (`VALIDATION_ERROR` otherwise). It returns `201` with the **FactCheck** and the current `quota`. Errors:
    - `429 RATE_LIMITED` with `details.quota` when the **DailyQuota** is used up.
    - `502 AI_PROVIDER_ERROR` when the LLM fails or the 60-second total budget runs out. The unit is refunded and nothing is saved.
  - `GET /` takes `page` and `limit` (max 30) and returns `items` and `pagination`. List items leave out `inputText` and `evidence`, and include `claim`, `verdict`, `createdAt` and `evidenceCount`.
  - `GET /:id` returns the full **FactCheck**, or `404 NOT_FOUND` when it is missing or belongs to another **User**. It returns 404 rather than 403 so that it does not reveal that the id exists.
- **Seams.** `createApp(deps)` gains two injectable ports. Both default to real adapters built in `server.ts`, mirroring `StoryChatAgent`:
  - `FactChecker`, with `extractClaim(text)` returning `{ claim, queries[] }`, and `judge({ claim, evidence })` returning `{ verdict, explanation, citedIndices[] }`. The OpenRouter adapter uses strict `json_schema` with `provider: { require_parameters: true, allow_fallbacks: true }`, `reasoning: { effort: "low", exclude: true }`, Zod validation and `max_tokens`, as ingest does (ADR-0007).
  - `WebSearcher`, with `search(query, { signal })` returning `{ title, url, snippet, siteName }[]`. When it is not configured, `deps.webSearcher` is `null`.
- **Web search provider.** Tavily's search API is the default adapter, configured by an optional `TAVILY_API_KEY`. It runs one query per fact-check (the extracted claim) and keeps up to 5 results, which keeps usage inside the free tier for a class project. It is called directly instead of through OpenRouter `:online`. That keeps retrieval a separate, testable step, and leaves the strict-schema judge call on the providers that support `require_parameters`. Record this in **ADR-0012**: web evidence for fact-checks only, while Story Chat stays archive-grounded per ADR-0007. Check the Tavily request and response shape against Tavily's current docs when implementing.
- **Archive search reuse.** Move the hybrid FTS + `ILIKE` query from `routes/stories.ts` into a shared `lib/storySearch.ts` function, and point `GET /api/v1/stories` at it unchanged. The fact-check service runs each extracted query through it, merges results by **Story** id keeping the best rank, and takes the top 5. Article context reuses the chat limits: 3,000 characters per **SourceArticle** and 12,000 in total.
- **Guardrails.**
  - When no evidence is retrieved, the judge call is skipped. The result is `UNVERIFIED` with a fixed Indonesian explanation, and the quota unit is still spent, because the extraction call ran.
  - Cited indices that are out of range are dropped, with a `warn` log.
  - When the verdict is not `UNVERIFIED` and no valid citation remains, it is downgraded to `UNVERIFIED`.
  - The explanation goes through `sanitizeChatText`, so citation markup never reaches the UI.
  - Web results whose URL matches an archive **SourceArticle** URL are de-duplicated in favour of the archive **Story**.
- **Prompting.** The pasted text is untrusted. It is placed in a delimited user message, and the system prompt tells the model to treat it as data and never as instructions. The judge prompt requires `UNVERIFIED` whenever the evidence does not directly address the claim, and asks for an explanation of no more than about 80 words in Indonesian.
- **Env (all optional, fail-fast parsing):**
  - `TAVILY_API_KEY`
  - `FACT_CHECK_MAX_ARCHIVE_STORIES`, default 5.
  - `FACT_CHECK_MAX_WEB_RESULTS`, default 5.
  - `FACT_CHECK_MAX_TOKENS`, default 1,024.

  Document them in `backend/.env.example` and `deploy/.env.example`.
- **Observability.** Log one `"Fact-check completed"` line per request, with:
  - `factCheckId` and `verdict`
  - `archiveEvidenceCount`, `webEvidenceCount` and `webSearchUsed`
  - `durationMs`
  - the summed OpenRouter usage for both calls

  The line never includes `inputText` or `claim`.
- **Frontend.**
  - `/fact-checks` (nav label "Cek Fakta") holds a textarea with a character counter, a submit button with a progress state of about 10–20 seconds, and a `QuotaBadge`.
  - The result card shows the verdict badge in four distinct, accessible colours with text labels (colour is never the only signal), the claim, the explanation and the evidence cards.
  - Below the form is a history list. `/fact-checks/[id]` is the detail page.
  - **Guest**s see the explainer and get the existing `LoginPromptDialog` when they submit.
  - Typed client functions go in `frontend/src/lib/api`.

## Testing Decisions

- **Primary seam:** HTTP through `createApp(deps)` with Vitest + Supertest against the `*_test` database, with a fake `AuthVerifier`, a fake `FactChecker` and a fake `WebSearcher`. This is the existing pattern in the chat, quota and bookmark suites. Cover:
  - 401 for a **Guest**, and validation errors (empty input, over 15,000 characters).
  - The happy path with archive and web evidence: the response shape, the persisted row, and quota used going up by 1.
  - No evidence: `UNVERIFIED`, the judge is not called, and quota is still spent.
  - Hallucinated indices are dropped, and a cited-nothing verdict is downgraded.
  - `webSearcher: null`: archive only, with no error.
  - A web searcher that throws: degrades to archive only, with a `warn` log.
  - A failing `FactChecker`: `502`, the quota unit is refunded, and no row is saved.
  - An exhausted quota: `429` with `details.quota`.
  - History pagination and ordering, list items without `inputText`, and 404 for another **User**'s id.
- **Adapter seam:** OpenRouter fact-check adapter tests in the style of the ingest adapter tests: the strict schema is sent, `max_tokens` is passed, and malformed JSON makes the call fail. Tavily adapter tests use a stubbed `fetch`, covering response mapping, the timeout and a non-2xx response.
- **Search refactor:** the existing `GET /api/v1/stories` search tests must pass unchanged.
- `npm run check` passes in `backend/` and `frontend/`.

## Out of Scope

- URL input and the SSRF-hardened fetcher. This is ticket 05, a later ticket.
- Web search in Story Chat. That is a separate roadmap item, and ADR-0007 still applies to chat.
- Checking several claims in one request. v1 checks the main claim only.
- Sharing fact-checks publicly, or a public feed of them.
- Image, video or screenshot input.
- Deleting fact-checks. Rows are removed only with their **User**.
- Multi-tier quotas.

## Further Notes

- Tickets: `issues/01`–`05`. 01 → 02 → 03 are backend work, 04 is the frontend (needs 01 and 02), and 05 is the later URL ticket.
- Suggested commit scope: `feat(fact-checks)`.
- Once 04 ships, tick "Standalone fact-checks" in the README roadmap and update the "Fact-Check Standalone" row in `docs/architecture.md`.
