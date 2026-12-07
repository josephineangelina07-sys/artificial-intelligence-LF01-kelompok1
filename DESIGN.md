# DESIGN.md — NewsBit (Mobile)

Design system untuk NewsBit, aplikasi rangkuman berita harian dengan AI agent.
Dipakai sebagai acuan Google Stitch dan tim frontend (React).

## 1. Overview

- **Produk**: NewsBit, rangkuman berita hari ini dari beberapa sumber, ditambah AI agent untuk tanya jawab.
- **Platform**: Mobile, kanvas 390 × 844 px. Semua teks UI dalam Bahasa Indonesia.
- **Karakter**: Clean, tenang, editorial. Seperti membaca koran berkualitas dengan nuansa vintage yang hangat, tetapi tetap modern dan minimal.
- **Bukan**: retro, neo-brutalist, atau dekoratif. Tidak ada border tebal, bayangan keras, gradien, foto, atau emoji.
- **Prinsip**:
  1. Satu kartu berisi satu cerita: tag, judul, 2–3 poin inti, sumber, jam. Tanpa paragraf panjang.
  2. Warna tidak jadi satu-satunya penanda. Status dan sumber selalu disertai teks atau ikon.
  3. Satu aksen warna saja (terakota) agar tampilan tetap tenang.
  4. Teks rata kiri.

## 2. Colors

| Token | Hex | Dipakai untuk |
|---|---|---|
| `paper` | `#F5F0E6` | Latar halaman (warna kertas koran) |
| `card` | `#FBF8F1` | Kartu berita, bottom sheet, bottom nav |
| `ink` | `#2A2420` | Judul, isi, chip aktif, bubble user |
| `ink-soft` | `#6B6055` | Timestamp, keterangan, tab tidak aktif |
| `accent` | `#8C5344` | Tombol utama, tab aktif, ikon pin, tag kategori, titik poin |
| `source-text` | `#3F5B3B` | Teks chip sumber |
| `source-bg` | `#EAEEDF` | Latar chip sumber |
| `line` | `#E3DAC8` | Border kartu 1 px, divider, garis nav |
| `line-strong` | `#D9CEB8` | Border chip dan input |
| `bubble-agent` | `#F0E9DA` | Bubble jawaban AI agent |
| `scrim` | `rgba(42,36,32,.45)` | Overlay di belakang bottom sheet |

Aturan pakai:
- Teks di atas `accent` selalu putih (`#FFFFFF`).
- Target kontras semua teks: WCAG AA (minimal 4,5:1). Cek ulang bila warna diubah.
- Jangan menambah warna aksen kedua. Hijau hanya untuk chip sumber.

## 3. Typography

Semua font gratis dari Google Fonts (lisensi OFL).

| Peran | Font | Berat | Fallback |
|---|---|---|---|
| Judul | Fraunces | 600, 700 | Georgia, serif |
| Isi, tombol, chat | IBM Plex Sans | 400, 600 | system-ui, sans-serif |
| Metadata, tag, jam | IBM Plex Mono | 400, 500 | ui-monospace, monospace |

| Gaya | Font | Ukuran / tinggi baris | Dipakai untuk |
|---|---|---|---|
| Display | Fraunces 700 | 32 / 40 | Judul layar (NewsBit, Tersimpan) |
| Headline besar | Fraunces 700 | 28 / 36 | Judul di Detail Berita |
| Headline kartu utama | Fraunces 700 | 24 / 32 | Kartu berita utama |
| Headline kartu | Fraunces 700 | 19 / 26 | Kartu berita biasa |
| Heading | Fraunces 600 | 20 / 28 | Judul bagian (Poin inti, Perbandingan sumber, Tanya AI agent) |
| Judul kartu grid | Fraunces 600 | 16 / 22 | Kartu di Tersimpan |
| Body | IBM Plex Sans 400 | 15–16 / 23–26 | Poin inti, chat |
| Body kecil | IBM Plex Sans 400 | 14 / 22 | Gist sumber |
| Tombol, chip | IBM Plex Sans 600 | 14–15 | Tombol dan chip |
| Meta | IBM Plex Mono 400/500 | 11–12, huruf kapital, letter-spacing 0,06em | Tag kategori, jam, nama sumber, tanggal |

Aturan:
- Huruf kapital dan letter-spacing hanya untuk gaya Meta.
- Satu headline per kartu.
- Ukuran isi tidak di bawah 14 px.

## 4. Layout, Spacing, Shape, Elevation

- **Margin layar**: 20 px kiri dan kanan.
- **Jarak antar kartu**: 16 px. Jarak dalam kartu: 12 px. Padding kartu: 20 px (featured), 16 px (grid/perbandingan sumber).
- **Radius**: kartu 16 px, bubble chat 16 px, bottom sheet 22 px (atas), tombol utama 12 px, chip dan input pill penuh.
- **Border**: 1 px `line`. Tidak ada border tebal.
- **Elevation**: bayangan sangat tipis `0 1px 2px rgba(60,45,25,.07)` untuk kartu. Tombol utama boleh bayangan netral hangat `0 4px 12px rgba(42,36,32,.14), 0 1px 2px rgba(42,36,32,.08)`. Tidak ada bayangan berwarna atau bayangan keras.
- **Ikon**: garis tipis, stroke 1,75 px, ukuran 20 px (16 px / 18 px di tombol ringkas), ujung bulat.
- **Touch target**: minimal 44 × 44 px (chip 40 px masih boleh karena berjarak 8 px).
- **Gambar**: tidak dipakai. Kartu hanya teks.

## 5. Components

### Kartu berita
Latar `card`, border `line`, radius 14 px.
Isi berurutan: tag kategori (Meta, `accent`) dengan jam di kanan atas (Meta, `ink-soft`), judul (Fraunces), 2–3 poin inti (titik terakota 6 px + teks 15 px), baris chip sumber, dan tombol pin di kanan bawah.

### Chip topik
Pill, tinggi 40 px, border `line-strong`, teks IBM Plex Sans 600 14 px.
Aktif: latar `ink`, teks `card`. Chip terakhir "+ Topik" membuka input topik kustom. Baris chip bisa digeser horizontal.

### Chip sumber
Pill penuh (`rounded-full`), IBM Plex Mono 11 px, teks `source-text`, latar `source-bg`, border halus `source-text/15`, padding 4 × 10 px.
Pada kartu berita, tampilkan sumber paling terpercaya (prioritas: `ANTARA` → `CNN Indonesia` → `Detik`) minimal 1 dan maksimal 2 bila ruang mencukupi; sumber selebihnya diringkas ke pill `+1`, `+2`, dst. yang dapat di-hover atau disentuh untuk melebar ke kanan dan bawah (`transform-origin: top left`) menampilkan daftar sumber lain.

### Pemilih tanggal (ikon jam)
Ikon jam garis bulat (18 px) diikuti label tanggal singkat di sampingnya tanpa jam karena jam sudah ada di tiap kartu (mis. `HARI INI · 6 DES 2026`, Meta 11 px `ink-soft`). Mengetuk ikon/label membuka popover pilihan tanggal (`Hari ini`, `Kemarin`, `2 hari lalu`, `3 hari lalu`) serta input tanggal lain.

### Kartu perbandingan sumber
Kartu kecil per sumber: chip sumber di kiri, jam terbit di kanan (Meta), satu baris gist di bawahnya (14/22).

### Tombol utama
Lebar penuh, tinggi 52 px, radius 12 px, latar `accent`, teks putih IBM Plex Sans 600 15 px, ikon di kiri.

### Bottom navigation
Latar `card`, garis atas `line`. Empat tab: Beranda, Topik, Tersimpan, Akun. Ikon garis 20 px + label 11 px.
Aktif: `accent`. Tidak aktif: `ink-soft`.

### Bottom sheet AI agent
Latar `card`, radius atas 22 px, tinggi sekitar 75% layar, drag handle 40 × 4 px.
Header: judul "Tanya AI agent", tombol tutup, dan sisa kuota (Meta, `ink-soft`).
Isi: bubble user (kanan, latar `ink`, teks `card`) dan bubble agent (kiri, latar `bubble-agent`, border `line`, chip sumber sebagai kutipan di bawah jawaban).
Bawah: input pill 48 px (placeholder "Tanya soal berita ini") + tombol kirim bulat 48 px `accent`.

### Kartu grid (Tersimpan)
Grid 2 kolom, jarak 12 px. Tag (ARTIKEL atau CHAT) di kiri atas, ikon pin terisi terakota di kanan atas, judul maksimal 3 baris, tanggal Meta di bawah.

### State sistem
- Memuat: skeleton kartu dengan warna `line`.
- Kosong: pesan singkat + ajakan aksi.
- Galat: pesan singkat + tombol "Coba lagi".

## 6. Screens (MVP mobile)

| Layar | Isi utama |
|---|---|
| **Beranda** | Header (tanggal Meta, judul NewsBit, tombol cari), badge pembaruan, chip topik, kartu berita utama, kartu berita lain, bottom nav (Beranda aktif) |
| **Detail Berita** | Top bar (kembali, pin, bagikan), tag, headline, meta, Poin inti, Perbandingan sumber, tombol "Tanya AI agent" melayang. Tanpa bottom nav |
| **AI Agent** | Bottom sheet di atas Detail Berita: chat, kutipan sumber, sisa kuota, input |
| **Tersimpan** | Header, chip filter (Semua, Artikel, Chat), grid 2 kolom, bottom nav (Tersimpan aktif) |

Halaman lanjutan (belum didesain): Halaman Topik, Preferensi, Masuk (Supabase Auth). Gunakan komponen yang sama.

## 7. Do's and Don'ts

**Do**
- Pakai satu aksen terakota untuk semua aksi dan penanda.
- Tulis judul pendek, poin inti singkat, dan selalu tampilkan sumber serta jam.
- Pakai ikon garis tipis yang konsisten.
- Beri label teks pada ikon penting (pin, bagikan, kirim).

**Don't**
- Jangan pakai gradien, bayangan keras, border tebal, atau warna retro mencolok (mustard, vermilion, teal terang).
- Jangan pakai foto atau emoji.
- Jangan tumpuk dua gaya serif berbeda ukuran dalam satu kartu.
- Jangan pakai teks rata kanan-kiri (justify).
- Jangan menaruh paragraf panjang di kartu.

## 8. CSS variables (untuk tim frontend)

```css
:root {
  /* Color */
  --paper: #F5F0E6;
  --card: #FBF8F1;
  --ink: #2A2420;
  --ink-soft: #6B6055;
  --accent: #8C5344;
  --source-text: #3F5B3B;
  --source-bg: #EAEEDF;
  --line: #E3DAC8;
  --line-strong: #D9CEB8;
  --bubble-agent: #F0E9DA;
  --scrim: rgba(42, 36, 32, 0.45);

  /* Type */
  --font-display: 'Fraunces', Georgia, serif;
  --font-body: 'IBM Plex Sans', system-ui, sans-serif;
  --font-meta: 'IBM Plex Mono', ui-monospace, monospace;

  /* Shape */
  --radius-card: 16px;
  --radius-bubble: 16px;
  --radius-sheet: 22px;
  --radius-source: 6px;

  /* Elevation */
  --shadow-card: 0 1px 2px rgba(60, 45, 25, 0.07);
  --shadow-cta: 0 4px 12px rgba(42, 36, 32, 0.14), 0 1px 2px rgba(42, 36, 32, 0.08);

  /* Spacing */
  --space-screen: 20px;
  --space-card-gap: 16px;
}
```

Google Fonts:
```
https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600;9..144,700&family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;600&display=swap
```

## 9. Catatan

- Judul berita, isi chat, dan nama sumber di desain adalah contoh. Data asli datang dari API (`/summaries/today`, `/summaries/{id}`, `/chat`).
- Sumber berita di UI mengikuti daftar sumber awal: CNN Indonesia, Detik, ANTARA.
- Desain mockup: https://claude.ai/artifact/Y2rTNVXiHk8TsqGhYwXV9C