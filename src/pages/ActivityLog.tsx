import { useEffect, useMemo, useState } from 'react';
import type { Activity } from '../../shared/types';
import { api } from '../api';
import { useStore } from '../store';
import { Badge, Empty, Panel, formatClock, timeAgo } from '../components/ui';

const KINDS: (Activity['kind'] | 'all')[] = ['all', 'command', 'plan', 'task', 'agent', 'meeting', 'system', 'error'];

const KIND_TONE: Record<string, string> = {
  command: '#38e8ff',
  plan: '#a06bff',
  task: '#3ef2a4',
  agent: '#58a6ff',
  meeting: '#ffd24a',
  system: '#8b98ad',
  error: '#ff5c6e',
};

export default function ActivityLog() {
  const { state, pushToast } = useStore();
  const [items, setItems] = useState<Activity[]>([]);
  const [kind, setKind] = useState<(typeof KINDS)[number]>('all');
  const [limit, setLimit] = useState(150);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const list = await api.activity(limit);
        if (alive) setItems(list);
      } catch (err) {
        if (alive) pushToast(err instanceof Error ? err.message : String(err), 'error');
      } finally {
        if (alive) setLoading(false);
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 5000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [limit, pushToast]);

  const filtered = useMemo(
    () => (kind === 'all' ? items : items.filter((i) => i.kind === kind)),
    [items, kind],
  );

  return (
    <div className="stack">
      <Panel
        title="Activity Log"
        subtitle="Hanya aktivitas yang benar-benar terjadi di aplikasi"
        actions={
          <>
            <Badge tone="neutral">{items.length} event</Badge>
            <select className="select" style={{ width: 130 }} value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
              <option value={60}>60 event</option>
              <option value={150}>150 event</option>
              <option value={300}>300 event</option>
            </select>
          </>
        }
      >
        <div className="tabs">
          {KINDS.map((k) => (
            <button key={k} type="button" className={`tab ${kind === k ? 'active' : ''}`} onClick={() => setKind(k)}>
              {k}
            </button>
          ))}
        </div>
      </Panel>

      <Panel flush>
        {filtered.length === 0 ? (
          <Empty title={loading ? 'Memuat log…' : 'Belum ada event pada filter ini'} hint={state ? undefined : 'Menunggu state'} />
        ) : (
          <div className="log-list">
            {filtered.map((a) => (
              <div key={a.id} className="log-item">
                <span className="log-mark" style={{ color: KIND_TONE[a.kind] ?? '#8b98ad' }} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div>
                    <strong>{a.actor}</strong> <span className="muted">{a.action}</span>{' '}
                    <Badge tone={a.kind === 'error' ? 'danger' : 'neutral'}>{a.kind}</Badge>
                  </div>
                  {a.detail && <div className="log-detail">{a.detail}</div>}
                </div>
                <span className="log-time" title={formatClock(a.at)}>
                  {timeAgo(a.at)}
                </span>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
