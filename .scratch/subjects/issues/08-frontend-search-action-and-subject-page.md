# 08: Frontend: "Cari berita terbaru" action and Subject page

**What to build:** The search page offers to create a **Subject** when results are thin, and a **Subject** page shows its status and Stories, reusing the existing Story components. See `.scratch/subjects/spec.md` ("Frontend").

**Blocked by:** 05, 06

**Status:** done

- [x] Typed API client gains `POST /subjects`, `GET /subjects/:id`, `POST /subjects/:id/retry` and the widened search response
- [x] Search shows existing results first, including Subject Stories labelled with their Subject (no Topic badge) and matching Subjects
- [x] When results are thin or empty, a signed-in User sees "Cari berita terbaru tentang <keyword>" with the cost and remaining quota; it is disabled with an explanation when units are short or creation is unavailable; Guests see a sign-in prompt instead
- [x] Validation, refusal and quota errors show plain messages; a `200` reuse navigates straight to the existing Subject
- [x] The Subject page polls status (menunggu, mengumpulkan, merangkum, siap, gagal) without reload, stops polling on a terminal status, shows last updated time, failure reason with a "coba lagi" button, and Story cards opening the existing detail, chat and FactCheck views
- [x] Navbar Topics and today's Digest look and behave as before
- [x] Pure lib module with tests for status labels, the stale check and affordability, in the style of `factCheck.test.ts` and `quota.test.ts`
- [x] `npm run check` passes in `frontend/`

## Comments

Built against `.scratch/subjects/api-contract.md` while the backend was still in progress, so it has not been run against real endpoints yet.

**Where things live**
- Client: `frontend/src/lib/api/types.ts` (`SubjectSummary`, `SubjectRef`, `SubjectDetail`, `SubjectRequestResult`, `SubjectCreation`, `StorySearchResponse`, `StoryCard.subject`, the five new error codes) and `endpoints.ts` (`createSubject`, `getSubject`, `retrySubject`; `searchStories` now returns `StorySearchResponse`).
- Pure lib: `frontend/src/lib/subject.ts` + `subject.test.ts`. It holds the status labels, terminal and polling checks, the 6 h stale check, last-updated text, failure text, affordability and cost line, keyword checks, the thin-results rule and the messages for each error code.
- UI: `frontend/src/components/subject/` (`SubjectSearchAction`, `SubjectLinkList`, `SubjectStatusPill`, `SubjectDetailClient`), route `frontend/src/app/subjek/[id]/page.tsx`, and changes in `components/search/SearchClient.tsx`.

**Decisions**
- "Thin" means fewer than 3 Stories in `pagination.total` (`THIN_SEARCH_RESULT_COUNT`). Matching Subjects do not count toward it: a Subject whose title contains the keyword can still be narrower or wider than what the reader wants, and pressing the action for an existing Subject just reuses it for free (200).
- Order on the search page: matching Subjects (links), then Stories, then the action. The action only appears once the search has loaded, so existing results always come first.
- The keyword is checked on the client for 2-60 characters after trimming and collapsing whitespace, before anything is charged. Punctuation stripping stays on the server, and its `400` `too_short`/`too_long` gets its own message.
- Both 200 (reused) and 202 (created) go to `/subjek/<id>`. `broadcastQuota` updates other quota displays.
- The Subject page waits for auth before its first read, so a signed-in open counts as one and can start a refresh. It polls every 3 s while `shouldPollSubject`, meaning the status is not READY/FAILED or `isRefreshing` is true. While a refresh runs, the current Stories stay on screen.
- A Guest who opens a stale Subject sees a short note that signing in would refresh it. Nothing ever starts a job for a Guest.
- Retry goes through `runWithAuth`, so a Guest who presses "Coba lagi" gets the sign-in prompt. `409 SUBJECT_NOT_FAILED` shows a message and re-reads the Subject.
- `GET /subjects/:id` returns no cost, so retry says "Mencoba lagi memakai kuota harianmu." without a number.
- `resolveCardTopic` now prefers `story.subject.title` over the Custom Topic fallback, so Subject Stories get their Subject as a label and never a Topic badge. This covers search, the Subject page and the mobile deck.
- Story detail used `topic === null` to mark a Story private for the FactCheck copy. That would have marked Subject Stories private. It now uses `isPrivateStory` (`customTopic` set), which also lives in `storyCard.ts` with tests.
- `DESIGN.md` screens table gains the Subjek row and the widened Pencarian row.

**Contract points the backend must honour / ambiguities**
- The contract adds `subject` to the Story card only. The frontend also reads an optional `subject` on `StoryDetail` (`GET /stories/:id`) for the detail page's label. If the backend leaves it out, a Subject Story's detail page shows "Topik Kustom" as its label. The FactCheck copy is still correct, because privacy now depends on `customTopic`. Suggest adding `subject: { id, title } | null` to the detail response, and noting it in the contract.
- `subjects` and `subjectCreation` must be present on every `GET /stories?q=` response, including when `topic` is set. The UI reads them without a fallback.
- For a signed-in caller, `subjectCreation.quota` should be non-null. If it is null, the UI falls back to `me.quota`.
- A failed refresh of a READY Subject should leave it READY with `isRefreshing: false`. Otherwise polling would never stop.
- `429` on create/retry is handled by its code (`RATE_LIMITED`), whatever its `details` holds.
