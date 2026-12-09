export const SOURCE_PRIORITY = {
  ANTARA: 1,
  'CNN Indonesia': 2,
  Detik: 3,
};

export function sortByCredibility(sources = []) {
  return [...sources].sort((a, b) => {
    const nameA = typeof a === 'string' ? a : a.name;
    const nameB = typeof b === 'string' ? b : b.name;
    const pa = SOURCE_PRIORITY[nameA] || 99;
    const pb = SOURCE_PRIORITY[nameB] || 99;
    if (pa !== pb) return pa - pb;
    return nameA.localeCompare(nameB);
  });
}

export function splitSources(rawSources = []) {
  const sorted = sortByCredibility(rawSources);
  if (sorted.length === 0) return { visible: [], extra: [] };

  let visibleCount = 1;
  if (sorted.length >= 2) {
    const first = typeof sorted[0] === 'string' ? sorted[0] : sorted[0].name;
    const second = typeof sorted[1] === 'string' ? sorted[1] : sorted[1].name;
    if (first.length + second.length <= 16) {
      visibleCount = 2;
    }
  }

  return {
    visible: sorted.slice(0, visibleCount),
    extra: sorted.slice(visibleCount),
  };
}

export const DATE_PRESETS = [
  { key: 'today', title: 'Hari ini', shortDate: '6 Des 2026', label: 'HARI INI · 6 DES 2026', date: '2026-12-06' },
  { key: 'yesterday', title: 'Kemarin', shortDate: '5 Des 2026', label: 'KEMARIN · 5 DES 2026', date: '2026-12-05' },
  { key: '2-days-ago', title: '2 hari lalu', shortDate: '4 Des 2026', label: '4 DES 2026', date: '2026-12-04' },
  { key: '3-days-ago', title: '3 hari lalu', shortDate: '3 Des 2026', label: '3 DES 2026', date: '2026-12-03' },
];

const SHORT_MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MEI', 'JUN', 'JUL', 'AGU', 'SEP', 'OKT', 'NOV', 'DES'];

export function formatCustomDateLabel(dateStr) {
  if (dateStr === '2026-12-06') return 'HARI INI · 6 DES 2026';
  if (dateStr === '2026-12-05') return 'KEMARIN · 5 DES 2026';
  const parts = (dateStr || '').split('-');
  if (parts.length === 3) {
    const year = parts[0];
    const mIdx = parseInt(parts[1], 10) - 1;
    const day = parseInt(parts[2], 10);
    const mon = SHORT_MONTHS[mIdx] || 'DES';
    return `${day} ${mon} ${year}`;
  }
  return 'HARI INI · 6 DES 2026';
}

export const TOPIC_OPTIONS = [
  { slug: 'semua', label: 'Semua' },
  { slug: 'nasional', label: 'Nasional' },
  { slug: 'ekonomi', label: 'Ekonomi' },
  { slug: 'teknologi', label: 'Teknologi' },
  { slug: 'bisnis', label: 'Bisnis' },
];

export const PRESET_TOPICS = [
  { slug: 'subsidi-ev', display: 'Subsidi EV', label: 'SUBSIDI EV', articleIds: ['sum_ev1', 'sum_ev2'] },
  { slug: 'ekonomi', display: 'Ekonomi', label: 'EKONOMI', articleIds: ['sum_001'] },
  { slug: 'nasional', display: 'Nasional', label: 'NASIONAL', articleIds: ['sum_002'] },
  { slug: 'teknologi', display: 'Teknologi', label: 'TEKNOLOGI', articleIds: ['sum_003'] },
  { slug: 'bisnis', display: 'Bisnis', label: 'BISNIS', articleIds: [] },
];

export const INITIAL_ARTICLES = {
  sum_001: {
    id: 'sum_001',
    category: 'EKONOMI',
    categorySlug: 'ekonomi',
    time: '12:00 WIB',
    updated: '12:00 WIB · 3 SUMBER',
    date: '6 DES 2026',
    inBeranda: true,
    headline: 'Bank Indonesia Tahan Suku Bunga Acuan di Level 6,00 Persen',
    feedBullets: [
      {
        text: 'BI menahan suku bunga di 6,00% untuk menjaga stabilitas rupiah dan inflasi inti di sasaran 2,5% ± 1%.',
        highlights: ['6,00%', '2,5% ± 1%'],
      },
      {
        text: 'Pertumbuhan kredit perbankan diproyeksikan tetap kuat di kisaran 10–12% hingga akhir tahun.',
        highlights: ['10–12%'],
      },
    ],
    detailBullets: [
      {
        text: 'Rapat Dewan Gubernur BI mempertahankan BI-Rate untuk menjaga stabilitas nilai tukar rupiah di tengah gejolak global.',
        highlights: ['mempertahankan BI-Rate', 'stabilitas nilai tukar rupiah'],
      },
      {
        text: 'Inflasi inti dipastikan tetap berada dalam sasaran 2,5 plus minus 1 persen hingga akhir tahun.',
        highlights: ['2,5 plus minus 1 persen'],
      },
      {
        text: 'Pertumbuhan kredit perbankan diproyeksikan tumbuh di kisaran 10 hingga 12 persen.',
        highlights: ['10 hingga 12 persen'],
      },
    ],
    sources: [
      {
        id: 'source-cnn',
        name: 'CNN Indonesia',
        time: '11:15 WIB',
        gist: 'Menyoroti kekhawatiran pasar terhadap arah suku bunga The Fed dan pelemahan sementara rupiah.',
        url: 'https://www.cnnindonesia.com/ekonomi',
      },
      {
        id: 'source-detik',
        name: 'Detik',
        time: '10:40 WIB',
        gist: 'Menekankan dampak langsung keputusan BI terhadap cicilan KPR dan bunga kredit modal kerja UMKM.',
        url: 'https://finance.detik.com',
      },
      {
        id: 'source-antara',
        name: 'ANTARA',
        time: '09:30 WIB',
        gist: 'Mengutip pernyataan resmi Gubernur BI mengenai ketahanan cadangan devisa nasional.',
        url: 'https://www.antaranews.com/ekonomi',
      },
    ],
    sampleQ: 'Apakah bunga KPR bakal ikut naik bulan ini?',
    sampleA:
      'Belum ada kenaikan langsung karena BI menahan suku bunga di 6,00%. Namun perbankan tetap menyesuaikan bunga KPR baru secara bertahap.',
    sampleHighlights: ['menahan suku bunga di 6,00%', 'secara bertahap'],
    sampleCitations: ['source-detik', 'source-antara'],
    keywords: ['bi', 'bunga', 'rupiah', 'kpr', 'inflasi', 'kredit', 'the fed', 'devisa'],
    groundedAnswer:
      'Berdasarkan rangkuman sumber, BI mempertahankan suku bunga di 6,00% untuk menjaga stabilitas rupiah dan inflasi inti di kisaran 2,5% ± 1%, sementara pertumbuhan kredit diproyeksikan 10–12%.',
    groundedHighlights: ['6,00%', '2,5% ± 1%', '10–12%'],
  },
  sum_002: {
    id: 'sum_002',
    category: 'NASIONAL',
    categorySlug: 'nasional',
    time: '11:40 WIB',
    updated: '11:40 WIB · 2 SUMBER',
    date: '6 DES 2026',
    inBeranda: true,
    headline: 'Kemenhub Tambah 12 Rute Kereta Api Perintis di Kalimantan dan Sulawesi',
    feedBullets: [
      {
        text: 'Layanan baru memprioritaskan jalur logistik pelabuhan dan konektivitas antarkota kabupaten.',
        highlights: ['jalur logistik pelabuhan'],
      },
      {
        text: 'Tarif subsidi mulai berlaku penuh pada kuartal pertama tahun anggaran mendatang.',
        highlights: ['kuartal pertama'],
      },
    ],
    detailBullets: [
      {
        text: 'Layanan baru memprioritaskan jalur logistik pelabuhan dan konektivitas antarkota kabupaten.',
        highlights: ['jalur logistik pelabuhan', 'konektivitas antarkota'],
      },
      {
        text: 'Tarif subsidi mulai berlaku penuh pada kuartal pertama tahun anggaran mendatang.',
        highlights: ['Tarif subsidi', 'kuartal pertama'],
      },
    ],
    sources: [
      {
        id: 'source-antara',
        name: 'ANTARA',
        time: '11:40 WIB',
        gist: 'Merinci kesiapan prasarana rel di Kalimantan dan Sulawesi serta dukungan anggaran PSO Kemenhub.',
        url: 'https://www.antaranews.com/nasional',
      },
      {
        id: 'source-detik',
        name: 'Detik',
        time: '10:25 WIB',
        gist: 'Mengulas potensi penurunan ongkos logistik pelabuhan dan jadwal uji coba penumpang perdana.',
        url: 'https://news.detik.com',
      },
    ],
    sampleQ: 'Kapan tarif subsidi kereta perintis mulai berlaku?',
    sampleA:
      'Tarif subsidi dijadwalkan mulai berlaku penuh pada kuartal pertama tahun anggaran mendatang, dengan prioritas konektivitas antarkota dan jalur pelabuhan.',
    sampleHighlights: ['kuartal pertama', 'jalur pelabuhan'],
    sampleCitations: ['source-antara', 'source-detik'],
    keywords: ['kemenhub', 'kereta', 'kalimantan', 'sulawesi', 'tarif', 'subsidi', 'logistik', 'rute'],
    groundedAnswer:
      'Kemenhub menambah 12 rute perintis di Kalimantan dan Sulawesi untuk memperkuat jalur logistik pelabuhan dan konektivitas antarkota dengan tarif subsidi mulai kuartal I.',
    groundedHighlights: ['12 rute perintis', 'tarif subsidi'],
  },
  sum_003: {
    id: 'sum_003',
    category: 'TEKNOLOGI',
    categorySlug: 'teknologi',
    time: '10:55 WIB',
    updated: '10:55 WIB · 2 SUMBER',
    date: '6 DES 2026',
    inBeranda: true,
    headline: 'Komdigi Terbitkan Pedoman Etika AI untuk Media dan Ruang Redaksi',
    feedBullets: [
      {
        text: 'Setiap ringkasan otomatis wajib mencantumkan sumber primer dan stempel waktu verifikasi.',
        highlights: ['sumber primer', 'stempel waktu verifikasi'],
      },
      {
        text: 'Pengawasan editorial manusia tetap menjadi syarat utama sebelum berita diterbitkan ke publik.',
        highlights: ['Pengawasan editorial manusia'],
      },
    ],
    detailBullets: [
      {
        text: 'Setiap ringkasan otomatis wajib mencantumkan sumber primer dan stempel waktu verifikasi.',
        highlights: ['sumber primer', 'stempel waktu verifikasi'],
      },
      {
        text: 'Pengawasan editorial manusia tetap menjadi syarat utama sebelum berita diterbitkan ke publik.',
        highlights: ['Pengawasan editorial manusia'],
      },
    ],
    sources: [
      {
        id: 'source-cnn',
        name: 'CNN Indonesia',
        time: '10:55 WIB',
        gist: 'Menekankan kewajiban pelabelan konten hasil AI dan transparansi sumber rujukan kepada pembaca.',
        url: 'https://www.cnnindonesia.com/teknologi',
      },
      {
        id: 'source-antara',
        name: 'ANTARA',
        time: '09:50 WIB',
        gist: 'Mengutip Komdigi bahwa editor manusia tetap memegang tanggung jawab hukum dan jurnalistik.',
        url: 'https://www.antaranews.com/tekno',
      },
    ],
    sampleQ: 'Apakah berita AI boleh terbit tanpa editor manusia?',
    sampleA:
      'Tidak. Pedoman etika AI Komdigi mewajibkan pengawasan editorial manusia serta pencantuman sumber primer dan waktu verifikasi sebelum terbit.',
    sampleHighlights: ['pengawasan editorial manusia', 'sumber primer'],
    sampleCitations: ['source-cnn', 'source-antara'],
    keywords: ['komdigi', 'ai', 'etika', 'media', 'redaksi', 'editor', 'sumber'],
    groundedAnswer:
      'Dalam pedoman Komdigi, setiap ringkasan AI wajib mencantumkan sumber primer dan timestamp verifikasi, serta tetap melalui penyuntingan editor manusia.',
    groundedHighlights: ['sumber primer', 'editor manusia'],
  },
  sum_ev1: {
    id: 'sum_ev1',
    category: 'EKONOMI',
    categorySlug: 'ekonomi',
    time: '12:00 WIB',
    updated: '12:00 WIB · 2 SUMBER',
    date: '6 DES 2026',
    inBeranda: false,
    headline: 'Insentif Motor Listrik Diperluas untuk Pembeli Pertama dan UMKM',
    feedBullets: [
      {
        text: 'Kemenperin menaikkan kuota bantuan potongan Rp7 juta per unit untuk tahun berjalan.',
        highlights: ['Rp7 juta per unit'],
      },
      {
        text: 'Syarat TKDN minimal 40 persen tetap diberlakukan bagi produsen dalam negeri.',
        highlights: ['TKDN minimal 40 persen'],
      },
    ],
    detailBullets: [
      {
        text: 'Kemenperin menaikkan kuota bantuan potongan Rp7 juta per unit untuk tahun berjalan.',
        highlights: ['Rp7 juta per unit'],
      },
      {
        text: 'Syarat TKDN minimal 40 persen tetap diberlakukan bagi produsen dalam negeri.',
        highlights: ['TKDN minimal 40 persen'],
      },
    ],
    sources: [
      {
        id: 'source-cnn',
        name: 'CNN Indonesia',
        time: '12:00 WIB',
        gist: 'Menjelaskan mekanisme verifikasi NIK pembeli pertama dan perluasan akses bagi pelaku UMKM.',
        url: 'https://www.cnnindonesia.com/ekonomi',
      },
      {
        id: 'source-detik',
        name: 'Detik',
        time: '11:20 WIB',
        gist: 'Merangkum daftar merek motor listrik lokal yang memenuhi syarat TKDN minimal 40 persen.',
        url: 'https://oto.detik.com',
      },
    ],
    sampleQ: 'Berapa besaran potongan dan syarat TKDN-nya?',
    sampleA:
      'Bantuan potongan tetap Rp7 juta per unit dengan syarat Tingkat Komponen Dalam Negeri (TKDN) minimal 40 persen.',
    sampleHighlights: ['Rp7 juta per unit', 'TKDN) minimal 40 persen'],
    sampleCitations: ['source-cnn', 'source-detik'],
    keywords: ['motor', 'listrik', 'insentif', 'umkm', 'tkdn', '7 juta', 'kemenperin'],
    groundedAnswer:
      'Insentif motor listrik sebesar Rp7 juta per unit diperluas untuk pembeli pertama dan UMKM, dengan syarat produsen memenuhi TKDN minimal 40%.',
    groundedHighlights: ['Rp7 juta per unit', 'TKDN minimal 40%'],
  },
  sum_ev2: {
    id: 'sum_ev2',
    category: 'BISNIS',
    categorySlug: 'bisnis',
    time: '11:10 WIB',
    updated: '11:10 WIB · 2 SUMBER',
    date: '6 DES 2026',
    inBeranda: false,
    headline: 'PLN Tambah 450 Titik SPKLU Cepat di Jalur Tol Trans Jawa',
    feedBullets: [
      {
        text: 'Pengisian cepat 100 kW ditargetkan memangkas antrean pengemudi jarak jauh.',
        highlights: ['100 kW'],
      },
      {
        text: 'Tarif pengisian daya terintegrasi langsung melalui aplikasi PLN Mobile.',
        highlights: ['PLN Mobile'],
      },
    ],
    detailBullets: [
      {
        text: 'Pengisian cepat 100 kW ditargetkan memangkas antrean pengemudi jarak jauh.',
        highlights: ['100 kW'],
      },
      {
        text: 'Tarif pengisian daya terintegrasi langsung melalui aplikasi PLN Mobile.',
        highlights: ['PLN Mobile'],
      },
    ],
    sources: [
      {
        id: 'source-antara',
        name: 'ANTARA',
        time: '11:10 WIB',
        gist: 'Menyebut penempatan SPKLU diprioritaskan di rest area padat lalu lintas Trans Jawa.',
        url: 'https://www.antaranews.com/ekonomi',
      },
      {
        id: 'source-detik',
        name: 'Detik',
        time: '10:15 WIB',
        gist: 'Menyoroti integrasi pembayaran dan pemantauan antrean pengisian melalui aplikasi PLN Mobile.',
        url: 'https://finance.detik.com',
      },
    ],
    sampleQ: 'Bagaimana cara bayar pengisian di SPKLU baru?',
    sampleA:
      'Tarif pengisian cepat 100 kW terintegrasi langsung melalui aplikasi PLN Mobile, yang juga memantau titik rest area Trans Jawa.',
    sampleHighlights: ['100 kW', 'PLN Mobile'],
    sampleCitations: ['source-detik', 'source-antara'],
    keywords: ['pln', 'spklu', 'tol', 'jawa', '100 kw', 'mobile', 'pengisian'],
    groundedAnswer:
      'PLN menambah 450 titik SPKLU cepat 100 kW di Trans Jawa dengan tarif dan pembayaran terintegrasi di aplikasi PLN Mobile.',
    groundedHighlights: ['450 titik SPKLU cepat 100 kW', 'PLN Mobile'],
  },
};

export const DEFAULT_PINS = {
  sum_002: true,
  sum_003: true,
};

export const DEFAULT_CHAT_PINS = [
  {
    id: 'chat_seed_1',
    articleId: 'sum_001',
    title: 'Dampak BI-Rate 6,00% terhadap cicilan KPR bulan ini',
    date: '6 DES 2026',
  },
  {
    id: 'chat_seed_2',
    articleId: 'sum_003',
    title: 'Aturan verifikasi sumber pada pedoman AI Komdigi',
    date: '6 DES 2026',
  },
];

export function createCustomTopicArticle(query) {
  const cleanQuery = query.trim();
  const slug = cleanQuery
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);
  const id = `sum_custom_${slug || 'topik'}_${Date.now().toString(36)}`;

  return {
    id,
    category: 'TOPIK KUSTOM',
    categorySlug: 'kustom',
    time: '12:00 WIB',
    updated: '12:00 WIB · 3 SUMBER',
    date: '6 DES 2026',
    inBeranda: false,
    headline: `Perkembangan Terbaru Terkait ${cleanQuery} dari Sumber Terverifikasi`,
    feedBullets: [
      {
        text: 'Sintesis lintas redaksi menyoroti kebijakan pemerintah dan dampaknya terhadap publik.',
        highlights: ['Sintesis lintas redaksi', 'dampaknya terhadap publik'],
      },
      {
        text: 'Pembaruan terakhir terverifikasi dari kanal berita nasional hari ini pukul 12:00 WIB.',
        highlights: ['12:00 WIB'],
      },
    ],
    detailBullets: [
      {
        text: `Sintesis lintas redaksi mengenai ${cleanQuery} menyoroti kebijakan pemerintah dan dampaknya terhadap publik.`,
        highlights: [cleanQuery, 'kebijakan pemerintah'],
      },
      {
        text: 'Pembaruan terakhir terverifikasi dari tiga kanal berita nasional hari ini pukul 12:00 WIB.',
        highlights: ['12:00 WIB'],
      },
    ],
    sources: [
      {
        id: 'source-antara',
        name: 'ANTARA',
        time: '12:00 WIB',
        gist: `Laporan terkini mengenai ${cleanQuery} berdasarkan rilis resmi dan keterangan narasumber utama.`,
        url: 'https://www.antaranews.com',
      },
      {
        id: 'source-cnn',
        name: 'CNN Indonesia',
        time: '11:35 WIB',
        gist: `Analisis implikasi ekonomi dan respons pelaku industri terkait ${cleanQuery}.`,
        url: 'https://www.cnnindonesia.com',
      },
      {
        id: 'source-detik',
        name: 'Detik',
        time: '11:05 WIB',
        gist: `Ringkasan poin penting dan kronologi perkembangan terbaru ${cleanQuery}.`,
        url: 'https://news.detik.com',
      },
    ],
    sampleQ: `Apa poin paling penting terkait ${cleanQuery} hari ini?`,
    sampleA: `Berdasarkan sintesis ANTARA, CNN Indonesia, dan Detik, sorotan utama pada topik ${cleanQuery} adalah dampaknya terhadap publik dan langkah kebijakan terbaru.`,
    sampleHighlights: [cleanQuery, 'dampaknya terhadap publik'],
    sampleCitations: ['source-antara', 'source-cnn'],
    keywords: cleanQuery
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 2)
      .concat(['kebijakan', 'publik', 'sumber', 'poin', 'terbaru']),
    groundedAnswer: `Menurut rangkuman lintas redaksi terkait ${cleanQuery}, pembaruan per pukul 12:00 WIB menekankan implementasi kebijakan dan respons publik dari sumber terverifikasi.`,
    groundedHighlights: [cleanQuery, '12:00 WIB'],
  };
}
