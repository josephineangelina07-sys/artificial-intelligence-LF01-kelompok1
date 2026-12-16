# 08: Frontend: "Cari berita terbaru" action and Subject page

**What to build:** The search page offers to create a **Subject** when results are thin, and a **Subject** page shows its status and Stories, reusing the existing Story components. See `.scratch/subjects/spec.md` ("Frontend").

**Blocked by:** 05, 06

**Status:** ready-for-agent

- [ ] Typed API client gains `POST /subjects`, `GET /subjects/:id`, `POST /subjects/:id/retry` and the widened search response
- [ ] Search shows existing results first, including Subject Stories labelled with their Subject (no Topic badge) and matching Subjects
- [ ] When results are thin or empty, a signed-in User sees "Cari berita terbaru tentang <keyword>" with the cost and remaining quota; it is disabled with an explanation when units are short or creation is unavailable; Guests see a sign-in prompt instead
- [ ] Validation, refusal and quota errors show plain messages; a `200` reuse navigates straight to the existing Subject
- [ ] The Subject page polls status (menunggu, mengumpulkan, merangkum, siap, gagal) without reload, stops polling on a terminal status, shows last updated time, failure reason with a "coba lagi" button, and Story cards opening the existing detail, chat and FactCheck views
- [ ] Navbar Topics and today's Digest look and behave as before
- [ ] Pure lib module with tests for status labels, the stale check and affordability, in the style of `factCheck.test.ts` and `quota.test.ts`
- [ ] `npm run check` passes in `frontend/`
