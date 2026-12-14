# 06: FactCheck in the Story chat panel

**What to build:** When a reader opens **Story** chat on a checked **Story**, a compact verdict card sits at the top of the panel and links to the full **FactCheck** on the **Story** page. When the **Story** has no **FactCheck**, or a re-check is allowed, a "Cek fakta" chip sits next to the follow-up prompts. It opens the same confirm dialog, progress state and pending state as the **Story** page and runs the same shared **FactCheck**. The **FactCheck** is never added to the **ChatThread** as a **ChatMessage**. See spec: `../spec.md` (Frontend).

**Blocked by:** 03 (Re-check a stale or unverified FactCheck)

**Status:** ready-for-agent

- [ ] The chat panel (desktop panel and mobile sheet) reads `GET /stories/:id/fact-check` and shows the compact verdict card (badge, claim, muted **Checker** line) when a **FactCheck** exists.
- [ ] The "Cek fakta" chip appears only when no **FactCheck** exists or `canRecheck`, and is hidden when `enabled` is false. It reuses the run flow from tickets 01–03, including the **Guest** login prompt, `202` polling, the quota message and the quota badge update.
- [ ] Running a check from chat also updates the **Story** page section, through shared state or a refetch, so both surfaces agree.
- [ ] Nothing is posted to the chat messages endpoint, and the **ChatThread** history stays unchanged.
- [ ] Review with the `impeccable` skill so the card doesn't crowd the narrow chat panel.
- [ ] `npm run check` and `npm test` pass in `frontend/`.
