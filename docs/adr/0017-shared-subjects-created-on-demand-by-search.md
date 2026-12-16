# Shared Subjects created on demand by search

Search used to filter only what the daily ingest had already collected, and the 8 canonical **Topic**s were the only way to browse. Readers following something narrower ("IHSG", "Timnas U-23") found nothing. ADR-0015 gave them a private, paid, one-day **Custom Digest**, but that was built for sensitive subjects, not for growing what everyone can read. We now let a signed-in **User** who searches a keyword with thin results spend a small amount of **DailyQuota** (default 2 units) to create a **Subject**: a shared, public set of current **Story** items for that subject. Anyone, including a **Guest**, can then find and read it, and it is refreshed in the background when it has gone stale.

## Consequences

- **Custom Digest stays.** A **Subject** does not replace it. A **User** who does not want a subject visible to others still has the private, paid path of ADR-0015. ADR-0015's reasoning about leaking what a person asks for still holds for that path; for a Subject we accept it because the creator is never shown or credited, the subject text must pass a moderation check, and only mainstream **Publisher** coverage ever backs it.
- **Topic keeps its meaning**: the 8 canonical categories. A **Subject** is a separate concept and is not promoted into a **Topic**.
- **Same collection rules as ADR-0015**: a web search limited to the 3 **Publisher**s' domains, with the window widened to 48 hours by configuration. Fewer than 3 articles from fewer than 2 **Publisher**s means no **Story** is made and the units are refunded.
- **One LLM call guards and names the keyword**: it rejects unsafe keywords (no units charged, no Subject made), returns a canonical title, and picks an existing **Subject** when one is the same subject. This is what stops "AI", "ai " and "kecerdasan buatan" from becoming three Subjects. Embedding-based matching is deliberately not built yet.
- **Refresh keeps what readers made.** A refresh after the 6-hour freshness window updates existing **Story** items in place and adds new ones, as the same-day merge of ADR-0008 does. It never replaces the whole set, because chats, **Bookmark**s and **FactCheck**s hang off **Story** rows.
- **Bounded cost.** Creating a Subject is paid from **DailyQuota**, refunded on failure. Refreshes are free for the reader but only run when a signed-in **User** opens a stale Subject, one at a time per Subject, and both creations and refreshes count against a global daily ceiling. A **Guest** can never trigger spending.
- **Second scheduled deletion.** A **Subject** not opened for 30 days is deleted with everything in it, by the same secret-protected ingest trigger that already deletes expired **Custom Digest**s.

## Considered Options

- **Replace Custom Digest with Subjects**: simpler model, but rewrites a feature that has just shipped and removes the private path.
- **Free separate quota for Subjects**: a second counter with its own refund and exemption logic, for no benefit over a cheaper cost in the existing **DailyQuota**.
- **Search any news domain for 7 days**: more coverage, but it breaks the meaning of **Publisher** and the **Independent Source** rule of FactCheck.
- **Replace a Subject's Stories on every refresh**: simplest, but deletes chats, **Bookmark**s and **FactCheck**s attached to them.
- **Promote popular Subjects into the navbar Topics**: dropped, since **Topic** is a fixed set of categories.
