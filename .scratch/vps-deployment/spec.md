# NewsBit Continuous Deployment to a VPS

**Status:** ready-for-agent

## Problem Statement

NewsBit has a working backend (Express) and frontend (Next.js), a CI workflow that checks both on every push to `main`, and a scheduled workflow that triggers an **IngestRun** three times a day by calling `INGEST_API_URL`. Nothing actually runs NewsBit in production. There is no deployment target, no packaging (no container images, no process manager config) and no automation that moves a commit from `main` onto a server. A leftover empty `vercel.json` hints at an abandoned Vercel plan. Because of this:

- Readers cannot reach a live NewsBit, and the scheduled ingest workflow has no host to call.
- Shipping a change means manual steps on a server: pull, install, build, migrate, restart. These are error-prone, and it is easy to deploy code that failed CI.
- Remote schema changes are applied by hand through Supabase tooling, so the deployed code and the database schema can drift apart.
- If a deploy breaks the site, nothing detects it and there is no quick way back to the previous version.

## Solution

Every push to `main` that passes CI is deployed automatically to a single production VPS by GitHub Actions, without anyone logging into the server.

- GitHub Actions builds two container images (backend and frontend) tagged with the commit SHA and pushes them to GitHub Container Registry (GHCR).
- The workflow connects to the VPS over SSH. It applies pending Prisma migrations to the Supabase database, then pulls the new images and restarts the stack with Docker Compose.
- A reverse proxy (Caddy) terminates HTTPS for the production domain and exposes only the frontend. The backend is reachable only inside the Docker network, through the frontend's existing `/api/*` proxy.
- After the restart, the workflow checks the public health endpoint. If it does not become healthy, the deploy fails visibly in GitHub.
- Any previous commit can be redeployed by running the workflow manually with that commit's SHA.
- The scheduled ingest workflow keeps working unchanged. Only its `INGEST_API_URL` secret now points at the production domain.

## User Stories

1. As a developer, I want every push to `main` to deploy automatically, so that I never have to log into the VPS to ship a change.
2. As a developer, I want the deploy to run only after the backend and frontend CI checks pass, so that code that fails lint, typecheck, build or tests never reaches production.
3. As a developer, I want pushes to other branches and pull requests to never deploy, so that work in progress cannot affect production.
4. As a developer, I want images to be built on GitHub's runners rather than on the VPS, so that a small VPS is not overloaded by `next build` and the site stays up during the build.
5. As a developer, I want each image tagged with the commit SHA, so that I always know exactly which commit is running in production.
6. As a developer, I want the images stored in GHCR next to the repository, so that I don't need a separate registry account.
7. As a developer, I want pending Prisma migrations applied before the new backend starts, so that new code never runs against an old schema.
8. As a developer, I want a failed migration to stop the deploy and leave the running version untouched, so that a bad migration does not also take the app down.
9. As a developer, I want migrations to use a direct (non-PgBouncer) Supabase connection, so that `prisma migrate deploy` is not broken by the transaction pooler.
10. As a developer, I want the workflow to check the public health endpoint after restarting, so that a deploy that starts but doesn't serve traffic is reported as failed.
11. As a developer, I want a failed deploy to show up as a red run in GitHub Actions, with container logs in the job output, so that I can diagnose it without SSHing in.
12. As a developer, I want to redeploy any earlier commit SHA from the Actions UI, so that I can roll back in a few minutes.
13. As a developer, I want two pushes in quick succession to deploy one after the other rather than at the same time, so that concurrent deploys never race on the VPS.
14. As a developer, I want a newer push to supersede a queued older deploy, so that production converges on the latest `main`.
15. As a developer, I want the Compose file and Caddy config versioned in the repository and copied to the VPS by the workflow, so that server configuration changes are reviewed like code.
16. As a developer, I want one written, one-time VPS setup procedure (Docker, deploy user, SSH key, directory, env files, DNS), so that a new teammate can recreate the server.
17. As a developer, I want runtime secrets (Supabase keys, OpenRouter key, `INGEST_SECRET`, database URLs) kept in env files on the VPS rather than in the image, so that pulling an image never exposes a secret.
18. As a developer, I want GitHub repository secrets to hold only what the workflow itself needs (SSH host, user, key, and the public build-time Supabase values), so that the secret surface stays small.
19. As a developer, I want the frontend's public Supabase values provided at image build time, so that the browser bundle has the right Supabase project (these values are inlined at build).
20. As a developer, I want the frontend image built with the backend address set to the backend's internal Compose service name, so that the `/api/*` proxy reaches the backend inside the Docker network.
21. As a reader, I want NewsBit served over HTTPS on a real domain, so that login with Supabase Auth works and my browser trusts the site.
22. As a reader, I want the site to stay available during a normal deploy except for a few seconds of restart, so that browsing a **Digest** is rarely interrupted.
23. As a reader, I want the backend's per-IP rate limits to see my real IP rather than the proxy's, so that other readers' traffic does not throttle me.
24. As an operator, I want the backend not exposed directly on a public port, so that the only way in is through the frontend proxy and Caddy.
25. As an operator, I want the scheduled ingest workflow to trigger an **IngestRun** on the production domain three times a day, so that each day's **Digest** is built without manual action.
26. As an operator, I want in-process cron to stay disabled in production, so that an **IngestRun** is never triggered twice (once by GitHub Actions and once by the server).
27. As an operator, I want containers to restart automatically after a crash or a VPS reboot, so that NewsBit recovers without intervention.
28. As an operator, I want container logs rotated, so that the VPS disk does not fill up.
29. As an operator, I want old images pruned after a successful deploy, keeping at least the previous one, so that disk usage stays bounded while rollback remains quick.
30. As an operator, I want Caddy to obtain and renew TLS certificates automatically, so that HTTPS never lapses.
31. As a developer, I want the empty `vercel.json` removed and the docs updated to name the VPS as the production host, so that nobody is confused about where NewsBit runs.
32. As a developer, I want to build and run the production stack locally with Docker Compose, so that I can reproduce a production problem before pushing.

## Implementation Decisions

Decisions marked *(default)* were taken from the recommendations made during grilling and have not yet been explicitly confirmed by the user.

**Topology**

- Production is a single VPS running Docker Compose with three services: `caddy` (public 80/443), `frontend` (Next.js, internal port 3005) and `backend` (Express, internal port 3006). Only Caddy publishes host ports.
- The database stays on Supabase Postgres. No database runs on the VPS.
- Only one environment exists: production. No staging. *(default)*
- Vercel is dropped: `vercel.json` is deleted.

**Images**

- Two multi-stage Dockerfiles on a Node 24 base, matching CI's Node version: one for the backend, one for the frontend.
- The backend image runs the compiled server (`node dist/server.js`) as a non-root user, with production dependencies and the generated Prisma client. It also includes the Prisma CLI, schema and migrations, so that the same image can run `prisma migrate deploy` as a one-off command.
- The frontend image uses Next.js `output: "standalone"`. This is a one-line change to the Next config. It is needed so the runtime image does not carry the full `node_modules`.
- Next.js evaluates and serializes `rewrites()` at build time. So `BACKEND_URL` is passed as a build argument set to the internal service address (`http://backend:3006`), not set at runtime. `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are also build arguments, read from GitHub repository variables or secrets.
- Images are pushed to GHCR under the repository owner, tagged with the full commit SHA and with `latest`.

**Workflow**

- Deployment is a new `deploy` job that depends on both existing CI jobs and runs only for `push` events on `main`. A separate `workflow_dispatch` path takes an optional `sha` input and redeploys that SHA's existing images without rebuilding them (rollback).
- The deploy runs under a single `concurrency` group for production that cancels pending runs, so at most one deploy runs at a time and the newest one wins.
- Steps:
  1. Build and push both images, using the GitHub Actions build cache.
  2. Copy the versioned Compose file and Caddyfile to the deploy directory on the VPS.
  3. SSH in and log in to GHCR with a short-lived token.
  4. Pull the images for the SHA.
  5. Run `prisma migrate deploy` in a one-off backend container. If it fails, abort before touching the running services.
  6. Run `docker compose up -d` with the new tag.
  7. Poll `https://<domain>/api/v1/health` (through Caddy → frontend → backend) until it succeeds or a timeout passes. On timeout, print the recent container logs and fail the job.
  8. Prune dangling and old images, keeping the current and previous tags.
- The image tag to run is passed to Compose as an environment variable (for example `IMAGE_TAG`), so a rollback is the same command with a different value.

**Secrets and configuration**

- Runtime configuration lives on the VPS in env files next to the Compose file, created once by hand and never committed: `backend.env` (all the keys in the backend `.env.example`) and a small file for frontend runtime values if any are needed. *(default)*
- Production backend values: `CORS_ORIGIN` = the public origin; `ENABLE_IN_PROCESS_CRON=false`; `TRUST_PROXY` = the number of proxy hops in front of the backend (Caddy + Next.js = 2), to be confirmed against what the backend sees in `X-Forwarded-For` during implementation.
- A separate `DIRECT_DATABASE_URL` (the Supabase direct or session-pooler connection on port 5432) is used only for the migration step. The app keeps using the PgBouncer `DATABASE_URL`.
- GitHub repository secrets: `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY` (a dedicated deploy key) and optionally `VPS_PORT`; the public Supabase build values; and the existing `INGEST_SECRET` and `INGEST_API_URL`. Set `INGEST_API_URL` to the production origin.

**Reverse proxy**

- Caddy serves the production domain with automatic HTTPS and reverse-proxies everything to `frontend:3005`. *(default)*
- SSE responses from Story Chat must not be buffered. Caddy streams by default; the implementer confirms that flushing works end to end through the Next.js rewrite.

**Ingest scheduling**

- The scheduled ingest workflow keeps running in GitHub Actions and is not changed. It reaches the backend through the frontend's `/api/*` proxy on the public domain. *(default)*

**Documentation**

- A deployment guide in `docs/` covers the one-time VPS setup, the required secrets and env files, and how to roll back.
- `README.md` and the production row of `docs/architecture.md` are updated to say production runs on a VPS.
- An ADR records "self-hosted VPS with Docker Compose + GHCR instead of Vercel/PaaS". It is hard to reverse, surprising given the earlier Vercel hints, and the result of a real trade-off.

## Testing Decisions

- A good test here checks behaviour an operator can observe: the image builds, the stack starts, and the public health endpoint answers through the full proxy chain. It does not assert on Dockerfile or workflow internals.
- **Seam 1 (main, highest): the post-deploy smoke check.** After every deploy, the workflow requests the public health endpoint through Caddy → Next.js rewrite → backend. This one check proves TLS, routing, the `BACKEND_URL` build argument, backend startup, env loading and database connectivity, since the health route already touches the database. No new seam in application code is needed.
- **Seam 2: image builds in CI.** The images are built (but not pushed) for every PR as well, so a broken Dockerfile or a broken `standalone` build fails CI before merge, not during deploy.
- **Seam 3 (manual): local production stack.** Running the production Compose file locally, with a local env file, must serve the frontend and pass the same health check. This is documented in the deployment guide, not automated.
- No new unit tests. Existing `npm run check` suites in both packages stay the gate before deploy.
- Prior art: the existing health route (deliberately mounted outside rate limiting) and the existing ingest workflow's `curl` + status-check + poll pattern, which the smoke check should mirror.

## Out of Scope

- Staging or preview environments per PR.
- Zero-downtime (blue/green) deploys. A few seconds of restart is acceptable.
- Moving Postgres off Supabase or self-hosting Supabase.
- Infrastructure-as-code for provisioning the VPS itself (Terraform, Ansible). The one-time setup is a documented manual procedure.
- Monitoring, alerting and uptime dashboards beyond the post-deploy health check.
- Automatic rollback on a failed health check. Rollback is a manual redeploy of a previous SHA.
- Moving ingest scheduling into the server (in-process cron).
- Database backups (Supabase owns these).

## Further Notes

- **Assumptions to confirm** (questions from grilling that were not answered): the VPS runs a recent Ubuntu with at least 1 GB RAM; a domain is or will be pointed at it; Docker is not yet installed; frontend and backend both run on the VPS; only production exists; ingest stays in GitHub Actions. If the VPS has less than 1 GB RAM, the plan still works, because images are built on GitHub's runners.
- **Deploy during an IngestRun:** restarting the backend while an **IngestRun** is RUNNING kills it mid-pipeline. The scheduled slots are 07:00, 12:00 and 18:00 WIB and each run takes a few minutes. The implementer should check what happens to a run interrupted this way (whether it stays RUNNING forever or blocks the next run's lock) and either document it or make the deploy wait while a run is in progress.
- **Migration process change:** after this lands, remote migrations are applied by the deploy pipeline, not by hand through Supabase MCP. `docs/dev-setup.md` must say so, to avoid double-applying.
- Migration files must stay backwards-compatible with the previous release for the few seconds between migrate and restart, and for rollbacks. A rollback does not reverse migrations.
