import { useEffect, useState } from 'react';
import { AGENT_MAP, type AgentId } from '../../shared/agents';
import { useStore } from '../store';

/** Sisipkan template ke draft yang sudah ada tanpa menghapus isinya. */
export function appendBriefTemplate(current: string, template: string): string {
  const draft = current.trimEnd();
  return draft ? `${draft}\n\n${template}` : template;
}

/**
 * Checklist syarat brief agent tujuan + tombol isi template.
 * Checklist bersifat bantuan: kecocokan tidak ditebak dari teks, CEO yang menandai.
 */
export function BriefHint({
  agentId,
  onInsertTemplate,
}: {
  agentId: AgentId;
  onInsertTemplate?: (template: string) => void;
}) {
  const { state } = useStore();
  const def = AGENT_MAP[agentId];
  const howToBrief = state?.agents.find((agent) => agent.id === agentId)?.howToBrief ?? def.howToBrief;
  const [checked, setChecked] = useState<number[]>([]);

  // Agent tujuan berganti → checklist mulai dari nol lagi.
  useEffect(() => setChecked([]), [agentId]);

  const toggle = (index: number) =>
    setChecked((current) =>
      current.includes(index) ? current.filter((item) => item !== index) : [...current, index],
    );

  return (
    <div className="bio-note">
      <div className="split-between">
        <span className="field-label">
          Syarat brief · {def.name}
          <span className="brief-progress">
            {checked.length}/{def.briefChecklist.length}
          </span>
        </span>
        {onInsertTemplate && (
          <button
            type="button"
            className="chip-btn"
            title={`Isi kerangka brief ${def.name} ke kolom di bawah`}
            onClick={() => onInsertTemplate(def.briefTemplate)}
          >
            Isi template
          </button>
        )}
      </div>
      <div className="brief-checks">
        {def.briefChecklist.map((item, index) => {
          const done = checked.includes(index);
          return (
            <button
              key={item}
              type="button"
              className="brief-check"
              aria-pressed={done}
              onClick={() => toggle(index)}
            >
              <span className="brief-check-box" aria-hidden="true">
                {done ? '✓' : ''}
              </span>
              {item}
            </button>
          );
        })}
      </div>
      <p className="tiny muted bio-text">{howToBrief}</p>
    </div>
  );
}
