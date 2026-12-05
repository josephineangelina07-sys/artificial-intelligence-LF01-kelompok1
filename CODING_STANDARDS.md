# Coding Standards

Review guidelines for judgement calls in `backend/` not enforced by ESLint or TypeScript.

## HTTP Boundary & Error Contract

- Return `ok()` and throw `AppError` (from `src/lib/envelope.ts`) across all JSON endpoints.
- Validate request params, query, and payloads with Zod and format failures via `z.flattenError`.
- Extract shared param and payload guards into reusable helpers instead of duplicating validation across route handlers.
- Wrap graceful shutdown (`prisma.$disconnect()`) and DB unique-violation retries in explicit error handling.

## Shared Utilities

- Centralize cross-module helpers — error formatting (`formatErrorReason`), WIB date math (`src/lib/wib.ts`), and default env constants (`DEFAULT_CORS_ORIGIN`, etc.) — in one authoritative module rather than re-implementing per file.

## Privacy & Security Seam

- Select only public fields using explicit `satisfies Prisma.<Model>Select` objects so internal-only columns (such as `SourceArticle.extractedText`) never serialize into responses.
- Keep structured logs free of PII, tokens, and secrets.
- Compare shared secrets using constant-time equality (`crypto.timingSafeEqual`).

## Test Seam & Scope Discipline

- Exercise `createApp(deps)` via HTTP/SSE against a `*_test` Postgres database in integration tests; use the HTTP seam whenever a route exists.
- Build strictly what the active ticket specifies; omit speculative parameters, fallback branches, or unrequested env overrides.

## Domain Vocabulary

- Use canonical terms from `GLOSSARY.md` and `docs/adr/` in public APIs, schemas, and domain identifiers (`Story`, `Topic`, `User`, `ChatMessage`, `SourceArticle` rather than `article`, `category`, `account`, or `reply`).
