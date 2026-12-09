# 01: ADR for VPS Deployment and Removal of the Vercel Leftovers

**What to build:** Record the decision to run NewsBit production on a self-hosted VPS (Docker Compose, images from GHCR, deployed by GitHub Actions) instead of Vercel or another PaaS, and remove the leftovers that suggest otherwise. After this, a reader of the repo can tell where production runs and why (parent spec: `vps-deployment`).

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Add the next-numbered ADR in `docs/adr/` covering: the decision (single VPS, Docker Compose, Caddy, GHCR, GitHub Actions deploy after CI), the alternatives considered (Vercel for the frontend plus a PaaS for the backend; building on the VPS with PM2), and the reasons (one host for frontend and long-running backend/SSE, no build load on a small VPS, rollback by image tag). Note that the database stays on Supabase (ADR-0002).
- [ ] Delete the empty `vercel.json`.
- [ ] Update `README.md` and the "Production Deployment & External Cron" row of `docs/architecture.md` to say production runs on a VPS, and link the ADR.
- [ ] Remove or reword the comment in the frontend Next config that mentions Vercel, so it does not contradict the ADR.
