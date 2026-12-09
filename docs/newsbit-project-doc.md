# NewsBit — Dokumen Project Kelompok

> **Arsip proposal pra-implementasi.** Untuk arsitektur, alur sistem, skema database, dan daftar API yang sesuai kode saat ini (*as-built*), lihat [docs/architecture.md](architecture.md).

## Ringkasan Proyek

NewsBit adalah aplikasi web yang merangkum berita hari ini dari beberapa sumber tepercaya dalam waktu kurang dari 15 detik, lalu menyediakan AI agent untuk menjawab pertanyaan lanjutan. Tujuannya mengganti doomscrolling dengan informasi yang benar-benar berguna.

| Item          | Isi                                                         |
| ------------- | ----------------------------------------------------------- |
| Nama aplikasi | NewsBit (keputusan kelompok)                                |
| Konteks       | Tugas kelompok mata kuliah Artificial Intelligence (LF01)   |
| Platform      | Web responsif (desktop dan mobile)                          |
| Gaya UI       | Clean Retro / Minimalist Newsfeed                           |
| Backend       | Orlando Diamond Prasetyo, Matthew Tan                       |
| Frontend      | Farrel Erickho, Jonathan Wirawan (Jowi), Josephine Angelina |
| Syarat tugas  | Aplikasi harus punya jalur revenue                          |

Perbedaan antara formulir scope awal dan presentasi sudah diputuskan kelompok; hasilnya ada di bagian Keputusan Kelompok.

## Problem yang Diselesaikan

Pengguna kebanjiran berita yang panjang, berulang, dan kadang keliru, sehingga waktu habis tanpa memahami inti peristiwa hari ini. NewsBit menjawab tiga masalah yang muncul dari riset dan wawancara.

| Masalah                                      | Gejala di pengguna                                                                            | Sumber validasi     | Jawaban NewsBit                                                       |
| -------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------- | --------------------------------------------------------------------- |
| Information overload dan berita bertele-tele | Artikel dipanjangkan hanya untuk beberapa poin inti; doomscrolling tanpa informasi bermakna   | Wawancara Nael      | Rangkuman harian yang padat dan to the point                          |
| Misinformasi dan modifikasi fakta            | Berita simpang siur di TikTok dan Instagram; pengguna enggan cross-check karena memakan waktu | Pain point kelompok | Sintesis multi-sumber dengan timestamp, plus AI agent untuk cek fakta |
| FOMO dan kebiasaan headline-only             | Hanya membaca judul di Google, lalu melewatkan berita atau topik yang disukai                 | Wawancara Aaron     | Kurasi per topik minat pengguna                                       |

**Target pengguna.** Siswa SMA, mahasiswa, profesional, dan hobbyist berusia sekitar 17 sampai 50 tahun. Mereka ingin up to date tanpa membaca artikel panjang, dan mengutamakan akurasi serta keringkasan.

## Use Case dan User Flow

Enam use case mencakup seluruh fitur; UC1 sampai UC3 adalah jalur utama yang harus jalan di MVP.

| ID  | Use case                     | Aktor    | Skenario singkat                                                                                               | Prioritas |
| --- | ---------------------------- | -------- | -------------------------------------------------------------------------------------------------------------- | --------- |
| UC1 | Baca rangkuman hari ini      | Pengguna | Buka aplikasi dan langsung melihat rangkuman berita utama beserta jam pembaruan dan sumber                     | MVP       |
| UC2 | Pilih topik                  | Pengguna | Pilih topik dari dropdown atau ketik topik sendiri, lalu menerima rangkuman topik itu                          | MVP       |
| UC3 | Tanya AI agent               | Pengguna | Bingung di satu bagian berita, lalu bertanya; agent menjawab dari konteks berita dan mencari di web bila perlu | MVP       |
| UC4 | Cross-check berita eksternal | Pengguna | Tempel URL atau teks berita panjang; AI meringkas dan memeriksa kebenarannya                                   | Tambahan  |
| UC5 | Pin artikel atau pesan chat  | Pengguna | Sematkan artikel atau pesan penting agar bisa dibuka lagi                                                      | Tambahan  |
| UC6 | Simpan dan bagikan sesi      | Pengguna | Simpan riwayat baca atau chat, lalu bagikan rangkuman lewat tautan                                             | Tambahan  |

### User flow utama

1. Pengguna membuka web; halaman utama langsung menampilkan rangkuman berita utama hari ini lengkap dengan waktu pembaruan dan atribusi sumber.
2. Pengguna ingin topik lain, lalu memilih dari dropdown atau mengetik topik sendiri.
3. Sistem menampilkan rangkuman topik itu beserta perbandingan sudut pandang dari beberapa sumber.
4. Pengguna ingin tahu lebih dalam; AI agent membaca konteks berita dan menjawab pertanyaannya.
5. Pengguna menyematkan berita atau pesan penting untuk dibuka lagi nanti.

## MVP Scope

MVP cukup membuktikan satu hal: pengguna bisa memahami berita hari ini dalam kurang dari 15 detik, lalu bertanya lebih dalam ke AI agent. Lima fitur pertama di bawah wajib ada; sisanya ditunda.

| #   | Fitur                                                                                                      | Status                   | Catatan                                                                |
| --- | ---------------------------------------------------------------------------------------------------------- | ------------------------ | ---------------------------------------------------------------------- |
| 1   | Rangkuman berita harian multi-sumber (Kompas, Detik, dll.) dengan jam pembaruan dan atribusi sumber        | MVP                      | Halaman utama, tanpa login                                             |
| 2   | Pemilihan topik: dropdown kategori dan topik kustom                                                        | MVP                      | Topik kustom dibuat on demand; belum ada di Kontrak API v1 (konflik 3) |
| 3   | AI agent: tanya jawab berbasis konteks berita, dengan pencarian web bila perlu                             | MVP                      | Jawaban harus menyebut sumber untuk menekan halusinasi                 |
| 4   | Penyajian cepat dan ringkas                                                                                | MVP                      | Dipenuhi lewat caching terjadwal (lihat catatan di bawah)              |
| 5   | Pre-generated caching: rangkuman dibuat terjadwal tiap hari jam 12, pengguna hanya mengambil dari database | MVP (keputusan kelompok) | Mekanisme fitur 4; dipindahkan dari tambahan ke MVP                    |
| 6   | Pin artikel dan pesan chat                                                                                 | Tambahan                 | Perlu akun atau penyimpanan lokal                                      |
| 7   | Input URL atau teks eksternal dengan cross-check fakta                                                     | Tambahan                 | Risiko halusinasi paling tinggi                                        |
| 8   | Simpan riwayat dan bagikan rangkuman                                                                       | Tambahan                 | Diturunkan karena narasumber jarang membagikan berita                  |

Catatan fitur 5: presentasi menaruh caching sebagai tambahan, tetapi target di bawah 15 detik hampir mustahil tanpa rangkuman yang sudah dibuat sebelumnya, jadi kelompok memindahkannya ke MVP.

**Di luar MVP:** aplikasi mobile native, notifikasi, dan fitur pembatas waktu doomscrolling dari slide Introduction.

## Sitemap

MVP hanya butuh empat halaman. Membaca rangkuman tidak perlu login, tetapi menurut Kontrak API v1 chat AI agent wajib login. Halaman tambahan baru dibangun setelah jalur baca, pilih topik, dan tanya agent berjalan.

**Empat halaman cukup untuk MVP, empat lain menyusul**

```mermaid
flowchart TD
    Root["NewsBit (aplikasi web)"]
    Root --> MVP
    Root --> Tambahan

    subgraph MVP["MVP: 4 halaman"]
        direction TB
        M1["Beranda<br/>/<br/>Rangkuman hari ini dan pilihan topik"]
        M2["Halaman Topik<br/>/topik/:slug<br/>Rangkuman topik dropdown atau kustom"]
        M3["Detail Berita<br/>/berita/:id<br/>Perbandingan sumber dan chat AI agent"]
        M4["Preferensi<br/>/preferensi<br/>Atur topik minat pengguna"]
    end

    subgraph Tambahan["Tambahan: 4 halaman"]
        direction TB
        T1["Cek Fakta<br/>/cek-fakta<br/>Tempel URL atau teks untuk diperiksa"]
        T2["Tersimpan<br/>/tersimpan<br/>Pin artikel, pin chat, riwayat baca"]
        T3["Tautan Bagikan<br/>/share/:slug<br/>Rangkuman publik untuk dibagikan"]
        T4["Masuk<br/>/masuk<br/>Akun untuk menyimpan data lintas perangkat"]
    end
```

Halaman Detail Berita memuat panel AI agent di sisi kanan (desktop) atau sebagai bottom sheet (mobile), jadi agent tidak punya halaman sendiri. Halaman Masuk memakai Supabase Auth (keputusan kelompok); fitur pin dan simpan membutuhkan identitas pengguna.

## Design

Gaya Clean Retro: tampilan seperti koran cetak yang rapi, dengan latar krem, garis tegas, dan kartu padat informasi. Palet di bawah adalah usulan awal untuk dipakai tim frontend di Google Stitch; semua pasangan teks dan latar sudah dicek lolos kontras WCAG AA (minimal 4,5:1).

| Peran                | Nama token | Hex       | Dipakai untuk                   | Kontras                            |
| -------------------- | ---------- | --------- | ------------------------------- | ---------------------------------- |
| Latar halaman        | paper      | `#F4EFE6` | Background utama                | Dasar                              |
| Latar kartu          | card       | `#FFFDF8` | Kartu berita, panel chat        | Dasar                              |
| Teks utama dan garis | ink        | `#1F1B16` | Judul, isi, border 2 px         | 14,95:1 di atas paper              |
| Teks sekunder        | ink-soft   | `#5B5348` | Timestamp, keterangan sumber    | 6,61:1 di atas paper               |
| Aksen utama          | vermilion  | `#C23B1F` | Tombol utama, link aktif        | 5,33:1 untuk teks putih di atasnya |
| Aksen sumber         | teal       | `#1F6F68` | Tag sumber, tanda terverifikasi | 5,19:1 di atas paper               |
| Sorotan              | mustard    | `#F2C14E` | Badge Hari Ini, pin aktif       | 10,20:1 untuk teks ink di atasnya  |

### Prinsip tampilan

- Sudut kecil (4 px), border ink 2 px, dan bayangan keras tanpa blur (offset 4 px) untuk kesan retro; tanpa gradien.
- Satu kartu berita selalu memuat: tag kategori, judul, ringkasan 2 sampai 3 kalimat (`summary`), chip sumber (`sourceNames`), dan jam pembaruan. Poin inti (`keyPoints`) baru tampil di Detail Berita. Tidak ada paragraf panjang.
- Warna tidak jadi satu-satunya penanda: status dan sumber selalu disertai teks atau ikon.
- Layout satu kolom di mobile; di desktop dua kolom (daftar rangkuman dan panel AI agent).

### Komponen inti

| Komponen                  | Isi dan perilaku                                                             |
| ------------------------- | ---------------------------------------------------------------------------- |
| Kartu berita              | Kategori, judul, ringkasan, chip sumber, jam pembaruan, tombol bookmark      |
| Topic chips               | Baris topik yang bisa digeser; chip terakhir membuka input topik kustom      |
| Panel perbandingan sumber | Satu baris per sumber (Kompas, Detik, dll.) berisi intisari dan waktu terbit |
| Panel AI agent            | Gelembung chat, kutipan sumber di bawah jawaban, pin per pesan               |
| Badge pembaruan           | Teks seperti Diperbarui 12:00 WIB di atas daftar rangkuman                   |
| State sistem              | Skeleton saat memuat, pesan kosong, dan pesan galat dengan tombol coba lagi  |

## Typography

Tiga font gratis dari Google Fonts (lisensi OFL): serif untuk judul agar terasa seperti koran, sans untuk isi agar mudah dibaca cepat, dan mono untuk metadata. Ukuran isi tidak boleh di bawah 16 px di mobile.

| Peran                    | Font          | Berat    | Fallback                |
| ------------------------ | ------------- | -------- | ----------------------- |
| Judul dan headline       | Fraunces      | 600, 700 | Georgia, serif          |
| Isi, tombol, chat        | IBM Plex Sans | 400, 600 | system-ui, sans-serif   |
| Metadata, tag, timestamp | IBM Plex Mono | 400      | ui-monospace, monospace |

| Gaya       | Font              | Mobile (ukuran/tinggi baris) | Desktop  | Dipakai untuk                                            |
| ---------- | ----------------- | ---------------------------- | -------- | -------------------------------------------------------- |
| Display    | Fraunces 700      | 32/40 px                     | 44/52 px | Judul halaman utama                                      |
| Headline   | Fraunces 700      | 24/32 px                     | 28/36 px | Judul kartu dan detail berita                            |
| Heading    | Fraunces 600      | 20/28 px                     | 22/30 px | Judul bagian, nama topik                                 |
| Body       | IBM Plex Sans 400 | 16/26 px                     | 16/26 px | Rangkuman, jawaban agent                                 |
| Body kecil | IBM Plex Sans 400 | 14/22 px                     | 14/22 px | Poin inti di kartu                                       |
| Tombol     | IBM Plex Sans 600 | 15/20 px                     | 15/20 px | Tombol dan chip                                          |
| Meta       | IBM Plex Mono 400 | 12/16 px                     | 12/16 px | Tag kategori (huruf kapital), jam pembaruan, nama sumber |

### Aturan pemakaian

- Satu headline per layar; jangan menumpuk dua gaya serif yang berbeda ukuran dalam satu kartu.
- Panjang baris isi 60 sampai 75 karakter; di desktop batasi lebar teks dengan `max-width`, bukan memperbesar font.
- Teks kapital dan `letter-spacing` hanya untuk gaya Meta.
- Teks rangkuman rata kiri; jangan rata kanan-kiri karena menciptakan celah antar kata di layar sempit.

Contoh variabel CSS untuk tim frontend:

```css
:root {
  --font-display: "Fraunces", Georgia, serif;
  --font-body: "IBM Plex Sans", system-ui, sans-serif;
  --font-meta: "IBM Plex Mono", ui-monospace, monospace;
  --text-body: 16px;
  --leading-body: 26px;
}
```

## Arsitektur dan Tech Stack

Kecepatan di bawah 15 detik dicapai dengan memisahkan dua jalur: job harian jam 12:00 yang memanggil sumber berita dan LLM, serta API yang hanya membaca hasilnya dari database. Hanya pertanyaan ke AI agent yang memanggil LLM secara langsung.

**Pengguna hanya membaca dari database; LLM bekerja di job harian**

```mermaid
flowchart LR
    FE["React (frontend)<br/>Tampilan dan panel chat<br/>Vite, deploy di Vercel"]
    LLM["Penyedia LLM<br/>Gemini + Google Search<br/>Rangkum dan jawab agent"]
    SRC["Sumber berita<br/>Kompas, Detik, dll.<br/>API atau scraping"]

    subgraph BE["Backend: Node.js + Express"]
        API["REST API<br/>Rangkuman, topik, chat agent<br/>Pin dan riwayat sesi"]
        JOB["Job harian jam 12:00<br/>Ambil berita, rangkum,<br/>simpan ke database"]
    end

    AUTH["Supabase Auth<br/>Login pengguna<br/>Verifikasi token"]
    DB["Supabase Postgres<br/>Rangkuman harian, topik<br/>Pin dan riwayat chat<br/>Hitungan kuota harian"]

    FE --> API
    API --> LLM
    API <--> AUTH
    API <--> DB

    JOB -.-> LLM
    JOB -.-> SRC
    JOB -.-> DB
```

_Keterangan panah: garis penuh (`-->`) = Jalur pengguna; garis putus-putus (`-.->`) = Jalur harian terjadwal._

### Tabel tech stack

| Lapisan             | Teknologi                                      | Peran                                                                                           | Status                                                                          |
| ------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Frontend            | React + Vite                                   | Halaman, state, panel chat                                                                      | Final; Vite dari Kontrak API v1                                                 |
| Hosting frontend    | Vercel                                         | Menyajikan frontend; rewrite `/api/*` ke backend                                                | Dari Kontrak API v1                                                             |
| Backend             | Node.js + Express                              | REST API, chat SSE, job ingest                                                                  | Final (keputusan kelompok)                                                      |
| Hosting backend     | Belum ditentukan                               | Menjalankan Express dan job harian                                                              | Masih terbuka                                                                   |
| Autentikasi         | Supabase Auth                                  | Login pengguna; backend memverifikasi JWT Supabase                                              | Final (keputusan kelompok); Kontrak API v1 memakai JWT sendiri, lihat konflik 1 |
| Database            | Supabase (PostgreSQL)                          | Digest, Story, SourceArticle, ChatThread, FactCheck, Bookmark, ReadingHistory, ShareLink, kuota | Final (keputusan kelompok)                                                      |
| Pencarian arsip     | PostgreSQL Full-Text Search                    | Mencocokkan FactCheck dengan arsip Story                                                        | Dari Kontrak API v1                                                             |
| LLM utama           | Gemini                                         | Merangkum, membandingkan sumber, menjawab agent, cek fakta                                      | Dari Kontrak API v1                                                             |
| Pencarian web agent | Gemini Google Search Grounding                 | Web retrieval untuk chat dan fact-check                                                         | Dari Kontrak API v1                                                             |
| LLM cadangan        | Groq, OpenRouter                               | Dipakai bila Gemini gagal                                                                       | Dari presentasi; belum ada di Kontrak API v1                                    |
| Sumber berita       | RSS, ekstraksi teks artikel, News API cadangan | Bahan rangkuman                                                                                 | Lihat Strategi Pengambilan Berita                                               |
| Penjadwal           | Cron di backend                                | Menjalankan ingest harian jam 12:00 WIB; picu manual lewat `POST /internal/ingest`              | Usulan                                                                          |
| Mockup              | Google Stitch                                  | Mockup UI sebelum coding                                                                        | Final (keputusan kelompok)                                                      |
| Font                | Fraunces, IBM Plex Sans, IBM Plex Mono         | Typography                                                                                      | Usulan                                                                          |

Login dilakukan di React lewat Supabase Auth. Setiap permintaan yang membutuhkan akun membawa access token (JWT) Supabase, dan backend Express memverifikasinya sebelum membaca atau menulis data pengguna di Supabase (PostgreSQL).

## Strategi Pengambilan Berita

Berita diambil lewat RSS resmi, isi artikelnya diekstrak dari tautan di feed, dan News API atau Google News RSS dipakai hanya sebagai cadangan. Satu temuan mengubah rencana: `robots.txt` Kompas.com menyatakan kontennya untuk penggunaan pribadi nonkomersial dan melarang pengambilan otomatis tanpa izin tertulis dari PT Kompas Cyber Media. Karena itu Kompas tidak boleh di-scrape tanpa izin.

### Alur job harian (jam 12:00)

1. Baca daftar feed dari konfigurasi, bukan dari kode, supaya sumber bisa ditambah tanpa deploy ulang.
2. Ambil semua feed secara paralel dengan batas waktu. Sumber yang gagal dilewati dan dicatat. Periksa `pubDate` item teratas: feed yang item terbarunya lebih tua dari ambang di konfigurasi dianggap zombie RSS dan dilewati.
3. Buang duplikat (URL kanonik dan kemiripan judul), seragamkan waktu terbit ke WIB, dan simpan hanya berita hari itu.
4. Untuk tiap berita baru, unduh halaman artikel dan ekstrak teks utamanya dengan library extractor (misalnya Mozilla Readability dengan jsdom), bukan selector CSS per situs.
5. Kelompokkan artikel dari sumber berbeda yang membahas kejadian yang sama.
6. LLM merangkum tiap kelompok dan membandingkan sudut pandang antar sumber.
7. Simpan rangkuman, tautan, nama sumber, dan waktu ambil di Supabase. Teks asli disimpan hanya untuk pengecekan internal dan sitasi agent, tidak ditampilkan ke pengguna.
8. Catat jumlah artikel per sumber dan jumlah teks kosong tiap hari sebagai alarm bila ekstraksi satu situs rusak.

Di Kontrak API v1, job ini dijalankan lewat `POST /internal/ingest` (header `X-Ingest-Secret`). Hasilnya per sumber: daftar sumber berhasil, sumber gagal beserta alasannya (contoh di kontrak: timeout 10 detik), jumlah artikel, jumlah Story, dan durasi. Ini sejalan dengan fallback level 1.

### Daftar RSS

| Sumber                  | Kanal                                | URL feed                                                                                                                            | Asal info dan catatan                                                                                           |
| ----------------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| CNN Indonesia           | Semua berita                         | `https://www.cnnindonesia.com/rss`                                                                                                  | Feeder dan Gemini; Gemini menyebut sekitar 262 berita per hari                                                  |
| CNN Indonesia           | Nasional                             | `https://www.cnnindonesia.com/nasional/rss`                                                                                         | Ekawirya (daftar 2020)                                                                                          |
| CNN Indonesia           | Ekonomi                              | `https://www.cnnindonesia.com/ekonomi/rss`                                                                                          | Ekawirya (daftar 2020)                                                                                          |
| Detik                   | Berita                               | `https://news.detik.com/berita/rss`                                                                                                 | Ekawirya dan Gemini; path baru, menggantikan `rss.detik.com`                                                    |
| Detik                   | Finance                              | `https://finance.detik.com/rss`                                                                                                     | Ekawirya dan Feedspot                                                                                           |
| Detik                   | Teknologi, olahraga, kesehatan, dll. | `inet.detik.com/rss`, `sport.detik.com/rss`, `health.detik.com/rss`, `food.detik.com/rss`, `oto.detik.com/rss`, `detik.com/edu/rss` | Feedspot; belum diuji                                                                                           |
| ANTARA                  | Top news                             | `https://www.antaranews.com/rss/top-news`                                                                                           | Ekawirya; Gemini menulis varian `top-news.xml` dan `terkini.xml`, uji keduanya                                  |
| ANTARA                  | Ekonomi                              | `https://www.antaranews.com/rss/ekonomi`                                                                                            | Ekawirya (daftar 2020)                                                                                          |
| Tempo                   | Nasional                             | `http://rss.tempo.co/nasional`                                                                                                      | Ekawirya dan Gemini                                                                                             |
| Tempo                   | Bisnis                               | `http://rss.tempo.co/bisnis`                                                                                                        | Ekawirya (daftar 2020)                                                                                          |
| CNBC Indonesia          | News                                 | `https://www.cnbcindonesia.com/news/rss`                                                                                            | Ekawirya dan Gemini                                                                                             |
| CNBC Indonesia          | Market                               | `https://www.cnbcindonesia.com/market/rss/`                                                                                         | Ekawirya (daftar 2020)                                                                                          |
| Republika               | Nasional                             | `https://www.republika.co.id/rss/nasional/`                                                                                         | Ekawirya (daftar 2020)                                                                                          |
| Liputan6                | News                                 | `https://feed.liputan6.com/rss/news`                                                                                                | Ekawirya; URL baru sejak Feb 2025                                                                               |
| Suara                   | News                                 | `https://www.suara.com/rss/news`                                                                                                    | Ekawirya (daftar 2020)                                                                                          |
| BBC Indonesia           | Semua berita                         | `https://feeds.bbci.co.uk/indonesia/rss.xml`                                                                                        | Feeder; sekitar 4 berita per hari                                                                               |
| Google News (Indonesia) | Berita utama                         | `https://news.google.com/rss?hl=id&gl=ID&ceid=ID:id`                                                                                | Gemini; feed tidak resmi, hanya untuk cadangan                                                                  |
| Google News (Indonesia) | Pencarian                            | `https://news.google.com/rss/search?q=<kueri>&hl=id&gl=ID&ceid=ID:id`                                                               | Gemini; untuk topik kustom                                                                                      |
| Kompas.com              | Semua kanal                          | Tidak dipakai                                                                                                                       | `robots.txt` melarang pengambilan otomatis tanpa izin tertulis; Gemini juga menyebut RSS bebasnya sudah ditutup |

Catatan untuk daftar di atas:

- **Belum ada yang diuji dari sistem kita.** Banyak URL berasal dari daftar 2020; tes tiap feed dengan satu permintaan HTTP dan cek `pubDate`-nya sebelum dipakai.
- **Waspada zombie RSS.** Feed bisa tetap membalas HTTP 200 dengan XML valid padahal tanggal beritanya berhenti bertahun-tahun lalu, seperti feed CNN internasional. Detik juga pernah mematikan RSS-nya pada akhir 2020 sebelum pindah ke path baru.
- **Tautan Google News berupa token redirect**, bukan URL artikel asli, dan tidak ada jaminan layanan. Ikuti redirect-nya untuk mendapat URL asli sebelum mengekstrak teks.
- **Detik tidak punya feed halaman utama**, jadi topik di dropdown dipetakan ke feed kanal.
- Syarat layanan dan `robots.txt` tiap sumber selain Kompas belum diperiksa; cek manual sebelum job berjalan.

**Sumber awal (usulan):** CNN Indonesia, Detik, dan ANTARA. ANTARA adalah kantor berita negara, sehingga sudut pandangnya berguna untuk fitur perbandingan sumber. Tempo dan CNBC Indonesia menyusul setelah tiga sumber awal stabil. Kelompok tetap perlu memutuskan soal Kompas: mengganti, atau meminta izin tertulis ke penerbitnya.

### API berita cadangan

NewsBit berencana freemium, jadi API yang hanya boleh dipakai nonkomersial tidak cocok sebagai cadangan jangka panjang. Angka di bawah berasal dari panduan Gemini (Nov 2026) kecuali disebut lain; cek halaman harga resminya sebelum mendaftar.

| API                | Kuota gratis                                                                           | Bahasa Indonesia | Hak komersial                                           | Catatan                                                                                                                                                   |
| ------------------ | -------------------------------------------------------------------------------------- | ---------------- | ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Currents API       | Gemini: 250 permintaan per hari; halaman perbandingan Currents sendiri: 1.000 per hari | Ya               | Boleh dengan atribusi dan backlink                      | Real-time; kandidat cadangan utama. Angka kuota tidak cocok, pastikan di dashboard                                                                        |
| NewsCatcher        | 10.000 kredit per 30 hari                                                              | Multibahasa      | Termasuk                                                | Tanpa teks penuh; riwayat 30 hari                                                                                                                         |
| GDELT DOC 2.0      | Gratis tanpa API key                                                                   | Ya (65+ bahasa)  | Wajib sitasi                                            | Tanpa teks penuh; pemblokiran IP lebih ketat dari batas resmi, dan galat dikembalikan sebagai teks dengan HTTP 200, jadi validasi respons sebelum parsing |
| NewsData.io        | 200 kredit per hari                                                                    | Ya               | Syarat saling bertentangan antara halaman harga dan FAQ | Tertunda 12 jam; hanya 48 jam terakhir                                                                                                                    |
| GNews, NewsAPI.org | 100 permintaan per hari                                                                | GNews ya         | Tidak (nonkomersial atau hanya dev)                     | Tertunda 12 sampai 24 jam; jangan dipakai di produksi                                                                                                     |

### Pencarian web untuk AI agent

Kontrak API v1 memakai Gemini Google Search Grounding untuk chat dan fact-check, jadi API pencarian terpisah tidak diperlukan di MVP. Bila kuota grounding habis atau LLM cadangan tanpa grounding yang dipakai, opsi cadangan menurut panduan Gemini adalah Tavily (1.000 kredit per bulan), Brave Search API (kredit 5 dolar per bulan, sekitar 1.000 pencarian), dan Serper.dev (2.500 kueri, sekali pakai). Bing News Search API sudah pensiun pada Agustus 2025.

### Alat bantu RSS (opsional)

Backend Express cukup mem-parse XML sendiri dengan library seperti `rss-parser`, sehingga layanan RSS-to-JSON berbayar atau berkuota seperti rss2json tidak diperlukan. Bila nanti ada situs penting tanpa RSS, RSSHub (Node.js, open source, self-hosted) bisa membuatkan feed-nya, asalkan syarat layanan situs itu mengizinkan.

### Fallback berlapis

| Level | Kondisi                                                                  | Tindakan                                                                                                                                                             |
| ----- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Feed satu sumber gagal atau kosong                                       | Ulangi dua kali dengan jeda bertambah. Bila tetap gagal, lewati sumber itu dan beri label di rangkuman bahwa sumber tersebut belum tersedia                          |
| 2     | Feed membalas tetapi item terbarunya basi (zombie RSS)                   | Lewati feed itu, catat di log, dan coba URL alternatif sumber yang sama bila ada (misalnya varian ANTARA)                                                            |
| 3     | Ekstraksi teks gagal atau terlalu pendek (ambang dari konfigurasi)       | Pakai judul dan deskripsi dari feed, tandai rangkuman berdasarkan cuplikan, dan jangan menyebut detail yang tidak ada di cuplikan                                    |
| 4     | Situs memblokir atau melarang pengambilan otomatis                       | Jangan dipaksa. Pakai hanya judul dan tautan lewat Google News RSS, atau keluarkan sumber itu dan minta izin tertulis                                                |
| 5     | Kurang dari dua sumber berhasil, sehingga perbandingan tidak bisa dibuat | Tambah dari Google News RSS Indonesia (ikuti redirect ke URL asli), lalu Currents API                                                                                |
| 6     | Semua feed gagal                                                         | Currents API, lalu GDELT DOC 2.0. Validasi respons GDELT karena galatnya bisa berupa teks dengan HTTP 200                                                            |
| 7     | LLM utama gagal atau kuota habis                                         | Pindah ke penyedia cadangan (Groq, OpenRouter)                                                                                                                       |
| 8     | Job jam 12:00 gagal total                                                | Picu ulang lewat `POST /internal/ingest`. Sementara itu tampilkan rangkuman terakhir yang tersimpan dengan label waktu pembaruannya                                  |
| 9     | Topik kustom tidak ada di cache                                          | Cari lewat Google News RSS pencarian (sekitar 100 berita per feed), tampilkan status processing, lalu rangkum                                                        |
| 10    | Pertanyaan agent butuh informasi di luar berita                          | Gemini Google Search Grounding; bila gagal, agent menjawab hanya dari konteks berita atau mengirim event error `AI_PROVIDER_ERROR`. Jawaban wajib menyertakan sumber |

**Sumber rujukan** (diperiksa 30 Nov dan 1 Des 2026): panduan RSS dan News API dari Gemini (PDF kelompok, Nov 2026; klaimnya belum semua diverifikasi), daftar RSS portal berita Indonesia di Ekawirya, daftar RSS Detik di Feedspot, daftar feed CNN dan CNN Indonesia di Feeder, feed BBC Indonesia di Feeder, `robots.txt` Kompas.com, perbandingan harga Currents API, perbandingan API berita gratis. _(Catatan: 7 rujukan terakhir berupa hyperlink pada dokumen sumber, namun URL tujuannya tidak terlihat di rekaman layar.)_

## Daftar API Backend dan Frontend (Kontrak API v1)

Acuan API sekarang adalah Kontrak API v1 dari Matthew (backend), diterima 1 Des 2026: 22 endpoint dalam 7 grup, field `camelCase`, waktu UTC, dan respons berbungkus `success` / `data` / `error`. Kontrak ini menggantikan daftar API versi sebelumnya di dokumen ini. Enam bagiannya bertentangan dengan keputusan kelompok; semuanya ada di tabel Konflik di akhir bagian ini dan harus diselesaikan sebelum kontrak dikunci.

### Aturan umum

- Base URL `/api/v1`. Lokal: frontend Vite di `localhost:3005` diproksi ke backend Express di `localhost:3006` supaya same-origin. Produksi: frontend di Vercel meneruskan `/api/*` lewat rewrite ke backend Express.
- Body dan respons `application/json`, semua field `camelCase`.
- Waktu ISO 8601 UTC, misalnya `2026-12-01T06:00:00.000Z`; frontend mengubahnya ke WIB saat ditampilkan. Parameter `date` untuk Digest memakai `YYYY-MM-DD` zona `Asia/Jakarta`.
- Respons sukses: `{"success": true, "data": {...}, "error": null}`. Galat: `{"success": false, "data": null, "error": {"code", "message", "details"}}`. Pengecualian: chat AI memakai SSE.
- Daftar berhalaman: `items` + `pagination` (`page`, `limit`, `total`, `totalPages`).
- Auth menurut kontrak: access token JWT 15 menit di header `Authorization: Bearer`, refresh token 7 hari di cookie HttpOnly dengan rotasi dan reuse detection, multi-device (lihat konflik 1).
- Rate limit AI menurut kontrak: chat dan fact-check berbagi 20 request per jam per user (lihat konflik 2).

### Glosarium entitas

Kontrak merujuk `GLOSSARY.md` yang belum ada di dokumen ini; definisi berikut disimpulkan dari isi kontrak.

| Entitas                    | Arti                                                                                        |
| -------------------------- | ------------------------------------------------------------------------------------------- |
| Digest                     | Kumpulan Story untuk satu tanggal (WIB)                                                     |
| Story                      | Satu peristiwa hasil pengelompokan artikel: `summary`, `keyPoints`, `perspectiveComparison` |
| SourceArticle              | Artikel asli dari satu media yang menjadi bahan Story                                       |
| Topic                      | Salah satu dari 8 kategori kanonik                                                          |
| ChatThread                 | Satu thread chat persisten per user per Story                                               |
| ChatMessage, PinnedMessage | Pesan `USER` atau `ASSISTANT`; pesan bisa disematkan                                        |
| FactCheck                  | Hasil ringkas dan cek fakta dari URL atau teks eksternal                                    |
| Bookmark                   | Story yang disimpan user                                                                    |
| ReadingHistory             | Catatan Story yang dibuka user, dicatat otomatis saat login                                 |
| ShareLink                  | Tautan publik read-only untuk satu Story                                                    |

### Enum kanonik

- `Topic.slug`: `nasional`, `ekonomi`, `teknologi`, `internasional`, `olahraga`, `hiburan`, `gaya-hidup`, `otomotif`.
- `FactCheck.verdict`: `VERIFIED`, `NEEDS_CONTEXT`, `MISLEADING`, `UNVERIFIED`.
- `ChatMessage.role`: `USER`, `ASSISTANT`.

### Daftar endpoint

Kolom Fase mengikuti MVP Scope dokumen ini; kontrak sendiri tidak membedakan fase.

| #   | Method | Endpoint                     | Auth                    | Fungsi                                                                                                                           | Fase            |
| --- | ------ | ---------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| 1   | POST   | `/auth/register`             | Publik                  | Daftar akun, terbitkan token                                                                                                     | MVP (konflik 1) |
| 2   | POST   | `/auth/login`                | Publik                  | Masuk, terbitkan token                                                                                                           | MVP (konflik 1) |
| 3   | POST   | `/auth/refresh`              | Cookie                  | Rotasi refresh token, access token baru                                                                                          | MVP (konflik 1) |
| 4   | POST   | `/auth/logout`               | Cookie atau Bearer      | Cabut refresh token, hapus cookie                                                                                                | MVP (konflik 1) |
| 5   | GET    | `/users/me`                  | Bearer                  | Profil dan topik minat                                                                                                           | MVP             |
| 6   | GET    | `/topics`                    | Publik                  | 8 topik kanonik                                                                                                                  | MVP             |
| 7   | PATCH  | `/users/me/topics`           | Bearer                  | Simpan topik minat (`topicSlugs`)                                                                                                | MVP             |
| 8   | GET    | `/digest`                    | Publik, Bearer opsional | Story harian; query `date`, `topic`, `personalized`, `page`, `limit` (maks 30). Story dengan 2 sumber atau lebih ditaruh di atas | MVP             |
| 9   | GET    | `/stories/:id`               | Publik, Bearer opsional | Detail Story + SourceArticle + tautan Storyline (`whatsNew`, `previousStory`, `nextStory`); mencatat ReadingHistory bila login | MVP             |
| 9b  | GET    | `/stories/:id/timeline`      | Publik, Bearer opsional | Rangkaian Storyline (terlama dulu, maks 14 entri terpusat di Story ini), `isCurrent`, dan `isRead` bila login                    | Tambahan        |
| 10  | GET    | `/stories/:id/chat`          | Bearer                  | ChatThread user untuk Story itu, beserta pin                                                                                     | MVP             |
| 11  | POST   | `/stories/:id/chat/messages` | Bearer                  | Tanya AI agent; respons SSE; `content` 1 sampai 2.000 karakter                                                                   | MVP             |
| 12  | POST   | `/internal/ingest`           | `X-Ingest-Secret`       | Picu batch RSS dan sintesis Digest; hasil per sumber (partial success). Catatan: `force: true` menghapus Story hari itu sehingga tautan Storyline (`previousStoryId`) dari hari berikutnya disetel `null` (`SetNull`) dan hanya tertaut ulang jika disintesis ulang | MVP             |
| 13  | PATCH  | `/chat/messages/:id/pin`     | Bearer                  | Sematkan atau lepas pesan                                                                                                        | Tambahan        |
| 14  | POST   | `/stories/:id/share`         | Bearer                  | Buat atau ambil ShareLink                                                                                                        | Tambahan        |
| 15  | GET    | `/share/stories/:slug`       | Publik                  | Baca Story lewat ShareLink, tanpa chat                                                                                           | Tambahan        |
| 16  | POST   | `/fact-checks`               | Bearer                  | Ringkas dan cek fakta dari `url` atau `text` (maks 15.000 karakter)                                                              | Tambahan        |
| 17  | GET    | `/fact-checks`               | Bearer                  | Riwayat FactCheck                                                                                                                | Tambahan        |
| 18  | GET    | `/fact-checks/:id`           | Bearer                  | Detail FactCheck                                                                                                                 | Tambahan        |
| 19  | GET    | `/bookmarks`                 | Bearer                  | Daftar Bookmark; filter `topic`                                                                                                  | Tambahan        |
| 20  | POST   | `/bookmarks/:storyId`        | Bearer                  | Simpan Story (idempotent)                                                                                                        | Tambahan        |
| 21  | DELETE | `/bookmarks/:storyId`        | Bearer                  | Hapus Bookmark                                                                                                                   | Tambahan        |
| 22  | GET    | `/history`                   | Bearer                  | ReadingHistory, terbaru di atas; filter `date`                                                                                   | Tambahan        |

### Urutan event SSE chat (endpoint 11)

1. `message_start`: `userMessageId`, `assistantMessageId`.
2. `delta` (berulang): potongan `text`.
3. `sources`: `citations[]` berisi `title` dan `url`.
4. `message_end`: `messageId`, `createdAt`.
5. `error` bila gagal di tengah stream: `code`, `message`.

Galat sebelum stream dimulai (auth, validasi, kuota) tetap dikirim sebagai JSON biasa.

### Kode galat

| HTTP     | `error.code`            | Arti                                                           |
| -------- | ----------------------- | -------------------------------------------------------------- |
| 400, 422 | `VALIDATION_ERROR`      | Input tidak valid; `details` per field                         |
| 401      | `UNAUTHORIZED`          | Access token tidak ada atau tidak valid                        |
| 401      | `INVALID_CREDENTIALS`   | Email/password salah, atau refresh token tidak valid           |
| 401      | `TOKEN_EXPIRED`         | Access token kedaluwarsa; klien memanggil refresh              |
| 403      | `FORBIDDEN`             | Bukan pemilik resource, atau `X-Ingest-Secret` salah           |
| 404      | `NOT_FOUND`             | Story, Digest, ChatThread, FactCheck, atau ShareLink tidak ada |
| 409      | `CONFLICT`              | Email sudah terdaftar atau state duplikat                      |
| 422      | `EXTERNAL_FETCH_FAILED` | URL FactCheck gagal diambil; UI meminta user menempel teks     |
| 429      | `RATE_LIMITED`          | Kuota AI user habis                                            |
| 502      | `AI_PROVIDER_ERROR`     | Gemini gagal atau timeout                                      |
| 500      | `INTERNAL_ERROR`        | Kesalahan server tak terduga                                   |

### Contoh `GET /stories/:id`

_(dari kontrak, dipersingkat; nama media contoh diganti karena Kompas tidak dipakai)_

```json
{
  "success": true,
  "data": {
    "id": "sty_101",
    "digestDate": "2026-12-01",
    "title": "Judul peristiwa",
    "summary": "Ringkasan padat inti berita...",
    "keyPoints": ["Poin inti 1", "Poin inti 2"],
    "perspectiveComparison": [
      { "sourceName": "ANTARA", "angle": "Sudut pandang media ini" },
      { "sourceName": "Detik", "angle": "Sudut pandang media ini" }
    ],
    "topic": { "slug": "ekonomi", "name": "Ekonomi" },
    "sourceCount": 2,
    "sourceArticles": [
      {
        "id": "src_1",
        "sourceName": "ANTARA",
        "title": "Judul artikel",
        "url": "https://www.antaranews.com/...",
        "publishedAt": "2026-12-01T04:10:00.000Z"
      }
    ],
    "isBookmarked": false,
    "updatedAt": "2026-12-01T05:45:00.000Z"
  },
  "error": null
}
```

Contoh lengkap endpoint lain ada di file Kontrak API v1 dari Matthew.

### Konflik dengan dokumen dan keputusan kelompok

| #   | Hal                 | Kontrak API v1                                                        | Dokumen atau keputusan kelompok                                                 | Rekomendasi                                                                                                                                                                                                                                                       |
| --- | ------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Autentikasi         | JWT dan refresh token buatan sendiri (endpoint 1 sampai 4)            | Supabase Auth (keputusan 30 Nov)                                                | Pakai Supabase Auth: rotasi token dan reuse detection sudah disediakan dan rawan celah bila dibuat sendiri. Endpoint 1 sampai 4 diganti SDK Supabase di frontend; backend hanya memverifikasi JWT Supabase. Bila kelompok sengaja berganti, ubah keputusan 30 Nov |
| 2   | Kuota AI            | 20 request per jam per user; chat wajib login                         | Freemium harian disetujui: tamu 5 pertanyaan, akun gratis 15, plus topik kustom | Pertahankan tingkat freemium dengan angka dari konfigurasi; tentukan apakah tamu boleh chat. Respons 429 sebaiknya menyertakan `details.resetsAt` dan sisa kuota                                                                                                  |
| 3   | Topik kustom        | Tidak ada endpoint; hanya 8 topik tetap                               | Fitur MVP nomor 2                                                               | Tambah endpoint, misalnya `GET /digest?q=<kueri>` dengan status processing, atau keluarkan topik kustom dari MVP                                                                                                                                                  |
| 4   | Sumber berita       | Contoh dan ingest memakai Kompas, Detik, CNN Indonesia, Antara, Tempo | Kompas tidak dipakai karena `robots.txt` melarang pengambilan otomatis          | Ganti Kompas di ingest dengan sumber lain dari Daftar RSS, misalnya CNBC Indonesia                                                                                                                                                                                |
| 5   | Nama                | Cookie `newsbyte_refresh_token`, domain `newsbyte.app`                | Nama final NewsBit                                                              | Ganti ke `newsbit`                                                                                                                                                                                                                                                |
| 6   | Pencarian web agent | Gemini Google Search Grounding                                        | Dokumen menyebut Tavily atau Brave; Groq dan OpenRouter sebagai LLM cadangan    | Ikuti kontrak. Cek kuota grounding gratis Gemini, dan tentukan perilaku saat LLM cadangan tanpa grounding dipakai (jawab hanya dari konteks berita)                                                                                                               |

Dua perbedaan lain langsung mengikuti kontrak: nama field `camelCase` (sebelumnya `snake_case`) dan waktu UTC (sebelumnya offset WIB).

**Saran tambahan untuk kontrak:** `GET /health` untuk cek server dan database, info sisa kuota di respons chat, dan file `GLOSSARY.md` di repo.

## Model Bisnis dan Revenue

Tugas ini mensyaratkan revenue, tetapi formulir scope dan presentasi belum menyebut sumbernya. Kelompok memilih freemium dengan batas penggunaan harian, dengan sponsor topik sebagai pelengkap opsional. Harga belum ditentukan karena kesediaan membayar belum diuji di wawancara.

| Sumber revenue                 | Cara kerja                                                                                                                                                           | Kecocokan                                                    | Risiko                                                                        |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| Langganan Pro (freemium)       | Gratis: rangkuman harian dan sejumlah pertanyaan agent per hari. Pro: kuota agent lebih besar, topik kustom tanpa batas, cek fakta, pin dan riwayat lintas perangkat | Tinggi: fitur berbiaya LLM paling besar justru yang dibatasi | Pengguna 17 sampai 50 tahun sensitif harga; perlu bukti nilai di versi gratis |
| Sponsor topik dan iklan native | Satu slot terlabel Disponsori di bawah rangkuman topik, tanpa mengganggu isi berita                                                                                  | Sedang: cocok untuk topik hobi dan profesional               | Merusak kepercayaan bila terlihat bias; tidak boleh memengaruhi rangkuman     |
| API atau kerja sama B2B        | Rangkuman dan agent untuk komunitas, kampus, atau perusahaan                                                                                                         | Rendah di tahap awal                                         | Butuh skala dan kepastian akurasi                                             |

**Biaya utama:** panggilan LLM dan akses sumber berita. Rangkuman terjadwal sekali sehari membuat biaya rangkuman tetap meski pengguna bertambah; biaya naik hanya lewat chat agent dan topik kustom, sehingga dua fitur itulah yang dibatasi di paket gratis.

### Batas penggunaan freemium (disetujui kelompok)

Kelompok menyetujui freemium berbatas, dan batasnya hanya dipasang pada fitur yang berbiaya LLM: tanya agent dan topik kustom. Rangkuman harian tidak dibatasi karena dibuat sekali sehari dan murah, serta menjadi alasan orang kembali memakai NewsBit.

| Tingkat                | Rangkuman harian | Pertanyaan agent per hari | Topik kustom per hari | Fitur lain              |
| ---------------------- | ---------------- | ------------------------- | --------------------- | ----------------------- |
| Tamu (tanpa login)     | Tanpa batas      | 5                         | 2                     | Tidak ada               |
| Akun gratis (Supabase) | Tanpa batas      | 15                        | 5                     | Pin, riwayat, simpan    |
| Pro (setelah MVP)      | Tanpa batas      | Jauh lebih besar          | Jauh lebih besar      | Cek fakta, bagikan sesi |

Angka di tabel hanya titik awal untuk disesuaikan setelah biaya per pertanyaan terukur.

Kontrak API v1 saat ini memakai batas berbeda: 20 request per jam per user untuk chat dan fact-check, dan tamu tidak bisa chat. Lihat konflik 2 di bagian API.

- Batas dibaca dari konfigurasi, tidak ditulis langsung di kode, sehingga bisa diubah tanpa deploy ulang.
- Hitungan reset tiap hari pukul 00:00 WIB. Tamu dihitung per device id dan IP, akun per Supabase user id.
- Panel chat menampilkan sisa kuota; saat habis, tampilkan ajakan masuk (untuk tamu) atau upgrade (untuk akun gratis).
- Untuk MVP cukup batas harian tamu dan akun gratis. Paket Pro dan pembayaran dibangun setelah MVP.

**Yang perlu divalidasi:** apakah responden wawancara mau membayar, dan untuk fitur apa. Tambahkan satu pertanyaan soal itu pada sesi wawancara berikutnya.

## Pembagian Tugas, Roadmap, Risiko, dan Keputusan Kelompok

Tahap wawancara selesai dengan narasumber Aaron Adinoto dan Nael; minggu depan fokus UTS, lalu pengembangan web dan integrasi AI agent dimulai. Tanggal pengembangan belum ditetapkan di dokumen kelompok, jadi roadmap di bawah berupa urutan, bukan jadwal.

### Pembagian tugas (usulan)

| Anggota                  | Peran    | Tanggung jawab utama                                                                           |
| ------------------------ | -------- | ---------------------------------------------------------------------------------------------- |
| Orlando Diamond Prasetyo | Backend  | AI agent: endpoint chat, integrasi LLM, prompt, rate limit                                     |
| Matthew Tan              | Backend  | Ingest berita, job harian jam 12:00, skema Supabase (PostgreSQL), endpoint rangkuman dan topik |
| Farrel Erickho           | Frontend | Beranda, Halaman Topik, kartu berita                                                           |
| Jonathan Wirawan         | Frontend | Detail Berita dan panel AI agent                                                               |
| Josephine Angelina       | Frontend | Mockup di Google Stitch, design token dan typography, halaman Preferensi dan Tersimpan         |

### Urutan pengerjaan

1. Selesaikan enam konflik Kontrak API v1 (bagian API), lalu kunci kontraknya.
2. Google Stitch: token warna dan font, kartu berita, Beranda, Detail Berita.
3. Backend: ingest satu sumber, rangkuman ke Supabase, endpoint 1 sampai 3 dan 5.
4. Frontend: Beranda dan Halaman Topik tersambung ke API nyata.
5. AI agent: endpoint chat, panel chat, kutipan sumber.
6. Tambah sumber kedua, perbandingan sumber, dan topik kustom.
7. Uji kecepatan (target di bawah 15 detik) dan uji jawaban agent untuk halusinasi.
8. Fitur tambahan sesuai sisa waktu: pin, cek fakta, simpan dan bagikan.

### Risiko

| Risiko                                                  | Dampak                                           | Mitigasi                                                                                                        |
| ------------------------------------------------------- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| Penarikan dan perbandingan multi-sumber tidak konsisten | Rangkuman salah atau timpang                     | Mulai dari dua sumber; simpan teks asli di database; tampilkan atribusi dan jam pembaruan                       |
| AI agent berhalusinasi saat cek fakta                   | Pengguna percaya jawaban keliru                  | Jawaban wajib bersumber dari berita atau hasil web yang dikutip; bila tidak ada bukti, agent berkata tidak tahu |
| Hak cipta dan izin scraping situs berita                | Proyek tidak bisa dipamerkan atau dipublikasikan | Gunakan API resmi bila ada; tampilkan rangkuman pendek dengan tautan ke artikel asli                            |
| Kuota atau biaya LLM habis                              | Agent berhenti menjawab                          | Rate limit, penyedia cadangan (Groq, OpenRouter), cache jawaban                                                 |
| Target di bawah 15 detik tidak tercapai                 | Fitur inti gagal                                 | Caching terjadwal masuk MVP; topik kustom diberi status processing                                              |

### Keputusan kelompok (30 Nov 2026)

| Keputusan        | Jawaban kelompok                                    | Dampak pada dokumen                                                   |
| ---------------- | --------------------------------------------------- | --------------------------------------------------------------------- |
| Nama aplikasi    | NewsBit                                             | Belum Kepikiran dan NewsByte AI tidak dipakai lagi                    |
| Backend          | Express (Node.js)                                   | Django tidak dipakai; tercantum di tabel tech stack                   |
| Arah produk      | Agregator berita AI                                 | Slide Introduction (pembatas doomscrolling) perlu diubah agar sejalan |
| Caching harian   | Masuk MVP                                           | Sudah dipindahkan ke tabel MVP                                        |
| Sumber revenue   | Freemium berbatas harian (rekomendasi disetujui)    | Rincian batas ada di bagian Model Bisnis dan Revenue                  |
| Autentikasi      | Supabase Auth (menggantikan Firebase)               | Diperbarui di tech stack, arsitektur, dan API                         |
| Database         | Supabase PostgreSQL (menggantikan NeonDB)           | Diperbarui di tech stack dan arsitektur                               |
| Mockup           | Google Stitch (menggantikan Figma)                  | Diperbarui di tech stack, Design, dan urutan pengerjaan               |
| Tabel tech stack | Ditambahkan                                         | Ada di bagian Arsitektur dan Tech Stack                               |
| Nama anggota     | Farrel Erickho dan Jonathan Wirawan                 | Sudah sesuai dengan dokumen                                           |
| Kontrak API      | Kontrak API v1 dari Matthew jadi acuan (1 Des 2026) | Bagian API ditulis ulang; enam konflik masih harus diputuskan         |

### Masih terbuka

- Autentikasi: Supabase Auth sesuai keputusan, atau JWT sendiri seperti Kontrak API v1 (konflik 1).
- Kuota AI: tingkat freemium harian atau 20 request per jam per user, dan apakah tamu boleh chat (konflik 2).
- Topik kustom: tambah endpoint atau keluarkan dari MVP (konflik 3).
- Pengganti Kompas di ingest, serta izin tiap sumber berita (konflik 4).
- Ganti nama cookie dan domain `newsbyte` ke `newsbit` (konflik 5).
- Kuota gratis Gemini Google Search Grounding dan perilaku agent saat LLM cadangan dipakai (konflik 6).
- Hosting backend Express dan job harian.
- Angka kuota final, serta harga dan waktu pembangunan paket Pro.

## Yang Masih Harus Ditambahkan

Empat belas hal ini belum ada di dokumen atau belum selesai; item 5 sudah terjawab oleh Kontrak API v1. Pemilik hanya usulan berdasarkan peran, bukan penugasan.

| #   | Yang perlu ditambahkan              | Keterangan                                                                                                                                                                                    | Pemilik (usulan)                           |
| --- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| 1   | Mockup di Google Stitch             | Beranda, Halaman Topik, Detail Berita dengan panel agent, dan Masuk; pakai palet dan font di bagian Design                                                                                    | Josephine, bersama Farrel dan Jonathan     |
| 2   | Skema database Supabase             | Mengikuti entitas Kontrak API v1 (Digest, Story, SourceArticle, ChatThread, ChatMessage, FactCheck, Bookmark, ReadingHistory, ShareLink) ditambah penghitung kuota; aturan akses per pengguna | Matthew                                    |
| 3   | Prompt dan aturan AI agent          | Wajib mengutip sumber, menjawab tidak tahu bila tanpa bukti, dan batas panjang jawaban                                                                                                        | Orlando                                    |
| 4   | Daftar sumber berita                | Daftar RSS dan rencana ambil sudah ada di bagian Strategi Pengambilan Berita; tinggal memutuskan nasib Kompas dan memeriksa izin tiap sumber                                                  | Matthew                                    |
| 5   | Daftar topik awal                   | Selesai: 8 topik kanonik di Kontrak API v1                                                                                                                                                    | Seluruh tim                                |
| 6   | Penyedia LLM utama dan cadangan     | Gemini jadi utama di Kontrak API v1; pastikan kuota gratis dan grounding, lalu tentukan cadangan                                                                                              | Orlando                                    |
| 7   | Angka kuota final dan harga Pro     | Ukur biaya per pertanyaan; tambahkan pertanyaan harga ke wawancara berikutnya                                                                                                                 | Seluruh tim                                |
| 8   | Kriteria sukses dan rencana uji     | Waktu muat di bawah 15 detik; uji halusinasi dengan kumpulan pertanyaan tetap                                                                                                                 | Orlando dan Matthew                        |
| 9   | Ringkasan hasil wawancara           | Insight dari Aaron Adinoto dan Nael sebagai bukti masalah                                                                                                                                     | Seluruh tim                                |
| 10  | Hosting dan deployment              | Frontend di Vercel (Kontrak API v1); backend Express dan job harian belum ditentukan                                                                                                          | Matthew                                    |
| 11  | Jadwal bertanggal                   | Tanggal mockup, mulai pengembangan setelah UTS, dan demo                                                                                                                                      | Seluruh tim                                |
| 12  | Revisi slide Introduction           | Ubah dari pembatas doomscrolling ke agregator berita                                                                                                                                          | Seluruh tim                                |
| 13  | GLOSSARY.md                         | Kontrak API v1 merujuk file ini; tambahkan ke repo atau ke dokumen ini                                                                                                                        | Matthew                                    |
| 14  | Penyelesaian konflik Kontrak API v1 | Enam konflik di bagian API, lalu kunci kontrak sebelum frontend memakai mock                                                                                                                  | Orlando dan Matthew, disetujui seluruh tim |
