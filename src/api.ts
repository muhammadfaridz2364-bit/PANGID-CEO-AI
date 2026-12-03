import type {
  Activity,
  AgentConfig,
  AgentId,
  ArchiveEntry,
  Job,
  Meeting,
  Notification,
  OfficeState,
  Priority,
  ProviderId,
  ProviderStatus,
  Settings,
  Task,
} from '../shared/types';

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(message: string, status: number, code: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const API_BASE = (import.meta.env.VITE_API_BASE ?? '').replace(/\/$/, '');

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
  });
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    const obj = (data ?? {}) as { error?: string; code?: string };
    throw new ApiError(obj.error ?? `Permintaan gagal (HTTP ${res.status})`, res.status, obj.code ?? 'error');
  }
  return data as T;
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

export interface AgentProfile {
  agentId: AgentId;
  bio: string;
  persona: string;
  howToBrief: string;
  custom: boolean;
}

export interface AgentMetrics {
  taskRuns: number;
  avgLatencyMs: number | null;
  avgInputTokens: number | null;
  avgOutputTokens: number | null;
  totalRuns: number;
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

export type AgentProfileVersionSource = 'initial' | 'edit' | 'restore' | 'reset';

export interface AgentProfileVersion {
  id: string;
  bio: string;
  persona: string;
  howToBrief: string;
  source: AgentProfileVersionSource;
  savedAt: string;
}

export interface ChatReply {
  reply: string;
  usage: { input: number; output: number };
  provider: string;
  model: string;
  latencyMs: number;
}

export interface StaleAgentModel {
  agentId: AgentId;
  name: string;
  provider: ProviderId;
  providerLabel: string;
  model: string;
  suggestion: string;
}

export interface StaleDefaultModel {
  provider: ProviderId;
  providerLabel: string;
  model: string;
  agents: AgentId[];
  suggestion: string;
}

export interface StaleRepair {
  agentId: AgentId;
  provider: ProviderId;
  model: string;
}

export interface StaleDefaultRepair {
  provider: ProviderId;
  model: string;
}

/** Rencana perbaikan dari pratinjau: routing agent dan model default provider. */
export interface StaleRepairPlan {
  agents: StaleRepair[];
  defaults: StaleDefaultRepair[];
}

export interface StaleConfirmedModel {
  agentId: AgentId;
  provider: ProviderId;
  model: string;
}

export interface StaleRoutingReport {
  checkedAt: string;
  checked: number;
  stale: StaleAgentModel[];
  /** Model agent yang sudah dipastikan ada di daftar live (daftar tersimpan bisa ketinggalan). */
  confirmed: StaleConfirmedModel[];
  staleDefaults: StaleDefaultModel[];
  unknown: { provider: ProviderId; providerLabel: string; agents: AgentId[]; reason: string }[];
  skipped: number;
}

export const api = {
  state: () => request<OfficeState>('/api/state'),
  health: () => request<{ ok: boolean; now: string }>('/api/health'),

  messages: (agentId: AgentId) => request<StoredMessage[]>(`/api/agents/${agentId}/messages`),
  clearMessages: (agentId: AgentId) =>
    request<{ ok: true }>(`/api/agents/${agentId}/messages`, { method: 'DELETE' }),
  chat: (agentId: AgentId, message: string) =>
    request<ChatReply>(`/api/agents/${agentId}/chat`, {
      method: 'POST',
      body: JSON.stringify({ message }),
    }),

  tasks: () => request<Task[]>('/api/tasks'),
  task: (id: string) => request<Task>(`/api/tasks/${id}`),
  createTask: (input: {
    title: string;
    description: string;
    agentId: AgentId;
    priority: Priority;
  }) =>
    request<Task>('/api/tasks', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  runTask: (id: string) => request<Task>(`/api/tasks/${id}/run`, { method: 'POST' }),
  cancelTask: (id: string) => request<Task>(`/api/tasks/${id}/cancel`, { method: 'POST' }),
  deleteTask: (id: string) => request<{ ok: true }>(`/api/tasks/${id}`, { method: 'DELETE' }),

  command: (command: string, agentId?: AgentId | null) =>
    request<{ jobId: string }>('/api/command', {
      method: 'POST',
      body: JSON.stringify({ command, agentId: agentId ?? null }),
    }),
  job: (id: string) => request<Job>(`/api/jobs/${id}`),

  archive: (q = '') => request<ArchiveEntry[]>(`/api/archive?q=${encodeURIComponent(q)}`),
  activity: (limit = 100) => request<Activity[]>(`/api/activity?limit=${limit}`),
  notifications: () => request<Notification[]>('/api/notifications'),
  markNotificationsRead: () => request<{ ok: true }>('/api/notifications/read', { method: 'POST' }),

  meetings: () => request<Meeting[]>('/api/meetings'),
  meeting: (id: string) => request<Meeting>(`/api/meetings/${id}`),
  startMeeting: (topic: string, agentIds: AgentId[]) =>
    request<{ jobId: string; meetingId: string }>('/api/meetings', {
      method: 'POST',
      body: JSON.stringify({ topic, agentIds }),
    }),

  settings: () => request<Settings>('/api/settings'),
  saveSettings: (patch: Partial<Settings>) =>
    request<Settings>('/api/settings', { method: 'POST', body: JSON.stringify(patch) }),

  providers: () => request<ProviderStatus[]>('/api/providers'),
  createProvider: (input: { label: string; baseUrl: string; apiKey: string; model?: string }) =>
    request<{ id: ProviderId; providers: ProviderStatus[] }>('/api/providers', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  deleteProvider: (id: ProviderId) =>
    request<ProviderStatus[]>(`/api/providers/${id}`, { method: 'DELETE' }),
  saveProvider: (id: ProviderId, patch: { apiKey?: string; model?: string; baseUrl?: string }) =>
    request<ProviderStatus[]>(`/api/providers/${id}`, {
      method: 'POST',
      body: JSON.stringify(patch),
    }),
  clearProviderKey: (id: ProviderId) =>
    request<ProviderStatus[]>(`/api/providers/${id}/clear`, { method: 'POST' }),
  addProviderModel: (id: ProviderId, model: string) =>
    request<ProviderStatus[]>(`/api/providers/${id}/models`, {
      method: 'POST',
      body: JSON.stringify({ model }),
    }),
  deleteProviderModel: (id: ProviderId, model: string) =>
    request<ProviderStatus[]>(`/api/providers/${id}/models`, {
      method: 'DELETE',
      body: JSON.stringify({ model }),
    }),
  listModels: (id: ProviderId) =>
    request<{ models: string[]; providers: ProviderStatus[] }>(`/api/providers/${id}/models`),
  testProvider: (id: ProviderId, body: { apiKey?: string; model?: string } = {}) =>
    request<{
      ok: boolean;
      latencyMs: number;
      model: string;
      error?: string;
      /** Provider busy (503/429/timeout) rather than rejecting the key. */
      transient?: boolean;
      keyValid?: 'valid' | 'invalid' | 'unknown';
      providers: ProviderStatus[];
    }>(
      `/api/providers/${id}/test`,
      { method: 'POST', body: JSON.stringify(body) },
    ),
  /** Uji satu model percobaan tanpa mengubah status atau pesan error provider. */
  testProviderModel: (id: ProviderId, model: string) =>
    request<{
      ok: boolean;
      latencyMs: number;
      model: string;
      provider: ProviderId;
      reply?: string;
      error?: string;
      transient?: boolean;
      keyValid?: 'valid' | 'invalid' | 'unknown';
    }>(`/api/providers/${id}/test-model`, { method: 'POST', body: JSON.stringify({ model }) }),

  agentPrompt: (id: AgentId) =>
    request<{ agentId: AgentId; prompt: string }>(`/api/agents/${id}/prompt`),
  agentMetrics: (id: AgentId) => request<AgentMetrics>(`/api/agents/${id}/metrics`),

  saveAgentProfile: (id: AgentId, input: { bio: string; persona: string; howToBrief: string }) =>
    request<AgentProfile>(`/api/agents/${id}/profile`, {
      method: 'PUT',
      body: JSON.stringify(input),
    }),
  resetAgentProfile: (id: AgentId) =>
    request<AgentProfile>(`/api/agents/${id}/profile`, { method: 'DELETE' }),
  agentProfileVersions: (id: AgentId) => request<AgentProfileVersion[]>(`/api/agents/${id}/versions`),
  restoreAgentProfileVersion: (id: AgentId, versionId: string) =>
    request<AgentProfile>(`/api/agents/${id}/versions/${versionId}/restore`, { method: 'POST' }),

  agentConfigs: () => request<AgentConfig[]>('/api/agent-configs'),
  matchAgentModels: (input: { provider?: ProviderId; overwrite?: boolean; dryRun?: boolean } = {}) =>
    request<{
      provider: ProviderId;
      changes: { agentId: AgentId; name: string; model: string; previous: string }[];
      skipped: number;
      /** Penanda batch agar seluruh hasil pencocokan bisa dibatalkan sekaligus. */
      runId: string | null;
      /** Model chat yang benar-benar bisa dipakai API key provider ini. */
      models: string[];
      modelsSource: 'live' | 'detected';
      modelsNote: string;
      configs: AgentConfig[];
      providers: ProviderStatus[];
    }>('/api/agent-configs/match', { method: 'POST', body: JSON.stringify(input) }),
  /** Bandingkan model tiap agent dengan daftar model live provider yang benar-benar dipakainya. */
  checkStaleRouting: () =>
    request<StaleRoutingReport>('/api/agent-configs/stale-routing', { method: 'POST' }),
  /**
   * `agentId` membatasi perbaikan pada satu agent; `plan` menerapkan rencana pratinjau apa adanya
   * sehingga perubahan daftar live setelah pratinjau tidak mengubah paket yang diterapkan. Model
   * default provider diganti di pengaturannya, bukan dengan mem-pin tiap agent.
   */
  repairStaleRouting: (input: { agentId?: AgentId; plan?: StaleRepairPlan } = {}) =>
    request<{
      runId: string | null;
      repaired: number;
      defaultsRepaired: number;
      repairs: StaleRepair[];
      defaults: StaleDefaultRepair[];
      configs: AgentConfig[];
      providers: ProviderStatus[];
      run: { runId: string; savedAt: string; total: number; applicable: number } | null;
    }>('/api/agent-configs/stale-repair', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  saveAgentConfig: (id: AgentId, patch: Partial<AgentConfig>, source?: AgentRoutingVersionSource) =>
    request<AgentConfig[]>(`/api/agent-configs/${id}`, {
      method: 'POST',
      body: JSON.stringify(source ? { ...patch, source } : patch),
    }),
  agentRoutingHistory: (id: AgentId) => request<AgentRoutingVersion[]>(`/api/agent-configs/${id}/history`),
  restoreAgentRouting: (id: AgentId, versionId: string) =>
    request<AgentConfig[]>(`/api/agent-configs/${id}/history/${versionId}/restore`, { method: 'POST' }),
  /** Paket "Cocokkan model" terakhir dan berapa agent yang masih bisa dikembalikan. */
  lastRoutingRun: () =>
    request<{
      run: { runId: string; savedAt: string; total: number; applicable: number } | null;
    }>('/api/agent-configs/match/last-run'),
  /**
   * Batalkan satu paket pencocokan; agent yang sudah diubah manual setelahnya dilewati.
   * `reset` berisi agent yang belum punya routing sebelumnya dan dikosongkan ke provider default.
   */
  undoAgentModelMatch: (input: { runId?: string } = {}) =>
    request<{
      runId: string;
      restored: AgentId[];
      reset: AgentId[];
      skipped: { agentId: AgentId; reason: 'changed' }[];
      /** Model default provider yang dikembalikan ke nilai sebelum perbaikan. */
      defaultsRestored: ProviderId[];
      defaultsSkipped: { provider: ProviderId; reason: 'changed' }[];
      configs: AgentConfig[];
      providers: ProviderStatus[];
      run: { runId: string; savedAt: string; total: number; applicable: number } | null;
    }>('/api/agent-configs/match/undo', { method: 'POST', body: JSON.stringify(input) }),
};
