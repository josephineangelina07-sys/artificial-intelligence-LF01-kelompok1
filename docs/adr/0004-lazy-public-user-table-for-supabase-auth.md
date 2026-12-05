# Mirror Supabase Auth users into `public.User` via lazy backend upsert

Authenticated requests verify the Supabase JWT via `@supabase/supabase-js` and lazily upsert a `public.User` row keyed by Supabase `auth.users.id` (UUID).

## Considered Options

- **Postgres trigger on `auth.users`**: Lives outside Prisma migrations and breaks local/test Postgres instances that lack Supabase's `auth` schema.
- **No `User` table (raw `userId` UUIDs)**: Loses foreign-key integrity across `UserTopic`, `ChatThread`, and `DailyQuota`, and leaves no local place for profile or tier metadata.
- **Separate `public.User` table + lazy upsert (chosen)**: Fully managed by Prisma, clean in test databases, and ready for future profile or subscription tier fields.
