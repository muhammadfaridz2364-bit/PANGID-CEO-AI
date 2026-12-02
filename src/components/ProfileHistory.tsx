import { useEffect, useState } from 'react';
import type { AgentId } from '../../shared/agents';
import { api, type AgentProfileVersion, type AgentProfileVersionSource } from '../api';
import { useStore } from '../store';
import { Badge, Btn, Panel } from './ui';

const SOURCE_LABEL: Record<AgentProfileVersionSource, string> = {
  initial: 'awal',
  edit: 'disimpan',
  restore: 'dipulihkan',
  reset: 'reset',
};

const SOURCE_TONE = {
  initial: 'neutral',
  edit: 'info',
  restore: 'success',
  reset: 'warn',
} as const;

type ProfileFields = { bio: string; persona: string; howToBrief: string };
type FieldKey = keyof ProfileFields;

const FIELDS: { key: FieldKey; label: string }[] = [
  { key: 'bio', label: 'Bio' },
  { key: 'persona', label: 'Persona' },
  { key: 'howToBrief', label: 'Cara menugaskan' },
];

type ChangedField = { key: FieldKey; label: string; before: string; after: string };

/** Field yang isinya berbeda dari profil aktif (spasi di tepi diabaikan). */
function changedFields(version: ProfileFields, current: ProfileFields): ChangedField[] {
  return FIELDS.flatMap(({ key, label }) =>
    version[key].trim() === current[key].trim()
      ? []
      : [{ key, label, before: version[key], after: current[key] }],
  );
}

/** Snapshot profil yang tersimpan otomatis setiap kali bio/persona/cara menugaskan disimpan. */
export function ProfileHistory({
  agentId,
  current,
  refreshKey,
}: {
  agentId: AgentId;
  current: ProfileFields;
  refreshKey: string;
}) {
  const { refresh, pushToast } = useStore();
  const [versions, setVersions] = useState<AgentProfileVersion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const restoring = restoringId !== null;

  useEffect(() => {
    let alive = true;
    setError(null);
    api
      .agentProfileVersions(agentId)
      .then((res) => {
        if (alive) setVersions(res);
      })
      .catch((err) => {
        if (alive) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      alive = false;
    };
  }, [agentId, refreshKey]);

  const restore = async (version: AgentProfileVersion) => {
    if (
      !window.confirm(
        `Pulihkan profil versi ${formatDate(version.savedAt)}? Profil aktif sekarang sudah tersimpan sebagai versi, jadi tetap bisa dikembalikan.`,
      )
    ) {
      return;
    }
    setRestoringId(version.id);
    try {
      await api.restoreAgentProfileVersion(agentId, version.id);
      await refresh();
      setOpenId(null);
      pushToast('Versi profil dipulihkan dan langsung dipakai di system prompt.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setRestoringId(null);
    }
  };

  const status = error ? 'gagal memuat' : versions ? `${versions.length} versi` : 'memuat…';

  return (
    <Panel
      title="Riwayat versi profil"
      subtitle="Setiap penyimpanan bio, persona, dan cara menugaskan menyimpan snapshot. Versi lama bisa dibandingkan lalu dipulihkan."
      actions={<span className="tiny muted">{status}</span>}
    >
      {error ? (
        <p className="tiny" style={{ color: '#ff5c6e' }}>
          Gagal memuat riwayat: {error}
        </p>
      ) : versions === null ? (
        <p className="tiny muted">Memuat riwayat…</p>
      ) : versions.length === 0 ? (
        <p className="tiny muted">Belum ada versi tersimpan untuk agent ini.</p>
      ) : (
        <div className="stack-sm">
          {versions.map((version) => {
            const changed = changedFields(version, current);
            const identical = changed.length === 0;
            const open = openId === version.id;
            return (
              <div key={version.id} className="version-row">
                <div className="split-between">
                  <div className="wrap-gap">
                    <Badge tone={SOURCE_TONE[version.source]}>{SOURCE_LABEL[version.source]}</Badge>
                    <span className="tiny muted">{formatDate(version.savedAt)}</span>
                  </div>
                  <div className="wrap-gap">
                    <Btn
                      className="btn--sm"
                      disabled={identical || restoring}
                      onClick={() => setOpenId(open ? null : version.id)}
                    >
                      {open ? 'Tutup diff' : 'Bandingkan'}
                    </Btn>
                    <Btn
                      className="btn--sm"
                      variant="primary"
                      disabled={identical || restoring}
                      title={identical ? 'Sama dengan profil aktif' : undefined}
                      onClick={() => void restore(version)}
                    >
                      {restoringId === version.id ? 'Memulihkan…' : 'Pulihkan'}
                    </Btn>
                  </div>
                </div>
                <p className="tiny muted" style={{ marginTop: 4 }}>
                  {identical
                    ? 'Sama dengan profil aktif.'
                    : `Berbeda dari profil aktif pada: ${changed.map((field) => field.label).join(', ')}.`}
                </p>
                {open && !identical && <VersionDiff fields={changed} />}
              </div>
            );
          })}
        </div>
      )}
    </Panel>
  );
}

function VersionDiff({ fields }: { fields: ChangedField[] }) {
  return (
    <div className="stack-sm" style={{ marginTop: 8 }}>
      {fields.map((field) => (
        <div key={field.key}>
          <span className="field-label">{field.label}</span>
          <div className="version-diff">
            {diffLines(field.before, field.after).map((line, index) => (
              <div key={index} className={`diff-line diff-${line.type}`}>
                <span className="diff-sign">
                  {line.type === 'add' ? '+' : line.type === 'remove' ? '−' : ' '}
                </span>
                {line.text || ' '}
              </div>
            ))}
          </div>
        </div>
      ))}
      <p className="tiny muted">Tanda − akan hilang dan + akan masuk bila versi ini dipulihkan.</p>
    </div>
  );
}

function formatDate(value: string): string {
  return new Date(value).toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

type DiffLine = { type: 'same' | 'add' | 'remove'; text: string };

/** Diff baris sederhana (LCS) antara isi versi lama dan isi profil aktif. */
function diffLines(before: string, after: string): DiffLine[] {
  const a = before.split('\n');
  const b = after.split('\n');
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push({ type: 'same', text: a[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ type: 'remove', text: a[i] });
      i += 1;
    } else {
      out.push({ type: 'add', text: b[j] });
      j += 1;
    }
  }
  while (i < a.length) out.push({ type: 'remove', text: a[i++] });
  while (j < b.length) out.push({ type: 'add', text: b[j++] });
  return out;
}
