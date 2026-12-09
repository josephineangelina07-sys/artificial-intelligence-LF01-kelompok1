# NewsBit Frontend

Next.js 16 (App Router) + React 19 + TypeScript + Tailwind CSS 4. Belum ada komponen UI sama sekali, semua halaman dan komponen silakan dibangun tim frontend. Yang sudah disiapkan hanya fondasi: konfigurasi, proxy ke backend, klien API bertipe, dan klien Supabase untuk login.

> Next.js versi ini punya perubahan besar dibanding versi lama. Sebelum menulis kode, cek panduan di `node_modules/next/dist/docs/` (lihat juga `AGENTS.md` di folder ini).

## Menjalankan

```bash
cd frontend
npm install
cp .env.example .env.local   # isi NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_ANON_KEY
npm run dev                  # http://localhost:3005
```

Backend harus jalan juga di `http://localhost:3006` (lihat README di root repo). Semua request ke `/api/*` dari browser otomatis diteruskan ke backend lewat `rewrites` di `next.config.ts`, jadi tidak perlu urusan CORS. Kalau backend di alamat lain, ganti `BACKEND_URL` di `.env.local`.

| Script              | Fungsi                                                  |
| ------------------- | ------------------------------------------------------- |
| `npm run dev`       | Server development di port 3005                         |
| `npm run build`     | Build produksi                                          |
| `npm run start`     | Menjalankan hasil build di port 3005                    |
| `npm run lint`      | ESLint (aturan Next.js)                                 |
| `npm run typecheck` | Cek tipe TypeScript                                     |
| `npm run format`    | Rapikan kode dengan Prettier                            |
| `npm run check`     | Lint + typecheck + build (sama dengan yang dicek di CI) |

## Struktur

```
src/
  app/              Halaman (App Router). layout.tsx dan page.tsx masih placeholder.
  lib/
    api/            Klien API backend yang sudah bertipe
      types.ts      Tipe respons: StoryCard, StoryDetail, Quota, ChatMessage, dll.
      endpoints.ts  Satu fungsi per endpoint (getDigest, getStory, addBookmark, ...)
      chatStream.ts streamChatMessage: membaca jawaban AI (SSE) per potongan
      client.ts     apiRequest + ApiError (membuka envelope { success, data, error })
    supabase.ts     getSupabase() dan getAccessToken() untuk login
```

## Memakai klien API

```ts
import { addBookmark, ApiError, getDigest, getStory } from "@/lib/api";
import { getAccessToken } from "@/lib/supabase";

const digest = await getDigest({ topic: "ekonomi", page: 1 });

// Endpoint yang butuh login: kirim access token Supabase.
const token = await getAccessToken();
const story = await getStory(id, token); // isBookmarked terisi + riwayat baca tercatat

try {
  await addBookmark(id, token);
} catch (err) {
  if (err instanceof ApiError && err.code === "UNAUTHORIZED") {
    // arahkan ke halaman Masuk
  }
}
```

Chat dengan AI agent dikirim sebagai stream:

```ts
import { streamChatMessage, ApiError } from "@/lib/api";

let answer = "";
try {
  for await (const evt of streamChatMessage(storyId, pertanyaan, token)) {
    if (evt.event === "delta") answer += evt.data.text; // tampilkan bertahap
    if (evt.event === "sources") setSources(evt.data.citations);
    if (evt.event === "message_end") setQuota(evt.data.quota);
    if (evt.event === "error") showError(evt.data.message);
  }
} catch (err) {
  // 429 RATE_LIMITED: kuota harian habis, lihat err.details.resetsAt
}
```

Catatan kontrak API:

- Semua waktu dari API dalam UTC (ISO 8601). Ubah ke WIB (`Asia/Jakarta`) saat ditampilkan.
- Parameter `date` memakai format `YYYY-MM-DD` dalam WIB.
- `limit` paginasi maksimal 30.

Daftar lengkap endpoint *as-built* ada di [docs/architecture.md](../docs/architecture.md#api-surface-14-endpoints) (dengan tipe lengkap di `src/lib/api/`).

## Desain

- Design token (warna, tipografi Newsreader, dll.) ada di `DESIGN.md` di root repo.
- Mockup Google Stitch ada di `stitch_newsbit.zip`.
- Halaman yang perlu dibuat dan pembagian tugas: `docs/newsbit-project-doc.md`.
