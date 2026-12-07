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
