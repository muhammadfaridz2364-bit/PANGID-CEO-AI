import { useCallback, useEffect, useRef, useState } from 'react';
import type { AgentRuntime, CameraPrefs, Settings } from '../../shared/types';
import { AGENT_MAP, type AgentId } from '../../shared/agents';
import { api } from '../api';
import { Modal } from '../components/ui';
import { playClick, playChime } from '../sound';
import { OfficeSim, clockString, phaseFor, phaseLabel, type DayPhase } from './engine';
import { ROOMS_GEO, TILE, roomAtTile } from './map';
import { Office3D, type TaskPinData } from './three/Office3D';

function realTimeMinutes(): number {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}

const STATUS_COLOR: Record<string, string> = {
  idle: '#5b6a82',
  working: '#3ef2a4',
  reviewing: '#38e8ff',
  thinking: '#ffd24a',
  talking: '#b479ff',
  resting: '#8bf0c6',
  completed: '#7c8cff',
  failed: '#ff5c6e',
};

const WORKSTATION_APPS: { page: string; label: string; desc: string; icon: string }[] = [
  { page: 'command', label: 'Command Center', desc: 'Beri perintah ke NOVA dan pantau delegasi', icon: 'command' },
  { page: 'chat', label: 'AI Chat', desc: 'Bicara langsung dengan agent', icon: 'chat' },
  { page: 'tasks', label: 'Task Management', desc: 'Kelola dan pantau semua tugas', icon: 'tasks' },
  { page: 'archive', label: 'Company Archive', desc: 'Semua deliverable dan laporan', icon: 'archive' },
  { page: 'agents', label: 'Agent Management', desc: 'Profil, model, dan status 10 agent', icon: 'agents' },
  { page: 'ai-settings', label: 'AI Settings', desc: 'Provider, API key, dan model', icon: 'ai' },
];

const DEFAULT_CAMERA: CameraPrefs = { rotation: 0, zoom: 1.5, follow: true, targetX: 704, targetY: 480 };

export interface OfficeCanvasProps {
  agents: AgentRuntime[];
  settings: Settings;
  selectedAgentId: AgentId | null;
  focusTarget?: { id: AgentId; nonce: number } | null;
  meetingParticipants: AgentId[];
  focusMode: boolean;
  onToggleFocus: () => void;
  onSelectAgent: (id: AgentId) => void;
  onNavigate: (page: string) => void;
  onToast: (message: string) => void;
}

export function OfficeCanvas({
  agents,
  settings,
  selectedAgentId,
  focusTarget,
  meetingParticipants,
  focusMode,
  onToggleFocus,
  onSelectAgent,
  onNavigate,
  onToast,
}: OfficeCanvasProps) {
  const simRef = useRef<OfficeSim | null>(null);
  const labelRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const containerRef = useRef<HTMLDivElement>(null);
  const propsRef = useRef({ agents, settings, selectedAgentId, onSelectAgent, onNavigate, onToast });
  propsRef.current = { agents, settings, selectedAgentId, onSelectAgent, onNavigate, onToast };
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const saveTimer = useRef<number | undefined>(undefined);
  const cameraInit = useRef(false);
  const posSaved = useRef({ x: 0, y: 0, at: 0 });

  const initialMinutes = realTimeMinutes();
  const [hud, setHud] = useState({
    clock: clockString(initialMinutes),
    phase: phaseLabel(phaseFor(initialMinutes)),
    room: 'CEO ROOM',
  });
  const [nearIds, setNearIds] = useState<Record<string, boolean>>({});
  const [hint, setHint] = useState<string | null>(null);
  const [talkHint, setTalkHint] = useState<string | null>(null);
  const [phase, setPhase] = useState<DayPhase>(phaseFor(initialMinutes));
  const [camera, setCamera] = useState<CameraPrefs>(() => ({ ...DEFAULT_CAMERA, ...(settings.camera ?? {}) }));
  const cameraRef = useRef<CameraPrefs>(camera);
  const [lowPerf, setLowPerf] = useState(false);
  const [workstation, setWorkstation] = useState(false);
  const [dragging, setDragging] = useState(false);
  /** Extra free-orbit angle (radians) from mouse drag, on top of the 90° steps. */
  const [orbit, setOrbit] = useState(0);
  const drag = useRef<{
    mode: 'pan' | 'orbit';
    x: number;
    y: number;
    tx: number;
    ty: number;
  } | null>(null);
  cameraRef.current = camera;

  const persistCamera = useCallback((next: CameraPrefs) => {
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      void api.saveSettings({ camera: next }).catch(() => undefined);
    }, 900);
  }, []);

  const commitCamera = useCallback(
    (next: CameraPrefs) => {
      setCamera(next);
      persistCamera(next);
    },
    [persistCamera],
  );

  useEffect(() => {
    if (cameraInit.current) return;
    cameraInit.current = true;
    if (settings.camera) setCamera({ ...DEFAULT_CAMERA, ...settings.camera });
  }, [settings.camera]);

  useEffect(() => {
    if (focusTarget && simRef.current) simRef.current.focusAgent(focusTarget.id);
  }, [focusTarget?.nonce, focusTarget?.id]);

  const meetingKey = meetingParticipants.join(',');

  useEffect(() => {
    const sim = simRef.current;
    if (!sim) return;
    sim.setMeeting(meetingKey ? (meetingKey.split(',') as AgentId[]) : null);
  }, [meetingKey]);

  useEffect(() => {
    if (!simRef.current) simRef.current = new OfficeSim();
    const sim = simRef.current;
    (window as unknown as { __pangidSim?: OfficeSim }).__pangidSim = sim;
    const savedPos = settingsRef.current.ceoPos;
    if (savedPos) sim.setCeoPosition(savedPos.x, savedPos.y);

    let raf = 0;
    let last = performance.now();
    let hudTick = 0;

    const render = (now: number) => {
      const dt = now - last;
      last = now;
      const p = propsRef.current;
      sim.setStatuses(p.agents);
      sim.paused = p.settings.paused;
      sim.speed = p.settings.simulationSpeed;
      sim.update(dt);
      sim.checkPendingTrigger();

      for (const ev of sim.consumeEvents()) {
        if (ev.type === 'agent') p.onSelectAgent(ev.agentId);
        else if (ev.type === 'page') {
          if (ev.page === 'workstation') setWorkstation(true);
          else p.onNavigate(ev.page);
        } else if (ev.type === 'toast') p.onToast(ev.message);
      }

      hudTick += dt;
      if (hudTick > 400) {
        hudTick = 0;
        const roomId = roomAtTile(Math.floor(sim.ceo.x / TILE), Math.floor(sim.ceo.y / TILE));
        const roomName = roomId ? (ROOMS_GEO.find((r) => r.id === roomId)?.name ?? 'CORRIDOR') : 'CORRIDOR';
        // Jam kantor mengikuti waktu lokal perangkat, bukan jam simulasi karakter.
        const minutes = realTimeMinutes();
        setHud({ clock: clockString(minutes), phase: phaseLabel(phaseFor(minutes)), room: roomName });
        setPhase(phaseFor(minutes));

        const near: Record<string, boolean> = {};
        for (const a of p.agents) {
          const c = sim.agents[a.id];
          if (c) near[a.id] = Math.hypot(c.x - sim.ceo.x, c.y - sim.ceo.y) < 118;
        }
        setNearIds(near);

        if (sim.nearestAgentId) {
          const def = AGENT_MAP[sim.nearestAgentId];
          setTalkHint(def ? `E — Bicara dengan ${def.name}` : null);
          setHint(null);
        } else {
          setTalkHint(null);
          const f = sim.nearest?.furniture;
          if (!f) setHint(null);
          else if (f.label) setHint(`E — ${f.label}`);
          else if (f.interaction?.page === 'workstation') setHint('E — CEO Workstation');
          else if (f.interaction?.page === 'command') setHint('E — Command Center');
          else if (f.interaction?.agentId) setHint(`E — ${f.interaction.agentId.toUpperCase()}`);
          else setHint('E — Interaksi');
        }

        // Persist CEO world position (throttled).
        const moved = Math.hypot(sim.ceo.x - posSaved.current.x, sim.ceo.y - posSaved.current.y);
        if (now - posSaved.current.at > 6000 && moved > 4) {
          posSaved.current = { x: sim.ceo.x, y: sim.ceo.y, at: now };
          void api.saveSettings({ ceoPos: { x: sim.ceo.x, y: sim.ceo.y } }).catch(() => undefined);
        }
      }

      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);

    const typingTarget = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      return !!t && ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (typingTarget(e)) return;
      const key = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(key)) {
        sim.setKey(key, true);
        e.preventDefault();
      }
      if (key === 'e') {
        if (sim.nearestAgentId) {
          playClick();
          propsRef.current.onSelectAgent(sim.nearestAgentId);
        } else {
          sim.interactNearest();
          playClick();
        }
        e.preventDefault();
      }
      if (key === 'f') {
        const cam = cameraRef.current;
        commitCamera({ ...cam, follow: !cam.follow, targetX: sim.ceo.x, targetY: sim.ceo.y });
      }
      if (key === '[' || key === ']') {
        const cam = cameraRef.current;
        commitCamera({ ...cam, rotation: (cam.rotation + (key === ']' ? 1 : -1) + 4) % 4 });
      }
    };
    const onKeyUp = (e: KeyboardEvent) => sim.setKey(e.key.toLowerCase(), false);
    const onBlur = () => sim.clearKeys();
    const onReset = () => {
      sim.reset();
      setCamera({ ...DEFAULT_CAMERA });
      persistCamera({ ...DEFAULT_CAMERA });
    };
    const onResetCamera = () => commitCamera({ ...DEFAULT_CAMERA, follow: true, targetX: sim.ceo.x, targetY: sim.ceo.y });

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    window.addEventListener('pangid:reset-sim', onReset);
    window.addEventListener('pangid:reset-camera', onResetCamera);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('pangid:reset-sim', onReset);
      window.removeEventListener('pangid:reset-camera', onResetCamera);
    };
  }, [commitCamera, persistCamera]);

  // wheel zoom (non-passive)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setCamera((prev) => {
        const zoom = Math.max(0.9, Math.min(2.8, Number((prev.zoom - e.deltaY * 0.0016).toFixed(3))));
        const next = { ...prev, zoom };
        persistCamera(next);
        return next;
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [persistCamera]);

  const az = Math.PI / 4 + camera.rotation * (Math.PI / 2) + orbit;
  const holdMove = (key: string, pressed: boolean) => () => simRef.current?.setKey(key, pressed);

  const onPointerDown = (e: React.PointerEvent) => {
    // Right-drag orbits the camera, middle-drag / shift+left pans it.
    const orbitButton = e.button === 2;
    const panButton = e.button === 1 || (e.button === 0 && e.shiftKey);
    if (!orbitButton && !panButton) return;
    e.preventDefault();
    drag.current = {
      mode: orbitButton ? 'orbit' : 'pan',
      x: e.clientX,
      y: e.clientY,
      tx: camera.targetX,
      ty: camera.targetY,
    };
    setDragging(true);
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      /* pointer already released (e.g. synthetic event) */
    }
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (d.mode === 'orbit') {
      const dx = e.clientX - d.x;
      d.x = e.clientX;
      d.y = e.clientY;
      setOrbit((prev) => prev - dx * 0.0075);
      return;
    }
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    const cos = Math.cos(az);
    const sin = Math.sin(az);
    const s = 1 / camera.zoom;
    commitCamera({
      ...camera,
      follow: false,
      targetX: d.tx - (dx * cos - dy * sin) * s,
      targetY: d.ty - (dx * sin + dy * cos) * s,
    });
  };
  const endDrag = () => {
    drag.current = null;
    setDragging(false);
  };

  const taskPins: Record<string, TaskPinData> = {};
  for (const a of agents) {
    if (a.currentTaskId && (a.status === 'working' || a.status === 'reviewing')) {
      taskPins[a.id] = { status: a.status, title: a.currentTaskTitle ?? 'Tugas' };
    }
  }

  return (
    <div className="office-wrap">
      <div
        className={`office-canvas office-canvas--3d ${dragging ? 'is-dragging' : ''}`}
        ref={containerRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerLeave={endDrag}
        onContextMenu={(e) => e.preventDefault()}
      >
        <Office3D
          simRef={simRef}
          agents={agents}
          selectedAgentId={selectedAgentId}
          phase={phase}
          rotation={az}
          zoom={camera.zoom}
          follow={camera.follow}
          target={{ x: camera.targetX, z: camera.targetY }}
          quality={settings.quality ?? 'auto'}
          ceoOutfit={settings.ceoOutfit ?? 'polo'}
          taskPins={taskPins}
          meetingParticipants={meetingParticipants}
          onSelectAgent={onSelectAgent}
          onPerf={setLowPerf}
          labelRefs={labelRefs}
        />

        <div className={`o3d-layer ${settings.showLabels ? '' : 'o3d-layer--hidden'}`}>
          {ROOMS_GEO.map((r) => (
            <div
              key={r.id}
              className="o3d-room"
              ref={(el) => {
                labelRefs.current[`room-${r.id}`] = el;
              }}
            >
              {r.name}
            </div>
          ))}

          {agents.map((a) => {
            const def = AGENT_MAP[a.id];
            const color = def?.color ?? '#38e8ff';
            const selected = selectedAgentId === a.id;
            const working = a.status === 'working' || a.status === 'reviewing';
            const bubble = a.message && (nearIds[a.id] || selected || working);
            return (
              <div
                key={a.id}
                className="o3d-label"
                ref={(el) => {
                  labelRefs.current[a.id] = el;
                }}
              >
                {bubble && (
                  <div className="o3d-bubble" style={{ borderColor: `${color}66` }}>
                    {a.message}
                  </div>
                )}
                <div
                  className={`o3d-name ${selected ? 'is-selected' : ''}`}
                  style={selected ? { borderColor: color, color } : undefined}
                >
                  <span className="o3d-dot" style={{ background: STATUS_COLOR[a.status] ?? '#5b6a82' }} />
                  <span className="o3d-name-text">{a.name}</span>
                  {working && (
                    <span className="o3d-progress">
                      <i style={{ width: `${Math.max(4, a.progress)}%`, background: color }} />
                    </span>
                  )}
                </div>
                {working && a.currentTaskTitle && (
                  <div className="o3d-task" style={{ borderColor: `${color}55` }}>
                    {a.currentTaskTitle.length > 34 ? `${a.currentTaskTitle.slice(0, 33)}…` : a.currentTaskTitle}
                  </div>
                )}
              </div>
            );
          })}

          <div
            className="o3d-label o3d-label--ceo"
            ref={(el) => {
              labelRefs.current.ceo = el;
            }}
          >
            <div className="o3d-name">PANGID · CEO</div>
          </div>

          <div
            className="o3d-hint"
            style={{ opacity: hint ? 1 : 0 }}
            ref={(el) => {
              labelRefs.current.hint = el;
            }}
          >
            {hint ?? ''}
          </div>
          <div
            className="o3d-hint o3d-hint--talk"
            style={{ opacity: talkHint ? 1 : 0 }}
            ref={(el) => {
              labelRefs.current.talk = el;
            }}
          >
            {talkHint ?? ''}
          </div>
        </div>

        <div className="office-hud office-hud--tl">
          <div className="hud-chip">
            <span className="hud-dot" />
            {hud.phase} · {hud.clock}
          </div>
          <div className="hud-chip hud-chip--room">{hud.room}</div>
          {meetingParticipants.length > 0 && (
            <div className="hud-chip hud-chip--meeting">RAPAT · {meetingParticipants.length} AGENT</div>
          )}
          {lowPerf && <div className="hud-chip hud-chip--perf">PERFORMANCE MODE</div>}
        </div>

        <div className="office-hud office-hud--tr">
          <button type="button" className="hud-btn" onClick={() => onNavigate('settings')} title="Simulation settings">
            {settings.paused ? '⏸ Paused' : '▶ Running'}
          </button>
          <span className="hud-speed">{settings.simulationSpeed}x</span>
        </div>

        <div className="o3d-cam">
          <button type="button" title="Putar kamera kiri" onClick={() => commitCamera({ ...camera, rotation: (camera.rotation + 3) % 4 })}>
            ↺
          </button>
          <button type="button" title="Putar kamera kanan" onClick={() => commitCamera({ ...camera, rotation: (camera.rotation + 1) % 4 })}>
            ↻
          </button>
          <button
            type="button"
            title="Perbesar"
            onClick={() => commitCamera({ ...camera, zoom: Math.min(2.8, Number((camera.zoom + 0.25).toFixed(2))) })}
          >
            +
          </button>
          <button
            type="button"
            title="Perkecil"
            onClick={() => commitCamera({ ...camera, zoom: Math.max(0.9, Number((camera.zoom - 0.25).toFixed(2))) })}
          >
            −
          </button>
          <button
            type="button"
            className={`wide ${camera.follow ? 'is-on' : ''}`}
            title="Kamera mengikuti PANGID (F)"
            onClick={() => commitCamera({ ...camera, follow: !camera.follow, targetX: simRef.current?.ceo.x ?? camera.targetX, targetY: simRef.current?.ceo.y ?? camera.targetY })}
          >
            {camera.follow ? 'FOLLOW' : 'FREE'}
          </button>
          <button
            type="button"
            className="wide"
            title="Reset kamera"
            onClick={() => {
              setOrbit(0);
              commitCamera({
                ...DEFAULT_CAMERA,
                targetX: simRef.current?.ceo.x ?? DEFAULT_CAMERA.targetX,
                targetY: simRef.current?.ceo.y ?? DEFAULT_CAMERA.targetY,
              });
            }}
          >
            RESET
          </button>
          <button type="button" className={`wide ${focusMode ? 'is-on' : ''}`} title="Mode fokus dunia" onClick={onToggleFocus}>
            {focusMode ? 'EXIT' : 'FOKUS'}
          </button>
        </div>

        <div className="office-hud office-hud--bl">
          <div className="hud-keys">
            <kbd>W</kbd>
            <kbd>A</kbd>
            <kbd>S</kbd>
            <kbd>D</kbd> jalan · <kbd>Shift</kbd> lari · <kbd>E</kbd> interaksi/bicara · <kbd>F</kbd> follow ·{' '}
            <kbd>[</kbd><kbd>]</kbd> putar · scroll zoom · drag kanan = orbit · shift-drag = pan · klik = jalan
          </div>
        </div>

        <div className="office-dpad">
          <button type="button" aria-label="Move up" onPointerDown={holdMove('w', true)} onPointerUp={holdMove('w', false)} onPointerLeave={holdMove('w', false)}>
            ▲
          </button>
          <div>
            <button type="button" aria-label="Move left" onPointerDown={holdMove('a', true)} onPointerUp={holdMove('a', false)} onPointerLeave={holdMove('a', false)}>
              ◀
            </button>
            <button type="button" aria-label="Move down" onPointerDown={holdMove('s', true)} onPointerUp={holdMove('s', false)} onPointerLeave={holdMove('s', false)}>
              ▼
            </button>
            <button type="button" aria-label="Move right" onPointerDown={holdMove('d', true)} onPointerUp={holdMove('d', false)} onPointerLeave={holdMove('d', false)}>
              ▶
            </button>
          </div>
        </div>
      </div>

      {workstation && (
        <Modal open onClose={() => setWorkstation(false)} title="CEO WORKSTATION" wide>
          <div className="workstation">
            <div className="workstation-head">
              <div>
                <h2>PANGID · Command Deck</h2>
                <p className="tiny muted">
                  Workstation pribadi CEO. Semua aplikasi di bawah terhubung ke sistem yang sama dengan dunia 3D.
                </p>
              </div>
              <button
                type="button"
                className="chip-btn"
                onClick={() => {
                  setWorkstation(false);
                  onToast('Workstation ditutup.');
                }}
              >
                Tutup
              </button>
            </div>
            <div className="workstation-grid">
              {WORKSTATION_APPS.map((app) => (
                <button
                  key={app.page}
                  type="button"
                  className="workstation-tile"
                  onClick={() => {
                    playClick();
                    setWorkstation(false);
                    onNavigate(app.page);
                  }}
                >
                  <span className="workstation-icon">{app.label.slice(0, 2).toUpperCase()}</span>
                  <strong>{app.label}</strong>
                  <span className="tiny muted">{app.desc}</span>
                </button>
              ))}
            </div>
            <div className="workstation-foot">
              <span className="tiny muted">
                Status AI: {agents.filter((a) => a.aiReady).length}/10 agent siap · Meeting room aktif:{' '}
                {meetingParticipants.length ? `${meetingParticipants.length} peserta` : 'tidak ada'}
              </span>
              <button
                type="button"
                className="chip-btn"
                onClick={() => {
                  playChime('success');
                }}
              >
                Test audio
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
