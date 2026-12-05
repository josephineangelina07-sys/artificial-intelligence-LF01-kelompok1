# Backend in `backend/` using TypeScript, Express, and Prisma over Supabase Postgres

The backend lives in a dedicated `backend/` directory inside the shared repository and uses TypeScript, Node.js, Express, and Prisma against Supabase PostgreSQL, while `@supabase/supabase-js` is used solely for JWT Auth verification.

## Considered Options

- **Direct `@supabase/supabase-js` database queries**: Couples data access to PostgREST conventions and loses Prisma's declarative schema migrations and generated types.
- **Plain JavaScript**: Faster initial setup, but weaker contract safety across API payloads, SSE events, and ingestion pipelines.
