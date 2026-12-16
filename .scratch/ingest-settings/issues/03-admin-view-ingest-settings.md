# 03: Admin can view Ingest Settings (read-only)

**What to build:** A signed-in **Admin** opens a read-only **Ingest Settings** page from the account area. For each knob it shows the effective value, where the value comes from (env or default), a description and the allowed range. **Admin**s are the **User**s whose Supabase user ids are listed in `ADMIN_USER_IDS`. Regular **User**s never see the entry point, and the server refuses them. **Guest**s must sign in. See spec: `../spec.md`.

**Blocked by:** 01 (Ingest Settings resolver)

**Status:** ready-for-agent

- [ ] `ADMIN_USER_IDS` is a comma-separated list of Supabase user ids, trimmed, with blanks ignored. When it is unset, nobody is an **Admin**. It is documented in the env docs.
- [ ] The current-user response includes `isAdmin`.
- [ ] `GET /api/v1/admin/ingest-settings` returns one entry per registry knob with key, description, effective value, source, min and max. It sits behind the public rate limiter and uses the standard response envelope.
- [ ] A **Guest** gets 401 and a non-**Admin** **User** gets 403.
- [ ] Frontend: the typed API client gains the endpoint, and an **Admin**-only **Ingest Settings** page under the account area shows each knob with a source badge, description and range.
- [ ] The account-area link is rendered only when `isAdmin` is true. Visiting the page directly as a non-**Admin** shows a not-authorised state.
- [ ] HTTP tests through the app factory with an injected auth verifier: 401, 403, the **Admin** response shape, the sources (env vs default) and `isAdmin`.
- [ ] `npm run check` passes in `backend/` and `frontend/`.
