# Local Development Setup

## Postgres Container & Databases

- Container: `backend-postgres`
- Development DB: `newsbit_dev` (configured in `backend/.env`)
- Test DB: `newsbit_test` (configured in `backend/.env.test`)

## Migrations

Run from `backend/`:

- `npm run db:migrate`: runs `prisma migrate dev` and regenerates the Prisma 7 client.
- `npm run db:migrate:test`: applies pending migrations to the `*_test` database defined in `backend/.env.test`.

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
