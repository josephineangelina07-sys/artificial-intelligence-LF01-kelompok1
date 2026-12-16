# 05: "Cek Fakta" browse page and nav item

**What to build:** A reader taps "Cek Fakta" in the main navigation (desktop top tabs and mobile bottom nav, styled like the other items, with a shield-check icon) and lands on `/fact-checks`. The page lists checked **Story** items, newest check first, each with its verdict badge, title, **Digest** date and muted **Checker** line, and has verdict filter chips at the top. It works for **Guest**s. Each item opens its **Story**. The landing feed gets **no** new button. See spec: `../spec.md` (API, Frontend).

**Blocked by:** 04 (Verdict badges on Story cards and the Storyline link)

**Status:** ready-for-agent

- [ ] `GET /api/v1/fact-checks?verdict=&page=&limit=`:
  - public, behind the public rate limiter;
  - `limit` max 30, and an invalid `verdict` gives `VALIDATION_ERROR`;
  - returns `items` (a **Story** card plus `factCheck: { verdict, completedAt, checker: { displayName } }`) and `pagination`;
  - only `COMPLETED` rows, ordered by `completedAt` desc.
- [ ] Frontend:
  - a typed client function;
  - the `/fact-checks` page with a short intro line ("Cerita yang sudah dicek fakta oleh pembaca NewsBit");
  - verdict filter chips reflected in the URL;
  - a paginated list that reuses the existing load-more pattern;
  - empty, loading and error states that reuse the shared system states.
- [ ] Nav: "Cek Fakta" in TopNav and BottomNav with the active state on `/fact-checks`. The 4-item bottom nav stays balanced and tappable on a 360 px wide screen.
- [ ] Review the page and nav with the `impeccable` skill against the current design.
- [ ] README roadmap: replace "Standalone fact-checks (`/fact-checks`)" with a ticked "Shared fact-checks on Story pages (`/fact-checks`)". In `docs/architecture.md`, update the "Fact-Check Standalone" row.
- [ ] HTTP tests: filtering, ordering, pagination, `PENDING` excluded, and **Guest** access.
- [ ] `npm run check` passes in `backend/`; `npm run check` and `npm test` pass in `frontend/`.

## Comments

**2026-12-15:** ADR-0014 and `../../fact-check-confidence/spec.md` replace the verdict with an **Assessment** (Didukung sumber, Diperdebatkan, Dibantah sumber, Belum jelas) plus a banded **Confidence** (Tinggi, Sedang, Rendah, never a percentage). Build this ticket after `fact-check-confidence/02`, using that vocabulary and its display helpers. Filter and label by **Assessment** only, never by Confidence, and never show "Terkonfirmasi" or "terverifikasi". Every acceptance criterion that mentions `verdict` reads as `assessment`.
