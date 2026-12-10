# Local Development Setup

Setting up the production VPS instead? See [deployment.md](deployment.md).

## Postgres Container & Databases

- Container: `backend-postgres` (`localhost:5432`, start Docker Desktop and run `docker start backend-postgres`)
- Local development DB: `newsbit_dev`
- Local test DB: `newsbit_test` (configured in `backend/.env.test`)
- Remote DB (`backend/.env`): points to remote Supabase PgBouncer (`aws-0-ap-northeast-1.pooler.supabase.com:6543/postgres`). Do not apply remote schema changes by hand: the deploy pipeline applies pending migrations to Supabase (see Migrations below). Override `DATABASE_URL` explicitly when targeting local `newsbit_dev`.

## Migrations

**Remote (production) migrations** are applied automatically by the deploy pipeline: on every push to `main`, after CI passes, `prisma migrate deploy` runs in a one-off backend container against Supabase (using `DIRECT_DATABASE_URL`) before the running services are restarted (see [deployment.md](deployment.md)). Commit the migration with the code that needs it. Because the previous release keeps serving between the migration and the restart, and again after a rollback, every migration must stay compatible with the previous release: add columns as nullable or with defaults, and drop or rename a column only in a later release after no running code uses it.

Local and test databases:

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
