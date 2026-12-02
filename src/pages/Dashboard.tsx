import type { AgentId } from '../../shared/agents';
import { AGENT_MAP } from '../../shared/agents';
import { useStore } from '../store';
import type { PageId } from '../nav';
import { Badge, Btn, CharacterPortrait, Empty, Panel, StatusDot, STATUS_META, timeAgo } from '../components/ui';

const TASK_TONE = {
  pending: 'warn',
  working: 'info',
  reviewing: 'violet',
  completed: 'success',
  failed: 'danger',
} as const;

function Stat({
  label,
  value,
  note,
  accent,
  bars,
}: {
  label: string;
  value: string | number;
  note?: string;
  accent: string;
  bars?: number[];
}) {
  return (
    <div className="stat" style={{ ['--accent' as string]: accent }}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {note && <div className="stat-note">{note}</div>}
      {bars && (
        <div className="stat-spark">
          {bars.map((b, i) => (
            <i key={i} style={{ height: `${Math.max(12, b)}%` }} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function Dashboard({
  onNavigate,
  onSelectAgent,
}: {
  onNavigate: (page: PageId) => void;
  onSelectAgent: (id: AgentId) => void;
}) {
  const { state } = useStore();
  if (!state) return null;
  const { stats, agents, tasks, activity, providers, jobs } = state;
  const activeProvider = providers.find((p) => p.isActive);
  const recentTasks = tasks.slice(0, 6);
  const activeJobs = jobs.filter((j) => j.status === 'running' || j.status === 'queued');
  const working = agents.filter((a) => a.status === 'working' || a.status === 'reviewing');

  return (
    <div className="page-grid">
      <div className="grid-4">
        <Stat
          label="AI Agents"
          value={stats.totalAgents}
          note={`${stats.workingAgents} bekerja · ${stats.idleAgents} idle`}
          accent="#38e8ff"
          bars={[30, 55, 42, 70, 60, 85]}
        />
        <Stat
          label="Working Now"
          value={stats.workingAgents}
          note={working.map((a) => a.name).join(', ') || 'Belum ada yang bekerja'}
          accent="#3ef2a4"
          bars={[20, 40, 65, 45, 80, 70]}
        />
        <Stat
          label="Completed"
          value={stats.completedTasks}
          note={`${stats.failedTasks} gagal · ${stats.pendingTasks} berjalan/menunggu`}
          accent="#7c8cff"
          bars={[25, 45, 40, 62, 74, 88]}
        />
        <Stat
          label="Productivity"
          value={`${stats.productivity}%`}
          note={`${stats.archiveCount} hasil di Company Archive`}
          accent="#a06bff"
          bars={[35, 60, 50, 72, 68, 90]}
        />
      </div>

      <div className="grid-main">
        <Panel
          title="Agent Live Status"
          subtitle="Status berasal dari task nyata yang sedang berjalan"
          actions={
            <Btn icon="agents" onClick={() => onNavigate('agents')}>
              Semua agent
            </Btn>
          }
          flush
        >
          <div className="log-list">
            {agents.map((a) => {
              const def = AGENT_MAP[a.id];
              return (
                <button
                  key={a.id}
                  type="button"
                  className="log-item"
                  style={{ width: '100%', background: 'none', border: 'none', textAlign: 'left', cursor: 'pointer', color: 'inherit' }}
                  onClick={() => onSelectAgent(a.id)}
                >
                  <CharacterPortrait agentId={a.id} size={34} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="split" style={{ gap: 7 }}>
                      <strong style={{ color: def.color }}>{a.name}</strong>
                      <StatusDot status={a.status} />
                      <span className="tiny muted">{STATUS_META[a.status].label}</span>
                      <span className="mono" style={{ fontSize: 9.5, marginLeft: 'auto' }}>
                        {a.completed}✓ / {a.failed}✕
                      </span>
                    </div>
                    <div className="log-detail">{a.message}</div>
                    {a.status === 'working' && (
                      <div className="progress" style={{ marginTop: 5, maxWidth: 240 }}>
                        <i style={{ width: `${a.progress}%`, background: def.color }} />
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </Panel>

        <div className="stack">
          <Panel title="AI Provider" subtitle="Koneksi model yang dipakai seluruh agent">
            <div className="stack-sm">
              <div className="split-between">
                <div className="split">
                  <span
                    className="status-dot"
                    style={{
                      background: activeProvider?.status === 'connected' ? '#3ef2a4' : activeProvider?.hasKey ? '#ffd24a' : '#ff5c6e',
                    }}
                  />
                  <strong>{activeProvider?.label ?? '—'}</strong>
                </div>
                <Badge
                  tone={
                    activeProvider?.status === 'connected'
                      ? 'success'
                      : activeProvider?.hasKey
                        ? 'warn'
                        : 'danger'
                  }
                >
                  {activeProvider?.status === 'connected'
                    ? 'connected'
                    : activeProvider?.status === 'busy'
                      ? 'key OK · sibuk'
                      : activeProvider?.status === 'failed'
                        ? 'gagal diuji'
                        : activeProvider?.hasKey
                          ? 'belum diuji'
                          : 'disconnected'}
                </Badge>
              </div>
              <div className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>
                model default · {activeProvider?.model ?? '—'}
              </div>
              <div className="divider" />
              <div className="split-between tiny muted">
                <span>Token terpakai</span>
                <span className="mono">
                  {(stats.tokensIn + stats.tokensOut).toLocaleString('id-ID')} ({stats.tokensIn.toLocaleString('id-ID')} in /{' '}
                  {stats.tokensOut.toLocaleString('id-ID')} out)
                </span>
              </div>
              <div className="split-between tiny muted">
                <span>Agent siap AI</span>
                <span className="mono">
                  {agents.filter((a) => a.aiReady).length}/{agents.length}
                </span>
              </div>
              <Btn variant="primary" onClick={() => onNavigate('ai-settings')}>
                Kelola provider & model
              </Btn>
            </div>
          </Panel>

          <Panel
            title="NOVA Pipeline"
            subtitle="Delegasi yang sedang berjalan"
            actions={<Badge tone={activeJobs.length ? 'info' : 'neutral'}>{activeJobs.length} aktif</Badge>}
            flush
          >
            {activeJobs.length === 0 ? (
              <Empty title="Tidak ada delegasi aktif" hint="Perintah dari Command Center akan muncul di sini." />
            ) : (
              <div className="log-list">
                {activeJobs.map((job) => {
                  const done = job.steps.filter((s) => s.status === 'completed' || s.status === 'failed').length;
                  return (
                    <div key={job.id} className="log-item" style={{ flexDirection: 'column', gap: 6 }}>
                      <div className="split" style={{ width: '100%' }}>
                        <strong>{job.summary || job.command}</strong>
                        <span className="mono log-time">{done}/{job.steps.length}</span>
                      </div>
                      <div className="progress" style={{ width: '100%' }}>
                        <i style={{ width: `${job.steps.length ? (done / job.steps.length) * 100 : 5}%` }} />
                      </div>
                      <div className="tiny muted">
                        {job.steps.map((s) => AGENT_MAP[s.agentId]?.name ?? s.agentId).join(' · ') || 'Menyusun rencana…'}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>
        </div>
      </div>

      <div className="grid-main">
        <Panel
          title="Recent Tasks"
          subtitle="Pekerjaan terbaru di seluruh perusahaan"
          actions={
            <Btn icon="tasks" onClick={() => onNavigate('tasks')}>
              Semua tugas
            </Btn>
          }
          flush
        >
          {recentTasks.length === 0 ? (
            <Empty title="Belum ada tugas" hint="Beri perintah ke NOVA di Command Center atau buat tugas manual." />
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Task</th>
                  <th>Agent</th>
                  <th>Status</th>
                  <th>Update</th>
                </tr>
              </thead>
              <tbody>
                {recentTasks.map((t) => (
                  <tr key={t.id} onClick={() => onNavigate('tasks')} style={{ cursor: 'pointer' }}>
                    <td>
                      <div className="row-link clamp-2">{t.title}</div>
                      <span className="mono" style={{ fontSize: 9.5, color: 'var(--muted-2)' }}>
                        {t.id}
                      </span>
                    </td>
                    <td className="nowrap" style={{ color: AGENT_MAP[t.agentId]?.color }}>
                      {AGENT_MAP[t.agentId]?.name ?? t.agentId}
                    </td>
                    <td>
                      <Badge tone={TASK_TONE[t.status]}>{t.status}</Badge>
                    </td>
                    <td className="num">{timeAgo(t.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>

        <Panel
          title="Activity Log"
          subtitle="Jejak aktivitas sistem"
          actions={<Btn onClick={() => onNavigate('activity')}>Detail</Btn>}
          flush
        >
          {activity.length === 0 ? (
            <Empty title="Belum ada aktivitas" />
          ) : (
            <div className="log-list">
              {activity.slice(0, 9).map((a) => (
                <div key={a.id} className="log-item">
                  <span
                    className="log-mark"
                    style={{
                      color:
                        a.kind === 'error'
                          ? '#ff5c6e'
                          : a.kind === 'plan'
                            ? '#a06bff'
                            : a.kind === 'task'
                              ? '#3ef2a4'
                              : '#38e8ff',
                    }}
                  />
                  <div style={{ minWidth: 0 }}>
                    <div>
                      <strong>{a.actor}</strong> <span className="muted">{a.action}</span>
                    </div>
                    {a.detail && <div className="log-detail clamp-2">{a.detail}</div>}
                  </div>
                  <span className="log-time">{timeAgo(a.at)}</span>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
