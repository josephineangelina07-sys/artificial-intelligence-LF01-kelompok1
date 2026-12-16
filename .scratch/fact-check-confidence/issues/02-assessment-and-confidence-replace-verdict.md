# 02: Assessment and Confidence replace the verdict everywhere

**What to build:** A **FactCheck** no longer gives a verdict. It gives an **Assessment** (Didukung sumber, Diperdebatkan, Dibantah sumber, Belum jelas) with a **Confidence** of Tinggi, Sedang or Rendah, or none when the Assessment is Belum jelas.
- **Behind it:** a model labels each candidate page's stance. Evidence is grouped by site and weighted by **Source Tier**. A fixed rule computes the Assessment and Confidence, and any contradicting site caps Confidence below Tinggi. The LLM then writes an Indonesian explanation that matches the computed result.
- **For readers:** the Story page badge, the "Didukung · Tinggi" pill on **Story** cards, and the Storyline link all show the new model. Every "Terkonfirmasi" or "terverifikasi" wording is gone.
- **Migration:** existing verdict FactChecks are deleted, so those **Story** items show as unchecked.

Running a check (the button, spending one **DailyQuota** unit, crediting the **Checker**, refunds, two readers at once) is unchanged. See spec: `../spec.md`, and ADR-0014.

**Blocked by:** 01 (A Story is never confirmed by its own Publisher)

**Status:** ready-for-agent

- [ ] **Schema migration (expand only),** following the `docs/dev-setup.md` rule that a migration must stay compatible with the previous release:
  - add the enums `FactCheckAssessment` (`SUPPORTED`, `DISPUTED`, `CONTRADICTED`, `UNCLEAR`) and `FactCheckConfidence` (`HIGH`, `MEDIUM`, `LOW`)
  - add nullable `assessment` and `confidence` columns and an index on `(assessment, completedAt desc)`
  - delete every existing `FactCheck` row
  - keep the `verdict` column and `FactCheckVerdict` enum in place, unused by the new code. Ticket 06 drops them in a later release.
  - reviewed by `migration-checker`
- [ ] **New code ignores `verdict` completely.** A `COMPLETED` row whose `assessment` is null (for example, written by the previous release during the deploy window or after a rollback) is treated as if no FactCheck existed. Reads show the Story as unchecked, cards show no pill, and a new run may claim the row.
- [ ] **StanceLabeller interface** with an OpenRouter implementation using strict JSON-schema output. It returns one of `SUPPORTS` / `CONTRADICTS` / `IRRELEVANT` per source index. Missing or out-of-range indices count as `IRRELEVANT` and are logged. It is injected through `createApp` next to `factChecker` and `webSearcher`.
- [ ] **`FactChecker.judge` is replaced by `explain`.** It takes the claim, the computed Assessment and Confidence, and the labelled sources, and returns an explanation of at most 80 words. It must mention dissent when there is any, and must not contradict the computed result.
- [ ] **Source Tier list in code**, matching a registrable domain or a host plus path prefix:
  - **Tier 1:** IFCN-audited Indonesian fact-checkers, AFP Fact Check, Reuters, AP, AFP, BBC Indonesia.
  - **Tier 2:** Dewan Pers-verified newsrooms.
  - **Unknown:** everything else, with `.go.id` deliberately Unknown.
- [ ] **Scoring.** All thresholds and weights live in one config (defaults below), and are tunable there.
  - Pages are grouped by registrable domain, and the run is capped at 12 sites.
  - **Site stance:** a site with only `IRRELEVANT` pages doesn't count. A site with pages on both sides counts as contradicting.
  - **Weights:** Tier 1 = 3, Tier 2 = 2, Unknown = 1.
  - **Assessment:**
    - no counted site → `UNCLEAR`, with a null Confidence
    - both sides have a Tier 1 or Tier 2 site → `DISPUTED`
    - otherwise the heavier side decides; equal weights → `UNCLEAR`
  - **Confidence**, computed on the winning side:
    - `HIGH`: at least 3 agreeing sites, at least 1 of them Tier 1, and no dissent
    - `MEDIUM`: at least 2 agreeing sites with at least one in Tier 1 or 2, or a would-be `HIGH` with dissent
    - `LOW`: anything weaker
- [ ] **Stored evidence:** one item per counted site, `{ title, url, siteName, stance, tier, isFactChecker }`, contradicting sites first, then by tier.
- [ ] **API:**
  - `FactCheck` returns `assessment`, `confidence` and the richer `evidence`, with no `verdict`.
  - **Story** cards return `factCheckSummary: { assessment, confidence } | null` in place of `factCheckVerdict`.
  - `previousStoryFactCheck` is `{ storyId, assessment, confidence }`.
  - The frontend API types are updated to match.
- [ ] **Each run logs:** site counts per tier and stance, the dropped Publisher-site count, and the labeller and explainer models.
- [ ] **Frontend:**
  - Assessment display helpers (label, tone, icon; never colour alone) and Confidence labels.
  - The Story page badge shows the Assessment and Confidence.
  - The card pill reads "Didukung · Tinggi", or "Belum jelas" on its own, with an accessible name naming both, for example "Cek fakta: Didukung sumber, keyakinan tinggi".
  - The Storyline link shows the previous **Story**'s Assessment and Confidence.
  - No "Terkonfirmasi", "terverifikasi" or "Belum terverifikasi" remains in the UI.
- [ ] **HTTP seam tests,** with the fake web searcher and a scripted fake stance labeller. Each scoring case is checked by its stored and returned result:
  - grouping by site, including subdomains
  - a mixed site counts as contradicting
  - the dissent cap, including from an Unknown-tier blog
  - unknown-only support gives `LOW`
  - `.go.id` counts as Unknown
  - `DISPUTED`
  - a tie gives `UNCLEAR`
  - no counted site gives `UNCLEAR` with a null Confidence
  - the `HIGH` and `MEDIUM` thresholds
  - `explain` receives the computed Assessment
  - quota is spent and refunded as before
- [ ] The badge tests are updated for `factCheckSummary` and `previousStoryFactCheck`. Adapter tests cover the stance labeller's request schema and parsing, and the `explain` call. Frontend helper tests cover the display, the pill and the Storyline link text.
- [ ] `npm run check` passes in `backend/`; `npm run check` and `npm test` pass in `frontend/`.
