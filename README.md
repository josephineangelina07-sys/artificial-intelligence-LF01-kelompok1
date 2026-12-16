<a id="readme-top"></a>

<div align="center">

# 📰 NewsBit

### Berita hari ini, dipahami dalam 15 detik.

**Multi-source Indonesian news, synthesized into one daily Digest — with an AI agent that answers only from the sources.**

<br />

<a href="https://github.com/josephineangelina07-sys/artificial-intelligence-LF01-kelompok1/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/josephineangelina07-sys/artificial-intelligence-LF01-kelompok1/actions/workflows/ci.yml/badge.svg" /></a>
<a href="https://github.com/josephineangelina07-sys/artificial-intelligence-LF01-kelompok1/actions/workflows/daily-ingest.yml"><img alt="Daily Ingest" src="https://github.com/josephineangelina07-sys/artificial-intelligence-LF01-kelompok1/actions/workflows/daily-ingest.yml/badge.svg" /></a>
<a href="https://github.com/josephineangelina07-sys/artificial-intelligence-LF01-kelompok1/commits/main"><img alt="Last commit" src="https://img.shields.io/github/last-commit/josephineangelina07-sys/artificial-intelligence-LF01-kelompok1?color=A8452B" /></a>
<a href="https://github.com/josephineangelina07-sys/artificial-intelligence-LF01-kelompok1/stargazers"><img alt="Stars" src="https://img.shields.io/github/stars/josephineangelina07-sys/artificial-intelligence-LF01-kelompok1?color=3F5B3B" /></a>
<img alt="Tests" src="https://img.shields.io/badge/tests-168%20integration-3F5B3B" />
<img alt="Language" src="https://img.shields.io/badge/UI-Bahasa%20Indonesia-A8452B" />

<br />
<br />

<a href="#-quick-start"><strong>Quick Start</strong></a> ·
<a href="docs/architecture.md"><strong>Architecture</strong></a> ·
<a href="GLOSSARY.md"><strong>Glossary</strong></a> ·
<a href="docs/adr"><strong>ADRs</strong></a> ·
<a href="DESIGN.md"><strong>Design System</strong></a> ·
<a href="docs/deployment.md"><strong>Deployment</strong></a>

</div>

<br />

<details>
<summary><strong>📑 Table of Contents</strong></summary>

1. [About](#-about)
2. [Features](#-features)
3. [How It Works](#%EF%B8%8F-how-it-works)
4. [Built With](#%EF%B8%8F-built-with)
5. [Quick Start](#-quick-start)
   - [Prerequisites](#prerequisites)
   - [Backend](#1-backend)
   - [Frontend](#2-frontend)
   - [Populate a Digest](#3-populate-todays-digest)
6. [Testing](#-testing)
7. [API at a Glance](#-api-at-a-glance)
8. [Production](#-production)
9. [Project Structure](#-project-structure)
10. [Documentation](#-documentation)
11. [Roadmap](#%EF%B8%8F-roadmap)
12. [Contributors](#-contributors)

</details>

---

## 💡 About

Reading the news in Indonesia often means opening five tabs about the same event. **NewsBit** fixes that.

Three times a day it pulls articles from **24 RSS feeds** across **CNN Indonesia**, **Detik** and **ANTARA**, clusters coverage of the same event, and an LLM synthesizes each cluster into a single **Story**: a short summary, an **Editorial Brief**, and a comparison of how each **Publisher** framed it. Stories that continue across days are linked into a **Storyline**.

Signed-in readers can then ask follow-up questions about any Story. The AI agent answers **only** from the linked source articles, with citations, and refuses rather than inventing an answer.

> [!NOTE]
> The domain vocabulary (**Digest**, **Story**, **Storyline**, **Publisher**, …) is defined in [GLOSSARY.md](GLOSSARY.md). The README uses those terms in bold.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## ✨ Features

<table>
<tr>
<td width="50%" valign="top">

#### 🗞️ Daily Digest
One **Digest** per WIB (`Asia/Jakarta`) date, refreshed at **07:00 · 12:00 · 18:00 WIB**, with a browsable archive of previous days.

#### 🧩 Multi-source synthesis
Coverage of the same event is merged into one **Story**. Multi-publisher stories rank first, and perspective comparison shows how each outlet framed it.

#### 🔗 Storylines
Ongoing events link across days into a linear timeline (up to 14 entries), each step noting *what's new*.

#### 🔍 Search
Cross-day search over titles and summaries using hybrid Postgres full-text search (`indonesian`) and token `ILIKE`.

</td>
<td width="50%" valign="top">

#### 🤖 Grounded Story Chat
Ask questions about a Story over **SSE streaming**. Answers cite source articles, and the agent refuses when the sources don't cover the question.

#### 🎟️ Honest DailyQuota
15 questions per day by default, reset at 00:00 WIB. If a response fails or is aborted before the first token, the question is **refunded automatically**.

#### 👤 Guest-first
Anyone can read, search and browse Storylines without an account. Signing in (Google OAuth or email) unlocks *Untuk Kamu* topic filtering, bookmarks, reading history and chat.

#### 🏷️ 8 Topics
`nasional` · `ekonomi` · `teknologi` · `internasional` · `olahraga` · `hiburan` · `gaya-hidup` · `otomotif`

</td>
</tr>
</table>

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## ⚙️ How It Works

```mermaid
flowchart LR
    subgraph Sources["📡 24 RSS feeds"]
        CNN[CNN Indonesia]
        DTK[Detik]
        ANT[ANTARA]
    end

    GHA["⏰ GitHub Actions<br/>07 · 12 · 18 WIB"] -->|"POST /internal/ingest"| BE

    Sources -->|"fetch + Readability"| BE["⚡ Express 5 API"]
    BE -->|"classify · cluster · synthesize"| LLM["🧠 OpenRouter<br/>gpt-oss-120b"]
    BE <-->|Prisma 7| DB[("🐘 PostgreSQL<br/>Supabase")]

    U["📱 Reader"] --> FE["▲ Next.js 16"]
    FE -->|"/api/* proxy"| BE
    U -.->|"login"| SA["🔐 Supabase Auth"]
    BE -->|"verify token"| SA
```

<details>
<summary><strong>The ingest pipeline, step by step</strong></summary>

1. **Trigger:** GitHub Actions calls `POST /api/v1/internal/ingest`, which returns `202 Accepted` with a `runId` immediately. A single-flight **IngestRun** lease (a partial unique index on `status = 'RUNNING'`) prevents overlapping runs.
2. **Collect:** fetch the 24 feeds (10 s timeout, 2 retries, 24 h window), canonicalize URLs and deduplicate.
3. **Extract:** pull full text with Mozilla Readability. If extraction fails, the article falls back to the RSS excerpt and is labeled *Cuplikan*.
4. **Classify and cap:** an LLM assigns topics to untagged feeds, then each Topic is capped at 20 articles, favoring cross-publisher overlap and recency.
5. **Synthesize:** a per-Topic LLM call returns strict JSON Schema output, validated with Zod. It clusters articles into Stories, merges same-day updates into existing Stories, and links Storyline predecessors.
6. **Persist:** Stories are saved, **SourceArticle**s are linked, and the run is marked `COMPLETED` or `FAILED`. The workflow polls `GET /internal/ingest/:runId` until the run finishes.

The full annotated flow is in [docs/architecture.md](docs/architecture.md#1-daily-ingest--synthesis-pipeline).

</details>

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## 🛠️ Built With

| Layer | Stack |
| --- | --- |
| **Frontend** | ![Next.js](https://img.shields.io/badge/Next.js_16-000000?style=for-the-badge&logo=nextdotjs&logoColor=white) ![React](https://img.shields.io/badge/React_19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB) ![Tailwind](https://img.shields.io/badge/Tailwind_4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white) |
| **Backend** | ![Express](https://img.shields.io/badge/Express_5-000000?style=for-the-badge&logo=express&logoColor=white) ![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white) ![Prisma](https://img.shields.io/badge/Prisma_7-2D3748?style=for-the-badge&logo=prisma&logoColor=white) ![Zod](https://img.shields.io/badge/Zod-3E67B1?style=for-the-badge&logo=zod&logoColor=white) |
| **Data & Auth** | ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=for-the-badge&logo=postgresql&logoColor=white) ![Supabase](https://img.shields.io/badge/Supabase-3FCF8E?style=for-the-badge&logo=supabase&logoColor=white) |
| **AI** | ![OpenRouter](https://img.shields.io/badge/OpenRouter-gpt--oss--120b-6566F1?style=for-the-badge&logo=openai&logoColor=white) |
| **Testing** | ![Vitest](https://img.shields.io/badge/Vitest-6E9F18?style=for-the-badge&logo=vitest&logoColor=white) |
| **Ops** | ![Docker](https://img.shields.io/badge/Docker_Compose-2496ED?style=for-the-badge&logo=docker&logoColor=white) ![Caddy](https://img.shields.io/badge/Caddy-1F88C0?style=for-the-badge&logo=caddy&logoColor=white) ![GitHub Actions](https://img.shields.io/badge/GitHub_Actions-2088FF?style=for-the-badge&logo=githubactions&logoColor=white) |

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## 🚀 Quick Start

### Prerequisites

- **Node.js 20+** and npm
- **PostgreSQL**, either local (see [docs/dev-setup.md](docs/dev-setup.md) for the Docker container) or a Supabase project
- A **Supabase** project for auth, and an **OpenRouter** API key

### 1. Backend

```bash
cd backend
npm install
cp .env.example .env   # fill in DATABASE_URL, SUPABASE_*, OPENROUTER_API_KEY, INGEST_SECRET
npm run db:migrate
npm run db:seed
npm run dev            # → http://localhost:3006/api/v1/health
```

### 2. Frontend

```bash
cd frontend
npm install
cp .env.example .env.local   # Supabase URL + anon key for login
npm run dev                  # → http://localhost:3005
```

The frontend proxies `/api/*` to the backend, so keep both running.

> [!TIP]
> To configure Google OAuth (Google Cloud Console and the Supabase Dashboard) and fill in `frontend/.env.local` interactively, run `bash scripts/setup-google-oauth.sh` in Git Bash.

### 3. Populate today's Digest

```bash
curl -X POST http://localhost:3006/api/v1/internal/ingest \
  -H "X-Ingest-Secret: <INGEST_SECRET>" \
  -H "Content-Type: application/json" \
  -d '{"force":false}'
```

Poll `GET /api/v1/internal/ingest/<runId>` with the same header until the run's status is `COMPLETED`, then open http://localhost:3005.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## 🧪 Testing

Integration tests run against a **real PostgreSQL database whose name must end in `_test`**. They refuse to run against any other database, because they wipe its tables.

```bash
cd backend
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/newsbit_test npx prisma migrate deploy
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/newsbit_test npm test
```

Before you push, run the full gate in each app:

```bash
cd backend  && npm run check   # lint → typecheck → build → test
cd frontend && npm run check   # lint → typecheck → build
```

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## 📡 API at a Glance

All 17 endpoints live under `/api/v1` and return a `{ success, data, error }` envelope. Story Chat streams Server-Sent Events instead.

| Method | Endpoint | Access |
| --- | --- | --- |
| `GET` | `/health` · `/topics` | 🌐 Public |
| `GET` | `/digest` · `/digest/dates` | 🌐 Public (personalized when signed in) |
| `GET` | `/stories?q=` · `/stories/:id` · `/stories/:id/timeline` | 🌐 Public |
| `GET` `POST` | `/stories/:id/chat` · `/stories/:id/chat/messages` (SSE) | 🔐 Signed in |
| `GET` `POST` `DELETE` | `/bookmarks` · `/bookmarks/:storyId` | 🔐 Signed in |
| `GET` | `/history` | 🔐 Signed in |
| `GET` `PATCH` | `/users/me` · `/users/me/topics` | 🔐 Signed in |
| `POST` `GET` | `/internal/ingest` · `/internal/ingest/:runId` | 🔑 `X-Ingest-Secret` |

Typed contracts live in [frontend/src/lib/api/](frontend/src/lib/api). Full behavior is documented in [docs/architecture.md § API Surface](docs/architecture.md#api-surface-17-endpoints).

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## 🌐 Production

Production runs on **a single VPS with Docker Compose**: Caddy handles HTTPS and is the only public port, then forwards to the Next.js frontend, which proxies to the Express backend. Supabase hosts the database. The reasoning is in [ADR-0011](docs/adr/0011-self-hosted-vps-with-docker-compose.md).

```mermaid
flowchart LR
    I((Internet)) -->|":443"| C[Caddy] --> F[Next.js] -->|"/api/*"| B[Express] --> S[(Supabase)]
```

- **Auto-deploy:** pushes to `main` that pass CI build images to GHCR, run Prisma migrations, restart the stack and health-check it. Turn it on with the `DEPLOY_ENABLED` repository variable.
- **Server setup from scratch:** follow [docs/deployment.md](docs/deployment.md). It covers Docker, the deploy user, the firewall, env files, secrets, DNS and a smoke test.

<details>
<summary><strong>Run the production stack locally</strong></summary>

```bash
cp deploy/.env.example deploy/.env            # SITE_ADDRESS, NEXT_PUBLIC_SUPABASE_*
cp backend/.env.example deploy/backend.env    # backend runtime config
# In deploy/backend.env, localhost is the container itself: reach a Postgres on
# your machine through host.docker.internal, and set CORS_ORIGIN=http://localhost.
docker compose -f deploy/compose.yml run --rm --no-deps backend npx prisma migrate deploy
docker compose -f deploy/compose.yml up -d --build
curl http://localhost/api/v1/health
```

Only Caddy publishes ports, so the backend is reachable only through the frontend's `/api/*` proxy. Story Chat streams through that proxy because the backend sends `Cache-Control: no-transform` on its SSE responses. Without that header, Next.js compression buffers the whole stream.

</details>

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## 📁 Project Structure

```text
.
├── backend/                 # Express 5 + TypeScript + Prisma 7 API
│   ├── config/feeds.json    #   24 allowlisted RSS feeds
│   ├── prisma/              #   schema, migrations, seed
│   ├── src/
│   │   ├── lib/ingest/      #   collector → synthesizer → pipeline
│   │   ├── lib/chat/        #   grounded Story Chat
│   │   ├── routes/          #   digest, stories, chat, bookmarks, history, users, internal
│   │   └── middleware/      #   auth, error handling
│   └── tests/               #   Vitest integration tests (real Postgres)
├── frontend/                # Next.js 16 App Router + React 19 + Tailwind 4
│   └── src/
│       ├── app/             #   /, /stories/[id], /search, /saved, /account, /login
│       ├── components/
│       └── lib/api/         #   typed API client + SSE chat stream
├── deploy/                  # Docker Compose, Caddyfile, deploy scripts
├── docs/                    # architecture, ADRs, deployment, dev setup
├── .github/workflows/       # ci · deploy · daily-ingest
├── GLOSSARY.md              # domain language
├── DESIGN.md                # visual design system
└── PRODUCT.md               # product brief
```

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## 📚 Documentation

| Doc | What's inside |
| --- | --- |
| [GLOSSARY.md](GLOSSARY.md) | Canonical domain vocabulary: Digest, Story, Storyline, DailyQuota, … |
| [docs/architecture.md](docs/architecture.md) | As-built architecture, core flows, data model, API (Bahasa Indonesia) |
| [docs/adr/](docs/adr) | Architecture Decision Records: why Supabase Auth, OpenRouter, a VPS, … |
| [DESIGN.md](DESIGN.md) | Design system: "paper and ink" palette, Fraunces and IBM Plex type |
| [PRODUCT.md](PRODUCT.md) | Users, positioning, product principles, accessibility commitments |
| [docs/dev-setup.md](docs/dev-setup.md) | Local Postgres, migrations, parallel worktrees, Windows tips |
| [docs/deployment.md](docs/deployment.md) | VPS setup and automated deploys |
| [CODING_STANDARDS.md](CODING_STANDARDS.md) | Standards applied in code review |
| [docs/newsbit-project-doc.md](docs/newsbit-project-doc.md) | Original project proposal (pre-implementation, Bahasa Indonesia) |

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## 🗺️ Roadmap

- [x] Daily RSS ingest with LLM clustering and synthesis
- [x] Same-day Story merge and cross-day Storylines
- [x] Grounded Story Chat over SSE with DailyQuota and refunds
- [x] Bookmarks, reading history and personalized topics
- [x] Cross-day search
- [x] VPS deployment with CI/CD and a scheduled ingest
- [ ] AI usage summary logging and tunable limits for cost control
- [ ] Custom FactCheck of a URL or pasted text (`/cek-fakta`, [ADR-0016](docs/adr/0016-private-paid-custom-fact-check-of-url-or-text.md))
- [x] Web-search grounding in Story Chat
- [ ] Custom topics
- [ ] Pinned chat messages
- [ ] Multi-tier quotas

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## 👥 Contributors

Built by **Kelompok 1 — LF01** for the Artificial Intelligence course.

<a href="https://github.com/josephineangelina07-sys/artificial-intelligence-LF01-kelompok1/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=josephineangelina07-sys/artificial-intelligence-LF01-kelompok1" alt="Contributors" />
</a>

<br />
<br />

<div align="center">

<sub>News sourced from CNN Indonesia, Detik and ANTARA via public RSS feeds. All rights to the original articles belong to their publishers.</sub>

<p align="right">(<a href="#readme-top">back to top</a>)</p>

</div>
