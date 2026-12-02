import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { OfficeSim } from '../engine';
import { AGENT_MAP, CEO_PALETTE, type AgentId } from '../../../shared/agents';

export type Decoration = 'none';
export type CeoOutfit = 'polo' | 'hoodie';

interface Props {
  simRef: React.MutableRefObject<OfficeSim | null>;
  id: AgentId | 'ceo';
  isCeo?: boolean;
  selected?: boolean;
  outfit?: CeoOutfit;
  onSelect: (id: string) => void;
}

const DIR_ANGLE: Record<string, number> = {
  down: 0,
  right: Math.PI / 2,
  up: Math.PI,
  left: -Math.PI / 2,
};

function material(color: string, roughness = 0.72, metalness = 0.1) {
  return <meshStandardMaterial color={color} roughness={roughness} metalness={metalness} />;
}

/* ---------- CEO look ---------- */
const CEO = {
  skin: '#e8b48f',
  skinDark: '#c48a66',
  hair: '#1b1512',
  hairDark: '#0d0908',
  fade: '#241b17',
  shirt: '#141419',
  shirtDark: '#0a0a0e',
  shirtLight: '#1d1d24',
  trouser: '#32333d',
  trouserDark: '#23242c',
  belt: '#0b0b0f',
  shoe: '#09090c',
  metal: '#c9ced8',
};

interface BodyRefs {
  legL: React.RefObject<THREE.Group>;
  legR: React.RefObject<THREE.Group>;
  torso: React.RefObject<THREE.Group>;
  head: React.RefObject<THREE.Group>;
  armL: React.RefObject<THREE.Group>;
  armR: React.RefObject<THREE.Group>;
}

function Loafer({ mirrored = false }: { mirrored?: boolean }) {
  return (
    <group position={[0, -11.55, 0.55]}>
      <mesh position={[0, -0.42, 0]} castShadow>
        <boxGeometry args={[3.0, 0.38, 5.7]} />
        {material('#050507', 0.55, 0.15)}
      </mesh>
      <mesh position={[0, 0.12, 0.3]} scale={[1.42, 0.62, 2.25]} castShadow>
        <sphereGeometry args={[1, 18, 14]} />
        {material(CEO.shoe, 0.3, 0.25)}
      </mesh>
      <mesh position={[0, 0.02, 1.92]} scale={[1.24, 0.46, 0.95]} castShadow>
        <sphereGeometry args={[1, 16, 12]} />
        {material(CEO.shoe, 0.28, 0.28)}
      </mesh>
      <mesh position={[0, 0.14, -1.42]} castShadow>
        <boxGeometry args={[2.55, 0.95, 1.5]} />
        {material(CEO.shoe, 0.34, 0.22)}
      </mesh>
      <mesh position={[0, 0.62, 0.95]} rotation={[0.07, 0, 0]}>
        <boxGeometry args={[2.3, 0.26, 0.95]} />
        {material('#040406', 0.22, 0.35)}
      </mesh>
      {!mirrored && (
        <mesh position={[0.55, 0.5, 1.15]}>
          <boxGeometry args={[0.5, 0.12, 0.3]} />
          {material(CEO.metal, 0.25, 0.8)}
        </mesh>
      )}
    </group>
  );
}

function CeoBody({ outfit, refs }: { outfit: CeoOutfit; refs: BodyRefs }) {
  const hoodie = outfit === 'hoodie';
  const torsoW = hoodie ? 10.8 : 9.9;
  const torsoD = hoodie ? 6.0 : 5.2;
  const shoulderR = hoodie ? 2.85 : 2.15;

  return (
    <>
      {/* trousers — loose, straight baggy cut */}
      <group ref={refs.legL} position={[-2.55, 14, 0]}>
        <mesh position={[0, -3.6, 0]} castShadow>
          <cylinderGeometry args={[2.35, 2.1, 6.4, 14]} />
          {material(CEO.trouser, 0.88, 0.04)}
        </mesh>
        <mesh position={[0, -8.9, 0]} castShadow>
          <cylinderGeometry args={[2.1, 2.5, 4.5, 14]} />
          {material(CEO.trouser, 0.9, 0.04)}
        </mesh>
        <mesh position={[0, -6.9, 1.75]} rotation={[0.16, 0, 0]}>
          <boxGeometry args={[2.7, 0.4, 0.7]} />
          {material(CEO.trouserDark, 0.92)}
        </mesh>
        <mesh position={[0.4, -9.4, 1.85]} rotation={[0.3, 0, 0.18]}>
          <boxGeometry args={[2.2, 0.35, 0.5]} />
          {material(CEO.trouserDark, 0.92)}
        </mesh>
        <mesh position={[0, -11.05, 0]}>
          <cylinderGeometry args={[2.56, 2.48, 0.75, 14]} />
          {material(CEO.trouserDark, 0.9)}
        </mesh>
        <Loafer />
      </group>
      <group ref={refs.legR} position={[2.55, 14, 0]}>
        <mesh position={[0, -3.6, 0]} castShadow>
          <cylinderGeometry args={[2.35, 2.1, 6.4, 14]} />
          {material(CEO.trouser, 0.88, 0.04)}
        </mesh>
        <mesh position={[0, -8.9, 0]} castShadow>
          <cylinderGeometry args={[2.1, 2.5, 4.5, 14]} />
          {material(CEO.trouser, 0.9, 0.04)}
        </mesh>
        <mesh position={[0, -6.9, 1.75]} rotation={[0.16, 0, 0]}>
          <boxGeometry args={[2.7, 0.4, 0.7]} />
          {material(CEO.trouserDark, 0.92)}
        </mesh>
        <mesh position={[0.4, -9.4, 1.85]} rotation={[0.3, 0, 0.18]}>
          <boxGeometry args={[2.2, 0.35, 0.5]} />
          {material(CEO.trouserDark, 0.92)}
        </mesh>
        <mesh position={[0, -11.05, 0]}>
          <cylinderGeometry args={[2.56, 2.48, 0.75, 14]} />
          {material(CEO.trouserDark, 0.9)}
        </mesh>
        <Loafer mirrored />
      </group>

      <group ref={refs.torso} position={[0, 14, 0]}>
        {/* hips + belt */}
        <mesh position={[0, 1.2, 0]} castShadow>
          <cylinderGeometry args={[4.95, 4.7, 2.9, 16]} />
          {material(CEO.trouser, 0.88, 0.04)}
        </mesh>
        <mesh position={[0, 2.65, 0]}>
          <cylinderGeometry args={[4.92, 4.92, 0.72, 16]} />
          {material(CEO.belt, 0.5, 0.2)}
        </mesh>
        <mesh position={[0, 2.65, 4.8]}>
          <boxGeometry args={[1.3, 0.82, 0.22]} />
          {material(CEO.metal, 0.3, 0.75)}
        </mesh>

        {/* shirt body */}
        <mesh position={[0, 6.9, 0]} castShadow>
          <boxGeometry args={[torsoW, hoodie ? 9.4 : 9.0, torsoD]} />
          {material(CEO.shirt, hoodie ? 0.86 : 0.66)}
        </mesh>
        <mesh position={[0, 1.55, 0]}>
          <boxGeometry args={[torsoW + (hoodie ? 0.2 : 0.4), hoodie ? 2.2 : 1.3, torsoD + 0.2]} />
          {material(hoodie ? CEO.shirtDark : CEO.shirt, 0.8)}
        </mesh>
        <mesh position={[-4.75, 9.7, 0]} castShadow>
          <sphereGeometry args={[shoulderR, 16, 12]} />
          {material(CEO.shirt, 0.68)}
        </mesh>
        <mesh position={[4.75, 9.7, 0]} castShadow>
          <sphereGeometry args={[shoulderR, 16, 12]} />
          {material(CEO.shirt, 0.68)}
        </mesh>

        {hoodie ? (
          <>
            {/* oversized hood resting behind the neck */}
            <mesh position={[0, 10.1, -2.5]} scale={[1.45, 0.95, 0.85]} castShadow>
              <sphereGeometry args={[3.0, 18, 14]} />
              {material(CEO.shirtDark, 0.9)}
            </mesh>
            <mesh position={[0, 11.2, -1.2]} rotation={[0.55, 0, 0]}>
              <torusGeometry args={[3.15, 0.62, 10, 26]} />
              {material(CEO.shirt, 0.85)}
            </mesh>
            {/* drawstrings */}
            <mesh position={[-0.95, 8.5, torsoD / 2 + 0.16]}>
              <cylinderGeometry args={[0.1, 0.1, 2.6, 6]} />
              {material('#d9dbe2', 0.6, 0.1)}
            </mesh>
            <mesh position={[0.95, 8.7, torsoD / 2 + 0.16]}>
              <cylinderGeometry args={[0.1, 0.1, 2.9, 6]} />
              {material('#d9dbe2', 0.6, 0.1)}
            </mesh>
            <mesh position={[-0.95, 7.15, torsoD / 2 + 0.18]}>
              <boxGeometry args={[0.26, 0.34, 0.2]} />
              {material(CEO.metal, 0.35, 0.6)}
            </mesh>
            <mesh position={[0.95, 7.2, torsoD / 2 + 0.18]}>
              <boxGeometry args={[0.26, 0.34, 0.2]} />
              {material(CEO.metal, 0.35, 0.6)}
            </mesh>
            {/* kangaroo pocket */}
            <mesh position={[0, 3.9, torsoD / 2 + 0.14]}>
              <boxGeometry args={[7.4, 2.5, 0.36]} />
              {material(CEO.shirtDark, 0.9)}
            </mesh>
            <mesh position={[-2.55, 5.0, torsoD / 2 + 0.22]} rotation={[0, 0, -0.35]}>
              <boxGeometry args={[2.4, 0.3, 0.16]} />
              {material('#050507', 0.6)}
            </mesh>
            <mesh position={[2.55, 5.0, torsoD / 2 + 0.22]} rotation={[0, 0, 0.35]}>
              <boxGeometry args={[2.4, 0.3, 0.16]} />
              {material('#050507', 0.6)}
            </mesh>
          </>
        ) : (
          <>
            {/* polo placket + buttons */}
            <mesh position={[0, 9.35, 2.62]}>
              <boxGeometry args={[0.8, 2.6, 0.22]} />
              {material(CEO.shirtDark, 0.6)}
            </mesh>
            <mesh position={[0, 9.85, 2.76]}>
              <sphereGeometry args={[0.18, 10, 8]} />
              {material(CEO.metal, 0.3, 0.7)}
            </mesh>
            <mesh position={[0, 9.0, 2.76]}>
              <sphereGeometry args={[0.18, 10, 8]} />
              {material(CEO.metal, 0.3, 0.7)}
            </mesh>
            {/* polo collar — small folded collar, front and back */}
            <mesh position={[-1.35, 10.75, 1.85]} rotation={[0.35, 0.05, 0.55]} castShadow>
              <boxGeometry args={[2.5, 0.42, 1.15]} />
              {material('#33333e', 0.55)}
            </mesh>
            <mesh position={[1.35, 10.75, 1.85]} rotation={[0.35, -0.05, -0.55]} castShadow>
              <boxGeometry args={[2.5, 0.42, 1.15]} />
              {material('#33333e', 0.55)}
            </mesh>
            <mesh position={[0, 10.9, -1.55]} rotation={[0.15, 0, 0]}>
              <boxGeometry args={[4.6, 0.62, 0.5]} />
              {material('#33333e', 0.58)}
            </mesh>
          </>
        )}

        {/* neck */}
        <mesh position={[0, 11.4, 0]}>
          <cylinderGeometry args={[1.45, 1.65, 2.5, 12]} />
          {material(CEO.skin, 0.6)}
        </mesh>

        <group ref={refs.head} position={[0, 13.4, 0]}>
          {/* skull + jaw */}
          <mesh position={[0, 3.9, 0]} scale={[1, 1.06, 1.0]} castShadow>
            <sphereGeometry args={[4.1, 24, 20]} />
            {material(CEO.skin, 0.58)}
          </mesh>
          <mesh position={[0, 2.15, 0.35]} scale={[1, 0.62, 0.94]}>
            <sphereGeometry args={[3.3, 20, 14]} />
            {material(CEO.skin, 0.6)}
          </mesh>
          <mesh position={[-4.18, 3.55, 0.1]} scale={[0.7, 1, 0.62]}>
            <sphereGeometry args={[0.85, 12, 10]} />
            {material(CEO.skin, 0.62)}
          </mesh>
          <mesh position={[4.18, 3.55, 0.1]} scale={[0.7, 1, 0.62]}>
            <sphereGeometry args={[0.85, 12, 10]} />
            {material(CEO.skin, 0.62)}
          </mesh>
          {/* nose */}
          <mesh position={[0, 3.35, 4.18]}>
            <boxGeometry args={[0.66, 1.05, 0.85]} />
            {material(CEO.skinDark, 0.55)}
          </mesh>
          {/* eyes */}
          {[-1.45, 1.45].map((x) => (
            <group key={`eye-${x}`}>
              <mesh position={[x, 3.95, 3.98]} scale={[1, 0.82, 0.45]}>
                <sphereGeometry args={[0.6, 14, 12]} />
                {material('#f3efe9', 0.35)}
              </mesh>
              <mesh position={[x, 3.95, 4.23]} scale={[1, 1, 0.55]}>
                <sphereGeometry args={[0.38, 12, 10]} />
                {material('#251a15', 0.3)}
              </mesh>
              <mesh position={[x - 0.1, 4.08, 4.4]}>
                <sphereGeometry args={[0.1, 8, 6]} />
                <meshBasicMaterial color="#ffffff" toneMapped={false} />
              </mesh>
            </group>
          ))}
          {/* brows + mouth */}
          <mesh position={[-1.5, 4.85, 3.98]} rotation={[0, 0, 0.06]}>
            <boxGeometry args={[1.4, 0.26, 0.32]} />
            {material(CEO.hairDark, 0.9)}
          </mesh>
          <mesh position={[1.5, 4.85, 3.98]} rotation={[0, 0, -0.06]}>
            <boxGeometry args={[1.4, 0.26, 0.32]} />
            {material(CEO.hairDark, 0.9)}
          </mesh>
          <mesh position={[0, 2.55, 4.02]}>
            <boxGeometry args={[1.05, 0.2, 0.28]} />
            {material(CEO.skinDark, 0.7)}
          </mesh>

          {/* low taper fade: short sides/back + thick textured top */}
          <mesh position={[0, 4.85, -0.1]}>
            <cylinderGeometry args={[4.16, 4.34, 3.2, 22, 1, true, Math.PI * 0.29, Math.PI * 1.42]} />
            {material(CEO.fade, 0.95, 0.02)}
          </mesh>
          <mesh position={[0, 4.5, -0.25]}>
            <sphereGeometry args={[4.45, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.45]} />
            {material(CEO.hair, 0.82, 0.05)}
          </mesh>
          {/* natural top texture */}
          <mesh position={[0.2, 7.6, 1.9]} scale={[2.1, 0.55, 1.15]} rotation={[0.25, 0.15, 0.05]}>
            <sphereGeometry args={[1, 14, 10]} />
            {material(CEO.hair, 0.82)}
          </mesh>
          <mesh position={[0, 7.05, 1.15]} scale={[2.5, 0.95, 1.75]} rotation={[0.15, 0.2, 0.05]}>
            <sphereGeometry args={[1, 14, 10]} />
            {material(CEO.hair, 0.8)}
          </mesh>
          <mesh position={[-2.0, 7.0, -0.15]} scale={[2.0, 0.85, 1.9]} rotation={[0, -0.3, 0.1]}>
            <sphereGeometry args={[1, 14, 10]} />
            {material(CEO.fade, 0.86)}
          </mesh>
          <mesh position={[2.15, 7.05, -0.25]} scale={[1.95, 0.82, 1.8]} rotation={[0, 0.35, -0.08]}>
            <sphereGeometry args={[1, 14, 10]} />
            {material(CEO.hair, 0.8)}
          </mesh>
          <mesh position={[0, 6.9, -2.25]} scale={[2.6, 1.15, 1.4]} rotation={[0.2, 0, 0]}>
            <sphereGeometry args={[1, 14, 10]} />
            {material(CEO.hairDark, 0.85)}
          </mesh>
          {/* swept fringe — three uneven locks instead of a flat bar */}
          <mesh position={[1.55, 6.35, 3.02]} scale={[1.75, 0.5, 1.0]} rotation={[0.14, -0.3, 0.16]}>
            <sphereGeometry args={[1, 14, 10]} />
            {material(CEO.hair, 0.8)}
          </mesh>
          <mesh position={[-0.35, 6.55, 3.1]} scale={[1.55, 0.46, 0.95]} rotation={[0.12, 0.12, -0.1]}>
            <sphereGeometry args={[1, 14, 10]} />
            {material(CEO.hairDark, 0.84)}
          </mesh>
          <mesh position={[-1.95, 6.55, 2.85]} scale={[1.0, 0.3, 0.68]} rotation={[0.1, 0.4, -0.16]}>
            <sphereGeometry args={[1, 14, 10]} />
            {material(CEO.hair, 0.82)}
          </mesh>
          {/* temple fade — flat against the skull */}
          <mesh position={[-4.02, 5.45, 0.95]} rotation={[0, -0.4, 0]} scale={[0.3, 0.95, 1.05]}>
            <sphereGeometry args={[1, 12, 10]} />
            {material(CEO.fade, 0.95)}
          </mesh>
          <mesh position={[4.02, 5.45, 0.95]} rotation={[0, 0.4, 0]} scale={[0.3, 0.95, 1.05]}>
            <sphereGeometry args={[1, 12, 10]} />
            {material(CEO.fade, 0.95)}
          </mesh>
        </group>

        {/* arms — short polo sleeve or oversized hoodie sleeve */}
        <group ref={refs.armL} position={[-5.3, 9.7, 0]}>
          <mesh position={[0, hoodie ? -3.6 : -1.5, 0]} castShadow>
            <cylinderGeometry args={[hoodie ? 2.15 : 1.95, hoodie ? 1.92 : 1.78, hoodie ? 7.2 : 3.1, 14]} />
            {material(CEO.shirt, 0.7)}
          </mesh>
          {!hoodie && (
            <>
              <mesh position={[0, -2.98, 0]}>
                <cylinderGeometry args={[1.98, 1.98, 0.36, 14]} />
                {material(CEO.shirtDark, 0.72)}
              </mesh>
              <mesh position={[0, -5.3, 0]}>
                <capsuleGeometry args={[1.38, 3.3, 6, 12]} />
                {material(CEO.skin, 0.62)}
              </mesh>
            </>
          )}
          {hoodie && (
            <mesh position={[0, -7.25, 0]}>
              <cylinderGeometry args={[1.95, 1.88, 0.5, 14]} />
              {material(CEO.shirtDark, 0.85)}
            </mesh>
          )}
          <mesh position={[0, hoodie ? -7.9 : -7.35, 0]}>
            <sphereGeometry args={[1.45, 14, 10]} />
            {material(CEO.skin, 0.6)}
          </mesh>
          {/* wristwatch */}
          <mesh position={[0, -6.55, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[1.4, 0.17, 8, 20]} />
            {material('#2a2c34', 0.4, 0.5)}
          </mesh>
          <mesh position={[0, -6.55, 1.36]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.52, 0.52, 0.24, 12]} />
            {material(CEO.metal, 0.3, 0.8)}
          </mesh>
          <mesh position={[0, -6.55, 1.5]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.4, 0.4, 0.1, 12]} />
            {material('#080b11', 0.25, 0.4)}
          </mesh>
        </group>
        <group ref={refs.armR} position={[5.3, 9.7, 0]}>
          <mesh position={[0, hoodie ? -3.6 : -1.5, 0]} castShadow>
            <cylinderGeometry args={[hoodie ? 2.15 : 1.95, hoodie ? 1.92 : 1.78, hoodie ? 7.2 : 3.1, 14]} />
            {material(CEO.shirt, 0.7)}
          </mesh>
          {!hoodie && (
            <>
              <mesh position={[0, -2.98, 0]}>
                <cylinderGeometry args={[1.98, 1.98, 0.36, 14]} />
                {material(CEO.shirtDark, 0.72)}
              </mesh>
              <mesh position={[0, -5.3, 0]}>
                <capsuleGeometry args={[1.38, 3.3, 6, 12]} />
                {material(CEO.skin, 0.62)}
              </mesh>
            </>
          )}
          {hoodie && (
            <mesh position={[0, -7.25, 0]}>
              <cylinderGeometry args={[1.95, 1.88, 0.5, 14]} />
              {material(CEO.shirtDark, 0.85)}
            </mesh>
          )}
          <mesh position={[0, hoodie ? -7.9 : -7.35, 0]}>
            <sphereGeometry args={[1.45, 14, 10]} />
            {material(CEO.skin, 0.6)}
          </mesh>
        </group>
      </group>
    </>
  );
}

/* ---------- agents (unchanged look) ---------- */
function AgentBody({ id, refs }: { id: AgentId; refs: BodyRefs }) {
  const def = AGENT_MAP[id];
  const pal = def.palette;
  const hairStyle = def.hair;
  const glasses = def.glasses ?? false;
  const headphones = def.headphones ?? false;
  const ponytail = hairStyle === 'ponytail' || hairStyle === 'bun';
  const messy = hairStyle === 'messy' || hairStyle === 'spiky' || hairStyle === 'curly';

  return (
    <>
      <group ref={refs.legL} position={[-2.5, 14, 0]}>
        <mesh position={[0, -4.7, 0]}>
          <capsuleGeometry args={[1.72, 6.4, 6, 12]} />
          {material(pal.bottom)}
        </mesh>
        <mesh position={[0, -11.7, 1.1]}>
          <boxGeometry args={[2.9, 1.7, 4.4]} />
          {material(pal.shoe, 0.5, 0.05)}
        </mesh>
      </group>
      <group ref={refs.legR} position={[2.5, 14, 0]}>
        <mesh position={[0, -4.7, 0]}>
          <capsuleGeometry args={[1.72, 6.4, 6, 12]} />
          {material(pal.bottom)}
        </mesh>
        <mesh position={[0, -11.7, 1.1]}>
          <boxGeometry args={[2.9, 1.7, 4.4]} />
          {material(pal.shoe, 0.5, 0.05)}
        </mesh>
      </group>

      <group ref={refs.torso} position={[0, 14, 0]}>
        <mesh position={[0, 6.4, 0]}>
          <boxGeometry args={[9.7, 10.4, 5.7]} />
          {material(pal.top, 0.68)}
        </mesh>
        <mesh position={[0, 2.1, 0]}>
          <boxGeometry args={[9.9, 1.3, 5.9]} />
          {material(pal.topDark, 0.7)}
        </mesh>
        <mesh position={[0, 6.2, 3]}>
          <boxGeometry args={[5.4, 3.4, 0.5]} />
          {material(pal.topDark, 0.7)}
        </mesh>
        <mesh position={[0, 9.2, 3.02]}>
          <boxGeometry args={[4.6, 0.5, 0.3]} />
          <meshBasicMaterial color={pal.accent} toneMapped={false} />
        </mesh>
        <mesh position={[0, 11.4, 0]}>
          <cylinderGeometry args={[1.5, 1.7, 2.4, 10]} />
          {material(pal.skin)}
        </mesh>

        <group ref={refs.head} position={[0, 13.4, 0]}>
          <mesh position={[0, 3.6, 0]}>
            <sphereGeometry args={[4.5, 20, 16]} />
            {material(pal.skin, 0.62)}
          </mesh>
          <mesh position={[0, 5.9, -0.3]}>
            <sphereGeometry args={[4.75, 20, 14]} />
            {material(pal.hair, 0.8)}
          </mesh>
          <mesh position={[0, 6.4, 2.4]}>
            <boxGeometry args={[8.2, 2.6, 3.4]} />
            {material(pal.hair, 0.8)}
          </mesh>
          {messy && (
            <>
              <mesh position={[1.6, 8.2, 1.2]} rotation={[0.2, 0.5, 0.3]}>
                <boxGeometry args={[2.6, 1.6, 2.4]} />
                {material(pal.hair)}
              </mesh>
              <mesh position={[-1.9, 7.9, -0.6]} rotation={[-0.2, -0.4, 0.2]}>
                <boxGeometry args={[2.2, 1.4, 2.2]} />
                {material(pal.hair)}
              </mesh>
            </>
          )}
          {ponytail && (
            <mesh position={[0, 4.2, -4.4]}>
              <sphereGeometry args={[2.1, 12, 10]} />
              {material(pal.hair)}
            </mesh>
          )}
          <mesh position={[-1.5, 3.7, 3.9]}>
            <boxGeometry args={[1.1, 1, 0.5]} />
            {material('#10151d', 0.4)}
          </mesh>
          <mesh position={[1.5, 3.7, 3.9]}>
            <boxGeometry args={[1.1, 1, 0.5]} />
            {material('#10151d', 0.4)}
          </mesh>
          {glasses && (
            <mesh position={[0, 3.7, 4.3]}>
              <boxGeometry args={[7, 1.5, 0.5]} />
              {material('#0c1118', 0.35, 0.4)}
            </mesh>
          )}
          {headphones && (
            <>
              <mesh position={[0, 1.9, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[4.3, 0.7, 8, 24]} />
                {material(pal.accent, 0.4, 0.3)}
              </mesh>
              <mesh position={[-4.5, 2.1, 0]}>
                <sphereGeometry args={[1.5, 12, 10]} />
                {material(pal.topDark)}
              </mesh>
              <mesh position={[4.5, 2.1, 0]}>
                <sphereGeometry args={[1.5, 12, 10]} />
                {material(pal.topDark)}
              </mesh>
            </>
          )}
        </group>

        <group ref={refs.armL} position={[-5.5, 9.6, 0]}>
          <mesh position={[0, -4.2, 0]}>
            <capsuleGeometry args={[1.65, 5.6, 6, 12]} />
            {material(pal.top, 0.7)}
          </mesh>
          <mesh position={[0, -8.4, 0]}>
            <sphereGeometry args={[1.7, 12, 10]} />
            {material(pal.skin)}
          </mesh>
        </group>
        <group ref={refs.armR} position={[5.5, 9.6, 0]}>
          <mesh position={[0, -4.2, 0]}>
            <capsuleGeometry args={[1.65, 5.6, 6, 12]} />
            {material(pal.top, 0.7)}
          </mesh>
          <mesh position={[0, -8.4, 0]}>
            <sphereGeometry args={[1.7, 12, 10]} />
            {material(pal.skin)}
          </mesh>
        </group>
      </group>
    </>
  );
}

export function Character3D({ simRef, id, isCeo = false, selected = false, outfit = 'polo', onSelect }: Props) {
  const root = useRef<THREE.Group>(null);
  const torso = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const legL = useRef<THREE.Group>(null);
  const legR = useRef<THREE.Group>(null);
  const armL = useRef<THREE.Group>(null);
  const armR = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);

  const def = isCeo ? null : AGENT_MAP[id as AgentId];
  const pal = def?.palette ?? CEO_PALETTE;
  const seed = isCeo ? 1.7 : (id.charCodeAt(0) % 11) * 0.7;

  useFrame((state, delta) => {
    const sim = simRef.current;
    if (!sim) return;
    const c = isCeo ? sim.ceo : sim.agents[id as AgentId];
    if (!c) return;

    root.current?.position.set(c.x, 0, c.y);
    if (root.current) root.current.rotation.y = DIR_ANGLE[c.dir] ?? 0;

    const t = state.clock.elapsedTime + seed;
    const seated = c.atSeat && ['sit', 'type', 'think', 'talk', 'rest'].includes(c.pose);
    const walking = c.pose === 'walk';
    const swing = walking ? Math.sin(t * 9) : 0;

    if (legL.current) legL.current.rotation.x = seated ? -1.32 : swing * 0.6;
    if (legR.current) legR.current.rotation.x = seated ? -1.22 : -swing * 0.6;

    if (armL.current && armR.current) {
      let left = -swing * 0.55;
      let right = swing * 0.55;
      if (c.pose === 'type') {
        left = -1.12 + Math.sin(t * 11) * 0.12;
        right = -1.12 + Math.cos(t * 9) * 0.12;
      } else if (c.pose === 'think') {
        right = -2.05;
        left = -0.25;
      } else if (c.pose === 'talk') {
        right = -1.15 + Math.sin(t * 4) * 0.45;
      } else if (c.pose === 'rest') {
        left = -0.28;
        right = -0.28;
      } else if (!walking) {
        left = Math.sin(t * 1.4) * 0.06 - 0.06;
        right = -left;
      }
      armL.current.rotation.x += (left - armL.current.rotation.x) * Math.min(1, delta * 12);
      armR.current.rotation.x += (right - armR.current.rotation.x) * Math.min(1, delta * 12);
      const gesture = c.pose === 'talk' || c.pose === 'think' ? 0.18 : 0.02;
      armL.current.rotation.z = gesture;
      armR.current.rotation.z = -gesture;
    }

    if (torso.current) {
      const lean = c.pose === 'rest' ? -0.16 : c.pose === 'type' ? 0.06 : 0;
      torso.current.rotation.x += (lean - torso.current.rotation.x) * Math.min(1, delta * 8);
    }
    if (head.current) {
      const nod =
        c.pose === 'type'
          ? Math.sin(t * 5) * 0.05
          : c.pose === 'think'
            ? 0.12
            : c.pose === 'talk'
              ? Math.sin(t * 3) * 0.08
              : Math.sin(t * 1.2) * 0.03;
      head.current.rotation.x += (nod - head.current.rotation.x) * Math.min(1, delta * 6);
    }

    const bob = walking ? Math.abs(Math.sin(t * 9)) * 1.15 : Math.sin(t * 1.6) * 0.22;
    if (root.current) root.current.position.y = bob + (seated ? -5.6 : 0);

    if (ring.current) {
      const s = 1 + Math.sin(t * 3) * 0.06;
      ring.current.scale.set(s, s, s);
    }
  });

  const refs: BodyRefs = { legL, legR, torso, head, armL, armR };

  return (
    <group
      ref={root}
      onClick={(e) => {
        if (isCeo) return;
        e.stopPropagation();
        onSelect(id);
      }}
      onPointerOver={(e) => {
        if (isCeo) return;
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = '';
      }}
    >
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.07, 0]} raycast={() => null}>
        <circleGeometry args={[7.2, 24]} />
        <meshBasicMaterial color="#000000" transparent opacity={0.36} depthWrite={false} />
      </mesh>

      {selected && (
        <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.16, 0]} raycast={() => null}>
          <ringGeometry args={[7.6, 9, 36]} />
          <meshBasicMaterial color={pal.accent} transparent opacity={0.85} toneMapped={false} side={THREE.DoubleSide} />
        </mesh>
      )}

      {isCeo ? <CeoBody outfit={outfit} refs={refs} /> : <AgentBody id={id as AgentId} refs={refs} />}
    </group>
  );
}
