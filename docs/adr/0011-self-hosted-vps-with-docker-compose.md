# Self-hosted VPS with Docker Compose instead of Vercel or a PaaS

Production NewsBit runs on a single self-hosted VPS. Docker Compose runs three containers: Caddy (HTTPS, the only public port), the Next.js frontend and the Express backend. GitHub Actions builds both images after CI passes on `main`, pushes them to GitHub Container Registry tagged with the commit SHA, and deploys them to the VPS over SSH. The database stays on Supabase Postgres (ADR-0002). The backend is not exposed publicly. Every request, including the scheduled ingest trigger, reaches it through the frontend's `/api/*` proxy.

## Considered Options

- **Vercel for the frontend + a PaaS (Render/Railway/Fly) for the backend**: the original plan, and the reason for the old empty `vercel.json` and Vercel notes in the project doc. It was dropped because it means two hosts, two sets of secrets and a public backend URL. Long-lived Story Chat SSE streams and the multi-minute background **IngestRun** (ADR-0008) also fit poorly with serverless function time limits and free-tier sleep.
- **Build on the VPS (git pull + `npm run build` + PM2/systemd)**: simpler, but `next build` is too heavy for a small VPS and the site degrades while it builds. Rolling back means rebuilding an old commit.
- **Docker Compose + GHCR images built in CI (chosen)**: the VPS only pulls and restarts. The commit SHA tag says exactly what is running, and rolling back means redeploying an older tag.

## Consequences

- The team owns the server: OS updates, firewall, disk, and Docker itself.
- Next.js fixes `NEXT_PUBLIC_*` values and the `/api/*` rewrite target at build time, so the frontend image is built per environment rather than configured purely at runtime.
- In production, remote Prisma migrations are applied by the deploy pipeline (on a direct, non-PgBouncer Supabase connection), not by hand.
- Restarting the backend during a RUNNING **IngestRun** drops that run. Its lease expires and the next run marks it FAILED (ADR-0008).
