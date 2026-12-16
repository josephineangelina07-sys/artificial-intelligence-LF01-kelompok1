# Shared Subjects created on demand by search

Status: ready-for-agent

> Settled with the maintainer in a grilling session on 2026-12-16.
> - **ADR-0017**: a signed-in **User** who searches a keyword can create a shared, public **Subject**, paid from **DailyQuota** (default 2 units). It sits beside, and does not replace, the private **Custom Digest** of ADR-0015.
> - `GLOSSARY.md`: new **Subject**; **Story** and **DailyQuota** widened. **Topic** is unchanged: still the 8 canonical categories.

## Problem Statement

Search on the home page only filters **Story** items the daily ingest already collected. A reader who looks for "IHSG" or "Timnas U-23" finds nothing if the ingest did not happen to cover it, and the only other way to browse is the 8 fixed **Topic**s in the navbar. NewsBit cannot grow beyond those categories, and a reader cannot ask it for current news on a subject of their choice without paying 5 units for a private, one-day **Custom Digest**.

## Solution

When a search finds little or nothing, a signed-in **User** sees "Cari berita terbaru tentang <keyword>". Pressing it spends a small amount of **DailyQuota** (default 2 units) and starts a background job. The job checks the keyword, gives it a canonical title, collects the last 48 hours of coverage from the 3 **Publisher**s, and synthesizes **Story** items. The result is a **Subject**: a public, shared set of Stories that every **User** and **Guest** can search, open, chat about, bookmark and fact-check like any other **Story**. If someone has already made that subject, they are taken to it and charged nothing. A **Subject** opened after 6 hours is refreshed in the background while its current Stories stay visible. A **Subject** nobody opens for 30 days disappears. The navbar **Topic**s stay as they are.

## User Stories

1. As a **User**, I want search to show the existing Stories that match my keyword first, so that I get an answer immediately.
2. As a **User**, I want a "Cari berita terbaru tentang <keyword>" action when results are thin or empty, so that I can ask NewsBit to cover it.
3. As a **User**, I want to see the unit cost and my remaining **DailyQuota** before I confirm, so that I can decide if it is worth it.
4. As a **User**, I want the action disabled with an explanation when I lack units, so that I am not surprised by an error.
5. As a **User**, I want the action disabled with an explanation when the system's daily ceiling is reached, while search still shows existing results, so that search never feels broken.
6. As a **User**, I want my keyword trimmed, lower-cased for matching and stripped of stray punctuation, so that "AI", "ai " and "Ai!" are the same subject.
7. As a **User**, I want a clear validation message when my keyword is too short or too long, so that I can fix it before paying.
8. As a **User**, I want "AI" and "kecerdasan buatan" to lead to the same **Subject** when they mean the same thing, so that I do not get duplicates.
9. As a **User**, I want to go straight to an existing **Subject** at no cost when someone has already made it, so that I never pay for what is already there.
10. As a **User**, I want an unsuitable keyword refused with a plain message and no charge, so that I am never billed for a refusal.
11. As a **User**, I want the job to run in the background and show a status (menunggu, mengumpulkan, merangkum, siap, gagal), so that I can leave the page while it works.
12. As a **User**, I want the status to update without reloading, so that I see the result as soon as it is ready.
13. As a **User**, I want my units refunded if the job fails, so that I never pay for nothing.
14. As a **User**, I want my units refunded and a "belum ada cukup berita terbaru tentang ini" message when fewer than 3 articles from fewer than 2 **Publisher**s are found, so that nothing is made up from one source.
15. As a **User**, I want a "coba lagi" button on a failed job, so that I do not have to retype the keyword.
16. As a **User**, I want the status never to spin forever, so that I know when something went wrong.
17. As a **User**, I want a second job for the same **Subject** refused while one is running, so that a double-click does not charge me twice.
18. As a **User**, I want a **Subject** page with full Story cards, summary, **Editorial Brief** and perspective comparison, so that it is as deep as the main **Digest**.
19. As a **User**, I want to see when a **Subject** was last updated, so that I know how fresh it is.
20. As a **User**, I want an old **Subject** to stay readable while it refreshes in the background, so that I never wait on a blank page.
21. As a **User**, I want my chats, **Bookmark**s and **FactCheck**s on a **Subject**'s Stories to survive refreshes, so that nothing I did is lost.
22. As a **User**, I want to chat with the AI about a **Subject**'s Story, so that I can ask follow-ups as I do on the **Digest**.
23. As a **User**, I want to Bookmark such a Story and have it appear in my ReadingHistory, so that I can find it again.
24. As a **User**, I want to run a **FactCheck** on such a Story, shared and credited as for any **Story**, so that I can see what **Independent Source**s say.
25. As a **User**, I want to keep using the private paid **Custom Digest** for subjects I do not want visible to others, so that I have a private option.
26. As a **User**, I want my **Subject**'s creator never shown to anyone, so that making a Subject does not expose me.
27. As a **Guest**, I want to search and read any **Subject** without signing in, so that the catalogue is open.
28. As a **Guest**, I want a sign-in prompt instead of the "Cari berita terbaru" action, so that I learn it exists.
29. As a **Guest**, I want opening a **Subject** never to start any paid or LLM work, so that visitors cannot run up costs.
30. As a **User**, I want the 8 navbar **Topic**s and today's **Digest** to look and behave exactly as before, so that nothing familiar breaks.
31. As a **User**, I want **Subject** Stories excluded from the main **Digest**, its dates, **Storyline**s and the Topic pages, so that those stay curated.
32. As a **User**, I want **Subject** Stories to appear in search results labelled with their **Subject** and not a **Topic** badge, so that I am not confused by a wrong category.
33. As a developer account named in `UNLIMITED_QUOTA_EMAILS`, I want **Subject** creation to cost nothing, so that I can test freely.
34. As the operator, I want the cost, freshness window (6 h), collection window (48 h), article and Story caps, minimum coverage (3 articles / 2 **Publisher**s), idle retention (30 days) and the global daily ceiling configurable, so that I can tune spending without a deploy.
35. As the operator, I want the global daily ceiling to count both creations and refreshes, so that one busy day cannot overspend.
36. As the operator, I want a refresh to run only when a signed-in **User** opens a stale **Subject**, one at a time per **Subject**, so that cost stays predictable.
37. As the operator, I want idle **Subject**s physically deleted by the existing secret-protected ingest trigger, so that I do not run another scheduler.
38. As the operator, I want the feature reported as unavailable when no web search key or no LLM is configured, so that Users are not charged for something that cannot run.
39. As the operator, I want structured logs for creation, refresh, refusal, refund, failure and cleanup, so that I can debug without logging keywords.
40. As the operator, I want the keyword check, canonical title and duplicate match done in one LLM call, so that the extra cost per request stays small.

## Implementation Decisions

**Domain and schema**
- A new **Subject** record holds: normalized key (unique), canonical title, status (`REQUESTED`, `COLLECTING`, `SYNTHESISING`, `READY`, `FAILED`), failure reason, the creating User (internal only, nullable after the User is deleted), last collected time, last opened time, units charged and whether refunded.
- **Story** belongs to exactly one of a **Digest**, a **Custom Digest** or a **Subject**; the existing database check constraint is widened to three owners. A **Subject** Story has no canonical **Topic** and never has `previousStoryId`.
- **SourceArticle** also belongs to exactly one of the three. URL uniqueness stays global for **Digest** articles and is per-owner for **Custom Digest** and **Subject** articles, using the same raw-SQL partial index approach as ADR-0015. The main ingest's dedup behaviour is unchanged.
- Deleting a **Subject** cascades to its Stories and SourceArticles, and through the Stories to ChatThreads, ChatMessages, Bookmarks, ReadingHistory and FactCheck. Deleting a User only clears the creator link.
- A **Subject** Story is public. All Story routes (detail, chat, bookmarks, ReadingHistory, FactCheck) work for it as they do for a **Digest** Story, with no privacy filter. The FactCheck is shared and credited as in ADR-0013.

**Keyword guard and canonicalizer (a small deep module)**
- Interface: given a raw keyword and a bounded list of existing Subject titles, it returns either a refusal, or a canonical title plus an optional existing Subject to reuse. Dependencies are injected, so tests use a fake.
- Normalization (trim, collapse whitespace, strip punctuation, lower-case) runs first and yields the key; an exact key match short-circuits the LLM call. Length is 2–60 characters.
- One LLM call does the safety check, the canonical title and the duplicate pick. It reuses the OpenRouter client already used for ingest.
- A refusal returns without reserving units.

**Quota and cost control**
- Reuse the existing **DailyQuota** reserve/refund module with a new configurable cost (default 2), exempt for developer accounts. Units are reserved when a new job is accepted and refunded once if it fails or finds too little coverage.
- A global daily ceiling counts jobs (creations and refreshes) per WIB day. When reached, creation is refused without charge and refreshes are skipped; reads are never affected.
- One job at a time per **Subject**, enforced with a lease like the IngestRun and Custom Digest pattern, with an abandoned-lease sweep that fails the job and refunds.

**Collection and synthesis**
- Reuse the Custom Digest pipeline's collection and synthesis (Tavily search limited to the 3 **Publisher**s' domains, article extraction, the free-text-subject synthesizer method) behind a shared module, parameterized by owner. The window is 48 hours and the caps are 20 articles and 5 Stories per job, all configurable.
- Fewer than 3 usable articles, or fewer than 2 distinct **Publisher**s, ends in `FAILED` with reason "not enough coverage", refunded, and creates no Story.
- A first run creates Stories. A refresh merges new articles into existing Stories in place using the same-day merge approach of ADR-0008, adds new Stories, and never deletes Stories. A Subject lists its most recently updated Stories first, up to a configurable limit.

**Refresh**
- A **Subject** is stale when its last collected time is older than 6 hours. Opening a stale **Subject** while signed in starts one refresh if no job is running and the ceiling allows. The reader sees current Stories at once. A **Guest** opening a stale **Subject** never starts a job.
- Opening a **Subject** while signed in updates its last opened time.

**API (under `/api/v1`)**
- `POST /subjects` with `{ keyword }` (auth required): checks that web search and the LLM are configured (otherwise 503), normalizes and validates, runs the guard. It then returns `200` with the existing **Subject** (and starts a refresh if it is stale), or `422` for a refusal, or reserves units and returns `202` with a new **Subject** and the updated quota. A refusal, a ceiling or an insufficient-quota error never charges. Insufficient quota follows the existing 402/429 convention.
- `GET /subjects/:id` (public): the **Subject**, its status and its Stories in the Digest card shape; failed Subjects show their reason.
- `POST /subjects/:id/retry` (auth required): starts a new job on a `FAILED` **Subject**, with the same quota rules.
- Story search also returns matching **Subject** Stories, labelled by **Subject**, plus any **Subject** whose title matches the keyword. The response includes the cost and whether creation is currently available (`quotaCost`, `available`, `quota`) so the page needs one request.
- The **Digest**, its dates, **Storyline** timelines and Topic queries exclude **Subject** Stories.

**Retention**
- The existing secret-protected internal ingest trigger also deletes **Subject**s not opened for the retention period (default 30 days, configurable, based on the injected clock). A failed cleanup is logged and never fails the ingest.

**Frontend**
- The search page shows existing results, then the "Cari berita terbaru tentang <keyword>" action with cost and remaining quota; Guests see a sign-in prompt. A **Subject** page shows polled status, last-updated time and Story cards, reusing the existing Story card, detail, chat and FactCheck components, with a **Subject** label in place of the Topic badge. The typed API client gains the **Subject** endpoints. Status labels, the stale check and the affordability rules live in a pure lib module.

## Testing Decisions

- Tests check external behaviour only: HTTP responses and what other endpoints then return, never internal calls or table layout.
- **Backend (the single seam):** `createApp` + supertest against the test database with fake `webSearcher`, `articleExtractor`, synthesizer, keyword guard and `now`, as in `custom-digest.test.ts`, `custom-digest-retention.test.ts` and `daily-quota.test.ts`. Remember to export a local `*_test` `DATABASE_URL` first, since `.env.test` points at remote Supabase. Cover:
  - validation, 503 without web search or LLM, insufficient quota, ceiling reached, developer accounts not charged
  - refusal by the guard charges nothing and creates no Subject
  - exact-key and canonical-title matches reuse an existing Subject at no cost
  - lifecycle to `READY`, refund on failure and on too little coverage (2 articles, or 3 articles from one **Publisher**)
  - domain filtering, the 48-hour window, the article and Story caps
  - a double request while a job runs creates only one job and charges once; an abandoned lease is failed and refunded
  - refresh: stale Subject opened by a User starts one job and keeps the old Stories; a Guest never starts one; merging keeps chats, Bookmarks and FactChecks on existing Stories
  - public access: a Guest reads a Subject and its Stories; chat, Bookmark and FactCheck work on a Subject Story
  - Subject Stories absent from the Digest, dates, Storyline timelines and Topic queries; present in search
  - the main ingest's URL dedup and the Custom Digest behaviour are unchanged
  - retention: idle Subjects deleted, with cascades, by the internal trigger; opened ones kept
  - logs never contain the keyword
- **Frontend:** pure lib tests in the style of `factCheck.test.ts` and `quota.test.ts` for status labels, the stale check and affordability. Pages and components are not tested, as elsewhere in the frontend.

## Out of Scope

- A "Topik populer" section and any popularity counting (tracked as a later ticket).
- Promoting a **Subject** into a **Topic** or the navbar, and any admin panel for it.
- Embedding-based or other semantic matching beyond the one LLM call.
- Sources beyond the 3 **Publisher**s, and a 7-day window.
- Subscriptions, notifications, and scheduled refresh of **Subject**s nobody opens.
- Changing or retiring the private **Custom Digest**.
- Linking **Subject** Stories into **Storyline**s.

## Further Notes

- Today's **DailyQuota** limit is 15 units, so a User can create about 7 Subjects a day at 2 units each, fewer if they also chat or fact-check.
- A refresh being free to the reader means the global daily ceiling is the only guard on that spend. Pick its default conservatively and watch it after launch.
- Reading a **Subject** is public, so the ceiling and the "signed-in opens only" rule are what stop abuse by guests.
- Run the `migration-checker` agent on the schema change. The widened check constraint and the partial unique indexes must be raw SQL in the migration.
- Suggested ticket order: schema and quota, then the guard and creation job, then refresh and retention, then the search UI.
