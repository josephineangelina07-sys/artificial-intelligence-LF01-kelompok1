# 04: Verdict badges on Story cards and the Storyline link

**What to build:** While browsing the **Digest**, **Topic** pages, search, **Bookmark**s or **ReadingHistory**, a reader sees a small labelled verdict badge on every checked **Story** card, and nothing on unchecked cards. Tapping the badge opens the **Story** at its **FactCheck** section.

On a **Storyline** continuation, the **FactCheck** section shows a muted link to the previous **Story**'s **FactCheck**, such as "Cerita sebelumnya sudah dicek: Terkonfirmasi". The verdict is never inherited. See spec: `../spec.md` (API, Frontend).

**Blocked by:** 01 (Run and see a FactCheck on a Story page)

**Status:** ready-for-agent

- [ ] The shared **Story** card mapping adds `factCheckVerdict: Verdict | null`. It comes from `COMPLETED` rows only, so `PENDING` gives `null`, and is selected through the existing card query without an N+1.
- [ ] `GET /api/v1/stories/:id/fact-check` adds `previousStoryFactCheck: { storyId, verdict } | null`.
- [ ] Frontend:
  - `factCheckVerdict` on the card type;
  - a compact labelled badge on desktop and mobile **Story** cards that reuses ticket 01's verdict helpers, keeps the card-readability work intact, and causes no layout shift on unchecked cards;
  - the badge deep-links to the **FactCheck** section;
  - the muted previous-**Storyline** link in the section.
- [ ] Review the badge with the `impeccable` skill so it blends into the cards.
- [ ] HTTP tests:
  - `factCheckVerdict` on digest and search cards, with `null` when absent or `PENDING`;
  - `previousStoryFactCheck` set for a continuation and `null` otherwise.

  The existing digest, search, bookmarks and history suites pass, apart from the added field.
- [ ] `npm run check` passes in `backend/`; `npm run check` and `npm test` pass in `frontend/`.
