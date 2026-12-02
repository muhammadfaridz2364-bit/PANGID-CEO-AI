import { useCallback, useEffect, useRef, useState } from 'react';
import type { AgentId } from '../../shared/agents';
import { AGENT_MAP } from '../../shared/agents';
import { api, ApiError, type StoredMessage } from '../api';
import { useStore } from '../store';
import { Badge, Btn, CharacterPortrait, Markdown, Icon, StatusDot } from './ui';
import type { PageId } from '../nav';

export function AgentChat({
  agentId,
  dense = false,
  onNavigate,
  showHeader = true,
}: {
  agentId: AgentId;
  dense?: boolean;
  onNavigate?: (page: PageId) => void;
  showHeader?: boolean;
}) {
  const agent = AGENT_MAP[agentId];
  const { state, refresh, pushToast } = useStore();
  const [messages, setMessages] = useState<StoredMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastMeta, setLastMeta] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const runtime = state?.agents.find((a) => a.id === agentId);
  const provider = state?.providers.find((p) => p.id === runtime?.provider);
  const connected = !!provider?.hasKey;

  const load = useCallback(async () => {
    try {
      const list = await api.messages(agentId);
      setMessages(list);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [agentId]);

  useEffect(() => {
    setLoading(true);
    setMessages([]);
    setLastMeta(null);
    void load();
  }, [load]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, sending]);

  const send = async () => {
    const text = input.trim();
    if (!text || sending) return;
    setInput('');
    setSending(true);
    setError(null);
    try {
      const res = await api.chat(agentId, text);
      setLastMeta(`${res.provider} · ${res.model} · ${res.usage.input + res.usage.output} token · ${res.latencyMs} ms`);
      await load();
      void refresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setError(message);
      pushToast(message, 'error');
      await load();
    } finally {
      setSending(false);
    }
  };

  const clear = async () => {
    if (!window.confirm(`Hapus riwayat chat ${agent.name}? Tindakan ini tidak bisa dibatalkan.`)) return;
    await api.clearMessages(agentId);
    setMessages([]);
    pushToast(`Riwayat chat ${agent.name} dihapus.`, 'success');
    void refresh();
  };

  return (
    <div className="chat-window">
      {showHeader && (
        <div className="chat-head">
          <CharacterPortrait agentId={agentId} size={42} />
          <div className="meta">
            <h3>
              {agent.name} <StatusDot status={runtime?.status ?? 'idle'} />
              <Badge tone={runtime?.status === 'working' ? 'success' : 'neutral'}>{runtime?.status ?? 'idle'}</Badge>
            </h3>
            <p>
              {agent.role} · {provider?.label ?? 'provider belum dipilih'} · {runtime?.model ?? '—'}
            </p>
          </div>
          <div className="panel-actions" style={{ marginLeft: 'auto' }}>
            <Btn icon="refresh" onClick={clear} title="Hapus riwayat chat">
              Reset
            </Btn>
          </div>
        </div>
      )}

      <div className="chat-scroll" ref={scrollRef}>
        {!connected && (
          <div className="panel" style={{ borderColor: 'rgba(255,210,74,0.3)' }}>
            <div className="panel-body stack-sm">
              <strong style={{ fontSize: 12.5 }}>AI belum terhubung</strong>
              <p className="muted tiny">
                {provider?.label ?? 'Provider'} belum punya API key, jadi {agent.name} tidak bisa membalas. Aplikasi
                tidak akan menampilkan jawaban palsu.
              </p>
              {onNavigate && (
                <Btn variant="primary" onClick={() => onNavigate('ai-settings')}>
                  Buka AI Settings
                </Btn>
              )}
            </div>
          </div>
        )}

        {loading && <p className="muted tiny">Memuat riwayat…</p>}

        {!loading && messages.length === 0 && (
          <div className="msg">
            <div className="msg-avatar" style={{ color: agent.color }}>
              {agent.name.slice(0, 2)}
            </div>
            <div className="msg-body">
              <p>{agent.greeting}</p>
              <div className="msg-meta">{agent.tagline}</div>
            </div>
          </div>
        )}

        {messages.map((m) => {
          if (m.role === 'system') {
            return (
              <div key={m.id} className="msg msg--system">
                <div className="msg-body">{m.content}</div>
              </div>
            );
          }
          const isUser = m.role === 'user';
          return (
            <div key={m.id} className={`msg ${isUser ? 'msg--user' : ''}`}>
              <div className="msg-avatar" style={{ color: isUser ? '#9df4ff' : agent.color }}>
                {isUser ? 'PG' : agent.name.slice(0, 2)}
              </div>
              <div className="msg-body">
                {isUser ? <p style={{ whiteSpace: 'pre-wrap' }}>{m.content}</p> : <Markdown text={m.content} />}
                <div className="msg-meta">
                  {isUser ? 'PANGID' : agent.name} ·{' '}
                  {new Date(m.created_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                </div>
              </div>
            </div>
          );
        })}

        {sending && (
          <div className="msg">
            <div className="msg-avatar" style={{ color: agent.color }}>
              {agent.name.slice(0, 2)}
            </div>
            <div className="msg-body">
              <span className="typing">
                {agent.name} sedang memproses <i /> <i /> <i />
              </span>
            </div>
          </div>
        )}
      </div>

      {error && (
        <div style={{ padding: '0 14px 8px' }}>
          <div className="badge badge--danger" style={{ whiteSpace: 'normal', textTransform: 'none', lineHeight: 1.5 }}>
            {error}
          </div>
        </div>
      )}
      {lastMeta && !error && (
        <div style={{ padding: '0 14px 6px' }}>
          <span className="mono" style={{ fontSize: 10, color: 'var(--muted-2)' }}>
            respons terakhir · {lastMeta}
          </span>
        </div>
      )}

      <div className="chat-compose">
        <textarea
          className="textarea"
          placeholder={`Tulis pesan untuk ${agent.name}… (Enter kirim, Shift+Enter baris baru)`}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
          rows={dense ? 1 : 2}
        />
        <Btn variant="primary" icon="send" onClick={() => void send()} disabled={sending || !input.trim()}>
          Kirim
        </Btn>
      </div>
    </div>
  );
}
