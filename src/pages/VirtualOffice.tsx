import { useState } from 'react';
import type { AgentId } from '../../shared/agents';
import { AGENT_MAP, CEO_BIO_DEFAULT, ROOMS } from '../../shared/agents';
import { useStore } from '../store';
import type { PageId } from '../nav';
import { OfficeCanvas } from '../game/OfficeCanvas';
import { Badge, Btn, CharacterPortrait, StatusDot, STATUS_META } from '../components/ui';

export default function VirtualOffice({
  onNavigate,
  onSelectAgent,
  focusMode,
  onToggleFocus,
  railHidden = false,
}: {
  onNavigate: (page: PageId) => void;
  onSelectAgent: (id: AgentId) => void;
  focusMode: boolean;
  onToggleFocus: () => void;
  railHidden?: boolean;
}) {
  const { state, pushToast } = useStore();
  const [selected, setSelected] = useState<AgentId | null>(null);
  const [focus, setFocus] = useState<{ id: AgentId; nonce: number } | null>(null);
  if (!state) return null;

  const agents = state.agents;
  const working = agents.filter((a) => a.status === 'working' || a.status === 'reviewing');
  const idle = agents.filter((a) => a.status === 'idle');

  const runningMeeting = state.meetings.find((m) => m.status === 'running');
  const ceoBio = state.settings.ceoBio?.trim() || CEO_BIO_DEFAULT;

  return (
    <div
      className={`office-layout ${focusMode ? 'office-layout--focus' : ''} ${
        railHidden || focusMode ? 'office-layout--overlay' : ''
      }`}
    >
      <OfficeCanvas
        agents={agents}
        settings={state.settings}
        selectedAgentId={selected}
        focusTarget={focus}
        meetingParticipants={runningMeeting?.participants ?? []}
        focusMode={focusMode}
        onToggleFocus={onToggleFocus}
        onSelectAgent={(id) => {
          setSelected(id);
          onSelectAgent(id);
        }}
        onNavigate={(page) => onNavigate(page as PageId)}
        onToast={(message) => pushToast(message, 'info')}
      />

      <aside className="office-rail">
        <div className="office-rail-head">
          <div className="rail-ceo">
            <CharacterPortrait isCeo size={30} outfit={state.settings.ceoOutfit ?? 'polo'} />
            <div>
              <strong>PANGID</strong>
              <span>CEO &amp; FOUNDER</span>
            </div>
            <span className="rail-working">
              <b>{working.length}</b> working
            </span>
          </div>
          <p className="rail-ceo-bio tiny muted clamp-2" title={ceoBio}>
            {ceoBio}
          </p>
          <h3>Office Roster</h3>
          <p>{working.length} bekerja · {idle.length} idle · {state.stats.pendingTasks} task aktif</p>
        </div>
        <div className="office-rail-scroll">
          {agents.map((a) => {
            const def = AGENT_MAP[a.id];
            return (
              <button
                key={a.id}
                type="button"
                className={`roster-item ${selected === a.id ? 'selected' : ''}`}
                onClick={() => {
                  setSelected(a.id);
                  setFocus({ id: a.id, nonce: Date.now() });
                  onSelectAgent(a.id);
                }}
              >
                <CharacterPortrait agentId={a.id} size={34} />
                <span className="roster-meta">
                  <span className="roster-name">
                    {a.name}
                    <StatusDot status={a.status} />
                    <span className="mono" style={{ fontSize: 9, marginLeft: 'auto', color: def.color }}>
                      {STATUS_META[a.status].label}
                    </span>
                  </span>
                  <span className="roster-task">{a.message}</span>
                </span>
              </button>
            );
          })}
        </div>
        <div className="office-tip">
          <div className="split-between" style={{ marginBottom: 6 }}>
            <strong style={{ fontSize: 11, letterSpacing: '0.08em' }}>ROOMS</strong>
            <Badge tone="neutral">{ROOMS.length}</Badge>
          </div>
          <div className="chips" style={{ marginBottom: 8 }}>
            {ROOMS.map((r) => (
              <span key={r.id} className="chip" title={r.label}>
                {r.name}
              </span>
            ))}
          </div>
          <div className="wrap-gap">
            <Btn className="btn--sm" onClick={() => onNavigate('dashboard')}>
              Dashboard
            </Btn>
            <Btn className="btn--sm" onClick={() => onNavigate('command')}>
              Command Center
            </Btn>
            <Btn className="btn--sm" onClick={() => onNavigate('meeting')}>
              Meeting Room
            </Btn>
          </div>
          <p style={{ marginTop: 8 }}>
            Klik agent untuk membuka panel, atau dekatkan PANGID ke meja agent lalu tekan <kbd>E</kbd>.
          </p>
        </div>
      </aside>
    </div>
  );
}
