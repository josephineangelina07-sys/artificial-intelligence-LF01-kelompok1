# Private, paid Custom FactCheck of a pasted URL or text

ADR-0013 dropped the standalone paste tool in favour of one shared **FactCheck** per **Story**, and ADR-0012 ruled out arbitrary URL fetching. We now add a second, separate kind of check for what the **Story** FactCheck cannot cover: a claim a **User** met elsewhere (a forwarded message, a social post, an article from a site that is not a **Publisher**). A signed-in **User** spends **DailyQuota** units to submit either a **URL** or pasted **text**. The result is a **Custom FactCheck**: an **Assessment** with a **Confidence**, an explanation and cited evidence, produced by the same pipeline as the **Story** FactCheck, and visible only to that **User**.

## Consequences

- **Private, not shared and not credited.** Unlike ADR-0013, the same page or message rarely recurs exactly, and what someone chooses to check says a lot about them. So the result belongs to its **User**, anyone else gets a 404, and there is no **Checker** credit. Pasted text is never shared or shown to anyone else.
- **Page text comes from Tavily Extract, never from our server.** Tavily fetches the URL, so the backend never connects to a host a **User** typed. This keeps the SSRF risk that ADR-0012 named out of our network, and we write no fetcher. We still validate the URL (http/https only, no credentials, no IP literals or `localhost`) as defence in depth.
- **Text mode is the fallback.** Paywalled, JavaScript-only or blocked pages cannot be extracted. The run fails, the units are refunded, and the message points the **User** to paste the text instead.
- **The page cannot confirm itself.** For a URL check, the page's own registrable domain is excluded from the **Independent Source**s, as a **Story**'s **Publisher**s are in ADR-0013. A pasted text has no domain to exclude.
- **Paid and bounded.** One run costs 4 units by default (`STANDALONE_FACT_CHECK_QUOTA_COST`): the 3 units of a **Story** FactCheck plus the extract call. Each **User** can have one in progress at a time. Units are refunded if the page cannot be read, the pipeline fails or the run is abandoned. Developer accounts are exempt.
- **Background run, polled by the page.** Extraction plus the pipeline can run longer than a comfortable single request, so the request returns at once and the page polls, like a **Custom Digest**.
- **Removed after 30 days**, with the same retention job as a **Custom Digest**. The submitted text is stored only until then.
- **Provider disclosure.** Pasted text and the claim searched from it go to Tavily and the LLM provider. The page says so before the **User** spends units.
- **Unavailable without `TAVILY_API_KEY`**, as the **Story** FactCheck is.

## Considered Options

- **Own SSRF-hardened fetcher**: more control over extraction, but it needs DNS and IP checks, redirect, size and content-type limits, and HTML-to-text code we would own and have to keep safe.
- **Shared result per normalised URL**: cheaper at scale, but it needs staleness and re-check rules, and text mode would still have to be private. Can be added later without changing the private model.
- **Guests get a free try**: easier to discover, but it exposes fetch and LLM spend to unauthenticated abuse.
- **Turn the pasted URL into a Story and reuse the Story FactCheck**: rejected, because a **Story** is a vetted, multi-**Publisher** event and a user-supplied page would pollute the **Digest**.
