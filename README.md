# NewsBit

NewsBit summarizes multi-source Indonesian news into a daily **Digest** that can be read in under 15 seconds. Signed-in users can ask an AI agent follow-up questions about each **Story**, grounded in the original publisher articles.

- Domain vocabulary: [GLOSSARY.md](GLOSSARY.md)
- Architecture & flows (as-built, Indonesian): [docs/architecture.md](docs/architecture.md)
- Architecture decisions: [docs/adr/](docs/adr)
- Project proposal archive (pre-implementation, Indonesian): [docs/newsbit-project-doc.md](docs/newsbit-project-doc.md)
- Backend MVP spec and tickets: [.scratch/newsbit-backend-mvp/](.scratch/newsbit-backend-mvp)

## Frontend (`frontend/`)

Next.js 16 (App Router) + React 19 + Tailwind CSS 4, served on `http://localhost:3005`. It proxies `/api/*` to the backend, so run both. No UI is built yet; see [frontend/README.md](frontend/README.md) for setup, structure and the typed API client.

```bash
cd frontend
npm install
cp .env.example .env.local   # Supabase URL + anon key for login
npm run dev
```

To configure Google OAuth (Google Cloud Console + Supabase Dashboard) and populate `frontend/.env.local` interactively in Git Bash:

```bash
bash scripts/setup-google-oauth.sh
```

## Backend (`backend/`)

Express 5 + TypeScript + Prisma on PostgreSQL (Supabase in production), Supabase Auth for identity, and OpenRouter `openai/gpt-oss-120b` for synthesis and chat.

### Setup

```bash
cd backend
npm install
cp .env.example .env   # then fill in DATABASE_URL, SUPABASE_*, OPENROUTER_API_KEY, INGEST_SECRET
npm run db:migrate
npm run db:seed
npm run dev            # http://localhost:3006/api/v1/health
```

Populate today's Digest by triggering an ingest:

```bash
curl -X POST http://localhost:3006/api/v1/internal/ingest \
  -H "X-Ingest-Secret: <INGEST_SECRET>" -H "Content-Type: application/json" -d '{"force":false}'
```

### Tests

Integration tests use a real PostgreSQL database whose name ends in `_test`. They refuse to run against any other database, because they wipe its tables.

```bash
cd backend
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/newsbit_test npx prisma migrate deploy
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/newsbit_test npm test
npm run typecheck
```

## Production (`deploy/`)

Production runs on a single VPS with Docker Compose: Caddy (HTTPS, the only public port) → Next.js frontend → Express backend, with Supabase as the database. See [ADR-0011](docs/adr/0011-self-hosted-vps-with-docker-compose.md) for why. Spec and tickets: [.scratch/vps-deployment/](.scratch/vps-deployment). To set up a server from scratch (Docker, deploy user, firewall, env files, GitHub secrets, DNS, first smoke run), follow [docs/deployment.md](docs/deployment.md).

Once the server is set up, pushes to `main` that pass CI are deployed automatically (images to GHCR, Prisma migrations, restart, health check). Enable it with the `DEPLOY_ENABLED` repository variable; details in [docs/deployment.md](docs/deployment.md#6-automated-deploy).

Run the production stack locally:

```bash
cp deploy/.env.example deploy/.env            # SITE_ADDRESS, NEXT_PUBLIC_SUPABASE_*
cp backend/.env.example deploy/backend.env    # backend runtime config
# In deploy/backend.env, localhost is the container itself: reach a Postgres on
# your machine through host.docker.internal, and set CORS_ORIGIN=http://localhost.
docker compose -f deploy/compose.yml run --rm --no-deps backend npx prisma migrate deploy
docker compose -f deploy/compose.yml up -d --build
curl http://localhost/api/v1/health
```

Only Caddy publishes ports. The backend is reachable only through the frontend's `/api/*` proxy. Story Chat streams through that proxy because the backend sends `Cache-Control: no-transform` on its SSE responses. Without that header, Next.js compression buffers the whole stream.
