import { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type {
  Activity,
  AgentConfig,
  AgentId,
  ArchiveEntry,
  Job,
  JobStep,
  Meeting,
  Notification,
  Priority,
  BuiltinProviderId,
  ProviderId,
  ProviderStatus,
  Settings,
  Task,
  TaskStatus,
} from '../shared/types';
import { AGENTS, AGENT_MAP, CEO_BIO_DEFAULT, type AgentDef } from '../shared/agents';

const DB_DIR = path.resolve(import.meta.dir, '..', 'data');
mkdirSync(DB_DIR, { recursive: true });
const DB_PATH = process.env.PANGID_DB ?? process.env.PIXEL_DB ?? path.join(DB_DIR, 'pangid-office.db');

export const BUILTIN_PROVIDER_IDS: BuiltinProviderId[] = ['gemini', 'openai', 'openrouter', 'groq'];

export function isBuiltinProvider(id: string): id is BuiltinProviderId {
  return (BUILTIN_PROVIDER_IDS as string[]).includes(id);
}
export const db = new Database(DB_PATH, { create: true });
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS providers (
  id TEXT PRIMARY KEY,
  api_key TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  base_url TEXT NOT NULL DEFAULT '',
  label TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'openai',
  builtin INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'disconnected',
  last_tested TEXT,
  last_error TEXT,
  tokens_in INTEGER NOT NULL DEFAULT 0,
  tokens_out INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS provider_models (
  provider_id TEXT NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  model TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'manual',
  created_at TEXT NOT NULL,
  PRIMARY KEY (provider_id, model)
);
CREATE TABLE IF NOT EXISTS agent_configs (
  agent_id TEXT PRIMARY KEY,
  provider TEXT,
  model TEXT NOT NULL DEFAULT '',
  temperature REAL NOT NULL DEFAULT 0.7
);
CREATE TABLE IF NOT EXISTS agent_profiles (
  agent_id TEXT PRIMARY KEY,
  bio TEXT NOT NULL,
  persona TEXT NOT NULL,
  how_to_brief TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  agent_id TEXT NOT NULL,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  scope TEXT NOT NULL DEFAULT 'chat',
  task_id TEXT,
  usage_in INTEGER NOT NULL DEFAULT 0,
  usage_out INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ai_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  agent_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  task_id TEXT,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  latency_ms INTEGER NOT NULL DEFAULT 0,
  at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  priority TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT,
  result TEXT,
  logs TEXT NOT NULL DEFAULT '[]',
  source TEXT NOT NULL DEFAULT 'ceo',
  job_id TEXT
);
CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'system',
  at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  status TEXT NOT NULL,
  command TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  steps TEXT NOT NULL DEFAULT '[]',
  output TEXT,
  error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS meetings (
  id TEXT PRIMARY KEY,
  topic TEXT NOT NULL,
  participants TEXT NOT NULL,
  responses TEXT NOT NULL DEFAULT '[]',
  notes TEXT,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS archive (
  id TEXT PRIMARY KEY,
  task_id TEXT,
  agent_id TEXT NOT NULL,
  title TEXT NOT NULL,
  kind TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'info',
  read INTEGER NOT NULL DEFAULT 0,
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tasks_agent ON tasks(agent_id);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
CREATE INDEX IF NOT EXISTS idx_msg_agent ON messages(agent_id, scope);
CREATE INDEX IF NOT EXISTS idx_activity_at ON activity(at);
CREATE INDEX IF NOT EXISTS idx_ai_runs_agent ON ai_runs(agent_id, kind);
CREATE TABLE IF NOT EXISTS agent_profile_versions (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL,
  bio TEXT NOT NULL,
  persona TEXT NOT NULL,
  how_to_brief TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'edit',
  saved_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_profile_versions_agent ON agent_profile_versions(agent_id, saved_at);
CREATE TABLE IF NOT EXISTS agent_routing_history (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL,
  provider TEXT,
  model TEXT NOT NULL DEFAULT '',
  temperature REAL NOT NULL DEFAULT 0.7,
  source TEXT NOT NULL DEFAULT 'edit',
  saved_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_routing_history_agent ON agent_routing_history(agent_id, saved_at);
CREATE TABLE IF NOT EXISTS routing_run_provider_defaults (
  run_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  previous_model TEXT NOT NULL DEFAULT '',
  previous_active_model TEXT NOT NULL DEFAULT '',
  active_model_changed INTEGER NOT NULL DEFAULT 0,
  model TEXT NOT NULL DEFAULT '',
  saved_at TEXT NOT NULL,
  PRIMARY KEY (run_id, provider)
);
`);

// Satu kali "Cocokkan model" menulis banyak agent, jadi setiap baris membawa `run_id` yang sama
// supaya seluruh paket bisa dibatalkan sekaligus. Baris lama dibiarkan NULL.
const routingColumns = db.query('PRAGMA table_info(agent_routing_history)').all() as { name: string }[];
if (!routingColumns.some((column) => column.name === 'run_id')) {
  db.exec('ALTER TABLE agent_routing_history ADD COLUMN run_id TEXT');
}
db.exec('CREATE INDEX IF NOT EXISTS idx_routing_history_run ON agent_routing_history(run_id)');

// Migrasi provider lama: metadata kustom ditambahkan tanpa menghapus konfigurasi yang sudah ada.
const providerColumns = db.query('PRAGMA table_info(providers)').all() as { name: string }[];
if (!providerColumns.some((column) => column.name === 'label')) {
  db.exec(`ALTER TABLE providers ADD COLUMN label TEXT NOT NULL DEFAULT ''`);
}
if (!providerColumns.some((column) => column.name === 'kind')) {
  db.exec(`ALTER TABLE providers ADD COLUMN kind TEXT NOT NULL DEFAULT 'openai'`);
}
if (!providerColumns.some((column) => column.name === 'builtin')) {
  db.exec(`ALTER TABLE providers ADD COLUMN builtin INTEGER NOT NULL DEFAULT 0`);
}

// Migrasi untuk database lama: tambah kolom how_to_brief bila tabel sudah ada tapi kolomnya belum.
// Tabel baru sudah dibuat dengan kolom ini lewat CREATE TABLE di atas.
const profileTableExists = db
  .query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'agent_profiles'")
  .get() as { name: string } | null;
if (profileTableExists) {
  const profileColumns = db.query('PRAGMA table_info(agent_profiles)').all() as { name: string }[];
  if (!profileColumns.some((column) => column.name === 'how_to_brief')) {
    db.exec(`ALTER TABLE agent_profiles ADD COLUMN how_to_brief TEXT NOT NULL DEFAULT ''`);
  }
}

// Profil yang sudah ada sebelum fitur riwayat belum punya snapshot — simpan sekali sebagai versi awal.
db.exec(`
  INSERT INTO agent_profile_versions (id, agent_id, bio, persona, how_to_brief, source, saved_at)
  SELECT 'ver_' || lower(hex(randomblob(8))), p.agent_id, p.bio, p.persona, p.how_to_brief, 'initial', p.updated_at
  FROM agent_profiles p
  WHERE NOT EXISTS (SELECT 1 FROM agent_profile_versions v WHERE v.agent_id = p.agent_id)
`);

export const now = () => new Date().toISOString();

export function uid(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

const DEFAULT_SETTINGS: Settings = {
  activeProvider: 'gemini',
  activeModel: 'gemini-3.8-flash',
  simulationSpeed: 1,
  paused: false,
  audio: false,
  sfx: true,
  showLabels: true,
  scanlines: true,
  theme: 'dark',
  camera: { rotation: 0, zoom: 1.5, follow: true, targetX: 704, targetY: 480 },
  ceoPos: null,
  quality: 'auto',
  ceoOutfit: 'polo',
  ceoBio: CEO_BIO_DEFAULT,
};

export function getSettings(): Settings {
  const row = db.query('SELECT value FROM settings WHERE key = ?').get('app') as
    | { value: string }
    | null;
  if (!row) return { ...DEFAULT_SETTINGS };
  try {
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(row.value) as Partial<Settings>) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(patch: Partial<Settings>): Settings {
  const merged = { ...getSettings(), ...patch };
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
  ).run('app', JSON.stringify(merged));
  return merged;
}

/**
 * Penanda pencocokan model agent otomatis. Baris settings terpisah (bukan bagian objek Settings)
 * agar tidak ikut terkirim ke UI.
 */
const AGENT_AUTO_MATCH_KEY = 'agent_auto_match_at';

/** True bila pencocokan otomatis sudah pernah dijalankan (maksimal sekali seumur instalasi). */
export function isAgentAutoMatched(): boolean {
  return !!db.query('SELECT 1 FROM settings WHERE key = ?').get(AGENT_AUTO_MATCH_KEY);
}

export function markAgentAutoMatched(): void {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
  ).run(AGENT_AUTO_MATCH_KEY, now());
}

export interface ProviderRow {
  id: ProviderId;
  api_key: string;
  model: string;
  base_url: string;
  label: string;
  kind: 'gemini' | 'openai';
  builtin: number;
  status: string;
  last_tested: string | null;
  last_error: string | null;
  tokens_in: number;
  tokens_out: number;
}

export function getProviderRow(id: ProviderId): ProviderRow | null {
  return (db.query('SELECT * FROM providers WHERE id = ?').get(id) as ProviderRow) ?? null;
}

export function getAllProviders(): ProviderRow[] {
  return db.query('SELECT * FROM providers ORDER BY builtin DESC, rowid ASC').all() as ProviderRow[];
}

export function saveProvider(
  id: ProviderId,
  patch: Partial<
    Pick<ProviderRow, 'api_key' | 'model' | 'base_url' | 'label' | 'kind' | 'status' | 'last_tested' | 'last_error'>
  >,
): void {
  const existing = getProviderRow(id);
  if (!existing) {
    db.prepare(
      `INSERT INTO providers (id, api_key, model, base_url, label, kind, status, last_tested, last_error)
       VALUES (?,?,?,?,?,?,?,?,?)`,
    ).run(
      id,
      patch.api_key ?? '',
      patch.model ?? '',
      patch.base_url ?? '',
      patch.label ?? '',
      patch.kind ?? 'openai',
      patch.status ?? 'disconnected',
      patch.last_tested ?? null,
      patch.last_error ?? null,
    );
    return;
  }
  const next = { ...existing, ...patch };
  db.prepare(
    `UPDATE providers SET api_key=?, model=?, base_url=?, label=?, kind=?, status=?, last_tested=?, last_error=?
     WHERE id=?`,
  ).run(
    next.api_key,
    next.model,
    next.base_url,
    next.label,
    next.kind,
    next.status,
    next.last_tested,
    next.last_error,
    id,
  );
}

export interface ProviderModelRow {
  provider_id: string;
  model: string;
  source: 'catalog' | 'detected' | 'manual';
  created_at: string;
}

export function getProviderModels(id: ProviderId): ProviderModelRow[] {
  return db
    .query('SELECT * FROM provider_models WHERE provider_id = ? ORDER BY created_at ASC, rowid ASC')
    .all(id) as ProviderModelRow[];
}

export function addProviderModel(id: ProviderId, model: string, source: 'detected' | 'manual' = 'manual'): void {
  db.prepare(
    `INSERT INTO provider_models (provider_id, model, source, created_at) VALUES (?,?,?,?)
     ON CONFLICT(provider_id, model) DO UPDATE SET source=excluded.source`,
  ).run(id, model, source, now());
}

/**
 * Hapus satu model provider.
 * Model aktif provider dialihkan ke model tersisa, dan routing agent yang menunjuk model itu
 * dikosongkan agar agent kembali memakai default provider alih-alih gagal 404 saat dipakai.
 * `agentsReset` = jumlah config agent yang dibersihkan.
 */
export function deleteProviderModel(
  id: ProviderId,
  model: string,
): { removed: boolean; agentsReset: number } {
  const remove = db.transaction(() => {
    const { changes } = db
      .prepare('DELETE FROM provider_models WHERE provider_id = ? AND model = ?')
      .run(id, model);
    if (!changes) return { removed: false, agentsReset: 0 };

    const row = getProviderRow(id);
    if (row?.model === model) saveProvider(id, { model: getProviderModels(id)[0]?.model ?? '' });

    // Id agent terdampak dikumpulkan sebelum dihapus agar riwayatnya mencatat keadaan barunya.
    const affected = new Set<string>();
    for (const r of db
      .query('SELECT agent_id FROM agent_configs WHERE provider = ? AND model = ?')
      .all(id, model) as { agent_id: string }[]) {
      affected.add(r.agent_id);
    }
    const isDefault = getSettings().activeProvider === id;
    if (isDefault) {
      for (const r of db
        .query('SELECT agent_id FROM agent_configs WHERE provider IS NULL AND model = ?')
        .all(model) as { agent_id: string }[]) {
        affected.add(r.agent_id);
      }
    }

    let agentsReset = db
      .prepare("UPDATE agent_configs SET model = '' WHERE provider = ? AND model = ?")
      .run(id, model).changes;
    // Config tanpa provider mewarisi provider default — ikut dibersihkan bila provider ini default.
    if (isDefault) {
      agentsReset += db
        .prepare("UPDATE agent_configs SET model = '' WHERE provider IS NULL AND model = ?")
        .run(model).changes;
    }
    for (const agentId of affected) {
      const snap = routingSnapshot(agentId as AgentId);
      if (snap) addAgentRoutingVersion(agentId as AgentId, snap, 'cleanup');
    }
    return { removed: true, agentsReset };
  });
  return remove();
}

/** Ganti hasil deteksi lama, tetapi pertahankan model yang ditambahkan manual. */
export function replaceDetectedModels(id: ProviderId, models: string[]): void {
  const clean = [...new Set(models.map((m) => m.trim()).filter(Boolean))];
  const write = db.transaction(() => {
    db.prepare("DELETE FROM provider_models WHERE provider_id = ? AND source = 'detected'").run(id);
    for (const model of clean) addProviderModel(id, model, 'detected');
  });
  write();
}

function providerSlug(label: string): string {
  const slug = label
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  return slug || 'provider';
}

export function createCustomProvider(input: {
  label: string;
  baseUrl: string;
  apiKey: string;
  model?: string;
}): ProviderRow {
  const base = `custom-${providerSlug(input.label)}`;
  let id = base;
  let suffix = 2;
  while (getProviderRow(id)) id = `${base}-${suffix++}`;
  db.prepare(
    `INSERT INTO providers (id, api_key, model, base_url, label, kind, builtin, status)
     VALUES (?,?,?,?,?,?,0,?)`,
  ).run(id, input.apiKey, input.model ?? '', input.baseUrl, input.label, 'openai', 'disconnected');
  return getProviderRow(id)!;
}

/** Hapus provider kustom beserta model dan routing agent yang menunjuk ke sana. */
export function deleteCustomProvider(id: ProviderId): boolean {
  if (isBuiltinProvider(id) || !getProviderRow(id)) return false;
  const remove = db.transaction(() => {
    const affected = (
      db.query('SELECT agent_id FROM agent_configs WHERE provider = ?').all(id) as { agent_id: string }[]
    ).map((r) => r.agent_id);
    db.prepare('DELETE FROM providers WHERE id = ?').run(id);
    db.prepare("UPDATE agent_configs SET provider = NULL, model = '' WHERE provider = ?").run(id);
    for (const agentId of affected) {
      const snap = routingSnapshot(agentId as AgentId);
      if (snap) addAgentRoutingVersion(agentId as AgentId, snap, 'cleanup');
    }
  });
  remove();
  const settings = getSettings();
  if (settings.activeProvider === id) {
    const fallback = getProviderRow('gemini') ?? getAllProviders()[0];
    saveSettings({
      activeProvider: fallback?.id ?? 'gemini',
      activeModel: fallback?.model || PROVIDER_META.gemini.defaultModel,
    });
  }
  return true;
}

export function addTokenUsage(id: ProviderId, usageIn: number, usageOut: number): void {
  db.prepare('UPDATE providers SET tokens_in = tokens_in + ?, tokens_out = tokens_out + ? WHERE id = ?').run(
    usageIn,
    usageOut,
    id,
  );
}

export interface AIRunInput {
  agentId: AgentId;
  kind: string;
  taskId?: string | null;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
}

/** Catat satu panggilan AI yang berhasil: latensi + token per agent. */
export function addAIRun(run: AIRunInput): void {
  db.prepare(
    `INSERT INTO ai_runs (agent_id, kind, task_id, provider, model, input_tokens, output_tokens, latency_ms, at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    run.agentId,
    run.kind,
    run.taskId ?? null,
    run.provider,
    run.model,
    Math.max(0, Math.round(run.inputTokens)),
    Math.max(0, Math.round(run.outputTokens)),
    Math.max(0, Math.round(run.latencyMs)),
    now(),
  );
}

export interface AgentMetrics {
  /** Panggilan AI untuk tugas (kind = 'task'), dasar rata-rata di halaman profil. */
  taskRuns: number;
  avgLatencyMs: number | null;
  avgInputTokens: number | null;
  avgOutputTokens: number | null;
  /** Semua panggilan AI tercatat untuk agent ini (chat, tugas, rapat, perencanaan). */
  totalRuns: number;
}

const roundOrNull = (value: number | null | undefined): number | null =>
  value === null || value === undefined || Number.isNaN(value) ? null : Math.round(value);

export function getAgentMetrics(agentId: AgentId): AgentMetrics {
  const row = db
    .query(
      `SELECT COUNT(*) AS total,
              COALESCE(SUM(kind = 'task'), 0) AS taskRuns,
              AVG(CASE WHEN kind = 'task' THEN latency_ms END) AS latency,
              AVG(CASE WHEN kind = 'task' THEN input_tokens END) AS input,
              AVG(CASE WHEN kind = 'task' THEN output_tokens END) AS output
       FROM ai_runs WHERE agent_id = ?`,
    )
    .get(agentId) as {
    total: number;
    taskRuns: number;
    latency: number | null;
    input: number | null;
    output: number | null;
  };

  return {
    taskRuns: row.taskRuns,
    avgLatencyMs: roundOrNull(row.latency),
    avgInputTokens: roundOrNull(row.input),
    avgOutputTokens: roundOrNull(row.output),
    totalRuns: row.total,
  };
}

export interface AgentProfileOverride {
  bio: string;
  persona: string;
  howToBrief: string;
  updatedAt: string;
}

export function getAgentProfile(agentId: AgentId): AgentProfileOverride | null {
  const row = db
    .query('SELECT bio, persona, how_to_brief, updated_at FROM agent_profiles WHERE agent_id = ?')
    .get(agentId) as
    | { bio: string; persona: string; how_to_brief: string; updated_at: string }
    | null;
  return row
    ? { bio: row.bio, persona: row.persona, howToBrief: row.how_to_brief, updatedAt: row.updated_at }
    : null;
}

export type AgentProfileVersionSource = 'initial' | 'edit' | 'restore' | 'reset';

export interface AgentProfileVersion {
  id: string;
  bio: string;
  persona: string;
  howToBrief: string;
  source: AgentProfileVersionSource;
  savedAt: string;
}

const PROFILE_VERSIONS_KEPT = 50;

/** Simpan snapshot tanpa menduplikasi isi yang sama dengan versi terakhir. */
function addAgentProfileVersion(
  agentId: AgentId,
  profile: { bio: string; persona: string; howToBrief: string },
  source: AgentProfileVersionSource,
): void {
  const latest = db
    .query(
      'SELECT bio, persona, how_to_brief FROM agent_profile_versions WHERE agent_id = ? ORDER BY saved_at DESC, rowid DESC LIMIT 1',
    )
    .get(agentId) as { bio: string; persona: string; how_to_brief: string } | null;
  if (
    latest &&
    latest.bio === profile.bio &&
    latest.persona === profile.persona &&
    latest.how_to_brief === profile.howToBrief
  ) {
    return;
  }
  db.prepare(
    'INSERT INTO agent_profile_versions (id, agent_id, bio, persona, how_to_brief, source, saved_at) VALUES (?,?,?,?,?,?,?)',
  ).run(uid('ver'), agentId, profile.bio, profile.persona, profile.howToBrief, source, now());
  db.prepare(
    `DELETE FROM agent_profile_versions WHERE agent_id = ? AND id NOT IN (
       SELECT id FROM agent_profile_versions WHERE agent_id = ? ORDER BY saved_at DESC, rowid DESC LIMIT ?
     )`,
  ).run(agentId, agentId, PROFILE_VERSIONS_KEPT);
}

export function saveAgentProfile(
  agentId: AgentId,
  patch: { bio: string; persona: string; howToBrief: string },
  source: 'edit' | 'restore' = 'edit',
): AgentProfileOverride {
  const updatedAt = now();
  db.prepare(
    `INSERT INTO agent_profiles (agent_id, bio, persona, how_to_brief, updated_at) VALUES (?,?,?,?,?)
     ON CONFLICT(agent_id) DO UPDATE SET bio=excluded.bio, persona=excluded.persona,
       how_to_brief=excluded.how_to_brief, updated_at=excluded.updated_at`,
  ).run(agentId, patch.bio, patch.persona, patch.howToBrief, updatedAt);
  addAgentProfileVersion(agentId, patch, source);
  return { bio: patch.bio, persona: patch.persona, howToBrief: patch.howToBrief, updatedAt };
}

export function resetAgentProfile(agentId: AgentId): void {
  db.prepare('DELETE FROM agent_profiles WHERE agent_id = ?').run(agentId);
  const def = AGENT_MAP[agentId];
  addAgentProfileVersion(agentId, { bio: def.bio, persona: def.persona, howToBrief: def.howToBrief }, 'reset');
}

interface ProfileVersionRow {
  id: string;
  bio: string;
  persona: string;
  how_to_brief: string;
  source: string;
  saved_at: string;
}

function rowToProfileVersion(agentId: AgentId, row: ProfileVersionRow): AgentProfileVersion {
  return {
    id: row.id,
    bio: row.bio,
    persona: row.persona,
    // Snapshot dari DB lama bisa punya how_to_brief kosong; sama seperti effectiveAgent, itu berarti default.
    howToBrief: row.how_to_brief || AGENT_MAP[agentId].howToBrief,
    source: row.source as AgentProfileVersionSource,
    savedAt: row.saved_at,
  };
}

export function listAgentProfileVersions(agentId: AgentId): AgentProfileVersion[] {
  const rows = db
    .query(
      'SELECT id, bio, persona, how_to_brief, source, saved_at FROM agent_profile_versions WHERE agent_id = ? ORDER BY saved_at DESC, rowid DESC LIMIT ?',
    )
    .all(agentId, PROFILE_VERSIONS_KEPT) as ProfileVersionRow[];
  return rows.map((row) => rowToProfileVersion(agentId, row));
}

export function getAgentProfileVersion(agentId: AgentId, versionId: string): AgentProfileVersion | null {
  const row = db
    .query(
      'SELECT id, bio, persona, how_to_brief, source, saved_at FROM agent_profile_versions WHERE id = ? AND agent_id = ?',
    )
    .get(versionId, agentId) as ProfileVersionRow | null;
  return row ? rowToProfileVersion(agentId, row) : null;
}

/** Agent definition with the CEO's saved bio/persona/briefing overrides applied. */
export function effectiveAgent(agentId: AgentId): AgentDef {
  const def = AGENT_MAP[agentId];
  const override = getAgentProfile(agentId);
  if (!override) return def;
  return {
    ...def,
    bio: override.bio,
    persona: override.persona,
    // Baris lama (sebelum fitur ini) belum punya how_to_brief — pakai default kode.
    howToBrief: override.howToBrief || def.howToBrief,
  };
}

export function getAgentConfigs(): AgentConfig[] {
  const rows = db.query('SELECT * FROM agent_configs').all() as {
    agent_id: string;
    provider: string | null;
    model: string;
    temperature: number;
  }[];
  const map = new Map(rows.map((r) => [r.agent_id, r]));
  return AGENTS.map((a) => {
    const row = map.get(a.id);
    return {
      agentId: a.id,
      provider: (row?.provider as ProviderId | null) ?? null,
      model: row?.model ?? '',
      temperature: row?.temperature ?? 0.7,
    };
  });
}

export type AgentRoutingVersionSource = 'initial' | 'edit' | 'match' | 'revert' | 'cleanup';

export interface AgentRoutingVersion {
  id: string;
  agentId: AgentId;
  provider: ProviderId | null;
  model: string;
  temperature: number;
  source: AgentRoutingVersionSource;
  savedAt: string;
}

type RoutingSnapshot = { provider: string | null; model: string; temperature: number };

const ROUTING_VERSIONS_KEPT = 50;

function routingSnapshot(agentId: AgentId): RoutingSnapshot | null {
  return db.query('SELECT provider, model, temperature FROM agent_configs WHERE agent_id = ?').get(agentId) as
    | RoutingSnapshot
    | null;
}

/** Simpan snapshot routing tanpa menduplikasi isi yang sama dengan versi terakhir. */
function addAgentRoutingVersion(
  agentId: AgentId,
  snap: RoutingSnapshot,
  source: AgentRoutingVersionSource,
  runId: string | null = null,
): void {
  const latest = db
    .query(
      'SELECT provider, model, temperature FROM agent_routing_history WHERE agent_id = ? ORDER BY saved_at DESC, rowid DESC LIMIT 1',
    )
    .get(agentId) as RoutingSnapshot | null;
  if (
    latest &&
    (latest.provider ?? null) === (snap.provider ?? null) &&
    latest.model === snap.model &&
    latest.temperature === snap.temperature
  ) {
    return;
  }
  db.prepare(
    'INSERT INTO agent_routing_history (id, agent_id, provider, model, temperature, source, saved_at, run_id) VALUES (?,?,?,?,?,?,?,?)',
  ).run(uid('rt'), agentId, snap.provider, snap.model, snap.temperature, source, now(), runId);
  db.prepare(
    `DELETE FROM agent_routing_history WHERE agent_id = ? AND id NOT IN (
       SELECT id FROM agent_routing_history WHERE agent_id = ? ORDER BY saved_at DESC, rowid DESC LIMIT ?
     )`,
  ).run(agentId, agentId, ROUTING_VERSIONS_KEPT);
}

function routingRow(row: {
  id: string;
  agent_id: string;
  provider: string | null;
  model: string;
  temperature: number;
  source: string;
  saved_at: string;
}): AgentRoutingVersion {
  return {
    id: row.id,
    agentId: row.agent_id as AgentId,
    provider: (row.provider as ProviderId | null) ?? null,
    model: row.model,
    temperature: row.temperature,
    source: row.source as AgentRoutingVersionSource,
    savedAt: row.saved_at,
  };
}

export function listAgentRoutingVersions(agentId: AgentId): AgentRoutingVersion[] {
  const rows = db
    .query(
      'SELECT * FROM agent_routing_history WHERE agent_id = ? ORDER BY saved_at DESC, rowid DESC LIMIT ?',
    )
    .all(agentId, ROUTING_VERSIONS_KEPT) as Parameters<typeof routingRow>[0][];
  return rows.map(routingRow);
}

export function getAgentRoutingVersion(agentId: AgentId, versionId: string): AgentRoutingVersion | null {
  const row = db
    .query('SELECT * FROM agent_routing_history WHERE id = ? AND agent_id = ?')
    .get(versionId, agentId) as Parameters<typeof routingRow>[0] | null;
  return row ? routingRow(row) : null;
}

export interface RoutingRunStatus {
  runId: string;
  savedAt: string;
  total: number;
  /** Agent yang konfigurasinya masih sama dengan hasil pencocokan itu — yang masih bisa dibatalkan. */
  applicable: number;
}

export type RoutingRunSkipReason = 'changed';

export interface RoutingRunUndo {
  runId: string;
  /** Agent yang dikembalikan ke routing persis seperti sebelum pencocokan. */
  restored: AgentId[];
  /**
   * Agent yang belum punya routing sendiri sebelum pencocokan (baris pencocokan itu adalah
   * riwayat pertamanya). Keadaan sebelumnya adalah routing kosong yang mewarisi provider
   * default, jadi dikosongkan — bukan dibiarkan memakai hasil pencocokan.
   */
  reset: AgentId[];
  skipped: { agentId: AgentId; reason: RoutingRunSkipReason }[];
  /** Model default provider yang dikembalikan ke nilai sebelum perbaikan. */
  defaultsRestored: ProviderId[];
  /** Model default yang dilewati karena sudah diubah manual sesudah perbaikan. */
  defaultsSkipped: { provider: ProviderId; reason: RoutingRunSkipReason }[];
}

type RoutingRunRow = {
  rid: number;
  agent_id: string;
  provider: string | null;
  model: string;
  temperature: number;
  saved_at: string;
};

export function newRoutingRunId(): string {
  return uid('run');
}

type RoutingRunProviderDefaultRow = {
  provider: string;
  previous_model: string;
  previous_active_model: string;
  active_model_changed: number;
  model: string;
  saved_at: string;
};

function routingRunProviderDefaults(runId: string): RoutingRunProviderDefaultRow[] {
  return db
    .query(
      `SELECT provider, previous_model, previous_active_model, active_model_changed, model, saved_at
       FROM routing_run_provider_defaults WHERE run_id = ? ORDER BY provider`,
    )
    .all(runId) as RoutingRunProviderDefaultRow[];
}

/**
 * Catat perubahan model default provider dalam paket yang sama dengan routing agent, agar
 * "Batalkan pencocokan ini" juga mengembalikan model defaultnya. Agen yang tidak punya model
 * sendiri tetap mengikuti default, jadi perbaikan tidak menulis routing per agent.
 */
export function recordRunProviderDefault(
  runId: string,
  provider: ProviderId,
  input: {
    previousModel: string;
    previousActiveModel: string;
    activeModelChanged: boolean;
    model: string;
  },
): void {
  db.prepare(
    `INSERT INTO routing_run_provider_defaults
       (run_id, provider, previous_model, previous_active_model, active_model_changed, model, saved_at)
     VALUES (?,?,?,?,?,?,?)
     ON CONFLICT(run_id, provider) DO UPDATE SET
       previous_model=excluded.previous_model,
       previous_active_model=excluded.previous_active_model,
       active_model_changed=excluded.active_model_changed,
       model=excluded.model,
       saved_at=excluded.saved_at`,
  ).run(
    runId,
    provider,
    input.previousModel,
    input.previousActiveModel,
    input.activeModelChanged ? 1 : 0,
    input.model,
    now(),
  );
}

/** Apakah model default provider sekarang persis seperti yang ditulis paket itu. */
function stillAtProviderDefaultSnapshot(row: RoutingRunProviderDefaultRow): boolean {
  return (getProviderRow(row.provider as ProviderId)?.model ?? '') === row.model;
}

function routingRunRows(runId: string): RoutingRunRow[] {
  return db
    .query(
      'SELECT rowid AS rid, agent_id, provider, model, temperature, saved_at FROM agent_routing_history WHERE run_id = ? ORDER BY saved_at, rowid',
    )
    .all(runId) as RoutingRunRow[];
}

/** Apakah config agent sekarang persis seperti yang ditulis pencocokan itu. */
function stillAtRunSnapshot(agentId: AgentId, row: RoutingRunRow): boolean {
  const current = routingSnapshot(agentId);
  return (
    !!current &&
    (current.provider ?? null) === (row.provider ?? null) &&
    current.model === row.model &&
    current.temperature === row.temperature
  );
}

/**
 * Paket pencocokan terakhir beserta berapa perubahan yang masih bisa dikembalikan. Paket bisa
 * hanya berisi perubahan model default provider (tanpa routing agent), jadi kedua tabel dihitung.
 */
export function getLatestRoutingRun(): RoutingRunStatus | null {
  const latest = db
    .query(
      `SELECT run_id, saved_at FROM (
         SELECT run_id, saved_at, rowid AS rid FROM agent_routing_history WHERE run_id IS NOT NULL
         UNION ALL
         SELECT run_id, saved_at, rowid AS rid FROM routing_run_provider_defaults
       ) ORDER BY saved_at DESC, rid DESC LIMIT 1`,
    )
    .get() as { run_id: string; saved_at: string } | null;
  if (!latest) return null;
  const rows = routingRunRows(latest.run_id);
  const defaults = routingRunProviderDefaults(latest.run_id);
  return {
    runId: latest.run_id,
    savedAt: latest.saved_at,
    total: rows.length + defaults.length,
    applicable:
      rows.filter((row) => stillAtRunSnapshot(row.agent_id as AgentId, row)).length +
      defaults.filter(stillAtProviderDefaultSnapshot).length,
  };
}

/**
 * Kembalikan semua agent dari satu kali "Cocokkan model" ke keadaan sebelumnya.
 * Agent yang routing-nya sudah berubah sesudah pencocokan (mis. diubah manual) tidak disentuh,
 * supaya pembatalan paket lama tidak menimpa perubahan tangan pengguna.
 */
export function undoModelMatchRun(runId: string): RoutingRunUndo {
  const rows = routingRunRows(runId);
  const defaults = routingRunProviderDefaults(runId);
  if (!rows.length && !defaults.length) throw new Error('Paket pencocokan tidak ditemukan.');
  const undo: RoutingRunUndo = {
    runId,
    restored: [],
    reset: [],
    skipped: [],
    defaultsRestored: [],
    defaultsSkipped: [],
  };
  const apply = db.transaction(() => {
    for (const row of rows) {
      const agentId = row.agent_id as AgentId;
      if (!stillAtRunSnapshot(agentId, row)) {
        undo.skipped.push({ agentId, reason: 'changed' });
        continue;
      }
      const previous = db
        .query(
          `SELECT provider, model, temperature FROM agent_routing_history
           WHERE agent_id = ? AND (saved_at < ? OR (saved_at = ? AND rowid < ?))
           ORDER BY saved_at DESC, rowid DESC LIMIT 1`,
        )
        .get(agentId, row.saved_at, row.saved_at, row.rid) as RoutingSnapshot | null;
      if (!previous) {
        // Belum ada routing sebelumnya: kosongkan provider & model agar agent kembali mengikuti
        // provider default. Temperature tidak disentuh karena pencocokan tidak pernah mengubahnya.
        saveAgentConfig(agentId, { provider: null, model: '' }, 'revert');
        undo.reset.push(agentId);
        continue;
      }
      saveAgentConfig(
        agentId,
        {
          provider: (previous.provider as ProviderId | null) ?? null,
          model: previous.model,
          temperature: previous.temperature,
        },
        'revert',
      );
      undo.restored.push(agentId);
    }
    // Model default provider dikembalikan hanya bila belum diubah manual sesudah perbaikan.
    for (const row of defaults) {
      const provider = row.provider as ProviderId;
      if (!stillAtProviderDefaultSnapshot(row)) {
        undo.defaultsSkipped.push({ provider, reason: 'changed' });
        continue;
      }
      saveProvider(provider, { model: row.previous_model });
      const settings = getSettings();
      // Model aktif ikut dikembalikan bila perbaikan tadi menggantinya (provider itu default).
      if (
        row.active_model_changed &&
        settings.activeProvider === provider &&
        settings.activeModel === row.model
      ) {
        saveSettings({ activeModel: row.previous_active_model });
      }
      undo.defaultsRestored.push(provider);
    }
  });
  apply();
  return undo;
}

export function saveAgentConfig(
  agentId: AgentId,
  patch: Partial<AgentConfig>,
  source: AgentRoutingVersionSource = 'edit',
  runId: string | null = null,
): void {
  const existing = db.query('SELECT * FROM agent_configs WHERE agent_id = ?').get(agentId) as
    | { provider: string | null; model: string; temperature: number }
    | null;
  const next = {
    provider: patch.provider !== undefined ? patch.provider : (existing?.provider ?? null),
    model: patch.model !== undefined ? patch.model : (existing?.model ?? ''),
    temperature: patch.temperature !== undefined ? patch.temperature : (existing?.temperature ?? 0.7),
  };
  const changed =
    !existing ||
    (existing.provider ?? null) !== (next.provider ?? null) ||
    existing.model !== next.model ||
    existing.temperature !== next.temperature;
  // Routing lama harus tersimpan agar perubahan pertama (termasuk hasil "Cocokkan model")
  // masih bisa dikembalikan; config yang sudah ada sebelum fitur riwayat belum punya versi.
  if (existing && changed) {
    const { c } = db
      .query('SELECT COUNT(*) AS c FROM agent_routing_history WHERE agent_id = ?')
      .get(agentId) as { c: number };
    if (!c) addAgentRoutingVersion(agentId, existing, 'initial');
  }
  db.prepare(
    `INSERT INTO agent_configs (agent_id, provider, model, temperature) VALUES (?,?,?,?)
     ON CONFLICT(agent_id) DO UPDATE SET provider=excluded.provider, model=excluded.model, temperature=excluded.temperature`,
  ).run(agentId, next.provider, next.model, next.temperature);
  if (changed) addAgentRoutingVersion(agentId, next, source, runId);
}

export function logActivity(
  actor: string,
  action: string,
  detail = '',
  kind: Activity['kind'] = 'system',
): Activity {
  const at = now();
  const res = db
    .prepare('INSERT INTO activity (actor, action, detail, kind, at) VALUES (?,?,?,?,?)')
    .run(actor, action, detail, kind, at);
  return {
    id: Number(res.lastInsertRowid),
    actor,
    action,
    detail,
    kind,
    at,
  };
}

export function getActivity(limit = 60): Activity[] {
  return db.query('SELECT * FROM activity ORDER BY id DESC LIMIT ?').all(limit) as Activity[];
}

export function addNotification(
  title: string,
  body: string,
  kind: Notification['kind'] = 'info',
): void {
  db.prepare('INSERT INTO notifications (title, body, kind, read, at) VALUES (?,?,?,0,?)').run(
    title,
    body,
    kind,
    now(),
  );
}

export function getNotifications(limit = 20): Notification[] {
  const rows = db.query('SELECT * FROM notifications ORDER BY id DESC LIMIT ?').all(limit) as {
    id: number;
    title: string;
    body: string;
    kind: Notification['kind'];
    read: number;
    at: string;
  }[];
  return rows.map((r) => ({ ...r, read: !!r.read }));
}

export function markNotificationsRead(): void {
  db.prepare('UPDATE notifications SET read = 1').run();
}

export function addMessage(
  agentId: AgentId | 'nova',
  role: 'user' | 'assistant' | 'system',
  content: string,
  scope: 'chat' | 'task' = 'chat',
  taskId: string | null = null,
): void {
  db.prepare(
    'INSERT INTO messages (agent_id, role, content, scope, task_id, created_at) VALUES (?,?,?,?,?,?)',
  ).run(agentId, role, content, scope, taskId, now());
}

export interface StoredMessage {
  id: number;
  agent_id: string;
  role: string;
  content: string;
  scope: string;
  task_id: string | null;
  created_at: string;
}

export function getMessages(
  agentId: string,
  scope: 'chat' | 'task' | 'all' = 'chat',
  limit = 200,
): StoredMessage[] {
  if (scope === 'all') {
    return db
      .query('SELECT * FROM messages WHERE agent_id = ? ORDER BY id ASC LIMIT ?')
      .all(agentId, limit) as StoredMessage[];
  }
  return db
    .query('SELECT * FROM messages WHERE agent_id = ? AND scope = ? ORDER BY id ASC LIMIT ?')
    .all(agentId, scope, limit) as StoredMessage[];
}

export function clearMessages(agentId: string, scope: 'chat' | 'all' = 'chat'): void {
  if (scope === 'all') {
    db.prepare('DELETE FROM messages WHERE agent_id = ?').run(agentId);
  } else {
    db.prepare('DELETE FROM messages WHERE agent_id = ? AND scope = ?').run(agentId, scope);
  }
}

export interface TaskRow {
  id: string;
  title: string;
  description: string;
  agent_id: string;
  priority: string;
  status: string;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  result: string | null;
  logs: string;
  source: string;
  job_id: string | null;
}

export function rowToTask(row: TaskRow): Task {
  let logs: { at: string; text: string }[] = [];
  try {
    logs = JSON.parse(row.logs);
  } catch {
    logs = [];
  }
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    agentId: row.agent_id as AgentId,
    priority: row.priority as Priority,
    status: row.status as TaskStatus,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at,
    result: row.result,
    logs,
    source: row.source,
    jobId: row.job_id,
  };
}

export function createTask(input: {
  title: string;
  description: string;
  agentId: AgentId;
  priority?: Priority;
  source?: string;
  jobId?: string | null;
}): Task {
  const id = uid('tsk');
  const at = now();
  db.prepare(
    `INSERT INTO tasks (id, title, description, agent_id, priority, status, created_at, updated_at, logs, source, job_id)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(
    id,
    input.title,
    input.description,
    input.agentId,
    input.priority ?? 'normal',
    'pending',
    at,
    at,
    JSON.stringify([{ at, text: 'Tugas dibuat.' }]),
    input.source ?? 'ceo',
    input.jobId ?? null,
  );
  return getTask(id)!;
}

export function getTask(id: string): Task | null {
  const row = db.query('SELECT * FROM tasks WHERE id = ?').get(id) as TaskRow | null;
  return row ? rowToTask(row) : null;
}

export function listTasks(filter: { status?: string; agentId?: string; limit?: number } = {}): Task[] {
  const clauses: string[] = [];
  const params: string[] = [];
  if (filter.status) {
    clauses.push('status = ?');
    params.push(filter.status);
  }
  if (filter.agentId) {
    clauses.push('agent_id = ?');
    params.push(filter.agentId);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .query(`SELECT * FROM tasks ${where} ORDER BY created_at DESC LIMIT ?`)
    .all(...params, filter.limit ?? 120) as TaskRow[];
  return rows.map(rowToTask);
}

export function updateTask(
  id: string,
  patch: Partial<{
    status: TaskStatus;
    result: string | null;
    log: string;
    completedAt: string | null;
  }>,
): Task | null {
  const current = getTask(id);
  if (!current) return null;
  const at = now();
  const logs = patch.log ? [...current.logs, { at, text: patch.log }] : current.logs;
  db.prepare(
    'UPDATE tasks SET status=?, result=?, logs=?, updated_at=?, completed_at=? WHERE id=?',
  ).run(
    patch.status ?? current.status,
    patch.result !== undefined ? patch.result : current.result,
    JSON.stringify(logs),
    at,
    patch.completedAt !== undefined ? patch.completedAt : current.completedAt,
    id,
  );
  return getTask(id);
}

export function deleteTask(id: string): void {
  db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
}

export function addArchive(entry: {
  taskId?: string | null;
  agentId: string;
  title: string;
  kind: string;
  content: string;
}): ArchiveEntry {
  const id = uid('arc');
  const at = now();
  db.prepare(
    'INSERT INTO archive (id, task_id, agent_id, title, kind, content, created_at) VALUES (?,?,?,?,?,?,?)',
  ).run(id, entry.taskId ?? null, entry.agentId, entry.title, entry.kind, entry.content, at);
  return { id, taskId: entry.taskId ?? null, ...entry, createdAt: at } as ArchiveEntry;
}

export function listArchive(q = '', limit = 200): ArchiveEntry[] {
  const like = `%${q}%`;
  const rows = (
    q
      ? db
          .query(
            'SELECT * FROM archive WHERE title LIKE ? OR content LIKE ? OR agent_id LIKE ? ORDER BY created_at DESC LIMIT ?',
          )
          .all(like, like, like, limit)
      : db.query('SELECT * FROM archive ORDER BY created_at DESC LIMIT ?').all(limit)
  ) as {
    id: string;
    task_id: string | null;
    agent_id: string;
    title: string;
    kind: string;
    content: string;
    created_at: string;
  }[];
  return rows.map((r) => ({
    id: r.id,
    taskId: r.task_id,
    agentId: r.agent_id as ArchiveEntry['agentId'],
    title: r.title,
    kind: r.kind,
    content: r.content,
    createdAt: r.created_at,
  }));
}

export function countArchive(): number {
  const row = db.query('SELECT COUNT(*) as c FROM archive').get() as { c: number };
  return row.c;
}

export function createJob(kind: Job['kind'], command: string): Job {
  const id = uid('job');
  const at = now();
  db.prepare(
    'INSERT INTO jobs (id, kind, status, command, summary, steps, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)',
  ).run(id, kind, 'queued', command, '', '[]', at, at);
  return getJob(id)!;
}

export interface JobRow {
  id: string;
  kind: string;
  status: string;
  command: string;
  summary: string;
  steps: string;
  output: string | null;
  error: string | null;
  created_at: string;
  updated_at: string;
}

export function rowToJob(row: JobRow): Job {
  let steps: JobStep[] = [];
  try {
    steps = JSON.parse(row.steps);
  } catch {
    steps = [];
  }
  return {
    id: row.id,
    kind: row.kind as Job['kind'],
    status: row.status as Job['status'],
    command: row.command,
    summary: row.summary,
    steps,
    output: row.output,
    error: row.error,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function getJob(id: string): Job | null {
  const row = db.query('SELECT * FROM jobs WHERE id = ?').get(id) as JobRow | null;
  return row ? rowToJob(row) : null;
}

export function updateJob(
  id: string,
  patch: Partial<{ status: Job['status']; summary: string; steps: JobStep[]; output: string | null; error: string | null }>,
): Job | null {
  const current = getJob(id);
  if (!current) return null;
  db.prepare(
    'UPDATE jobs SET status=?, summary=?, steps=?, output=?, error=?, updated_at=? WHERE id=?',
  ).run(
    patch.status ?? current.status,
    patch.summary ?? current.summary,
    JSON.stringify(patch.steps ?? current.steps),
    patch.output !== undefined ? patch.output : current.output,
    patch.error !== undefined ? patch.error : current.error,
    now(),
    id,
  );
  return getJob(id);
}

export function listJobs(limit = 12): Job[] {
  const rows = db
    .query('SELECT * FROM jobs ORDER BY created_at DESC LIMIT ?')
    .all(limit) as JobRow[];
  return rows.map(rowToJob);
}

export function createMeeting(topic: string, participants: AgentId[]): Meeting {
  const id = uid('mtg');
  db.prepare(
    'INSERT INTO meetings (id, topic, participants, responses, status, created_at) VALUES (?,?,?,?,?,?)',
  ).run(id, topic, JSON.stringify(participants), '[]', 'running', now());
  return getMeeting(id)!;
}

export function getMeeting(id: string): Meeting | null {
  const row = db.query('SELECT * FROM meetings WHERE id = ?').get(id) as
    | { id: string; topic: string; participants: string; responses: string; notes: string | null; status: string; created_at: string }
    | null;
  if (!row) return null;
  return {
    id: row.id,
    topic: row.topic,
    participants: JSON.parse(row.participants) as AgentId[],
    responses: JSON.parse(row.responses) as Meeting['responses'],
    notes: row.notes,
    status: row.status as Meeting['status'],
    createdAt: row.created_at,
  };
}

export function updateMeeting(
  id: string,
  patch: Partial<{ responses: Meeting['responses']; notes: string | null; status: Meeting['status'] }>,
): void {
  const current = getMeeting(id);
  if (!current) return;
  db.prepare('UPDATE meetings SET responses=?, notes=?, status=? WHERE id=?').run(
    JSON.stringify(patch.responses ?? current.responses),
    patch.notes !== undefined ? patch.notes : current.notes,
    patch.status ?? current.status,
    id,
  );
}

export function listMeetings(limit = 20): Meeting[] {
  const rows = db.query('SELECT * FROM meetings ORDER BY created_at DESC LIMIT ?').all(limit) as {
    id: string;
    topic: string;
    participants: string;
    responses: string;
    notes: string | null;
    status: string;
    created_at: string;
  }[];
  return rows.map((r) => ({
    id: r.id,
    topic: r.topic,
    participants: JSON.parse(r.participants) as AgentId[],
    responses: JSON.parse(r.responses) as Meeting['responses'],
    notes: r.notes,
    status: r.status as Meeting['status'],
    createdAt: r.created_at,
  }));
}

/** Provider/agent config helpers used by the AI layer. */
export function getEffectiveAgentRouting(agentId: AgentId): {
  provider: ProviderId;
  model: string;
  temperature: number;
  config: AgentConfig;
} {
  const settings = getSettings();
  const config = getAgentConfigs().find((c) => c.agentId === agentId)!;
  const configured = config.provider ?? settings.activeProvider;
  const provider = getProviderRow(configured)
    ? configured
    : getProviderRow(settings.activeProvider)
      ? settings.activeProvider
      : (getAllProviders()[0]?.id ?? 'gemini');
  const model = config.model || (provider === settings.activeProvider ? settings.activeModel : '') || '';
  return { provider, model, temperature: config.temperature, config };
}

export interface ProviderInfo {
  id: ProviderId;
  label: string;
  kind: 'gemini' | 'openai';
  builtin: boolean;
  defaultModel: string;
  catalog: string[];
  envKey: string;
  baseUrl: string;
}

export function getProviderInfo(id: ProviderId): ProviderInfo | null {
  const row = getProviderRow(id);
  const meta = isBuiltinProvider(id) ? PROVIDER_META[id] : null;
  if (!row && !meta) return null;
  return {
    id,
    label: row?.label || meta?.label || id,
    kind: (row?.kind as ProviderInfo['kind']) || meta?.kind || 'openai',
    builtin: !!meta || row?.builtin === 1,
    defaultModel: meta?.defaultModel || row?.model || '',
    catalog: meta?.models ?? [],
    envKey: meta?.envKey ?? '',
    baseUrl: row?.base_url || '',
  };
}

export function buildProviderStatuses(): ProviderStatus[] {
  const settings = getSettings();
  return getAllProviders().map((row) => {
    const info = getProviderInfo(row.id)!;
    const stored = getProviderModels(row.id).map((m) => m.model);
    const models = [...new Set([...info.catalog, ...stored])];
    const envKey = !!info.envKey && !!process.env[info.envKey];
    return {
      id: row.id,
      label: info.label,
      kind: info.kind,
      builtin: info.builtin,
      hasKey: !!row.api_key || envKey,
      keyMask: row.api_key ? maskKey(row.api_key) : envKey ? 'dari environment' : '',
      model: row.model || info.defaultModel || models[0] || '',
      catalog: info.catalog,
      models,
      baseUrl: row.base_url,
      status: (row.status as ProviderStatus['status']) ?? 'disconnected',
      lastTested: row.last_tested,
      lastError: row.last_error,
      tokensIn: row.tokens_in,
      tokensOut: row.tokens_out,
      isActive: settings.activeProvider === row.id,
      envKey,
    };
  });
}

export function maskKey(key: string): string {
  if (key.length <= 6) return '••••••';
  return `••••••${key.slice(-4)}`;
}

export const PROVIDER_META: Record<
  BuiltinProviderId,
  { label: string; kind: 'gemini' | 'openai'; models: string[]; defaultModel: string; envKey: string }
> = {
  gemini: {
    label: 'Google Gemini',
    kind: 'gemini',
    // Gemini 2.5 models are retired for new API keys — keep only current ones.
    models: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.5-flash', 'gemini-flash-latest'],
    defaultModel: 'gemini-3.8-flash',
    envKey: 'GEMINI_API_KEY',
  },
  openai: {
    label: 'OpenAI',
    kind: 'openai',
    models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'gpt-4.1'],
    defaultModel: 'gpt-4o-mini',
    envKey: 'OPENAI_API_KEY',
  },
  openrouter: {
    label: 'OpenRouter',
    kind: 'openai',
    // Daftar :free berganti tiap beberapa minggu — "Muat model" mengambil katalog terkini dari API key.
    models: [
      'nvidia/nemotron-3.5-lightning:free',
      'nvidia/nemotron-3-ultra-550b-a55b:free',
      'nvidia/nemotron-3.5-super-vl:free',
      'google/gemma-4-31b-it:free',
      'openrouter/free',
      'openai/gpt-4o-mini',
    ],
    defaultModel: 'nvidia/nemotron-3.5-lightning:free',
    envKey: 'OPENROUTER_API_KEY',
  },
  groq: {
    label: 'Groq',
    kind: 'openai',
    // Kuota gratis Groq per November 2026: GPT-OSS dan Qwen. Llama sudah enterprise-only.
    models: ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b'],
    defaultModel: 'openai/gpt-oss-120b',
    envKey: 'GROQ_API_KEY',
  },
};

// Baris provider lama belum punya label/kind/builtin — isi dari metadata bawaan.
for (const id of BUILTIN_PROVIDER_IDS) {
  const meta = PROVIDER_META[id];
  db.prepare(
    `UPDATE providers SET builtin = 1, kind = ?,
       label = CASE WHEN label = '' THEN ? ELSE label END
     WHERE id = ?`,
  ).run(meta.kind, meta.label, id);
}

/** Seed defaults on first run. */
const providerCount = (db.query('SELECT COUNT(*) as c FROM providers').get() as { c: number }).c;
if (providerCount === 0) {
  for (const [id, meta] of Object.entries(PROVIDER_META)) {
    db.prepare('INSERT INTO providers (id, model, label, kind, builtin) VALUES (?,?,?,?,1)').run(
      id,
      meta.defaultModel,
      meta.label,
      meta.kind,
    );
  }
}

/**
 * Model gratis yang sudah pensiun diarahkan ke default baru di semua tempat pilihan model
 * disimpan: baris provider, config agent, dan model aktif. Tanpa ini instalasi lama tetap
 * memanggil model yang kini 404 meski katalog sudah diperbarui.
 */
const RETIRED_MODELS: [BuiltinProviderId, string][] = [
  ['openrouter', 'meta-llama/llama-3.3-70b-instruct:free'],
  ['openrouter', 'google/gemma-3-27b-it:free'],
  ['openrouter', 'deepseek/deepseek-chat-v3-0324:free'],
  ['groq', 'llama-3.3-70b-versatile'],
  ['groq', 'llama-3.1-8b-instant'],
];
const settingsBeforeMigration = getSettings();
for (const [provider, model] of RETIRED_MODELS) {
  const next = PROVIDER_META[provider].defaultModel;
  db.prepare('UPDATE providers SET model = ? WHERE id = ? AND model = ?').run(next, provider, model);
  db.prepare('UPDATE agent_configs SET model = ? WHERE provider = ? AND model = ?').run(next, provider, model);
  // Config tanpa provider mewarisi provider default — kosongkan agar memakai default aktif.
  db.prepare("UPDATE agent_configs SET model = '' WHERE provider IS NULL AND model = ?").run(model);
}
if (
  RETIRED_MODELS.some(
    ([provider, model]) =>
      isBuiltinProvider(settingsBeforeMigration.activeProvider) &&
      provider === settingsBeforeMigration.activeProvider &&
      model === settingsBeforeMigration.activeModel,
  )
) {
  const active = settingsBeforeMigration.activeProvider;
  saveSettings({ activeModel: isBuiltinProvider(active) ? PROVIDER_META[active].defaultModel : '' });
}
const agentConfigCount = (db.query('SELECT COUNT(*) as c FROM agent_configs').get() as { c: number }).c;
if (agentConfigCount === 0) {
  for (const agent of AGENTS) {
    db.prepare('INSERT INTO agent_configs (agent_id, provider, model, temperature) VALUES (?,?,?,?)').run(
      agent.id,
      null,
      '',
      agent.id === 'nova' ? 0.35 : 0.7,
    );
  }
}
// Recover from a server restart that interrupted a job.
db.prepare(
  "UPDATE jobs SET status='failed', error='Server restart saat proses berjalan.', updated_at=? WHERE status IN ('queued','running')",
).run(now());
db.prepare(
  "UPDATE tasks SET status='failed', result='Terhenti karena server restart.', updated_at=? WHERE status IN ('working','reviewing')",
).run(now());
db.prepare("UPDATE meetings SET status='failed' WHERE status='running'").run();

export { AGENT_MAP, AGENTS };
