import { useCallback, useEffect, useRef, useState } from 'react';
import type { AgentId } from '../../shared/types';
import { AGENT_MAP, AGENTS } from '../../shared/agents';
import { api, type StoredMessage } from '../api';
import { useStore } from '../store';
import type { PageId } from '../nav';
import { Badge, Btn, Empty, Markdown, Panel, StatusDot, timeAgo } from '../components/ui';
import { BriefHint, appendBriefTemplate } from '../components/BriefHint';

const EXAMPLES = [
  'NOVA, buatkan website portfolio modern untuk PANGID CORPORATION.',
  'NOVA, susun laporan riset tentang tren AI agent di 2026.',
  'RYU, analisis draft: tim A ban Fanny & Ling, tim B ambil Tigreal & Chou. Beri rekomendasi.',
  'VICTOR, bandingkan dua tim dengan formasi 4-3-3 vs 4-2-3-1 secara taktis.',
  'SENTINEL, review keamanan arsitektur API key untuk aplikasi web.',
  'MIKA, susun agenda kerja saya untuk minggu ini.',
];

const TASK_TONE = {
  pending: 'warn',
  working: 'info',
  reviewing: 'violet',
  completed: 'success',
  failed: 'danger',
  skipped: 'neutral',
} as const;

export default function CommandCenter({ onNavigate }: { onNavigate: (page: PageId) => void }) {
  const { state, refresh, pushToast } = useStore();
  const [command, setCommand] = useState('');
  const [target, setTarget] = useState<'auto' | AgentId>('auto');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [messages, setMessages] = useState<StoredMessage[]>([]);
  const transcriptRef = useRef<HTMLDivElement>(null);
  const lastStamp = useRef<string>('');

  const loadMessages = useCallback(async () => {
    try {
      const list = await api.messages('nova');
      setMessages(list);
    } catch {
      /* keep previous */
    }
  }, []);

  useEffect(() => {
    void loadMessages();
  }, [loadMessages]);

  const latestJob = state?.jobs[0];
  useEffect(() => {
    const stamp = `${latestJob?.id ?? ''}:${latestJob?.updatedAt ?? ''}`;
    if (stamp && stamp !== lastStamp.current) {
      lastStamp.current = stamp;
      void loadMessages();
    }
  }, [latestJob?.id, latestJob?.updatedAt, loadMessages]);

  useEffect(() => {
    const el = transcriptRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, sending]);

  if (!state) return null;

  const job = (jobId ? state.jobs.find((j) => j.id === jobId) : null) ?? state.jobs[0];
  const provider = state.providers.find((p) => p.isActive);
  const ready = !!provider?.hasKey;
  const stepsDone = job ? job.steps.filter((s) => s.status === 'completed' || s.status === 'failed').length : 0;
  const jobProgress = job ? (job.steps.length ? (stepsDone / job.steps.length) * 100 : job.status === 'running' ? 8 : 0) : 0;

  const send = async () => {
    const text = command.trim();
    if (!text || sending) return;
    setSending(true);
    setError(null);
    try {
      const res = await api.command(text, target === 'auto' ? null : target);
      setCommand('');
      setJobId(res.jobId);
      await refresh();
      await loadMessages();
      pushToast('NOVA menerima perintah dan mulai menyusun rencana.', 'success');
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setError(message);
      pushToast(message, 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="grid-main">
      <div className="stack">
        <div className="command-hero">
          <div className="split-between">
            <div>
              <h2 style={{ fontSize: 16, letterSpacing: '0.05em' }}>COMMAND CENTER</h2>
              <p className="tiny muted">
                Instruksi bahasa natural diproses NOVA lewat AI, lalu didelegasikan ke agent yang tepat.
              </p>
            </div>
            <Badge tone={ready ? 'success' : 'danger'}>{ready ? 'AI siap' : 'AI belum terhubung'}</Badge>
          </div>

          <div className="command-input-row">
            <textarea
              className="textarea"
              placeholder='Contoh: "NOVA, buatkan website portfolio." atau "KAI, perbaiki bug login."'
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  void send();
                }
              }}
              rows={2}
            />
            <div className="stack-sm" style={{ width: 190 }}>
              <select className="select" value={target} onChange={(e) => setTarget(e.target.value as 'auto' | AgentId)}>
                <option value="auto">Auto — NOVA pilih agent</option>
                {AGENTS.filter((a) => a.id !== 'nova').map((a) => (
                  <option key={a.id} value={a.id}>
                    Fokus ke {a.name}
                  </option>
                ))}
              </select>
              <Btn variant="primary" icon="send" onClick={() => void send()} disabled={sending || !command.trim()}>
                {sending ? 'Mengirim…' : 'Kirim ke NOVA'}
              </Btn>
            </div>
          </div>

          <BriefHint
            agentId={target === 'auto' ? 'nova' : target}
            onInsertTemplate={(template) => setCommand((current) => appendBriefTemplate(current, template))}
          />

          <div className="chip-row">
            {EXAMPLES.map((ex) => (
              <button key={ex} type="button" className="chip-btn" onClick={() => setCommand(ex)}>
                {ex.length > 46 ? `${ex.slice(0, 46)}…` : ex}
              </button>
            ))}
          </div>
          {!ready && (
            <div className="split-between">
              <span className="tiny" style={{ color: 'var(--yellow)' }}>
                Perintah tidak akan diproses sebelum provider AI dihubungkan — tidak ada jawaban palsu.
              </span>
              <Btn onClick={() => onNavigate('ai-settings')}>Buka AI Settings</Btn>
            </div>
          )}
          {error && <div className="badge badge--danger" style={{ whiteSpace: 'normal', textTransform: 'none' }}>{error}</div>}
        </div>

        {job && (
          <Panel
            title={`Delegasi · ${job.command.slice(0, 60)}`}
            subtitle={job.summary || 'Menyusun rencana kerja…'}
            actions={<Badge tone={job.status === 'succeeded' ? 'success' : job.status === 'failed' ? 'danger' : 'info'}>{job.status}</Badge>}
          >
            <div className="stack-sm">
              <div className="progress">
                <i style={{ width: `${jobProgress}%` }} />
              </div>
              <div className="tiny muted">
                {stepsDone}/{job.steps.length || 0} tugas selesai · diperbarui {timeAgo(job.updatedAt)}
              </div>
              <div className="step-list">
                {job.steps.map((s, i) => (
                  <div key={`${s.agentId}-${i}`} className="step">
                    <span className="step-idx">{i + 1}</span>
                    <StatusDot
                      status={
                        s.status === 'completed'
                          ? 'completed'
                          : s.status === 'failed'
                            ? 'failed'
                            : s.status === 'working'
                              ? 'working'
                              : 'idle'
                      }
                    />
                    <strong style={{ color: AGENT_MAP[s.agentId]?.color, minWidth: 58 }}>{AGENT_MAP[s.agentId]?.name}</strong>
                    <span className="step-name">{s.title}</span>
                    <Badge tone={TASK_TONE[s.status]}>{s.status}</Badge>
                  </div>
                ))}
                {job.steps.length === 0 && <p className="tiny muted">NOVA sedang menganalisis perintah…</p>}
              </div>
              {job.error && (
                <div className="badge badge--danger" style={{ whiteSpace: 'normal', textTransform: 'none', lineHeight: 1.5 }}>
                  {job.error}
                </div>
              )}
              {job.output && (
                <details>
                  <summary className="tiny" style={{ cursor: 'pointer', color: 'var(--cyan)' }}>
                    Laporan akhir NOVA
                  </summary>
                  <div style={{ marginTop: 10 }}>
                    <Markdown text={job.output} />
                  </div>
                </details>
              )}
            </div>
          </Panel>
        )}

        <Panel title="NOVA Transcript" subtitle="Percakapan nyata dengan Operations Manager" actions={<Btn onClick={() => onNavigate('archive')}>Archive</Btn>} flush>
          <div className="chat-scroll" ref={transcriptRef} style={{ maxHeight: 460, minHeight: 220 }}>
            {messages.length === 0 && (
              <div className="msg">
                <div className="msg-avatar" style={{ color: '#7c8cff' }}>NV</div>
                <div className="msg-body">
                  <p>Saya NOVA, AI Operations Manager. Beri satu tujuan, saya susun rencana, delegasikan, lalu laporkan hasilnya.</p>
                  <div className="msg-meta">PANGID AI OFFICE · Command Center</div>
                </div>
              </div>
            )}
            {messages.map((m) => {
              const isUser = m.role === 'user';
              if (m.role === 'system') {
                return (
                  <div key={m.id} className="msg msg--system">
                    <div className="msg-body">{m.content}</div>
                  </div>
                );
              }
              return (
                <div key={m.id} className={`msg ${isUser ? 'msg--user' : ''}`}>
                  <div className="msg-avatar" style={{ color: isUser ? '#9df4ff' : '#7c8cff' }}>
                    {isUser ? 'PG' : 'NV'}
                  </div>
                  <div className="msg-body">
                    {isUser ? <p style={{ whiteSpace: 'pre-wrap' }}>{m.content}</p> : <Markdown text={m.content} />}
                    <div className="msg-meta">
                      {isUser ? 'PANGID · CEO' : 'NOVA'} ·{' '}
                      {new Date(m.created_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                    </div>
                  </div>
                </div>
              );
            })}
            {sending && (
              <div className="msg">
                <div className="msg-avatar" style={{ color: '#7c8cff' }}>NV</div>
                <div className="msg-body">
                  <span className="typing">NOVA menganalisis perintah <i /><i /><i /></span>
                </div>
              </div>
            )}
          </div>
        </Panel>
      </div>

      <div className="stack">
        <Panel title="Agent Status" subtitle="Live dari task yang sedang berjalan" actions={<Btn onClick={() => onNavigate('agents')}>Detail</Btn>} flush>
          <div className="log-list">
            {state.agents.map((a) => (
              <div key={a.id} className="log-item" style={{ alignItems: 'center' }}>
                <StatusDot status={a.status} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="split" style={{ gap: 6 }}>
                    <strong style={{ color: AGENT_MAP[a.id].color, fontSize: 12 }}>{a.name}</strong>
                    <span className="tiny muted">{a.shortRole}</span>
                  </div>
                  <div className="log-detail clamp-2">{a.message}</div>
                </div>
                <span className="log-time">{a.status === 'working' ? `${a.progress}%` : ''}</span>
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="Provider" subtitle="Status koneksi AI aktif">
          <div className="stack-sm">
            <div className="split-between">
              <strong>{provider?.label ?? '—'}</strong>
              <Badge tone={provider?.status === 'connected' ? 'success' : provider?.hasKey ? 'warn' : 'danger'}>
                {provider?.status === 'busy' ? 'busy · key OK' : (provider?.status ?? 'disconnected')}
              </Badge>
            </div>
            <span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>{provider?.model ?? 'model belum dipilih'}</span>
            <div className="tiny muted">
              {state.agents.filter((a) => a.aiReady).length}/{state.agents.length} agent siap memakai AI
            </div>
            <Btn onClick={() => onNavigate('ai-settings')}>Kelola AI Settings</Btn>
          </div>
        </Panel>

        <Panel title="Activity" subtitle="Aktivitas terakhir" actions={<Btn onClick={() => onNavigate('activity')}>Semua</Btn>} flush>
          {state.activity.length === 0 ? (
            <Empty title="Belum ada aktivitas" />
          ) : (
            <div className="log-list">
              {state.activity.slice(0, 7).map((a) => (
                <div key={a.id} className="log-item">
                  <span className="log-mark" style={{ color: a.kind === 'error' ? '#ff5c6e' : '#38e8ff' }} />
                  <div style={{ minWidth: 0 }}>
                    <div className="tiny">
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
