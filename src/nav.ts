export type PageId =
  | 'dashboard'
  | 'office'
  | 'command'
  | 'chat'
  | 'agents'
  | 'tasks'
  | 'archive'
  | 'activity'
  | 'meeting'
  | 'ai-settings'
  | 'settings';

export interface NavItem {
  id: PageId;
  label: string;
  icon: string;
  hint: string;
}

export const NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: 'dashboard', hint: 'Ringkasan perusahaan' },
  { id: 'office', label: 'Virtual Office', icon: 'office', hint: 'Kantor 3D & karakter' },
  { id: 'command', label: 'Command Center', icon: 'command', hint: 'Perintah NOVA' },
  { id: 'chat', label: 'AI Chat', icon: 'chat', hint: 'Chat langsung dengan agent' },
  { id: 'agents', label: 'Agents', icon: 'agents', hint: '10 AI agent' },
  { id: 'tasks', label: 'Tasks', icon: 'tasks', hint: 'Manajemen tugas' },
  { id: 'archive', label: 'Company Archive', icon: 'archive', hint: 'Hasil pekerjaan' },
  { id: 'activity', label: 'Activity Log', icon: 'activity', hint: 'Jejak aktivitas' },
  { id: 'meeting', label: 'Meeting Room', icon: 'meeting', hint: 'Rapat AI' },
  { id: 'ai-settings', label: 'AI Settings', icon: 'ai', hint: 'Provider & model' },
  { id: 'settings', label: 'Settings', icon: 'settings', hint: 'Preferensi aplikasi' },
];

export const PAGE_TITLE: Record<PageId, string> = {
  dashboard: 'Dashboard',
  office: 'Virtual Office',
  command: 'Command Center',
  chat: 'AI Chat',
  agents: 'Agents',
  tasks: 'Tasks',
  archive: 'Company Archive',
  activity: 'Activity Log',
  meeting: 'Meeting Room',
  'ai-settings': 'AI Settings',
  settings: 'Settings',
};

export const PAGE_SUBTITLE: Record<PageId, string> = {
  dashboard: 'Kondisi operasional PANGID CORPORATION secara real-time.',
  office: 'PANGID AI OFFICE — jelajahi kantor 3D, temui agent, beri perintah.',
  command: 'Beri instruksi bahasa natural, NOVA yang mendelegasikan.',
  chat: 'Percakapan langsung dengan setiap AI agent.',
  agents: 'Struktur organisasi dan profil seluruh AI agent.',
  tasks: 'Seluruh pekerjaan, status, dan hasilnya.',
  archive: 'Arsip laporan dan deliverable perusahaan.',
  activity: 'Log aktivitas nyata dari aplikasi.',
  meeting: 'Rapat multi-agent dengan notulen otomatis.',
  'ai-settings': 'Hubungkan provider AI dan atur model per agent.',
  settings: 'Simulasi, tampilan, dan preferensi kantor.',
};
