import { AGENT_MAP, type AgentId } from '../shared/agents';
import type { ProviderId } from '../shared/types';
import { listModels, resolveModel } from './ai';
import {
  buildProviderStatuses,
  db,
  getAgentConfigs,
  getEffectiveAgentRouting,
  getProviderInfo,
  getProviderModels,
  getProviderRow,
  getSettings,
  isAgentAutoMatched,
  markAgentAutoMatched,
  newRoutingRunId,
  recordRunProviderDefault,
  replaceDetectedModels,
  saveAgentConfig,
  saveProvider,
  saveSettings,
} from './db';

type ModelNeed = 'reasoning' | 'balanced' | 'creative' | 'fast';

/** Kebutuhan model tiap agent, dipakai untuk memilih model dari daftar provider. */
const AGENT_NEED: Record<AgentId, ModelNeed> = {
  nova: 'reasoning',
  kai: 'reasoning',
  sentinel: 'reasoning',
  orion: 'balanced',
  eira: 'balanced',
  victor: 'balanced',
  ryu: 'balanced',
  lexi: 'creative',
  pixel: 'creative',
  mika: 'fast',
};

/** Kapasitas model menurut namanya. */
type ModelTier = 'reasoning' | 'mid' | 'fast' | 'base';

/** Model yang bukan untuk chat (embedding, audio, gambar, tool khusus) tidak boleh dipilih. */
const NON_CHAT =
  /(embed|whisper|tts|speech|audio|transcrib|dall|stable-diffusion|sdxl|moderation|rerank|realtime|guarded|ocr|deep-research|computer-use|antigravity|lyria|nano-banana|genie|robotics|imagen|veo|learnlm|aqa)/i;
/** Model uji coba didahulukan paling akhir bila ada model stabil. */
const UNSTABLE = /(preview|exp\b|experimental|beta|deprecated)/i;
// `\b` penting: tanpa itu "20b" ikut cocok di dalam "120b".
const REASONING =
  /\b(opus|sonnet|max|ultra|pro|large|reason|thinking|o1|o3|o4)\b|\b(70b|72b|120b|235b|405b|550b)\b|\bgpt-5\b|\bgpt-4\.5\b/i;
const MID = /\b(medium)\b|\b(13b|14b|27b|32b|34b)\b/i;
const FAST =
  /\b(mini|nano|flash|lite|small|haiku|instant|turbo|speed|lightning)\b|\b(1\.5b|3b|4b|7b|8b|9b|20b)\b/i;

/** Versi bercabang seperti "gemini-3.8" atau "gpt-6.2" saja; "13b"/"24b" adalah ukuran, bukan versi. */
function modelVersion(model: string): number {
  const match = model.match(/(\d+\.\d+)/);
  return match ? Number(match[1]) : 0;
}

/**
 * Vendor/model umum yang lazim dipakai sebagai model chat serbaguna. Gateway seperti
 * OpenRouter memuat ratusan model komunitas (roleplay, merge eksperimental) yang bisa
 * menang urutan nama bila tidak dipisahkan.
 */
const KNOWN_VENDOR =
  /^(openai|anthropic|google|meta-llama|mistralai|qwen|deepseek|x-ai|nvidia|moonshotai|cohere|amazon|microsoft|allenai|gemini|gemma)\//i;

function vendorRank(model: string): number {
  if (!model.includes('/')) return 0;
  return KNOWN_VENDOR.test(model) ? 0 : 1;
}

/** Stabil dulu, lalu vendor umum, lalu versi terbaru, lalu nama — agar deterministik. */
export function rankModels(models: string[]): string[] {
  return [...models].sort((a, b) => {
    const unstable = (UNSTABLE.test(a) ? 1 : 0) - (UNSTABLE.test(b) ? 1 : 0);
    if (unstable !== 0) return unstable;
    const vendor = vendorRank(a) - vendorRank(b);
    if (vendor !== 0) return vendor;
    const version = modelVersion(b) - modelVersion(a);
    if (version !== 0) return version;
    return a.localeCompare(b);
  });
}

export function tierOf(model: string): ModelTier | null {
  if (NON_CHAT.test(model)) return null;
  if (REASONING.test(model)) return 'reasoning';
  if (MID.test(model)) return 'mid';
  if (FAST.test(model)) return 'fast';
  return 'base';
}

/** Urutan tier yang dicoba untuk tiap kebutuhan, dari paling cocok. */
const PREFERRED_TIERS: Record<ModelNeed, ModelTier[]> = {
  reasoning: ['reasoning', 'mid', 'base', 'fast'],
  // Balanced/creative memakai model cepat-serbaguna dulu: provider dengan katalog lengkap
  // punya model "pro" yang jauh lebih mahal dan tidak perlu untuk tugas harian.
  balanced: ['mid', 'fast', 'reasoning', 'base'],
  creative: ['mid', 'fast', 'reasoning', 'base'],
  fast: ['fast', 'base', 'mid', 'reasoning'],
};

/** Model paling cocok untuk agent ini, atau null bila provider tidak punya model chat. */
export function suggestAgentModel(agentId: AgentId, models: string[]): string | null {
  const usable = rankModels(models.filter((model) => tierOf(model) !== null));
  for (const tier of PREFERRED_TIERS[AGENT_NEED[agentId]]) {
    const match = usable.find((model) => tierOf(model) === tier);
    if (match) return match;
  }
  return usable[0] ?? null;
}

export interface AgentModelMatch {
  agentId: AgentId;
  name: string;
  model: string;
  previous: string;
}

export type ModelListSource = 'live' | 'detected';

export interface ModelMatchResult {
  provider: ProviderId;
  changes: AgentModelMatch[];
  skipped: number;
  /** Penanda batch untuk membatalkan seluruh hasil pencocokan ini sekaligus (null bila tanpa perubahan). */
  runId: string | null;
  /** Model chat yang benar-benar bisa dipakai API key ini. */
  models: string[];
  /** `live` = baru dimuat dari provider; `detected` = daftar deteksi terakhir karena provider gagal dihubungi. */
  modelsSource: ModelListSource;
  /** Alasan daftar langsung gagal dimuat (kosong bila `modelsSource` = live). */
  modelsNote: string;
}

/**
 * Model chat yang benar-benar tersedia untuk API key provider ini.
 * Katalog di kode tidak dipakai: model di katalog bisa saja tidak bisa dipakai key tersebut,
 * sehingga agent akan gagal 404 saat dipakai. Bila daftar langsung gagal dimuat, hanya model
 * hasil deteksi/manual terakhir untuk key ini yang dipakai — bukan katalog.
 */
async function usableModels(providerId: ProviderId): Promise<{
  models: string[];
  source: ModelListSource;
  note: string;
}> {
  const provider = buildProviderStatuses().find((row) => row.id === providerId);
  if (!provider) throw new Error('Provider tidak ditemukan.');
  if (!provider.hasKey) {
    throw new Error(`${provider.label} belum punya API key. Hubungkan key dulu agar model bisa dicocokkan.`);
  }

  let live: string[] | null = null;
  let liveError = '';
  try {
    live = await listModels(providerId);
    // Daftar dari API key ini adalah kebenaran terbaru — simpan agar UI provider ikut sinkron.
    replaceDetectedModels(providerId, live);
  } catch (e) {
    liveError = e instanceof Error ? e.message : String(e);
  }

  if (live) {
    const chat = live.filter((model) => tierOf(model) !== null);
    if (!chat.length) {
      throw new Error(`${provider.label} tidak mengembalikan model chat untuk API key ini.`);
    }
    return { models: chat, source: 'live', note: '' };
  }

  const stored = [...new Set(getProviderModels(providerId).map((row) => row.model))].filter(
    (model) => tierOf(model) !== null,
  );
  if (!stored.length) {
    throw new Error(
      `${provider.label}: daftar model untuk API key ini tidak bisa diambil (${liveError}). ` +
        'Klik "Muat model" lalu coba lagi — pencocokan tidak memakai katalog bawaan.',
    );
  }
  return {
    models: stored,
    source: 'detected',
    note: `Daftar model langsung gagal dimuat (${liveError}). Pencocokan memakai ${stored.length} model terakhir yang terdeteksi untuk key ini.`,
  };
}

/**
 * Hitung perubahan routing tanpa menyimpannya — dipakai untuk pratinjau sebelum diterapkan.
 * Model agent yang sudah diatur manual hanya ditimpa bila `overwrite` true.
 */
export async function previewAgentModels(input: {
  provider: ProviderId;
  overwrite?: boolean;
}): Promise<ModelMatchResult> {
  const list = await usableModels(input.provider);
  const models = list.models;
  const changes: AgentModelMatch[] = [];
  let skipped = 0;
  for (const config of getAgentConfigs()) {
    if (config.model && !input.overwrite) {
      skipped += 1;
      continue;
    }
    const model = suggestAgentModel(config.agentId, models) ?? models[0];
    if (config.model === model && config.provider === input.provider) continue;
    changes.push({
      agentId: config.agentId,
      name: AGENT_MAP[config.agentId].name,
      model,
      previous: config.model,
    });
  }
  return {
    provider: input.provider,
    changes,
    skipped,
    runId: null,
    models,
    modelsSource: list.source,
    modelsNote: list.note,
  };
}

/**
 * Cocokkan model untuk semua agent pada satu provider.
 * Model agent yang sudah diatur manual hanya ditimpa bila `overwrite` true.
 */
export async function matchAgentModels(input: {
  provider: ProviderId;
  overwrite?: boolean;
}): Promise<ModelMatchResult> {
  const result = await previewAgentModels(input);
  // Satu `runId` untuk seluruh paket agar hasilnya bisa dibatalkan bersama-sama.
  const runId = result.changes.length ? newRoutingRunId() : null;
  for (const change of result.changes) {
    saveAgentConfig(change.agentId, { provider: input.provider, model: change.model }, 'match', runId);
  }
  return { ...result, runId };
}

/**
 * Sekali seumur instalasi: saat provider default pertama kali punya API key, isi routing agent
 * yang masih kosong. Setelah itu perubahan routing hanya lewat tombol "Cocokkan model" agar
 * model agent tidak berganti diam-diam. Mengembalikan jumlah agent yang diisi.
 */
export async function autoMatchAgentModels(provider: ProviderId): Promise<number> {
  if (isAgentAutoMatched()) return 0;
  if (getSettings().activeProvider !== provider) return 0;
  if (getAgentConfigs().some((config) => config.model)) return 0;
  try {
    const { changes } = await matchAgentModels({ provider, overwrite: false });
    markAgentAutoMatched();
    return changes.length;
  } catch {
    // Key/model belum siap — bukan error untuk alur penyimpanan, penanda belum ditulis
    // agar percobaan berikutnya masih bisa mencocokkan.
    return 0;
  }
}

/** Alias bawaan aplikasi yang tidak pernah muncul di daftar /models provider. */
const APP_MODEL_ALIASES = new Set(['openrouter/free']);

export interface StaleAgentModel {
  agentId: AgentId;
  name: string;
  provider: ProviderId;
  providerLabel: string;
  model: string;
  /** Model live yang bisa dipakai sebagai pengganti; kosong bila provider tidak menawarkan model chat. */
  suggestion: string;
}

export interface StaleDefaultModel {
  provider: ProviderId;
  providerLabel: string;
  /** Model default provider yang dipakai agent tanpa model sendiri. */
  model: string;
  /** Agent yang mengikuti model default ini, urut agentId. */
  agents: AgentId[];
  /** Kandidat pengganti dari daftar live; kosong bila provider tidak menawarkan model chat. */
  suggestion: string;
}

export interface StaleConfirmedModel {
  agentId: AgentId;
  provider: ProviderId;
  model: string;
}

export interface StaleRoutingReport {
  checkedAt: string;
  /** Model yang berhasil dibandingkan dengan daftar live: milik agent maupun model default. */
  checked: number;
  /** Model agent yang tidak ada lagi di daftar live provider yang dipakainya. */
  stale: StaleAgentModel[];
  /**
   * Model agent yang dibandingkan dan memang ada di daftar live. Daftar tersimpan provider bisa
   * ketinggalan dari katalog API key-nya, jadi UI memakai daftar ini agar model tersebut tidak
   * ditandai routing menggantung.
   */
  confirmed: StaleConfirmedModel[];
  /** Model default provider yang tidak ada lagi; agent tanpa model sendiri ikut mengalaminya. */
  staleDefaults: StaleDefaultModel[];
  /** Provider yang daftar live-nya gagal dimuat; agent di bawahnya belum bisa dipastikan. */
  unknown: { provider: ProviderId; providerLabel: string; agents: AgentId[]; reason: string }[];
  /** Agent yang tidak bisa dibandingkan: memakai alias bawaan aplikasi atau model kosong. */
  skipped: number;
}

/**
 * Bandingkan model tiap agent dengan daftar model live dari provider yang benar-benar dipakainya.
 * Daftar tersimpan/katalog tidak dipakai: model bisa sudah dihapus provider walau masih tercatat.
 * Provider yang gagal dihubungi dilaporkan terpisah agar modelnya tidak salah dituduh usang.
 */
export async function checkStaleRouting(
  fetchModels: (provider: ProviderId) => Promise<string[]> = listModels,
): Promise<StaleRoutingReport> {
  interface Group {
    /** Agent dengan model sendiri. */
    explicit: { agentId: AgentId; model: string }[];
    /** Agent tanpa model sendiri; `override` adalah model aktif bila provider ini default. */
    defaults: { agentId: AgentId; override: string }[];
  }
  const groups = new Map<ProviderId, Group>();
  const groupFor = (provider: ProviderId): Group => {
    const existing = groups.get(provider);
    if (existing) return existing;
    const group: Group = { explicit: [], defaults: [] };
    groups.set(provider, group);
    return group;
  };

  // Agent tanpa model sendiri memakai model default provider (atau model aktif bila provider itu
  // default), jadi model itulah yang menentukan apakah tugasnya gagal 404. Model kosong atau
  // alias bawaan tidak bisa dibandingkan dan dihitung sebagai dilewati.
  let skipped = 0;
  for (const config of getAgentConfigs()) {
    // Provider efektif: routing agent jatuh ke provider default bila provider pilihannya hilang.
    const { provider, model } = getEffectiveAgentRouting(config.agentId);
    if (!config.model) {
      groupFor(provider).defaults.push({ agentId: config.agentId, override: model });
      continue;
    }
    if (APP_MODEL_ALIASES.has(config.model)) {
      skipped += 1;
      continue;
    }
    groupFor(provider).explicit.push({ agentId: config.agentId, model: config.model });
  }

  const stale: StaleAgentModel[] = [];
  const confirmed: StaleConfirmedModel[] = [];
  const staleDefaults: StaleDefaultModel[] = [];
  const unknown: StaleRoutingReport['unknown'] = [];
  let checked = 0;
  // Satu permintaan per provider, bukan per agent/model.
  await Promise.all(
    [...groups].map(async ([provider, group]) => {
      const providerLabel = getProviderInfo(provider)?.label ?? provider;
      try {
        const models = new Set(await fetchModels(provider));
        for (const agent of group.explicit) {
          checked += 1;
          if (models.has(agent.model)) {
            confirmed.push({ agentId: agent.agentId, provider, model: agent.model });
            continue;
          }
          stale.push({
            agentId: agent.agentId,
            name: AGENT_MAP[agent.agentId].name,
            provider,
            providerLabel,
            model: agent.model,
            // Saran pengganti dari daftar live, pakai heuristik yang sama dengan "Cocokkan model".
            suggestion: suggestAgentModel(agent.agentId, [...models]) ?? '',
          });
        }
        if (group.defaults.length) {
          // Semua agent di grup ini memakai provider yang sama, jadi model default-nya juga sama.
          const model = resolveModel(provider, group.defaults[0].override);
          if (!model || APP_MODEL_ALIASES.has(model)) {
            skipped += group.defaults.length;
          } else {
            checked += group.defaults.length;
            if (!models.has(model)) {
              staleDefaults.push({
                provider,
                providerLabel,
                model,
                agents: group.defaults.map((agent) => agent.agentId).sort(),
                // Urutan yang sama dengan "Cocokkan model": stabil, vendor umum, versi terbaru.
                suggestion: rankModels([...models].filter((m) => tierOf(m) !== null))[0] ?? '',
              });
            }
          }
        }
      } catch (e) {
        unknown.push({
          provider,
          providerLabel,
          agents: [
            ...group.explicit.map((agent) => agent.agentId),
            ...group.defaults.map((agent) => agent.agentId),
          ].sort(),
          reason: e instanceof Error ? e.message : String(e),
        });
      }
    }),
  );
  // Urutan hasil tidak boleh bergantung pada provider mana yang lebih dulu menjawab.
  stale.sort((a, b) => a.agentId.localeCompare(b.agentId));
  confirmed.sort((a, b) => a.agentId.localeCompare(b.agentId));
  staleDefaults.sort((a, b) => a.provider.localeCompare(b.provider));
  unknown.sort((a, b) => a.provider.localeCompare(b.provider));
  return { checkedAt: new Date().toISOString(), checked, stale, confirmed, staleDefaults, unknown, skipped };
}

export interface StaleRepair {
  agentId: AgentId;
  provider: ProviderId;
  /** Model pengganti dari daftar live; routing tidak pernah dikosongkan. */
  model: string;
}

export interface StaleDefaultRepair {
  provider: ProviderId;
  /** Model default pengganti dari daftar live. */
  model: string;
}

/** Rencana perbaikan yang sudah disetujui di pratinjau. */
export interface StaleRepairPlan {
  /** Routing agent yang dipin ke model pengganti (model agent yang sudah hilang). */
  agents: StaleRepair[];
  /** Model default provider yang diganti agar agent tanpa model sendiri tetap mengikuti default. */
  defaults: StaleDefaultRepair[];
}

export interface StaleRepairResult {
  runId: string | null;
  /** Jumlah routing agent yang diperbaiki. */
  repaired: number;
  /** Jumlah model default provider yang diganti. */
  defaultsRepaired: number;
  /** Perubahan yang benar-benar diterapkan; kosong bila tidak ada saran live yang bisa dipakai. */
  repairs: StaleRepair[];
  defaults: StaleDefaultRepair[];
}

/**
 * Perbaiki routing usang: agent dengan model sendiri diganti ke saran live-nya, sedangkan model
 * default provider yang usang diganti di pengaturan provider — agent tanpa model sendiri tetap
 * mengikuti default, bukan dipin ke satu model. Hanya entri yang punya saran yang diperbaiki —
 * routing tidak pernah dikosongkan, karena routing kosong justru jatuh ke model default provider
 * yang bisa ikut usang.
 * `agentId` membatasi perbaikan pada satu agent tanpa menyentuh agent lain (dan tanpa mengubah
 * model default provider).
 * `plan` adalah rencana yang sudah disetujui di pratinjau: isinya diterapkan apa adanya tanpa
 * meminta ulang daftar live, sehingga perubahan katalog provider antara pratinjau dan penerapan
 * tidak menghasilkan paket yang berbeda. Seluruh paket ditulis dalam satu transaksi, termasuk
 * perubahan model default provider agar bisa dibatalkan bersama.
 */
export async function repairStaleRouting(
  fetchModels: (provider: ProviderId) => Promise<string[]> = listModels,
  options: { agentId?: AgentId; plan?: StaleRepairPlan } = {},
): Promise<StaleRepairResult> {
  const repairs: StaleRepair[] = [];
  const defaults: StaleDefaultRepair[] = [];
  if (options.plan) {
    for (const repair of options.plan.agents) {
      repairs.push({ agentId: repair.agentId, provider: repair.provider, model: repair.model });
    }
    for (const entry of options.plan.defaults) {
      defaults.push({ provider: entry.provider, model: entry.model });
    }
  } else {
    const report = await checkStaleRouting(fetchModels);
    const only = options.agentId;
    for (const entry of report.stale) {
      if (only && entry.agentId !== only) continue;
      if (!entry.suggestion) continue;
      repairs.push({ agentId: entry.agentId, provider: entry.provider, model: entry.suggestion });
    }
    // Model default diperbaiki lewat pengaturan provider, bukan dengan mem-pin tiap agent.
    if (!only) {
      for (const entry of report.staleDefaults) {
        if (!entry.suggestion) continue;
        defaults.push({ provider: entry.provider, model: entry.suggestion });
      }
    }
  }
  // Model default yang sudah bernilai sama tidak dicatat sebagai perubahan paket.
  const settings = getSettings();
  const changedDefaults = defaults.filter((entry) => {
    if ((getProviderRow(entry.provider)?.model ?? '') !== entry.model) return true;
    return settings.activeProvider === entry.provider && settings.activeModel !== entry.model;
  });
  if (!repairs.length && !changedDefaults.length) {
    return { runId: null, repaired: 0, defaultsRepaired: 0, repairs: [], defaults: [] };
  }
  const runId = newRoutingRunId();
  // Satu transaksi: paket tersimpan utuh atau tidak sama sekali. Entri rencana tetap divalidasi di
  // dalamnya agar rencana yang tidak valid membatalkan seluruh paket, bukan menyisakan sebagian
  // routing berubah tanpa paket yang bisa dibatalkan.
  const write = db.transaction(() => {
    const seenAgents = new Set<AgentId>();
    for (const repair of repairs) {
      const agent = AGENT_MAP[repair.agentId];
      if (!agent) throw new Error(`Agent ${repair.agentId} tidak dikenal.`);
      if (seenAgents.has(repair.agentId)) throw new Error(`${agent.name} muncul lebih dari sekali dalam paket.`);
      if (!repair.model.trim()) throw new Error(`Model pengganti untuk ${agent.name} kosong.`);
      seenAgents.add(repair.agentId);
      saveAgentConfig(repair.agentId, { provider: repair.provider, model: repair.model }, 'cleanup', runId);
    }
    const seenProviders = new Set<ProviderId>();
    for (const entry of changedDefaults) {
      const before = getSettings();
      // Provider default dipakai sebagai patokan agent; ubah defaultnya agar agent ikut berganti.
      const provider = getProviderInfo(entry.provider);
      if (!getProviderRow(entry.provider)) throw new Error(`Provider ${entry.provider} tidak ditemukan.`);
      if (seenProviders.has(entry.provider)) {
        throw new Error(`Model default ${provider?.label ?? entry.provider} muncul lebih dari sekali dalam paket.`);
      }
      if (!entry.model.trim()) throw new Error(`Model default ${provider?.label ?? entry.provider} kosong.`);
      seenProviders.add(entry.provider);
      const activeModelChanged = before.activeProvider === entry.provider && before.activeModel !== entry.model;
      recordRunProviderDefault(runId, entry.provider, {
        previousModel: getProviderRow(entry.provider)?.model ?? '',
        previousActiveModel: before.activeModel,
        activeModelChanged,
        model: entry.model,
      });
      saveProvider(entry.provider, { model: entry.model });
      if (activeModelChanged) saveSettings({ activeModel: entry.model });
    }
  });
  write();
  return {
    runId,
    repaired: repairs.length,
    defaultsRepaired: changedDefaults.length,
    repairs,
    defaults: changedDefaults,
  };
}
