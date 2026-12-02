import type { AgentId } from '../../shared/agents';
import { AGENT_MAP, CEO_BIO_DEFAULT, ROOM_MAP } from '../../shared/agents';
import { useStore } from '../store';
import type { PageId } from '../nav';
import { Badge, Btn, CharacterPortrait, Panel, StatusDot, STATUS_META } from '../components/ui';

export default function AgentsPage({
  onSelectAgent,
  onOpenProfile,
  onNavigate,
  onOpenChat,
}: {
  onSelectAgent: (id: AgentId) => void;
  onOpenProfile: (id: AgentId) => void;
  onNavigate: (page: PageId) => void;
  onOpenChat: (id: AgentId) => void;
}) {
  const { state } = useStore();
  if (!state) return null;

  return (
    <div className="stack">
      <Panel title="Profil CEO" subtitle="PANGID · CEO & Founder" actions={<Btn className="btn--sm" onClick={() => onNavigate('settings')}>Edit bio</Btn>}>
        <div className="split" style={{ alignItems: 'flex-start', gap: 14 }}>
          <CharacterPortrait isCeo size={72} outfit={state.settings.ceoOutfit ?? 'polo'} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <strong style={{ fontSize: 15, letterSpacing: '0.04em' }}>PANGID</strong>
            <div className="tiny muted" style={{ marginBottom: 8 }}>
              CEO & FOUNDER · PANGID CORPORATION
            </div>
            <p className="tiny bio-text">{state.settings.ceoBio?.trim() || CEO_BIO_DEFAULT}</p>
          </div>
        </div>
      </Panel>

      <Panel title="Struktur Organisasi" subtitle="PANGID memimpin, NOVA mengoordinasikan eksekusi">
        <div className="org">
          <div className="org-node org-node--ceo">
            <strong>PANGID</strong>
            <span>CEO & FOUNDER</span>
          </div>
          <div className="org-line" />
          <div className="org-node org-node--nova">
            <strong>NOVA</strong>
            <span>AI OPERATIONS MANAGER</span>
          </div>
          <div className="org-line" />
          <div className="org-leaves">
            {state.agents
              .filter((a) => a.id !== 'nova')
              .map((a) => (
                <button key={a.id} type="button" className="org-leaf" onClick={() => onSelectAgent(a.id)}>
                  <span style={{ color: AGENT_MAP[a.id].color, fontWeight: 600 }}>{a.name}</span>
                  <span>{a.shortRole}</span>
                </button>
              ))}
          </div>
        </div>
        <p className="tiny muted" style={{ marginTop: 12 }}>
          NOVA tidak memiliki otoritas menggantikan PANGID. Seluruh delegasi tetap berada di bawah kepemimpinan CEO.
        </p>
      </Panel>

      <div className="agent-grid">
        {state.agents.map((a) => {
          const def = AGENT_MAP[a.id];
          return (
            <article key={a.id} className="agent-card" style={{ ['--agent-accent' as string]: def.color }}>
              <div className="agent-card-top">
                <CharacterPortrait agentId={a.id} size={62} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="agent-name" style={{ color: def.color }}>
                    {a.name}
                    <StatusDot status={a.status} />
                  </div>
                  <div className="agent-role">{def.role}</div>
                  <div className="tiny muted" style={{ marginTop: 3 }}>
                    {ROOM_MAP[def.room].name}
                  </div>
                </div>
                <Badge tone={a.aiReady ? 'success' : 'danger'}>{a.aiReady ? 'AI' : 'no key'}</Badge>
              </div>

              <p className="agent-tagline">{def.tagline}</p>
              <p className="tiny muted bio-text" style={{ marginTop: 6 }}>
                {a.bio}
              </p>

              <div className="chips">
                {def.expertise.slice(0, 4).map((e) => (
                  <span key={e} className="chip">
                    {e}
                  </span>
                ))}
                {def.expertise.length > 4 && <span className="chip">+{def.expertise.length - 4}</span>}
              </div>

              <div className="stack-sm">
                <div className="split-between tiny muted">
                  <span>{STATUS_META[a.status].label}</span>
                  <span className="mono">{a.progress}%</span>
                </div>
                <div className="progress">
                  <i style={{ width: `${a.progress}%`, background: def.color }} />
                </div>
                <span className="tiny muted clamp-2">{a.message}</span>
              </div>

              <div className="agent-foot">
                <div className="agent-mini-stats">
                  <span>{a.completed} done</span>
                  <span>{a.failed} fail</span>
                  <span>{a.model ?? '—'}</span>
                </div>
                <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
                  <Btn className="btn--sm" onClick={() => onOpenProfile(a.id)} title="Halaman profil lengkap">
                    Profil
                  </Btn>
                  <Btn className="btn--sm" variant="soft" onClick={() => onSelectAgent(a.id)}>
                    Panel
                  </Btn>
                  <Btn className="btn--sm" variant="soft" onClick={() => onOpenChat(a.id)}>
                    Chat
                  </Btn>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
