# 03: One-Time VPS Setup Guide

**What to build:** A deployment guide in `docs/` that takes someone from a fresh Ubuntu VPS to a server ready to receive automated deploys. A teammate following it once ends up with Docker installed, a deploy user reachable by the GitHub Actions SSH key, the deploy directory and env files in place, DNS pointed at the VPS, and every required GitHub secret set (parent spec: `vps-deployment`).

**Blocked by:** 02

**Status:** ready-for-agent

- [ ] Guide covers: installing Docker Engine and the Compose plugin; creating a non-root deploy user in the `docker` group; generating a dedicated deploy SSH key pair and installing the public key; firewall allowing only SSH, 80 and 443; creating the deploy directory.
- [ ] Guide lists every key of the backend env file with its production value or source: `CORS_ORIGIN` = public origin, `ENABLE_IN_PROCESS_CRON=false`, `TRUST_PROXY` (finalised in ticket 05), the PgBouncer `DATABASE_URL`, and a separate `DIRECT_DATABASE_URL` (Supabase direct/session connection on 5432, used only for migrations). It also states that env files are never committed.
- [ ] Guide lists every GitHub repository secret/variable: `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY`, optional `VPS_PORT`, the public Supabase build values, `INGEST_SECRET`, `INGEST_API_URL`. It states which are secrets and which can be variables.
- [ ] Guide covers pointing the domain's DNS A/AAAA record at the VPS before the first deploy, so Caddy can obtain a certificate.
- [ ] Guide includes a first manual smoke run: start the stack from ticket 02 on the VPS by hand and see the health endpoint answer over HTTPS.
- [ ] Linked from `README.md` and `docs/dev-setup.md`.
- [ ] (Human) The guide is executed on the real VPS and the manual smoke run succeeds. Note any corrections back into the guide.
