# NewsBit

A daily news aggregation and AI Q&A web application that summarizes multi-source Indonesian news in under 15 seconds and lets users ask follow-up questions grounded in news sources.

## Language

**Digest**:
The collection of curated **Story** items published for a single calendar date in WIB (`Asia/Jakarta`).
_Avoid_: Feed, daily list, batch

**Custom Digest**:
The private collection of **Story** items that one paid **Custom Topic** request produced for its **User** on a single WIB date. A **User** may have several for the same subject and date, one per request. It is never part of the **Digest**, never joins a **Storyline**, and is removed with everything in it 30 days after it was made.
_Avoid_: Custom feed, search result, snapshot

**Story**:
A single news event under exactly one **Topic**, or within one **Custom Digest**, or within one **Subject**, synthesized from one or more **SourceArticle** records, containing a summary, an **Editorial Brief**, and perspective comparison across **Publisher**s. Multi-source coverage counts distinct **Publisher**s; later articles on the same event within the same **Digest** and **Topic** update the **Story** in place, while cross-day continuations form a **Storyline**. A **Story** in a **Custom Digest**, and everything attached to it, is visible only to that **Custom Digest**'s **User**.
_Avoid_: Article, news item, post

**Editorial Brief**:
A structured narrative breakdown of a **Story** comprising short thematic highlights, an optional significance note, and story-specific follow-up prompts for **ChatThread**.
_Avoid_: Bullet list, key points list

**SourceArticle**:
An original news article ingested into one **Digest** or one **Custom Digest** from a single **Publisher**; the same article may appear in both that may be linked to a **Story** as evidence and attribution, while unassigned or overflow articles remain in the **Digest** without a **Story**.
_Avoid_: Raw news, scraped page, story

**Publisher**:
An external Indonesian news organization whose articles NewsBit ingests as **SourceArticle** records (e.g., CNN Indonesia, Detik, ANTARA) and by which multi-source **Story** coverage is counted.
_Avoid_: Source, outlet, media

**Topic**:
One of the 8 canonical news categories (`nasional`, `ekonomi`, `teknologi`, `internasional`, `olahraga`, `hiburan`, `gaya-hidup`, `otomotif`) used to organize **Story** items and user preferences.
_Avoid_: Category, tag, channel

**Custom Topic**:
A short free-text subject (e.g. "banjir Jakarta", "IHSG") that one **User** asks NewsBit to cover for a single WIB date, paid from their **DailyQuota**. Unlike a **Topic** it is not one of the canonical categories, is private to the **User** who asked, and never carries over to the next day.
_Avoid_: Custom category, keyword, search, subscription

**Subject**:
A short free-text news subject (e.g. "IHSG", "banjir Jakarta") that a **User** searched for and that NewsBit then covered, kept as one shared, public set of current **Story** items. Unlike a **Topic** it is not one of the canonical categories; unlike a **Custom Topic** it is not private and not tied to one day. Searching for the same subject again, by anyone, reuses it, and it is refreshed when its coverage has gone stale. It never joins a **Storyline**, and is removed with everything in it after 30 days without being opened. Its creator is recorded internally only and is never shown.
_Avoid_: Searched topic, trending topic, keyword, tag, channel

**User**:
An authenticated NewsBit reader who stores **Topic** preferences, saves **Bookmark**s, tracks **ReadingHistory**, owns **ChatThread** conversations, and consumes **DailyQuota**.
_Avoid_: Account, reader, member, profile

**Guest**:
An unauthenticated reader who can browse **Digest**, **Story**, **Storyline**, **FactCheck**, and search results without signing in, but cannot run a **FactCheck**, without personalized **Topic** preferences, **Bookmark**s, **ReadingHistory**, or **ChatThread** access.
_Avoid_: Visitor, anonymous user

**ChatThread**:
A persistent conversation between one authenticated **User** and the AI agent scoped to a single **Story**. It is removed together with its **Story**.
_Avoid_: Session, chat room

**ChatMessage**:
A single user or assistant turn inside a **ChatThread**, where assistant replies are grounded in the **Story** and may include citations to linked **SourceArticle** records (omitted on refusals).
_Avoid_: Prompt, reply, bubble

**DailyQuota**:
The per-**User** daily allowance of **ChatThread** questions, **FactCheck** runs, **Custom FactCheck** runs, **Custom Topic** requests and **Subject** creations, reset at 00:00 WIB. A **FactCheck** run costs more units than a chat question, a **Custom FactCheck** costs slightly more than a **FactCheck**, and a **Custom Topic** request costs more than both. Creating a **Subject** costs less than a **Custom Topic** request, and opening an existing **Subject** is free. Reserved units are refunded if the work fails or is aborted before a result is delivered. Developer accounts named by the operator are exempt and have no limit.
_Avoid_: Rate limit (for business-tier allowance), credit

**FactCheck**:
A shared check of one **Story**'s central claims against **Independent Source**s, giving an **Assessment** with a **Confidence**, a short explanation and cited evidence. It never declares a claim true or false: it reports what independent sources say and how much weight that deserves. Each **Story** has at most one current **FactCheck**; it is run once by a **User** who spends their **DailyQuota** and is credited as its **Checker**, and is then visible to every **User** and **Guest**, except on a **Story** in a **Custom Digest**, where only its **User** sees it. It is removed together with its **Story**.
_Avoid_: Verification, hoax check, verdict

**Custom FactCheck**:
A private check of one claim a **User** pasted as a URL or as text, run through the same pipeline as a **FactCheck** and giving the same **Assessment**, **Confidence**, explanation and cited evidence. It belongs to that **User** alone, has no **Checker** credit, never cites the page that was checked as its own **Independent Source**, and is removed with the pasted text 30 days after it was made.
_Avoid_: Verification, hoax check, verdict, paste tool

**Assessment**:
The direction of a **FactCheck**: whether **Independent Source**s support, dispute or contradict the **Story**'s central claim, or are unclear about it.
_Avoid_: Verdict, ruling, verified/unverified

**Confidence**:
How much weight a **FactCheck**'s **Assessment** deserves, given how many **Independent Source**s agree, how reliable they are, and whether any disagree. It is never a guarantee of truth.
_Avoid_: Accuracy, truth score, certainty

**Independent Source**:
A web site, other than any **Publisher** covering the **Story**, used as evidence in a **FactCheck**. Each site counts once however many of its pages agree.
_Avoid_: Reference, external article, citation

**Source Tier**:
How much an **Independent Source** is trusted to be free of local pressure: Tier 1 for audited fact-checkers and foreign wire services, Tier 2 for press-council-verified Indonesian newsrooms, and Unknown for everything else, including government sites. Unknown sources still count, but cannot by themselves give a high **Confidence**.
_Avoid_: Credibility score, trust rank, whitelist

**Checker**:
The **User** credited on a **FactCheck** for running it, shown by display name or a neutral fallback, never by email.
_Avoid_: Author, owner, verifier

**Bookmark**:
A **Story** that a **User** saved to revisit later. It is removed together with its **Story**.
_Avoid_: Favorite, saved item, pin

**ReadingHistory**:
The record of which **Story** items a **User** opened while signed in, keeping one entry per **Story** with its first and most recent read times. It is removed together with its **Story**.
_Avoid_: Log, recently viewed, activity

**Storyline**:
A linear, non-branching chain of **Story** items across **Digest**s (with gaps of up to two days) that cover one ongoing event. Each **Story** links to at most one predecessor with a short note of what changed.
_Avoid_: Thread (clashes with **ChatThread**), saga, follow-up

**IngestRun**:
A tracked execution of the daily news ingestion pipeline for a **Digest** date that records collection and synthesis status and outcomes.
_Avoid_: Job, worker, task, batch
