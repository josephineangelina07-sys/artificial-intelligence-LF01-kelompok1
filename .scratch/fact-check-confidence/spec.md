# FactCheck Assessment with banded Confidence

Status: ready-for-agent

> Settled with the maintainer in a grilling session on 2026-12-15.
> - **ADR-0014**: a **FactCheck** gives an **Assessment** with a banded **Confidence**, not a verdict. It partly supersedes ADR-0013 (the verdict and its re-check rule). The rest of ADR-0013 still stands: one shared, credited **FactCheck** per **Story**, the `PENDING` lease, public display, and web search required.
> - `GLOSSARY.md`: **FactCheck** (reworded), **Assessment**, **Confidence**, **Independent Source**, **Source Tier**.

## Problem Statement

A **FactCheck** today tells readers a claim is **Terkonfirmasi**, **Perlu konteks**, **Menyesatkan** or **Belum terverifikasi**. That reads as NewsBit declaring the truth, but the check only reads the top web results and lets one LLM decide. There is no neutral source of truth behind it.

The maintainer's reviewer pointed out how this can go wrong:

- **Repetition wins.** If buzzer accounts or a handful of low-quality sites repeat a misleading claim, they outnumber the accurate reporting, and the check calls the claim "confirmed".
- **One Publisher can confirm itself.** "Independent" only removes the **Story**'s exact **SourceArticle** URLs. A Detik **Story** can be "confirmed" by five other Detik pages.
- **Every source weighs the same.** An IFCN-audited fact-checker, a foreign wire service and an anonymous blog count equally.
- **Captured press.** In the rare case where powerful people pressure every domestic outlet, a single true minority source is silently outvoted, and the badge still looks certain.

Readers can't tell how much a badge actually rests on, and "Terkonfirmasi" promises a certainty that web search can't deliver.

## Solution

**Report what Independent Sources say, and how much weight that deserves. Never declare the truth.**

A **FactCheck** now gives:

- **An Assessment**, which is the direction:
  - **Didukung sumber** (supported)
  - **Diperdebatkan** (disputed)
  - **Dibantah sumber** (contradicted)
  - **Belum jelas** (unclear)
- **A Confidence** of **Tinggi**, **Sedang** or **Rendah** (high, medium, low). It is shown as a word plus a one-line reason, for example: "4 situs independen sepakat, termasuk 1 pemeriksa fakta" (4 independent sites agree, including 1 fact-checker). It is **never shown as a percentage**. A **Belum jelas** check has no Confidence.
- **A dissent line** whenever any Independent Source contradicts the majority, for example "1 sumber membantah" (1 source disputes it), with that source always visible as an evidence card.

Behind it:

- **Evidence is counted by site.** Every page from one site counts once. Every **Publisher** covering the **Story** is excluded entirely.
- **Sites are weighted by Source Tier.**
  - **Tier 1:** audited fact-checkers and foreign wire services.
  - **Tier 2:** Dewan Pers-verified Indonesian newsrooms.
  - **Unknown:** everything else, including blogs and government sites.
- **Confidence comes from a fixed, tunable rule**, not from a model's opinion of itself. A model only labels each source's stance.
- **Any contradiction caps Confidence below Tinggi.** A captured majority can never produce a confident badge.
- **Two searches per run:** a general search with the **Story**'s **Publisher**s excluded, and a search restricted to fact-checker sites, so that fact-checks and minority sources actually appear.

The words "terverifikasi" and "verified" disappear from the UI.

## User Stories

1. As a **Guest**, I want a **FactCheck** to show what Independent Sources say instead of a true/false verdict, so that I am not misled into thinking NewsBit knows the truth.
2. As a **Guest**, I want to see whether sources support, dispute or contradict a **Story**'s central claim, so that I know the direction of the evidence at a glance.
3. As a **Guest**, I want a Confidence band of Tinggi, Sedang or Rendah next to the Assessment, so that I know how much weight the Assessment deserves.
4. As a **Guest**, I want Confidence in words rather than a percentage, so that I don't read it as a probability that the claim is true.
5. As a **Guest**, I want a one-line reason under the badge, such as "4 situs independen sepakat, termasuk 1 pemeriksa fakta", so that I can see what the Confidence rests on.
6. As a **Guest**, I want a dissent line such as "1 sumber membantah" whenever any source disagrees, so that a minority view is never hidden from me.
7. As a **Guest**, I want the contradicting source shown as an evidence card even when it is a small blog, so that I can read it and judge it myself.
8. As a **Guest**, I want a check with no relevant independent sources to say **Belum jelas** with no Confidence, so that "unclear" is not mixed up with "low confidence".
9. As a **Guest**, I want each evidence card to show whether that site supports or contradicts the claim, so that I can see both sides.
10. As a **Guest**, I want each evidence card to show whether the site is a fact-checker, a foreign wire service or a verified newsroom, so that I understand why some sources weigh more.
11. As a **Guest**, I want five pages from the same site to count as one source, so that one site repeating itself cannot inflate the Confidence.
12. As a **Guest**, I want sites belonging to the **Story**'s own **Publisher**s excluded from the evidence, so that a **Story** is never confirmed by its own newsroom.
13. As a **Guest**, I want subdomains of one site (for example `news.detik.com` and `finance.detik.com`) treated as one site, so that the counting can't be gamed.
14. As a **Guest**, I want government sites to count without being trusted by default, so that a claim confirmed only by the government cannot reach Tinggi.
15. As a **Guest**, I want foreign wire services weighted highly, so that domestic pressure on local outlets cannot easily push the badge to high confidence.
16. As a **Guest**, I want fact-checker articles found even when they rank low in general search, so that existing debunks are not missed.
17. As a **Guest**, I want a claim backed only by unknown sites to stay at Rendah, so that a coordinated network of small sites cannot reach high confidence.
18. As a **Guest**, I want a claim with credible sources on both sides to show **Diperdebatkan**, so that a genuine controversy is not flattened into one side.
19. As a **Guest**, I want a compact pill such as "Didukung · Tinggi" on **Story** cards, so that I can scan a **Digest** for checked **Story** items.
20. As a **Guest**, I want the pill's accessible name to say the Assessment and the Confidence, so that screen readers convey both.
21. As a **Guest**, I want the Assessment shown with an icon and a label, never by colour alone, so that it stays readable for colour-blind readers.
22. As a **Guest**, I want the Storyline link to show the previous **Story**'s Assessment and Confidence, so that I can follow how evidence on an ongoing event developed.
23. As a **Guest**, I want the `/fact-checks` browse page to filter by Assessment only, so that NewsBit never ranks claims by "how true" they are.
24. As a **User**, I want to run a **FactCheck** exactly as before, spending **DailyQuota** units (3 per run since 2026-12-15) and being credited as the **Checker**, so that the sharing model I know is unchanged.
25. As a **User**, I want the Indonesian explanation to agree with the Assessment and Confidence shown, so that the text and the badge never contradict each other.
26. As a **User**, I want the explanation to mention dissenting sources when there are any, so that the summary is honest about disagreement.
27. As a **User**, I want to re-check a **Story** 6 hours after a **Belum jelas** or **Rendah** result, so that weak results on breaking news can improve as coverage grows.
28. As a **User**, I want to re-check a **Story** after it is updated in place, so that new **SourceArticle**s get checked.
29. As a **User**, I want a re-check refused when the last result was Sedang or Tinggi and the **Story** hasn't changed, so that quota isn't wasted on settled checks.
30. As a **User**, I want my **DailyQuota** unit refunded if the check fails, so that I don't pay for a result I never got.
31. As a reader of a **Story** checked under the old verdicts, I want that old verdict gone and the **Story** shown as unchecked, so that I never see old "Terkonfirmasi" wording next to the new model.
32. As the maintainer, I want the Confidence thresholds and tier weights in one config, so that I can tune them without touching the scoring code.
33. As the maintainer, I want the Source Tier list kept as a small list in code that I review, so that changes to who is trusted show up in code review.
34. As the maintainer, I want stance labelling behind one interface, so that I can swap the OpenRouter LLM for TypeSafe's Jev after evaluating it.
35. As the maintainer, I want each run to log the number of sites per tier and stance, the number excluded as Publisher sites, and the number of searches, so that I can tune the rule from real data.
36. As the maintainer, I want a FactCheck to still be impossible without a web search key, so that the existing "feature off" behaviour holds.
37. As the maintainer, I want the extra fact-checker search to cost only one more Tavily credit per run, so that costs stay predictable.

## Implementation Decisions

**Domain flow of one run.** Each step replaces the single "judge" call:

1. **State the claim.** This stays the same: the LLM states the claim and a search query.
2. **Search twice in parallel.**
   - A general search that excludes the registrable domains of every **SourceArticle** linked to the **Story**.
   - A search restricted to the fact-checker domains from the Source Tier list.
3. **Merge and group by site.**
   - Results are de-duplicated by normalised URL.
   - Results whose site is one of the **Story**'s Publisher sites are dropped, as a safety net in case the search ignores the exclusion.
   - What's left is grouped by **registrable domain**, using a public-suffix-aware parser, so that `co.id`, `go.id`, `ac.id` and `or.id` are handled correctly. `tldts` is already in the tree but isn't a direct dependency yet, so add it.
   - Results are capped at a configured number of sites, default 12. Fact-checker search results are kept first.
4. **Label stances.** A **StanceLabeller** returns one stance per candidate page: `SUPPORTS`, `CONTRADICTS` or `IRRELEVANT`.
5. **Score.** A pure scoring function turns the per-site stances and tiers into an Assessment, a Confidence and per-site evidence (rules below).
6. **Explain.** The LLM writes the Indonesian explanation, at most 80 words. It is given the claim, the already-computed Assessment and Confidence, and the labelled sources. It may not change them, and it must mention dissent when there is any.

**Scoring rules.** The defaults live in one config.

- **Site stance:**
  - A site whose pages are all `IRRELEVANT` doesn't count.
  - A site with pages on both sides counts as **contradicting**. This is the conservative choice, consistent with the dissent cap.
  - Otherwise, the site takes the stance of its relevant pages.
- **Weights:** Tier 1 = 3, Tier 2 = 2, Unknown = 1 per site. These are tunable.
- **Assessment:**
  - No counted site → `UNCLEAR`.
  - Both sides have at least one Tier 1 or Tier 2 site → `DISPUTED`.
  - Only one side has a Tier 1 or Tier 2 site → that side decides (`SUPPORTED` or `CONTRADICTED`). Unknown-tier sites never outvote a Tier 1 or 2 site; they still count as dissent. *(Added 2026-12-15 after the build.)*
  - Neither side has one → the side with the greater total weight decides.
  - Equal weights → `UNCLEAR`. Evidence is still shown.
- **Confidence** is computed for the winning side. The opposite side counts as dissent.
  - `HIGH`: at least 3 agreeing sites, at least 1 of them Tier 1, and no dissenting site.
  - `MEDIUM`: at least 2 agreeing sites with at least one in Tier 1 or 2, or any case that would be `HIGH` but has dissent.
  - `LOW`: anything weaker.
  - `UNCLEAR` → no Confidence.
  - `DISPUTED` → the scoring runs on the heavier side. It is never `HIGH`, because dissent exists by definition.
- **Dissent cap:** any dissenting site, whatever its tier, rules out `HIGH`.

**Source Tier list.** This is a small, reviewed list in code. Each entry matches a registrable domain, or a host plus a path prefix for fact-checking desks inside larger newsrooms. Examples, to be finalised in code review:

- **Tier 1:**
  - IFCN-audited Indonesian fact-checkers: Tempo Cek Fakta, Kompas Cek Fakta, Liputan6 Cek Fakta, Mafindo/TurnBackHoax.
  - AFP Fact Check.
  - Foreign wire services and outlets: Reuters, AP, AFP, BBC Indonesia.
- **Tier 2:** Dewan Pers-verified Indonesian newsrooms.
- **Unknown:** everything else. `.go.id` is deliberately Unknown.

The fact-checker search uses the Tier 1 fact-checker domains.

**Interfaces.**

- `WebSearcher.search` gains optional `includeDomains` and `excludeDomains`, which map to Tavily's domain filters. Search depth, country and topic stay as they are.
- `FactChecker` drops `judge` and gains `explain`, which takes the claim, the Assessment, the Confidence and the labelled sources, and returns the explanation.
- New **StanceLabeller** interface: `label({ claim, sources }) → { stances: one per source index, model, usage }`. The first implementation uses the existing OpenRouter model with strict JSON-schema output. Out-of-range or missing indices count as `IRRELEVANT` and are logged.
- `createApp` takes a `stanceLabeller` dependency next to `factChecker` and `webSearcher`.

**Schema.**

- Replace the `FactCheckVerdict` enum with:
  - `FactCheckAssessment`: `SUPPORTED`, `DISPUTED`, `CONTRADICTED`, `UNCLEAR`
  - `FactCheckConfidence`: `HIGH`, `MEDIUM`, `LOW`
- On `FactCheck`, replace `verdict` with `assessment` (nullable while `PENDING`) and `confidence` (nullable). Replace the verdict index with an index on `(assessment, completedAt desc)`.
- `evidence` JSON items become `{ title, url, siteName, stance: "SUPPORTS" | "CONTRADICTS", tier: "TIER_1" | "TIER_2" | "UNKNOWN", isFactChecker }`. There is one item per counted site, using its most relevant page. Contradicting sites come first, then by tier, so dissent is never cut.
- **The migration deletes every existing `FactCheck` row** (ADR-0014). Nobody is refunded, because the quota was spent on a delivered result.

**API contract.** This is a breaking change, so the frontend and backend ship together.

- `FactCheck` drops `verdict` and gains:
  - `assessment`
  - `confidence: "HIGH" | "MEDIUM" | "LOW" | null`
  - an `evidence` array with `stance`, `tier` and `isFactChecker`
- **Story** cards replace `factCheckVerdict` with `factCheckSummary: { assessment, confidence } | null`.
- `previousStoryFactCheck` becomes `{ storyId, assessment, confidence }`.
- The reason line and the dissent line are formatted by the frontend from `evidence`, so the wording lives in one place. Examples:
  - "4 situs independen sepakat, termasuk 1 pemeriksa fakta"
  - "1 sumber membantah"
  - "Hanya didukung situs yang belum dikenal" (only supported by unrecognised sites)

**Re-check rule.** This supersedes ADR-0013 and amends the unbuilt ticket 03. A re-check is allowed when the **Story** was updated in place after the check, or 6 hours after a result that is `UNCLEAR` or `LOW`. Otherwise `409`, carrying the existing result.

**Frontend.**

- Rewrite the verdict display helpers as Assessment display helpers:
  - **Didukung sumber**: positive tone, check icon
  - **Diperdebatkan**: caution tone, scale/info icon
  - **Dibantah sumber**: negative tone, alert icon
  - **Belum jelas**: neutral tone, help icon
- Add Confidence labels (Tinggi, Sedang, Rendah) and the reason and dissent formatters.
- The card pill reads "Didukung · Tinggi", and "Belum jelas" on its own.
- On the **Story** page, the `FactCheckSection` shows the full badge, the reason line, the dissent line, and evidence cards with a stance and a tier chip.
- Remove every occurrence of "Terkonfirmasi", "terverifikasi" and "Belum terverifikasi".

## Testing Decisions

A good test drives the feature from outside, the way a caller does. It asserts what comes out and what gets stored, not which internal functions ran. Fakes stand in only for the outside world: the web search, the LLM and the stance labeller.

- **Main seam: the existing HTTP test for the Story FactCheck** (`createApp` with fakes swapped in, `POST` and `GET /stories/:id/fact-check`).
  - The web search fake records every call's query and include/exclude domains, and returns results based on them.
  - The stance labeller fake returns scripted stances.
  - The scoring rules are tested **only through this seam**. There's no separate unit test of the scoring function. Each case feeds sources and stances in and checks the stored and returned Assessment, Confidence and evidence:
    - pages are grouped by site, including subdomains
    - the **Publisher**'s sites are excluded and dropped
    - a site with mixed pages counts as contradicting
    - the dissent cap
    - unknown-only support gives `LOW`
    - `.go.id` counts as Unknown
    - `DISPUTED`
    - a tie gives `UNCLEAR`
    - no counted site gives `UNCLEAR` with a null Confidence
    - the thresholds for `HIGH` and `MEDIUM`
  - Also through this seam:
    - two searches with the right domain filters
    - the explanation step receives the computed Assessment
    - quota is spent and refunded as before
    - the re-check rule
    - card `factCheckSummary` and `previousStoryFactCheck` (extend the existing badge tests)
- **Adapter tests (existing adapter test file):**
  - Tavily sends `include_domains` / `exclude_domains`.
  - The OpenRouter stance labeller's request schema and response parsing, including out-of-range indices.
  - The `explain` call.
- **Frontend helper tests (existing `node:test` file):**
  - Assessment and Confidence display.
  - Pill and accessible labels.
  - Reason-line and dissent-line formatting across counts and tiers.
  - Storyline link text.
- **Migration:** a check by `migration-checker` that the enum swap and row deletion are safe to deploy.

Prior art:
- The "Story FactCheck HTTP seam" suite (single runner, guardrails, failures, quota, two readers at once).
- The FactCheck badge and Storyline link suite.
- The OpenRouter and Tavily adapter suites.
- The frontend fact-check helper tests.

## Out of Scope

- **Integrating Jev.** This spec only adds the StanceLabeller interface. Evaluating Jev on about 30 hand-labelled Indonesian claim/source pairs, and adding a Jev adapter if it does better, is a follow-up.
- Showing Confidence as a number anywhere, including in the details panel.
- Filtering or sorting by Confidence on `/fact-checks`.
- Detecting buzzer networks automatically (for example, finding sites that publish identical text). Grouping by site and the dissent cap are the defences for now.
- Fetching full article text for stance labelling. Labelling uses search snippets, as the judge did.
- Letting users report or appeal a **FactCheck**.
- Changing **Story** chat's web search (ADR-0012).

## Further Notes

- **Unbuilt fact-check tickets.** Tickets 03 (re-check), 05 (browse page) and 06 (chat panel) in `.scratch/fact-checks/` aren't implemented yet. Build them against this spec's vocabulary (Assessment, Confidence, the re-check rule above) rather than the old verdicts, and update them when this spec's tickets are cut.
- **Choices the spec makes beyond the grilling session**, for the maintainer to confirm when reviewing tickets:
  - a site with mixed pages counts as contradicting
  - a tie gives `UNCLEAR`
  - tier weights of 3/2/1
  - a cap of 12 sites
  - the reason line is formatted on the frontend from evidence
- **The honest limit (ADR-0014).** Web search can't *find* the truth if every outlet is captured. The guarantee is only that a majority never quietly erases a minority, and that no badge claims more than its sources carry.
