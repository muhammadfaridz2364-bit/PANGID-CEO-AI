import path from 'node:path';
import type {
  Activity,
  AgentId,
  AgentRuntime,
  Meeting,
  OfficeState,
  Priority,
  ProviderId,
  Settings,
  Task,
} from '../shared/types';
import { AGENTS, AGENT_MAP, COMPANY } from '../shared/agents';
import {
  AGENT_MAP as AGENT_MAP_DB,
  addArchive,
  addMessage,
  addNotification,
  addProviderModel,
  buildProviderStatuses,
  clearMessages,
  countArchive,
  createCustomProvider,
  createTask,
  deleteCustomProvider,
  deleteTask,
  effectiveAgent,
  getAgentConfigs,
  getActivity,
  getAgentMetrics,
  getAgentProfileVersion,
  getEffectiveAgentRouting,
  getJob,
  getMeeting,
  getMessages,
  getNotifications,
  getProviderInfo,
  getProviderRow,
  getSettings,
  getTask,
  listArchive,
  listJobs,
  listMeetings,
  listTasks,
  logActivity,
  markNotificationsRead,
  now,
  replaceDetectedModels,
  resetAgentProfile,
  saveAgentConfig,
  saveAgentProfile,
  listAgentProfileVersions,
  listAgentRoutingVersions,
  getAgentRoutingVersion,
  getLatestRoutingRun,
  saveProvider,
  saveSettings,
  updateTask,
  deleteProviderModel,
  undoModelMatchRun,
} from './db';
import { AIError, callAI, listModels, resolveApiKey, testConnection } from './ai';
import { autoMatchAgentModels, checkStaleRouting, matchAgentModels, previewAgentModels, repairStaleRouting } from './modelMatch';
import type { StaleDefaultRepair, StaleRepair } from './modelMatch';
import { agentSystemPrompt } from './prompts';
import { startCommand, startMeeting } from './orchestrator';

const PORT = Number(process.env.PORT ?? process.env.PANGID_PORT ?? process.env.PIXEL_PORT ?? 8787);
const DIST = path.resolve(import.meta.dir, '..', 'dist');

// Origin yang diizinkan untuk CORS. Set env CORS_ORIGIN (pisahkan dengan koma) untuk production frontend.
const ALLOWED_ORIGINS = (process.env.CORS_ORIGIN ?? 'http://127.0.0.1:5173,http://localhost:5173')
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean);

function corsHeaders(requestOrigin: string | null): Record<string, string> {
  const origin =
    requestOrigin && ALLOWED_ORIGINS.includes(requestOrigin) ? requestOrigin : (ALLOWED_ORIGINS[0] ?? '*');
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-headers': 'content-type',
    'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    vary: 'Origin',
  };
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

function err(message: string, status = 400, code = 'bad_request'): Response {
  return json({ error: message, code }, status);
}

function readBody<T>(req: Request): Promise<T> {
  return req.json() as Promise<T>;
}

function providerLabel(id: ProviderId): string {
  return getProviderInfo(id)?.label ?? id;
}

/**
 * Satu-satunya pemicu pencocokan otomatis: saat API key disimpan untuk provider default,
 * dan hanya sekali seumur instalasi (lihat autoMatchAgentModels). Perubahan routing
 * berikutnya hanya lewat tombol "Cocokkan model" agar tidak berganti diam-diam.
 */
async function autoMatchOnKeySaved(provider: ProviderId): Promise<void> {
  const matched = await autoMatchAgentModels(provider);
  if (!matched) return;
  logActivity('PANGID', 'mencocokkan model agent', `${providerLabel(provider)} · ${matched} agent`, 'system');
}

function normalizeBaseUrl(raw: string): string | null {
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (url.username || url.password) return null;
    return url.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

function agentStatusFor(task: Task | null): AgentRuntime['status'] {
  if (!task) return 'idle';
  if (task.status === 'working') return 'working';
  if (task.status === 'reviewing') return 'reviewing';
  if (task.status === 'completed') return 'completed';
  if (task.status === 'failed') return 'failed';
  return 'idle';
}

function agentMessageFor(agentName: string, task: Task | null, fallback: string): string {
  if (!task) return 'Idle — siap menerima tugas.';
  if (task.status === 'working') return fallback;
  if (task.status === 'pending') return `Menunggu antrean: ${task.title}`;
  if (task.status === 'reviewing') return `Review hasil: ${task.title}`;
  if (task.status === 'completed') return `Selesai: ${task.title}`;
  if (task.status === 'failed') return `Tugas gagal: ${task.title}`;
  return fallback;
}

function progressFor(task: Task | null): number {
  if (!task) return 0;
  switch (task.status) {
    case 'pending':
      return 10;
    case 'working':
      return 45;
    case 'reviewing':
      return 80;
    case 'completed':
      return 100;
    case 'failed':
      return 100;
    default:
      return 0;
  }
}

function buildState(): OfficeState {
  const tasks = listTasks({ limit: 120 });
  const providers = buildProviderStatuses();
  const settings = getSettings();
  const configs = getAgentConfigs();

  const agents: AgentRuntime[] = AGENTS.map((base) => {
    const def = effectiveAgent(base.id);
    const own = tasks.filter((t) => t.agentId === def.id);
    const active = own.find((t) => t.status === 'working' || t.status === 'reviewing') ??
      own.find((t) => t.status === 'pending') ?? null;
    const latest = active ?? own[0] ?? null;
    const completed = own.filter((t) => t.status === 'completed').length;
    const failed = own.filter((t) => t.status === 'failed').length;
    const route = getEffectiveAgentRouting(def.id);
    const provider = providers.find((p) => p.id === route.provider);
    return {
      id: def.id,
      name: def.name,
      role: def.role,
      shortRole: def.shortRole,
      room: def.room,
      color: def.color,
      tagline: def.tagline,
      expertise: def.expertise,
      bio: def.bio,
      persona: def.persona,
      howToBrief: def.howToBrief,
      activity: def.activity,
      status: agentStatusFor(active),
      message: agentMessageFor(def.name, active, def.activity),
      currentTaskId: active?.id ?? null,
      currentTaskTitle: active?.title ?? null,
      progress: progressFor(active),
      completed,
      failed,
      provider: route.provider,
      model: route.model || provider?.model || null,
      aiReady: !!provider?.hasKey,
    };
  });

  const completedTasks = tasks.filter((t) => t.status === 'completed').length;
  const failedTasks = tasks.filter((t) => t.status === 'failed').length;
  const pendingTasks = tasks.filter((t) => t.status === 'pending' || t.status === 'working').length;
  const workingAgents = agents.filter((a) => a.status === 'working' || a.status === 'reviewing').length;
  const denom = completedTasks + failedTasks;

  return {
    company: { ...COMPANY },
    agents,
    stats: {
      totalAgents: AGENTS.length,
      activeAgents: workingAgents,
      workingAgents,
      idleAgents: AGENTS.length - workingAgents,
      completedTasks,
      failedTasks,
      pendingTasks,
      totalTasks: tasks.length,
      productivity: denom ? Math.round((completedTasks / denom) * 100) : 0,
      tokensIn: providers.reduce((s, p) => s + p.tokensIn, 0),
      tokensOut: providers.reduce((s, p) => s + p.tokensOut, 0),
      archiveCount: countArchive(),
    },
    tasks: tasks.slice(0, 40),
    activity: getActivity(60),
    jobs: listJobs(10),
    notifications: getNotifications(20),
    providers,
    agentConfigs: configs,
    settings,
    meetings: listMeetings(10),
    time: now(),
  };
}

const server = Bun.serve({
  port: PORT,
  hostname: process.env.HOST ?? '127.0.0.1',
  idleTimeout: 180,
  async fetch(req) {
    const url = new URL(req.url);
    const pathname = url.pathname;

    const requestOrigin = req.headers.get('origin');
    const CORS = corsHeaders(requestOrigin);

    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS });
    }

    if (pathname.startsWith('/api/')) {
      try {
        const res = await handleApi(req, url);
        for (const [k, v] of Object.entries(CORS)) res.headers.set(k, v);
        return res;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error('[api]', pathname, message);
        const response = err(message, 500, 'server_error');
        for (const [k, v] of Object.entries(CORS)) response.headers.set(k, v);
        return response;
      }
    }

    // Static SPA serving (production build).
    let rel = decodeURIComponent(pathname);
    if (rel === '/' || rel === '') rel = '/index.html';
    const filePath = path.join(DIST, rel);
    if (!filePath.startsWith(DIST)) return new Response('Forbidden', { status: 403 });
    const file = Bun.file(filePath);
    if (await file.exists()) {
      const type = filePath.endsWith('.html')
        ? 'text/html; charset=utf-8'
        : filePath.endsWith('.js')
          ? 'text/javascript; charset=utf-8'
          : filePath.endsWith('.css')
            ? 'text/css; charset=utf-8'
            : filePath.endsWith('.svg')
              ? 'image/svg+xml'
              : filePath.endsWith('.png')
                ? 'image/png'
                : filePath.endsWith('.woff2')
                  ? 'font/woff2'
                  : 'application/octet-stream';
      return new Response(file, {
        headers: {
          'content-type': type,
          'cache-control': filePath.endsWith('.html') ? 'no-cache' : 'public, max-age=3600',
        },
      });
    }
    const index = Bun.file(path.join(DIST, 'index.html'));
    if (await index.exists()) {
      return new Response(index, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    }
    return new Response(
      'PANGID AI OFFICE — frontend belum dibangun. Jalankan `bun run build` lalu refresh, atau gunakan `bun run dev`.',
      { status: 200, headers: { 'content-type': 'text/plain; charset=utf-8' } },
    );
  },
});

async function handleApi(req: Request, url: URL): Promise<Response> {
  const pathname = url.pathname.replace(/\/+$/, '') || '/api';
  const method = req.method;

  if (pathname === '/api/health') {
    return json({ ok: true, service: 'PANGID AI OFFICE', now: now(), port: PORT });
  }

  if (pathname === '/api/state' && method === 'GET') {
    return json(buildState());
  }

  // --- Agents ---
  if (pathname === '/api/agents' && method === 'GET') {
    return json(AGENTS);
  }

  const agentMessages = pathname.match(/^\/api\/agents\/([a-z]+)\/messages$/);
  if (agentMessages) {
    const id = agentMessages[1] as AgentId;
    if (!AGENT_MAP[id]) return err('Agent tidak ditemukan.', 404);
    if (method === 'GET') {
      return json(getMessages(id, 'chat', 200));
    }
    if (method === 'DELETE') {
      clearMessages(id, 'chat');
      logActivity(AGENT_MAP[id].name, 'menghapus riwayat chat', '', 'agent');
      return json({ ok: true });
    }
  }

  const agentChat = pathname.match(/^\/api\/agents\/([a-z]+)\/chat$/);
  if (agentChat && method === 'POST') {
    const id = agentChat[1] as AgentId;
    const agent = AGENT_MAP[id];
    if (!agent) return err('Agent tidak ditemukan.', 404);
    const body = await readBody<{ message?: string }>(req);
    const message = (body.message ?? '').trim();
    if (!message) return err('Pesan tidak boleh kosong.');

    const route = getEffectiveAgentRouting(id);
    if (!resolveApiKey(route.provider)) {
      return err(
        `${providerLabel(route.provider)} belum terhubung. Buka AI Settings dan masukkan API key untuk mulai mengobrol dengan ${agent.name}.`,
        503,
        'missing_key',
      );
    }

    // MIKA (asisten pribadi) dapat membuat rapat harian/penting via chat.
    if (id === 'mika') {
      const lower = message.toLowerCase();
      let kind: 'daily' | 'important' | null = null;
      if (/rapat\s*(harian|daily)/.test(lower)) kind = 'daily';
      else if (/rapat\s*(penting|important)/.test(lower)) kind = 'important';
      else if (/buat(kan)?\s*rapat|jadwalkan\s*rapat/.test(lower)) kind = 'daily';
      if (kind) {
        const preset =
          kind === 'daily'
            ? { topic: 'Rapat Harian — sinkronisasi & rencana hari ini', participants: ['nova', 'kai', 'pixel'] as AgentId[] }
            : { topic: 'Rapat Penting — keputusan strategis perusahaan', participants: ['nova', 'kai', 'pixel', 'orion'] as AgentId[] };
        const novaRoute = getEffectiveAgentRouting('nova');
        if (!resolveApiKey(novaRoute.provider)) {
          return err(
            `${providerLabel(novaRoute.provider)} belum terhubung. Rapat membutuhkan AI untuk setiap peserta.`,
            503,
            'missing_key',
          );
        }
        const result = startMeeting(preset.topic, preset.participants);
        const reply = `${kind === 'daily' ? 'Rapat harian' : 'Rapat penting'} dibuat: "${preset.topic}" dengan ${preset.participants
          .map((p) => AGENT_MAP[p].name)
          .join(', ')}. Buka Meeting Room untuk melihat notulen (ID: ${result.meetingId}).`;
        addMessage(id, 'assistant', reply, 'chat');
        logActivity('MIKA', 'membuat rapat', preset.topic, 'agent');
        return json({
          reply,
          usage: { input: 0, output: 0 },
          provider: route.provider,
          model: route.model,
          latencyMs: 0,
        });
      }
    }

    const history = getMessages(id, 'chat', 20)
      .slice(-16)
      .map((m) => ({
        role: (m.role === 'assistant' ? 'assistant' : 'user') as 'assistant' | 'user',
        content: m.content,
      }));

    addMessage(id, 'user', message, 'chat');
    logActivity(agent.name, 'menerima pesan langsung dari CEO', message.slice(0, 120), 'agent');

    try {
      const res = await callAI({
        provider: route.provider,
        model: route.model,
        temperature: route.temperature,
        maxTokens: 3000,
        meta: { agentId: id, kind: 'chat' },
        messages: [
          { role: 'system', content: agentSystemPrompt(agent) },
          ...history,
          { role: 'user', content: message },
        ],
      });
      addMessage(id, 'assistant', res.text, 'chat');
      logActivity(agent.name, 'membalas pesan CEO', res.text.slice(0, 120), 'agent');
      return json({
        reply: res.text,
        usage: res.usage,
        provider: res.provider,
        model: res.model,
        latencyMs: res.latencyMs,
      });
    } catch (e) {
      const messageText = e instanceof Error ? e.message : String(e);
      addMessage(id, 'system', `Pesan gagal diproses: ${messageText}`, 'chat');
      logActivity(agent.name, 'gagal membalas pesan', messageText, 'error');
      return err(messageText, 502, e instanceof AIError ? e.code : 'ai_error');
    }
  }

  // --- Tasks ---
  if (pathname === '/api/tasks' && method === 'GET') {
    const status = url.searchParams.get('status') ?? undefined;
    const agentId = url.searchParams.get('agent') ?? undefined;
    return json(listTasks({ status, agentId, limit: 200 }));
  }
  if (pathname === '/api/tasks' && method === 'POST') {
    const body = await readBody<{
      title?: string;
      description?: string;
      agentId?: AgentId;
      priority?: Priority;
    }>(req);
    const agent = body.agentId && AGENT_MAP[body.agentId] ? AGENT_MAP[body.agentId] : null;
    if (!agent) return err('Agent tidak valid.');
    const title = (body.title ?? '').trim();
    if (!title) return err('Judul tugas wajib diisi.');
    const task = createTask({
      title,
      description: (body.description ?? title).trim(),
      agentId: agent.id,
      priority: body.priority ?? 'normal',
      source: 'ceo',
    });
    logActivity('PANGID', 'membuat tugas manual', `${agent.name} — ${title}`, 'task');
    return json(task, 201);
  }

  const taskRoute = pathname.match(/^\/api\/tasks\/([A-Za-z0-9_]+)(\/run|\/cancel)?$/);
  if (taskRoute) {
    const taskId = taskRoute[1];
    const action = taskRoute[2];
    const task = getTask(taskId);
    if (!task) return err('Tugas tidak ditemukan.', 404);

    if (method === 'GET' && !action) return json(task);
    if (method === 'DELETE' && !action) {
      deleteTask(taskId);
      logActivity('PANGID', 'menghapus tugas', task.title, 'task');
      return json({ ok: true });
    }
    if (method === 'POST' && action === '/cancel') {
      if (task.status === 'completed') return err('Tugas yang sudah selesai tidak bisa dibatalkan.');
      updateTask(taskId, {
        status: 'failed',
        result: task.result ?? 'Dibatalkan oleh PANGID.',
        log: 'Dibatalkan oleh PANGID.',
        completedAt: now(),
      });
      logActivity('PANGID', 'membatalkan tugas', task.title, 'task');
      return json(getTask(taskId));
    }
    if (method === 'POST' && action === '/run') {
      if (task.status === 'working') return err('Tugas sedang berjalan.');
      const { executeTask } = await import('./orchestrator');
      updateTask(taskId, { status: 'pending', log: 'Dijalankan ulang oleh PANGID.' });
      const agent = AGENT_MAP[task.agentId];
      logActivity('PANGID', 'menjalankan tugas manual', `${
        agent?.name ?? task.agentId
      } — ${task.title}`, 'task');
      void executeTask(getTask(taskId)!, {
        command: task.description,
        planSummary: 'Tugas manual dari CEO PANGID.',
      });
      return json(getTask(taskId));
    }
  }

  // --- Command center / NOVA ---
  if (pathname === '/api/command' && method === 'POST') {
    const body = await readBody<{ command?: string; agentId?: AgentId | null }>(req);
    const command = (body.command ?? '').trim();
    if (!command) return err('Perintah tidak boleh kosong.');
    const forced = body.agentId && AGENT_MAP[body.agentId] && body.agentId !== 'nova' ? body.agentId : null;
    const route = getEffectiveAgentRouting('nova');
    if (!resolveApiKey(route.provider)) {
      return err(
        `NOVA belum bisa memproses perintah: ${providerLabel(route.provider)} belum terhubung. Buka AI Settings untuk memasukkan API key.`,
        503,
        'missing_key',
      );
    }
    const jobId = startCommand(command, forced);
    return json({ jobId });
  }

  const jobRoute = pathname.match(/^\/api\/jobs\/([A-Za-z0-9_]+)$/);
  if (jobRoute && method === 'GET') {
    const job = getJob(jobRoute[1]);
    if (!job) return err('Job tidak ditemukan.', 404);
    return json(job);
  }

  // --- Archive ---
  if (pathname === '/api/archive' && method === 'GET') {
    return json(listArchive(url.searchParams.get('q') ?? ''));
  }

  if (pathname === '/api/activity' && method === 'GET') {
    const limit = Number(url.searchParams.get('limit') ?? 100);
    return json(getActivity(Number.isFinite(limit) ? Math.min(limit, 300) : 100));
  }

  if (pathname === '/api/notifications' && method === 'GET') {
    return json(getNotifications(30));
  }
  if (pathname === '/api/notifications/read' && method === 'POST') {
    markNotificationsRead();
    return json({ ok: true });
  }

  // --- Meetings ---
  if (pathname === '/api/meetings' && method === 'GET') {
    return json(listMeetings(30));
  }
  if (pathname === '/api/meetings' && method === 'POST') {
    const body = await readBody<{ topic?: string; agentIds?: AgentId[] }>(req);
    const topic = (body.topic ?? '').trim();
    if (!topic) return err('Topik rapat wajib diisi.');
    const participants = (body.agentIds ?? []).filter((id) => AGENT_MAP[id]).slice(0, 6);
    if (!participants.length) return err('Pilih minimal satu agent untuk rapat.');
    const novaRoute = getEffectiveAgentRouting('nova');
    if (!resolveApiKey(novaRoute.provider)) {
      return err(
        'Rapat membutuhkan AI yang terhubung untuk setiap peserta. Konfigurasikan provider di AI Settings.',
        503,
        'missing_key',
      );
    }
    const result = startMeeting(topic, participants);
    return json(result);
  }
  const meetingRoute = pathname.match(/^\/api\/meetings\/([A-Za-z0-9_]+)$/);
  if (meetingRoute && method === 'GET') {
    const meeting = getMeeting(meetingRoute[1]);
    if (!meeting) return err('Rapat tidak ditemukan.', 404);
    return json(meeting);
  }

  // --- Settings & providers ---
  if (pathname === '/api/settings' && method === 'GET') {
    return json(getSettings());
  }
  if (pathname === '/api/settings' && method === 'POST') {
    const body = await readBody<Partial<Settings>>(req);
    if (body.activeProvider !== undefined && !getProviderRow(body.activeProvider)) {
      return err('Provider default tidak ditemukan.');
    }
    const next = saveSettings(body);
    logActivity('PANGID', 'memperbarui settings', Object.keys(body).join(', '), 'system');
    return json(next);
  }

  if (pathname === '/api/providers' && method === 'GET') {
    return json(buildProviderStatuses());
  }

  if (pathname === '/api/providers' && method === 'POST') {
    const body = await readBody<{ label?: string; baseUrl?: string; apiKey?: string; model?: string }>(req);
    const label = (body.label ?? '').trim();
    const baseUrl = normalizeBaseUrl(body.baseUrl ?? '');
    const apiKey = (body.apiKey ?? '').trim();
    if (!label) return err('Nama provider wajib diisi.');
    if (label.length > 60) return err('Nama provider maksimal 60 karakter.');
    if (!baseUrl) return err('Base URL harus berupa alamat http:// atau https:// yang valid.');
    if (!apiKey) return err('API key wajib diisi untuk provider baru.');
    const row = createCustomProvider({ label, baseUrl, apiKey, model: (body.model ?? '').trim() });
    logActivity('PANGID', 'menambahkan provider AI', label, 'system');
    return json({ id: row.id, providers: buildProviderStatuses() }, 201);
  }

  // Berjangkar `$` dan berakhiran `/models`, jadi tidak pernah cocok dengan route provider di bawahnya.
  const providerModels = pathname.match(/^\/api\/providers\/([a-z0-9][a-z0-9-]*)\/models$/);
  if (providerModels) {
    const provider = providerModels[1];
    const info = getProviderInfo(provider);
    if (!info) return err('Provider tidak ditemukan.', 404);

    if (method === 'GET') {
      try {
        const models = await listModels(provider);
        replaceDetectedModels(provider, models);
        logActivity('PANGID', 'memuat daftar model', `${info.label} · ${models.length} model`, 'system');
        return json({ models, providers: buildProviderStatuses() });
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        return err(message, 502, 'models_error');
      }
    }

    if (method === 'POST') {
      const body = await readBody<{ model?: string }>(req);
      const model = (body.model ?? '').trim();
      if (!model) return err('Nama model wajib diisi.');
      if (model.length > 200 || /[\r\n]/.test(model)) return err('Nama model tidak valid.');
      addProviderModel(provider, model, 'manual');
      const row = getProviderRow(provider);
      if (row && !row.model) saveProvider(provider, { model });
      logActivity('PANGID', 'menambahkan model manual', `${info.label} · ${model}`, 'system');
      return json(buildProviderStatuses());
    }

    if (method === 'DELETE') {
      const body = await readBody<{ model?: string }>(req).catch(() => ({} as { model?: string }));
      const model = (body.model ?? '').trim();
      if (!model) return err('Nama model wajib diisi.');
      if (model.length > 200 || /[\r\n]/.test(model)) return err('Nama model tidak valid.');
      const deleted = deleteProviderModel(provider, model);
      if (!deleted.removed) {
        return err(`Model ${model} tidak ditemukan di ${info.label}.`, 404);
      }
      logActivity(
        'PANGID',
        'menghapus model manual',
        `${info.label} · ${model}${
          deleted.agentsReset ? ` · ${deleted.agentsReset} routing agent dikembalikan ke default` : ''
        }`,
        'system',
      );
      return json(buildProviderStatuses());
    }
  }

  const providerDelete = pathname.match(/^\/api\/providers\/([a-z0-9][a-z0-9-]*)$/);
  if (providerDelete && method === 'DELETE') {
    const provider = providerDelete[1];
    if (!deleteCustomProvider(provider)) {
      return err('Provider bawaan tidak bisa dihapus, atau provider tidak ditemukan.', 400);
    }
    logActivity('PANGID', 'menghapus provider AI', provider, 'system');
    return json(buildProviderStatuses());
  }

  const providerRoute = pathname.match(
    /^\/api\/providers\/([a-z0-9][a-z0-9-]*)(\/test|\/test-model|\/clear)?$/,
  );
  if (providerRoute) {
    const provider = providerRoute[1];
    const action = providerRoute[2];
    const info = getProviderInfo(provider);
    if (!info) return err('Provider tidak ditemukan.', 404);

    if (method === 'POST' && !action) {
      const body = await readBody<{ apiKey?: string; model?: string; baseUrl?: string }>(req);
      const patch: { api_key?: string; model?: string; base_url?: string; status?: string; last_error?: string | null } = {};
      if (body.apiKey !== undefined && body.apiKey.trim() !== '') {
        patch.api_key = body.apiKey.trim();
        patch.status = 'disconnected';
        patch.last_error = null;
      }
      if (body.model !== undefined) {
        const model = body.model.trim();
        patch.model = model || info.defaultModel;
      }
      if (body.baseUrl !== undefined) {
        const raw = body.baseUrl.trim();
        if (!raw && info.builtin) {
          patch.base_url = '';
        } else {
          const baseUrl = normalizeBaseUrl(raw);
          if (!baseUrl) return err('Base URL harus berupa alamat http:// atau https:// yang valid.');
          patch.base_url = baseUrl;
        }
      }
      saveProvider(provider, patch);
      logActivity('PANGID', 'memperbarui konfigurasi provider', info.label, 'system');
      if (patch.api_key) await autoMatchOnKeySaved(provider);
      return json(buildProviderStatuses());
    }

    if (method === 'POST' && action === '/clear') {
      saveProvider(provider, { api_key: '', status: 'disconnected', last_error: null, last_tested: null });
      logActivity('PANGID', 'menghapus API key', info.label, 'system');
      return json(buildProviderStatuses());
    }

    if (method === 'POST' && action === '/test') {
      const body = await readBody<{ apiKey?: string; model?: string }>(req).catch(() => ({} as { apiKey?: string; model?: string }));
      if (body.apiKey && body.apiKey.trim()) {
        saveProvider(provider, { api_key: body.apiKey.trim() });
      }
      const row = getProviderRow(provider);
      const hasKey = !!row?.api_key || (!!info.envKey && !!process.env[info.envKey]);
      if (!hasKey) {
        saveProvider(provider, {
          status: 'failed',
          last_error: 'API key belum diisi.',
          last_tested: now(),
        });
        return err('API key belum diisi untuk provider ini.', 400, 'missing_key');
      }
      // Mark as testing in DB so polling UI can show the transient state.
      saveProvider(provider, { status: 'testing', last_error: null });
      const result = await testConnection(provider, body.model ?? row?.model);
      // A 503/429 means the provider is busy, not that the key is wrong. If the
      // model listing accepts the key, keep it as `busy` instead of `failed`.
      const keyConfirmed = !result.ok && result.transient === true && result.keyValid === 'valid';
      const keyRejected =
        !result.ok && (result.keyValid === 'invalid' || /HTTP 401|HTTP 403/.test(result.error ?? ''));
      let lastError = result.ok ? null : (result.error ?? null);
      if (keyConfirmed && lastError) {
        lastError = `API key valid dan tersimpan — ini gangguan sementara di provider, bukan masalah key. ${lastError}`;
      }
      saveProvider(provider, {
        status: result.ok ? 'connected' : keyConfirmed ? 'busy' : 'failed',
        last_tested: now(),
        last_error: lastError,
        model: result.model || row?.model || '',
      });
      logActivity(
        'SYSTEM',
        result.ok ? 'koneksi AI berhasil diuji' : keyConfirmed ? 'provider sibuk, API key valid' : 'koneksi AI gagal diuji',
        `${info.label} · ${result.model}${result.ok ? ` · ${result.latencyMs} ms` : ''}`,
        result.ok || keyConfirmed ? 'system' : 'error',
      );
      if (!result.ok) {
        if (keyConfirmed) {
          addNotification(
            'Provider sedang sibuk',
            `${info.label} · ${result.model} overload, API key Anda valid. Coba lagi sebentar.`,
            'info',
          );
        } else if (keyRejected) {
          addNotification('API key ditolak', `${info.label}: API key tidak diterima provider. Periksa key di AI Settings.`, 'error');
        } else {
          addNotification('Koneksi AI gagal', `${info.label}: ${(result.error ?? 'Tidak diketahui').slice(0, 180)}`, 'error');
        }
        return json({ ...result, providers: buildProviderStatuses() }, 200);
      }
      return json({ ...result, providers: buildProviderStatuses() });
    }

    // Uji satu model percobaan. Berbeda dari `/test`, route ini sengaja TIDAK memanggil
    // saveProvider: status, last_tested, dan last_error provider harus tetap seperti sebelumnya.
    if (method === 'POST' && action === '/test-model') {
      const body = await readBody<{ model?: string }>(req).catch(() => ({} as { model?: string }));
      const current = getProviderRow(provider);
      const model = (body.model ?? '').trim() || current?.model || info.defaultModel;
      const hasKey = !!current?.api_key || (!!info.envKey && !!process.env[info.envKey]);
      if (!hasKey) {
        return json({
          ok: false,
          latencyMs: 0,
          provider,
          model,
          error: `API key ${info.label} belum diisi.`,
          keyValid: 'unknown' as const,
        });
      }
      return json(await testConnection(provider, model));
    }
  }

  if (pathname === '/api/agent-configs' && method === 'GET') {
    return json(getAgentConfigs());
  }

  // Cocokkan model ke tiap agent sesuai kebutuhan agent — route ini harus di atas `/api/agent-configs/:id`.
  if (pathname === '/api/agent-configs/match' && method === 'POST') {
    const body = await readBody<{ provider?: ProviderId; overwrite?: boolean; dryRun?: boolean }>(req).catch(
      () => ({} as { provider?: ProviderId; overwrite?: boolean; dryRun?: boolean }),
    );
    const provider = body.provider ?? getSettings().activeProvider;
    try {
      // dryRun: hitung perubahan tanpa menulis apa pun, untuk pratinjau di UI.
      if (body.dryRun) {
        return json({
          ...(await previewAgentModels({ provider, overwrite: !!body.overwrite })),
          configs: getAgentConfigs(),
          providers: buildProviderStatuses(),
        });
      }
      const result = await matchAgentModels({ provider, overwrite: !!body.overwrite });
      logActivity(
        'PANGID',
        'mencocokkan model agent',
        `${providerLabel(provider)} · ${result.changes.length} agent · ${result.models.length} model tersedia` +
          `${result.skipped ? ` · ${result.skipped} dilewati` : ''}`,
        'system',
      );
      return json({ ...result, configs: getAgentConfigs(), providers: buildProviderStatuses() });
    } catch (e) {
      return err(e instanceof Error ? e.message : String(e), 400, 'match_failed');
    }
  }

  // --- Batalkan satu paket "Cocokkan model" ---
  if (pathname === '/api/agent-configs/match/last-run' && method === 'GET') {
    return json({ run: getLatestRoutingRun() });
  }

  if (pathname === '/api/agent-configs/match/undo' && method === 'POST') {
    const body = await readBody<{ runId?: string }>(req).catch(() => ({} as { runId?: string }));
    const runId = body.runId ?? getLatestRoutingRun()?.runId;
    if (!runId) return err('Belum ada pencocokan model yang bisa dibatalkan.', 404, 'no_run');
    try {
      // Agent yang routing-nya sudah berubah sesudah pencocokan dilewati oleh undoModelMatchRun;
      // agent tanpa riwayat sebelumnya dikosongkan agar mengikuti provider default.
      const result = undoModelMatchRun(runId);
      if (result.restored.length || result.reset.length || result.skipped.length) {
        logActivity(
          'PANGID',
          'membatalkan pencocokan model',
          [
            `${result.restored.length} agent dikembalikan`,
            result.reset.length ? `${result.reset.length} agent direset ke routing kosong` : '',
            result.skipped.length ? `${result.skipped.length} dilewati karena sudah diubah manual` : '',
          ]
            .filter(Boolean)
            .join(' · '),
          'system',
        );
      }
      return json({
        ...result,
        configs: getAgentConfigs(),
        providers: buildProviderStatuses(),
        run: getLatestRoutingRun(),
      });
    } catch (e) {
      return err(e instanceof Error ? e.message : String(e), 400, 'undo_failed');
    }
  }

  // --- Perbaiki routing usang, bisa dibatalkan sebagai satu paket ---
  // Tanpa `agentId`: semua agent yang usang. Dengan `agentId`: hanya agent itu, memakai saran
  // model live yang sama sehingga routing tidak dikosongkan ke model default yang mungkin usang.
  if (pathname === '/api/agent-configs/stale-repair' && method === 'POST') {
    try {
      const body = await readBody<{
        agentId?: AgentId;
        plan?: {
          agents?: { agentId?: string; provider?: string; model?: string }[];
          defaults?: { provider?: string; model?: string }[];
        };
      }>(req);
      if (body.agentId != null && !AGENT_MAP_DB[body.agentId]) {
        return err('Agent tidak ditemukan.', 404);
      }
      // Rencana pratinjau diterapkan apa adanya (tanpa memeriksa ulang daftar live). Bentuknya
      // divalidasi di sini agar payload yang tidak lengkap ditolak sebelum routing disentuh.
      let plan: { agents: StaleRepair[]; defaults: StaleDefaultRepair[] } | undefined;
      if (body.plan !== undefined) {
        if (typeof body.plan !== 'object' || body.plan === null) return err('Rencana perbaikan tidak valid.');
        if (body.plan.agents !== undefined && !Array.isArray(body.plan.agents)) {
          return err('Daftar perbaikan agent tidak valid.');
        }
        if (body.plan.defaults !== undefined && !Array.isArray(body.plan.defaults)) {
          return err('Daftar perbaikan model default tidak valid.');
        }
        plan = { agents: [], defaults: [] };
        for (const row of body.plan.agents ?? []) {
          const agentId = row?.agentId as AgentId | undefined;
          if (!agentId || !AGENT_MAP_DB[agentId]) return err('Agent tidak ditemukan.', 404);
          if (!row?.provider || !getProviderRow(row.provider as ProviderId)) {
            return err('Provider untuk agent tidak ditemukan.');
          }
          if (!row?.model) return err('Model pengganti tidak boleh kosong.');
          plan.agents.push({ agentId, provider: row.provider as ProviderId, model: row.model });
        }
        for (const row of body.plan.defaults ?? []) {
          if (!row?.provider || !getProviderRow(row.provider as ProviderId)) {
            return err('Provider untuk model default tidak ditemukan.');
          }
          if (!row?.model) return err('Model default pengganti tidak boleh kosong.');
          plan.defaults.push({ provider: row.provider as ProviderId, model: row.model });
        }
      }
      const result = await repairStaleRouting(
        listModels,
        plan ? { plan } : body.agentId ? { agentId: body.agentId } : {},
      );
      if (result.repaired || result.defaultsRepaired) {
        logActivity(
          'PANGID',
          'memperbaiki routing usang',
          plan
            ? `${result.repaired} routing agent & ${result.defaultsRepaired} model default diperbaiki dari pratinjau perbaiki semua`
            : body.agentId
              ? `${AGENT_MAP_DB[body.agentId].name} diperbaiki dari pemeriksaan routing usang`
              : `${result.repaired} routing agent & ${result.defaultsRepaired} model default diperbaiki dari pemeriksaan routing usang`,
          'system',
        );
      }
      return json({
        ...result,
        configs: getAgentConfigs(),
        providers: buildProviderStatuses(),
        run: getLatestRoutingRun(),
      });
    } catch (e) {
      return err(e instanceof Error ? e.message : String(e), 502, 'stale_repair_failed');
    }
  }

  // --- Riwayat routing model per agent (provider/model/temperature) ---
  const agentRoutingHistoryRoute = pathname.match(/^\/api\/agent-configs\/([a-z]+)\/history$/);
  if (agentRoutingHistoryRoute && method === 'GET') {
    const id = agentRoutingHistoryRoute[1] as AgentId;
    if (!AGENT_MAP_DB[id]) return err('Agent tidak ditemukan.', 404);
    return json(listAgentRoutingVersions(id));
  }

  const restoreRoutingRoute = pathname.match(
    /^\/api\/agent-configs\/([a-z]+)\/history\/([A-Za-z0-9_]+)\/restore$/,
  );
  if (restoreRoutingRoute && method === 'POST') {
    const id = restoreRoutingRoute[1] as AgentId;
    const base = AGENT_MAP_DB[id];
    if (!base) return err('Agent tidak ditemukan.', 404);
    const version = getAgentRoutingVersion(id, restoreRoutingRoute[2]);
    if (!version) return err('Versi routing tidak ditemukan.', 404);
    // Snapshot versi ini otomatis tersimpan sebagai versi baru, jadi pemulihan bisa dibatalkan lagi.
    saveAgentConfig(
      id,
      { provider: version.provider, model: version.model, temperature: version.temperature },
      'revert',
    );
    logActivity(
      'PANGID',
      'memulihkan routing model agent',
      `${base.name} · ${version.provider ?? 'default provider'} · ${version.model || 'model default'}`,
      'system',
    );
    return json(getAgentConfigs());
  }

  // --- Pemeriksaan routing usang: model agent vs daftar model live provider yang dipakainya ---
  if (pathname === '/api/agent-configs/stale-routing' && method === 'POST') {
    try {
      const report = await checkStaleRouting();
      if (report.stale.length || report.staleDefaults.length) {
        const agents = report.stale.map((s) => `${s.name} · ${s.providerLabel} · ${s.model}`);
        const defaults = report.staleDefaults.map(
          (d) => `default ${d.providerLabel} · ${d.model} (${d.agents.length} agent)`,
        );
        logActivity('PANGID', 'menemukan routing usang', [...agents, ...defaults].join(', '), 'error');
      }
      return json(report);
    } catch (e) {
      return err(e instanceof Error ? e.message : String(e), 502, 'stale_routing_failed');
    }
  }

  const agentConfigRoute = pathname.match(/^\/api\/agent-configs\/([a-z]+)$/);
  if (agentConfigRoute && method === 'POST') {
    const id = agentConfigRoute[1] as AgentId;
    if (!AGENT_MAP_DB[id]) return err('Agent tidak ditemukan.', 404);
    const body = await readBody<{ provider?: ProviderId | null; model?: string; temperature?: number; source?: string }>(req);
    if (body.provider != null && !getProviderRow(body.provider)) {
      return err('Provider untuk agent tidak ditemukan.');
    }
    const source = body.source === 'cleanup' ? 'cleanup' : 'edit';
    saveAgentConfig(id, body, source);
    logActivity('PANGID', 'mengubah konfigurasi model agent', AGENT_MAP_DB[id].name, 'system');
    return json(getAgentConfigs());
  }

  // --- Metrik per agent dari panggilan AI & tugas nyata ---
  const agentMetricsRoute = pathname.match(/^\/api\/agents\/([a-z]+)\/metrics$/);
  if (agentMetricsRoute && method === 'GET') {
    const id = agentMetricsRoute[1] as AgentId;
    if (!AGENT_MAP_DB[id]) return err('Agent tidak ditemukan.', 404);
    return json(getAgentMetrics(id));
  }

  // --- Riwayat versi bio/persona/cara menugaskan ---
  const agentVersionsRoute = pathname.match(/^\/api\/agents\/([a-z]+)\/versions$/);
  if (agentVersionsRoute && method === 'GET') {
    const id = agentVersionsRoute[1] as AgentId;
    if (!AGENT_MAP_DB[id]) return err('Agent tidak ditemukan.', 404);
    return json(listAgentProfileVersions(id));
  }

  const restoreVersionRoute = pathname.match(/^\/api\/agents\/([a-z]+)\/versions\/([A-Za-z0-9_]+)\/restore$/);
  if (restoreVersionRoute && method === 'POST') {
    const id = restoreVersionRoute[1] as AgentId;
    const base = AGENT_MAP_DB[id];
    if (!base) return err('Agent tidak ditemukan.', 404);
    const version = getAgentProfileVersion(id, restoreVersionRoute[2]);
    if (!version) return err('Versi profil tidak ditemukan.', 404);
    // Snapshot lama bisa punya field kosong; jangan biarkan itu menimpa default agent.
    saveAgentProfile(
      id,
      {
        bio: version.bio.trim() || base.bio,
        persona: version.persona.trim() || base.persona,
        howToBrief: version.howToBrief.trim() || base.howToBrief,
      },
      'restore',
    );
    logActivity('PANGID', 'memulihkan versi profil agent', base.name, 'agent');
    const saved = effectiveAgent(id);
    return json({ agentId: id, bio: saved.bio, persona: saved.persona, howToBrief: saved.howToBrief, custom: true });
  }

  // --- Pratinjau system prompt final (tanpa memanggil AI) ---
  const agentPromptRoute = pathname.match(/^\/api\/agents\/([a-z]+)\/prompt$/);
  if (agentPromptRoute && method === 'GET') {
    const id = agentPromptRoute[1] as AgentId;
    const agent = AGENT_MAP_DB[id];
    if (!agent) return err('Agent tidak ditemukan.', 404);
    return json({ agentId: id, prompt: agentSystemPrompt(agent) });
  }

  // --- Agent bio & persona (editable, menimpa default kode) ---
  const agentProfileRoute = pathname.match(/^\/api\/agents\/([a-z]+)\/profile$/);
  if (agentProfileRoute) {
    const id = agentProfileRoute[1] as AgentId;
    const base = AGENT_MAP_DB[id];
    if (!base) return err('Agent tidak ditemukan.', 404);

    if (method === 'PUT') {
      const body = await readBody<{ bio?: string; persona?: string; howToBrief?: string }>(req);
      const bio = (body.bio ?? '').trim();
      const persona = (body.persona ?? '').trim();
      const howToBrief = (body.howToBrief ?? '').trim();
      if (!bio || !persona || !howToBrief) return err('Bio, persona, dan cara menugaskan wajib diisi.');
      saveAgentProfile(id, { bio, persona, howToBrief });
      logActivity('PANGID', 'memperbarui bio, persona & cara menugaskan agent', base.name, 'agent');
      const saved = effectiveAgent(id);
      return json({ agentId: id, bio: saved.bio, persona: saved.persona, howToBrief: saved.howToBrief, custom: true });
    }

    if (method === 'DELETE') {
      resetAgentProfile(id);
      logActivity('PANGID', 'mengembalikan profil agent ke default', base.name, 'agent');
      return json({
        agentId: id,
        bio: base.bio,
        persona: base.persona,
        howToBrief: base.howToBrief,
        custom: false,
      });
    }
  }

  // --- Manual archive entry (e.g. saving a meeting note to archive from UI) ---
  if (pathname === '/api/archive' && method === 'POST') {
    const body = await readBody<{ title?: string; content?: string; kind?: string }>(req);
    const title = (body.title ?? '').trim();
    const content = (body.content ?? '').trim();
    if (!title || !content) return err('Judul dan konten wajib diisi.');
    const entry = addArchive({
      agentId: 'system',
      title,
      kind: body.kind ?? 'Catatan',
      content,
    });
    return json(entry, 201);
  }

  return err(`Endpoint ${method} ${pathname} tidak ditemukan.`, 404, 'not_found');
}

console.log(`\n  ██ PANGID AI OFFICE — PANGID CORPORATION`);
console.log(`  ▸ API + SPA : http://${server.hostname}:${server.port}`);
console.log(`  ▸ Database  : data/pangid-office.db`);
console.log(`  ▸ Mode      : ${process.env.NODE_ENV ?? 'development'}\n`);
