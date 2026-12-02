import { useEffect, useState } from 'react';
import type { Priority } from '../../shared/types';
import { AGENT_MAP, CEO_BIO_DEFAULT, ROOM_MAP, type AgentId } from '../../shared/agents';
import { api } from '../api';
import { useStore } from '../store';
import type { PageId } from '../nav';
import { AgentChat } from './AgentChat';
import { Badge, Btn, CharacterPortrait, Markdown, Modal, StatusDot, STATUS_META, timeAgo } from './ui';

const TASK_TONE = {
  pending: 'warn',
  working: 'info',
  reviewing: 'violet',
  completed: 'success',
  failed: 'danger',
} as const;

export function AgentPanel({
  agentId,
  onClose,
  onNavigate,
  onOpenChat,
  onOpenProfile,
}: {
  agentId: AgentId | null;
  onClose: () => void;
  onNavigate: (page: PageId) => void;
  onOpenChat?: (id: AgentId) => void;
  onOpenProfile?: (id: AgentId) => void;
}) {
  const { state, refresh, pushToast } = useStore();
  const [tab, setTab] = useState<'profil' | 'chat' | 'tugas'>('profil');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<Priority>('normal');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    setTab('profil');
    setTitle('');
    setDescription('');
  }, [agentId]);

  if (!agentId) return null;
  const def = AGENT_MAP[agentId];
  const runtime = state?.agents.find((a) => a.id === agentId);
  const tasks = (state?.tasks ?? []).filter((t) => t.agentId === agentId);
  const activeTask = tasks.find((t) => t.status === 'working') ?? tasks.find((t) => t.status === 'pending');
  const provider = state?.providers.find((p) => p.id === runtime?.provider);

  const createTask = async () => {
    if (!title.trim()) return;
    setCreating(true);
    try {
      await api.createTask({
        title: title.trim(),
        description: description.trim() || title.trim(),
        agentId,
        priority,
      });
      setTitle('');
      setDescription('');
      setPriority('normal');
      await refresh();
      pushToast(`Tugas untuk ${def.name} dibuat.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setCreating(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={`${def.name} — ${def.role}`} wide>
      <div className="agent-panel-head">
        <CharacterPortrait agentId={agentId} size={78} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 style={{ color: def.color }}>{def.name}</h2>
          <div className="role">
            {def.role} · {ROOM_MAP[def.room].name} · {provider?.label ?? 'provider belum dipilih'}
          </div>
          <div className="split" style={{ marginTop: 6 }}>
            <StatusDot status={runtime?.status ?? 'idle'} />
            <span className="tiny muted">{STATUS_META[runtime?.status ?? 'idle'].label}</span>
            <Badge tone={provider?.hasKey ? 'success' : 'danger'}>
              {provider?.hasKey ? 'AI ready' : 'AI belum terhubung'}
            </Badge>
            <span className="mono" style={{ fontSize: 10 }}>
              {runtime?.model ?? '—'}
            </span>
          </div>
        </div>
        <div className="panel-actions">
          {onOpenProfile && (
            <Btn
              variant="soft"
              onClick={() => {
                onClose();
                onOpenProfile(agentId);
              }}
            >
              Profil lengkap
            </Btn>
          )}
          <Btn
            onClick={() => {
              onClose();
              if (onOpenChat) onOpenChat(agentId);
              else onNavigate('chat');
            }}
          >
            Buka AI Chat
          </Btn>
        </div>
      </div>

      <div className="tabs">
        <button type="button" className={`tab ${tab === 'profil' ? 'active' : ''}`} onClick={() => setTab('profil')}>
          Profil
        </button>
        <button type="button" className={`tab ${tab === 'chat' ? 'active' : ''}`} onClick={() => setTab('chat')}>
          Chat
        </button>
        <button type="button" className={`tab ${tab === 'tugas' ? 'active' : ''}`} onClick={() => setTab('tugas')}>
          Tugas ({tasks.length})
        </button>
      </div>

      {tab === 'profil' && (
        <div className="stack">
          <div>
            <span className="field-label">Bio</span>
            <p className="muted bio-text" style={{ fontSize: 12.5, marginTop: 4 }}>
              {runtime?.bio ?? def.bio}
            </p>
          </div>
          <div>
            <span className="field-label">Persona & gaya kerja</span>
            <p className="muted bio-text" style={{ fontSize: 12.5, marginTop: 4 }}>
              {runtime?.persona ?? def.persona}
            </p>
          </div>
          <div>
            <span className="field-label">Cara menugaskan saya</span>
            <p className="muted bio-text" style={{ fontSize: 12.5, marginTop: 4 }}>
              {runtime?.howToBrief ?? def.howToBrief}
            </p>
          </div>
          <div className="bio-note">
            <span className="field-label">CEO yang Anda layani</span>
            <p className="tiny muted bio-text">{state?.settings.ceoBio?.trim() || CEO_BIO_DEFAULT}</p>
          </div>
          <div>
            <div className="field-label" style={{ marginBottom: 6 }}>
              Keahlian
            </div>
            <div className="chips">
              {def.expertise.map((e) => (
                <span key={e} className="chip">
                  {e}
                </span>
              ))}
            </div>
          </div>
          <div className="grid-2" style={{ gap: 10 }}>
            <div className="panel" style={{ background: 'rgba(10,16,27,0.7)' }}>
              <div className="panel-body stack-sm">
                <span className="field-label">Status real-time</span>
                <div className="split">
                  <StatusDot status={runtime?.status ?? 'idle'} />
                  <strong style={{ fontSize: 13 }}>{STATUS_META[runtime?.status ?? 'idle'].label}</strong>
                </div>
                <p className="tiny muted">{runtime?.message ?? 'Idle — siap menerima tugas.'}</p>
                {activeTask && (
                  <>
                    <div className="progress">
                      <i style={{ width: `${runtime?.progress ?? 0}%`, background: def.color }} />
                    </div>
                    <span className="mono" style={{ fontSize: 10 }}>
                      {activeTask.title}
                    </span>
                  </>
                )}
              </div>
            </div>
            <div className="panel" style={{ background: 'rgba(10,16,27,0.7)' }}>
              <div className="panel-body stack-sm">
                <span className="field-label">Performa</span>
                <div className="split-between">
                  <span className="tiny muted">Tugas selesai</span>
                  <strong className="mono">{runtime?.completed ?? 0}</strong>
                </div>
                <div className="split-between">
                  <span className="tiny muted">Tugas gagal</span>
                  <strong className="mono" style={{ color: (runtime?.failed ?? 0) > 0 ? 'var(--red)' : undefined }}>
                    {runtime?.failed ?? 0}
                  </strong>
                </div>
                <div className="split-between">
                  <span className="tiny muted">Status AI</span>
                  <Badge tone={provider?.hasKey ? 'success' : 'danger'}>
                    {provider?.hasKey ? 'terhubung' : 'belum ada key'}
                  </Badge>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'chat' && (
        <div style={{ height: 420, display: 'flex' }}>
          <AgentChat agentId={agentId} dense onNavigate={onNavigate} showHeader={false} />
        </div>
      )}

      {tab === 'tugas' && (
        <div className="stack">
          <div className="panel" style={{ background: 'rgba(10,16,27,0.7)' }}>
            <div className="panel-body stack-sm">
              <span className="field-label">Beri tugas langsung ke {def.name}</span>
              <input
                className="input"
                placeholder="Judul tugas"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <textarea
                className="textarea"
                placeholder="Detail instruksi (opsional)"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
              />
              <div className="split-between">
                <select
                  className="select"
                  style={{ maxWidth: 150 }}
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as Priority)}
                >
                  <option value="low">Low</option>
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </select>
                <Btn variant="primary" icon="plus" onClick={() => void createTask()} disabled={creating || !title.trim()}>
                  Buat tugas
                </Btn>
              </div>
              <span className="tiny muted">
                Tugas akan dijalankan oleh {def.name} memakai provider AI yang aktif. Progres hanya berubah saat
                pekerjaan nyata berjalan.
              </span>
            </div>
          </div>

          <div className="stack-sm">
            {tasks.length === 0 && <p className="tiny muted">Belum ada tugas untuk agent ini.</p>}
            {tasks.slice(0, 8).map((t) => (
              <div key={t.id} className="panel" style={{ background: 'rgba(10,16,27,0.7)' }}>
                <div className="panel-body" style={{ padding: 11 }}>
                  <div className="split-between">
                    <strong style={{ fontSize: 12.5 }}>{t.title}</strong>
                    <Badge tone={TASK_TONE[t.status]}>{t.status}</Badge>
                  </div>
                  <div className="split" style={{ marginTop: 4 }}>
                    <span className="mono" style={{ fontSize: 10 }}>
                      {t.id}
                    </span>
                    <span className="tiny muted">{timeAgo(t.updatedAt)}</span>
                    {t.status !== 'completed' && (
                      <button
                        type="button"
                        className="chip-btn"
                        style={{ marginLeft: 'auto', padding: '3px 8px', fontSize: 10.5 }}
                        onClick={async () => {
                          await api.cancelTask(t.id);
                          await refresh();
                        }}
                      >
                        Batalkan
                      </button>
                    )}
                  </div>
                  {t.result && (
                    <details style={{ marginTop: 8 }}>
                      <summary className="tiny" style={{ cursor: 'pointer', color: 'var(--cyan)' }}>
                        Lihat hasil
                      </summary>
                      <div style={{ marginTop: 8 }}>
                        <Markdown text={t.result} />
                      </div>
                    </details>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </Modal>
  );
}
