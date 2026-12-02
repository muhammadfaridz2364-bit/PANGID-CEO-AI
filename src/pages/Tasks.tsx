import { useMemo, useState } from 'react';
import type { AgentId, Priority, Task, TaskStatus } from '../../shared/types';
import { AGENTS, AGENT_MAP } from '../../shared/agents';
import { api } from '../api';
import { useStore } from '../store';
import type { PageId } from '../nav';
import { BriefHint, appendBriefTemplate } from '../components/BriefHint';
import {
  Badge,
  Btn,
  Empty,
  Field,
  Markdown,
  Modal,
  Panel,
  formatClock,
  timeAgo,
} from '../components/ui';

const TASK_TONE = {
  pending: 'warn',
  working: 'info',
  reviewing: 'violet',
  completed: 'success',
  failed: 'danger',
} as const;

const STATUS_FILTER: ('all' | TaskStatus)[] = ['all', 'pending', 'working', 'reviewing', 'completed', 'failed'];

export default function TasksPage({ onNavigate }: { onNavigate: (page: PageId) => void }) {
  const { state, refresh, pushToast } = useStore();
  const [filter, setFilter] = useState<'all' | TaskStatus>('all');
  const [agentFilter, setAgentFilter] = useState<'all' | AgentId>('all');
  const [search, setSearch] = useState('');
  const [viewing, setViewing] = useState<Task | null>(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const [form, setForm] = useState({
    agentId: 'kai' as AgentId,
    title: '',
    description: '',
    priority: 'normal' as Priority,
    autoRun: true,
  });

  const tasks = state?.tasks ?? [];
  const filtered = useMemo(() => {
    return tasks.filter((t) => {
      if (filter !== 'all' && t.status !== filter) return false;
      if (agentFilter !== 'all' && t.agentId !== agentFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        if (!t.title.toLowerCase().includes(q) && !t.description.toLowerCase().includes(q) && !t.id.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [tasks, filter, agentFilter, search]);

  if (!state) return null;

  const submit = async () => {
    if (!form.title.trim()) return;
    setBusy('create');
    try {
      const created = await api.createTask({
        title: form.title.trim(),
        description: form.description.trim() || form.title.trim(),
        agentId: form.agentId,
        priority: form.priority,
      });
      if (form.autoRun) await api.runTask(created.id);
      await refresh();
      pushToast(
        form.autoRun
          ? `Tugas dibuat dan dijalankan oleh ${AGENT_MAP[form.agentId].name}.`
          : `Tugas dibuat untuk ${AGENT_MAP[form.agentId].name}.`,
        'success',
      );
      setCreating(false);
      setForm({ agentId: 'kai', title: '', description: '', priority: 'normal', autoRun: true });
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setBusy(null);
    }
  };

  const action = async (fn: () => Promise<unknown>, id: string, message: string) => {
    setBusy(id);
    try {
      await fn();
      await refresh();
      pushToast(message, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="stack">
      <Panel
        title="Task Management"
        subtitle={`${tasks.length} tugas · ${state.stats.pendingTasks} berjalan/menunggu · ${state.stats.completedTasks} selesai`}
        actions={
          <>
            <Btn icon="command" onClick={() => onNavigate('command')}>
              Command Center
            </Btn>
            <Btn variant="primary" icon="plus" onClick={() => setCreating(true)}>
              Tugas baru
            </Btn>
          </>
        }
      >
        <div className="wrap-gap" style={{ alignItems: 'center' }}>
          <div className="tabs">
            {STATUS_FILTER.map((s) => (
              <button
                key={s}
                type="button"
                className={`tab ${filter === s ? 'active' : ''}`}
                onClick={() => setFilter(s)}
              >
                {s}
              </button>
            ))}
          </div>
          <select
            className="select"
            style={{ maxWidth: 168 }}
            value={agentFilter}
            onChange={(e) => setAgentFilter(e.target.value as 'all' | AgentId)}
          >
            <option value="all">Semua agent</option>
            {AGENTS.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <input
            className="input"
            style={{ maxWidth: 240 }}
            placeholder="Cari judul / id tugas…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <span className="tiny muted" style={{ marginLeft: 'auto' }}>
            {filtered.length} hasil
          </span>
        </div>
      </Panel>

      <Panel flush>
        {filtered.length === 0 ? (
          <Empty
            title="Tidak ada tugas pada filter ini"
            hint="Beri perintah ke NOVA atau buat tugas manual untuk menjalankan agent."
          />
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Task</th>
                <th>Agent</th>
                <th>Priority</th>
                <th>Status</th>
                <th>Update</th>
                <th style={{ textAlign: 'right' }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((t) => {
                const agent = AGENT_MAP[t.agentId];
                return (
                  <tr key={t.id}>
                    <td style={{ maxWidth: 360 }}>
                      <div className="row-link clamp-2">{t.title}</div>
                      <span className="mono" style={{ fontSize: 9.5, color: 'var(--muted-2)' }}>
                        {t.id} · dari {t.source}
                      </span>
                    </td>
                    <td className="nowrap" style={{ color: agent?.color, fontWeight: 600 }}>
                      {agent?.name ?? t.agentId}
                    </td>
                    <td>
                      <Badge tone={t.priority === 'critical' ? 'danger' : t.priority === 'high' ? 'warn' : 'neutral'}>
                        {t.priority}
                      </Badge>
                    </td>
                    <td>
                      <Badge tone={TASK_TONE[t.status]}>{t.status}</Badge>
                    </td>
                    <td className="num" title={formatClock(t.updatedAt)}>
                      {timeAgo(t.updatedAt)}
                    </td>
                    <td>
                      <div className="wrap-gap" style={{ justifyContent: 'flex-end' }}>
                        {t.result && (
                          <Btn className="btn--sm" onClick={() => setViewing(t)}>
                            Hasil
                          </Btn>
                        )}
                        {(t.status === 'pending' || t.status === 'failed') && (
                          <Btn
                            className="btn--sm"
                            variant="soft"
                            disabled={busy === t.id}
                            onClick={() =>
                              void action(() => api.runTask(t.id), t.id, `${agent?.name ?? 'Agent'} mulai bekerja.`)
                            }
                          >
                            Jalankan
                          </Btn>
                        )}
                        {t.status !== 'completed' && (
                          <Btn
                            className="btn--sm"
                            variant="danger"
                            disabled={busy === t.id}
                            onClick={() =>
                              void action(() => api.cancelTask(t.id), t.id, 'Tugas dibatalkan.')
                            }
                          >
                            Batalkan
                          </Btn>
                        )}
                        {t.status !== 'working' && (
                          <Btn
                            className="btn--sm"
                            disabled={busy === t.id}
                            onClick={() => {
                              if (!window.confirm(`Hapus tugas "${t.title}"? Hasil di archive tetap tersimpan.`)) return;
                              void action(() => api.deleteTask(t.id), t.id, 'Tugas dihapus.');
                            }}
                          >
                            Hapus
                          </Btn>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Panel>

      <Modal
        open={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title={viewing ? viewing.title : 'Hasil tugas'}
        wide
        footer={
          <Btn variant="primary" onClick={() => setViewing(null)}>
            Tutup
          </Btn>
        }
      >
        {viewing && (
          <>
            <div className="wrap-gap">
              <Badge tone={TASK_TONE[viewing.status]}>{viewing.status}</Badge>
              <Badge tone="neutral">{AGENT_MAP[viewing.agentId]?.name}</Badge>
              <span className="tiny muted">
                dibuat {formatClock(viewing.createdAt)} · selesai {formatClock(viewing.completedAt)}
              </span>
            </div>
            <div className="tiny muted" style={{ whiteSpace: 'pre-wrap' }}>
              {viewing.description}
            </div>
            <div className="divider" />
            <Markdown text={viewing.result ?? 'Belum ada hasil.'} />
            {viewing.logs.length > 0 && (
              <details>
                <summary className="tiny muted" style={{ cursor: 'pointer' }}>
                  Log eksekusi ({viewing.logs.length})
                </summary>
                <div className="stack-sm" style={{ marginTop: 8 }}>
                  {viewing.logs.map((l, i) => (
                    <div key={i} className="tiny muted">
                      <span className="mono">{new Date(l.at).toLocaleTimeString('id-ID')}</span> — {l.text}
                    </div>
                  ))}
                </div>
              </details>
            )}
          </>
        )}
      </Modal>

      <Modal
        open={creating}
        onClose={() => setCreating(false)}
        title="Buat tugas baru"
        footer={
          <>
            <Btn onClick={() => setCreating(false)}>Batal</Btn>
            <Btn variant="primary" onClick={() => void submit()} disabled={busy === 'create' || !form.title.trim()}>
              {form.autoRun ? 'Buat & jalankan' : 'Buat tugas'}
            </Btn>
          </>
        }
      >
        <Field label="Agent">
          <select
            className="select"
            value={form.agentId}
            onChange={(e) => setForm((f) => ({ ...f, agentId: e.target.value as AgentId }))}
          >
            {AGENTS.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} — {a.role}
              </option>
            ))}
          </select>
        </Field>
        <BriefHint
          agentId={form.agentId}
          onInsertTemplate={(template) =>
            setForm((f) => ({ ...f, description: appendBriefTemplate(f.description, template) }))
          }
        />
        <Field label="Judul tugas">
          <input
            className="input"
            value={form.title}
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            placeholder="Contoh: Perbaiki bug login pada API"
          />
        </Field>
        <Field label="Deskripsi / instruksi" hint="Semakin spesifik, semakin baik hasil agent.">
          <textarea
            className="textarea"
            rows={4}
            value={form.description}
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            placeholder="Detail pekerjaan, konteks, batasan…"
          />
        </Field>
        <div className="grid-2">
          <Field label="Prioritas">
            <select
              className="select"
              value={form.priority}
              onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value as Priority }))}
            >
              <option value="low">Low</option>
              <option value="normal">Normal</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
          </Field>
          <Field label="Eksekusi">
            <label className="checkbox" style={{ marginTop: 8 }}>
              <input
                type="checkbox"
                checked={form.autoRun}
                onChange={(e) => setForm((f) => ({ ...f, autoRun: e.target.checked }))}
              />
              Langsung jalankan dengan AI
            </label>
          </Field>
        </div>
      </Modal>
    </div>
  );
}
