# Riset Alternatif LLM Provider untuk NewsBit

Tanggal riset: Desember 2026  
Status: **Primary-Source Technical Research** (tanpa perubahan kode aplikasi)

---

## 1. Executive Summary & Top 3 Recommendations for NewsBit

Jika Groq Developer (`openai/gpt-oss-120b`) mengalami gangguan, rate limit, atau perlu diganti/di-backup, arsitektur NewsBit saat ini sangat portabel karena sudah berbasis pola OpenAI Chat Completions (`response_format: json_schema` strict + SSE streaming). Berikut **3 rekomendasi teratas** untuk NewsBit:

1. **#1 — OpenRouter (`https://openrouter.ai/api/v1`) dengan model `openai/gpt-oss-120b` (`provider: { require_parameters: true }`)**
   - **Kenapa terbaik:** Menjaga kualitas output, perilaku clustering, dan pemahaman bahasa Indonesia yang identik dengan setup saat ini (`openai/gpt-oss-120b`), sambil menghilangkan single-point-of-failure karena OpenRouter merutekan otomatis ke banyak upstream provider (Fireworks AI, Together AI, Cerebras, Groq, dll.).
   - **Biaya:** Pass-through harga upstream (~$0.05–$0.15 / 1M input dan ~$0.25–$0.60 / 1M output untuk endpoint standar, ditambah platform fee 5.5% saat top-up kredit). Estimasi Scenario A: **~$0.95–$2.61/bulan**; Scenario B: **~$4.63–$12.82/bulan**.
   - **Syarat wajib:** Set `provider: { require_parameters: true }` agar request ber-`json_schema` strict tidak jatuh ke provider yang mengabaikan `response_format`.

2. **#2 — Google Gemini Developer API (Paid Tier 1) via OpenAI Compatibility (`https://generativelanguage.googleapis.com/v1beta/openai/`) dengan `gemini-2.5-flash-lite` (atau `gemini-2.5-flash`)**
   - **Kenapa kuat:** Sangat ekonomis dan punya kapasitas burst tinggi di Paid Tier 1 (`gemini-2.5-flash`: 1,000 RPM / 1,000,000 TPM / 10,000 RPD), native structured outputs (`json_schema`), serta pemahaman bahasa Indonesia yang sangat matang.
   - **Biaya:** `gemini-2.5-flash-lite` ($0.10 in / $0.40 out) → Scenario A **$1.65/bulan**, Scenario B **$8.10/bulan**. (`gemini-2.5-flash` di $0.30 in / $2.50 out jauh lebih mahal di output karena token thinking ikut dihitung sebagai output).
   - **Catatan:** Sebelumnya NewsBit bermigrasi dari Gemini pada [docs/adr/0006-groq-gpt-oss-over-gemini.md](file:///d:/Lenovo/Binus/AOL%20AI%20SEM%203%20JOSE/docs/adr/0006-groq-gpt-oss-over-gemini.md) (antara lain karena limit Free Tier & penghapusan Google Search Grounding). Menggunakan Paid Tier 1 via endpoint OpenAI-compatible mengatasi limit Free Tier sambil tetap menjaga ground-only chat tanpa web search.

3. **#3 — OpenAI API Direct (`https://api.openai.com/v1`) dengan `gpt-5-nano` / `gpt-4.1-mini` (atau Cerebras `gpt-oss-120b` jika prioritasnya TTFT ultra-rendah)**
   - **Kenapa masuk Top 3:** Standar emas untuk kepatuhan `json_schema` (`strict: true`), `stream_options: { include_usage: true }`, dan reliabilitas Tier 1 (cukup deposit minimum $5; baseline Tier 1 mini/nano di kisaran 500–5,000 RPM dan 200K–2M TPM).
   - **Biaya:** `gpt-5-nano` ($0.05 in / $0.40 out) → Scenario A **$1.13/bulan**, Scenario B **$5.40/bulan**. `gpt-4.1-mini` ($0.40 in / $1.60 out) lebih mahal (Scenario A **$6.60/bulan**, Scenario B **$32.40/bulan**), namun sangat kuat untuk kualitas sintesis & nuansa editorial Indonesia.
   - **Alternatif langsung `gpt-oss-120b`:** **Fireworks AI / Together AI** ($0.15 in / $0.60 out; Scenario A **$2.48/bulan**, Scenario B **$12.15/bulan**) atau **Cerebras Developer** ($0.35 in / $0.75 out; kecepatan ~3,000 tok/s, TTFT sangat rendah).

---

## 2. NewsBit Workload & Hard Requirements

Berdasarkan inspeksi kode di [backend/src/lib/ingest/groq.ts](file:///d:/Lenovo/Binus/AOL%20AI%20SEM%203%20JOSE/backend/src/lib/ingest/groq.ts), [backend/src/lib/ingest/synthesizer.ts](file:///d:/Lenovo/Binus/AOL%20AI%20SEM%203%20JOSE/backend/src/lib/ingest/synthesizer.ts), [backend/src/lib/chat/groq.ts](file:///d:/Lenovo/Binus/AOL%20AI%20SEM%203%20JOSE/backend/src/lib/chat/groq.ts), dan [docs/adr/0006-groq-gpt-oss-over-gemini.md](file:///d:/Lenovo/Binus/AOL%20AI%20SEM%203%20JOSE/docs/adr/0006-groq-gpt-oss-over-gemini.md):

### A. Ingest & Topic Synthesis
- **Pola pemanggilan per run:** Maksimal `1` call `classifyTopics` (≤20 artikel ANTARA, excerpt `500` char via `DEFAULT_CLASSIFY_EXCERPT_CHARS`) + `8` call `synthesizeTopic` untuk 8 canonical topic (`nasional`, `ekonomi`, `teknologi`, `internasional`, `olahraga`, `hiburan`, `gaya-hidup`, `otomotif`), masing-masing hingga `20` artikel (`DEFAULT_MAX_ARTICLES_PER_TOPIC = 20`) × `1,500` char (`DEFAULT_MAX_ARTICLE_PROMPT_CHARS = 1_500`).
- **Ukuran & burst per run:** ~8K–12K input tokens dan ~1.5K–3K output tokens per call `synthesizeTopic`. Dengan `DEFAULT_SYNTHESIS_CONCURRENCY = 3` dan `DEFAULT_LLM_TIMEOUT_MS = 120_000`, burst demand mencapai **~30K–60K TPM** dan **~9 RPM** per run.
- **Hard requirement:**
  - `response_format: { type: "json_schema", json_schema: { name, strict: true, schema } }` dengan seluruh field masuk `required`, `additionalProperties: false`, dan `enum` (`CANONICAL_TOPIC_SLUGS`), divalidasi ulang oleh Zod.
  - Kemampuan membaca berita berbahasa Indonesia, clustering lintas-publisher, penulisan ringkasan netral dalam bahasa Indonesia, dan menyalin `articleId` / `sourceArticleIds` secara verbatim.

### B. Story Chat
- **Pola pemanggilan:** Q&A berbahasa Indonesia yang ter-grounding pada `Story` + maksimal `12,000` char teks `SourceArticle` (`MAX_TOTAL_ARTICLES_CONTEXT_CHARS = 12_000`, per artikel `MAX_ARTICLE_CONTEXT_CHARS = 3_000`) + hingga `10` pesan history (`MAX_CHAT_HISTORY_MESSAGES = 10`). Estimasi ~4K–6K input tokens dan ~300–600 output tokens per turn.
- **Hard requirement:**
  - SSE streaming (`stream: true`) dengan TTFT rendah.
  - Pelaporan token usage pada akhir stream (saat ini membaca `chunk.x_groq?.usage`; standar OpenAI-compatible adalah `stream_options: { include_usage: true }` → `chunk.usage`).
  - Grounding ketat dalam bahasa Indonesia + menyalin URL sumber secara verbatim.

### C. Estimasi Volume Bulanan
- **Scenario A (Dev/MVP — 1 ingest/hari + 50 chat turns/hari):**  
  Ingest (~3M input + ~0.75M output) + Chat (~7.5M input + ~0.75M output) = **10.5M input / 1.5M output tokens per bulan**.
- **Scenario B (Active MVP — 3 ingests/hari + 300 chat turns/hari):**  
  Ingest (~9M input + ~2.25M output) + Chat (~45M input + ~4.5M output) = **54M input / 6.75M output tokens per bulan**.

---

## 3. Provider & Model Comparison Matrix

| Provider & Model ID | Input / Output ($ per 1M tokens) | Rate Limits (TPM / RPM / TPD) | Strict `json_schema` | SSE Stream + Usage | Catatan Kualitas Indonesia & Reasoning | Billing & Akses | Primary Source |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Groq (Developer)**<br>`openai/gpt-oss-120b` | **$0.33 / $0.71**<br>*(cached input -50%)* | **Dev:** 250K TPM / 1,000 RPM<br>**Free:** 8K TPM / 30 RPM / 200K TPD / 1K RPD *(tidak cukup untuk burst ingest)* | Ya (`strict: true`) | Ya (`chunk.x_groq?.usage`) | Terbukti di NewsBit; mendukung `reasoning_effort: "low"` | Pay-as-you-go (tanpa biaya bulanan tetap) | [Groq Rate Limits](https://console.groq.com/docs/rate-limits), [Groq Status](https://groqstatus.com/) |
| **OpenRouter**<br>`openai/gpt-oss-120b` | **~$0.05–$0.15 / ~$0.25–$0.60**<br>*(tergantung provider; +5.5% fee top-up)* | **Paid:** Tidak ada cap RPM gateway (mengikuti upstream)<br>**Free (`:free`):** 20 RPM / 50 RPD (1K RPD jika top-up ≥$10) | Ya, **wajib** set `provider: { require_parameters: true }` | Ya, `usage` otomatis dikirim di akhir stream (`include_usage` deprecated) | Kualitas identik dengan `gpt-oss-120b`; routing/fallback otomatis antar Cerebras, Fireworks, Together, Groq | Prepaid credits (min top-up; 5.5% platform fee Standard) | [OpenRouter Provider Routing](https://openrouter.ai/docs/guides/routing/provider-selection), [OpenRouter Limits](https://openrouter.ai/docs/api/reference/limits), [OpenRouter Usage Accounting](https://openrouter.ai/docs/guides/best-practices/usage-accounting) |
| **Cerebras (Developer)**<br>`gpt-oss-120b` | **$0.35 / $0.75** | **Dev:** Higher + tanpa cap TPH/TPD (angka pasti per akun di dashboard)<br>**Free Trial:** $5 / 30 hari; 5 RPM, 30K uncached TPM (90K total TPM), 1M TPD | Ya (`strict: true`) | Ya (OpenAI-compatible `https://api.cerebras.ai/v1`) | Sangat cepat (~3,000 tok/s, TTFT terendah); mendukung `reasoning_effort` (default `medium`) | Pay-as-you-go; **tidak ada free tier permanen** | [Cerebras Pricing](https://www.cerebras.ai/pricing), [Cerebras Rate Limits](https://inference-docs.cerebras.ai/support/rate-limits), [Cerebras Structured Outputs](https://inference-docs.cerebras.ai/capabilities/structured-outputs) |
| **Google Gemini (Paid Tier 1)**<br>`gemini-2.5-flash-lite` | **$0.10 / $0.40**<br>*(cache read $0.01)* | **Tier 1:** Kuota dinamis per proyek di AI Studio; angka statis Tier 1 spesifik `flash-lite`: *tidak ditemukan di dokumen resmi* (batch cap: 10M tokens) | Ya (via `generativelanguage.googleapis.com/v1beta/openai/`) | Ya (`stream_options: { include_usage: true }`) | Bahasa Indonesia sangat kuat; hati-hati limit subset JSON Schema | Google Cloud Billing (Paid Tier 1 otomatis aktif) | [Gemini Pricing](https://ai.google.dev/gemini-api/docs/pricing), [Gemini Rate Limits](https://ai.google.dev/gemini-api/docs/rate-limits), [Gemini OpenAI Compat](https://ai.google.dev/gemini-api/docs/openai) |
| **Google Gemini (Paid Tier 1)**<br>`gemini-2.5-flash` | **$0.30 / $2.50**<br>*(cache read $0.03)* | **Tier 1:** 1,000 RPM / 1,000,000 TPM / 10,000 RPD | Ya (via OpenAI compat endpoint) | Ya (`stream_options: { include_usage: true }`) | Bahasa Indonesia sangat kuat; token thinking masuk tarif output ($2.50/1M) | Google Cloud Billing (Paid Tier 1) | [Gemini Pricing](https://ai.google.dev/gemini-api/docs/pricing), [Gemini Rate Limits](https://ai.google.dev/gemini-api/docs/rate-limits) |
| **OpenAI Direct (Tier 1)**<br>`gpt-5-nano` / `gpt-4.1-nano` | `gpt-5-nano`: **$0.05 / $0.40**<br>`gpt-4.1-nano`: **$0.10 / $0.40** | **Tier 1 ($5 min top-up):** 500–5,000 RPM / 200K–2M TPM (cek dashboard `Settings -> Limits`) | Ya (`strict: true` native) | Ya (`stream_options: { include_usage: true }`) | `gpt-5-nano` mendukung `reasoning_effort`; `gpt-4.1-nano` non-reasoning (jangan kirim `reasoning_effort`) | Prepaid credits min **$5** (cap $500/bln di Tier 1) | [OpenAI Pricing](https://openai.com/api/pricing/), [OpenAI Rate Limits](https://platform.openai.com/docs/guides/rate-limits), [OpenAI Structured Outputs](https://platform.openai.com/docs/guides/structured-outputs) |
| **OpenAI Direct (Tier 1)**<br>`gpt-5-mini` / `gpt-4.1-mini` | `gpt-5-mini`: **$0.25 / $2.00**<br>`gpt-4.1-mini`: **$0.40 / $1.60** | **Tier 1:** 500–5,000 RPM / 200K–2M TPM | Ya (`strict: true` native) | Ya (`stream_options: { include_usage: true }`) | Kualitas editorial & clustering sangat baik; `gpt-5-mini` mendukung `reasoning_effort`, `gpt-4.1-mini` tidak | Prepaid credits min **$5** | [OpenAI Pricing](https://openai.com/api/pricing/), [OpenAI Rate Limits](https://platform.openai.com/docs/guides/rate-limits) |
| **Fireworks AI / Together AI**<br>`openai/gpt-oss-120b` | **$0.15 / $0.60**<br>*(Fireworks cache read $0.015)* | **Fireworks:** Adaptive TPM per model<br>**Together:** Dynamic serverless (tanpa hard cap statis di dokumen resmi) | Ya (`strict: true` via constrained decoding) | Ya (OpenAI-compatible) | Eksekusi GPU standar; konsistensi format tinggi | Pay-as-you-go serverless | [Fireworks Pricing](https://fireworks.ai/pricing), [Together Pricing](https://www.together.ai/pricing), [Together Structured Outputs](https://docs.together.ai/docs/json-mode) |
| **DeepSeek API**<br>`deepseek-flash` | **Off-peak:** $0.15 / $0.60<br>**Peak:** $0.30 / $1.20 | **Concurrency-based:** 2,500 concurrent connections (`deepseek-flash`), bukan RPM statis | **Tidak di Chat Completions** (`json_object` saja; `json_schema` hanya di Responses API) | Ya (OpenAI-compatible) | Risiko mismatch pada `chat.completions` strict `json_schema`; butuh refactor ke `json_object` + prompt atau Responses API | Prepaid pay-as-you-go | [DeepSeek Pricing](https://api-docs.deepseek.com/quick_start/pricing), [DeepSeek JSON Output](https://api-docs.deepseek.com/guides/json_mode), [DeepSeek Rate Limit](https://api-docs.deepseek.com/quick_start/rate_limit) |

---

## 4. Concrete Monthly Cost Estimates

Perhitungan menggunakan tarif standar tanpa diskon prompt caching (konservatif / worst-case input cost):
- **Scenario A (Dev/MVP):** `10.5M` input + `1.5M` output tokens/bulan.
- **Scenario B (Active MVP):** `54M` input + `6.75M` output tokens/bulan.

| Provider & Model | Tarif Input / Output ($/1M) | Scenario A (Dev/MVP) | Scenario B (Active MVP) | Catatan |
| :--- | :--- | :--- | :--- | :--- |
| **OpenRouter (`openai/gpt-oss-120b`, low-cost tier)** | $0.05 / $0.25 (+5.5% fee) | **~$0.95 / bln** | **~$4.63 / bln** | Base $0.90 (A) / $4.39 (B) + 5.5% credit fee |
| **OpenAI Direct (`gpt-5-nano`)** | $0.05 / $0.40 | **$1.13 / bln** | **$5.40 / bln** | Termasuk opsi caching ($0.005/1M) jika prefix berulang |
| **Google Gemini (`gemini-2.5-flash-lite`)** | $0.10 / $0.40 | **$1.65 / bln** | **$8.10 / bln** | Paid Tier 1; sangat hemat untuk skala aktif |
| **OpenAI Direct (`gpt-4.1-nano`)** | $0.10 / $0.40 | **$1.65 / bln** | **$8.10 / bln** | Non-reasoning, latensi rendah |
| **Fireworks / Together (`openai/gpt-oss-120b`)** | $0.15 / $0.60 | **$2.48 / bln** | **$12.15 / bln** | Sama persis dengan tarif launch `gpt-oss-120b` |
| **OpenRouter (`openai/gpt-oss-120b`, Fireworks/Together)** | $0.15 / $0.60 (+5.5% fee) | **~$2.61 / bln** | **~$12.82 / bln** | Multi-provider failover dengan 1 API key |
| **DeepSeek (`deepseek-flash`)** | $0.15–$0.30 / $0.60–$1.20 | **$2.48 – $4.95 / bln** | **$12.15 – $24.30 / bln** | Bergantung jam off-peak vs peak (UTC) |
| **Groq Developer (`openai/gpt-oss-120b`)** | $0.33 / $0.71 | **$4.53 / bln** | **$22.61 / bln** | Tarif console terkini |
| **Cerebras Developer (`gpt-oss-120b`)** | $0.35 / $0.75 | **$4.80 / bln** | **$23.96 / bln** | Throughput tertinggi (~3,000 tok/s) |
| **OpenAI Direct (`gpt-5-mini`)** | $0.25 / $2.00 | **$5.63 / bln** | **$27.00 / bln** | Output mahal karena reasoning; set `reasoning_effort: "low"` |
| **OpenAI Direct (`gpt-4.1-mini`)** | $0.40 / $1.60 | **$6.60 / bln** | **$32.40 / bln** | Kuat untuk editorial Indonesia |
| **Google Gemini (`gemini-2.5-flash`)** | $0.30 / $2.50 | **$6.90 / bln** | **$33.08 / bln** | Thinking tokens dihitung sebagai output ($2.50/1M) |

---

## 5. Technical Migration Notes for NewsBit

Migrasi dari `groq-sdk` ke `openai` SDK cukup terisolasi pada [backend/src/lib/ingest/groq.ts](file:///d:/Lenovo/Binus/AOL%20AI%20SEM%203%20JOSE/backend/src/lib/ingest/groq.ts) dan [backend/src/lib/chat/groq.ts](file:///d:/Lenovo/Binus/AOL%20AI%20SEM%203%20JOSE/backend/src/lib/chat/groq.ts) (ditambah `.env.example`, unit test, dan ADR baru). Hal teknis yang wajib diperhatikan:

1. **Abstraksi Env Config (`LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`):**
   - Instansiasi `new OpenAI({ apiKey, baseURL, maxRetries: 4 })` menggantikan `new Groq(...)`.
   - `openai` SDK secara bawaan menangani retry HTTP `429`/`5xx` dengan `retry-after`.

2. **Gotcha `reasoning_effort` pada Model Non-Reasoning:**
   - Saat ini `reasoning_effort: "low"` di-hardcode di [backend/src/lib/ingest/groq.ts](file:///d:/Lenovo/Binus/AOL%20AI%20SEM%203%20JOSE/backend/src/lib/ingest/groq.ts#L137) dan [backend/src/lib/chat/groq.ts](file:///d:/Lenovo/Binus/AOL%20AI%20SEM%203%20JOSE/backend/src/lib/chat/groq.ts#L176).
   - Model reasoning (`openai/gpt-oss-120b`, `gpt-5-mini`, `gpt-5-nano`, Gemini 2.5+) menerima parameter ini, tetapi model non-reasoning (`gpt-4.1-mini`, `gpt-4.1-nano`) dapat menolak request dengan `400 Bad Request`. Jadikan `LLM_REASONING_EFFORT` opsional via env (kirim hanya jika di-set).

3. **Streaming Usage Accounting (`chunk.x_groq?.usage` → `chunk.usage`):**
   - Di `backend/src/lib/chat/groq.ts`, ubah request streaming untuk menyertakan `stream_options: { include_usage: true }` (aman dikirim ke OpenAI, Gemini OpenAI-compat, Cerebras, Fireworks, Together; di OpenRouter parameter ini diabaikan secara aman karena `usage` selalu dikirim otomatis).
   - Baca `chunk.usage` (standar OpenAI pada chunk terakhir ber-`choices: []`), bukan `chunk.x_groq?.usage`.
   - **Gotcha Gemini OpenAI-compat:** Beberapa versi endpoint OpenAI-compat Gemini pernah mengirim `usage` di beberapa chunk sekaligus selama stream — selalu **overwrite** variabel `usage = chunk.usage` (seperti pola `if (chunk.usage) usage = chunk.usage;`), **jangan** dijumlahkan (`+=`) agar tidak double-counting.

4. **Strict `json_schema` Quirks per Provider:**
   - **OpenRouter:** Wajib sertakan `provider: { require_parameters: true }` (atau lewat konfigurasi extra body) agar request `json_schema` hanya dirutekan ke upstream yang mendukung `structured_outputs`.
   - **Gemini OpenAI-compat:** Mendukung `json_schema`, namun hanya untuk subset JSON Schema / OpenAPI yang didukung Gemini; skema NewsBit saat ini (`CLASSIFICATION_RESPONSE_SCHEMA` dan `TOPIC_SYNTHESIS_RESPONSE_SCHEMA`) datar dan sederhana (`object`, `array`, `string`, `enum`, `required`, `additionalProperties: false`) sehingga aman, tetapi tetap pertahankan validasi Zod di `synthesizer.ts`.
   - **DeepSeek:** Pada Chat Completions (`deepseek-chat`), hanya mendukung `json_object` (bukan `json_schema` strict); jika ingin memakai DeepSeek via Chat Completions, perlu fallback ke `json_object` + instruksi JSON eksplisit di prompt.

---

## 6. Primary Sources

- **Groq:**
  - Rate Limits: https://console.groq.com/docs/rate-limits
  - Status Page: https://groqstatus.com/
- **OpenRouter:**
  - Provider Selection & Routing: https://openrouter.ai/docs/guides/routing/provider-selection
  - Structured Outputs: https://openrouter.ai/docs/features/structured-outputs
  - Rate Limits & Credits: https://openrouter.ai/docs/api/reference/limits
  - Usage Accounting: https://openrouter.ai/docs/guides/best-practices/usage-accounting
- **Cerebras:**
  - Pricing: https://www.cerebras.ai/pricing
  - Rate Limits: https://inference-docs.cerebras.ai/support/rate-limits
  - Structured Outputs: https://inference-docs.cerebras.ai/capabilities/structured-outputs
- **Google Gemini Developer API:**
  - Pricing: https://ai.google.dev/gemini-api/docs/pricing
  - Rate Limits: https://ai.google.dev/gemini-api/docs/rate-limits
  - OpenAI Compatibility: https://ai.google.dev/gemini-api/docs/openai
  - Structured Outputs: https://ai.google.dev/gemini-api/docs/structured-output
- **OpenAI API:**
  - Pricing: https://openai.com/api/pricing/
  - Rate Limits: https://platform.openai.com/docs/guides/rate-limits
  - Structured Outputs: https://platform.openai.com/docs/guides/structured-outputs
- **DeepSeek API:**
  - Pricing: https://api-docs.deepseek.com/quick_start/pricing
  - JSON Output: https://api-docs.deepseek.com/guides/json_mode
  - Rate Limits: https://api-docs.deepseek.com/quick_start/rate_limit
- **Fireworks AI & Together AI:**
  - Fireworks Pricing: https://fireworks.ai/pricing
  - Together Pricing: https://www.together.ai/pricing
  - Together Structured Outputs: https://docs.together.ai/docs/json-mode
