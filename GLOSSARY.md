# NewsBit

A daily news aggregation and AI Q&A web application that summarizes multi-source Indonesian news in under 15 seconds and lets users ask follow-up questions grounded in news sources.

## Language

**Digest**:
The collection of curated **Story** items published for a single calendar date in WIB (`Asia/Jakarta`).
_Avoid_: Feed, daily list, batch

**Story**:
A single news event under one **Topic** synthesized from one or more **SourceArticle** records, containing a summary, key points, and cross-source perspective comparison. Multi-source coverage is measured by distinct publishers, and an existing **Story** in the same **Digest** is updated in place when later articles cover the same event.
_Avoid_: Article, news item, post

**SourceArticle**:
An original news article ingested from a single external publisher (e.g., CNN Indonesia, Detik, ANTARA) that serves as evidence and attribution for a **Story**.
_Avoid_: Raw news, scraped page, story

**Topic**:
One of the 8 canonical news categories (`nasional`, `ekonomi`, `teknologi`, `internasional`, `olahraga`, `hiburan`, `gaya-hidup`, `otomotif`) used to organize **Story** items and user preferences.
_Avoid_: Category, tag, channel

**User**:
An authenticated NewsBit reader mirrored from Supabase Auth who stores **Topic** preferences, owns **ChatThread** conversations, and consumes **DailyQuota**.
_Avoid_: Account, reader, member, profile

**ChatThread**:
A persistent conversation between one authenticated **User** and the AI agent scoped to a single **Story**.
_Avoid_: Session, chat room

**ChatMessage**:
A single `USER` or `ASSISTANT` turn inside a **ChatThread**, where assistant replies include source citations.
_Avoid_: Prompt, reply, bubble

**DailyQuota**:
The per-**User** daily allowance of AI agent questions, configured externally and reset at 00:00 WIB.
_Avoid_: Rate limit (for business-tier allowance), credit

**Bookmark**:
A **Story** that a **User** saved to revisit later. It is removed together with its **Story**.
_Avoid_: Favorite, saved item, pin

**ReadingHistory**:
The record of which **Story** items a **User** opened while signed in, keeping one entry per **Story** with its first and most recent read times.
_Avoid_: Log, recently viewed, activity

**Storyline**:
A chain of **Story** items from successive **Digest**s that cover one ongoing event, each linked to its predecessor with a short note of what changed.
_Avoid_: Thread (clashes with **ChatThread**), saga, follow-up

**IngestRun**:
A tracked execution of the daily news ingestion pipeline for a **Digest** date, used to enforce single-flight execution and report run status and outcomes.
_Avoid_: Job, worker, task, batch
