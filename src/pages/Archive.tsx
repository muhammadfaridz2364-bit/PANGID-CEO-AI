import { useEffect, useRef, useState } from 'react';
import type { ArchiveEntry } from '../../shared/types';
import { AGENT_MAP } from '../../shared/agents';
import { api } from '../api';
import { useStore } from '../store';
import { Badge, Btn, Empty, Markdown, Modal, Panel, formatClock } from '../components/ui';

const AGENT_LABEL: Record<string, string> = {
  nova: 'NOVA',
  system: 'SYSTEM',
  ceo: 'PANGID',
};

export default function ArchivePage() {
  const { state, pushToast } = useStore();
  const [query, setQuery] = useState('');
  const [entries, setEntries] = useState<ArchiveEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewing, setViewing] = useState<ArchiveEntry | null>(null);
  const debounce = useRef<number | null>(null);
  const archiveCount = state?.stats.archiveCount ?? 0;

  useEffect(() => {
    const run = async () => {
      setLoading(true);
      try {
        const list = await api.archive(query);
        setEntries(list);
      } catch (err) {
        pushToast(err instanceof Error ? err.message : String(err), 'error');
      } finally {
        setLoading(false);
      }
    };
    if (debounce.current) window.clearTimeout(debounce.current);
    debounce.current = window.setTimeout(() => void run(), 220);
    return () => {
      if (debounce.current) window.clearTimeout(debounce.current);
    };
  }, [query, archiveCount, pushToast]);

  const download = (entry: ArchiveEntry) => {
    const blob = new Blob([`# ${entry.title}\n\n${entry.content}`], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${entry.title.replace(/[^\w\s-]/g, '').slice(0, 80) || 'archive'}.md`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('File markdown diunduh.', 'success');
  };

  return (
    <div className="stack">
      <Panel
        title="Company Archive"
        subtitle="Semua deliverable agent tersimpan otomatis setelah pekerjaan selesai"
        actions={<Badge tone="info">{archiveCount} entri</Badge>}
      >
        <div className="wrap-gap" style={{ alignItems: 'center' }}>
          <input
            className="input"
            style={{ maxWidth: 360 }}
            placeholder="Cari judul, isi, atau agent…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <span className="tiny muted">{loading ? 'mencari…' : `${entries.length} hasil`}</span>
        </div>
      </Panel>

      <div className="grid-2">
        {entries.length === 0 && !loading && (
          <Panel>
            <Empty
              title="Archive kosong"
              hint="Selesaikan tugas melalui Command Center, agent akan menyimpan deliverable-nya di sini."
            />
          </Panel>
        )}
        {entries.map((entry) => (
          <Panel
            key={entry.id}
            title={entry.title}
            subtitle={`${AGENT_LABEL[entry.agentId] ?? AGENT_MAP[entry.agentId as keyof typeof AGENT_MAP]?.name ?? entry.agentId} · ${entry.kind} · ${formatClock(entry.createdAt)}`}
            actions={<Badge tone="neutral">{entry.kind}</Badge>}
          >
            <p className="tiny muted clamp-2" style={{ whiteSpace: 'pre-wrap', marginBottom: 10 }}>
              {entry.content.replace(/[#*`>]/g, '').slice(0, 220)}
            </p>
            <div className="wrap-gap">
              <Btn variant="soft" onClick={() => setViewing(entry)}>
                Buka
              </Btn>
              <Btn onClick={() => download(entry)}>Download .md</Btn>
            </div>
          </Panel>
        ))}
      </div>

      <Modal
        open={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title={viewing?.title ?? 'Arsip'}
        wide
        footer={
          <>
            {viewing && <Btn onClick={() => download(viewing)}>Download .md</Btn>}
            <Btn variant="primary" onClick={() => setViewing(null)}>
              Tutup
            </Btn>
          </>
        }
      >
        {viewing && (
          <>
            <div className="wrap-gap">
              <Badge tone="neutral">{viewing.kind}</Badge>
              <Badge tone="info">
                {AGENT_LABEL[viewing.agentId] ?? AGENT_MAP[viewing.agentId as keyof typeof AGENT_MAP]?.name ?? viewing.agentId}
              </Badge>
              <span className="tiny muted">{formatClock(viewing.createdAt)}</span>
              {viewing.taskId && <span className="mono tiny muted">{viewing.taskId}</span>}
            </div>
            <Markdown text={viewing.content} />
          </>
        )}
      </Modal>
    </div>
  );
}
