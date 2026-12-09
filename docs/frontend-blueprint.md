# NewsBit — Frontend Low-Fidelity Blueprint & Component Map

> Dokumen acuan tim frontend untuk membangun UI di `frontend/src/app/` di atas fondasi API client (`frontend/src/lib/api/`) dan Supabase Auth (`frontend/src/lib/supabase.ts`).
>
> - Kosakata domain kanonis mengacu pada [GLOSSARY.md](../GLOSSARY.md) (`Digest`, `Story`, `SourceArticle`, `Topic`, `User`, `ChatThread`, `ChatMessage`, `DailyQuota`, `Bookmark`, `ReadingHistory`, `Storyline`).
> - Token visual (warna, tipografi, spacing, radius) mengacu pada [DESIGN.md](../DESIGN.md).
> - Kontrak backend *as-built* mengacu pada [docs/architecture.md](architecture.md).

---

## 1. Ringkasan & Keputusan Kunci

1. **Mobile-first responsif**: Kanvas dasar mobile `390 × 844 px` dengan `BottomNav` + bottom sheet `ChatThread`; pada layar desktop (`>= 1024px`) beradaptasi ke `TopNav`, lebar baca editorial terpusat, layout 2 kolom di `/stories/[id]` (konten `Story` di kiri, panel `ChatThread` sticky di kanan), dan grid 2 kolom di `/saved`.
2. **Guest-first + Google OAuth**: Pengunjung tanpa login dapat membaca `Digest`, detail `Story`, `Topic`, dan `Storyline`. Fitur `Bookmark`, `ReadingHistory`, preferensi `Topic`, dan `ChatThread` mewajibkan login Google OAuth melalui Supabase Auth.
3. **Navigasi 3 tab utama**: `Beranda` (`/`), `Tersimpan` (`/saved`), `Akun` (`/account`), ditambah rute `/search`, `/stories/[id]`, dan `/auth/callback`. Semua teks UI menggunakan Bahasa Indonesia; path rute menggunakan Bahasa Inggris.
4. **Selaras dengan backend *as-built***:
   - Fitur backend yang belum ada di mockup lama — **`Storyline`**, **`ReadingHistory`**, dan **arsip `Digest` lintas tanggal** — langsung masuk MVP.
   - Fitur di mockup lama yang tidak ada di backend — **`+ Topik` kustom** dan **pin `ChatMessage` / filter `Chat` di Tersimpan** — dihapus dari MVP.
   - **Search (`/search`)**: Menggunakan endpoint *as-built* `GET /api/v1/stories?q=...` via `searchStories` (lihat [Bagian 5.1](#51-endpoint-as-built-frontendsrclibapi--frontendsrclibsupabasets)).
   - **Bagikan**: Menggunakan Web Share API / salin URL `/stories/[id]` di browser tanpa endpoint backend.

---

## 2. Peta Rute & Shell Navigasi

| Rute App Router | Judul Layar | Akses | Navigasi Shell (Mobile / Desktop) | Fungsi Utama |
| --- | --- | --- | --- | --- |
| `/` | Beranda | Publik (`optionalAuth`) | `BottomNav` (`Beranda` aktif) / `TopNav` | `Digest` harian WIB, arsip tanggal, filter `Untuk Kamu` / `Semua` / 8 `Topic`, pintasan ke `/search`. |
| `/search` | Pencarian | Publik (`optionalAuth`) | Header kembali ke `/` / `TopNav` | Pencarian `Story` lintas `Digest` (`?q=&topic=`). |
| `/stories/[id]` | Detail `Story` | Publik (`optionalAuth`) | Top bar lokal (tanpa `BottomNav` di mobile) / `TopNav` | `summary`, `keyPoints`, `perspectiveComparison`, `sourceArticles`, `Storyline`, dan `ChatThread`. |
| `/saved` | Tersimpan | Login (guest lihat ajakan masuk) | `BottomNav` (`Tersimpan` aktif) / `TopNav` | Sub-tab `Disimpan` (`Bookmark`) & `Riwayat Baca` (`ReadingHistory`) lewat `?tab=bookmarks\|history`. |
| `/account` | Akun | Publik (guest lihat ajakan masuk) | `BottomNav` (`Akun` aktif) / `TopNav` | Profil `User`, meteran `DailyQuota`, preferensi 8 `Topic`, masuk/keluar akun. |
| `/login` | Masuk / Daftar | Publik (redirect ke `?next=` jika sudah masuk) | Header standalone (`NewsBit` + kembali ke Beranda) | Autentikasi Google OAuth, Email + Kata Sandi (`Masuk`/`Daftar`/`Lupa kata sandi`), dan Magic Link. |
| `/auth/reset-password` | Atur Ulang Kata Sandi | Sesi pemulihan Supabase | Header standalone | Form penetapan kata sandi baru setelah tautan pemulihan diverifikasi. |
| `/auth/callback` | Auth Callback | Publik | Header standalone (loading/error state) | Menangani redirect Google OAuth, konfirmasi email, Magic Link, dan pemulihan kata sandi Supabase ke `?next=` yang valid (same-origin relative path, default `/`). |

**Aturan validasi `next` di `/auth/callback`**: Hanya terima path relatif internal yang diawali `/` dan bukan `//` (mencegah *open redirect*); selain itu fallback ke `/`.

---

## 3. Wireframe Low-Fidelity (ASCII)

### 3.1 Beranda (`/`)

**Mobile (`< 1024px`)**

```text
+------------------------------------------+
| SENIN, 7 DESEMBER 2026                   |
| NewsBit                       [Cari ->]  |  <- Link ke /search
+------------------------------------------+
| [HARI INI] Diperbarui 12:00 WIB  [< Tgl >|  <- Badge HARI INI/ARSIP + stepper/picker
+------------------------------------------+
| (Untuk Kamu) (Semua) (Nasional) (Ekono.. |  <- TopicChipBar horizontal scroll
+------------------------------------------+
| +--------------------------------------+ |
| | NASIONAL                   [Bookmark]| |  <- StoryCard (variant="featured", item 0 page 1)
| | Headline Story Utama Dua Baris       | |     (Fraunces 700 24/32)
| | Ringkasan singkat 3-4 baris dari     | |     (summary, BUKAN keyPoints)
| | field summary di StoryCard...        | |
| | ------------------------------------ | |
| | Lanjutan · Update terbaru whatsNew.. | |  <- Tampil jika continuesFrom !== null
| | [CNN Indonesia] [ANTARA]   11:45 WIB | |
| +--------------------------------------+ |
|                                          |
| +--------------------------------------+ |
| | EKONOMI                    [Bookmark]| |  <- StoryCard (variant="default")
| | Headline Story Kedua Lebih Ringkas   | |     (Fraunces 700 19/26)
| | Ringkasan singkat 2-3 baris...       | |
| | [Detik] [ANTARA]           11:30 WIB | |
| +--------------------------------------+ |
|                                          |
| [         Muat lebih banyak            ] |  <- LoadMoreButton (page + 1)
+------------------------------------------+
|  [Beranda*]   [Tersimpan]     [Akun]     |  <- BottomNav (3 tab)
+------------------------------------------+
```

**Desktop (`>= 1024px`)**: `BottomNav` diganti `TopNav` (`NewsBit` di kiri; tab `Beranda`, `Tersimpan`, `Akun` + tombol `Cari` di kanan). Daftar `StoryCard` berada di kontainer editorial terpusat (`max-w-3xl`, 1 kolom agar panjang baris 60–75 karakter terjaga), dengan `featured` card di atas dan `default` card di bawah.

---

### 3.2 Pencarian (`/search`)

```text
+------------------------------------------+
| [<-]  [ Cari berita lintas hari...   (x)]|  <- SearchInput (sinkron ke ?q=)
+------------------------------------------+
| (Semua) (Nasional) (Ekonomi) (Teknologi) |  <- TopicChipBar (sinkron ke ?topic=)
+------------------------------------------+
| Menampilkan 12 hasil untuk "pajak"       |
|                                          |
| +--------------------------------------+ |
| | EKONOMI · 6 DES 2026       [Bookmark]| |  <- StoryCard (variant="default", tampilkan digestDate)
| | Judul Story Hasil Pencarian          | |
| | Ringkasan singkat 2-3 baris...       | |
| | [CNN Indonesia] [Detik]    18:00 WIB | |
| +--------------------------------------+ |
|                                          |
| [         Muat lebih banyak            ] |
+------------------------------------------+
```

- **State awal (`q` kosong)**: Tampilkan prompt singkat *"Ketik kata kunci judul atau ringkasan berita"* + pintasan topik untuk menjelajah di `/`.
- **State kosong**: *"Tidak ada berita yang cocok untuk '<query>'"* + tombol *"Reset filter"* jika `topic` aktif.

---

### 3.3 Detail `Story` (`/stories/[id]`)

**Mobile (`< 1024px`)** — `BottomNav` disembunyikan; diganti tombol melayang `Tanya AI agent`.

```text
+------------------------------------------+
| [<- Kembali]       [Simpan] [Bagikan]    |  <- StoryTopBar (Bookmark + Web Share/Copy URL)
+------------------------------------------+
| NASIONAL · 7 DES 2026 · 12:00 WIB        |
| 3 sumber                                 |
|                                          |
| Headline Story Lengkap Maksimal Tiga     |  <- Fraunces 700 28/36
| Baris Rata Kiri                          |
|                                          |
| +--------------------------------------+ |
| | APA YANG BARU                        | |  <- WhatsNewBox (tampil jika whatsNew !== null)
| | Poin perkembangan terbaru dibanding  | |
| | cerita hari sebelumnya.              | |
| +--------------------------------------+ |
|                                          |
| Ringkasan singkat paragraf pembuka       |  <- StorySummary (story.summary)
| untuk konteks cepat.                     |
|                                          |
| Poin Inti                                |  <- KeyPointsList (story.keyPoints)
| • Poin pertama dengan titik terakota     |
| • Poin kedua yang ringkas                |
| • Poin ketiga                            |
|                                          |
| Perbandingan Sumber                      |  <- PerspectiveSection (perspectiveComparison)
| +--------------------------------------+ |
| | [CNN Indonesia]                      | |
| | Fokus pada dampak kebijakan fiskal.  | |
| +--------------------------------------+ |
| | [ANTARA]                             | |
| | Menekankan pernyataan resmi kementri.| |
| +--------------------------------------+ |
|                                          |
| Sumber Asli                              |  <- SourceArticleList (sourceArticles)
| +--------------------------------------+ |
| | [CNN Indonesia]            10:15 WIB | |
| | Judul asli artikel eksternal ->      | |  <- Link eksternal (target=_blank rel=noopener)
| +--------------------------------------+ |
| | [Detik] · Cuplikan         09:40 WIB | |  <- Badge "Cuplikan" jika isExcerptOnly: true
| | Judul asli artikel eksternal ->      | |
| +--------------------------------------+ |
|                                          |
| Linimasa Cerita                          |  <- StorylineTimeline (jika previousStory || nextStory)
| [<- Sebelumnya]          [Berikutnya ->] |  <- Quick prev/next StoryLinkRef
|  o 5 Des · Awal mula kebijakan           |  <- Sudah dibaca (jika isRead)
|  ● 7 Des · Story saat ini (Aktif)        |  <- isCurrent: true + whatsNew
|  o 8 Des · Perkembangan lanjutan         |
|                                          |
|          (spacer bawah 80px)             |
+------------------------------------------+
| [   (ikon) Tanya AI agent              ] |  <- Floating CTA -> buka ChatSheet
+------------------------------------------+
```

**Desktop (`>= 1024px`)** — Layout 2 kolom (`grid-cols-[minmax(0,1fr)_380px]`):

```text
+-----------------------------------------------------------------------+
| TopNav: NewsBit                    Beranda | Tersimpan | Akun | Cari  |
+-----------------------------------------------------------------------+
| [<- Kembali]                                      [Simpan] [Bagikan]  |
+-----------------------------------+-----------------------------------+
| Kiri (scrollable Story content)   | Kanan (sticky ChatPanel)          |
| - Tag, Headline, Meta             | +-------------------------------+ |
| - Apa yang Baru (kondisional)     | | Tanya AI agent     Sisa 8/10  | |
| - Ringkasan & Poin Inti           | | ----------------------------- | |
| - Perbandingan Sumber             | | [Bubble Assistant / User]     | |
| - Daftar SourceArticle            | | [Chip Kutipan Sumber]         | |
| - Linimasa Cerita (Storyline)     | | ----------------------------- | |
|                                   | | [Tanya soal berita ini..] [>] | |
|                                   | +-------------------------------+ |
+-----------------------------------+-----------------------------------+
```

---

### 3.4 Panel AI `ChatThread` (Semua State)

Digunakan di `ChatSheet` (mobile bottom sheet ~75% tinggi layar) dan `ChatPanel` (desktop sticky sidebar):

1. **Guest (belum login)**:
   ```text
   +------------------------------------------+
   | Tanya AI agent                       [x] |
   +------------------------------------------+
   | AI agent hanya menjawab berdasarkan      |
   | sumber berita resmi di cerita ini.       |
   |                                          |
   | [   Masuk dengan Google untuk bertanya ] |
   +------------------------------------------+
   ```
2. **Thread kosong (`threadId === null`)**:
   - Header: `Tanya AI agent` + meta `Sisa X/Y pertanyaan hari ini`.
   - Body: 2–3 tombol *starter prompt* lokal (mis. *"Apa dampak utamanya?"*, *"Apa perbedaan sudut pandang antar sumber?"*) yang langsung mengisi/mengirim pertanyaan.
3. **Streaming SSE aktif (`streamChatMessage`)**:
   - Bubble user di kanan (`ink` bg, `card` text).
   - Bubble assistant di kiri (`bubble-agent` bg, `line` border) terisi bertahap setiap event `delta`.
   - Tombol kirim berubah menjadi tombol **`Hentikan`** (`AbortController.abort()`).
   - Setelah event `sources`, tampilkan chip kutipan tautan (`citations`) di bawah bubble assistant.
   - Setelah event `message_end`, perbarui sisa `DailyQuota` di header.
4. **Stream `error` (gagal di tengah)**:
   - Tampilkan pesan error inline di bawah pesan terakhir dengan keterangan *"Gagal menghasilkan jawaban. Kuota pertanyaanmu telah dikembalikan."* + tombol coba kirim ulang.
5. **Kuota habis (`429 RATE_LIMITED`)**:
   - Nonaktifkan input dan tombol kirim; tampilkan banner *"Kuota pertanyaan harian habis. Reset pukul 00:00 WIB."* (memakai `resetsAt` dari `Quota` atau `err.details.resetsAt`).

---

### 3.5 Tersimpan (`/saved`)

```text
+------------------------------------------+
| Tersimpan                                |
| [ Disimpan ]  [ Riwayat Baca ]           |  <- Sub-tab (?tab=bookmarks | ?tab=history)
+------------------------------------------+
| (Semua) (Nasional) (Ekonomi) ...         |  <- Jika tab=bookmarks: TopicChipBar
|   (atau: [Pilih Tanggal WIB v] [Reset])  |  <- Jika tab=history: date filter WIB
+------------------------------------------+
| +--------------------------------------+ |  <- StoryCard (variant="compact")
| | NASIONAL · 7 DES 2026      [Bookmark]| |     Mobile: 1 kolom
| | Judul Story Tersimpan / Dibaca       | |     Desktop: grid 2 kolom
| | [CNN Indonesia]  Disimpan 13:10 WIB  | |     (atau "Dibaca 13:10 WIB" di history)
| +--------------------------------------+ |
|                                          |
| [         Muat lebih banyak            ] |
+------------------------------------------+
|  [Beranda]    [Tersimpan*]    [Akun]     |
+------------------------------------------+
```

- **Tamu (belum login)**: Tampilkan kartu ajakan masuk *"Simpan berita penting dan pantau riwayat bacamu"* + tombol `Masuk dengan Google`.

---

### 3.6 Akun (`/account`)

- **Tamu (belum login)**:
  ```text
  +------------------------------------------+
  | Akun                                     |
  +------------------------------------------+
  | +--------------------------------------+ |
  | | Masuk ke NewsBit                     | |
  | | • Personalisasi 8 topik pilihan      | |
  | | • Simpan berita & riwayat baca       | |
  | | • Tanya jawab AI agent bersumber     | |
  | |                                      | |
  | | [     Masuk dengan Google          ] | |
  | +--------------------------------------+ |
  +------------------------------------------+
  |  [Beranda]    [Tersimpan]     [Akun*]    |
  +------------------------------------------+
  ```
- **Sudah login (`GET /users/me`)**:
  ```text
  +------------------------------------------+
  | Akun                                     |
  +------------------------------------------+
  | [Display Name]                           |
  | email@contoh.com                         |
  +------------------------------------------+
  | KUOTA AI AGENT HARIAN                    |  <- QuotaCard
  | 2 / 10 terpakai · Sisa 8 pertanyaan      |
  | Reset otomatis pukul 00:00 WIB           |
  +------------------------------------------+
  | PREFERENSI TOPIK                         |  <- TopicPreferencesForm
  | Pilih topik untuk filter "Untuk Kamu":   |
  | [x] Nasional      [ ] Olahraga           |
  | [x] Ekonomi       [ ] Hiburan            |
  | [ ] Teknologi     [ ] Gaya Hidup         |
  | [ ] Internasional [ ] Otomotif           |
  | [          Simpan Preferensi           ] |  <- PATCH /users/me/topics
  +------------------------------------------+
  | [               Keluar                 ] |  <- supabase.auth.signOut()
  +------------------------------------------+
  |  [Beranda]    [Tersimpan]     [Akun*]    |
  +------------------------------------------+
  ```

---

## 4. Katalog Komponen React (`frontend/src/components/`)

| Kelompok | Nama Komponen | Props / Varian Utama | Dipakai di Layar |
| --- | --- | --- | --- |
| `shell` | `AppShell` | `hideBottomNav?: boolean`, `children` | Semua halaman kecuali `/auth/callback` |
| `shell` | `BottomNav` | `activeTab: "home" \| "saved" \| "account"` | Mobile `< 1024px` (`/`, `/saved`, `/account`) |
| `shell` | `TopNav` | `activeTab` | Desktop `>= 1024px` |
| `digest` | `DigestStatusBar` | `digestDate: string \| null`, `updatedAt: string \| null`, `isToday: boolean`, `onDateChange` | `/` |
| `digest` | `TopicChipBar` | `topics: Topic[]`, `selected: "for-you" \| "all" \| TopicSlug`, `showForYou?: boolean`, `onSelect` | `/` (`showForYou`), `/search`, `/saved` |
| `digest` | `StoryCard` | `story: StoryCard`, `variant: "featured" \| "default" \| "compact"`, `timestampLabel?: string`, `onToggleBookmark` | `/`, `/search`, `/saved` |
| `digest` | `SourceChip` | `name: string` | `StoryCard`, `PerspectiveSection`, `SourceArticleList`, `ChatMessageBubble` |
| `digest` | `BookmarkButton` | `isBookmarked: boolean`, `pending?: boolean`, `onClick` | `StoryCard`, `StoryTopBar` |
| `digest` | `LoadMoreButton` | `hasMore: boolean`, `loading: boolean`, `onClick` | `/`, `/search`, `/saved` |
| `story` | `StoryTopBar` | `backHref`, `isBookmarked`, `onToggleBookmark`, `onShare` | `/stories/[id]` |
| `story` | `WhatsNewBox` | `whatsNew: string` | `/stories/[id]` |
| `story` | `KeyPointsList` | `keyPoints: string[]` | `/stories/[id]` |
| `story` | `PerspectiveSection` | `items: PerspectiveComparison[]` | `/stories/[id]` |
| `story` | `SourceArticleList` | `articles: SourceArticle[]` | `/stories/[id]` |
| `story` | `StorylineTimeline` | `entries: StorylineEntry[]`, `previousStory: StoryLinkRef \| null`, `nextStory: StoryLinkRef \| null` | `/stories/[id]` |
| `chat` | `ChatPanel` / `ChatSheet` | `storyId: string`, `isOpen`, `onClose` (sheet), `isAuthenticated` | `/stories/[id]` |
| `chat` | `ChatMessageBubble` | `message: ChatMessage` | `ChatPanel` / `ChatSheet` |
| `chat` | `QuotaBadge` | `quota: Quota` | `ChatPanel`, `ChatSheet`, `Account` |
| `saved` | `SavedTabs` | `activeTab: "bookmarks" \| "history"`, `onChange` | `/saved` |
| `saved` | `HistoryDateFilter` | `date?: string`, `onChange` | `/saved?tab=history` |
| `account` | `TopicPreferencesForm` | `allTopics: Topic[]`, `selectedSlugs: TopicSlug[]`, `onSave` | `/account` |
| `feedback` | `LoginPromptDialog` | `open`, `reason`, `nextPath`, `onClose` | Global saat tamu klik `Bookmark` / `Untuk Kamu` |
| `feedback` | `SkeletonCard` / `ErrorBanner` / `EmptyState` | `onRetry?`, `actionLabel?`, `onAction?` | Semua layar |

---

## 5. Mapping API Client & Kontrak Data

### 5.1 Endpoint *As-Built* (`frontend/src/lib/api/` & `frontend/src/lib/supabase.ts`)

| Layar / Aksi | Fungsi Client | Endpoint Backend | Auth |
| --- | --- | --- | --- |
| Daftar 8 `Topic` kanonis | `getTopics()` | `GET /api/v1/topics` | Publik |
| Daftar `Story` harian / arsip | `getDigest({ date, topic, personalized, page, limit }, token)` | `GET /api/v1/digest` | `optionalAuth` |
| Daftar tanggal arsip `Digest` | `getDigestDates({ limit })` | `GET /api/v1/digest/dates` | `optionalAuth` |
| Pencarian `Story` lintas `Digest` | `searchStories({ q, topic, page, limit }, token)` | `GET /api/v1/stories` | `optionalAuth` |
| Detail `Story` (+ catat `ReadingHistory`) | `getStory(storyId, token)` | `GET /api/v1/stories/:id` | `optionalAuth` |
| Linimasa `Storyline` | `getStoryTimeline(storyId, token)` | `GET /api/v1/stories/:id/timeline` | `optionalAuth` |
| Profil `User`, `Topic`, `DailyQuota` | `getMe(token)` | `GET /api/v1/users/me` | Wajib login |
| Simpan preferensi `Topic` | `updateMyTopics(topicSlugs, token)` | `PATCH /api/v1/users/me/topics` | Wajib login |
| Muat riwayat `ChatThread` & `DailyQuota` | `getChatThread(storyId, token)` | `GET /api/v1/stories/:id/chat` | Wajib login |
| Kirim pertanyaan & stream SSE | `streamChatMessage(storyId, content, token, signal)` | `POST /api/v1/stories/:id/chat/messages` | Wajib login |
| Daftar `Bookmark` | `getBookmarks({ topic, page, limit }, token)` | `GET /api/v1/bookmarks` | Wajib login |
| Tambah / hapus `Bookmark` | `addBookmark(storyId, token)` / `removeBookmark(storyId, token)` | `POST` / `DELETE /api/v1/bookmarks/:storyId` | Wajib login |
| Daftar `ReadingHistory` | `getHistory({ date, page, limit }, token)` | `GET /api/v1/history` | Wajib login |
| Login / ambil token / logout | `getSupabase().auth.signInWithOAuth({ provider: "google", ... })`, `getAccessToken()`, `signOut()` | Supabase Auth | Client |

**Catatan kontrak**:
- Semua timestamp (`updatedAt`, `createdAt`, `publishedAt`, `bookmarkedAt`, `lastReadAt`, `resetsAt`) berformat ISO 8601 UTC; format ke zona waktu `Asia/Jakarta` (WIB) hanya saat render UI.
- Jika `ApiError` mengembalikan `code === "TOKEN_EXPIRED"` atau `"UNAUTHORIZED"`, segarkan sesi Supabase atau arahkan ulang ke dialog masuk.
- `GET /api/v1/stories` (`searchStories`) mewajibkan `q` sepanjang `2–100` karakter setelah trim, menggunakan hybrid FTS (`'indonesian'`) + per-token `ILIKE` pada `Story.title` dan `Story.summary`, mengurutkan hasil berdasarkan relevansi (`title` > `summary`, tie-break `digestDate DESC, updatedAt DESC`), membatasi `limit` maksimal `30`, dan tidak mencatat `ReadingHistory`.

---

## 6. Matriks Edge Case & State Sistem

| Kondisi / Skenario | Perilaku UI yang Diharapkan |
| --- | --- |
| **Loading awal** (`/` , `/stories/[id]`, `/saved`, `/search`) | Tampilkan `SkeletonCard` / skeleton paragraf dengan warna `line` (`#E3DAC8`). |
| **Galat jaringan / 5xx** | Tampilkan `ErrorBanner` singkat Bahasa Indonesia + tombol **`Coba lagi`** yang memanggil ulang fetch. |
| **`Digest` tanggal tertentu kosong** (`items.length === 0`) | Tampilkan `EmptyState`: *"Belum ada rangkuman untuk tanggal ini"* + tombol *"Kembali ke hari ini"*. |
| **Tamu klik `Untuk Kamu` atau `Bookmark`** | Jangan redirect mendadak; buka `LoginPromptDialog` dengan tombol *"Masuk dengan Google"* (`next` = URL saat ini). |
| **`User` login dengan 0 `Topic` tersimpan klik `Untuk Kamu`** | Tampilkan banner info singkat *"Kamu belum memilih topik minat"* + tombol *"Atur Topik"* menuju `/account`. |
| **Optimistic `Bookmark` gagal** | Kembalikan status ikon `Bookmark` ke kondisi semula (*rollback*) dan tampilkan pesan galat singkat. |
| **`Story` tidak punya `Storyline`** (`previousStory === null && nextStory === null`) | Sembunyikan bagian `WhatsNewBox` dan `StorylineTimeline` seluruhnya (tidak tampil kosong). |
| **`SourceArticle` memiliki `isExcerptOnly: true`** | Tampilkan label meta `Cuplikan` di samping nama sumber agar pembaca tahu teks asli tidak penuh. |
| **User membatalkan stream SSE (`Hentikan`)** | Panggil `AbortController.abort()`, tutup stream, hentikan indikator mengetik. |
| **Event `error` saat stream SSE** | Tampilkan pesan error inline + keterangan kuota dikembalikan (*refunded*); jangan simpan pesan gantung. |
| **`429 RATE_LIMITED` saat kirim chat** | Nonaktifkan input chat dan tampilkan waktu reset (`00:00 WIB` dari `details.resetsAt`). |

---

## 7. Urutan Implementasi yang Disarankan

1. **Fase 1 — Shell, Token CSS, & Auth**: Pasang Google Fonts (`Fraunces`, `IBM Plex Sans`, `IBM Plex Mono`) dan CSS variables di `globals.css`, bangun `AppShell` (`BottomNav` + `TopNav`), `LoginPromptDialog`, dan `/auth/callback`.
2. **Fase 2 — Jalur Baca Utama (`/` & `/stories/[id]`)**: Bangun `DigestStatusBar`, `TopicChipBar`, `StoryCard` (`featured` & `default`), `LoadMoreButton`, lalu seluruh blok konten `/stories/[id]` termasuk `StorylineTimeline`.
3. **Fase 3 — AI `ChatThread`**: Bangun `ChatSheet` (mobile) & `ChatPanel` (desktop) dengan seluruh state (guest, starter prompt, SSE `streamChatMessage`, abort, `citations`, error refund, `429 RATE_LIMITED`).
4. **Fase 4 — `/saved`, `/account`, & `/search`**: Bangun halaman `Bookmark` + `ReadingHistory`, halaman profil `User` + `DailyQuota` + `TopicPreferencesForm`, serta `/search` menggunakan `searchStories` (`GET /api/v1/stories`).
