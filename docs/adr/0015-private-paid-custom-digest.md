# Private, paid, one-day Custom Digest per Custom Topic request

ADR-0003 deferred on-demand custom topics. We now let a signed-in **User** spend 5 **DailyQuota** units (configurable) to request a **Custom Topic**, a free-text subject such as "banjir Jakarta". Each request runs its own background ingest and produces a **Custom Digest**: full **Story** items for that one WIB date, visible only to that **User**. It never carries over to the next day, never joins a **Storyline**, and is deleted with everything in it 30 days after it was made. We made it private, unlike the shared, credited **FactCheck** of ADR-0013. A FactCheck is shared because many readers reuse one check of the same **Story**. Free-text subjects rarely repeat exactly, so sharing would save little, and they say a lot about the person asking ("PHK pabrik X", an illness, a person's name), so showing them to others or crediting the requester would leak that.

## Consequences

- **Collection is a web search limited to the Publishers' domains** (Tavily, already used for FactCheck), over the 24 hours before the request. This keeps **Publisher** meaning the same vetted set, and the narrow, mainstream result set is why we do no moderation beyond length limits.
- **The same article can be in the Digest and in a Custom Digest.** A **SourceArticle**'s URL is unique within one Digest or Custom Digest, not system-wide. Otherwise a Custom Digest would lose the day's most important coverage.
- **Every paid request is its own Custom Digest.** A repeat request on the same day adds a new one and never replaces an earlier one, so no chats, **Bookmark**s or **FactCheck**s the **User** paid for are destroyed.
- **Private all the way down.** Chat, Bookmark, ReadingHistory and FactCheck all work on custom Stories but only for their **User**. Anyone else gets a 404. A custom **Story** has no canonical **Topic**.
- **Bounded cost.** Each Custom Digest is capped at 20 articles and 5 Stories (configurable). Each **User** can have one request in progress at a time. Units are refunded if the ingest fails or finds no articles. A request belongs to the WIB date it was made, even if it finishes after midnight.
- **First retention rule in the system.** Nothing else is deleted on a schedule yet. The main **Digest** is kept indefinitely.

## Considered Options

- **Shared Custom Digest, credited like FactCheck**: rejected because free-text queries rarely match exactly, and crediting the requester exposes what they searched for. An anonymous, exact-match shared variant could be added later without changing the private model.
- **Keyword filter over the three Publishers' RSS feeds only**: cheaper, but too thin for niche subjects to be worth 5 units.
- **Open web search across any Indonesian news site**: more coverage, but pulls in unvetted sites that would then count as **Publisher**s.
- **Replace the earlier snapshot on a same-day repeat request**: simpler, but deletes paid-for chats and FactChecks.
