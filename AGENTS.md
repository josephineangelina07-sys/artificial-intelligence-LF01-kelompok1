## Agent skills

### Issue tracker

Local markdown files under `.scratch/<feature-slug>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five canonical roles (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context (`GLOSSARY.md` + `docs/adr/` at repo root). See `docs/agents/domain.md`.

## Workspace

- **Backend**: Express + TypeScript + Prisma 7 service in `backend/` (test DB in `backend/.env.test`). Run `npm run check` from `backend/`.
- **Review standards**: Read `CODING_STANDARDS.md` during code review.
- **Local DB & shell**: See `docs/dev-setup.md` for Postgres container, test migrations, and Windows PowerShell tips.
- **File listing**: List repository files with `git ls-files`.
