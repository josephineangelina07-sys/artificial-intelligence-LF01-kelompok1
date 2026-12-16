# 04: Automatic Deploy with Migrations on Every Push to `main`

**What to build:** Every push to `main` that passes the backend and frontend CI checks is deployed to the VPS without human action. The images are built and pushed to GHCR tagged with the commit SHA, pending Prisma migrations are applied to Supabase, the stack is restarted on the new tag, and the public health endpoint is checked. A developer pushes to `main` and a few minutes later the HTTPS site runs that commit, or the run is red with the reason in the log (parent spec: `vps-deployment`).

**Blocked by:** 02, 03

**Status:** resolved

- [x] A `deploy` job runs only for `push` events on `main`, and only after both existing CI jobs succeed. Pull requests and other branches never deploy.
- [x] A single production `concurrency` group ensures one deploy at a time. A newer push cancels a pending older deploy.
- [x] Both images are built with the GitHub Actions cache and pushed to GHCR tagged with the full commit SHA and `latest`. The workflow requests only the permissions it needs (`contents: read`, `packages: write`).
- [x] The versioned Compose file and Caddyfile are copied to the deploy directory on the VPS on every deploy, so server config changes ship like code.
- [x] Over SSH, the VPS logs in to GHCR with a short-lived token and pulls the images for the SHA.
- [x] `prisma migrate deploy` runs in a one-off backend container using `DIRECT_DATABASE_URL` before any running service is touched. If the migration fails, the job fails and the previous version keeps serving.
- [x] `docker compose up -d` starts the stack with `IMAGE_TAG` set to the SHA.
- [x] A smoke check polls `https://<domain>/api/v1/health` (through Caddy → Next.js → backend), mirroring the polling pattern of the daily ingest workflow. On timeout it prints recent logs of all containers and fails the job.
- [x] `docs/dev-setup.md` no longer says remote migrations are applied by hand through Supabase MCP. It says they are applied by the deploy pipeline, and that migrations must stay compatible with the previous release.
- [x] Demo: a visible change merged to `main` appears on the production domain with no manual step. A deliberately broken health check (tested on a throwaway branch with the trigger temporarily widened, then reverted) produces a red run with container logs.

## Comments

Implementation (not yet run on GitHub or a real VPS):

- `.github/workflows/deploy.yml` (reusable, `workflow_call`, input `sha`) holds build/push and deploy; `ci.yml` has a `deploy` job gated on `push` to `main`, `needs` the three CI jobs, and `vars.DEPLOY_ENABLED == 'true'`, so pushes stay green until the server is ready.
- Concurrency is `production-deploy` with `cancel-in-progress: false`. A running deploy is never cut; GitHub keeps only the newest pending run, so a newer push supersedes a queued older one (this is how "newer push cancels a pending older deploy" is met).
- `deploy/remote-deploy.sh` runs on the VPS: login (token via stdin), pull, migrate with `--pull never --no-deps`, persist `IMAGE_REPOSITORY`/`IMAGE_TAG` in `.env` only after migrations succeed, `up -d --no-build --remove-orphans`. It is meant to be extended by ticket 05 (rollback is the same script with an older tag; pruning can be added at the end).
- SSH uses plain `ssh`/`scp` with `StrictHostKeyChecking=yes`; new secret `VPS_KNOWN_HOSTS` and variables `PRODUCTION_URL`, `DEPLOY_ENABLED` are documented in `docs/deployment.md`.
- Deviation from the design: the deploy files are written with the key in `~/.ssh` and an ssh config host alias `vps`; the key and config are removed in a final `always()` step.
- Verified: actionlint (with shellcheck) clean on all workflows, shellcheck clean on `remote-deploy.sh`, `docker compose config -q` passes.
- Not verified: GHCR push/pull with `GITHUB_TOKEN`, the real SSH/scp flow, GitHub concurrency behaviour, and the Demo criterion.
- Local dry run of `remote-deploy.sh` (done after the first pass): a scratch copy of the server directory with only `compose.yml`, `Caddyfile`, `remote-deploy.sh`, `.env` and `backend.env` (no `../backend` or `../frontend`), a local `registry:2` standing in for GHCR, and a local Postgres.
  - Success path (`sha1`): images pulled, migrations applied, `.env` rewrote only the `IMAGE_*` lines (other lines kept), the stack started, and `/api/v1/health` returned 200 through Caddy.
  - Failed-migration path (`sha2` with a wrong `DIRECT_DATABASE_URL`): Prisma error, exit 1, `.env` still on `sha1`, the running containers still on `sha1`, and health still 200.
- Demo on production (2026-12-11): push `3128341` changed the page title and appeared on newsbit.site with no manual step. Run 48765911362 (branch `demo-broken-health`, smoke check pointed at a missing URL) went red after 3 minutes with HTTP 404, printed container state and logs, and skipped pruning. `main` was redeployed (run 48767315227) and the branch deleted.
