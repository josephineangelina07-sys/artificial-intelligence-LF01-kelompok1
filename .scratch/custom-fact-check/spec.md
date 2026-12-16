# Private, paid Custom FactCheck of a pasted URL or text

Status: ready-for-agent

> Settled with the maintainer on 2026-12-16.
> - **ADR-0016**: private, paid **Custom FactCheck** of a pasted **URL** or **text**, page text read through Tavily Extract, kept 30 days. Reverses the "standalone tool is out of scope" lines of `.scratch/fact-checks/spec.md` and ADR-0012/0013 for this one private variant.
> - `GLOSSARY.md`: new **Custom FactCheck**; **DailyQuota** and **FactCheck** widened.

## Problem Statement

The **FactCheck** on a **Story** only covers events NewsBit's three **Publisher**s reported. A **User** often meets a claim somewhere else: a forwarded chat message, a social post, an article from a site that is not a **Publisher**. They have no way to ask NewsBit what independent sources say about it.

## Solution

A signed-in **User** opens a "Cek Fakta" page, chooses **Tautan** (URL) or **Teks**, submits, and spends 4 **DailyQuota** units (configurable). In the background NewsBit reads the page through Tavily Extract (URL mode) or takes the pasted text, states its central claim, searches for **Independent Source**s, labels their stance, and produces an **Assessment** with a **Confidence**, an explanation and cited evidence, using the same pipeline as the **Story** FactCheck. The result is a **Custom FactCheck**, visible only to its **User** and deleted 30 days after it was made. If the page cannot be read or the run fails, the units are refunded and the **User** is pointed to text mode.

## User Stories

1. As a **User**, I want to paste a link and get an Assessment of its central claim, so that I can check an article from any site.
2. As a **User**, I want to paste text instead, so that I can check a forwarded message or a page that cannot be read.
3. As a **User**, I want to see the cost and my remaining **DailyQuota** before I confirm, and the button disabled with an explanation when I cannot afford it.
4. As a **User**, I want a clear validation message for a malformed link, a link to a private address, or text that is too short or too long, before I pay.
5. As a **User**, I want to be told that pasted text and its claim go to search and AI providers, before I spend units.
6. As a **User**, I want the check to run in the background with a status that updates without reloading.
7. As a **User**, I want my units refunded automatically if the page cannot be read, the run fails or is abandoned, and a message that suggests text mode when a page could not be read.
8. As a **User**, I want a second request blocked while one is in progress, so that a double-click does not charge me twice.
9. As a **User**, I want the result to show the Assessment, Confidence wording, explanation and cited Independent Sources like a Story FactCheck, never "verified" or "hoax".
10. As a **User**, I want the page I checked never counted as its own evidence.
11. As a **User**, I want a list of my Custom FactChecks from the last 30 days, newest first, each showing "kedaluwarsa dalam N hari".
12. As a **User**, I want an expired Custom FactCheck, and the text I pasted, to disappear completely.
13. As a **Guest**, I want to see the Cek Fakta page with a prompt to sign in, so that I learn the feature exists.
14. As another **User**, I want "not found" on someone else's Custom FactCheck, so that privacy holds.
15. As a developer account in `UNLIMITED_QUOTA_EMAILS`, I want checks to cost nothing.
16. As the operator, I want the cost, text length limit and retention to be configurable, and the feature reported unavailable without a web search key.
17. As the operator, I want logs that never include the URL, pasted text or extracted page text.

## Out of Scope

- Sharing a result, or a shared cache keyed by URL.
- Guests running a check.
- Our own page fetcher, PDF or image input, and checking several claims in one run.
- Re-checking a result (submit again for a new one).
- Component or end-to-end test tooling for the frontend.
