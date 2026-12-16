# Private, paid Custom Digests for Custom Topics

Status: ready-for-agent

> Settled with the maintainer in a grilling session on 2026-12-16.
> - **ADR-0015**: private, paid, one-day **Custom Digest** per **Custom Topic** request, kept 30 days. Replaces ADR-0003's deferral of on-demand custom topics, and deliberately differs from ADR-0013's shared, credited **FactCheck**.
> - `GLOSSARY.md`: new **Custom Topic** and **Custom Digest**; **DailyQuota**, **Story**, **SourceArticle** and **FactCheck** widened for the private variant.

## Problem Statement

A **User** can only read news sorted into the 8 canonical **Topic**s. When they follow something narrower, such as "banjir Jakarta", "IHSG" or "Timnas U-23", they have to scan several Topics and hope the daily ingest happened to pick it up. There is no way to ask NewsBit to cover a subject they choose, with the same multi-source synthesis, chat and FactCheck they get on the **Digest**.

## Solution

A signed-in **User** opens a new "Topik Kustom" page, types a short subject, and spends 5 **DailyQuota** units to request it. NewsBit runs a dedicated background ingest: it searches the 3 **Publisher**s' sites for articles from the last 24 hours, then synthesizes up to 5 **Story** items. The result is a **Custom Digest** that only this **User** can see, dated to the WIB day of the request. Its Stories work like any other Story: chat, Bookmark, ReadingHistory and FactCheck are all available, but all are private to the owner. A Custom Digest never continues into the next day and is deleted with everything in it 30 days after it was made. If the ingest fails or finds nothing, the units are refunded.

## User Stories

1. As a **User**, I want to type a free-text subject and request a Custom Digest for it, so that I get news on exactly what I follow.
2. As a **User**, I want to see the cost (5 units) and my remaining **DailyQuota** before I confirm, so that I can decide whether it is worth it.
3. As a **User**, I want the request button disabled with an explanation when I do not have enough units, so that I am not surprised by an error.
4. As a **User**, I want my subject trimmed and its whitespace collapsed, so that accidental spaces do not matter.
5. As a **User**, I want a clear validation message when my subject is too short or too long, so that I can fix it before paying.
6. As a **User**, I want the request to run in the background, so that I can leave the page while it works.
7. As a **User**, I want to see the status of my request (requested, collecting, synthesising, ready, failed), so that I know what is happening.
8. As a **User**, I want the status to update without reloading, so that I see the result as soon as it is ready.
9. As a **User**, I want my units refunded automatically if the request fails, so that I never pay for nothing.
10. As a **User**, I want my units refunded when no articles are found, and a message saying so, so that an obscure subject costs me nothing.
11. As a **User**, I want a second request blocked while one is still in progress, so that a double-click does not charge me twice.
12. As a **User**, I want to request a different subject after my first one finishes, as long as I have units, so that I can follow several subjects in a day.
13. As a **User**, I want a repeat request for the same subject on the same day to create a new Custom Digest, so that my earlier one, with its chats and FactChecks, is kept.
14. As a **User**, I want each Custom Digest to show its subject and request time, so that I can tell repeat requests apart.
15. As a **User**, I want the Custom Digest to contain full Stories with a summary, an Editorial Brief and perspective comparison, so that I get the same depth as the main Digest.
16. As a **User**, I want custom Stories labelled with my subject and not a canonical Topic badge, so that a misclassified badge does not confuse me.
17. As a **User**, I want each custom Story to show its SourceArticles and Publishers, so that I can read the originals.
18. As a **User**, I want an article that is also in today's main Digest to appear in my Custom Digest, so that the most important coverage is not missing.
19. As a **User**, I want only articles from the 3 Publishers, so that my results come from the same trusted sources as the main Digest.
20. As a **User**, I want only articles from the 24 hours before my request, so that the result is today's news and an early-morning request is not empty.
21. As a **User**, I want a request made just before midnight to belong to the day I made it, so that its date and the units it costs match.
22. As a **User**, I want to chat with the AI about a custom Story, so that I can ask follow-up questions as I do on the Digest.
23. As a **User**, I want to Bookmark a custom Story, so that I can return to it within its 30 days.
24. As a **User**, I want custom Stories I open to appear in my ReadingHistory, so that I can find them again.
25. As a **User**, I want to run a FactCheck on a custom Story, so that I can see what Independent Sources say.
26. As a **User**, I want that FactCheck visible only to me, so that what I searched for stays private.
27. As a **User**, I want my Custom Topics never shown to anyone else or credited publicly, so that my interests stay private.
28. As a **User**, I want a list of my Custom Digests from the last 30 days, newest first, so that I can revisit them.
29. As a **User**, I want each Custom Digest in the list to show "kedaluwarsa dalam N hari", so that I know when it will disappear.
30. As a **User**, I want an expired Custom Digest to disappear completely, along with its chats, Bookmarks, ReadingHistory and FactChecks, so that the system behaves predictably.
31. As a **User**, I want my Custom Digests never mixed into the main Digest, search results, Storylines or the FactCheck browse page, so that shared pages stay shared and mine stay mine.
32. As a **User**, I want my Custom Digest to stop at its date and never continue into tomorrow, so that I know each request is a one-day snapshot.
33. As a **Guest**, I want to see the "Topik Kustom" entry point with a prompt to sign in, so that I learn the feature exists.
34. As a **Guest**, I want a custom Story link someone shared with me to show "not found", so that nobody can tell what another User searched for.
35. As another **User**, I want to get "not found" on someone else's Custom Digest, custom Story, its chat and its FactCheck, so that privacy holds even between signed-in Users.
36. As a developer account named in `UNLIMITED_QUOTA_EMAILS`, I want Custom Topic requests to cost nothing, so that I can test freely.
37. As the operator, I want the cost, caps and retention period to be configurable, so that I can tune LLM spending without a deploy.
38. As the operator, I want each Custom Digest capped at 20 articles and 5 Stories, so that one request has a bounded cost.
39. As the operator, I want expired Custom Digests physically deleted by the existing secret-protected ingest trigger, so that I do not have to run a new scheduler.
40. As the operator, I want the feature reported as unavailable when no web search key is configured, so that Users are not charged for something that cannot run.
41. As the operator, I want structured logs for request, refund, failure and cleanup that never include the subject text, so that I can debug without logging what people searched for.

## Implementation Decisions

**Domain and schema**
- A new **Custom Digest** record holds: owner User, subject (normalized text), WIB date of the request, request time, status (`REQUESTED`, `COLLECTING`, `SYNTHESISING`, `READY`, `FAILED`), failure reason (e.g. no articles, search failed, synthesis failed), units charged and whether they were refunded, plus an expiry time (request time + retention).
- **Story** belongs to exactly one of a **Digest** or a **Custom Digest**. Its canonical **Topic** is required for Digest Stories and absent for custom ones. Enforce this with a database check constraint. `previousStoryId` is never set on a custom Story.
- **SourceArticle** also belongs to exactly one of a **Digest** or a **Custom Digest**. URL uniqueness keeps its current global behaviour for Digest articles (a partial unique index over Digest-owned rows, written as raw SQL in the migration) and is unique per Custom Digest for custom ones. The main ingest's dedup must keep working exactly as it does today.
- Deleting a Custom Digest cascades to its Stories and SourceArticles, and through the Stories to ChatThreads, ChatMessages, Bookmarks, ReadingHistory and FactCheck, as the existing Story relations already do. Deleting a User cascades to their Custom Digests.

**Quota**
- Reuse the existing DailyQuota reserve/refund module. The cost comes from a new configurable value (default 5), parsed and injected like the FactCheck cost. Developer accounts are exempt.
- Units are reserved when the request is accepted, on the WIB date of the request, and refunded once on failure or zero articles. A refund never fails because the day has changed.
- One request in progress per User: a new request is refused with a conflict while the User has a Custom Digest in `REQUESTED`, `COLLECTING` or `SYNTHESISING`, without charging. A request whose processing is abandoned (process restart) is failed and refunded after a lease timeout, following the IngestRun / FactCheck lease pattern.

**Collection and synthesis (a deep custom-ingest module)**
- Interface: given a Custom Digest, it searches, extracts, synthesizes, persists and moves the status forward. Dependencies are injected: the existing `WebSearcher` (Tavily), `ArticleExtractor`, a synthesizer, the clock and the config.
- The search is restricted to the 3 Publishers' domains and the 24 hours before the request time. Results are mapped to a Publisher by domain, and results from other domains are dropped. At most 20 articles (configurable).
- Synthesis reuses the existing synthesizer's prompt approach through a new method for a free-text subject (the current method takes only canonical Topic slugs). It produces at most 5 Stories (configurable), with summary, Editorial Brief and perspective comparison, the same shape as Digest Stories.
- Zero usable articles → `FAILED` with reason "no articles", refunded. A failed search or synthesis → `FAILED`, refunded. 1 or more Stories → `READY`.
- Runs in the background after the request returns `202`.

**API (all under `/api/v1`, auth required unless noted)**
- `POST /custom-digests` with `{ subject }`: validates (2–60 characters after normalization), checks web search is configured (otherwise 503), checks for a request already in progress (409), reserves units (402/429 per the existing quota convention when insufficient), creates the record, and returns `202` with the Custom Digest and the updated quota.
- `GET /custom-digests`: the caller's unexpired Custom Digests, newest first, each with status, subject, date, request time, expiry and Story count.
- `GET /custom-digests/:id`: one Custom Digest with status and, when ready, its Stories in the same card shape as the Digest. 404 if it is not the caller's or has expired.
- Existing Story routes (`/stories/:id`, timeline, chat, bookmarks, ReadingHistory, `/stories/:id/fact-check`) return 404 for a custom Story unless the caller owns it. The FactCheck on a custom Story has no public **Checker** credit.
- The Digest, Digest dates, search, Storyline timeline and FactCheck browse queries exclude custom Stories everywhere.
- `GET /users/me` (or the existing quota payload) exposes the Custom Topic cost alongside the FactCheck cost so the frontend can show it.

**Retention**
- Reads treat a Custom Digest as gone once it has expired (based on the injected clock), even before it is physically deleted.
- The existing secret-protected internal ingest trigger also deletes expired Custom Digests. A failed cleanup is logged and never fails the ingest.
- Retention days are configurable (default 30).

**Frontend**
- A new "Topik Kustom" page: request box with the cost and remaining quota, the in-progress status (polled), and the list of the User's Custom Digests with the "kedaluwarsa dalam N hari" label. Guests see a sign-in prompt.
- A Custom Digest detail view reuses the existing Story card. The custom Story page reuses the existing Story detail, chat and FactCheck components, with a Custom Topic label in place of the Topic badge.
- The typed API client gains the custom-digest endpoints. Status labels, the expiry countdown and the affordability rules live in a pure lib module.

## Testing Decisions

- Tests check external behaviour only: HTTP responses and what other endpoints then return. Never internal calls or table layout.
- **Backend (main seam):** `createApp` + supertest against the test database, with fake `webSearcher`, `articleExtractor`, synthesizer and `now`, as in `fact-check.test.ts`, `ingest-synthesis.test.ts` and `daily-quota.test.ts`. Cover:
  - request validation, the 503 without web search, insufficient quota, the 409 while a request is in progress
  - status lifecycle to `READY`, refund on failure and on zero articles, developer accounts not charged
  - domain filtering, the 24-hour window, the 20-article and 5-Story caps
  - a request near midnight keeps its date and charges that day's quota
  - same subject twice in one day → two Custom Digests
  - an article present in both the Digest and a Custom Digest
  - privacy: 404 for a Guest and for another User on every custom route and on Story, chat, Bookmark and FactCheck routes for custom Stories; custom Stories absent from the Digest, dates, search, timeline and FactCheck browse
  - retention: hidden after expiry with the clock moved forward; physically deleted, with its cascades, by the internal ingest trigger
  - the main ingest's URL dedup still behaves as before
  - logs never contain the subject text
- **Frontend:** pure lib tests in the style of `factCheck.test.ts` and `quota.test.ts` for status labels, the expiry countdown and affordability. Pages and components are not tested, as elsewhere in the frontend.

## Out of Scope

- Sharing Custom Digests with other Users or Guests, including anonymous exact-match sharing (ADR-0015 leaves this as a possible later step).
- LLM moderation of subjects.
- Sources beyond the 3 Publishers, and secondary news APIs (Currents, GDELT).
- Refreshing a Custom Digest during the day, or recurring subscriptions to a subject.
- Linking custom Stories into Storylines or to Stories in the main Digest.
- Notifications about expiry or completion.
- Any retention for the main Digest.

## Further Notes

- Today's DailyQuota limit is 15 units, so a User can make at most 3 Custom Topic requests a day, fewer if they also chat or run FactChecks.
- ADR-0013 says a FactCheck is public. A FactCheck on a custom Story is the one exception, and the glossary now records it.
- This adds the first scheduled deletion to the system. Run the `migration-checker` agent on the schema change. The partial unique index and the check constraint must be written as raw SQL in the migration.
