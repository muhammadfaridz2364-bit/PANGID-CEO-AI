import { useEffect, useState } from 'react';
import { AGENT_MAP, CEO_BIO_DEFAULT, ROOM_MAP, type AgentId } from '../../shared/agents';
import { api, type AgentMetrics } from '../api';
import { ProfileHistory } from '../components/ProfileHistory';
import { useStore } from '../store';
import type { PageId } from '../nav';
import {
  Badge,
  Btn,
  CharacterPortrait,
  Markdown,
  Modal,
  Panel,
  StatusDot,
  STATUS_META,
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

const HISTORY_LIMIT = 20;

export default function AgentProfile({
  agentId,
  onNavigate,
  onOpenChat,
  onOpenPanel,
}: {
  agentId: AgentId;
  onNavigate: (page: PageId) => void;
  onOpenChat: (id: AgentId) => void;
  onOpenPanel: (id: AgentId) => void;
}) {
  const { state } = useStore();
  const [editing, setEditing] = useState(false);
  if (!state) return null;

  const def = AGENT_MAP[agentId];
  const runtime = state.agents.find((a) => a.id === agentId);
  const bio = runtime?.bio ?? def.bio;
  const persona = runtime?.persona ?? def.persona;
  const howToBrief = runtime?.howToBrief ?? def.howToBrief;
  const customized = bio !== def.bio || persona !== def.persona || howToBrief !== def.howToBrief;
  const profileKey = JSON.stringify([bio, persona, howToBrief]);
  const provider = state.providers.find((p) => p.id === runtime?.provider);
  const status = runtime?.status ?? 'idle';
  const tasks = state.tasks
    .filter((t) => t.agentId === agentId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const activeTask = tasks.find((t) => t.status === 'working') ?? tasks.find((t) => t.status === 'pending');
  const completed = runtime?.completed ?? 0;
  const failed = runtime?.failed ?? 0;
  const finished = completed + failed;
  const successRate = finished > 0 ? Math.round((completed / finished) * 100) : null;
  const running = tasks.filter((t) => t.status === 'working' || t.status === 'pending').length;
  const ceoBio = state.settings.ceoBio?.trim() || CEO_BIO_DEFAULT;
  const history = tasks.slice(0, HISTORY_LIMIT);

  return (
    <div className="stack">
      <Panel
        title={def.name}
        subtitle={def.tagline}
        actions={
          <div className="wrap-gap">
            <Btn className="btn--sm" onClick={() => onNavigate('agents')}>
              Semua agent
            </Btn>
            <Btn className="btn--sm" onClick={() => onOpenPanel(agentId)}>
              Panel cepat
            </Btn>
            <Btn className="btn--sm" onClick={() => setEditing(true)}>
              Edit profil
            </Btn>
            <Btn className="btn--sm" variant="primary" onClick={() => onOpenChat(agentId)}>
              AI Chat
            </Btn>
          </div>
        }
      >
        <div className="split" style={{ alignItems: 'flex-start', gap: 16 }}>
          <CharacterPortrait agentId={agentId} size={96} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="wrap-gap">
              <Badge tone={runtime?.aiReady ? 'success' : 'danger'}>
                {runtime?.aiReady ? 'AI ready' : 'AI belum terhubung'}
              </Badge>
              <Badge tone="neutral">{provider?.label ?? 'provider belum dipilih'}</Badge>
              <span className="mono" style={{ fontSize: 10, color: 'var(--muted-2)' }}>
                {runtime?.model ?? '—'}
              </span>
              {customized && <Badge tone="warn">profil disesuaikan</Badge>}
            </div>
            <div className="status-line" style={{ marginTop: 8 }}>
              <StatusDot status={status} />
              {STATUS_META[status].label}
              <span style={{ color: 'var(--muted-2)' }}>·</span>
              <span>{ROOM_MAP[def.room].name}</span>
            </div>
            <p className="tiny muted" style={{ marginTop: 6 }}>
              {runtime?.message ?? 'Idle — siap menerima tugas.'}
            </p>
            {activeTask && (
              <div className="stack-sm" style={{ marginTop: 8, maxWidth: 380 }}>
                <div className="split-between tiny muted">
                  <span className="clamp-1">{activeTask.title}</span>
                  <span className="mono">{runtime?.progress ?? 0}%</span>
                </div>
                <div className="progress">
                  <i style={{ width: `${runtime?.progress ?? 0}%`, background: def.color }} />
                </div>
              </div>
            )}
          </div>
        </div>
      </Panel>

      <div className="grid-2">
        <Panel title="Bio & persona" subtitle={`Cara ${def.name} bekerja`}>
          <span className="field-label">Bio</span>
          <p className="muted bio-text" style={{ fontSize: 12.5, marginTop: 4 }}>
            {bio}
          </p>
          <div className="divider" />
          <span className="field-label">Persona & gaya kerja</span>
          <p className="muted bio-text" style={{ fontSize: 12.5, marginTop: 4 }}>
            {persona}
          </p>
          <div className="bio-note" style={{ marginTop: 12 }}>
            <span className="field-label">CEO yang dilayani</span>
            <p className="tiny muted bio-text">{ceoBio}</p>
          </div>
        </Panel>

        <Panel title="Keahlian" subtitle="Bidang yang ditangani agent ini">
          <div className="chips">
            {def.expertise.map((e) => (
              <span key={e} className="chip">
                {e}
              </span>
            ))}
          </div>
          <div className="divider" />
          <div className="stack-sm">
            <div className="split-between tiny">
              <span className="muted">Ruangan</span>
              <strong>{ROOM_MAP[def.room].name}</strong>
            </div>
            <div className="split-between tiny">
              <span className="muted">Peran</span>
              <strong>{def.role}</strong>
            </div>
            <div className="split-between tiny">
              <span className="muted">Provider aktif</span>
              <strong>{provider?.label ?? '—'}</strong>
            </div>
          </div>
          <div className="divider" />
          <span className="field-label">Cara menugaskan saya</span>
          <p className="muted bio-text" style={{ fontSize: 12.5, marginTop: 4 }}>
            {howToBrief}
          </p>
        </Panel>
      </div>

      <PromptPreview agentId={agentId} profileKey={profileKey} />

      <ProfileHistory
        agentId={agentId}
        current={{ bio, persona, howToBrief }}
        refreshKey={profileKey}
      />

      <Panel
        title="Performa"
        subtitle="Dihitung dari tugas nyata dan panggilan AI yang tercatat atas nama agent ini"
      >
        <div className="grid-4">
          <div className="stat" style={{ ['--accent' as string]: def.color }}>
            <div className="stat-label">Tugas selesai</div>
            <div className="stat-value">{completed}</div>
            <div className="stat-note">hasil tersimpan di archive</div>
          </div>
          <div className="stat" style={{ ['--accent' as string]: '#ff5c6e' }}>
            <div className="stat-label">Tugas gagal</div>
            <div className="stat-value">{failed}</div>
            <div className="stat-note">perlu ditinjau ulang</div>
          </div>
          <div className="stat" style={{ ['--accent' as string]: '#3ef2a4' }}>
            <div className="stat-label">Success rate</div>
            <div className="stat-value">{successRate === null ? '—' : `${successRate}%`}</div>
            <div className="stat-note">{finished > 0 ? `${completed}/${finished} tugas selesai` : 'belum ada tugas selesai'}</div>
          </div>
          <div className="stat" style={{ ['--accent' as string]: '#ffd24a' }}>
            <div className="stat-label">Berjalan</div>
            <div className="stat-value">{running}</div>
            <div className="stat-note">
              {activeTask ? `progress ${runtime?.progress ?? 0}%` : 'tidak ada tugas aktif'}
            </div>
          </div>
        </div>
        <div className="divider" />
        <AgentMetricsStats
          agentId={agentId}
          refreshKey={`${completed}:${failed}:${running}:${tasks[0]?.updatedAt ?? ''}`}
        />
      </Panel>

      <Panel
        title="Riwayat tugas"
        subtitle={
          tasks.length === 0
            ? `${def.name} belum pernah menerima tugas.`
            : `${tasks.length} tugas · terbaru ${timeAgo(tasks[0].updatedAt)}`
        }
        actions={
          <Btn className="btn--sm" onClick={() => onNavigate('tasks')}>
            Semua tugas
          </Btn>
        }
      >
        {tasks.length === 0 && (
          <p className="tiny muted">
            Buat tugas lewat Panel cepat, Command Center, atau halaman Tasks untuk melihat riwayat di sini.
          </p>
        )}
        <div className="stack-sm">
          {history.map((t) => (
            <div key={t.id} className="panel" style={{ background: 'rgba(10,16,27,0.7)' }}>
              <div className="panel-body" style={{ padding: 11 }}>
                <div className="split-between">
                  <strong style={{ fontSize: 12.5 }}>{t.title}</strong>
                  <Badge tone={TASK_TONE[t.status]}>{t.status}</Badge>
                </div>
                <div className="wrap-gap" style={{ marginTop: 4 }}>
                  <span className="mono" style={{ fontSize: 9.5, color: 'var(--muted-2)' }}>
                    {t.id}
                  </span>
                  <Badge tone={t.priority === 'critical' ? 'danger' : t.priority === 'high' ? 'warn' : 'neutral'}>
                    {t.priority}
                  </Badge>
                  <span className="tiny muted">diperbarui {timeAgo(t.updatedAt)}</span>
                  {t.completedAt && (
                    <span className="tiny muted">· selesai {formatClock(t.completedAt)}</span>
                  )}
                </div>
                <p className="tiny muted clamp-2" style={{ marginTop: 6 }}>
                  {t.description}
                </p>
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
                {t.logs.length > 0 && (
                  <details style={{ marginTop: 6 }}>
                    <summary className="tiny muted" style={{ cursor: 'pointer' }}>
                      Log eksekusi ({t.logs.length})
                    </summary>
                    <div className="stack-sm" style={{ marginTop: 8 }}>
                      {t.logs.map((l, i) => (
                        <div key={i} className="tiny muted">
                          <span className="mono">{new Date(l.at).toLocaleTimeString('id-ID')}</span> — {l.text}
                        </div>
                      ))}
                    </div>
                  </details>
                )}
              </div>
            </div>
          ))}
        </div>
        {tasks.length > HISTORY_LIMIT && (
          <p className="tiny muted" style={{ marginTop: 10 }}>
            Menampilkan {HISTORY_LIMIT} tugas terbaru dari {tasks.length}. Sisanya ada di halaman Tasks.
          </p>
        )}
      </Panel>

      {editing && (
        <ProfileEditor
          agentId={agentId}
          bio={bio}
          persona={persona}
          howToBrief={howToBrief}
          custom={customized}
          onClose={() => setEditing(false)}
        />
      )}
    </div>
  );
}

/** Rata-rata latensi & token dari panggilan AI yang benar-benar tercatat di database. */
function AgentMetricsStats({ agentId, refreshKey }: { agentId: AgentId; refreshKey: string }) {
  const [metrics, setMetrics] = useState<AgentMetrics | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setError(null);
    api
      .agentMetrics(agentId)
      .then((res) => {
        if (alive) setMetrics(res);
      })
      .catch((err) => {
        if (alive) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      alive = false;
    };
  }, [agentId, refreshKey]);

  if (error) {
    return (
      <p className="tiny" style={{ color: '#ff5c6e' }}>
        Gagal memuat metrik: {error}
      </p>
    );
  }

  const avgLatency = metrics?.avgLatencyMs;
  const stats = [
    {
      label: 'Latensi rata-rata',
      value:
        avgLatency == null ? '—' : avgLatency < 1000 ? `${avgLatency} ms` : `${(avgLatency / 1000).toFixed(1)} dtk`,
      note: metrics?.taskRuns ? `${metrics.taskRuns} panggilan tugas` : 'belum ada panggilan tugas',
      accent: '#38e8ff',
    },
    {
      label: 'Token masuk',
      value: formatNumber(metrics?.avgInputTokens),
      note: 'rata-rata per panggilan tugas',
      accent: '#7c8cff',
    },
    {
      label: 'Token keluar',
      value: formatNumber(metrics?.avgOutputTokens),
      note: 'rata-rata per panggilan tugas',
      accent: '#b479ff',
    },
    {
      label: 'Panggilan AI',
      value: formatNumber(metrics?.totalRuns),
      note: 'chat, tugas, rapat & perencanaan',
      accent: '#3ef2a4',
    },
  ];

  return (
    <div className="grid-4">
      {stats.map((stat) => (
        <div key={stat.label} className="stat" style={{ ['--accent' as string]: stat.accent }}>
          <div className="stat-label">{stat.label}</div>
          <div className="stat-value">{stat.value}</div>
          <div className="stat-note">{stat.note}</div>
        </div>
      ))}
    </div>
  );
}

function formatNumber(value: number | null | undefined): string {
  return value == null ? '—' : Math.round(value).toLocaleString('id-ID');
}

/** Pratinjau prompt final yang disusun server — tidak memanggil AI sama sekali. */
function PromptPreview({ agentId, profileKey }: { agentId: AgentId; profileKey: string }) {
  const def = AGENT_MAP[agentId];
  const [prompt, setPrompt] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  // profileKey berubah setiap bio/persona/cara menugaskan berubah, termasuk setelah simpan.
  useEffect(() => {
    let alive = true;
    setError(null);
    api
      .agentPrompt(agentId)
      .then((res) => {
        if (alive) setPrompt(res.prompt);
      })
      .catch((err) => {
        if (alive) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      alive = false;
    };
  }, [agentId, profileKey]);

  return (
    <Panel
      title="System prompt aktif"
      subtitle="Bio, persona, dan cara menugaskan yang aktif digabung dengan aturan kerja — disusun server, tanpa memanggil AI."
      actions={
        <Btn className="btn--sm" onClick={() => setOpen((value) => !value)} disabled={!prompt}>
          {open ? 'Sembunyikan' : 'Lihat prompt'}
        </Btn>
      }
    >
      {error ? (
        <p className="tiny" style={{ color: '#ff5c6e' }}>
          Gagal memuat prompt: {error}
        </p>
      ) : (
        <>
          <div className="wrap-gap tiny muted">
            <span>{def.name}</span>
            <span>·</span>
            <span>{(prompt.length || 0).toLocaleString('id-ID')} karakter</span>
            <span>·</span>
            <span>bio, persona & cara menugaskan versi aktif</span>
          </div>
          {open && <pre className="prompt-preview">{prompt}</pre>}
          {!open && (
            <p className="tiny muted" style={{ marginTop: 8 }}>
              Buka untuk memeriksa seluruh isi prompt sebelum mengubah profil.
            </p>
          )}
        </>
      )}
    </Panel>
  );
}

function ProfileEditor({
  agentId,
  bio,
  persona,
  howToBrief,
  custom,
  onClose,
}: {
  agentId: AgentId;
  bio: string;
  persona: string;
  howToBrief: string;
  custom: boolean;
  onClose: () => void;
}) {
  const { refresh, pushToast } = useStore();
  const [draftBio, setDraftBio] = useState(bio);
  const [draftPersona, setDraftPersona] = useState(persona);
  const [draftBrief, setDraftBrief] = useState(howToBrief);
  const [busy, setBusy] = useState(false);
  const name = AGENT_MAP[agentId].name;

  const save = async () => {
    if (!draftBio.trim() || !draftPersona.trim() || !draftBrief.trim()) {
      pushToast('Bio, persona, dan cara menugaskan tidak boleh kosong.', 'error');
      return;
    }
    setBusy(true);
    try {
      await api.saveAgentProfile(agentId, {
        bio: draftBio.trim(),
        persona: draftPersona.trim(),
        howToBrief: draftBrief.trim(),
      });
      await refresh();
      pushToast(
        `Profil ${name} disimpan — bio, persona, dan cara menugaskan langsung dipakai di system prompt.`,
        'success',
      );
      onClose();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    if (!window.confirm(`Kembalikan bio, persona & cara menugaskan ${name} ke default? Perubahan Anda akan dihapus.`))
      return;
    setBusy(true);
    try {
      await api.resetAgentProfile(agentId);
      await refresh();
      pushToast(`Profil ${name} kembali ke default.`, 'success');
      onClose();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`Edit profil ${name}`}
      wide
      footer={
        <div className="split-between" style={{ width: '100%' }}>
          <Btn variant="danger" disabled={busy || !custom} onClick={() => void reset()} title={custom ? undefined : 'Belum ada perubahan dari default'}>
            Kembalikan ke default
          </Btn>
          <div className="wrap-gap">
            <Btn onClick={onClose} disabled={busy}>
              Batal
            </Btn>
            <Btn variant="primary" disabled={busy} onClick={() => void save()}>
              Simpan profil
            </Btn>
          </div>
        </div>
      }
    >
      <div className="stack">
        <p className="tiny muted">
          Bio, persona, dan cara menugaskan disimpan di database dan langsung dipakai sebagai system prompt {name} di
          chat, tugas, dan rapat — daftar delegasi NOVA juga ikut berubah, tanpa perlu restart.
        </p>
        <label className="stack-sm">
          <span className="field-label">Bio — siapa {name} dan apa cakupan kerjanya</span>
          <textarea
            className="textarea"
            rows={5}
            value={draftBio}
            onChange={(e) => setDraftBio(e.target.value)}
          />
        </label>
        <label className="stack-sm">
          <span className="field-label">Persona — gaya kerja dan cara berkomunikasi</span>
          <textarea
            className="textarea"
            rows={5}
            value={draftPersona}
            onChange={(e) => setDraftPersona(e.target.value)}
          />
        </label>
        <label className="stack-sm">
          <span className="field-label">Cara menugaskan saya — data yang harus ada di brief</span>
          <textarea
            className="textarea"
            rows={4}
            value={draftBrief}
            onChange={(e) => setDraftBrief(e.target.value)}
          />
        </label>
      </div>
    </Modal>
  );
}
