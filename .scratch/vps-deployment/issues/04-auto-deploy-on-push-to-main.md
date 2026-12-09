# 04: Automatic Deploy with Migrations on Every Push to `main`

**What to build:** Every push to `main` that passes the backend and frontend CI checks is deployed to the VPS without human action. The images are built and pushed to GHCR tagged with the commit SHA, pending Prisma migrations are applied to Supabase, the stack is restarted on the new tag, and the public health endpoint is checked. A developer pushes to `main` and a few minutes later the HTTPS site runs that commit, or the run is red with the reason in the log (parent spec: `vps-deployment`).

**Blocked by:** 02, 03

**Status:** ready-for-agent

- [ ] A `deploy` job runs only for `push` events on `main`, and only after both existing CI jobs succeed. Pull requests and other branches never deploy.
- [ ] A single production `concurrency` group ensures one deploy at a time. A newer push cancels a pending older deploy.
- [ ] Both images are built with the GitHub Actions cache and pushed to GHCR tagged with the full commit SHA and `latest`. The workflow requests only the permissions it needs (`contents: read`, `packages: write`).
- [ ] The versioned Compose file and Caddyfile are copied to the deploy directory on the VPS on every deploy, so server config changes ship like code.
- [ ] Over SSH, the VPS logs in to GHCR with a short-lived token and pulls the images for the SHA.
- [ ] `prisma migrate deploy` runs in a one-off backend container using `DIRECT_DATABASE_URL` before any running service is touched. If the migration fails, the job fails and the previous version keeps serving.
- [ ] `docker compose up -d` starts the stack with `IMAGE_TAG` set to the SHA.
- [ ] A smoke check polls `https://<domain>/api/v1/health` (through Caddy → Next.js → backend), mirroring the polling pattern of the daily ingest workflow. On timeout it prints recent logs of all containers and fails the job.
- [ ] `docs/dev-setup.md` no longer says remote migrations are applied by hand through Supabase MCP. It says they are applied by the deploy pipeline, and that migrations must stay compatible with the previous release.
- [ ] Demo: a visible change merged to `main` appears on the production domain with no manual step. A deliberately broken health check (tested on a throwaway branch with the trigger temporarily widened, then reverted) produces a red run with container logs.
