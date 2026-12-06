// 1. Mock untuk GET /api/v1/topics (Halaman Preferensi)
export const mockTopicsResponse = {
  topics: [
    { slug: "nasional", name: "Nasional", description: "Kebijakan negara, dinamika parlemen, dan hukum." },
    { slug: "ekonomi", name: "Ekonomi", description: "Finansial, pasar modal, suku bunga BI, & makroekonomi." },
    { slug: "teknologi", name: "Teknologi", description: "Kecerdasan buatan, semikonduktor, & regulasi siber." },
    { slug: "internasional", name: "Internasional", description: "Hubungan bilateral dan geopolitik global." },
    { slug: "hiburan", name: "Hiburan", description: "Industri perfilman, musik, dan budaya populer." },
    { slug: "olahraga", name: "Olahraga", description: "Klasemen liga, turnamen bulu tangkis, dan F1." },
    { slug: "sains", name: "Sains", description: "Antariksa, riset lingkungan, dan penemuan lab." },
    { slug: "kesehatan", name: "Kesehatan", description: "Kesehatan publik, medis, dan kebijakan farmasi." }
  ]
};

// 2. Mock untuk GET /api/v1/pins (Halaman Tersimpan — Tab Artikel & Pesan AI Disematkan)
export const mockPinsResponse = {
  pins: [
    {
      pin_id: "pin_001",
      type: "summary",
      pinned_at: "2026-12-01T14:20:00+07:00",
      summary: {
        id: "sum_001",
        topic: "teknologi",
        topic_name: "Teknologi",
        title: "Komdigi Resmikan Pusat Data AI Nasional di Batam untuk Perkuat Infrastruktur Digital",
        bullets: [
          "Fasilitas berkapasitas 40 megawatt ditargetkan melayani riset model bahasa lokal dan startup AI.",
          "Kemenkeu dan Komdigi menyepakati insentif tax holiday 10 tahun bagi penyedia komputasi awan.",
          "Tahap uji coba operasional dimulai kuartal ketiga dengan menggandeng konsorsium 5 PTN."
        ],
        updated_at: "2026-12-01T12:00:00+07:00",
        sources: ["Kompas", "Detik", "ANTARA"]
      }
    },
    {
      pin_id: "pin_002",
      type: "summary",
      pinned_at: "2026-12-01T18:05:00+07:00",
      summary: {
        id: "sum_002",
        topic: "ekonomi",
        topic_name: "Ekonomi",
        title: "Bank Indonesia Pertahankan Suku Bunga Acuan di Level 5,75 Persen untuk Jaga Stabilitas Rupiah",
        bullets: [
          "RDG BI menilai tingkat suku bunga saat ini memadai untuk menahan inflasi di kisaran 2,5%.",
          "Nilai tukar rupiah menguat tipis 0,3% ke posisi Rp15.840 per dolar AS pasca pengumuman.",
          "Penyaluran kredit perbankan nasional tumbuh 10,8% secara tahunan pada sektor manufaktur dan UMKM."
        ],
        updated_at: "2026-12-01T12:00:00+07:00",
        sources: ["ANTARA", "Detik", "CNBC Indonesia"]
      }
    },
    {
      pin_id: "pin_003",
      type: "message",
      pinned_at: "2026-12-01T14:25:00+07:00",
      message: {
        id: "msg_104",
        session_id: "ses_001",
        summary_id: "sum_001",
        summary_title: "Komdigi Resmikan Pusat Data AI Nasional di Batam",
        question: "Apa dampak pusat data ini terhadap perlindungan data warga Indonesia?",
        answer: "Pusat data di Batam menerapkan kerangka data sovereignty terpadu, mewajibkan penyimpanan interaksi komputasi AI dan data identitas penduduk di server domestik sesuai UU PDP.",
        citations: [
          { source: "Kompas.com", url: "https://kompas.com/contoh-artikel" },
          { source: "ANTARA News", url: "https://antaranews.com/contoh-artikel" }
        ]
      }
    }
  ]
};

// 3. Mock untuk GET /api/v1/history (Halaman Tersimpan — Tab Riwayat Baca)
export const mockHistoryResponse = {
  items: [
    {
      history_id: "hist_01",
      read_at: "2026-12-02T09:15:00+07:00",
      summary: {
        id: "sum_001",
        topic: "teknologi",
        topic_name: "Teknologi",
        title: "Komdigi Resmikan Pusat Data AI Nasional di Batam untuk Perkuat Infrastruktur Digital",
        updated_at: "2026-12-02T12:00:00+07:00",
        sources: ["Kompas", "Detik", "ANTARA"]
      }
    },
    {
      history_id: "hist_02",
      read_at: "2026-12-01T20:40:00+07:00",
      summary: {
        id: "sum_003",
        topic: "nasional",
        topic_name: "Nasional",
        title: "KAI Tambah 14 Perjalanan Kereta Api Jarak Jauh Hadapi Lonjakan Penumpang Akhir Pekan",
        updated_at: "2026-12-01T12:00:00+07:00",
        sources: ["Kompas", "ANTARA"]
      }
    }
  ]
};