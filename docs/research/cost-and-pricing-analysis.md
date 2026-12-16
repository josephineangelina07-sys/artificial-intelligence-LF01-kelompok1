# Analisis Biaya Operasional, Unit Economics & Pricing — NewsBit

Tanggal riset: Desember 2026  
Status: **Primary-Source Cost & Pricing Research** (berbasis kode aktual repositori + halaman harga resmi vendor)

---

## 1. Ringkasan Eksekutif

Model monetisasi **NewsBit** (Freemium berbasis **AI Credit harian**, reset `00:00 WIB`: Tamu Rp 0 / 0 kredit, Akun Gratis Rp 0 / 15 kredit, Pro Rp 15.000–Rp 25.000/bln atau Rp 144.000–Rp 240.000/thn / 30 kredit + Cek Fakta Eksternal) **secara fundamental layak dan bisa mencapai profitabilitas pada skala kecil**, dengan **4 syarat teknis & bisnis kritis** yang wajib diterapkan sebelum peluncuran berbayar.

### Angka Kunci
- **Asumsi Kurs Referensi:** **1 USD = Rp 18.500** (mengacu kurs JISDOR Bank Indonesia 15 Desember 2026 sebesar **Rp 18.438/USD** ditambah buffer selisih kurs pembayaran internasional).
- **Fixed OpEx Bulanan:**
  - **Stage 0 (MVP / Early Launch):** **Rp 190.908 / bulan** (~**Rp 191.000/bln**) — VPS lokal 2 GB RAM + Supabase Free + Domain `.com` + Daily Ingest 3x/hari.
  - **Stage 1 (Production / Growth):** **Rp 789.408 / bulan** (~**Rp 790.000/bln**) — VPS lokal 4 GB RAM + Supabase Pro ($25/bln) + Domain + Monitoring + Daily Ingest 3x/hari.
- **Biaya Variabel per Fitur (COGS):**
  - **1 Tanya AI (1 kredit):** **Rp 20,20** *(tarif OpenRouter konservatif `$0,15/$0,60` + fee 5,5%)* atau **Rp 7,32** *(tarif low-cost tier `$0,05/$0,25` + fee 5,5%)*.
  - **1 Topik Kustom (5 kredit):** **Rp 64,41** (**Rp 12,88/kredit**, tarif konservatif; menggunakan Google News RSS + 1x `synthesizeTopic`).
  - **1 Cek Fakta Eksternal (`POST /factcheck`):** **Rp 114,67** *(OpenRouter `:online` / Exa)* hingga **Rp 184,60** *(Tavily Basic)* atau **Rp 554,60** *(Gemini 3 Grounding, 2 query)* — **5,7x hingga 27x lebih mahal** daripada 1 Tanya AI.
- **Blended Pro Net ARPU:** **Rp 19.525 / bulan** *(asumsi bauran 60% Reguler / 40% Student, 70% Bulanan / 30% Tahunan, bayar 70% QRIS + 30% E-Wallet dengan blended gateway fee 1,09%)*.
- **Gross Margin per User Pro (Realistis — 25% utilisasi = 225 kredit + 5 Cek Fakta/bln):**
  - Tarif LLM konservatif: **Rp 14.406 / user (73,8%)** *(Reguler Bulanan 79,4% → Student Tahunan 57,0%)*.
  - Tarif LLM low-cost (`sort: "price"`): **Rp 17.422 / user (89,2%)**.
- **Break-Even Point (BEP) — termasuk beban subsidi Akun Gratis (50% Guest, 50% Logged-in, rata-rata 30 kredit/bln per Akun Gratis):**
  - **Tarif Konservatif (`$0,15/$0,60`) pada konversi 3%:** Stage 0 = **39 Pro (~1.300 MAU)** | Stage 1 = **161 Pro (~5.360 MAU)**. *(Catatan kritis: pada konversi 2%, margin bersih per Pro menjadi **negatif -Rp 138** karena subsidi 24 Akun Gratis memakan seluruh margin Pro!)*
  - **Tarif Optimal (`$0,05/$0,25` pada chat) pada konversi 3%:** Stage 0 = **14 Pro (~455 MAU)** | Stage 1 = **57 Pro (~1.882 MAU)**. *(Pada konversi 2% pun tetap sehat: BEP Stage 0 = 16 Pro / 785 MAU, Stage 1 = 65 Pro / 3.248 MAU).*

### 4 Temuan Kritis yang Wajib Ditangani
1. **Jangan tanggung biaya Virtual Account (VA) pada paket bulanan:** Midtrans VA (Rp 4.000 + PPN 11% = **Rp 4.440**) memakan **29,6%** harga Student Bulanan (Rp 15.000) dan **17,8%** Reguler Bulanan (Rp 25.000). Batasi paket bulanan ke **QRIS (0,7%)** & **E-Wallet (1,5%–2%)**, atau bebankan biaya admin VA ke pembeli.
2. **Wajib kurangi AI Credit atau pasang cap harian untuk `POST /factcheck`:** Jika unlimited, 1 power user (5 cek fakta/hari) bisa menelan **Rp 17.200–Rp 83.200/bulan** hanya dari fitur cek fakta saja. Tetapkan bobot **5 kredit per cek fakta** (atau cap eksplisit maks. 3–5x/hari).
3. **Optimalkan routing OpenRouter untuk Story Chat (`sort: "price"`):** Karena Story Chat tidak memakai strict `json_schema`, membiarkan chat jatuh ke upstream `$0,15/$0,60` membuat power user Pro (100% utilisasi = 900 kredit/bln = **Rp 18.181**) merugikan pada paket **Student Bulanan (Rp 14.895 net)** dan **Student Tahunan (Rp 11.916 net)**. Mengarahkan chat ke low-cost tier (`$0,05/$0,25` → 900 kredit = **Rp 6.588**) menjaga seluruh tier Pro tetap positif bahkan pada utilisasi 100%.
4. **Evaluasi batas 15 kredit/hari pada Akun Gratis:** Gap 15 vs 30 kredit/hari terlalu tipis (hanya 2x) dan menciptakan risiko subsidi berat pada konversi rendah (≤2%). Menurunkan Akun Gratis ke **5–10 kredit/hari** atau menjaga routing chat di low-cost tier sangat disarankan.

---

## 2. Audit Kode, Arsitektur & Gap Fitur (*As-Built* vs *Roadmap*)

Berdasarkan audit langsung terhadap repositori NewsBit per Desember 2026:

### A. Arsitektur Produksi Saat Ini (*As-Built*)
- **Topologi Infrastruktur:** 1 VPS self-hosted menjalankan Docker Compose dengan 3 container (`caddy` → `frontend` Next.js 16 App Router `:3005` → `backend` Express 5 + Prisma 7 `:3006`). Hanya Caddy yang mengekspos port publik `80/443` dengan TLS otomatis Let's Encrypt; backend tidak diekspos publik ([deploy/compose.yml](../../deploy/compose.yml), [deploy/Caddyfile](../../deploy/Caddyfile), [docs/adr/0011-self-hosted-vps-with-docker-compose.md](../adr/0011-self-hosted-vps-with-docker-compose.md)).
- **Database & Auth:** Supabase PostgreSQL + Supabase Auth (`getUser` bearer token verification + lazy sync tabel `public."User"`, 12 model Prisma) ([backend/prisma/schema.prisma](../../backend/prisma/schema.prisma), [docs/architecture.md](../architecture.md)).
- **LLM Provider:** OpenRouter API (`https://openrouter.ai/api/v1`) dengan model default `openai/gpt-oss-120b` dan `reasoning: { effort: "low", exclude: true }` ([backend/src/lib/openrouter.ts](../../backend/src/lib/openrouter.ts), [docs/adr/0007-openrouter-gpt-oss-over-groq.md](../adr/0007-openrouter-gpt-oss-over-groq.md)).
- **Daily Ingest Pipeline:**
  - **24 feed RSS HTTPS** dari 3 penerbit: 8 CNN Indonesia, 9 Detik, dan 7 ANTARA (2 di antaranya `topicSlug: null`: `antara-top-news` dan `antara-terkini`) ([backend/config/feeds.json](../../backend/config/feeds.json)).
  - **Jadwal aktual di kode:** `0 0,5,11 * * *` UTC = **07:00, 12:00, 18:00 WIB** via GitHub Actions ([.github/workflows/daily-ingest.yml](../../.github/workflows/daily-ingest.yml#L5-L6)). *(Catatan sinkronisasi: materi harga mencantumkan `06:00, 12:00, 18:00 WIB`; perubahan jadwal ke `0 23,5,11 * * *` tidak mengubah biaya karena tetap 3 run/hari).*
  - **Batas token & guardrail ingest:** `classifyTopics` maks. `60` artikel (`DEFAULT_MAX_GENERAL_ARTICLES = 60`, excerpt `500` char, `max_tokens: 2_048`); `synthesizeTopic` untuk `8` topik kanonis, maks. `20` artikel/topik (`DEFAULT_MAX_ARTICLES_PER_TOPIC = 20`, excerpt `1_500` char, `max_tokens: 8_192`, concurrency `3`, `provider: { require_parameters: true, allow_fallbacks: true }`) ([backend/src/lib/ingest/openrouter.ts](../../backend/src/lib/ingest/openrouter.ts#L18-L21), [backend/src/lib/ingest/synthesizer.ts](../../backend/src/lib/ingest/synthesizer.ts#L27-L39)).
  - **Optimasi same-day merge:** Run ke-2 dan ke-3 di hari WIB yang sama hanya menyintesis artikel baru (dedup `canonicalUrl`) dan menggabungkannya ke `existingStories` dalam 1 pass LLM ([docs/architecture.md](../architecture.md#L76)).
- **Story Chat & Quota:**
  - Konteks dibatasi `MAX_ARTICLE_CONTEXT_CHARS = 3_000`, `MAX_TOTAL_ARTICLES_CONTEXT_CHARS = 12_000`, `MAX_CHAT_HISTORY_MESSAGES = 10`, `CHAT_MAX_TOKENS = 2_048`, **tanpa web search** ([backend/src/lib/chat/openrouter.ts](../../backend/src/lib/chat/openrouter.ts#L15-L18)).
  - Kuota harian diatur lewat tabel `DailyQuota` dengan 1 batas global `DEFAULT_DAILY_QUOTA_LIMIT = 15` (env `DAILY_QUOTA_LIMIT`), reset `00:00 WIB`, dengan reservasi atomik & refund otomatis saat gagal sebelum token pertama ([backend/src/lib/quota.ts](../../backend/src/lib/quota.ts#L11)).

### B. Matriks Status Fitur: *As-Built* vs *Roadmap* Monetisasi

| Fitur dalam Skema Harga | Status di Codebase | Bukti Kode / Dokumen |
| :--- | :--- | :--- |
| **Rangkuman Harian (3x/hari, Unlimited)** | **Sudah Terimplementasi** | `.github/workflows/daily-ingest.yml`, `GET /api/v1/digest` |
| **Tamu (0 kredit AI, wajib login untuk chat)** | **Sudah Terimplementasi** | `optionalAuth` di digest/story, `requireAuth` di `POST /api/v1/stories/:id/chat/messages` |
| **Akun Gratis (15 kredit/hari, reset 00:00 WIB)** | **Sudah Terimplementasi (Single Tier)** | `DEFAULT_DAILY_QUOTA_LIMIT = 15` di `backend/src/lib/quota.ts` |
| **Bookmark, Riwayat Baca, Preferensi Topik** | **Sudah Terimplementasi** | `Bookmark`, `ReadingHistory`, `UserTopic` di `backend/prisma/schema.prisma` |
| **Multi-Tier Quota (15 vs 30 kredit) & Billing** | **Belum Dibangun (Roadmap)** | Tidak ada kolom `plan`/`tier`, tabel `Subscription`, atau webhook payment gateway di `schema.prisma` |
| **Topik Kustom (5 kredit/topik)** | **Belum Dibangun (Roadmap)** | Kolom `Topic.isCustom` ada di `schema.prisma`, tetapi API hanya menerima 8 topik kanonis ([docs/architecture.md](../architecture.md#L409)) |
| **Cek Fakta Eksternal (`POST /factcheck`)** | **Belum Dibangun (Roadmap)** | Hanya ada di proposal [docs/newsbit-project-doc.md](../newsbit-project-doc.md#L375) (`POST /fact-checks`, maks. 15.000 char + web search); belum ada tabel/endpoint |
| **Pin Pesan Chat & Bagikan Sesi Chat / Rangkuman** | **Belum Dibangun (Roadmap)** | `isPinned` hardcoded `false`; belum ada `ShareLink` ([docs/architecture.md](../architecture.md#L410)) |
| **Verifikasi Paket Student (Rp 15rb/bln)** | **Belum Dibangun (Roadmap)** | Perlu mekanisme verifikasi email `.ac.id`/`.edu` atau validasi manual/kartu mahasiswa |

---

## 3. Referensi Harga Resmi (*Primary Sources*) & Asumsi Kurs

Seluruh biaya dalam USD dikonversi menggunakan asumsi **1 USD = Rp 18.500** (kurs referensi JISDOR Bank Indonesia 15 Desember 2026: **Rp 18.438/USD**, dibulatkan ke atas sebagai buffer spread bank/kartu kredit).

| Komponen | Vendor / Layanan | Tarif Resmi (Primary Source) | Batas / Catatan Penting |
| :--- | :--- | :--- | :--- |
| **LLM Inference** | OpenRouter (`openai/gpt-oss-120b`) | Pass-through upstream:<br>• Low-cost tier: **$0,03–$0,05** in / **$0,15–$0,25** out per 1M tok<br>• Strict `json_schema` tier (Fireworks/Together): **$0,15** in / **$0,60** out per 1M tok<br>• **Credit Top-Up Fee:** **5,5%** (min. $0,80 via kartu) | Diperhitungkan dalam 2 skenario: **Konservatif (`$0,15/$0,60` × 1,055)** dan **Low-Cost (`$0,05/$0,25` × 1,055)** |
| **Web Search / Grounding** *(untuk `/factcheck`)* | • OpenRouter `:online` (Exa)<br>• Tavily API (Basic)<br>• Gemini 3 Search Grounding<br>• Gemini 2.5 Grounding | • **$4,00 / 1.000 req** (+5,5% fee OpenRouter = **$0,00422/req**)<br>• **$8,00 / 1.000 req** ($0,008/req; free 1.000/bln)<br>• **$14,00 / 1.000 search queries** (free 5.000/bln; ditagih per query)<br>• **$35,00 / 1.000 grounded prompts** | OpenRouter `:online` paling murah & memakai 1 API key yang sama dengan LLM |
| **VPS Hosting** *(pilihan utama & pembanding)* | • **Biznet Gio NEO Lite** (Indonesia)<br>• Hetzner Cloud (Singapore)<br>• DigitalOcean Droplet (Singapore) | • `SS 2.2` (2 vCPU, 2 GB RAM, 60 GB SSD): **Rp 109.000/bln** (+PPN 11% = **Rp 120.990**)<br>• `MS 4.2` (2 vCPU, 4 GB RAM, 60 GB SSD): **Rp 209.000/bln** (+PPN 11% = **Rp 231.990**)<br>• Hetzner `CPX11` (2 GB RAM): **~€6–€7,90/bln** (~Rp 120rb–155rb)<br>• DigitalOcean (2 GB / 4 GB RAM): **$12 / $24 per bln** (~Rp 222rb / Rp 444rb) | Biznet Gio dipilih sebagai baseline karena latensi terendah ke Indonesia, tagihan IDR (bebas risiko kurs), dan bandwidth IIX besar. Min. 2 GB RAM untuk 3 container Docker ([docs/deployment.md](../deployment.md#L261-L263)) |
| **Database & Auth** | Supabase | • **Free Plan:** **$0/bln** (500 MB DB, 50.000 MAU, 5 GB egress, tanpa backup, auto-pause 7 hari inaktif)<br>• **Pro Plan:** **$25/bln** = **Rp 462.500/bln** (8 GB DB, 100.000 MAU, 250 GB egress, daily backup 7 hari, tanpa auto-pause, include $10 compute credit Micro) | Auto-pause Free Plan tidak terpicu selama Daily Ingest 3x/hari berjalan aktif |
| **Domain & SSL** | Cloudflare Registrar / PANDI + Caddy | • `.com` (Cloudflare at-cost): **$11,17/thn** ≈ **Rp 17.220/bln**<br>• `.id` (PANDI retail registrar): **~Rp 100.000–Rp 250.000/thn**<br>• SSL Let's Encrypt (via Caddy): **Rp 0** | Baseline memakai `.com` Cloudflare (**Rp 17.220/bln**) |
| **CI/CD & Cron** | GitHub Actions | • Public repo: **Gratis unlimited**<br>• Private repo (Free): **2.000 menit Linux/bln** | Ingest 3x/hari (~2 mnt/run = 180 mnt/bln) + deploy (~200 mnt/bln) = ~380 mnt/bln → **Rp 0** |
| **Payment Gateway (Indonesia)** | • **Midtrans** *(baseline)*<br>• Xendit<br>• Mayar | • **Midtrans:** QRIS **0,7%** (incl. PPN), GoPay/ShopeePay **2%** (incl. PPN), OVO/DANA **1,5%** (+PPN = 1,665%), VA **Rp 4.000** (+PPN 11% = **Rp 4.440/tx**)<br>• **Xendit:** QRIS **0,7% + Rp 4.000** processing fee; VA **Rp 9.000 + Rp 4.000**<br>• **Mayar:** Channel fee sama (QRIS 0,7%, VA Rp 4.000) + platform fee 1,5%–4% (bisa dibebankan ke pembeli) | **Midtrans paling efisien** untuk tiket kecil Rp 15.000–Rp 25.000 karena QRIS murni 0,7% tanpa fixed processing fee |

---

## 4. Biaya Tetap Bulanan (*Fixed OpEx*)

Rangkuman Harian (3x/hari) dibuat secara *pre-generated* untuk seluruh pembaca sehingga biayanya **tetap (*fixed*)** dan tidak naik seiring bertambahnya jumlah pembaca ([docs/newsbit-project-doc.md](../newsbit-project-doc.md#L471)).

### Perhitungan Biaya Daily Ingest (3x/hari)
- **Asumsi volume konservatif** (konsisten dengan Scenario B di [docs/research/llm-provider-alternatives.md](llm-provider-alternatives.md#L50-L51)):
  - Per hari (3 run): ~`300.000` input tokens + `75.000` output tokens *(Run pagi full ~100K in / 25K out; Run siang & sore incremental merge)*.
  - Per bulan (30 hari): **`9.000.000` input tokens + `2.250.000` output tokens**.
- **Rumus biaya/bulan (tarif konservatif `$0,15/$0,60` × 1,055 × Rp 18.500):**
  $$\text{Biaya Ingest} = (9 \times \$0{,}15825 + 2{,}25 \times \$0{,}6330) \times \text{Rp } 18.500 = \$2{,}8485 \times \text{Rp } 18.500 = \mathbf{\text{Rp } 52.697/\text{bulan}}$$
  *(Jika OpenRouter routing jatuh ke low-cost tier `$0,05/$0,25` × 1,055: hanya **$1,07/bln = Rp 19.761/bln**).*

### Tabel Fixed OpEx: Stage 0 vs Stage 1

| Komponen Biaya Tetap | Stage 0: MVP / Early Launch | Stage 1: Production / Growth | Keterangan |
| :--- | :---: | :---: | :--- |
| **VPS Hosting (Biznet Gio NEO Lite)** | Rp 120.990 *(SS 2.2: 2 GB RAM, incl. PPN)* | Rp 231.990 *(MS 4.2: 4 GB RAM, incl. PPN)* | Lokasi data center Indonesia; 3 container Docker |
| **Supabase (PostgreSQL + Auth)** | Rp 0 *(Free Plan: 500 MB DB, 50K MAU)* | Rp 462.500 *(Pro Plan: $25/bln, 8 GB DB, 100K MAU)* | Pro menambah daily backup 7 hari & 250 GB egress |
| **Domain `.com` (Cloudflare) + SSL** | Rp 17.220 *($11,17/thn ÷ 12)* | Rp 17.220 | SSL Let's Encrypt via Caddy = Rp 0 |
| **GitHub Actions (CI/CD + Cron)** | Rp 0 | Rp 0 | ~380 menit/bln (jauh di bawah limit 2.000 mnt Free) |
| **Monitoring & Offsite Backup** | Rp 0 *(free tier)* | Rp 25.000 *(buffer opsional)* | UptimeRobot/BetterStack free + object storage backup |
| **Daily Ingest LLM (3x/hari, Konservatif)** | Rp 52.697 | Rp 52.697 | 9M input + 2,25M output tokens/bln |
| **TOTAL FIXED OPEX / BULAN** | **Rp 190.908** *(~Rp 191 rb)* | **Rp 789.408** *(~Rp 790 rb)* | *(Dengan VPS DigitalOcean: S0 ~Rp 292 rb, S1 ~Rp 1,00 jt)* |

---

## 5. Biaya Variabel per Fitur & per AI Credit (*COGS*)

Rumus tarif per token (termasuk 5,5% fee top-up OpenRouter dan kurs Rp 18.500/USD):
- **Tarif Konservatif (`$0,15/$0,60`):** Input = `Rp 0,0029276 / token` | Output = `Rp 0,0117105 / token`.
- **Tarif Low-Cost (`$0,05/$0,25`):** Input = `Rp 0,0009759 / token` | Output = `Rp 0,0048794 / token`.

| Fitur | Bobot Kredit | Estimasi Token / Call (Berbasis Kode Aktual) | Biaya Konservatif (`$0,15/$0,60`) | Biaya Low-Cost (`$0,05/$0,25`) | Biaya per 1 Kredit (Konservatif) |
| :--- | :---: | :--- | :---: | :---: | :---: |
| **1 Tanya AI (Rata-rata)**<br>`POST /stories/:id/chat/messages` | **1 kredit** | **4.500 in / 600 out**<br>*(2–3 SourceArticle ~2,8K + Story JSON + 3–4 history + low reasoning)* | **Rp 20,20** | **Rp 7,32** | **Rp 20,20** |
| **1 Tanya AI (Worst-Case Cap)** | **1 kredit** | **6.500 in / 1.500 out**<br>*(Penuh 12.000 char + 10 history + output panjang)* | **Rp 36,60** | **Rp 13,66** | **Rp 36,60** |
| **1 Topik Kustom** *(Roadmap)*<br>Google News RSS + `synthesizeTopic` | **5 kredit** | **12.000 in / 2.500 out**<br>*(~15–20 artikel × 1.500 char, 1x LLM call)* | **Rp 64,41** | **Rp 23,91** | **Rp 12,88** *(lebih hemat dari 5× chat)* |
| **1 Cek Fakta — OpenRouter `:online` (Exa)** *(Roadmap)* | *Belum ditetapkan*<br>*(Rek: 5 kredit)* | **8.500 in / 1.000 out** + 1x Exa search ($0,00422 = Rp 78,07)<br>*(Input maks 15.000 char + 5 hasil web)* | **Rp 114,67**<br>*(LLM Rp 36,60 + Search Rp 78,07)* | **Rp 91,61**<br>*(LLM Rp 13,17 + Search Rp 78,07)* | **Rp 22,93** *(jika 5 kredit)* |
| **1 Cek Fakta — Tavily Basic** *(Pembanding)* | — | 8.500 in / 1.000 out + Tavily ($0,008 = Rp 148,00) | **Rp 184,60** | **Rp 161,17** | — |
| **1 Cek Fakta — Gemini 3 Grounding** *(Pembanding)* | — | 8.500 in / 1.000 out + 2 search queries ($0,028 = Rp 518,00) | **Rp 554,60** | **Rp 531,17** | — |

> **Insight Kunci:** Topik Kustom berbobot **5 kredit** (`Rp 64,41`) justru **lebih menguntungkan** dibanding 5× Tanya AI (`Rp 101,00`), sehingga rasio konversi 5 kredit untuk Topik Kustom sudah sangat sehat. Sebaliknya, `POST /factcheck` (`Rp 114,67`–`Rp 554,60`) wajib memakai **OpenRouter `:online` (Exa)** dan **wajib memotong kredit (rekomendasi: 5 kredit/cek)** agar biayanya sejajar dengan Rp 20–23/kredit.

---

## 6. Unit Economics per Tier, Metode Pembayaran & Subsidi Akun Gratis

### A. Net Revenue per User Pro Setelah Potongan Payment Gateway (Midtrans)

| Paket Pro | Harga Gross (Tagihan) | Gross / Bulan Efektif | Net / Bulan via **QRIS (0,7%)** | Net / Bulan via **GoPay (2,0%)** | Net / Bulan via **Virtual Account (Rp 4.440/tx)** | % Potongan VA |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Reguler Bulanan** | Rp 25.000 / bln | Rp 25.000 | **Rp 24.825** | **Rp 24.500** | **Rp 20.560** | **17,76%** ⚠️ |
| **Reguler Tahunan (-20%)** | Rp 240.000 / thn | Rp 20.000 | **Rp 19.860** | **Rp 19.600** | **Rp 19.630** | 1,85% ✅ |
| **Student Bulanan** | Rp 15.000 / bln | Rp 15.000 | **Rp 14.895** | **Rp 14.700** | **Rp 10.560** | **29,60%** 🚨 |
| **Student Tahunan (-20%)** | Rp 144.000 / thn | Rp 12.000 | **Rp 11.916** | **Rp 11.760** | **Rp 11.630** | 3,08% ✅ |

> **Peringatan Payment Gateway:** Pada paket bulanan, Virtual Account (Rp 4.000 + PPN 11% = Rp 4.440) menghancurkan margin — hampir **30%** pendapatan Student Bulanan hilang hanya ke bank/gateway! Paket bulanan **wajib** mengarahkan pembayaran ke **QRIS (0,7%)** atau **E-Wallet (1,5%–2%)**, atau menambahkan biaya admin VA ke pembeli.

### B. Gross Margin per User Pro: Realistis vs Worst-Case (Power User 100%)

Asumsi pemakaian bulanan Pro (kuota 30 kredit/hari = **900 kredit/bulan**):
- **Skenario Realistis (25% utilisasi):** `225 kredit/bln` (~7,5 Tanya AI/hari) + `5 Cek Fakta/bln` (Exa) → COGS = **Rp 5.118/bln** *(tarif konservatif)* atau **Rp 2.103/bln** *(low-cost routing)*.
- **Skenario Worst-Case / Power User (100% utilisasi setiap hari):** `900 kredit/bln` + `30 Cek Fakta/bln` (cap 1/hari) → COGS = **Rp 21.621/bln** *(konservatif: chat Rp 18.181 + FC Rp 3.440)* atau **Rp 9.336/bln** *(low-cost routing: chat Rp 6.588 + FC Rp 2.748)*.
- **Skenario Abuse (Cek Fakta Uncapped — 5x/hari = 150/bln):** `900 kredit + 150 FC` → COGS = **Rp 35.380/bln** *(seluruh paket Pro rugi besar!)*.

| Paket Pro *(via QRIS 0,7%)* | Net Revenue / Bln | Gross Margin **Realistis** *(Konservatif)* | Gross Margin **Worst-Case 100%** *(Konservatif)* | Gross Margin **Worst-Case 100%** *(Low-Cost Chat)* |
| :--- | :---: | :---: | :---: | :---: |
| **Reguler Bulanan** | Rp 24.825 | **Rp 19.707 (79,4%)** | **+Rp 3.204 (+12,9%)** | **+Rp 15.489 (+62,4%)** |
| **Reguler Tahunan** | Rp 19.860 | **Rp 14.742 (74,2%)** | **-Rp 1.761 (-8,9%)** ⚠️ | **+Rp 10.524 (+53,0%)** |
| **Student Bulanan** | Rp 14.895 | **Rp 9.777 (65,6%)** | **-Rp 6.726 (-45,2%)** 🚨 | **+Rp 5.559 (+37,3%)** |
| **Student Tahunan** | Rp 11.916 | **Rp 6.798 (57,0%)** | **-Rp 9.705 (-81,4%)** 🚨 | **+Rp 2.580 (+21,7%)** |

### C. Beban Subsidi Akun Gratis (15 Kredit/Hari = 450 Kredit/Bulan)

| Profil Pemakaian Akun Gratis | Kredit / Bulan | Biaya AI / Bln *(Konservatif)* | Biaya AI / Bln *(Low-Cost)* | Daya Subsidi 1 User Pro Blended *(GM Rp 14.406 Konservatif / Rp 17.422 Low-Cost)* |
| :--- | :---: | :---: | :---: | :---: |
| **Tamu (Guest)** | 0 kredit | **Rp 0** | **Rp 0** | Tak terbatas *(baca DB saja)* |
| **Rata-rata Base Akun Gratis (~6,7%)**<br>*(campuran pembaca pasif + aktif AI)* | 30 kredit | **Rp 606** | **Rp 220** | **23,8 Akun Gratis** *(konservatif)* / **79,2 Akun Gratis** *(low-cost)* |
| **Akun Gratis Aktif AI (25%)** | 112,5 kredit | **Rp 2.273** | **Rp 823** | **6,3 Akun Gratis** *(konservatif)* / **21,2 Akun Gratis** *(low-cost)* |
| **Power User / Abuse Akun Gratis (100%)** | 450 kredit | **Rp 9.090** | **Rp 3.294** | **1,6 Akun Gratis** *(konservatif)* / **5,3 Akun Gratis** *(low-cost)* |

---

## 7. Analisis Break-Even Point (BEP) & Proyeksi Skala (500 – 10.000 MAU)

### Asumsi Bauran (*Blended Assumptions*)
1. **Bauran Pelanggan Pro:** 60% Reguler (70% Bulanan Rp 25rb, 30% Tahunan Rp 20rb/bln) + 40% Student (70% Bulanan Rp 15rb, 30% Tahunan Rp 12rb/bln) → **Gross ARPU = Rp 19.740/bln**.
2. **Bauran Pembayaran:** 70% QRIS (0,7%) + 30% E-Wallet (2,0%) → **Blended PG Fee = 1,09% (Rp 215)** → **Net ARPU = Rp 19.525/bln**. *(VA tidak ditanggung di bulanan).*
3. **Komposisi MAU:** **50% Tamu (Guest)** (biaya AI Rp 0) + **50% Pengguna Login** (Akun Gratis + Pro). Tingkat konversi (**2%, 3%, 5%**) dihitung dari **total MAU**.
4. **Rata-rata Pemakaian AI:** Pro = `225 kredit + 5 Cek Fakta/bln`; Akun Gratis = rata-rata base `30 kredit/bln` (~1 kredit/hari lintas seluruh akun login non-Pro).

### A. Analisis Break-Even Point (BEP)

| Skenario | Rasio Free Login : Pro | Kontribusi Bersih / Pro *(setelah subsidi Free)* | BEP **Stage 0** *(OpEx Rp 191 rb)* | BEP **Stage 1** *(OpEx Rp 790 rb)* |
| :--- | :---: | :---: | :---: | :---: |
| **Standalone** *(tanpa subsidi Free, Konservatif)* | — | Rp 14.406 | **14 Pro** | **55 Pro** |
| **Konservatif (`$0,15/$0,60`) — Konversi 2%** | 24,0 : 1 | **-Rp 138** 🚨 *(Rugi)* | **Tidak tercapai** | **Tidak tercapai** |
| **Konservatif (`$0,15/$0,60`) — Konversi 3%** | 15,7 : 1 | **+Rp 4.912** | **39 Pro (~1.300 MAU)** | **161 Pro (~5.360 MAU)** |
| **Konservatif (`$0,15/$0,60`) — Konversi 5%** | 9,0 : 1 | **+Rp 8.952** | **22 Pro (~427 MAU)** | **89 Pro (~1.764 MAU)** |
| **Low-Cost Chat (`$0,05/$0,25`) — Konversi 2%** | 24,0 : 1 | **+Rp 12.152** | **16 Pro (~785 MAU)** | **65 Pro (~3.248 MAU)** |
| **Low-Cost Chat (`$0,05/$0,25`) — Konversi 3%** | 15,7 : 1 | **+Rp 13.982** | **14 Pro (~455 MAU)** | **57 Pro (~1.882 MAU)** |
| **Low-Cost Chat (`$0,05/$0,25`) — Konversi 5%** | 9,0 : 1 | **+Rp 15.446** | **13 Pro (~247 MAU)** | **52 Pro (~1.022 MAU)** |

### B. Simulasi P&L Bulanan per Skala (Baseline: Konversi 3%, Tarif LLM Konservatif)

| Skala MAU | Stage | User Pro (3%) | Akun Gratis Login | Net Revenue | Pro AI COGS | Free AI COGS | Fixed OpEx | **Net Profit / (Loss)** | Net Margin |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **500 MAU** | Stage 0 | 15 | 235 | Rp 292.873 | Rp 76.777 | Rp 142.414 | Rp 190.908 | **-Rp 117.227** | -40,0% |
| **2.000 MAU** | Stage 0 | 60 | 940 | Rp 1.171.490 | Rp 307.108 | Rp 569.657 | Rp 190.908 | **+Rp 103.817** | +8,9% |
| **2.000 MAU** | Stage 1 | 60 | 940 | Rp 1.171.490 | Rp 307.108 | Rp 569.657 | Rp 789.408 | **-Rp 494.683** | -42,2% |
| **5.000 MAU** | Stage 1 | 150 | 2.350 | Rp 2.928.725 | Rp 767.770 | Rp 1.424.143 | Rp 789.408 | **-Rp 52.596** | -1,8% |
| **10.000 MAU** | Stage 1 | 300 | 4.700 | Rp 5.857.450 | Rp 1.535.539 | Rp 2.848.286 | Rp 789.408 | **+Rp 684.217** | +11,7% |

### C. Sensitivitas Net Profit Bulanan: Konversi 2% vs 3% vs 5% (Tarif Konservatif)

| Skala MAU (Stage) | Konversi **2%** | Konversi **3%** *(Baseline)* | Konversi **5%** |
| :--- | :---: | :---: | :---: |
| **500 MAU** (Stage 0) | -Rp 192.289 | -Rp 117.227 | **+Rp 32.897** |
| **2.000 MAU** (Stage 0) | -Rp 196.431 | **+Rp 103.817** | **+Rp 704.312** |
| **5.000 MAU** (Stage 1) | -Rp 803.215 | -Rp 52.596 | **+Rp 1.448.643** |
| **10.000 MAU** (Stage 1) | -Rp 817.022 | **+Rp 684.217** | **+Rp 3.686.694** |

> **Catatan Sensitivitas LLM:** Jika optimasi routing low-cost (`$0,05/$0,25`) diterapkan pada Story Chat, pada **10.000 MAU (Stage 1, konversi 3%)**, total AI COGS turun dari **Rp 4,38 juta** menjadi **~Rp 1,66 juta**, sehingga **Net Profit melonjak dari +Rp 684 ribu menjadi +Rp 3,40 juta/bulan (~58% net margin)**!

---

## 8. Temuan Kritis, Risiko Margin & Rekomendasi Konkret

### 1. Risiko Payment Gateway pada Tiket Kecil (Rp 15.000 – Rp 25.000)
- **Masalah:** Fixed fee Virtual Account Midtrans (`Rp 4.440` incl. PPN) menyedot **17,8%–29,6%** dari harga bulanan; Xendit bahkan lebih berat karena ada processing fee Rp 4.000 di atas QRIS 0,7%.
- **Rekomendasi Konkret:**
  1. Gunakan **Midtrans** sebagai gateway utama.
  2. Pada **Paket Bulanan** (Rp 15.000 & Rp 25.000), aktifkan **hanya QRIS (0,7%) dan E-Wallet (GoPay/OVO/DANA/ShopeePay 1,5%–2%)**; nonaktifkan Virtual Account atau bebankan biaya admin Rp 4.500 secara transparan kepada pembeli jika memilih VA.
  3. Aktifkan **Virtual Account gratis** khusus untuk **Paket Tahunan** (Rp 144.000 & Rp 240.000) karena porsi biayanya turun ke 1,85%–3,08% sekaligus mendorong cashflow di muka.

### 2. Risiko `POST /factcheck` Tanpa Pemotongan Kredit / Rate Limit
- **Masalah:** 1x `POST /factcheck` berbiaya **Rp 115** (OpenRouter `:online` Exa) hingga **Rp 555** (Gemini Grounding) — 5,7x sampai 27x lebih mahal dari 1 Tanya AI. Jika tidak dibatasi, fitur ini adalah celah kerugian terbesar di paket Pro.
- **Rekomendasi Konkret:**
  1. Gunakan **OpenRouter `:online` (Exa, $4/1.000 req)** agar tetap 1 API key dan biaya terendah.
  2. Masukkan `POST /factcheck` ke dalam pool **AI Credit** dengan bobot **5 kredit per cek fakta** (maks. 6x/hari jika semua 30 kredit dipakai untuk factcheck), atau pasang cap terpisah maks. **3–5 cek fakta/hari** khusus Pro.
  3. Tambahkan cache berbasis canonical URL / hash teks (TTL 24 jam) agar berita viral yang sama yang dicek banyak user tidak memicu panggilan search + LLM berulang.

### 3. Risiko Subsidi & Abuse Akun Gratis (15 Kredit/Hari = 450 Kredit/Bulan)
- **Masalah:** Di tarif konservatif (`Rp 20,20/kredit`), 1 akun gratis yang aktif 100% memakan **Rp 9.090/bln**, dan pada konversi 2% subsidi Akun Gratis membuat bisnis negatif bahkan pada rata-rata 30 kredit/bln. Selain itu, gap 15 vs 30 kredit/hari (hanya 2x) kurang mendorong upgrade.
- **Rekomendasi Konkret:**
  1. **Optimasi Biaya Segera (Tanpa Ubah Harga):** Tambahkan `provider: { sort: "price" }` pada Story Chat ([backend/src/lib/chat/openrouter.ts](../../backend/src/lib/chat/openrouter.ts)) karena chat tidak memerlukan strict `json_schema`. Ini menekan biaya 1 kredit dari Rp 20,20 ke **~Rp 7,32** (-64%), membuat konversi 2% pun langsung sehat dan melindungi margin Student Tahunan dari power user.
  2. **Opsi Penyesuaian Kuota Gratis (Jika Konversi < 3%):** Pertimbangkan menyesuaikan kuota Akun Gratis dari `15` menjadi **`8–10 kredit/hari`** (sehingga gap ke Pro menjadi 3x–3,75x) sambil menjaga Topik Kustom tetap bisa dicoba 1–2x/hari.
  3. **Anti-Abuse:** Terapkan verifikasi email wajib di Supabase Auth sebelum `DailyQuota` aktif, dan blokir domain *disposable email* agar user tidak membuat banyak akun gratis.

### 4. Verifikasi Paket Student (Rp 15.000/bln | Rp 144.000/thn)
- **Masalah:** Tanpa verifikasi, mayoritas pengguna Reguler akan memilih paket Student sehingga Blended ARPU turun dari Rp 19.740 ke Rp 14.100 dan memperpanjang BEP hampir 2x lipat.
- **Rekomendasi Konkret:** Wajibkan verifikasi email kampus (`*.ac.id`, `*.edu`, atau whitelist domain universitas Indonesia) saat aktivasi harga Student, dengan masa berlaku verifikasi 12 bulan.

### 5. Trigger Wajib Scaling Infrastruktur (Stage 0 → Stage 1)
Jangan upgrade ke Stage 1 (Rp 790 rb/bln) terlalu cepat sebelum dibutuhkan; gunakan trigger terukur berikut:

| Komponen | Trigger Upgrade dari Stage 0 → Stage 1 | Alasan Teknis |
| :--- | :--- | :--- |
| **Supabase Free → Pro ($25/bln)** | • Ukuran DB mencapai **≥ 350–400 MB** (dari batas 500 MB — estimasi tercapai dalam ~4–6 bulan akumulasi `SourceArticle` + `ChatMessage` tanpa retensi), **ATAU**<br>• Egress bulanan **≥ 4 GB** (dari 5 GB), **ATAU**<br>• Sudah memiliki **≥ 50–60 subscriber Pro berbayar** | Di atas 50 subscriber berbayar, ketiadaan *daily backup* di Free Plan menjadi risiko bisnis yang tidak sepadan dengan penghematan $25/bln. *(Tip: buat job retensi/trimming `SourceArticle.extractedText` yang berumur > 60 hari untuk memperpanjang umur DB Free).* |
| **VPS 2 GB → 4 GB RAM** | • Penggunaan RAM konsisten **> 80%** atau swap aktif saat ingest/peak chat, **ATAU**<br>• Trafik mencapai **≥ 3.000–5.000 MAU** / concurrent SSE chat > 50 koneksi | Next.js + Express + Caddy pada 2 GB RAM cukup untuk ribuan MAU karena halaman Digest ringan dan DB berada di Supabase terpisah. |

---

## 9. Daftar Sumber Primer (*Primary Sources*)

### A. Sumber Internal Repositori NewsBit
- Arsitektur & API *As-Built*: [docs/architecture.md](../architecture.md)
- Panduan Deployment VPS: [docs/deployment.md](../deployment.md)
- ADR OpenRouter: [docs/adr/0007-openrouter-gpt-oss-over-groq.md](../adr/0007-openrouter-gpt-oss-over-groq.md)
- ADR Self-Hosted VPS & Docker Compose: [docs/adr/0011-self-hosted-vps-with-docker-compose.md](../adr/0011-self-hosted-vps-with-docker-compose.md)
- Riset LLM Provider Sebelumnya: [docs/research/llm-provider-alternatives.md](llm-provider-alternatives.md)
- Produk & Proposal Awal: [PRODUCT.md](../../PRODUCT.md), [docs/newsbit-project-doc.md](../newsbit-project-doc.md)
- Infrastruktur & CI/CD: [deploy/compose.yml](../../deploy/compose.yml), [deploy/Caddyfile](../../deploy/Caddyfile), [.github/workflows/daily-ingest.yml](../../.github/workflows/daily-ingest.yml), [.github/workflows/deploy.yml](../../.github/workflows/deploy.yml)
- Kode Backend & Skema: [backend/prisma/schema.prisma](../../backend/prisma/schema.prisma), [backend/config/feeds.json](../../backend/config/feeds.json), [backend/src/lib/openrouter.ts](../../backend/src/lib/openrouter.ts), [backend/src/lib/chat/openrouter.ts](../../backend/src/lib/chat/openrouter.ts), [backend/src/lib/ingest/openrouter.ts](../../backend/src/lib/ingest/openrouter.ts), [backend/src/lib/ingest/synthesizer.ts](../../backend/src/lib/ingest/synthesizer.ts), [backend/src/lib/quota.ts](../../backend/src/lib/quota.ts)

### B. Sumber Eksternal Resmi
- **OpenRouter (Model Pricing, Credit Fee 5,5%, Exa Web Search Plugin):** https://openrouter.ai/openai/gpt-oss-120b, https://openrouter.ai/docs/guides/routing/provider-selection, https://openrouter.ai/docs/features/web-search
- **Web Search / Grounding APIs:**
  - Exa Pricing: https://exa.ai/pricing
  - Tavily Pricing: https://tavily.com/pricing
  - Google Gemini API Pricing (Search Grounding): https://ai.google.dev/gemini-api/docs/pricing
- **VPS Hosting:**
  - Biznet Gio NEO Lite (Indonesia): https://www.biznetgio.com/product/neo-lite
  - Hetzner Cloud (Singapore): https://www.hetzner.com/cloud/
  - DigitalOcean Droplets Pricing: https://www.digitalocean.com/pricing/droplets
- **Database & Auth:**
  - Supabase Pricing & Plan Limits: https://supabase.com/pricing
- **Domain, SSL & CI/CD:**
  - Cloudflare Registrar: https://www.cloudflare.com/products/registrar/
  - PANDI (`.id` Registry): https://pandi.id/
  - GitHub Actions Billing & Free Tier: https://docs.github.com/en/billing/managing-billing-for-your-products/managing-billing-for-github-actions/about-billing-for-github-actions
- **Payment Gateway Indonesia:**
  - Midtrans Pricing & PPN 11%: https://midtrans.com/id/pricing
  - Xendit Indonesia Pricing: https://www.xendit.co/en-id/pricing/
  - Mayar Pricing: https://mayar.id/pricing
- **Kurs Referensi USD/IDR:**
  - Bank Indonesia JISDOR (15 Desember 2026: Rp 18.438/USD): https://www.bi.go.id/id/statistik/informasi-kurs/jisdor/default.aspx
