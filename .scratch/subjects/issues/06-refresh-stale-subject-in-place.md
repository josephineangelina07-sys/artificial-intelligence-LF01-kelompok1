# 06: Refresh a stale Subject in place

**What to build:** A **Subject** opened by a signed-in **User** more than 6 hours after its last collection is refreshed in the background, merging new coverage into existing **Story** items without ever deleting them. See `.scratch/subjects/spec.md` ("Refresh") and ADR-0008.

**Blocked by:** 04

**Status:** ready-for-agent

- [ ] Opening a Subject while signed in updates its last opened time
- [ ] A Subject is stale when its last collected time is older than the configurable freshness window (default 6 h); a signed-in open of a stale `READY` Subject starts one refresh if no job is running and the global ceiling allows, and the response still returns the current Stories at once
- [ ] A Guest opening a stale Subject never starts a job and never updates last opened time
- [ ] `POST /subjects` landing on an existing stale Subject also starts a refresh, free to the caller
- [ ] A refresh merges new articles into existing Stories in place (same-day merge approach of ADR-0008), adds new Stories, and never deletes Stories; chats, Bookmarks and FactChecks on existing Stories survive
- [ ] A refresh with too little coverage leaves the Subject `READY` with its existing Stories
- [ ] Refreshes count toward the global daily ceiling and are skipped silently when it is reached
- [ ] Structured refresh logs never contain the keyword
