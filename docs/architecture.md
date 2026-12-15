# NewsBit — Arsitektur & Alur Sistem (*As-Built*)

> **Single Source of Truth (*As-Built*):** Dokumen ini menggambarkan sistem NewsBit yang benar-benar berjalan di kode saat ini. Proposal lama pra-implementasi tetap disimpan sebagai arsip di [docs/newsbit-project-doc.md](newsbit-project-doc.md), dan kosakata domain kanonis mengacu pada [GLOSSARY.md](../GLOSSARY.md).

---

## Ringkasan 1 Menit

**NewsBit** merangkum berita Indonesia dari beberapa penerbit tepercaya ke dalam satu **Digest** harian (berdasarkan tanggal kalender WIB / `Asia/Jakarta`) sehingga pembaca bisa memahami peristiwa utama dalam waktu kurang dari 15 detik. Setiap **Story** di dalam **Digest** dilengkapi ringkasan, poin kunci, perbandingan sudut pandang lintas sumber, serta rantai **Storyline** jika peristiwa berlanjut dari hari sebelumnya. Pembaca yang masuk (*signed-in*) dapat menyimpan **Bookmark**, melihat **ReadingHistory**, dan mengajukan pertanyaan lanjutan kepada AI agent pada suatu **Story** yang jawabannya hanya bersumber dari **SourceArticle** terkait (disertai kutipan URL dan batas **DailyQuota** harian).

### Status Saat Ini

| Komponen | Status | Lokasi & Catatan |
| --- | --- | --- |
| **Backend API & Pipeline** | **Selesai (MVP 01–10)** | [backend/](../backend/) — Express 5 + TypeScript + Prisma 7, 17 endpoint aktif, 12 model (termasuk `IngestRun` + `GET /api/v1/internal/ingest/:runId`), ingest RSS + OpenRouter (`openai/gpt-oss-120b`), SSE chat + `DailyQuota`. |
| **Frontend UI** | **Selesai (MVP)** | [frontend/src/app/](../frontend/src/app/) — halaman Next.js 16 App Router (`/`, `/stories/[id]`, `/search`, `/saved`, `/account`, `/login`, `/auth/callback`, `/auth/reset-password`) dengan *client-driven fetching* & Supabase browser auth ([ADR-0009](adr/0009-client-driven-frontend-with-supabase-browser-auth.md)), didukung [frontend/src/lib/api/](../frontend/src/lib/api/), [frontend/src/lib/supabase.ts](../frontend/src/lib/supabase.ts), dan [frontend/src/components/](../frontend/src/components/). |
| **Database & Auth** | **Aktif** | PostgreSQL (Supabase di produksi) via Prisma 7 + Supabase Auth (`getUser`). |

---

## System Context

Browser mengakses aplikasi Next.js 16 App Router di port `3005`. Semua panggilan API dari browser diarahkan ke `/api/*` pada origin yang sama, lalu `next.config.ts` meneruskannya (*rewrite*) ke backend Express 5 di `BACKEND_URL` (default `http://localhost:3006`) sehingga browser tidak memerlukan konfigurasi CORS lintas origin saat melalui proxy.

```mermaid
flowchart LR
    U["Browser / Reader"] -->|"HTTPS /api/v1/*"| FE["Next.js 16 App Router (:3005)"]
    FE -->|"Rewrite /api/* -> BACKEND_URL"| BE["Express 5 API (:3006)"]
    U -.->|"Login OAuth / Email & Session"| SA["Supabase Auth"]

    BE -->|"Verify Bearer Token (getUser)"| SA
    BE -->|"Prisma 7 (SQL)"| DB["PostgreSQL / Supabase DB"]
    BE -->|"Fetch 24 RSS + Readability"| RSS["Publishers (CNN Indonesia, Detik, ANTARA)"]
    BE -->|"JSON Schema & SSE Streaming"| OR["OpenRouter API (openai/gpt-oss-120b)"]
```

- **Keamanan HTTP & Guardrail ([backend/src/app.ts](../backend/src/app.ts)):** `helmet`, `cors` (default origin `http://localhost:3005`), dan per-IP `express-rate-limit`: `publicRateLimiter` (`120 req/menit`) diterapkan ke `/api/v1/topics`, `/api/v1/digest`, `/api/v1/stories`, `/api/v1/bookmarks`, `/api/v1/history`, `/api/v1/users`, dan `GET /api/v1/internal/ingest/:runId`; hanya `POST /api/v1/internal/ingest` yang memakai `ingestRateLimiter` (`6 req/menit`), sedangkan `/api/v1/health` tidak dibatasi rate limiter.
- **Sumber Berita ([backend/config/feeds.json](../backend/config/feeds.json)):** 24 sumber RSS HTTPS dari `CNN Indonesia`, `Detik`, dan `ANTARA` (Kompas dikecualikan sesuai [ADR-0003](adr/0003-daily-rss-ingest-without-kompas.md)).
- **LLM Provider ([backend/src/lib/openrouter.ts](../backend/src/lib/openrouter.ts)):** OpenRouter API (`https://openrouter.ai/api/v1`) dengan model default `openai/gpt-oss-120b` dan `reasoning: { effort: "low", exclude: true }` ([ADR-0007](adr/0007-openrouter-gpt-oss-over-groq.md)).

---

## Alur Inti

### 1. Daily Ingest & Synthesis Pipeline

Pipeline ingest mengumpulkan berita 24 jam terakhir, mengekstrak teks artikel, mengelompokkan dan menyintesisnya per **Topic**, lalu menyimpannya sebagai **Digest**, **Story**, dan **SourceArticle** ([pipeline.ts](../backend/src/lib/ingest/pipeline.ts), [collector.ts](../backend/src/lib/ingest/collector.ts), [synthesizer.ts](../backend/src/lib/ingest/synthesizer.ts)).

```mermaid
flowchart TD
    T1["POST /api/v1/internal/ingest (X-Ingest-Secret)"] --> LEASE
    T2["GitHub Actions (.github/workflows/daily-ingest.yml) / Cron In-Process"] --> LEASE

    LEASE{"Acquire IngestRun lease (partial unique index WHERE status = 'RUNNING', 3m lease)"} -->|"Sudah RUNNING"| ERR409["409 CONFLICT: Ingest already running"]
    LEASE -->|"Berhasil (HTTP 202 Accepted + runId)"| BG["Eksekusi async di background (heartbeat 30s, cap 20m)"]

    BG --> FETCH["Fetch 24 RSS HTTPS (timeout 10s, retry 2x, window 24h, filter stale)"]
    FETCH --> DEDUP["Canonicalize URL (hapus utm_*) & Dedup vs SourceArticle"]
    DEDUP --> EXT["Readability Extract (concurrency 6, min 200 char, max 15.000 char)"]
    EXT -->|"Gagal / < 200 char"| FALLBACK["Fallback RSS title + description (isExcerptOnly = true)"]
    EXT --> PERSIST
    FALLBACK --> PERSIST

    PERSIST["Upsert Digest (WIB) & Simpan SourceArticle"] -->|"force=true & bukan total outage"| REBUILD["Transaksi: Hapus Story & SourceArticle hari ini lalu simpan ulang"]
    PERSIST -->|"Artikel baru > 0"| CLASSIFY
    REBUILD --> CLASSIFY

    CLASSIFY["OpenRouter classifyTopics untuk sumber topicSlug = null (ANTARA top-news/terkini)"] --> CAP["Cap per Topic (default 20): overlap judul lintas penerbit + full-text + recency + round-robin"]
    CAP --> CAND["Muat max 10 kandidat Storyline (2 hari WIB sebelumnya, nextStory = null) + ringkasan Story hari ini"]
    CAND --> SYNTH["OpenRouter synthesizeTopic per chunk 20 (concurrency 3, strict json_schema + Zod, 1-pass same-day merge)"]
    SYNTH --> SAVE["Simpan / Merge Story (SAVEPOINT storyline_link, sourceCount = distinct Publisher) & tautkan SourceArticle.storyId"]
    SAVE --> FINAL["Update IngestRun (COMPLETED / FAILED) untuk polling GET /api/v1/internal/ingest/:runId"]
```

- **Async `202 Accepted` & `IngestRun` lease ([ADR-0008](adr/0008-async-ingest-run-and-same-day-story-merge.md)):** `POST /api/v1/internal/ingest` langsung mengembalikan `202 Accepted` beserta `runId` dan menjalankan pipeline di background. Single-flight ditegakkan lewat tabel `IngestRun` dengan partial unique index PostgreSQL (`WHERE status = 'RUNNING'`), lease 3 menit yang diperpanjang heartbeat tiap 30 detik, serta batas eksekusi keras 20 menit. Status dipantau via `GET /api/v1/internal/ingest/:runId`.
- **Single-pass same-day Story merge:** Pada run lanjutan di hari WIB yang sama, `synthesizeTopic` menerima ringkasan **Story** yang sudah ada untuk **Topic** terkait dan menggabungkan **SourceArticle** baru yang cocok ke **Story** tersebut dalam satu pass LLM, sambil mempertahankan `previousStoryId` dan `whatsNew` serta menghitung ulang `sourceCount` berdasarkan jumlah **Publisher** unik.
- **Proteksi `{ "force": true }`:** Jika semua penerbit gagal (`succeededSources === 0 && failedSources > 0`), rebuild dibatalkan agar **Digest** hari ini tidak terhapus kosong.
- **Penjadwalan:** GitHub Actions ([.github/workflows/daily-ingest.yml](../.github/workflows/daily-ingest.yml)) memicu ingest pada `00:00`, `05:00`, dan `11:00` UTC (`07:00`, `12:00`, `18:00` WIB) lalu melakukan polling `GET /api/v1/internal/ingest/:runId` setiap 10 detik. Cron in-process ([cron.ts](../backend/src/lib/ingest/cron.ts)) bersifat opsional dan aktif hanya jika `ENABLE_IN_PROCESS_CRON=true` dengan jadwal yang sama.

### 2. Grounded Story Chat SSE + `DailyQuota`

Endpoint `POST /api/v1/stories/:id/chat/messages` melakukan reservasi **DailyQuota** secara atomik sebelum memanggil OpenRouter, melakukan streaming SSE ke client, dan hanya menyimpan pasangan **ChatMessage** (`USER` + `ASSISTANT`) jika respons selesai tanpa error ([routes/chat.ts](../backend/src/routes/chat.ts), [lib/quota.ts](../backend/src/lib/quota.ts), [lib/chat/openrouter.ts](../backend/src/lib/chat/openrouter.ts)).

```mermaid
sequenceDiagram
    actor Reader as User (Signed-in)
    participant API as Express Chat Router
    participant DB as PostgreSQL (Prisma)
    participant OR as OpenRouter SSE

    Reader->>API: POST /api/v1/stories/:id/chat/messages (Bearer token + content)
    API->>API: Validasi content (1-2000 char) & cek Story ada
    API->>DB: reserveDailyQuota (INSERT ... ON CONFLICT DO UPDATE WHERE usedCount < limit)

    alt Kuota harian habis
        DB-->>API: 0 rows returned
        API-->>Reader: 429 RATE_LIMITED (detail quota & resetsAt 00:00 WIB)
    else Kuota berhasil direservasi
        DB-->>API: usedCount baru
        API->>DB: Upsert ChatThread & ambil 10 ChatMessage terakhir
        API-->>Reader: HTTP 200 SSE headers + event: message_start

        API->>OR: streamReply (konteks Story + whatsNew + ringkasan previousStory + SourceArticle terindeks [1], [2]... max 12.000 char, tanpa web search)
        loop Streaming token
            OR-->>API: delta chunk
            API-->>Reader: event: delta (menandai firstDeltaEmitted)
        end

        alt Stream sukses & jawaban tidak kosong
            OR-->>API: selesai + usage
            API-->>Reader: event: sources (kutipan [N] atau URL verbatim; [] bila uncited/refusal)
            API->>DB: $transaction: insert USER + ASSISTANT ChatMessage & update ChatThread.updatedAt
            API->>DB: getUserQuotaStatus
            API-->>Reader: event: message_end (messageId, createdAt, quota)
        else Error provider / jawaban kosong / abort sebelum delta pertama
            API->>DB: refundDailyQuota (decrement usedCount; tidak refund jika sudah ada delta atau sudah persist)
            API-->>Reader: event: error (AI_PROVIDER_ERROR)
        end
    end
```

- **Grounding & kutipan ketat:** System prompt melarang agent mengarang fakta atau menggunakan pengetahuan di luar **Story** (termasuk `whatsNew` dan ringkasan `previousStory` bila ada) serta **SourceArticle** terindeks `[1]`, `[2]`, ... yang ditautkan (kapasitas konteks dibatasi `3.000` karakter per **SourceArticle**, total `12.000` karakter, dan maksimal `10` **ChatMessage** riwayat). Kutipan (`citations`) hanya mencocokkan penanda `[N]` atau URL verbatim di jawaban, dan mengembalikan `[]` saat tidak ada sumber yang dikutip (mis. saat penolakan), tanpa fallback ke semua **SourceArticle**.
- **Refund `DailyQuota` yang adil:** Kuota dikembalikan jika terjadi error sebelum penyimpanan atau client memutus koneksi (*abort*) *sebelum* delta pertama dikirim; setelah delta pertama dikirim ke client atau pesan tersimpan, kuota tidak di-refund.
- **Atomisitas riwayat chat:** Karena `USER` dan `ASSISTANT` **ChatMessage** ditulis bersamaan dalam satu `$transaction` di akhir stream, kegagalan AI tidak pernah meninggalkan pesan `USER` tanpa jawaban di **ChatThread**.

### 3. Auth & Lazy `User` Sync

NewsBit mendelegasikan autentikasi ke Supabase Auth dan menyinkronkan record `public."User"` secara lazy di backend saat token valid diterima ([middleware/auth.ts](../backend/src/middleware/auth.ts), [lib/auth.ts](../backend/src/lib/auth.ts)).

```mermaid
sequenceDiagram
    actor Reader as Browser
    participant SA as Supabase Auth
    participant MW as Auth Middleware (requireAuth / optionalAuth)
    participant DB as PostgreSQL (public.User)

    Reader->>SA: Sign-in (Google OAuth / Email)
    SA-->>Reader: Access Token (JWT)
    Reader->>MW: Request API + Authorization: Bearer <token>

    alt optionalAuth & header Authorization kosong
        MW-->>Reader: Lanjut sebagai tamu (req.authUser = undefined)
    else Token ada (atau rute requireAuth)
        MW->>SA: client.auth.getUser(token)
        alt Token expired
            SA-->>MW: jwt_expired
            MW-->>Reader: 401 TOKEN_EXPIRED
        else Token invalid / tidak ada
            SA-->>MW: invalid
            MW-->>Reader: 401 UNAUTHORIZED
        else Token valid (UUID + email)
            SA-->>MW: VerifiedAuthUser (id, email, displayName)
            MW->>DB: upsert public."User" by id
            alt Konflik unik email (P2002)
                MW-->>Reader: 409 CONFLICT
            else Sukses
                DB-->>MW: AuthenticatedUser
                MW-->>Reader: Lanjut ke handler (req.authUser terisi)
            end
        end
    end
```

- Keputusan desain ini dicatat pada [ADR-0001](adr/0001-supabase-auth-over-custom-jwt.md) dan [ADR-0004](adr/0004-lazy-public-user-table-for-supabase-auth.md).

### 4. `Storyline` Across `Digest`s

Peristiwa berkelanjutan lintas hari dihubungkan melalui rantai linear `Story.previousStoryId` (relasi diri 1-to-1 unik) beserta ringkasan perubahan `whatsNew` ([synthesizer.ts](../backend/src/lib/ingest/synthesizer.ts), [routes/stories.ts](../backend/src/routes/stories.ts)).

```mermaid
flowchart LR
    D1["Digest Hari 1: Story A (previousStoryId = null)"] -->|"previousStoryId + whatsNew"| D2["Digest Hari 2: Story B"]
    D2 -->|"previousStoryId + whatsNew"| D3["Digest Hari 3: Story C (nextStory = null)"]

    D3 -->|"GET /api/v1/stories/:id/timeline"| CTE["Recursive CTE (max 13 ancestor + 13 descendant, window max 14)"]
    CTE -->|"Overlay ReadingHistory (jika login)"| OUT["Timeline terurut terlama -> terbaru"]
```

- **Efek `{ "force": true }` rebuild:** Menghapus **Story** pada suatu **Digest** akan memicu `onDelete: SetNull` pada `previousStoryId` **Story** turunan di hari berikutnya; tautan hanya tersambung ulang jika proses sintesis baru menautkannya kembali.

---

## Data Model

Skema database aktif dikelola di [backend/prisma/schema.prisma](../backend/prisma/schema.prisma) dan terdiri dari **12 model**.

```mermaid
erDiagram
    User ||--o{ UserTopic : "memilih"
    Topic ||--o{ UserTopic : "dipilih"
    User ||--o{ DailyQuota : "memiliki"
    User ||--o{ ChatThread : "memulai"
    User ||--o{ Bookmark : "menyimpan"
    User ||--o{ ReadingHistory : "membaca"

    Digest ||--o{ Story : "berisi"
    Digest ||--o{ SourceArticle : "mengumpulkan"
    Topic ||--o{ Story : "mengkategorikan"
    Story ||--o{ SourceArticle : "disintesis_dari"
    Story o|--o| Story : "storyline_previousStoryId"

    Story ||--o{ ChatThread : "dibahas_di"
    ChatThread ||--o{ ChatMessage : "memuat"
    Story ||--o{ Bookmark : "ditandai"
    Story ||--o{ ReadingHistory : "dicatat"

    Topic {
        string id PK
        string slug UK
        string name
        boolean isCustom
        datetime createdAt
    }

    User {
        uuid id PK
        string email UK
        string displayName
        datetime createdAt
        datetime updatedAt
    }

    UserTopic {
        uuid userId PK,FK
        string topicId PK,FK
        datetime createdAt
    }

    DailyQuota {
        string id PK
        uuid userId FK
        string dateWib
        int usedCount
        datetime updatedAt
    }

    Digest {
        string id PK
        string digestDate UK
        datetime createdAt
        datetime updatedAt
    }

    Story {
        string id PK
        string digestId FK
        string topicId FK
        string title
        string summary
        json keyPoints
        json perspectiveComparison
        int sourceCount
        string previousStoryId FK
        string whatsNew
        datetime createdAt
        datetime updatedAt
    }

    SourceArticle {
        string id PK
        string digestId FK
        string storyId FK
        string sourceName
        string canonicalUrl UK
        string title
        string extractedText
        boolean isExcerptOnly
        datetime publishedAt
        datetime fetchedAt
    }

    ChatThread {
        string id PK
        uuid userId FK
        string storyId FK
        datetime createdAt
        datetime updatedAt
    }

    ChatMessage {
        string id PK
        string threadId FK
        enum role
        string content
        json citations
        int sequence
        datetime createdAt
    }

    Bookmark {
        uuid userId PK,FK
        string storyId PK,FK
        datetime createdAt
    }

    ReadingHistory {
        uuid userId PK,FK
        string storyId PK,FK
        datetime firstReadAt
        datetime lastReadAt
    }

    IngestRun {
        string id PK
        string digestDate
        boolean force
        enum status
        datetime startedAt
        datetime leaseExpiresAt
        datetime finishedAt
        json succeededSources
        json failedSources
        int articleCount
        int storyCount
        int durationMs
        string errorMessage
    }
```

- **Aturan Cascade & Unik Penting:**
  - Menghapus **Story** melakukan `Cascade` ke `ChatThread`, `Bookmark`, dan `ReadingHistory`, serta `SetNull` pada `SourceArticle.storyId` dan `Story.previousStoryId` downstream.
  - `DailyQuota` unik pada `(userId, dateWib)`, `ChatThread` unik pada `(userId, storyId)`, `Digest.digestDate` unik (`YYYY-MM-DD` WIB), dan `SourceArticle.canonicalUrl` unik secara global.
  - `IngestRun` memiliki partial unique index PostgreSQL (`IngestRun_single_running_idx` pada `status WHERE status = 'RUNNING'`) untuk menjamin maksimal satu proses ingest aktif pada satu waktu.

---

## API Surface (17 Endpoints)

Semua endpoint berada di bawah prefix `/api/v1` dan mengembalikan JSON envelope standar `{ success, data, error }` ([envelope.ts](../backend/src/lib/envelope.ts)), kecuali endpoint streaming SSE chat. Seluruh timestamp dikembalikan dalam UTC ISO 8601, parameter `date` menggunakan `YYYY-MM-DD` WIB, dan paginasi dibatasi maksimal `limit = 30` (default `20`).

Kontrak tipe TypeScript lengkap (request, response, error, dan event SSE) didefinisikan di [endpoints.ts](../frontend/src/lib/api/endpoints.ts), [types.ts](../frontend/src/lib/api/types.ts), dan [chatStream.ts](../frontend/src/lib/api/chatStream.ts).

| Method | Path | Auth / Guard | Perilaku & Side-Effect |
| --- | --- | --- | --- |
| `GET` | `/api/v1/health` | Public (tanpa rate limit) | Menjalankan `SELECT 1` ke PostgreSQL dan mengembalikan status koneksi DB. |
| `GET` | `/api/v1/topics` | Public (`120/min`) | Mengembalikan 8 **Topic** kanonis (`isCustom: false`) terurut `slug`. |
| `GET` | `/api/v1/digest` | `optionalAuth` (`120/min`) | Mengambil **Digest** sesuai `date` (atau hari ini, fallback ke **Digest** terbaru); mendukung filter `topic`, `personalized=true`, dan paginasi. Multi-source **Story** (`sourceCount >= 2`) diurutkan di atas single-source. |
| `GET` | `/api/v1/digest/dates` | `optionalAuth` (`120/min`) | Mengembalikan daftar tanggal **Digest** WIB (`YYYY-MM-DD`) terbaru lebih dulu yang memiliki minimal satu **Story** (`limit` default `90`, maksimal `365`). |
| `GET` | `/api/v1/stories` | `optionalAuth` (`120/min`) | Mencari **Story** lintas **Digest** pada `title` dan `summary` (hybrid FTS `'indonesian'` + per-token `ILIKE`, `q` 2–100 karakter), mendukung filter `topic` dan paginasi, urut relevansi (`title` > `summary`, tie-break `digestDate DESC, updatedAt DESC`), mengisi `isBookmarked` jika signed-in tanpa mencatat **ReadingHistory**. |
| `GET` | `/api/v1/stories/:id` | `optionalAuth` (`120/min`) | Mengembalikan detail **Story**, daftar **SourceArticle**, dan tautan `previousStory`/`nextStory`. Jika signed-in, mengisi `isBookmarked` dan melakukan upsert **ReadingHistory** (*best-effort*, tidak menggagalkan respons jika gagal). |
| `GET` | `/api/v1/stories/:id/timeline` | `optionalAuth` (`120/min`) | Mengembalikan rantai **Storyline** (terlama ke terbaru, maksimal 14 entri terpusat pada `:id`) beserta flag `isRead` jika signed-in. |
| `GET` | `/api/v1/stories/:id/chat` | `requireAuth` (`120/min`) | Mengembalikan **ChatThread** milik **User** untuk **Story** `:id` (atau `threadId: null` jika belum ada), daftar **ChatMessage**, dan status **DailyQuota** saat ini. |
| `POST` | `/api/v1/stories/:id/chat/messages` | `requireAuth` (`120/min`) | Mereservasi **DailyQuota** secara atomik, melakukan SSE streaming (`message_start`, `delta`, `sources`, `message_end` / `error`), lalu menyimpan turn `USER` + `ASSISTANT` dalam satu transaksi (atau refund kuota bila gagal). |
| `GET` | `/api/v1/bookmarks` | `requireAuth` (`120/min`) | Mengembalikan daftar **Bookmark** milik **User** terurut terbaru, dengan filter opsional `topic` dan paginasi. |
| `POST` | `/api/v1/bookmarks/:storyId` | `requireAuth` (`120/min`) | Menambahkan **Bookmark** secara idempoten (`201` saat baru dibuat, `200` jika sudah ada). |
| `DELETE` | `/api/v1/bookmarks/:storyId` | `requireAuth` (`120/min`) | Menghapus **Bookmark** milik **User** untuk `:storyId` (`200` dengan `{ storyId, removed }`). |
| `GET` | `/api/v1/history` | `requireAuth` (`120/min`) | Mengembalikan daftar **ReadingHistory** milik **User** terurut `lastReadAt` terbaru, dengan filter opsional `date` (WIB) dan paginasi. |
| `GET` | `/api/v1/users/me` | `requireAuth` (`120/min`) | Mengembalikan profil **User**, preferensi **Topic** tersimpan, dan status **DailyQuota** hari ini. |
| `PATCH` | `/api/v1/users/me/topics` | `requireAuth` (`120/min`) | Mengganti seluruh preferensi **UserTopic** milik **User** secara atomik berdasarkan array `topicSlugs` kanonis. |
| `POST` | `/api/v1/internal/ingest` | `X-Ingest-Secret` (`6/min`) | Memicu pipeline ingest + sintesis harian secara async (`202 Accepted` dengan `{ runId, status, digestDate, force, startedAt }`, mendukung `{ "force": true }`); menolak `409` jika ada `IngestRun` berstatus `RUNNING`. |
| `GET` | `/api/v1/internal/ingest/:runId` | `X-Ingest-Secret` (`120/min`) | Memeriksa status dan hasil eksekusi `IngestRun` (`RUNNING`, `COMPLETED`, `FAILED`, jumlah artikel/story, durasi, dan sumber gagal) untuk polling. |

---

## Peta Repositori & Referensi

```text
├── .github/workflows/
│   ├── ci.yml                   # Pipeline CI lint, typecheck, & test
│   └── daily-ingest.yml         # Cron GitHub Actions (07:00, 12:00, 18:00 WIB) + polling IngestRun
├── backend/
│   ├── config/feeds.json        # Daftar 24 sumber RSS allowlisted (CNN, Detik, ANTARA)
│   ├── prisma/schema.prisma     # Sumber kebenaran skema DB (12 model)
│   └── src/
│       ├── app.ts & server.ts   # Perakitan Express app, middleware, cron, graceful shutdown
│       ├── routes/              # Handler HTTP (digest, stories, chat, bookmarks, history, users, internal)
│       ├── middleware/          # Auth (requireAuth/optionalAuth) & error handler
│       └── lib/                 # OpenRouter client, ingest pipeline, quota, WIB helper, envelope
├── frontend/
│   ├── next.config.ts           # Proxy rewrite /api/* -> BACKEND_URL
│   └── src/
│       ├── app/                 # Halaman App Router (/, /stories/[id], /search, /saved, /account, /login, /auth/callback, /auth/reset-password)
│       ├── components/          # Komponen UI per domain (digest, story, chat, saved, account, auth, shell, feedback)
│       └── lib/                 # Typed API client (api/*) & Supabase client (supabase.ts)
├── docs/
│   ├── architecture.md          # Dokumen ini (arsitektur & alur as-built)
│   ├── dev-setup.md             # Setup Postgres lokal, migrasi test, dan tips PowerShell/Git Bash
│   └── adr/                     # Architecture Decision Records (0001–0010, tanpa 0006)
├── GLOSSARY.md                  # Kosakata domain kanonis
└── DESIGN.md                    # Design token & panduan visual frontend
```

> **Catatan file non-runtime:** Beberapa file sisa merge awal seperti [frontend/src/data/mockData.js](../frontend/src/data/mockData.js), [frontend/src/index.css](../frontend/src/index.css), dan `frontend/tailwind.config.js` masih ada di repositori tetapi tidak dipakai oleh jalur runtime aktif.

### Index Architecture Decision Records (ADR)

| ADR | Keputusan | Status |
| --- | --- | --- |
| [0001](adr/0001-supabase-auth-over-custom-jwt.md) | Memakai Supabase Auth daripada custom JWT | Aktif |
| [0002](adr/0002-express-ts-prisma-with-supabase-postgres.md) | Memakai Express + TypeScript + Prisma dengan Supabase PostgreSQL | Aktif |
| [0003](adr/0003-daily-rss-ingest-without-kompas.md) | Ingest RSS harian dari CNN Indonesia, Detik, dan ANTARA tanpa Kompas | Aktif |
| [0004](adr/0004-lazy-public-user-table-for-supabase-auth.md) | Sinkronisasi tabel `public."User"` secara lazy dari Supabase Auth | Aktif |
| [0005](adr/0005-per-topic-llm-clustering-and-synthesis.md) | Clustering dan sintesis berita per **Topic** via LLM | Aktif |
| [0007](adr/0007-openrouter-gpt-oss-over-groq.md) | Migrasi provider LLM ke OpenRouter (`openai/gpt-oss-120b`) | Aktif |
| [0008](adr/0008-async-ingest-run-and-same-day-story-merge.md) | Eksekusi ingest async (`202 Accepted` + `IngestRun` lease) dan *same-day Story merge* satu pass | Aktif |
| [0009](adr/0009-client-driven-frontend-with-supabase-browser-auth.md) | Pengambilan data *client-driven* di frontend dengan Supabase browser auth | Aktif |
| [0010](adr/0010-linear-emergent-storyline-via-previous-story-link.md) | **Storyline** linear emergen via `Story.previousStoryId` (`@unique`) | Aktif |

---

## Deferred / Belum Dibangun

Item berikut pernah dibahas pada tahap proposal atau disiapkan di skema/kontrak, namun **belum dibangun** pada kode saat ini:

| Fitur / Komponen | Status Saat Ini | Keterangan |
| --- | --- | --- |
| **Custom FactCheck (`/api/v1/fact-checks`, halaman `/cek-fakta`)** | Direncanakan | Cek fakta privat atas URL atau teks tempelan, dibaca lewat Tavily Extract, berbayar **DailyQuota**, disimpan 30 hari ([ADR-0016](adr/0016-private-paid-custom-fact-check-of-url-or-text.md), tiket di `.scratch/custom-fact-check/`). Belum ada tabel atau endpoint; **FactCheck** per **Story** sudah berjalan. |
| **Web Search Grounding di Story Chat** | Belum dibangun | AI chat murni memakai konteks **Story** + **SourceArticle** di database tanpa pencarian web eksternal. |
| **Custom `Topic` (`isCustom: true`)** | Belum dibangun | Kolom `Topic.isCustom` ada di Prisma, tetapi API hanya mengekspos dan memvalidasi 8 **Topic** kanonis. |
| **Pinning `ChatMessage`** | Belum aktif | Respons `GET /api/v1/stories/:id/chat` selalu mengembalikan `isPinned: false` dan belum ada endpoint untuk pin/unpin. |
| **Monetisasi & Multi-Tier Quota** | Belum dibangun | **DailyQuota** dikontrol satu batas global lewat env `DAILY_QUOTA_LIMIT` (default `15`/hari). |
| **Production Deployment & External Cron** | Sebagian tersedia | Produksi berjalan di satu VPS dengan Docker Compose (Caddy → frontend → backend), image dibangun GitHub Actions dan disimpan di GHCR ([ADR-0011](adr/0011-self-hosted-vps-with-docker-compose.md)). Image dan stack Compose sudah tersedia; workflow deploy otomatis ke VPS belum. Workflow penjadwalan eksternal [.github/workflows/daily-ingest.yml](../.github/workflows/daily-ingest.yml) memanggil domain produksi lewat proxy `/api/*` frontend. |
