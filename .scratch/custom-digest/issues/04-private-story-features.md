# 04: Private Story features on custom Stories

**What to build:** The owner of a **Custom Digest** can use everything a **Story** offers on its custom Stories, and nobody else can see any of it. See `.scratch/custom-digest/spec.md`.

**Blocked by:** 02

**Status:** done

- [x] The owner can open a custom Story, its ChatThread, Bookmark it, see it in ReadingHistory and run a FactCheck that spends their DailyQuota
- [x] A Guest or another User gets 404 on the Story, timeline, chat, Bookmark and FactCheck routes for a custom Story
- [x] A FactCheck on a custom Story shows no public Checker credit and never appears on the FactCheck browse page
- [x] The owner's Bookmarks and ReadingHistory lists include their custom Stories, never anyone else's
- [x] Frontend Story page shows the Custom Topic label in place of the Topic badge

## Comments

- There is no FactCheck browse page yet, so "never appears on the FactCheck browse page" holds trivially; any future browse query must filter `customDigestId: null`.
- The owner sees their own name as Checker on a private FactCheck; nothing is shown to anyone else. The FactCheck copy on a custom Story says the result is private instead of public.
- The Storyline timeline stays 404 for a custom Story, owner included (custom Stories never join a Storyline); the Story page already treats that as an empty timeline.
