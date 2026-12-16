# DESIGN.md — NewsBit

Design system untuk NewsBit, aplikasi rangkuman berita harian dengan AI agent.
Dipakai sebagai acuan Google Stitch dan tim frontend (Next.js App Router + React).

## 1. Overview

- **Produk**: NewsBit, rangkuman berita hari ini dari beberapa sumber, ditambah AI agent untuk tanya jawab.
- **Platform**: Mobile-first responsif. Kanvas dasar mobile 390 × 844 px (`BottomNav` + bottom sheet), beradaptasi di desktop (`>= 1024px`) ke `TopNav`, lebar baca editorial terpusat, dan layout 2 kolom di Detail `Story`. Semua teks UI dalam Bahasa Indonesia.
- **Karakter**: Clean, tenang, editorial. Seperti membaca koran berkualitas dengan nuansa vintage yang hangat, tetapi tetap modern, padat, dan visual sebagai AI News Aggregator.
- **Bukan**: retro, neo-brutalist, atau dekoratif. Tidak ada border tebal, bayangan keras, gradien mencolok, atau emoji. Foto berita asli dari penerbit dipakai untuk mempercepat pemindaian topik.
- **Prinsip**:
  1. Satu kartu (`StoryCard`) berisi satu `Story`: tag `Topic`, judul, `summary` ringkas (maks. 3–4 baris), strip `Lanjutan` (`whatsNew`) bila bagian dari `Storyline`, sumber, dan jam. **Editorial Brief** (`highlights` + `whyItMatters` opsional) tampil di Detail `Story` dalam format narasi ringkas tanpa bullet kaku. Tanpa paragraf panjang di kartu.
  2. Warna tidak jadi satu-satunya penanda. Status dan sumber selalu disertai teks atau ikon.
  3. Satu aksen warna saja (terakota) agar tampilan tetap tenang.
  4. Teks rata kiri.

## 2. Colors

| Token          | Hex                  | Dipakai untuk                                               |
| -------------- | -------------------- | ----------------------------------------------------------- |
| `paper`        | `#F5F0E6`            | Latar halaman (warna kertas koran)                          |
| `card`         | `#FBF8F1`            | Kartu berita, bottom sheet, bottom nav                      |
| `ink`          | `#2A2420`            | Judul, isi, chip aktif, bubble user                         |
| `ink-soft`     | `#6B6055`            | Timestamp, keterangan, tab tidak aktif                      |
| `accent`       | `#A8452B`            | Tombol utama, tab aktif, ikon bookmark, tag kategori, titik poin |
| `source-text`  | `#3F5B3B`            | Teks chip sumber                                            |
| `source-bg`    | `#EAEEDF`            | Latar chip sumber                                           |
| `line`         | `#E3DAC8`            | Border kartu 1 px, divider, garis nav                       |
| `line-strong`  | `#D9CEB8`            | Border chip dan input                                       |
| `bubble-agent` | `#F0E9DA`            | Bubble jawaban AI agent                                     |
| `scrim`        | `rgba(42,36,32,.45)` | Overlay di belakang bottom sheet                            |

Aturan pakai:

- Teks di atas `accent` selalu putih (`#FFFFFF`).
- Target kontras semua teks: WCAG AA (minimal 4,5:1). Cek ulang bila warna diubah.
- Jangan menambah warna aksen kedua. Hijau hanya untuk chip sumber.

## 3. Typography

Semua font gratis dari Google Fonts (lisensi OFL).

| Peran              | Font          | Berat    | Fallback                |
| ------------------ | ------------- | -------- | ----------------------- |
| Judul              | Fraunces      | 600, 700 | Georgia, serif          |
| Isi, tombol, chat  | IBM Plex Sans | 400, 600 | system-ui, sans-serif   |
| Metadata, tag, jam | IBM Plex Mono | 400, 500 | ui-monospace, monospace |

| Gaya                 | Font                  | Ukuran / tinggi baris                       | Dipakai untuk                                                 |
| -------------------- | --------------------- | ------------------------------------------- | ------------------------------------------------------------- |
| Display              | Fraunces 700          | 32 / 40                                     | Judul layar (NewsBit, Tersimpan)                              |
| Headline besar       | Fraunces 700          | 28 / 36                                     | Judul di Detail Berita                                        |
| Headline kartu utama | Fraunces 700          | 24 / 32                                     | Kartu berita utama                                            |
| Headline kartu       | Fraunces 700          | 19 / 26                                     | Kartu berita biasa                                            |
| Heading              | Fraunces 600          | 20 / 28                                     | Judul bagian (Poin inti, Perbandingan sumber, Tanya AI agent) |
| Judul kartu grid     | Fraunces 600          | 16 / 22                                     | Kartu di Tersimpan                                            |
| Body                 | IBM Plex Sans 400     | 15–16 / 23–26                               | Poin inti, chat                                               |
| Body kecil           | IBM Plex Sans 400     | 14 / 22                                     | Gist sumber                                                   |
| Tombol, chip         | IBM Plex Sans 600     | 14–15                                       | Tombol dan chip                                               |
| Meta                 | IBM Plex Mono 400/500 | 11–12, huruf kapital, letter-spacing 0,06em | Tag kategori, jam, nama sumber, tanggal                       |

Aturan:

- Huruf kapital dan letter-spacing hanya untuk gaya Meta.
- Satu headline per kartu.
- Ukuran isi tidak di bawah 14 px.

## 4. Layout, Spacing, Shape, Elevation

- **Margin layar**: 20 px kiri dan kanan (22 px di Detail Berita).
- **Jarak antar kartu**: 14 px. Jarak dalam kartu: 12 px. Padding kartu: 18 px (featured), 14 px (grid).
- **Radius**: kartu 14 px, bubble chat 16 px, bottom sheet 22 px (atas), chip dan input pill penuh.
- **Border**: 1 px `line`. Tidak ada border tebal.
- **Elevation**: bayangan tipis `--shadow-card` (`0 1px 2px rgba(60,45,25,.07)`) diterapkan konsisten pada semua kartu (`StoryCard` dan `MobileStoryDeck`), dengan peningkatan halus `--shadow-card-hover` dan border `line-strong` saat hover. Tombol utama boleh bayangan lembut `0 6px 16px rgba(120,50,25,.25)`. Tidak ada bayangan keras.
- **Ikon**: garis tipis, stroke 1,7 px, ukuran 20 px, ujung bulat.
- **Touch target**: minimal 44 × 44 px (chip 40 px masih boleh karena berjarak 8 px).
- **Gambar**: Foto berita asli dari sumber penerbit (`imageUrl` dari RSS/`og:image`) ditampilkan di kartu dengan rasio aspek tetap (`16:9` / `16:10` / thumbnail kompak) dan `referrerPolicy="no-referrer"`. Bila gambar tidak tersedia atau gagal dimuat, tampilkan pelat topik editorial (`StoryThumbnail`) tanpa ikon broken-image.

## 5. Components

### Kartu berita (`StoryCard`) & Dek Geser Mobile (`MobileStoryDeck`)

Latar `card`, border `line`, radius 14 px, elevasi `--shadow-card` (hover: `--shadow-card-hover`, border `line-strong`, transisi *motion-safe*, serta `focus-within:ring-2 focus-within:ring-accent`). Tersedia dalam varian:
- `lead` (kartu utama Bento desktop `lg:col-span-6 xl:col-span-7`, foto `16:9` + tombol bookmark `44×44px`, meta atas satu baris `Topic` + jumlah sumber bila >= 2, judul 24/31, ringkasan 2 baris `text-ink/85`, strip inline `Lanjutan` (`whatsNew`) bila ada, chip sumber, jam, dan tautan sekunder `Tanya AI` ke `/stories/[id]?chat=1`).
- `brief` (3 kartu padat horizontal di Bento kanan desktop `lg:col-span-6 xl:col-span-5` & daftar lanjutan mobile: thumbnail kiri, tag topik, bookmark `44×44px`, judul hingga 3 baris, ringkasan 1 baris di desktop atau strip `Lanjutan` bila ada, sumber & jam).
- `grid` (kartu foto 3 kolom desktop di bawah Bento: foto `16:10`, meta atas `Topic` + jumlah sumber, judul hingga 3 baris, ringkasan hingga 3 baris `text-ink/85`, strip inline `Lanjutan` (`whatsNew`) bila ada, chip sumber, jam, dan tautan sekunder `Tanya AI` ke `/stories/[id]?chat=1`).
- `featured`, `default`, `compact` (dengan thumbnail opsional di kanan untuk Pencarian dan Tersimpan).

Lencana verdict `FactCheck` (`VerdictBadgeLink`): bila `factCheckVerdict` ada, pill ringkas (IBM Plex Sans 600 11,5 px, tinggi 24 px yang sekaligus menjadi area sentuh (WCAG 2.5.8), ikon + label seperti `Menyesatkan`, nada warna verdict yang sama dengan bagian Cek Fakta) tampil di barisnya sendiri tepat di bawah judul pada semua varian dan `MobileStoryDeck`, bukan di baris meta (yang berbagi lebar dengan bookmark), lalu menaut ke `/stories/[id]#cek-fakta`. Kartu tanpa `FactCheck` selesai tidak menampilkan apa pun, jadi tata letaknya tidak berubah.

Di layar mobile (`< 1024px`), 6 berita teratas di Beranda tampil sebagai `MobileStoryDeck`: dek kartu horizontal *snap-scroll* yang memperlihatkan tepi kartu berikutnya, lengkap dengan foto `16:10`, bookmark `44×44px`, ringkasan 3 baris, strip inline `Lanjutan` (`whatsNew`), chip sumber, jam, serta tautan sekunder `Tanya AI` (`?chat=1`). Bilah kontrol bawah menampilkan indikator progres visual non-interaktif (pill), satu penghitung `1 / N` (`aria-live="polite"` untuk pembaca layar), dan tombol `<` `>` berukuran `44×44px` dengan pelacakan slide aktif berbasis `IntersectionObserver`.

### Chip topik (`TopicChipBar`)

Pill, tinggi 40 px, border `line-strong`, teks IBM Plex Sans 600 14 px.
Aktif: latar `ink`, teks `card`. Di Beranda urutannya: `Untuk Kamu`, `Semua`, lalu 8 `Topic` kanonis (`nasional`, `ekonomi`, `teknologi`, `internasional`, `olahraga`, `hiburan`, `gaya-hidup`, `otomotif`). Baris chip bisa digeser horizontal; di desktop (`singleRowDesktop`), saat chip melampaui lebar kontainer, tampil isyarat gulir horizontal (*edge fade* `from-paper` + tombol `<` / `>`).

### Chip sumber

IBM Plex Mono 11 px, teks `source-text`, latar `source-bg`, radius 6 px, padding 4 × 8 px.

### Pemilih arsip tanggal (`DigestDatePicker`)

Tombol pill ringkas (`Hari ini` atau tanggal singkat seperti `8 Des` saat mode arsip) dengan ikon kalender dan popover editorial (`--card`, border `--line-strong`, daftar tanggal edisi `Digest`, aksi `Ke hari ini`, serta catatan `Diperbarui HH:mm WIB` di kaki popover). Di desktop menyatu di ujung kanan baris `TopicChipBar`; di mobile berada di baris header atas bersama logo `NewsBit` dan tombol `Cari`. Strip konteks `Arsip · <Tanggal lengkap>` + `Kembali ke hari ini` hanya muncul di atas berita saat membaca edisi tanggal lampau, dan waktu pembaruan tampil halus di kaki daftar berita.

### Detail `Story`: Editorial Brief & Kartu Sumber Pers

- **Headline & Deck**: Judul `Fraunces 700` (30–36 px), diikuti baris dateline `IBM Plex Mono` (`Topic · tanggal · jam · estimasi waktu baca · jumlah media`), lalu deck pembuka `summary` (`17–18 px`).
- **Foto Hero**: Foto berita asli (`16:9`, `referrerPolicy="no-referrer"`) dengan kredit penerbit halus di bawahnya. Disembunyikan sepenuhnya bila `imageUrl` tidak tersedia atau gagal dimuat.
- **Editorial Brief (`Yang Perlu Kamu Tahu`)**: 2–4 blok narasi berstruktur `heading` (`IBM Plex Sans 600`, `16 px`) + `body` (`15,5 px`, `max-w-[66ch]`) yang dipisahkan garis rambut `--line` tanpa bullet titik kaku, ditutup blok opsional `Kenapa ini penting` (`--card`, border `--line`) bila sumber memuat dampak nyata.
- **Kartu Sumber Pers (`Baca Sumber Lengkap`)**: Kartu artikel asli penerbit tepat setelah Editorial Brief dengan foto (atau header masthead monogram penerbit bila tanpa foto), judul asli penerbit, jam WIB, lencana `Cuplikan` bila `isExcerptOnly`, domain host, serta aksi tegas `Baca di <Publisher> ↗`.
- **Perbandingan sumber (sekunder)**: Pemicu *collapsed* di bawah kartu sumber (`Lihat beda sudut pandang media`), hanya tampil bila `sourceCount >= 2` dan `perspectiveComparison.length >= 2`. Ketika dibuka, menampilkan ringkasan sudut pandang tiap penerbit dalam satu inset editorial `--bubble-agent`.

### Linimasa `Storyline`

Tampil kondisional di Detail `Story` jika `previousStory` atau `nextStory` ada: tombol cepat `Sebelumnya` / `Berikutnya` dan daftar kronologis lintas hari yang menandai posisi saat ini (`isCurrent`) serta status `Sudah dibaca` (`isRead`).

### Tombol utama

Lebar penuh, tinggi 52 px, radius 14 px, latar `accent`, teks putih IBM Plex Sans 600 15 px, ikon di kiri.

### Navigasi utama (`BottomNav` & `TopNav`)

- **Mobile (`< 1024px`)**: `BottomNav` dengan latar `card`, garis atas `line`, dan lima tab: **Beranda** (`/`), **Topik Kustom** (`/topik-kustom`), **Cek Fakta** (`/cek-fakta`, ikon `ShieldCheck`), **Tersimpan** (`/saved`), **Akun** (`/account`). Ikon garis 20 px + label 10,5 px (`accent` saat aktif, `ink-soft` saat tidak aktif). Lima kolom sama lebar muat di 360 px; pada 320 px label **Topik Kustom** boleh turun ke dua baris.
- **Desktop (`>= 1024px`)**: `TopNav` di bagian atas layar dengan lima tab yang sama ditambah pintasan ke Pencarian (`/search`).

### Panel & bottom sheet AI agent (`ChatThread`)

- **Mobile**: Bottom sheet dengan latar `card`, radius atas 22 px, tinggi sekitar 75% layar, drag handle 40 × 4 px.
- **Desktop (`>= 1024px`)**: Panel sticky di kolom kanan Detail `Story`.
Header: judul `Tanya AI agent`, tombol tutup (mobile), dan sisa `DailyQuota` (Meta, `ink-soft`).
Isi: bubble user (kanan, latar `ink`, teks `card`) dan bubble agent (kiri, latar `bubble-agent`, border `line`, chip sumber sebagai kutipan `citations` di bawah jawaban).
Bawah: input pill 48 px (placeholder `Tanya soal berita ini`) + tombol kirim bulat 48 px `accent` (berubah menjadi `Hentikan` saat streaming SSE).

### Kartu Tersimpan (`compact`)

Sub-tab **Disimpan** (`Bookmark`, filter 8 `Topic`) dan **Riwayat Baca** (`ReadingHistory`, filter tanggal WIB). Mobile: daftar 1 kolom; Desktop: grid 2 kolom jarak 12 px. Tag `Topic` + tanggal `Digest` di kiri atas, ikon `Bookmark` terakota di kanan atas, judul maksimal 3 baris, chip sumber dan waktu (`Disimpan` / `Dibaca HH:mm WIB`) di bawah.

### State sistem

- Memuat: skeleton kartu dengan warna `line`.
- Kosong: pesan singkat + ajakan aksi.
- Galat: pesan singkat + tombol "Coba lagi".

## 6. Screens (MVP)

Wireframe low-fidelity, hierarki komponen, state system, dan mapping endpoint lengkap terdokumentasi di [docs/frontend-blueprint.md](docs/frontend-blueprint.md).

| Layar | Rute | Isi utama |
| --- | --- | --- |
| **Beranda** | `/` | Baris kontrol tunggal (`TopicChipBar`: `Untuk Kamu`, `Semua`, 8 `Topic` + isyarat gulir horizontal desktop + `DigestDatePicker` di kanan desktop / baris atas mobile), strip konteks `Arsip` kondisional saat tanggal lampau dipilih, desktop Front-Page Bento (1 `lead` + 3 `brief`) + grid foto 3 kolom, mobile `MobileStoryDeck` geser horizontal + daftar `brief`, tautan sekunder `Tanya AI` (`?chat=1`) pada `lead`, `grid`, dan `MobileStoryDeck`, tombol `Muat lebih banyak`, kolofon pembaruan, nav 3 tab (`Beranda` aktif). |
| **Pencarian** | `/search` | Input pencarian lintas `Digest` (`?q=&topic=`), filter chip 8 `Topic`, daftar `Subject` yang cocok (tautan), hasil `StoryCard` (`Story` dari `Subject` berlabel judul `Subject`, tanpa lencana `Topic`), tombol `Muat lebih banyak`. Bila hasil tipis (< 3 `Story`): kartu `Cari berita terbaru tentang <kata kunci>` dengan biaya dan sisa `DailyQuota`, nonaktif dengan alasan bila kuota kurang atau fitur tidak tersedia; `Guest` melihat ajakan Masuk ([ADR-0017](docs/adr/0017-shared-subjects-created-on-demand-by-search.md)). |
| **Subjek** | `/subjek/[id]` | Judul `Subject` + pil status (ikon + teks: menunggu, mengumpulkan, merangkum, siap, gagal) yang diperbarui otomatis, waktu `Diperbarui` (WIB), catatan saat sedang diperbarui atau lebih dari 6 jam, alasan gagal dengan tombol `Coba lagi`, dan `StoryCard` yang membuka Detail `Story` (chat dan Cek Fakta). Terbuka untuk `Guest`. |
| **Detail `Story`** | `/stories/[id]` | Top bar (kembali, `Bookmark`, bagikan), headline `Fraunces` + dateline (termasuk estimasi baca & jumlah media), deck `summary`, foto hero kondisional, `Perkembangan terbaru` (`whatsNew`), Editorial Brief (`Yang Perlu Kamu Tahu` + `Kenapa ini penting`), `Baca Sumber Lengkap` (kartu pers penerbit), `Perbandingan sumber` sekunder (*collapsed*, hanya saat `>= 2` media), `Linimasa Cerita` (`Storyline`), serta `ChatThread` dengan `suggestedQuestions` spesifik berita (bottom sheet di mobile tanpa `BottomNav`; panel sticky kanan di desktop; mendukung deep-link `?chat=1`). |
| **Tersimpan** | `/saved` | Sub-tab `Disimpan` (`Bookmark` + filter `Topic`) dan **Riwayat Baca** (`ReadingHistory` + filter tanggal WIB), kartu `compact` (1 kolom mobile, 2 kolom desktop), nav 3 tab (`Tersimpan` aktif). |
| **Akun** | `/account` | Ajakan Masuk (jika tamu) atau profil `User`, meteran `DailyQuota` (reset `00:00 WIB`), preferensi 8 `Topic`, dan tombol keluar, nav 3 tab (`Akun` aktif). |
| **Cek Fakta** | `/cek-fakta`, `/cek-fakta/[id]` | Pengecekan privat atas tautan atau teks tempelan ([ADR-0016](docs/adr/0016-private-paid-custom-fact-check-of-url-or-text.md)). Ajakan Masuk untuk tamu; untuk `User`: pilihan **Tautan** / **Teks** (kontrol segmen 44 px), kolom isian, biaya dan sisa `DailyQuota` di samping tombol, langkah konfirmasi yang menyebut biaya dan pengiriman ke pihak ketiga, lalu riwayat 30 hari dengan pil status (ikon + teks) atau `Assessment`. Detail: `Assessment` + `Confidence`, klaim, penjelasan, kartu bukti (`EvidenceChips`), cuplikan yang dicek, dan keadaan gagal dengan pengembalian kuota. Bahasa `Assessment`, bukan "terverifikasi"; nav 5 tab (`Cek Fakta` aktif). |
| **Masuk / Daftar** | `/login` | Halaman auth standalone (layout *Asymmetric Broadsheet*) dengan Google OAuth, Email + Kata Sandi (`Masuk` / `Daftar` / `Lupa kata sandi`), dan Magic Link, mendukung `?next=` & `?mode=`. |
| **Atur Ulang Kata Sandi** | `/auth/reset-password` | Penetapan kata sandi baru setelah tautan pemulihan Supabase terverifikasi. |
| **Auth Callback** | `/auth/callback` | Menangani redirect Google OAuth, konfirmasi email, Magic Link, dan pemulihan kata sandi Supabase, lalu mengarahkan kembali ke `?next=`. |

## 7. Do's and Don'ts

**Do**

- Pakai satu aksen terakota untuk semua aksi dan penanda.
- Tulis judul pendek, poin inti singkat, dan selalu tampilkan sumber serta jam.
- Pakai ikon garis tipis yang konsisten.
- Beri label teks pada ikon penting (simpan, bagikan, kirim).

**Don't**

- Jangan pakai gradien, bayangan keras, border tebal, atau warna retro mencolok (mustard, vermilion, teal terang).
- Jangan pakai emoji atau gambar dekoratif generik; gunakan foto berita penerbit atau pelat topik editorial `StoryThumbnail`.
- Jangan tumpuk dua gaya serif berbeda ukuran dalam satu kartu.
- Jangan pakai teks rata kanan-kiri (justify).
- Jangan menaruh paragraf panjang di kartu.

## 8. CSS variables (untuk tim frontend)

```css
:root {
  /* Color */
  --paper: #f5f0e6;
  --card: #fbf8f1;
  --ink: #2a2420;
  --ink-soft: #6b6055;
  --accent: #a8452b;
  --source-text: #3f5b3b;
  --source-bg: #eaeedf;
  --line: #e3dac8;
  --line-strong: #d9ceb8;
  --bubble-agent: #f0e9da;
  --scrim: rgba(42, 36, 32, 0.45);

  /* Type */
  --font-display: "Fraunces", Georgia, serif;
  --font-body: "IBM Plex Sans", system-ui, sans-serif;
  --font-meta: "IBM Plex Mono", ui-monospace, monospace;

  /* Shape */
  --radius-card: 14px;
  --radius-bubble: 16px;
  --radius-sheet: 22px;
  --radius-source: 6px;

  /* Elevation */
  --shadow-card: 0 1px 2px rgba(60, 45, 25, 0.07);
  --shadow-cta: 0 6px 16px rgba(120, 50, 25, 0.25);

  /* Spacing */
  --space-screen: 20px;
  --space-card-gap: 14px;
}
```

Google Fonts:

```
https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600;9..144,700&family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;600&display=swap
```

## 9. Catatan

- Data asli berasal dari API backend v1 (`/api/v1/digest`, `/api/v1/stories/:id`, `/api/v1/stories/:id/timeline`, `/api/v1/stories/:id/chat`, `/api/v1/bookmarks`, `/api/v1/history`, `/api/v1/users/me`). Daftar endpoint *as-built* ada di [docs/architecture.md](docs/architecture.md) dan kosakata kanonis di [GLOSSARY.md](GLOSSARY.md).
- Blueprint low-fidelity & peta komponen: [docs/frontend-blueprint.md](docs/frontend-blueprint.md).
- Sumber berita di UI mengikuti daftar sumber awal: CNN Indonesia, Detik, ANTARA.
- Desain mockup awal: https://claude.ai/artifact/Y2rTNVXiHk8TsqGhYwXV9C
