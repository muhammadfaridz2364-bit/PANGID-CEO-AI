import { useEffect, useRef, useState } from 'react';
import { AGENT_MAP, ROOM_MAP, type AgentId } from '../shared/agents';
import { StoreProvider, useStore } from './store';
import { NAV, PAGE_SUBTITLE, PAGE_TITLE, type PageId } from './nav';
import { Badge, Btn, Logo, Icon, timeAgo } from './components/ui';
import { AgentPanel } from './components/AgentPanel';
import Dashboard from './pages/Dashboard';
import VirtualOffice from './pages/VirtualOffice';
import CommandCenter from './pages/CommandCenter';
import AIChat from './pages/AIChat';
import AgentsPage from './pages/Agents';
import TasksPage from './pages/Tasks';
import ArchivePage from './pages/Archive';
import ActivityLog from './pages/ActivityLog';
import MeetingRoom from './pages/MeetingRoom';
import AISettings from './pages/AISettings';
import SettingsPage from './pages/Settings';
import AgentProfile from './pages/AgentProfile';
import { api } from './api';
import { playChime, setAmbience } from './sound';

const OVERLAY_IDS = new Set<PageId>(NAV.map((n) => n.id).filter((id) => id !== 'office'));
const OVERLAY_STORAGE_KEY = 'pangid-overlay';

// Deep link: #/agent/nova (also accepts the plural form #/agents/nova).
const AGENT_ROUTE = /^#\/agents?\/([a-z0-9-]+)$/;

function agentFromHash(hash: string): AgentId | null {
  const id = hash.match(AGENT_ROUTE)?.[1];
  return id && id in AGENT_MAP ? (id as AgentId) : null;
}

function Shell() {
  const { state, error, refresh, lastSynced, toasts, dismissToast, pushToast } = useStore();
  const [profileAgent, setProfileAgent] = useState<AgentId | null>(() => agentFromHash(window.location.hash));
  const [overlay, setOverlay] = useState<PageId | null>(() => {
    if (agentFromHash(window.location.hash)) return null;
    const saved = localStorage.getItem(OVERLAY_STORAGE_KEY);
    return saved && OVERLAY_IDS.has(saved as PageId) ? (saved as PageId) : null;
  });
  const [agentPanel, setAgentPanel] = useState<AgentId | null>(null);
  const [showNotif, setShowNotif] = useState(false);
  const [chatAgent, setChatAgent] = useState<AgentId | null>(null);
  const [focusMode, setFocusMode] = useState(false);
  const lastNotifId = useRef<number>(0);

  // The world is the main view: remember which module overlay was open, not which page.
  useEffect(() => {
    if (overlay) localStorage.setItem(OVERLAY_STORAGE_KEY, overlay);
    else localStorage.removeItem(OVERLAY_STORAGE_KEY);
  }, [overlay]);

  useEffect(() => {
    if (state?.settings.theme) document.documentElement.dataset.theme = state.settings.theme;
  }, [state?.settings.theme]);

  useEffect(() => {
    const newest = state?.notifications[0];
    if (!newest) return;
    if (lastNotifId.current && newest.id > lastNotifId.current) {
      if (state?.settings.audio) {
        playChime(newest.kind === 'error' ? 'error' : newest.kind === 'success' ? 'success' : 'info');
      }
      pushToast(newest.title, newest.kind === 'error' ? 'error' : newest.kind === 'success' ? 'success' : 'info');
    }
    lastNotifId.current = newest.id;
  }, [state?.notifications, state?.settings.audio, pushToast]);

  // Ambience only starts after a real user gesture, never autoplays.
  useEffect(() => {
    if (!state?.settings.audio) {
      setAmbience(false);
      return;
    }
    let started = false;
    const start = () => {
      if (started) return;
      started = true;
      setAmbience(true);
    };
    window.addEventListener('pointerdown', start, { once: true });
    window.addEventListener('keydown', start, { once: true });
    return () => {
      window.removeEventListener('pointerdown', start);
      window.removeEventListener('keydown', start);
    };
  }, [state?.settings.audio]);

  const closeProfile = () => {
    setProfileAgent(null);
    if (window.location.hash) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    }
  };

  const openOverlay = (next: PageId) => {
    if (profileAgent) closeProfile();
    if (next === 'office' || !OVERLAY_IDS.has(next)) {
      setOverlay(null);
      return;
    }
    setOverlay(next);
    if (focusMode) setFocusMode(false);
    setShowNotif(false);
  };

  const closeOverlay = () => setOverlay(null);

  const openProfile = (id: AgentId) => {
    setAgentPanel(null);
    setOverlay(null);
    setProfileAgent(id);
    if (focusMode) setFocusMode(false);
    setShowNotif(false);
    const hash = `#/agent/${id}`;
    if (window.location.hash !== hash) {
      window.history.pushState(null, '', `${window.location.pathname}${window.location.search}${hash}`);
    }
  };

  const openChat = (id: AgentId) => {
    setChatAgent(id);
    openOverlay('chat');
  };

  // Keep the profile in sync with the URL so deep links and the back button work.
  useEffect(() => {
    const sync = () => {
      const id = agentFromHash(window.location.hash);
      setProfileAgent(id);
      if (id) {
        setOverlay(null);
        setAgentPanel(null);
      }
    };
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    return () => {
      window.removeEventListener('hashchange', sync);
      window.removeEventListener('popstate', sync);
    };
  }, []);

  useEffect(() => {
    if (!overlay && !profileAgent) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || agentPanel) return;
      if (profileAgent) {
        setProfileAgent(null);
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
      } else {
        setOverlay(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [overlay, profileAgent, agentPanel]);

  const activeProvider = state?.providers.find((p) => p.isActive);
  const unread = state?.notifications.filter((n) => !n.read).length ?? 0;
  const workingCount = state?.stats.workingAgents ?? 0;
  const openTasks = state ? state.tasks.filter((t) => t.status === 'pending' || t.status === 'working').length : 0;

  if (!state) {
    return (
      <div className="app-shell">
        <div style={{ padding: 32, display: 'grid', placeItems: 'center', flex: 1 }}>
          <div className="panel" style={{ maxWidth: 460, width: '100%' }}>
            <div className="panel-body" style={{ display: 'grid', gap: 12, textAlign: 'center' }}>
              <Logo />
              <h2 style={{ fontSize: 18 }}>Menghubungkan ke PANGID AI OFFICE…</h2>
              {error ? (
                <>
                  <p className="muted tiny">
                    Backend belum merespons. Jalankan <code>bun run dev</code> (Vite + server) atau{' '}
                    <code>bun run start</code>.
                  </p>
                  <p className="badge badge--danger" style={{ justifySelf: 'center' }}>
                    {error}
                  </p>
                  <Btn variant="primary" onClick={() => void refresh()}>
                    Coba lagi
                  </Btn>
                </>
              ) : (
                <p className="muted tiny">Memuat state perusahaan…</p>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const overlayContent = () => {
    switch (overlay) {
      case 'dashboard':
        return <Dashboard onNavigate={openOverlay} onSelectAgent={setAgentPanel} />;
      case 'command':
        return <CommandCenter onNavigate={openOverlay} />;
      case 'chat':
        return <AIChat onNavigate={openOverlay} initialAgent={chatAgent} />;
      case 'agents':
        return (
          <AgentsPage
            onSelectAgent={setAgentPanel}
            onOpenProfile={openProfile}
            onNavigate={openOverlay}
            onOpenChat={openChat}
          />
        );
      case 'tasks':
        return <TasksPage onNavigate={openOverlay} />;
      case 'archive':
        return <ArchivePage />;
      case 'activity':
        return <ActivityLog />;
      case 'meeting':
        return <MeetingRoom onSelectAgent={setAgentPanel} />;
      case 'ai-settings':
        return <AISettings />;
      case 'settings':
        return <SettingsPage />;
      default:
        return null;
    }
  };

  const navItems = NAV.filter((item) => item.id !== 'office');
  const counts: Partial<Record<PageId, number>> = { tasks: openTasks, office: workingCount };
  const profileDef = profileAgent ? AGENT_MAP[profileAgent] : null;
  const closeTop = () => (profileAgent ? closeProfile() : setOverlay(null));

  return (
    <div className={`app-shell app-shell--world ${focusMode ? 'app-shell--focus-world' : ''}`}>
      <VirtualOffice
        onNavigate={openOverlay}
        onSelectAgent={setAgentPanel}
        focusMode={focusMode}
        onToggleFocus={() => setFocusMode((v) => !v)}
        railHidden={overlay !== null || profileAgent !== null}
      />

      {!focusMode && (
        <nav className="world-dock" aria-label="Navigasi utama">
          <div className="dock-brand">
            <Logo compact />
          </div>
          <button
            type="button"
            className={`dock-item ${overlay === null ? 'active' : ''}`}
            onClick={closeOverlay}
            title="Virtual Office — tampilan utama"
            aria-label="Virtual Office"
          >
            <Icon name="office" size={17} />
            <span className="dock-tip">Virtual Office</span>
            {workingCount > 0 && <span className="dock-badge">{workingCount}</span>}
          </button>
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`dock-item ${overlay === item.id ? 'active' : ''}`}
              onClick={() => (overlay === item.id ? closeOverlay() : openOverlay(item.id))}
              title={item.hint}
              aria-label={item.label}
              aria-pressed={overlay === item.id}
            >
              <Icon name={item.icon} size={17} />
              <span className="dock-tip">{item.label}</span>
              {(counts[item.id] ?? 0) > 0 && <span className="dock-badge">{counts[item.id]}</span>}
            </button>
          ))}
          <div className="dock-foot">
            <button
              type="button"
              className="dock-item"
              onClick={() => openOverlay('ai-settings')}
              title={`${activeProvider?.label ?? 'AI'} · ${activeProvider?.status ?? 'belum terhubung'}`}
              aria-label="Status AI"
            >
              <span
                className="status-dot"
                style={{
                  background:
                    activeProvider?.status === 'connected' ? '#3ef2a4' : activeProvider?.hasKey ? '#ffd24a' : '#5b6a82',
                }}
              />
              <span className="dock-tip">
                {activeProvider?.label ?? 'AI'} ·{' '}
                {activeProvider?.status === 'connected'
                  ? 'connected'
                  : activeProvider?.hasKey
                    ? 'key tersimpan'
                    : 'belum terhubung'}
              </span>
            </button>
            <button
              type="button"
              className={`dock-item ${showNotif ? 'active' : ''}`}
              onClick={async () => {
                setShowNotif((v) => !v);
                if (!showNotif && unread > 0) {
                  await api.markNotificationsRead().catch(() => null);
                  void refresh();
                }
              }}
              aria-label="Notifikasi"
              title="Notifikasi"
            >
              <Icon name="bell" size={16} />
              {unread > 0 && <span className="dock-badge">{unread}</span>}
              <span className="dock-tip">Notifikasi</span>
            </button>
          </div>
        </nav>
      )}

      {(overlay || profileDef) && (
        <>
          <div className="overlay-scrim" onClick={closeTop} />
          <section
            className={`overlay ${overlay === 'chat' ? 'overlay--chat' : ''}`}
            role="dialog"
            aria-modal="true"
            aria-label={profileDef ? `Profil ${profileDef.name}` : overlay ? PAGE_TITLE[overlay] : ''}
          >
            <header className="overlay-head">
              <div className="overlay-title">
                <span className="overlay-kicker">{profileDef ? 'PANGID OS · AGENT PROFILE' : 'PANGID OS · MODULE'}</span>
                <h2>{profileDef ? profileDef.name : overlay ? PAGE_TITLE[overlay] : ''}</h2>
                <p>
                  {profileDef
                    ? `${profileDef.role} · ${ROOM_MAP[profileDef.room].name}`
                    : overlay
                      ? PAGE_SUBTITLE[overlay]
                      : ''}
                </p>
              </div>
              <button type="button" className="overlay-close" onClick={closeTop} aria-label="Tutup panel">
                <Icon name="close" size={16} />
              </button>
            </header>
            <div className="overlay-body">
              {profileAgent ? (
                <AgentProfile
                  key={profileAgent}
                  agentId={profileAgent}
                  onNavigate={openOverlay}
                  onOpenChat={openChat}
                  onOpenPanel={setAgentPanel}
                />
              ) : (
                overlayContent()
              )}
            </div>
          </section>
        </>
      )}

      {showNotif && (
        <div className="notif-panel">
          <div className="notif-head">
            <Icon name="bell" size={12} /> Notifikasi
            <span style={{ marginLeft: 'auto' }}>{state.notifications.length}</span>
          </div>
          <div style={{ maxHeight: 360, overflowY: 'auto' }}>
            {state.notifications.length === 0 && (
              <div className="notif-item">
                <p>Belum ada notifikasi.</p>
              </div>
            )}
            {state.notifications.map((n) => (
              <div key={n.id} className={`notif-item ${n.read ? '' : 'notif-item--unread'}`}>
                <div className="split-between">
                  <strong>{n.title}</strong>
                  <Badge tone={n.kind === 'error' ? 'danger' : n.kind === 'success' ? 'success' : 'info'}>{n.kind}</Badge>
                </div>
                <p>{n.body}</p>
                <time>{timeAgo(n.at)}</time>
              </div>
            ))}
          </div>
        </div>
      )}

      <AgentPanel
        agentId={agentPanel}
        onClose={() => setAgentPanel(null)}
        onNavigate={openOverlay}
        onOpenChat={openChat}
        onOpenProfile={openProfile}
      />

      {focusMode && (
        <button type="button" className="focus-exit" onClick={() => setFocusMode(false)} title="Tampilkan panel & navigasi">
          TAMPILKAN UI
        </button>
      )}

      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast--${t.kind}`} onClick={() => dismissToast(t.id)}>
            {t.message}
          </div>
        ))}
      </div>

      <button
        type="button"
        className="pa-fab"
        onClick={() => openChat('mika')}
        title="Asisten pribadi MIKA"
        aria-label="Buka asisten pribadi MIKA"
      >
        <Icon name="chat" size={18} />
        <span className="pa-fab__label">MIKA</span>
      </button>

      <span style={{ position: 'fixed', right: 12, bottom: 6, fontSize: 9, color: 'rgba(120,140,170,0.4)', zIndex: 20 }}>
        sync {lastSynced ?? '—'}
      </span>
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}
