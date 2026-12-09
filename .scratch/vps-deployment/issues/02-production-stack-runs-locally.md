# 02: Production Stack Runs Locally with Docker Compose

**What to build:** A developer can build the backend and frontend production images and start the full production topology (Caddy → Next.js frontend → Express backend, with Supabase as the database) with one Docker Compose command. The public health endpoint answers through the whole proxy chain. CI builds both images on every PR, so a broken image fails before merge (parent spec: `vps-deployment`).

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Backend image: multi-stage, Node 24, runs the compiled server as a non-root user, contains production dependencies and the generated Prisma client, and also contains the Prisma CLI, schema and migrations so that `prisma migrate deploy` can run in a one-off container from the same image.
- [ ] Frontend image: multi-stage, Node 24, uses Next.js `output: "standalone"`. `BACKEND_URL` (internal service address, e.g. `http://backend:3006`), `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are build arguments, because rewrites and public env are fixed at build time.
- [ ] `.dockerignore` files keep `node_modules`, `.env*`, build output and test artefacts out of the build context. No secret ends up in either image.
- [ ] A versioned production Compose file defines `caddy`, `frontend` and `backend`. Only Caddy publishes host ports (80/443). Backend runtime config comes from an env file that is not committed. The image tag comes from an `IMAGE_TAG` variable. Every service has `restart: unless-stopped` and log rotation.
- [ ] A versioned Caddyfile reverse-proxies the configured domain to the frontend with automatic HTTPS, and falls back to plain HTTP on `localhost` for local runs.
- [ ] Locally, `docker compose up` with a local env file serves the home page, `GET /api/v1/health` returns 200 through Caddy, and a Story Chat SSE response streams incrementally (not buffered until the end).
- [ ] The CI workflow builds (without pushing) both images on every pull request and push. A broken Dockerfile or standalone build fails CI.
- [ ] Existing `npm run check` in both packages still passes, and `npm run dev` / `npm start` keep working.
