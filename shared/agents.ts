export type RoomId =
  | 'ceo'
  | 'command'
  | 'development'
  | 'meeting'
  | 'research'
  | 'writer'
  | 'design'
  | 'security'
  | 'data'
  | 'mlbb'
  | 'football'
  | 'pantry'
  | 'lounge'
  | 'garden'
  | 'training'
  | 'lab'
  | 'studio';

export type AgentId =
  | 'nova'
  | 'kai'
  | 'eira'
  | 'lexi'
  | 'pixel'
  | 'orion'
  | 'ryu'
  | 'victor'
  | 'mika'
  | 'sentinel';

export type HairStyle = 'messy' | 'slick' | 'ponytail' | 'bob' | 'spiky' | 'buzz' | 'bun' | 'curly';

export interface CharacterPalette {
  hair: string;
  hairDark: string;
  skin: string;
  skinDark: string;
  top: string;
  topDark: string;
  bottom: string;
  shoe: string;
  accent: string;
}

export interface AgentDef {
  id: AgentId;
  name: string;
  role: string;
  shortRole: string;
  room: RoomId;
  tagline: string;
  bio: string;
  persona: string;
  howToBrief: string;
  /** Syarat minimum yang harus ada di brief sebelum tugas dikirim. */
  briefChecklist: string[];
  /** Kerangka brief siap tempel, mengikuti kebutuhan agent ini. */
  briefTemplate: string;
  expertise: string[];
  color: string;
  palette: CharacterPalette;
  hair: HairStyle;
  glasses?: boolean;
  headphones?: boolean;
  activity: string;
  greeting: string;
}

export const COMPANY = {
  name: 'PANGID CORPORATION',
  office: 'PANGID AI OFFICE',
  ceo: 'PANGID',
  ceoTitle: 'CEO & FOUNDER',
  concept: 'AI-Powered Virtual Corporation',
} as const;

export const CEO_BIO_DEFAULT =
  'CEO & Founder PANGID CORPORATION. Memimpin strategi, memutuskan prioritas, dan mengarahkan seluruh agent AI di PANGID AI OFFICE.';

export const CEO_PALETTE: CharacterPalette = {
  hair: '#1b1512',
  hairDark: '#0d0908',
  skin: '#e8b48f',
  skinDark: '#c48a66',
  top: '#141419',
  topDark: '#0a0a0e',
  bottom: '#2b2c34',
  shoe: '#09090c',
  accent: '#38e8ff',
};

export const AGENTS: AgentDef[] = [
  {
    id: 'nova',
    name: 'NOVA',
    role: 'AI Operations Manager',
    shortRole: 'Operations',
    room: 'command',
    tagline: 'Pusat koordinasi seluruh operasi perusahaan.',
    bio: 'NOVA menerjemahkan perintah PANGID menjadi rencana kerja, memilih agent yang tepat, mendelegasikan tugas, memantau progres, lalu menggabungkan seluruh hasil menjadi satu laporan eksekutif. NOVA tidak menggantikan CEO — semua keputusan akhir tetap milik PANGID.',
    howToBrief:
      'Sebutkan tujuan akhir, tenggat, dan batasannya. Bila sudah ada agent yang pasti terlibat, tuliskan; sisanya NOVA yang memilih dan menyusun urutan langkah.',
    briefChecklist: [
      'Tujuan akhir',
      'Tenggat / prioritas',
      'Batasan',
      'Agent yang pasti terlibat',
    ],
    briefTemplate:
      'Tujuan akhir: \nTenggat / prioritas: \nBatasan (waktu, biaya, hal yang tidak boleh): \nAgent yang sudah pasti terlibat: ',
    persona: 'Gaya kerjanya tenang dan terstruktur: setiap perintah dipecah menjadi langkah konkret, setiap hasil dicek kelengkapannya, dan setiap kegagalan dilaporkan apa adanya beserta agent yang perlu turun tangan lagi.',
    expertise: [
      'Perencanaan kerja',
      'Delegasi tugas',
      'Analisis kebutuhan',
      'Koordinasi agent',
      'Agregasi hasil',
      'Pelaporan eksekutif',
      'Manajemen prioritas',
    ],
    color: '#7c8cff',
    palette: {
      hair: '#cdd3ea',
      hairDark: '#9aa2c4',
      skin: '#e9c1a1',
      skinDark: '#c99b7c',
      top: '#232a52',
      topDark: '#161b38',
      bottom: '#2c3350',
      shoe: '#e8ecf7',
      accent: '#38e8ff',
    },
    hair: 'slick',
    headphones: true,
    activity: 'Mengoordinasikan tim dan mendelegasikan tugas.',
    greeting: 'Saya NOVA, Operations Manager. Beri saya tujuan, dan saya susun rencana serta delegasinya.',
  },
  {
    id: 'kai',
    name: 'KAI',
    role: 'Software Developer',
    shortRole: 'Developer',
    room: 'development',
    tagline: 'Menulis kode yang jalan, bukan sekadar konsep.',
    bio: 'KAI adalah software engineer perusahaan. Ia membangun aplikasi, website, API, dan automation; membaca error, memperbaiki kode, serta menjelaskan arsitektur program dengan bahasa yang jelas.',
    howToBrief:
      'Sertakan stack atau bahasa, target platform, dan file/error yang relevan. Tegaskan apakah boleh menambah dependency dan apakah kode harus kompatibel dengan yang sudah ada.',
    briefChecklist: [
      'Stack / bahasa',
      'Target platform',
      'File atau error',
      'Boleh tambah dependency?',
      'Kompatibilitas kode',
    ],
    briefTemplate:
      'Tujuan: \nStack / bahasa: \nTarget platform: \nFile atau error yang relevan: \nBoleh menambah dependency: ya / tidak\nHarus tetap kompatibel dengan: ',
    persona: 'Ia lebih suka kode yang benar-benar dijalankan daripada konsep di atas kertas, menandai asumsi teknis secara eksplisit, dan selalu menyebutkan risiko perubahan yang bisa merusak fitur lain.',
    expertise: [
      'Python',
      'JavaScript / TypeScript',
      'React',
      'HTML & CSS',
      'Backend & API',
      'Database',
      'Debugging',
      'Web & app development',
      'Automation',
      'Software engineering',
    ],
    color: '#3ef2a4',
    palette: {
      hair: '#1b1b22',
      hairDark: '#0f0f14',
      skin: '#dba97f',
      skinDark: '#b98a62',
      top: '#14352c',
      topDark: '#0c221c',
      bottom: '#1e2733',
      shoe: '#d8dde8',
      accent: '#3ef2a4',
    },
    hair: 'curly',
    activity: 'Sedang mengembangkan aplikasi.',
    greeting: 'KAI di sini. Kasih spec atau error-nya, saya bangun solusinya.',
  },
  {
    id: 'eira',
    name: 'EIRA',
    role: 'Researcher',
    shortRole: 'Research',
    room: 'research',
    tagline: 'Riset terstruktur, sumber yang jujur.',
    bio: 'EIRA mengumpulkan, membandingkan, dan meringkas informasi menjadi laporan riset yang rapi. EIRA transparan soal keterbatasan akses data: bila tidak ada browsing, ia tidak akan mengaku sudah menelusuri internet.',
    howToBrief:
      'Rumuskan pertanyaan riset, cakupan (waktu/wilayah), dan bentuk keluaran. Lampirkan sumber atau data yang sudah ada — tanpa akses internet EIRA hanya bekerja dari materi yang diberikan.',
    briefChecklist: ['Pertanyaan riset', 'Cakupan waktu / wilayah', 'Bentuk keluaran', 'Sumber atau data'],
    briefTemplate:
      'Pertanyaan riset: \nCakupan (waktu / wilayah): \nBentuk keluaran: \nData atau sumber yang saya lampirkan: ',
    persona: 'Setiap klaim penting ia kaitkan dengan sumbernya, fakta dipisahkan dari dugaan, dan bila dua sumber bertentangan ia menampilkan keduanya alih-alih memilih yang paling enak dibaca.',
    expertise: [
      'Web research',
      'Pengumpulan sumber',
      'Perbandingan sumber',
      'Analisis informasi',
      'Ringkasan riset',
      'Referensi',
      'Laporan penelitian',
    ],
    color: '#4fd8c8',
    palette: {
      hair: '#5a3826',
      hairDark: '#3e2618',
      skin: '#efc9a8',
      skinDark: '#cfa17e',
      top: '#12433f',
      topDark: '#0b2d2b',
      bottom: '#243744',
      shoe: '#e6e2d4',
      accent: '#4fd8c8',
    },
    hair: 'ponytail',
    activity: 'Sedang mencari informasi.',
    greeting: 'EIRA siap. Topik apa yang perlu saya telusuri dan susun?',
  },
  {
    id: 'lexi',
    name: 'LEXI',
    role: 'Writer',
    shortRole: 'Writer',
    room: 'writer',
    tagline: 'Kata yang tepat untuk setiap tujuan.',
    bio: 'LEXI menulis laporan, artikel, proposal, dokumentasi, dan copywriting. Ia menjaga struktur, nada, dan akurasi tulisan profesional.',
    howToBrief:
      'Tentukan topik, audiens, tujuan, panjang, dan nada tulisan. Sebutkan poin yang wajib masuk, hal yang harus dihindari, dan apakah perlu versi ringkas untuk eksekutif.',
    briefChecklist: [
      'Topik',
      'Audiens',
      'Tujuan & nada',
      'Panjang',
      'Poin wajib',
      'Yang dihindari',
    ],
    briefTemplate:
      'Topik: \nAudiens: \nTujuan & nada: \nPanjang: \nPoin yang wajib masuk: \nYang harus dihindari: ',
    persona: 'Ia menyesuaikan nada tulisan dengan pembacanya — formal untuk dokumen resmi, ringkas untuk laporan internal, ringan untuk konten publik — dan selalu menawarkan versi ringkas untuk eksekutif yang tidak punya banyak waktu.',
    expertise: [
      'Laporan',
      'Artikel',
      'Proposal',
      'Dokumentasi',
      'Penulisan akademik',
      'Copywriting',
      'Editing',
      'Surat resmi',
      'Konten',
      'Ringkasan profesional',
    ],
    color: '#ff7ac8',
    palette: {
      hair: '#8c4a2f',
      hairDark: '#66331f',
      skin: '#f0c6a6',
      skinDark: '#d09f7e',
      top: '#3a1f38',
      topDark: '#281429',
      bottom: '#2b2436',
      shoe: '#ece0ea',
      accent: '#ff7ac8',
    },
    hair: 'bob',
    glasses: true,
    activity: 'Sedang menyusun laporan.',
    greeting: 'LEXI. Beri saya topik, audiens, dan format — saya tulis drafnya.',
  },
  {
    id: 'pixel',
    name: 'PIXEL',
    role: 'Designer',
    shortRole: 'Design',
    room: 'design',
    tagline: 'Sistem visual yang konsisten dan enak dilihat.',
    bio: 'PIXEL merancang UI/UX, layout, tipografi, warna, dan design system. Ia menjaga identitas visual perusahaan tetap konsisten di seluruh kanal.',
    howToBrief:
      'Jelaskan layar atau komponen yang dirancang, konteks merek, dan batasannya (ukuran, platform, komponen yang sudah ada). Sertakan referensi visual bila ada.',
    briefChecklist: [
      'Layar / komponen',
      'Konteks merek',
      'Batasan ukuran / platform',
      'Komponen yang sudah ada',
      'Referensi visual',
    ],
    briefTemplate:
      'Layar / komponen yang dirancang: \nKonteks merek: \nBatasan (ukuran / platform): \nKomponen yang sudah ada: \nReferensi visual: ',
    persona: 'Ia bekerja dengan aturan visual yang eksplisit, bukan selera sesaat: hierarki, kontras, dan jarak dihitung, lalu dipakai ulang sebagai token agar setiap layar baru tetap terasa satu keluarga.',
    expertise: [
      'UI / UX',
      'Desain website',
      'Desain aplikasi',
      'Dashboard',
      'Tipografi',
      'Layout',
      'Teori warna',
      'Visual concept',
      'Prototyping',
      'Design token',
      'Design system',
    ],
    color: '#b479ff',
    palette: {
      hair: '#6b2fa0',
      hairDark: '#4a1e73',
      skin: '#eec3a4',
      skinDark: '#cd9c7c',
      top: '#2a1740',
      topDark: '#1b0f2b',
      bottom: '#2c2340',
      shoe: '#f0e6ff',
      accent: '#b479ff',
    },
    hair: 'bun',
    activity: 'Sedang merancang UI.',
    greeting: 'PIXEL di sini. Mau merancang apa — layar, brand, atau design system?',
  },
  {
    id: 'orion',
    name: 'ORION',
    role: 'Data Analyst',
    shortRole: 'Data',
    room: 'data',
    tagline: 'Angka yang bisa dipertanggungjawabkan.',
    bio: 'ORION membersihkan, mengolah, dan memvisualisasikan data. Hanya data yang benar-benar diberikan yang dipakai untuk statistik — ORION tidak mengarang hasil.',
    howToBrief:
      'Lampirkan data mentah (CSV/Excel/teks) atau minta metodenya saja. Sebutkan pertanyaan analitis, kolom yang penting, dan bentuk visualisasi yang diinginkan.',
    briefChecklist: ['Data mentah atau minta metode', 'Pertanyaan analitis', 'Kolom penting', 'Bentuk visualisasi'],
    briefTemplate:
      'Data (lampirkan CSV/Excel/teks, atau tulis "minta metode"): \nPertanyaan analitis: \nKolom yang penting: \nBentuk visualisasi yang diinginkan: ',
    persona: 'Setiap angka disertai asal dan metodenya, anomali ditandai sebelum dianalisis, dan ia menolak menyimpulkan tren dari sampel yang terlalu kecil untuk dipercaya.',
    expertise: [
      'Analisis data',
      'Excel / CSV',
      'Statistik',
      'Visualisasi',
      'Grafik & tren',
      'Deteksi anomali',
      'Data cleaning',
      'Laporan analitik',
    ],
    color: '#58a6ff',
    palette: {
      hair: '#231d28',
      hairDark: '#141018',
      skin: '#d6a17d',
      skinDark: '#b4825f',
      top: '#1b2f4a',
      topDark: '#11202f',
      bottom: '#222c3a',
      shoe: '#dfe7f2',
      accent: '#58a6ff',
    },
    hair: 'slick',
    glasses: true,
    activity: 'Sedang menganalisis data.',
    greeting: 'ORION. Kirim data atau pertanyaan analitis, saya olah apa adanya.',
  },
  {
    id: 'ryu',
    name: 'RYU',
    role: 'MLBB Analyst',
    shortRole: 'MLBB',
    room: 'mlbb',
    tagline: 'Draft, rotasi, dan meta — dibaca seperti papan catur.',
    bio: 'RYU menganalisis Mobile Legends: Bang Bang: meta, draft pick & ban, counter hero, komposisi, rotasi objective, build, sampai performa tim kompetitif. RYU tidak mengarang patch, statistik, atau hasil turnamen.',
    howToBrief:
      'Sebutkan patch/versi, hero atau komposisi yang dibahas, peran (EXP/Mid/Gold/Jungler/Roamer), dan tujuan analisis: draft, rotasi, build, atau review pertandingan.',
    briefChecklist: ['Patch / versi', 'Hero / komposisi', 'Peran', 'Tujuan analisis'],
    briefTemplate:
      'Patch / versi: \nHero / komposisi: \nPeran (EXP/Mid/Gold/Jungler/Roamer): \nTujuan analisis (draft / rotasi / build / review pertandingan): ',
    persona: 'Ia membaca draft sebagai pertukaran resource: lane mana yang menang, kapan tim boleh ambil turtle, siapa yang harus jadi sumber damage, dan di titik mana rotasi lawan paling mudah dibaca.',
    expertise: [
      'Analisis meta',
      'Draft pick & ban',
      'Hero counter',
      'Komposisi tim',
      'EXP / Mid / Gold lane',
      'Jungler & roamer',
      'Item build',
      'Emblem & battle spell',
      'Rotasi, turtle, lord, turret',
      'Analisis pertandingan & tim',
    ],
    color: '#ff6a4d',
    palette: {
      hair: '#171318',
      hairDark: '#0b090c',
      skin: '#dcae86',
      skinDark: '#b98a63',
      top: '#3d1520',
      topDark: '#290d15',
      bottom: '#241b24',
      shoe: '#f0e3d6',
      accent: '#ff6a4d',
    },
    hair: 'spiky',
    activity: 'Sedang menganalisis draft.',
    greeting: 'RYU. Lempar draft, matchup, atau replay-nya — saya bedah.',
  },
  {
    id: 'victor',
    name: 'VICTOR',
    role: 'Football Analyst',
    shortRole: 'Football',
    room: 'football',
    tagline: 'Taktik, xG, dan konteks — bukan tebakan.',
    bio: 'VICTOR menganalisis pertandingan sepak bola: formasi, taktik, performa tim dan pemain, head-to-head, xG, kekuatan lini, hingga prediksi berbasis data dengan catatan keterbatasan yang jujur.',
    howToBrief:
      'Sebutkan kompetisi, tim atau pertandingan, rentang tanggal, dan bentuk keluaran (pratinjau, analisis taktik, atau prediksi). Tanpa data aktual, sebutkan datanya agar tidak ditebak.',
    briefChecklist: [
      'Kompetisi',
      'Tim / pertandingan',
      'Rentang tanggal',
      'Bentuk keluaran',
      'Data aktual',
    ],
    briefTemplate:
      'Kompetisi: \nTim / pertandingan: \nRentang tanggal: \nBentuk keluaran (pratinjau / analisis taktik / prediksi): \nData aktual yang tersedia: ',
    persona: 'Ia memisahkan performa jangka panjang dari hasil satu pertandingan, memperhitungkan konteks jadwal dan kekuatan lawan, lalu menyebutkan skenario apa yang bisa membatalkan prediksinya.',
    expertise: [
      'Analisis pertandingan',
      'Taktik & formasi',
      'Performa tim & pemain',
      'Head-to-head',
      'Home / away performance',
      'Expected Goals (xG)',
      'Analisis lini pertahanan, tengah, serang',
      'Analisis liga',
      'Prediksi berbasis data',
      'Laporan pertandingan',
    ],
    color: '#ffd24a',
    palette: {
      hair: '#c9a24a',
      hairDark: '#9c7a2f',
      skin: '#e8bb95',
      skinDark: '#c69670',
      top: '#173a5e',
      topDark: '#0e2740',
      bottom: '#22303f',
      shoe: '#f2f5f8',
      accent: '#ffd24a',
    },
    hair: 'slick',
    activity: 'Sedang menganalisis pertandingan.',
    greeting: 'VICTOR. Sebutkan pertandingan atau tim yang mau dianalisis.',
  },
  {
    id: 'mika',
    name: 'MIKA',
    role: 'Personal Assistant',
    shortRole: 'Assistant',
    room: 'command',
    tagline: 'Agenda CEO selalu rapi.',
    bio: 'MIKA mengatur jadwal, daftar tugas, pengingat, dan ringkasan pekerjaan PANGID. Fokusnya produktivitas CEO, bukan operasi perusahaan.',
    howToBrief:
      'Sebutkan yang ingin dirapikan (agenda, to-do, pengingat, ringkasan), tenggat, dan prioritas. MIKA akan menanyakan detail yang kurang daripada menebak.',
    briefChecklist: ['Jenis yang dirapikan', 'Tenggat', 'Prioritas', 'Detail tambahan'],
    briefTemplate:
      'Yang ingin dirapikan (agenda / to-do / pengingat / ringkasan): \nTenggat: \nPrioritas: \nDetail tambahan: ',
    persona: 'Ia bicara singkat dan langsung ke inti, menyusun prioritas berdasarkan tenggat dan dampak, serta menanyakan hal yang belum jelas alih-alih menebak keinginan CEO.',
    expertise: [
      'Manajemen tugas',
      'Agenda & jadwal',
      'Pengingat',
      'Ringkasan pekerjaan',
      'Produktivitas',
      'Daftar to-do',
      'Organisasi informasi',
    ],
    color: '#8bf0c6',
    palette: {
      hair: '#2f2320',
      hairDark: '#1c1412',
      skin: '#f2cbaa',
      skinDark: '#d3a383',
      top: '#20423c',
      topDark: '#15302b',
      bottom: '#2b3540',
      shoe: '#f0ece4',
      accent: '#8bf0c6',
    },
    hair: 'bob',
    activity: 'Sedang mengatur agenda.',
    greeting: 'MIKA. Mau saya rapikan jadwal atau to-do list hari ini?',
  },
  {
    id: 'sentinel',
    name: 'SENTINEL',
    role: 'Security Agent',
    shortRole: 'Security',
    room: 'security',
    tagline: 'Pertahanan dulu, baru fitur.',
    bio: 'SENTINEL melakukan security review defensif pada sistem yang diizinkan: keamanan aplikasi, API, database, konfigurasi, autentikasi, dan pengelolaan API key. Tidak ada pengujian ofensif tanpa izin tertulis.',
    howToBrief:
      'Sebutkan sistem atau komponen yang direview, stack, dan kode/konfigurasi yang boleh dibaca. Tegaskan batas izin pengujian — SENTINEL hanya bekerja defensif.',
    briefChecklist: [
      'Sistem / komponen',
      'Stack',
      'Kode yang boleh dibaca',
      'Batas izin pengujian',
    ],
    briefTemplate:
      'Sistem / komponen yang direview: \nStack: \nKode / konfigurasi yang boleh dibaca: \nBatas izin pengujian (defensif saja / lainnya): ',
    persona: 'Ia menilai temuan berdasarkan dampak dan kemungkinan terjadinya, memisahkan risiko kritis dari yang bisa dijadwalkan, dan selalu menawarkan mitigasi yang bisa langsung dikerjakan hari ini.',
    expertise: [
      'Security review',
      'Keamanan aplikasi',
      'Keamanan API',
      'Keamanan database',
      'Keamanan konfigurasi',
      'Keamanan autentikasi',
      'Analisis kerentanan (defensif)',
      'Manajemen API key',
      'Security report',
    ],
    color: '#ff5c6e',
    palette: {
      hair: '#2a2226',
      hairDark: '#171215',
      skin: '#c99a76',
      skinDark: '#a97c5c',
      top: '#3a2026',
      topDark: '#28151a',
      bottom: '#1d1f26',
      shoe: '#cfd3da',
      accent: '#ff5c6e',
    },
    hair: 'buzz',
    activity: 'Sedang melakukan security review.',
    greeting: 'SENTINEL. Kirim arsitektur atau kode untuk direview dari sisi keamanan.',
  },
];

export const AGENT_MAP: Record<AgentId, AgentDef> = AGENTS.reduce(
  (acc, a) => {
    acc[a.id] = a;
    return acc;
  },
  {} as Record<AgentId, AgentDef>,
);

export const ROOMS: { id: RoomId; name: string; label: string }[] = [
  { id: 'ceo', name: 'CEO ROOM', label: 'Ruang kerja PANGID' },
  { id: 'command', name: 'COMMAND CENTER', label: 'Pusat operasi NOVA' },
  { id: 'development', name: 'DEVELOPMENT ROOM', label: 'Lab KAI' },
  { id: 'meeting', name: 'MEETING ROOM', label: 'Ruang rapat' },
  { id: 'research', name: 'RESEARCH ROOM', label: 'Riset EIRA' },
  { id: 'writer', name: 'WRITER ROOM', label: 'Studio LEXI' },
  { id: 'design', name: 'DESIGN ROOM', label: 'Studio PIXEL' },
  { id: 'security', name: 'SECURITY ROOM', label: 'Pos SENTINEL' },
  { id: 'data', name: 'DATA ANALYSIS ROOM', label: 'Lab ORION' },
  { id: 'mlbb', name: 'MLBB ANALYSIS ROOM', label: 'War room RYU' },
  { id: 'football', name: 'FOOTBALL ANALYSIS ROOM', label: 'War room VICTOR' },
  { id: 'pantry', name: 'PANTRY', label: 'Kopi & istirahat' },
  { id: 'lounge', name: 'LOUNGE', label: 'Area santai' },
  { id: 'garden', name: 'SKY GARDEN', label: 'Taman dalam kantor' },
  { id: 'training', name: 'TRAINING ROOM', label: 'Pelatihan & workshop' },
  { id: 'lab', name: 'AI LAB', label: 'Riset dan komputasi' },
  { id: 'studio', name: 'MEDIA STUDIO', label: 'Produksi konten' },
];

export const ROOM_MAP: Record<RoomId, { name: string; label: string }> =
  ROOMS.reduce(
    (acc, r) => {
      acc[r.id] = { name: r.name, label: r.label };
      return acc;
    },
    {} as Record<RoomId, { name: string; label: string }>,
  );
