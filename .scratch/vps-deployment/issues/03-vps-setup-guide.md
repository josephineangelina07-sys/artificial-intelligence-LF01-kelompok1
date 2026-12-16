# 03: One-Time VPS Setup Guide

**What to build:** A deployment guide in `docs/` that takes someone from a fresh Ubuntu VPS to a server ready to receive automated deploys. A teammate following it once ends up with Docker installed, a deploy user reachable by the GitHub Actions SSH key, the deploy directory and env files in place, DNS pointed at the VPS, and every required GitHub secret set (parent spec: `vps-deployment`).

**Blocked by:** 02

**Status:** resolved

- [x] Guide covers: installing Docker Engine and the Compose plugin; creating a non-root deploy user in the `docker` group; generating a dedicated deploy SSH key pair and installing the public key; firewall allowing only SSH, 80 and 443; creating the deploy directory.
- [x] Guide lists every key of the backend env file with its production value or source: `CORS_ORIGIN` = public origin, `ENABLE_IN_PROCESS_CRON=false`, `TRUST_PROXY` (finalised in ticket 06), the PgBouncer `DATABASE_URL`, and a separate `DIRECT_DATABASE_URL` (Supabase direct/session connection on 5432, used only for migrations). It also states that env files are never committed.
- [x] Guide lists every GitHub repository secret/variable: `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY`, optional `VPS_PORT`, the public Supabase build values, `INGEST_SECRET`, `INGEST_API_URL`. It states which are secrets and which can be variables.
- [x] Guide covers pointing the domain's DNS A/AAAA record at the VPS before the first deploy, so Caddy can obtain a certificate.
- [x] Guide includes a first manual smoke run: start the stack from ticket 02 on the VPS by hand and see the health endpoint answer over HTTPS.
- [x] Linked from `README.md` and `docs/dev-setup.md`.
- [x] (Human) The guide is executed on the real VPS and the manual smoke run succeeds. Note any corrections back into the guide.

## Comments

- Guide: `docs/deployment.md`. Linked from `README.md` (Production section) and `docs/dev-setup.md` (top).
- Layout: real env files live in `/opt/newsbit/{.env,backend.env}` (where ticket 04's deploy will look once compose.yml and Caddyfile are copied to `/opt/newsbit/`). For the one-time smoke run the repo is cloned to `/opt/newsbit/src` and the env files are symlinked into `src/deploy/`, because compose.yml resolves `../backend`, `../frontend`, `./backend.env` and `.env` relative to itself. Images are built on the VPS (tag `local`); nothing is pulled from GHCR.
- `DIRECT_DATABASE_URL` is not in `backend/.env.example`; the guide tells readers to add it to `backend.env` (the backend container receives it too but ignores it). Ticket 04 may prefer a different home for it; adjust the guide if so. The smoke run reads it with `grep | cut` instead of sourcing the file, so special characters in the URL cannot break the shell.
- Ticket 03 criterion 2 says `TRUST_PROXY` is finalised in "ticket 05"; it is actually ticket 06. The guide links 06 and uses placeholder `2`.
- `INGEST_API_URL` is listed as a secret because the existing daily-ingest workflow reads `secrets.INGEST_API_URL`; public Supabase values are listed as variables (secrets also work).
- Not verified: Supabase connection-string hostnames/formats (no web access used; guide points to the Connect dialog and does not invent hostnames), the claim that the direct host is IPv6-only without the add-on, and the Docker apt / ufw / sshd commands (written from the official docs, not run). The human run-through should confirm them.
- Run on the real VPS (2026-12-10); the smoke run passed. Corrections added to the guide: unquoted env values, `P3018` on an already-changed schema, `sed -i` on the env symlinks, Windows `ssh-keyscan`, Supabase redirect URLs. SSH hardening (guide 1.4) has not been applied on the server yet.
