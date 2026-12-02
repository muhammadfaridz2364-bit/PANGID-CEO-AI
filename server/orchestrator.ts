import type { AgentId, JobStep, MeetingResponse, Priority, Task } from '../shared/types';
import { AGENTS, AGENT_MAP } from '../shared/agents';
import {
  addArchive,
  addMessage,
  addNotification,
  createJob,
  createMeeting,
  createTask,
  getEffectiveAgentRouting,
  getJob,
  getMeeting,
  getTask,
  logActivity,
  now,
  updateJob,
  updateMeeting,
  updateTask,
} from './db';
import { AIError, callAI } from './ai';
import {
  MEETING_NOTES_SYSTEM,
  NOVA_REPORT_SYSTEM,
  agentSystemPrompt,
  novaPlanSystemPrompt,
  agentPickFallback,
  delegationPrompt,
  meetingPrompt,
} from './prompts';

const AGENT_IDS = new Set<string>(AGENTS.map((a) => a.id));
const MAX_PARALLEL = 3;

export interface PlanStep {
  agent: AgentId;
  title: string;
  description: string;
  priority: Priority;
}

export interface NovaPlan {
  reply: string;
  summary: string;
  steps: PlanStep[];
}

function parseJsonLoose<T>(text: string): T | null {
  let cleaned = text.trim();
  cleaned = cleaned.replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function normalizePriority(p: unknown): Priority {
  return p === 'low' || p === 'high' || p === 'critical' ? p : 'normal';
}

const AGENT_DOMAIN: Record<AgentId, string> = {
  nova: 'Manajemen operasi',
  kai: 'Software engineering',
  eira: 'Riset',
  lexi: 'Penulisan',
  pixel: 'Desain',
  orion: 'Analisis data',
  ryu: 'Analisis MLBB',
  victor: 'Analisis sepak bola',
  mika: 'Produktivitas & agenda',
  sentinel: 'Keamanan',
};

export function archiveKind(agentId: AgentId): string {
  return AGENT_DOMAIN[agentId] ?? 'Umum';
}

/** Ask NOVA for a delegation plan. Throws AIError when no provider is configured. */
export async function planCommand(command: string, forcedAgent?: AgentId | null): Promise<NovaPlan> {
  const nova = AGENT_MAP.nova;
  const route = getEffectiveAgentRouting('nova');
  const result = await callAI({
    provider: route.provider,
    model: route.model,
    temperature: 0.3,
    maxTokens: 1400,
    meta: { agentId: 'nova', kind: 'plan' },
    messages: [
      { role: 'system', content: novaPlanSystemPrompt() },
      {
        role: 'user',
        content: `${forcedAgent ? `CEO secara eksplisit menugaskan ${AGENT_MAP[forcedAgent].name} (${forcedAgent}). Rencana harus mengutamakan agent ini.\n` : ''}PERINTAH CEO PANGID:\n"${command}"\n\nBuat rencana delegasi sekarang (JSON).`,
      },
    ],
  });

  const parsed = parseJsonLoose<{
    reply?: string;
    summary?: string;
    steps?: { agent?: string; title?: string; description?: string; priority?: string }[];
  }>(result.text);

  if (!parsed || !Array.isArray(parsed.steps)) {
    // Deterministic fallback so the command is not lost, and be transparent about it.
    const fallbackAgents = forcedAgent ? [forcedAgent] : agentPickFallback(command);
    const steps: PlanStep[] = fallbackAgents.map((agentId) => ({
      agent: agentId,
      title: `Tangani permintaan: ${command.slice(0, 70)}`,
      description: `Permintaan langsung CEO PANGID:\n${command}\n\nKerjakan sesuai keahlianmu dan berikan deliverable final.`,
      priority: 'normal',
    }));
    return {
      reply:
        'Rencana AI tidak bisa saya parse dengan format yang diminta, jadi saya memakai routing deterministik berdasarkan kata kunci perintah. Rencana tetap dijalankan oleh agent yang relevan.',
      summary: `Routing fallback: ${fallbackAgents.map((a) => AGENT_MAP[a].name).join(', ')}`,
      steps,
    };
  }

  const steps: PlanStep[] = [];
  for (const s of parsed.steps) {
    const agentId = (s.agent ?? '').toLowerCase().trim() as AgentId;
    if (!AGENT_IDS.has(agentId) || agentId === 'nova') continue;
    steps.push({
      agent: agentId,
      title: (s.title ?? 'Tugas dari NOVA').slice(0, 140),
      description: s.description ?? s.title ?? command,
      priority: normalizePriority(s.priority),
    });
    if (steps.length >= 4) break;
  }

  if (!steps.length) {
    const fallbackAgents = forcedAgent ? [forcedAgent] : agentPickFallback(command);
    steps.push(
      ...fallbackAgents.map((agentId) => ({
        agent: agentId,
        title: `Tangani permintaan: ${command.slice(0, 70)}`,
        description: `Permintaan CEO PANGID:\n${command}`,
        priority: 'normal' as Priority,
      })),
    );
  }

  return {
    reply:
      parsed.reply?.trim() ||
      `Rencana siap: ${steps.length} tugas didelegasikan ke ${steps.map((s) => AGENT_MAP[s.agent].name).join(', ')}.`,
    summary: parsed.summary?.trim() || command.slice(0, 120),
    steps,
  };
}

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(runners);
  return results;
}

export interface TaskOutcome {
  taskId: string;
  agentId: AgentId;
  ok: boolean;
  text: string;
  error?: string;
}

export async function executeTask(
  task: Task,
  ctx: { command: string; planSummary: string; peerContext?: string },
): Promise<TaskOutcome> {
  const agent = AGENT_MAP[task.agentId];
  if (!agent) {
    return { taskId: task.id, agentId: task.agentId, ok: false, text: '', error: 'Agent tidak dikenal.' };
  }
  const fresh = getTask(task.id);
  if (!fresh || fresh.status === 'failed') {
    return { taskId: task.id, agentId: task.agentId, ok: false, text: '', error: 'Tugas dibatalkan.' };
  }

  updateTask(task.id, { status: 'working', log: `${agent.name} mulai bekerja.` });
  logActivity(agent.name, 'mulai mengerjakan tugas', task.title, 'task');

  const prompt = delegationPrompt({
    agent,
    command: ctx.command,
    stepTitle: task.title,
    stepDescription: task.description,
    planSummary: ctx.planSummary,
    peerContext: ctx.peerContext,
  });
  addMessage(task.agentId, 'user', prompt, 'task', task.id);

  const route = getEffectiveAgentRouting(task.agentId);
  try {
    const res = await callAI({
      provider: route.provider,
      model: route.model,
      temperature: route.temperature,
      maxTokens: 4096,
      meta: { agentId: task.agentId, kind: 'task', taskId: task.id },
      messages: [
        { role: 'system', content: agentSystemPrompt(agent) },
        { role: 'user', content: prompt },
      ],
    });
    const after = getTask(task.id);
    if (!after || after.status === 'failed') {
      return { taskId: task.id, agentId: task.agentId, ok: false, text: '', error: 'Dibatalkan oleh CEO.' };
    }
    updateTask(task.id, {
      status: 'completed',
      result: res.text,
      completedAt: now(),
      log: `Selesai via ${res.provider}/${res.model} (${res.latencyMs} ms, ${res.usage.input + res.usage.output} token).`,
    });
    addMessage(task.agentId, 'assistant', res.text, 'task', task.id);
    addArchive({
      taskId: task.id,
      agentId: task.agentId,
      title: task.title,
      kind: archiveKind(task.agentId),
      content: res.text,
    });
    logActivity(agent.name, 'menyelesaikan tugas', task.title, 'task');
    if (task.source !== 'nova') {
      addNotification('Tugas selesai', `${agent.name} menyelesaikan "${task.title}". Hasil tersimpan di Company Archive.`, 'success');
    }
    return { taskId: task.id, agentId: task.agentId, ok: true, text: res.text };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const after = getTask(task.id);
    if (after && after.status === 'failed') {
      return { taskId: task.id, agentId: task.agentId, ok: false, text: '', error: 'Dibatalkan oleh CEO.' };
    }
    updateTask(task.id, {
      status: 'failed',
      result: `Gagal: ${message}`,
      completedAt: now(),
      log: `Gagal: ${message}`,
    });
    addMessage(task.agentId, 'system', `Tugas gagal dijalankan: ${message}`, 'task', task.id);
    logActivity(agent.name, 'gagal mengerjakan tugas', message, 'error');
    if (task.source !== 'nova') {
      addNotification(
        `${agent.name} butuh tindakan`,
        `Tugas "${task.title}" gagal: ${message.slice(0, 180)}`,
        'error',
      );
    }
    return { taskId: task.id, agentId: task.agentId, ok: false, text: '', error: message };
  }
}

function buildPeerContext(outcomes: TaskOutcome[]): string {
  const done = outcomes.filter((o) => o.ok && o.text);
  if (!done.length) return '';
  return done
    .map((o) => `--- ${AGENT_MAP[o.agentId].name} (${AGENT_MAP[o.agentId].role}) ---\n${o.text.slice(0, 4000)}`)
    .join('\n\n');
}

export async function runCommandJob(jobId: string, command: string, forcedAgent?: AgentId | null): Promise<void> {
  const job = getJob(jobId);
  if (!job) return;
  let createdTasks: Task[] = [];

  try {
    updateJob(jobId, { status: 'running' });
    logActivity('PANGID', 'memberi instruksi', command, 'command');
    addMessage('nova', 'user', command, 'chat');

    const plan = await planCommand(command, forcedAgent);
    addMessage('nova', 'assistant', plan.reply, 'chat');
    logActivity('NOVA', 'membuat rencana kerja', plan.summary, 'plan');

    createdTasks = plan.steps.map((step) =>
      createTask({
        title: step.title,
        description: step.description,
        agentId: step.agent,
        priority: step.priority,
        source: 'nova',
        jobId,
      }),
    );
    const steps: JobStep[] = plan.steps.map((step, i) => ({
      agentId: step.agent,
      title: step.title,
      status: 'pending',
      taskId: createdTasks[i].id,
    }));
    updateJob(jobId, { summary: plan.summary, steps });

    for (const task of createdTasks) {
      logActivity('NOVA', 'mendelegasikan tugas', `${AGENT_MAP[task.agentId].name} — ${task.title}`, 'plan');
    }
    addNotification(
      'NOVA menerima perintah',
      `${plan.steps.length} tugas didelegasikan ke ${plan.steps.map((s) => AGENT_MAP[s.agent].name).join(', ')}.`,
      'info',
    );

    const contexts = new Map<AgentId, string>();
    const outcomes = await runWithConcurrency(createdTasks, MAX_PARALLEL, async (task) => {
      const outcome = await executeTask(task, {
        command,
        planSummary: plan.summary,
        peerContext: contexts.get(task.agentId),
      });
      if (outcome.ok) contexts.set(task.agentId, outcome.text.slice(0, 4000));
      const current = getJob(jobId);
      if (current) {
        const nextSteps = current.steps.map((s) =>
          s.taskId === task.id ? { ...s, status: outcome.ok ? 'completed' : 'failed' } : s,
        ) as JobStep[];
        updateJob(jobId, { steps: nextSteps });
      }
      return outcome;
    });

    const succeeded = outcomes.filter((o) => o.ok);
    logActivity('NOVA', 'mengumpulkan hasil', `${succeeded.length}/${outcomes.length} tugas berhasil`, 'plan');

    let report = '';
    if (succeeded.length) {
      const route = getEffectiveAgentRouting('nova');
      const material = outcomes
        .map((o) => {
          const agent = AGENT_MAP[o.agentId];
          return `## ${agent.name} — ${agent.role}\nStatus: ${o.ok ? 'BERHASIL' : 'GAGAL'}\n${o.ok ? o.text : `Error: ${o.error}`}`;
        })
        .join('\n\n');
      try {
        const res = await callAI({
          provider: route.provider,
          model: route.model,
          temperature: 0.4,
          maxTokens: 3000,
          meta: { agentId: 'nova', kind: 'report' },
          messages: [
            { role: 'system', content: NOVA_REPORT_SYSTEM },
            {
              role: 'user',
              content: `PERINTAH CEO:\n"${command}"\n\nRENCANA:\n${plan.summary}\n\nHASIL AGENT:\n${material}\n\nSusun laporan akhir untuk PANGID.`,
            },
          ],
        });
        report = res.text;
      } catch (err) {
        report = `NOVA gagal menyusun laporan agregat: ${
          err instanceof Error ? err.message : String(err)
        }\n\n### Hasil mentah agent\n\n${material}`;
      }
    } else {
      report = `Semua tugas gagal. Tidak ada hasil yang bisa dilaporkan.\n\n${outcomes
        .map((o) => `- ${AGENT_MAP[o.agentId].name}: ${o.error}`)
        .join('\n')}`;
    }

    addArchive({
      taskId: null,
      agentId: 'nova',
      title: `Laporan NOVA — ${command.slice(0, 80)}`,
      kind: 'Laporan Operasi',
      content: report,
    });
    addMessage('nova', 'assistant', report, 'chat');
    logActivity('NOVA', 'mengirim laporan ke CEO', command.slice(0, 90), 'plan');

    const failed = outcomes.length - succeeded.length;
    updateJob(jobId, {
      status: succeeded.length ? 'succeeded' : 'failed',
      output: report,
      error: failed ? `${failed} tugas gagal.` : null,
      steps: outcomes.map((o) => ({
        agentId: o.agentId,
        title: createdTasks.find((t) => t.id === o.taskId)?.title ?? '',
        status: o.ok ? 'completed' : 'failed',
        taskId: o.taskId,
      })) as JobStep[],
    });
    addNotification(
      succeeded.length ? 'Laporan NOVA siap' : 'Delegasi gagal',
      succeeded.length
        ? `${succeeded.length} tugas selesai. Laporan tersimpan di Company Archive.`
        : 'Tidak ada tugas yang berhasil. Cek Activity Log untuk detail error.',
      succeeded.length ? 'success' : 'error',
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const current = getJob(jobId);
    updateJob(jobId, {
      status: 'failed',
      error: message,
      steps: (current?.steps ?? []).map((s) =>
        s.status === 'pending' || s.status === 'working' ? { ...s, status: 'skipped' } : s,
      ) as JobStep[],
    });
    for (const task of createdTasks) {
      const t = getTask(task.id);
      if (t && (t.status === 'pending' || t.status === 'working')) {
        updateTask(t.id, {
          status: 'failed',
          result: 'Tidak dijalankan karena proses NOVA gagal.',
          log: 'Proses induk gagal.',
          completedAt: now(),
        });
      }
    }
    logActivity('NOVA', 'gagal memproses perintah', message, 'error');
    addNotification('Perintah gagal diproses', message.slice(0, 220), 'error');
    if (err instanceof AIError && err.code === 'missing_key') {
      addMessage('nova', 'system', `Perintah gagal: ${message}`, 'chat');
    }
  }
}

export async function runMeetingJob(
  meetingId: string,
  topic: string,
  participants: AgentId[],
): Promise<void> {
  const jobId = `mtg_${meetingId}`;
  try {
    logActivity('PANGID', 'memulai rapat', topic, 'meeting');
    const responses: MeetingResponse[] = [];

    await runWithConcurrency(participants, MAX_PARALLEL, async (agentId) => {
      const agent = AGENT_MAP[agentId];
      if (!agent) return;
      const route = getEffectiveAgentRouting(agentId);
      try {
        const res = await callAI({
          provider: route.provider,
          model: route.model,
          temperature: 0.75,
          maxTokens: 1200,
          meta: { agentId, kind: 'meeting' },
          messages: [
            { role: 'system', content: agentSystemPrompt(agent) },
            { role: 'user', content: meetingPrompt(topic, agent) },
          ],
        });
        responses.push({ agentId, name: agent.name, content: res.text });
        updateMeeting(meetingId, { responses: [...responses] });
        addMessage(agentId, 'assistant', res.text, 'chat');
        logActivity(agent.name, 'memberi pendapat dalam rapat', topic, 'meeting');
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        responses.push({ agentId, name: agent.name, content: `Gagal berpendapat: ${message}` });
        updateMeeting(meetingId, { responses: [...responses] });
        logActivity(agent.name, 'gagal memberi pendapat', message, 'error');
      }
    });

    const ordered = participants
      .map((id) => responses.find((r) => r.agentId === id))
      .filter((r): r is MeetingResponse => !!r);

    let notes = '';
    try {
      const route = getEffectiveAgentRouting('nova');
      const res = await callAI({
        provider: route.provider,
        model: route.model,
        temperature: 0.35,
        maxTokens: 2000,
        meta: { agentId: 'nova', kind: 'meeting' },
        messages: [
          { role: 'system', content: MEETING_NOTES_SYSTEM },
          {
            role: 'user',
            content: `Topik rapat: "${topic}"\n\nPendapat peserta:\n${ordered
              .map((r) => `### ${r.name}\n${r.content}`)
              .join('\n\n')}`,
          },
        ],
      });
      notes = res.text;
    } catch (err) {
      notes = `Gagal menyusun notulen otomatis: ${err instanceof Error ? err.message : String(err)}`;
    }

    updateMeeting(meetingId, { responses: ordered, notes, status: 'completed' });
    addArchive({
      taskId: null,
      agentId: 'nova',
      title: `Notulen Rapat — ${topic.slice(0, 80)}`,
      kind: 'Notulen Rapat',
      content: notes,
    });
    logActivity('NOVA', 'menyimpan notulen rapat', topic, 'meeting');
    addNotification('Rapat selesai', `Notulen "${topic.slice(0, 60)}" tersimpan.`, 'success');
    updateJob(jobId, { status: 'succeeded', output: notes });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    updateMeeting(meetingId, { status: 'failed' });
    logActivity('NOVA', 'gagal menyelesaikan rapat', message, 'error');
    addNotification('Rapat gagal', message.slice(0, 220), 'error');
  }
}

export function startCommand(command: string, forcedAgent?: AgentId | null): string {
  const job = createJob('command', command);
  void runCommandJob(job.id, command, forcedAgent);
  return job.id;
}

export function startMeeting(topic: string, participants: AgentId[]): { jobId: string; meetingId: string } {
  const meeting = createMeeting(topic, participants);
  const job = createJob('meeting', topic);
  void runMeetingJob(meeting.id, topic, participants);
  return { jobId: job.id, meetingId: meeting.id };
}

export { AGENTS };
