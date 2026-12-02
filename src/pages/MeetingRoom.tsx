import { useEffect, useMemo, useState } from 'react';
import type { AgentId } from '../../shared/types';
import { AGENTS, AGENT_MAP } from '../../shared/agents';
import { api } from '../api';
import { useStore } from '../store';
import { Badge, Btn, CharacterPortrait, Empty, Markdown, Panel, formatClock } from '../components/ui';

const DEFAULT_PARTICIPANTS: AgentId[] = ['nova', 'kai', 'pixel'];

export default function MeetingRoom({ onSelectAgent }: { onSelectAgent: (id: AgentId) => void }) {
  const { state, refresh, pushToast } = useStore();
  const [topic, setTopic] = useState('');
  const [participants, setParticipants] = useState<AgentId[]>(DEFAULT_PARTICIPANTS);
  const [starting, setStarting] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);

  const meetings = state?.meetings ?? [];
  const active = useMemo(
    () => meetings.find((m) => m.id === activeId) ?? meetings[0] ?? null,
    [meetings, activeId],
  );

  useEffect(() => {
    if (!activeId && meetings[0]) setActiveId(meetings[0].id);
  }, [meetings, activeId]);

  if (!state) return null;

  const toggle = (id: AgentId) => {
    setParticipants((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : prev.length >= 6 ? prev : [...prev, id]));
  };

  const runMeeting = async (t: string, parts: AgentId[]) => {
    if (!t.trim() || parts.length === 0) return;
    setStarting(true);
    try {
      const res = await api.startMeeting(t.trim(), parts);
      setActiveId(res.meetingId);
      setTopic('');
      await refresh();
      pushToast('Rapat dimulai. Setiap peserta memakai AI-nya sendiri.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setStarting(false);
    }
  };

  const start = async () => {
    await runMeeting(topic, participants);
  };

  const startPreset = async (kind: 'daily' | 'important') => {
    const preset =
      kind === 'daily'
        ? { topic: 'Rapat Harian — sinkronisasi & rencana hari ini', participants: ['nova', 'kai', 'pixel'] as AgentId[] }
        : { topic: 'Rapat Penting — keputusan strategis perusahaan', participants: ['nova', 'kai', 'pixel', 'orion'] as AgentId[] };
    setTopic(preset.topic);
    setParticipants(preset.participants);
    await runMeeting(preset.topic, preset.participants);
  };

  const running = active?.status === 'running';

  return (
    <div className="grid-main">
      <div className="stack">
        <Panel title="Mulai Rapat" subtitle="Pilih peserta (maks 6). Setiap agent menjawab dengan modelnya sendiri.">
          <div className="stack-sm">
            <input
              className="input"
              placeholder="Topik rapat — contoh: Strategi peluncuran produk AI pertama PANGID"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
            />
            <div className="chips">
              {AGENTS.map((a) => {
                const sel = participants.includes(a.id);
                return (
                  <button
                    key={a.id}
                    type="button"
                    className="chip-btn"
                    onClick={() => toggle(a.id)}
                    style={
                      sel
                        ? { borderColor: a.color, color: a.color, background: 'rgba(56,232,255,0.08)' }
                        : undefined
                    }
                  >
                    {sel ? '✓ ' : ''}
                    {a.name}
                  </button>
                );
              })}
            </div>
            <div className="split-between">
              <span className="tiny muted">{participants.length}/6 peserta dipilih</span>
              <Btn
                variant="primary"
                icon="meeting"
                disabled={starting || running || !topic.trim() || participants.length === 0}
                onClick={() => void start()}
              >
                {starting ? 'Memulai…' : running ? 'Rapat berjalan…' : 'Mulai rapat'}
              </Btn>
            </div>
            <div className="split" style={{ gap: 8, flexWrap: 'wrap' }}>
              <Btn
                className="btn--sm"
                onClick={() => void startPreset('daily')}
                disabled={starting || running}
              >
                Rapat Harian
              </Btn>
              <Btn
                className="btn--sm"
                onClick={() => void startPreset('important')}
                disabled={starting || running}
              >
                Rapat Penting
              </Btn>
            </div>
          </div>
        </Panel>

        {active ? (
          <Panel
            title={active.topic}
            subtitle={`${active.participants.length} peserta · ${formatClock(active.createdAt)}`}
            actions={<Badge tone={active.status === 'completed' ? 'success' : active.status === 'failed' ? 'danger' : 'info'}>{active.status}</Badge>}
            flush
          >
            <div className="stack" style={{ padding: 16 }}>
              {active.responses.length === 0 && <p className="tiny muted">Menunggu kontribusi peserta…</p>}
              {active.participants.map((pid) => {
                const response = active.responses.find((r) => r.agentId === pid);
                const def = AGENT_MAP[pid];
                return (
                  <div key={pid} className="panel" style={{ background: 'rgba(10,16,27,0.7)' }}>
                    <div className="panel-body">
                      <div className="split" style={{ marginBottom: 8 }}>
                        <CharacterPortrait agentId={pid} size={30} />
                        <strong style={{ color: def.color }}>{def.name}</strong>
                        <span className="tiny muted">{def.role}</span>
                        <button
                          type="button"
                          className="chip-btn"
                          style={{ marginLeft: 'auto', padding: '3px 8px', fontSize: 10.5 }}
                          onClick={() => onSelectAgent(pid)}
                        >
                          Panel
                        </button>
                      </div>
                      {response ? (
                        <Markdown text={response.content} />
                      ) : (
                        <span className="typing">
                          menunggu pendapat <i /> <i /> <i />
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}

              <div className="panel" style={{ background: 'rgba(56,232,255,0.04)', borderColor: 'rgba(56,232,255,0.2)' }}>
                <div className="panel-body">
                  <div className="field-label" style={{ marginBottom: 8 }}>
                    Notulen (disusun NOVA)
                  </div>
                  {active.notes ? (
                    <Markdown text={active.notes} />
                  ) : (
                    <span className="tiny muted">
                      {active.status === 'failed'
                        ? 'Rapat gagal — tidak ada notulen.'
                        : 'Notulen akan muncul setelah semua peserta selesai.'}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </Panel>
        ) : (
          <Panel>
            <Empty title="Belum ada rapat" hint="Tentukan topik dan peserta untuk memulai rapat AI pertama." />
          </Panel>
        )}
      </div>

      <Panel title="Riwayat Rapat" subtitle="Notulen juga tersimpan di Company Archive" flush>
        {meetings.length === 0 ? (
          <Empty title="Belum ada riwayat" />
        ) : (
          <div className="log-list">
            {meetings.map((m) => (
              <button
                key={m.id}
                type="button"
                className="log-item"
                style={{
                  background: active?.id === m.id ? 'rgba(56,232,255,0.06)' : 'none',
                  border: 'none',
                  width: '100%',
                  textAlign: 'left',
                  color: 'inherit',
                  cursor: 'pointer',
                }}
                onClick={() => setActiveId(m.id)}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="split" style={{ gap: 6 }}>
                    <strong style={{ fontSize: 12 }} className="clamp-2">
                      {m.topic}
                    </strong>
                  </div>
                  <div className="log-detail">
                    {m.participants.map((p) => AGENT_MAP[p]?.name).join(' · ')}
                  </div>
                  <div className="split" style={{ marginTop: 4, gap: 6 }}>
                    <Badge tone={m.status === 'completed' ? 'success' : m.status === 'failed' ? 'danger' : 'info'}>
                      {m.status}
                    </Badge>
                    <span className="mono" style={{ fontSize: 9.5, color: 'var(--muted-2)' }}>
                      {formatClock(m.createdAt)}
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
