# Use Supabase Auth instead of custom JWT endpoints

We use Supabase Auth for user authentication and drop the four custom `/auth/*` endpoints from Express (register, login, refresh, logout). The frontend authenticates via the Supabase SDK and sends the Supabase JWT as a Bearer token; Express only verifies the token in middleware.

## Considered Options

- **Custom JWT + HttpOnly refresh token rotation (Kontrak API v1)**: Requires building and securing password hashing, token rotation, and reuse detection from scratch, expanding MVP scope and security surface.
- **Supabase Auth (chosen)**: Matches the team's Nov 30 decision, delegates sensitive auth mechanics to Supabase, and cuts backend MVP scope.
