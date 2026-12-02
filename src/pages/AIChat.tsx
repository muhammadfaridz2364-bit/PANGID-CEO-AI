import { useEffect, useState } from 'react';
import type { AgentId } from '../../shared/types';
import { AGENT_MAP } from '../../shared/agents';
import { useStore } from '../store';
import type { PageId } from '../nav';
import { AgentChat } from '../components/AgentChat';
import { Badge, CharacterPortrait, Panel, StatusDot, STATUS_META } from '../components/ui';

export default function AIChat({
  onNavigate,
  initialAgent,
}: {
  onNavigate: (page: PageId) => void;
  initialAgent?: AgentId | null;
}) {
  const { state } = useStore();
  const [agentId, setAgentId] = useState<AgentId>(initialAgent ?? 'nova');
  useEffect(() => {
    if (initialAgent) setAgentId(initialAgent);
  }, [initialAgent]);
  if (!state) return null;
  const agent = AGENT_MAP[agentId];

  return (
    <div className="chat-shell">
      <Panel flush className="scroll-y" title="Agents" subtitle="Pilih lawan bicara">
        <div className="chat-list">
          {state.agents.map((a) => (
            <button
              key={a.id}
              type="button"
              className={`roster-item ${agentId === a.id ? 'selected' : ''}`}
              onClick={() => setAgentId(a.id)}
            >
              <CharacterPortrait agentId={a.id} size={32} />
              <span className="roster-meta">
                <span className="roster-name">
                  {a.name}
                  <StatusDot status={a.status} />
                </span>
                <span className="roster-task">{a.role}</span>
              </span>
            </button>
          ))}
        </div>
      </Panel>

      <Panel flush className="chat-panel" style={{ minHeight: 0 }}>
        <AgentChat agentId={agentId} onNavigate={onNavigate} />
        <div style={{ padding: '0 14px 12px' }}>
          <div className="wrap-gap">
            <Badge tone="info">{agent.room.replace('_', ' ')}</Badge>
            <Badge tone="neutral">{STATUS_META[state.agents.find((a) => a.id === agentId)?.status ?? 'idle'].label}</Badge>
            <span className="tiny muted">
              Model: {state.agents.find((a) => a.id === agentId)?.model ?? '—'}
            </span>
          </div>
        </div>
      </Panel>
    </div>
  );
}
