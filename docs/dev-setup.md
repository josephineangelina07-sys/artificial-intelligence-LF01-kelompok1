# Local Development Setup

Setting up the production VPS instead? See [deployment.md](deployment.md).

## Postgres Container & Databases

- Container: `backend-postgres` (`localhost:5432`, start Docker Desktop and run `docker start backend-postgres`)
- Local development DB: `newsbit_dev`
- Local test DB: `newsbit_test` (configured in `backend/.env.test`)
- Remote DB (`backend/.env`): points to remote Supabase PgBouncer (`aws-0-ap-northeast-1.pooler.supabase.com:6543/postgres`). Apply remote schema changes via Supabase MCP `apply_migration`, or override `DATABASE_URL` explicitly when targeting local `newsbit_dev`.

## Migrations

Run from `backend/`:

- `npm run db:migrate`: runs `prisma migrate dev` and regenerates the Prisma 7 client (pass local `DATABASE_URL` for `newsbit_dev` so it does not target Supabase PgBouncer).
- `npm run db:migrate:test`: applies pending migrations to the `*_test` database defined in `DATABASE_URL` (defaults to `backend/.env.test`).

## Parallel Sessions (Git Worktrees & Isolated Test DB)

When running concurrent tickets or agents, isolate each session in its own worktree and `*_test` database:

1. Create a worktree: `git worktree add ../wt-<ticket> -b feat/<ticket>`
2. Create a dedicated `*_test` database inside `backend-postgres` (e.g. `newsbit_test_<slug>`) and set `DATABASE_URL` in your shell to that database before running `npm run db:migrate:test` and `npm test` (`getTestDatabaseUrl()` preserves an already-set `DATABASE_URL`).

## Verification

Run the full check suite from `backend/`:

```sh
npm run check
```

## Windows PowerShell `psql` Tip

Pipe SQL via stdin to avoid PowerShell double-quote escaping issues when querying inside Docker:

```powershell
'SELECT id, slug FROM "Topic";' | docker exec -i backend-postgres psql -U postgres -d newsbit_dev
```
