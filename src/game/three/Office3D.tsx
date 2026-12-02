import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { AGENTS, type AgentId } from '../../../shared/agents';
import type { AgentRuntime } from '../../../shared/types';
import type { DayPhase, OfficeSim } from '../engine';
import { MAP, ROOMS_GEO, TILE } from '../map';
import { buildStaticScene, WORLD_H, WORLD_W } from './buildScene';
import { Character3D } from './Character3D';

export interface TaskPinData {
  status: string;
  title: string;
}

export interface Office3DProps {
  simRef: React.MutableRefObject<OfficeSim | null>;
  agents: AgentRuntime[];
  selectedAgentId: AgentId | null;
  phase: DayPhase;
  rotation: number;
  zoom: number;
  follow: boolean;
  target: { x: number; z: number };
  quality: 'auto' | 'high' | 'low';
  ceoOutfit: 'polo' | 'hoodie';
  taskPins: Record<string, TaskPinData>;
  meetingParticipants: AgentId[];
  onSelectAgent: (id: AgentId) => void;
  onPerf?: (low: boolean) => void;
  labelRefs: React.MutableRefObject<Record<string, HTMLDivElement | null>>;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

const LIGHT: Record<DayPhase, { amb: number; ambColor: string; dir: number; dirColor: string }> = {
  morning: { amb: 1.4, ambColor: '#d5e6ff', dir: 2.5, dirColor: '#ffe6c6' },
  afternoon: { amb: 1.55, ambColor: '#e6f0ff', dir: 2.8, dirColor: '#ffffff' },
  evening: { amb: 1.1, ambColor: '#a3b8ff', dir: 1.7, dirColor: '#ffb184' },
  night: { amb: 0.85, ambColor: '#6d88c8', dir: 1.05, dirColor: '#8fb4f0' },
};

function Lights({ phase, shadows }: { phase: DayPhase; shadows: boolean }) {
  const conf = LIGHT[phase];
  return (
    <>
      <ambientLight intensity={conf.amb} color={conf.ambColor} />
      <hemisphereLight args={[conf.ambColor, '#121a26', 1.1]} />
      <directionalLight
        position={[1340, 1650, 880]}
        intensity={conf.dir}
        color={conf.dirColor}
        castShadow={shadows}
        shadow-mapSize-width={1536}
        shadow-mapSize-height={1536}
        shadow-camera-left={-1100}
        shadow-camera-right={1100}
        shadow-camera-top={1100}
        shadow-camera-bottom={-1100}
        shadow-camera-near={200}
        shadow-camera-far={3600}
        shadow-bias={-0.0006}
        shadow-normalBias={0.5}
      />
      <directionalLight position={[-900, 900, -600]} intensity={0.65} color="#8fb6ff" />
      <pointLight position={[260, 220, 240]} intensity={220} distance={760} decay={1.6} color="#38e8ff" />
      <pointLight position={[1080, 220, 220]} intensity={190} distance={720} decay={1.6} color="#8f7bff" />
      <pointLight position={[700, 200, 760]} intensity={130} distance={520} decay={1.7} color="#ff7ac8" />
    </>
  );
}

function StaticWorld({ onPick }: { onPick: (x: number, z: number) => void }) {
  const scene = useMemo(() => buildStaticScene(), []);
  useEffect(
    () => () => {
      scene.solid.dispose();
      scene.glow.dispose();
    },
    [scene],
  );
  return (
    <>
      <mesh geometry={scene.solid} receiveShadow onClick={(e) => {
        if (e.button !== 0) return;
        e.stopPropagation();
        onPick(e.point.x, e.point.z);
      }}>
        <meshStandardMaterial vertexColors roughness={0.68} metalness={0.24} />
      </mesh>
      <mesh geometry={scene.glow} raycast={() => null}>
        <meshBasicMaterial vertexColors toneMapped={false} />
      </mesh>
    </>
  );
}

function CameraRig({
  simRef,
  azimuth,
  zoom,
  follow,
  target,
}: {
  simRef: React.MutableRefObject<OfficeSim | null>;
  azimuth: number;
  zoom: number;
  follow: boolean;
  target: { x: number; z: number };
}) {
  const { camera, size } = useThree();
  const current = useRef(new THREE.Vector3(target.x, 0, target.z));
  const desired = useRef(new THREE.Vector3());

  // Place the camera once on mount too: a backgrounded tab never runs rAF, and
  // without this the first (and only) frame render is an empty void.
  useLayoutEffect(() => {
    const sim = simRef.current;
    const cx = follow && sim ? sim.ceo.x : target.x;
    const cz = follow && sim ? sim.ceo.y : target.z;
    current.current.set(cx, 0, cz);
    const dist = 1500;
    const elevation = 0.74;
    camera.position.set(
      cx + Math.sin(azimuth) * Math.cos(elevation) * dist,
      Math.sin(elevation) * dist,
      cz + Math.cos(azimuth) * Math.cos(elevation) * dist,
    );
    camera.lookAt(current.current);
    const ortho = camera as THREE.OrthographicCamera;
    if (ortho.isOrthographicCamera) {
      ortho.zoom = zoom;
      ortho.updateProjectionMatrix();
    }
  }, [azimuth, zoom, camera, follow, target.x, target.z, simRef]);

  useFrame((_, dt) => {
    const sim = simRef.current;
    if (follow && sim) desired.current.set(sim.ceo.x, 0, sim.ceo.y);
    else desired.current.set(target.x, 0, target.z);

    const k = 1 - Math.pow(follow ? 0.0025 : 0.0004, Math.min(dt, 0.12));
    current.current.lerp(desired.current, k);

    // Keep free-camera panning inside the diorama, but never clamp the follow
    // camera away from the CEO — that used to push the player off screen.
    if (!follow) {
      const viewW = size.width / zoom;
      const viewH = size.height / zoom;
      if (viewW < WORLD_W) current.current.x = clamp(current.current.x, viewW / 2 - 30, WORLD_W - viewW / 2 + 30);
      else current.current.x = WORLD_W / 2;
      if (viewH < WORLD_H) current.current.z = clamp(current.current.z, viewH / 2 - 30, WORLD_H - viewH / 2 + 30);
      else current.current.z = WORLD_H / 2;
    } else {
      current.current.x = clamp(current.current.x, 0, WORLD_W);
      current.current.z = clamp(current.current.z, 0, WORLD_H);
    }

    const dist = 1500;
    const elevation = 0.74;
    camera.position.set(
      current.current.x + Math.sin(azimuth) * Math.cos(elevation) * dist,
      Math.sin(elevation) * dist,
      current.current.z + Math.cos(azimuth) * Math.cos(elevation) * dist,
    );
    camera.lookAt(current.current);

    const ortho = camera as THREE.OrthographicCamera;
    if (ortho.isOrthographicCamera && Math.abs(ortho.zoom - zoom) > 0.001) {
      ortho.zoom = zoom;
      ortho.updateProjectionMatrix();
    }
  });
  return null;
}

function TaskPin({
  simRef,
  id,
  status,
}: {
  simRef: React.MutableRefObject<OfficeSim | null>;
  id: AgentId;
  status: string;
}) {
  const group = useRef<THREE.Group>(null);
  const color = status === 'reviewing' ? '#b479ff' : status === 'pending' ? '#ffd24a' : '#38e8ff';

  useFrame((state) => {
    const sim = simRef.current;
    const agent = sim?.agents[id];
    if (!agent || !group.current) return;
    group.current.position.set(agent.x, 46 + Math.sin(state.clock.elapsedTime * 2.2) * 1.4, agent.y);
    group.current.rotation.y += 0.02;
  });

  return (
    <group ref={group}>
      <mesh rotation={[Math.PI, 0, 0]} position={[0, -2, 0]} raycast={() => null}>
        <coneGeometry args={[2.2, 4, 8]} />
        <meshBasicMaterial color={color} toneMapped={false} />
      </mesh>
      <mesh position={[0, 2.2, 0]} raycast={() => null}>
        <sphereGeometry args={[2, 12, 8]} />
        <meshBasicMaterial color={color} toneMapped={false} />
      </mesh>
    </group>
  );
}

function MeetingBeacon({ visible }: { visible: boolean }) {
  const group = useRef<THREE.Group>(null);
  const table = MAP.furniture.find((f) => f.type === 'meetingTable');
  const x = table ? (table.x + table.w / 2) * TILE : 78 * TILE;
  const z = table ? (table.y + table.h / 2) * TILE : 9 * TILE;

  useFrame((state) => {
    if (!group.current) return;
    group.current.rotation.y = state.clock.elapsedTime * 0.5;
    group.current.position.y = 38 + Math.sin(state.clock.elapsedTime * 1.4) * 1.2;
  });

  if (!visible) return null;
  return (
    <group ref={group} position={[x, 38, z]}>
      <mesh rotation={[Math.PI / 2, 0, 0]} raycast={() => null}>
        <torusGeometry args={[9, 0.7, 8, 32]} />
        <meshBasicMaterial color="#b479ff" toneMapped={false} />
      </mesh>
      <mesh raycast={() => null}>
        <sphereGeometry args={[2.4, 12, 10]} />
        <meshBasicMaterial color="#e6d9ff" toneMapped={false} />
      </mesh>
    </group>
  );
}

function PerfGovernor({ mode, onLow }: { mode: 'auto' | 'high' | 'low'; onLow: (low: boolean) => void }) {
  const frames = useRef(0);
  const start = useRef(0);
  const last = useRef(0);
  const lows = useRef(0);
  useFrame(() => {
    if (mode !== 'auto') return;
    const now = performance.now();
    // A hidden/throttled tab pauses rAF — that is not a slow GPU, so it must
    // not silently downgrade the office to performance mode.
    if (document.hidden) {
      start.current = now;
      frames.current = 0;
      return;
    }
    if (!start.current) {
      start.current = now;
      last.current = now;
      return;
    }
    if (now - last.current > 250) {
      start.current = now;
      frames.current = 0;
      last.current = now;
      return;
    }
    last.current = now;
    frames.current += 1;
    const elapsed = now - start.current;
    if (elapsed > 2600) {
      const fps = frames.current / (elapsed / 1000);
      lows.current = fps < 30 ? lows.current + 1 : 0;
      if (lows.current >= 2) onLow(true);
      start.current = now;
      frames.current = 0;
    }
  });
  return null;
}

function LabelProjector({
  simRef,
  refs,
  agents,
}: {
  simRef: React.MutableRefObject<OfficeSim | null>;
  refs: React.MutableRefObject<Record<string, HTMLDivElement | null>>;
  agents: AgentRuntime[];
}) {
  const { camera, size } = useThree();
  const v = useMemo(() => new THREE.Vector3(), []);

  useFrame(() => {
    const sim = simRef.current;
    if (!sim) return;
    const place = (el: HTMLDivElement | null | undefined, x: number, y: number, z: number) => {
      if (!el) return;
      v.set(x, y, z).project(camera);
      if (v.z > 1) {
        el.style.opacity = '0';
        return;
      }
      el.style.opacity = '1';
      const sx = (v.x * 0.5 + 0.5) * size.width;
      const sy = (-v.y * 0.5 + 0.5) * size.height;
      el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
    };

    place(refs.current.ceo, sim.ceo.x, 42, sim.ceo.y);
    for (const a of agents) {
      const c = sim.agents[a.id];
      if (c) place(refs.current[a.id], c.x, 47, c.y);
    }
    if (sim.nearestAgentId) {
      const c = sim.agents[sim.nearestAgentId];
      if (c) place(refs.current.talk, c.x, 58, c.y);
    } else if (sim.nearest) {
      const f = sim.nearest.furniture;
      place(refs.current.hint, (f.x + f.w / 2) * TILE, 46, (f.y + f.h / 2) * TILE);
    }
    for (const r of ROOMS_GEO) {
      place(refs.current[`room-${r.id}`], (r.x + 2.4) * TILE, 2.5, (r.y + 2.2) * TILE);
    }
  });
  return null;
}

export function Office3D({
  simRef,
  agents,
  selectedAgentId,
  phase,
  rotation,
  zoom,
  follow,
  target,
  quality,
  ceoOutfit,
  taskPins,
  meetingParticipants,
  onSelectAgent,
  onPerf,
  labelRefs,
}: Office3DProps) {
  const [lowPerf, setLowPerf] = useState(false);
  const [visible, setVisible] = useState(() => !document.hidden);
  const low = quality === 'low' || (quality === 'auto' && lowPerf);

  useEffect(() => {
    const onVis = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  useEffect(() => {
    if (lowPerf) onPerf?.(true);
  }, [lowPerf, onPerf]);

  const pick = (x: number, z: number) => simRef.current?.handlePointer(x, z);

  return (
    <Canvas
      orthographic
      shadows={!low}
      dpr={low ? 1 : [1, 1.5]}
      frameloop={visible ? 'always' : 'demand'}
      camera={{ position: [900, 1100, 900], zoom, near: 1, far: 4200 }}
      gl={{ antialias: !low, powerPreference: 'high-performance' }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.22;
      }}
      fallback={<div className="office-3d-fallback">WebGL tidak tersedia di browser ini.</div>}
    >
      <color attach="background" args={['#070a11']} />
      <Lights phase={phase} shadows={!low} />
      <StaticWorld onPick={pick} />

      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[WORLD_W / 2, 0.02, WORLD_H / 2]}
        onClick={(e) => {
          if (e.button !== 0) return;
          pick(e.point.x, e.point.z);
        }}
      >
        <planeGeometry args={[WORLD_W, WORLD_H]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {AGENTS.map((a) => (
        <Character3D
          key={a.id}
          simRef={simRef}
          id={a.id}
          selected={selectedAgentId === a.id}
          onSelect={(id) => onSelectAgent(id as AgentId)}
        />
      ))}
      <Character3D simRef={simRef} id="ceo" isCeo selected outfit={ceoOutfit} onSelect={() => undefined} />

      {Object.entries(taskPins).map(([id, pin]) => (
        <TaskPin key={id} simRef={simRef} id={id as AgentId} status={pin.status} />
      ))}
      <MeetingBeacon visible={meetingParticipants.length > 0} />

      <CameraRig simRef={simRef} azimuth={rotation} zoom={zoom} follow={follow} target={target} />
      <PerfGovernor mode={quality} onLow={setLowPerf} />
      <LabelProjector simRef={simRef} refs={labelRefs} agents={agents} />
    </Canvas>
  );
}
