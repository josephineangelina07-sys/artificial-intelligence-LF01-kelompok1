# One shared, credited FactCheck per Story instead of a standalone paste tool

The original API contract planned private fact-checks of pasted text or URLs on a standalone `/fact-checks` tool page. We decided instead that a **FactCheck** belongs to a **Story**. It checks the **Story**'s central claim against independent web sources, the first **User** to run it spends **DailyQuota** units (3 per run since 2026-12-15, set by `FACT_CHECK_QUOTA_COST`; originally 1) and is credited as its **Checker**, and the result is public to every **User** and **Guest**. Others never pay again for the same check, and the feature reads as part of a news site rather than a generic "paste here" tool. `/fact-checks` becomes a read-only browse page of checked **Story** items.

## Consequences

- **At most one current FactCheck per Story.** A run first claims the **Story** with a `PENDING` row under a lease, so concurrent readers wait instead of paying twice. A re-check replaces the result, and is allowed only after the **Story** is updated in place, or 6 hours after an `UNVERIFIED` result.
- **Web search is required.** Checking a **Story** against our own archive would be circular, so the feature is unavailable without a web search key.
- **Lifecycle follows the Story, not the Checker.** A **FactCheck** is deleted with its **Story** (no refund). When the **Checker**'s **User** is deleted, the credit falls back to a neutral name.
- **Public credit uses the display name only.** It is never the email, and the **User** is told before they spend the unit.

## Considered Options

- **Private per-User checks of pasted text (original contract, dropped)**: every reader pays for the same check, and a paste box feels like a separate tool.
- **Per-reader claim checks shared on the Story page**: many near-duplicate checks per **Story** with little reuse. Free-form claim questions go to **Story** chat with web search instead (ADR-0012).
