# 04: Verdict badges on Story cards and the Storyline link

**What to build:** While browsing the **Digest**, **Topic** pages, search, **Bookmark**s or **ReadingHistory**, a reader sees a small labelled verdict badge on every checked **Story** card, and nothing on unchecked cards. Tapping the badge opens the **Story** at its **FactCheck** section.

On a **Storyline** continuation, the **FactCheck** section shows a muted link to the previous **Story**'s **FactCheck**, such as "Cerita sebelumnya sudah dicek: Terkonfirmasi". The verdict is never inherited. See spec: `../spec.md` (API, Frontend).

**Blocked by:** 01 (Run and see a FactCheck on a Story page)

**Status:** ready-for-agent

- [x] The shared **Story** card mapping adds `factCheckVerdict: Verdict | null`. It comes from `COMPLETED` rows only, so `PENDING` gives `null`, and is selected through the existing card query without an N+1.
- [x] `GET /api/v1/stories/:id/fact-check` adds `previousStoryFactCheck: { storyId, verdict } | null`.
- [x] Frontend:
  - `factCheckVerdict` on the card type;
  - a compact labelled badge on desktop and mobile **Story** cards that reuses ticket 01's verdict helpers, keeps the card-readability work intact, and causes no layout shift on unchecked cards;
  - the badge deep-links to the **FactCheck** section;
  - the muted previous-**Storyline** link in the section.
- [x] Review the badge with the `impeccable` skill so it blends into the cards.
- [x] HTTP tests:
  - `factCheckVerdict` on digest and search cards, with `null` when absent or `PENDING`;
  - `previousStoryFactCheck` set for a continuation and `null` otherwise.

  The existing digest, search, bookmarks and history suites pass, apart from the added field.
- [x] `npm run check` passes in `backend/`; `npm run check` and `npm test` pass in `frontend/`.

## Comments

**2026-12-14, implementation.**

- **Backend:**
  - `STORY_CARD_SELECT` now selects `factCheck { status, verdict }`. It rides the existing card query as a nested one-to-one select, so there is no N+1.
  - `toStoryCard` sets `factCheckVerdict` only for `COMPLETED` rows.
  - `GET /stories/:id/fact-check` adds `previousStoryFactCheck`. It reads the direct predecessor only, and only when that predecessor's check is `COMPLETED`. The verdict is never copied onto the current Story.
  - New suite `tests/fact-check-badges.test.ts` (5 tests).
  - Exact-shape assertions in the digest, search and fact-check suites gained only the new field.
- **Frontend:**
  - `factCheckVerdict` and `PreviousStoryFactCheck` added to the typed client.
  - New pure helpers in `lib/factCheck.ts`, with tests: `buildFactCheckUrl`, `formatVerdictBadgeLabel`, `formatPreviousStoryFactCheckText`, `FACT_CHECK_SECTION_ID`.
  - New `components/story/VerdictBadge.tsx`. `VerdictBadge` is the section's pill, with tone and icon maps moved out of `FactCheckSection`. `VerdictBadgeLink` is the compact badge on cards.
  - The badge sits in the top meta row of every `StoryCard` variant and in `MobileStoryDeck`, and links to `/stories/:id#cek-fakta`.
  - `FactCheckSection` shows the muted link "Cerita sebelumnya sudah dicek: …".
  - `DESIGN.md` documents the badge.
- **Badge review** (`impeccable` skill, code only; its context launcher timed out, so it was run against `DESIGN.md` and the craft floor directly):
  - **Contrast:** label/background pairs are 6.6, 6.6, 6.8 and 5.1 to 1, all at least AA.
  - **Not colour alone:** each badge has an icon and a visible label. Its accessible name is "Cek fakta: <label>".
  - **No layout shift:** unchecked cards render nothing. On checked cards, `-my-1` keeps the 24px pill inside the 11px meta row.
  - **Tap target:** 24px visually. An invisible `after:` layer makes the tap area 40px, which is DESIGN.md's chip minimum.
  - **Distinct from source chips:** the green "Terkonfirmasi" tone is close to the green source chip. The badge stays distinct through its full-pill shape, sans type, icon and border; source chips are mono, square-ish and have no icon.
- **Results:**
  - `npm run check` in `backend/` passes, 211 of 211 tests, against the local `newsbit_fc04_test`.
  - `npm run check` and `npm test` in `frontend/` pass, 63 of 63 tests.

Known gaps:
- **Not checked in a browser.** The badge has not been viewed at 390px or 1280px, including with long verdict labels like "Belum terverifikasi" in the narrow `brief` row.
- **Possible merge conflict with ticket 02.** `FactCheckSection` loading code changed here too (one extra `setPreviousStoryFactCheck` per fetch). Ticket 02's polling must keep setting it.
- **409 CONFLICT `details`** do not include `previousStoryFactCheck`. The section only reads that field from GET.

**2026-12-14, review fixes.**

- **Badge position:** it now sits on its own line directly under the headline, in every `StoryCard` variant and in `MobileStoryDeck`. Before, it was in the top meta row.
  - **Why:** in `brief` and `default`/`compact`, the meta row shares its width with the 44px bookmark. At 390px the Topic label was squeezed, and at 320px the badge overflowed under the bookmark.
  - **Why not icon-only:** that would drop the visible label the ticket asks for.
  - The headline line is used in all variants for consistency.
- **Tap area:** removed `-my-1` and the `after:` hit layer. The 24px pill is now its own tap area, which meets WCAG 2.5.8. It sits 8px below the headline, so it never overlaps the headline's link. DESIGN.md no longer says "40 px".
- **Overflow guard:** the label truncates and the badge is capped at `max-w-full`.
- **Dropped the `title` attribute**, which repeated `aria-label`.
- **Widths at 320px, worked out from the classes (not rendered):**
  - The longest label, "Belum terverifikasi", is about 150px wide.
  - It fits the narrowest columns: the `brief` text column (about 164px), the `default` column beside a thumbnail (about 168px), and a `MobileStoryDeck` card (about 237px).
  - `lead` and `grid` render at `lg` and wider only.
- **Results:** `npm run check` and `npm test` in `frontend/` pass, 63 of 63. The backend was not touched.
