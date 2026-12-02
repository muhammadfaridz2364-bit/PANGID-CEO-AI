import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MAP, MAP_H, MAP_W, ROOMS_GEO, TILE, type FloorKind, type Furniture } from '../map';

export const WORLD_W = MAP_W * TILE;
export const WORLD_H = MAP_H * TILE;
export const WALL_H = 21;

const FLOOR_COLOR: Record<FloorKind, string> = {
  woodDark: '#463a2e',
  wood: '#4f3f30',
  carpet: '#303e5c',
  grid: '#182334',
  tile: '#333d4c',
  concrete: '#2e3644',
  corridor: '#212a3a',
};

export function mix(hex: string, toward: string, amount: number): string {
  const c = new THREE.Color(hex);
  c.lerp(new THREE.Color(toward), amount);
  return `#${c.getHexString()}`;
}

const ACCENT: Record<string, string> = Object.fromEntries(ROOMS_GEO.map((r) => [r.id, r.accent]));

const C = {
  wall: '#2c3647',
  wallDark: '#1e2634',
  base: '#080b12',
  metal: '#485565',
  dark: '#18202b',
  darker: '#101620',
  surface: '#3b4654',
  surfaceHi: '#4d5a6a',
  wood: '#4f3e2f',
  white: '#eef2f8',
  glass: '#16516b',
};

class Builder {
  private parts: THREE.BufferGeometry[] = [];

  private push(geo: THREE.BufferGeometry, color: string, m?: THREE.Matrix4) {
    if (m) geo.applyMatrix4(m);
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    const count = g.attributes.position.count;
    const arr = new Float32Array(count * 3);
    const c = new THREE.Color(color);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = c.r;
      arr[i * 3 + 1] = c.g;
      arr[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    this.parts.push(g);
  }

  box(
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    color: string,
    radius = 0,
    rot?: { x?: number; y?: number; z?: number },
  ) {
    const r = Math.min(radius, Math.min(Math.abs(w), Math.abs(h), Math.abs(d)) / 2.05);
    const geo =
      r > 0.15 ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rot?.x ?? 0, rot?.y ?? 0, rot?.z ?? 0)),
      new THREE.Vector3(1, 1, 1),
    );
    this.push(geo, color, m);
  }

  cyl(rt: number, rb: number, h: number, x: number, y: number, z: number, color: string, seg = 14) {
    const geo = new THREE.CylinderGeometry(rt, rb, h, seg);
    const m = new THREE.Matrix4().makeTranslation(x, y, z);
    this.push(geo, color, m);
  }

  sphere(r: number, x: number, y: number, z: number, color: string, sy = 1) {
    const geo = new THREE.SphereGeometry(r, 16, 12);
    geo.scale(1, sy, 1);
    const m = new THREE.Matrix4().makeTranslation(x, y, z);
    this.push(geo, color, m);
  }

  torus(r: number, tube: number, x: number, y: number, z: number, color: string, rotX = 0) {
    const geo = new THREE.TorusGeometry(r, tube, 8, 20);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, 0, 0)),
      new THREE.Vector3(1, 1, 1),
    );
    this.push(geo, color, m);
  }

  build(): THREE.BufferGeometry | null {
    if (!this.parts.length) return null;
    const merged = mergeGeometries(this.parts, false);
    for (const p of this.parts) p.dispose();
    this.parts = [];
    return merged;
  }
}

export interface StaticScene {
  solid: THREE.BufferGeometry;
  glow: THREE.BufferGeometry;
}

/* ---------------------------------- world --------------------------------- */

function buildFloors(B: Builder, G: Builder) {
  B.box(WORLD_W + 40, 2, WORLD_H + 40, WORLD_W / 2, -1.05, WORLD_H / 2, C.base);

  // Studio ground under the diorama: keeps the void from reading as emptiness
  // when the camera follows the CEO to the edge of the map.
  const ground = Math.max(WORLD_W, WORLD_H) * 3.2;
  B.box(ground, 1, ground, WORLD_W / 2, -13.5, WORLD_H / 2, '#18232f');
  for (let i = -12; i <= 12; i++) {
    G.box(ground, 0.12, 0.5, WORLD_W / 2 + i * 120, -12.9, WORLD_H / 2, '#243449');
    G.box(0.5, 0.12, ground, WORLD_W / 2, -12.9, WORLD_H / 2 + i * 120, '#243449');
  }

  // floating diorama platform
  B.box(WORLD_W + 150, 9, WORLD_H + 150, WORLD_W / 2, -6, WORLD_H / 2, '#0b1119', 2.5);
  G.box(WORLD_W + 152, 0.6, 1.6, WORLD_W / 2, -1.2, -72, '#1f4f66');
  G.box(WORLD_W + 152, 0.6, 1.6, WORLD_W / 2, -1.2, WORLD_H + 72, '#1f4f66');
  G.box(1.6, 0.6, WORLD_H + 152, -72, -1.2, WORLD_H / 2, '#1f4f66');
  G.box(1.6, 0.6, WORLD_H + 152, WORLD_W + 72, -1.2, WORLD_H / 2, '#1f4f66');

  for (const r of ROOMS_GEO) {
    const x0 = (r.x + 1) * TILE;
    const z0 = (r.y + 1) * TILE;
    const w = (r.w - 2) * TILE;
    const d = (r.h - 2) * TILE;
    B.box(w, 1, d, x0 + w / 2, 0.42, z0 + d / 2, FLOOR_COLOR[r.floor]);

    // accent threshold strip along the top wall of each room
    G.box(w * 0.45, 0.18, 1.4, x0 + w / 2, 1.05, z0 + 3, mix(r.accent, '#0c1620', 0.5));

    if (r.floor === 'grid') {
      for (let gx = 0; gx <= w; gx += 32) {
        G.box(0.5, 0.1, d, x0 + gx, 1.03, z0 + d / 2, '#25617c');
      }
      for (let gz = 0; gz <= d; gz += 32) {
        G.box(w, 0.1, 0.5, x0 + w / 2, 1.03, z0 + gz, '#25617c');
      }
    }
  }

  // corridors
  for (const band of [17, 36, 55]) {
    B.box((MAP_W - 4) * TILE, 1, 4 * TILE, (MAP_W / 2) * TILE, 0.4, (band + 2) * TILE, FLOOR_COLOR.corridor);
  }
  for (const vx of [20, 43, 66]) {
    B.box(4 * TILE, 1, (MAP_H - 4) * TILE, (vx + 2) * TILE, 0.4, (MAP_H / 2) * TILE, FLOOR_COLOR.corridor);
  }

  // corridor light strips on the floor
  for (const band of [17, 36, 55]) {
    for (let x = 8; x < MAP_W - 6; x += 9) {
      G.box(7, 0.16, 1.1, x * TILE, 0.96, (band + 2) * TILE, '#2a5a74');
    }
  }
  for (const vx of [20, 43, 66]) {
    for (let y = 5; y < MAP_H - 4; y += 9) {
      G.box(1.1, 0.16, 7, (vx + 2) * TILE, 0.96, y * TILE, '#2a5a74');
    }
  }
}

function buildWalls(B: Builder, G: Builder) {
  const doors = new Set<string>();
  for (const d of MAP.doors) {
    for (let y = d.y; y < d.y + d.h; y++) {
      for (let x = d.x; x < d.x + d.w; x++) doors.add(`${x},${y}`);
    }
  }

  const wall = (
    tx: number,
    ty: number,
    vertical: boolean,
    height: number,
    accent: string,
    sillOnly = false,
  ) => {
    const cx = tx * TILE + TILE / 2;
    const cz = ty * TILE + TILE / 2;
    if (sillOnly) {
      B.box(TILE, 4.2, 3, cx, 2.1, cz, C.wallDark, 0.3);
      G.box(TILE - 1, 0.22, 3.4, cx, 4.45, cz, accent);
      return;
    }
    // Architectural wall: charcoal body, dark skirting, light cap and a slim
    // LED reveal instead of the old thick neon outline.
    if (vertical) {
      B.box(3, height, TILE, cx, height / 2, cz, C.wall, 0.35);
      B.box(2.2, 1.1, TILE - 0.4, cx + 0.4, 0.9, cz, C.wallDark, 0.2);
      B.box(3.1, 0.9, TILE, cx, height - 0.4, cz, C.surface, 0.2);
      G.box(0.5, 0.22, TILE - 1.4, cx + 1.7, height - 1.5, cz, accent);
    } else {
      B.box(TILE, height, 3, cx, height / 2, cz, C.wall, 0.35);
      B.box(TILE - 0.4, 1.1, 2.2, cx, 0.9, cz + 0.4, C.wallDark, 0.2);
      B.box(TILE, 0.9, 3.1, cx, height - 0.4, cz, C.surface, 0.2);
      G.box(TILE - 1.4, 0.22, 0.5, cx, height - 1.5, cz + 1.7, accent);
    }
  };

  for (const r of ROOMS_GEO) {
    const accent = mix(ACCENT[r.id] ?? '#38e8ff', '#0d1720', 0.45);
    const winFrom = r.x + 3;
    const winTo = r.x + r.w - 3;

    for (let tx = r.x; tx < r.x + r.w; tx++) {
      if (!doors.has(`${tx},${r.y}`)) {
        const glassWindow = r.windows === true && tx > winFrom && tx < winTo;
        if (glassWindow) {
          wall(tx, r.y, false, WALL_H, accent, true);
          G.box(TILE - 1, 8, 1.2, tx * TILE + TILE / 2, 9, r.y * TILE + TILE / 2, C.glass);
        } else {
          wall(tx, r.y, false, WALL_H, accent);
        }
      }
      if (!doors.has(`${tx},${r.y + r.h - 1}`)) {
        wall(tx, r.y + r.h - 1, false, 5.5, accent);
      }
    }
    for (let ty = r.y + 1; ty < r.y + r.h - 1; ty++) {
      if (!doors.has(`${r.x},${ty}`)) wall(r.x, ty, true, WALL_H, accent);
      if (!doors.has(`${r.x + r.w - 1},${ty}`)) wall(r.x + r.w - 1, ty, true, WALL_H, accent);
    }

    // glass mullions for the CEO skyline window
    if (r.windows) {
      for (let tx = winFrom; tx <= winTo; tx += 3) {
        B.box(1, 8.4, 1.6, tx * TILE + TILE / 2, 9, r.y * TILE + TILE / 2, C.metal, 0.2);
      }
      for (let i = 0; i < 9; i++) {
        const gx = (winFrom + 0.6 + i * (winTo - winFrom - 1.2) / 8) * TILE;
        const h = 1.2 + ((i * 37) % 5) * 0.8;
        G.box(2.2, h, 0.6, gx, 5.6 + h / 2, r.y * TILE + TILE / 2 + 0.4, '#2f6e8c');
      }
    }
  }
}

function buildFurniture(B: Builder, G: Builder, f: Furniture) {
  const W = f.w * TILE;
  const D = f.h * TILE;
  const cx = (f.x + f.w / 2) * TILE;
  const cz = (f.y + f.h / 2) * TILE;
  const accent = mix(ACCENT[f.room] ?? '#38e8ff', '#0b1a24', 0.28);
  const rnd = (n: number) => {
    const x = Math.sin(f.x * 12.9898 + f.y * 78.233 + n * 37.719) * 43758.5453;
    return x - Math.floor(x);
  };

  const box = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    color: string,
    r = 0.6,
    rot?: { x?: number; y?: number; z?: number },
  ) => B.box(w, h, d, cx + x, y, cz + z, color, r, rot);
  const glow = (w: number, h: number, d: number, x: number, y: number, z: number, color = accent) =>
    G.box(w, h, d, cx + x, y, cz + z, mix(color, '#0a1b26', 0.22));

  const legs = (inset = 3, h = 14, color = C.darker) => {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        box(2.2, h, 2.2, sx * (W / 2 - inset), h / 2, sz * (D / 2 - inset), color, 0.25);
      }
    }
  };

  const monitor = (mw: number, mh: number, dz: number, tint = accent) => {
    box(mw + 2, mh + 2, 1.4, 0, 22 + mh / 2, dz, '#0a0e15', 0.4);
    glow(mw, mh, 0.5, 0, 22 + mh / 2, dz + 0.8, tint);
    G.box(mw * 0.86, mh * 0.8, 0.35, cx, 22 + mh / 2, cz + dz - 1.4, mix(tint, '#0a1b26', 0.62));
    box(3, 6, 1.2, 0, 18.6, dz - 1.6, '#161d27', 0.3);
    box(2.6, 1.6, 6, 0, 16.4, dz - 3.2, '#161d27', 0.3);
  };

  const chair = (gaming = false) => {
    box(9, 1.6, 9, 0, 9, 0, gaming ? '#20242e' : C.surface, 0.7);
    box(9.4, 9, 1.8, 0, 13.6, -3.6, gaming ? '#1a1e26' : '#232a35', 0.7);
    if (gaming) {
      glow(1.1, 7, 0.5, -3, 14, -4.6);
      glow(1.1, 7, 0.5, 3, 14, -4.6);
    }
    box(1.6, 8, 1.6, 0, 4, 0, C.darker, 0.2);
    box(7, 1, 7, 0, 0.6, 0, '#0d1118', 0.3);
    box(1.4, 1.2, 7.5, -4.7, 11.6, 0, '#20262f', 0.4);
    box(1.4, 1.2, 7.5, 4.7, 11.6, 0, '#20262f', 0.4);
  };

  switch (f.type) {
    case 'desk':
    case 'gamingDesk': {
      const gaming = f.type === 'gamingDesk';
      box(W, 1.8, D, 0, 16, 0, gaming ? '#252b36' : C.surface, 0.6);
      box(W - 5, 0.5, D - 5, 0, 17, 0, gaming ? '#313a48' : C.surfaceHi, 0.3);
      if (gaming) glow(W - 8, 0.3, 0.6, 0, 17.4, D / 2 - 3);
      legs(3, 15);
      box(W * 0.5, 11, 1.2, 0, 9, -D / 2 + 4, C.darker, 0.3);
      monitor(Math.min(30, W * 0.46), 12, D / 2 - 6, gaming ? accent : '#2ea6cc');
      if (gaming) monitor(Math.min(20, W * 0.3), 10, D / 2 - 10, accent);
      box(W * 0.46, 1, 6.5, 0, 17.4, D / 2 - 14, '#0d1219', 0.3);
      glow(W * 0.42, 0.18, 0.5, 0, 18, D / 2 - 14, '#2b5f7a');
      box(2.4, 1.1, 3.4, W * 0.29, 17.5, D / 2 - 13, '#141a24', 0.4);
      B.cyl(1.7, 1.5, 2.8, cx - W * 0.32, 18.1, cz + D / 2 - 11, C.white);
      break;
    }
    case 'ceoDesk': {
      box(W, 2.2, D, 0, 16, 0, '#252c38', 0.7);
      box(W - 4, 0.6, D - 4, 0, 17.2, 0, '#39434f', 0.3);
      glow(W - 6, 0.3, 0.7, 0, 17.6, D / 2 - 3.5);
      legs(4, 15, '#0c1017');
      // A single curved ultrawide display replaces the former dual portrait pair.
      const uw = W * 0.64;
      const seg = uw / 3;
      const uwZ = -D / 2 + 6;
      for (let i = -1; i <= 1; i++) {
        const tilt = -i * 0.11;
        const z = uwZ + Math.abs(i) * 1.5;
        // housing (thin, so the emissive face stays visible)
        box(seg, 15, 0.7, i * seg, 23.6, z, '#0a0e15', 0.4, { y: tilt });
        // bright screen facing the CEO (camera-visible side)
        glow(seg - 1.0, 13.6, 0.6, i * seg, 23.6, z + 0.6, '#2fd6ff');
        // top & bottom bezel rim light so the monitor reads from any angle
        for (const ry of [16.6, 30.6]) {
          glow(seg - 0.6, 0.5, 0.4, i * seg, ry, z + 0.6, '#7feaff');
        }
        // rear (camera-facing) detail: vent slats + status LED
        box(seg, 15, 0.4, i * seg, 23.6, z - 0.6, '#161d27', 0.4, { y: tilt });
        for (let v = 0; v < 5; v++) {
          glow(seg - 2.4, 0.25, 0.15, i * seg, 17.5 + v * 2.6, z - 0.75, '#2b5f7a');
        }
        glow(1.2, 1.2, 0.3, i * seg + seg * 0.35, 17.0, z - 0.75, '#3ef2a4');
      }
      box(4, 7, 1.4, 0, 18.8, uwZ - 2, '#161d27', 0.3);
      box(10, 1, 6, 0, 16.9, uwZ - 3.4, '#1a212b', 0.3);
      glow(8, 0.18, 0.5, 0, 17.5, uwZ - 3.4, '#2b5f7a');
      box(W * 0.44, 1, 7, 0, 17.6, D / 2 - 12, '#0d1219', 0.3);
      glow(W * 0.4, 0.18, 0.5, 0, 18.2, D / 2 - 12, '#2b5f7a');
      box(2.6, 1.2, 3.6, W * 0.3, 17.8, D / 2 - 11, '#141a24', 0.4);
      box(6, 14, 6, -W / 2 + 8, 7, -D / 2 + 8, '#10151d', 0.6);
      glow(1.2, 10, 0.4, -W / 2 + 8, 7, -D / 2 + 11.2, '#38e8ff');
      B.cyl(2, 1.7, 3.2, W / 2 - 9, 18.2, D / 2 - 12, '#e9eef7');
      break;
    }
    case 'decorShelf': {
      // Open-back display shelving: thin frame + glass shelves, curated
      // objects pushed forward so they stay readable from the default camera.
      // thin vertical frame posts
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          box(0.9, 33, 0.9, sx * (W / 2 - 0.6), 16.5, sz * (D / 2 - 0.6), '#2a221c', 0.25);
        }
      }
      // thin top & bottom rails
      for (const sz of [-1, 1]) {
        box(W, 0.8, 0.8, 0, 33, sz * (D / 2 - 0.6), '#5a4634', 0.25);
      }
      box(W, 0.6, D, 0, 0.3, 0, '#1a1410', 0.3);
      // glass shelves with front edge light
      for (let i = 0; i < 4; i++) {
        const sy = 7 + i * 6.4;
        box(W - 1.6, 0.5, D - 1.6, 0, sy, 0.1, '#2c3440', 0.15);
        glow(W - 2.4, 0.18, 0.3, 0, sy + 0.4, D / 2 - 0.9, '#c9a06a');
      }
      // curated objects, pushed forward & enlarged, with accent glows
      const front = D / 2 - 1.6;
      B.cyl(2.0, 2.6, 5.2, cx - 3.6, 9.0, cz + front, '#d9e2ee');
      B.cyl(1.6, 2.0, 1.8, cx - 3.6, 12.6, cz + front, '#eef4fb');
      glow(1.2, 1.2, 0.4, -3.6, 13.4, front, '#7feaff');
      B.sphere(2.6, cx + 0.8, 18.6, cz + front, '#c8a25e', 1.15);
      glow(1.6, 1.6, 0.5, 0.8, 18.6, front + 0.4, '#ffd9a0');
      box(5.2, 2.6, 3.8, -1.4, 17.2, front - 0.6, '#5b6b7f', 0.3);
      box(1.4, 5.6, 1.6, -W / 2 + 2.6, 24.0, front, '#2f6f5a', 0.3);
      B.sphere(2.4, cx - 4.2, 27.4, cz + front, '#3ea07a');
      glow(1.4, 1.4, 0.4, -4.2, 27.4, front + 0.4, '#3ef2a4');
      B.cyl(2.0, 2.4, 4.0, cx + 2.4, 25.2, cz + front, '#8f7bff');
      glow(1.2, 1.2, 0.4, 2.4, 26.0, front + 0.4, '#b8a4ff');
      glow(3.0, 0.25, 0.5, 0, 32.2, D / 2 - 1.2, '#ffd9a0');
      break;
    }
    case 'chair':
      chair(false);
      break;
    case 'gamingChair':
      chair(true);
      break;
    case 'sofa':
    case 'armchair': {
      box(W, 5, D, 0, 4.5, 0, '#222a38', 0.9);
      box(W, 9, 3.2, 0, 10, -D / 2 + 2.4, '#1c2330', 0.9);
      box(3, 7, D, -W / 2 + 1.6, 7, 0, '#1c2330', 0.8);
      box(3, 7, D, W / 2 - 1.6, 7, 0, '#1c2330', 0.8);
      box(W - 8, 1.4, D - 9, 0, 7.4, 1.6, '#2c3648', 0.7);
      glow(1.1, 0.5, D - 12, -W / 2 + 1.6, 10.6, 0, '#1f4a5e');
      break;
    }
    case 'coffeeTable': {
      box(W, 1.4, D, 0, 7, 0, '#2f3742', 0.6);
      box(W - 5, 0.4, D - 5, 0, 7.8, 0, '#3b4552', 0.3);
      legs(2.4, 7, C.darker);
      B.cyl(1.8, 1.5, 2.4, cx - 4, 9.2, cz + 1, '#e6ecf5');
      box(5, 0.6, 4, 2, 8, 0, '#8f7bff', 0.4);
      break;
    }
    case 'bookshelf':
    case 'trophyShelf': {
      box(W, 32, D, 0, 16, 0, '#1a2029', 0.5);
      box(W - 2, 30, 0.8, 0, 16, D / 2 - 0.4, '#20262f', 0.2);
      for (let i = 0; i < 3; i++) {
        box(W - 3, 1, 1.4, 0, 8 + i * 8, D / 2 + 0.3, '#2b323c', 0.2);
      }
      if (f.type === 'bookshelf') {
        for (let i = 0; i < 9; i++) {
          const bx = -W / 2 + 3 + i * ((W - 6) / 9);
          const bh = 5 + rnd(i) * 4;
          box(1.8, bh, 3, bx, 9.5 + (i % 3) * 8 + bh / 2, D / 2 - 0.6, ['#7a5cff', '#2fd6ff', '#ff7ac8', '#3ef2a4'][i % 4], 0.2);
        }
      } else {
        for (let i = 0; i < 3; i++) {
          const tx = -W / 2 + 4 + i * ((W - 8) / 3);
          B.cyl(1.4, 1.8, 4, cx + tx, 10.5 + i * 8, cz + D / 2 - 1, '#c9a44a');
          glow(0.6, 1.6, 0.6, tx, 13.2 + i * 8, D / 2 - 1, '#ffd24a');
        }
      }
      break;
    }
    case 'plantTall': {
      B.cyl(4, 5, 6, cx, 3, cz, '#2a303a');
      B.cyl(0.9, 1.1, 9, cx, 9, cz, '#3c2f26');
      B.sphere(5.2, cx, 15, cz, '#2f7a5a');
      B.sphere(3.8, cx + 3.4, 17.5, cz + 1, '#3c9469');
      B.sphere(3.4, cx - 3.2, 18.2, cz - 1.5, '#286b4f');
      break;
    }
    case 'plant': {
      B.cyl(3, 3.6, 4, cx, 2, cz, '#2a303a');
      B.sphere(3.6, cx, 6.6, cz, '#3c9469');
      B.sphere(2.6, cx + 2.2, 8.2, cz, '#2f7a5a');
      break;
    }
    case 'lamp': {
      B.cyl(3.4, 3.8, 0.9, cx, 0.6, cz, '#12161e');
      B.cyl(0.6, 0.6, 20, cx, 10, cz, '#2b323c');
      B.cyl(3.2, 4, 3.4, cx, 21, cz, '#20262f');
      glow(2.6, 0.7, 2.6, 0, 19.4, 0, '#ffe6b0');
      break;
    }
    case 'lightSwitch': {
      // wall plate
      box(6, 9, 1.6, 0, 8, -D / 2 + 1, '#2a3038', 0.2);
      // toggle
      box(2.4, 4, 1.2, 0, 8, -D / 2 + 2.2, '#dfe6f0', 0.1);
      // status LED
      glow(1.4, 1.4, 0.3, 0, 10.5, -D / 2 + 2.4, '#3ef2a4');
      break;
    }
    case 'holoScreen':
    case 'consoleWall':
    case 'tvWall':
    case 'moodboard':
    case 'chartBoard':
    case 'tacticalBoard':
    case 'whiteboard': {
      const h = f.type === 'whiteboard' ? 20 : 24;
      box(W, h, 1.8, 0, h / 2 + 4, 0, '#0c111a', 0.5);
      if (f.type === 'whiteboard') {
        box(W - 4, h - 4, 1.2, 0, h / 2 + 4, 1.2, '#dde5ef', 0.4);
        box(4, 1, 1.4, -W / 3, h / 2 + 2, 1.6, '#38e8ff', 0.2);
        box(4, 1, 1.4, -W / 3 + 5, h / 2 + 4, 1.6, '#ff7ac8', 0.2);
      } else {
        glow(W - 5, h - 6, 0.6, 0, h / 2 + 4, 1.3, f.type === 'tvWall' ? '#173a4a' : '#123849');
        if (f.type === 'chartBoard') {
          for (let i = 0; i < 6; i++) {
            const bh = 3 + rnd(i) * (h - 11);
            glow(2.4, bh, 0.4, -W / 2 + 7 + i * ((W - 14) / 6), h / 2 + 5 + bh / 2, 2, '#38e8ff');
          }
        } else if (f.type === 'tacticalBoard') {
          for (let i = 0; i < 12; i++) {
            glow(1.5, 1.5, 0.4, -W / 2 + 6 + (i % 6) * ((W - 12) / 6), h / 2 + 8 + Math.floor(i / 6) * 6, 2, i % 2 ? '#3ef2a4' : '#ffd24a');
          }
        } else if (f.type === 'moodboard') {
          for (let i = 0; i < 6; i++) {
            glow(4, 4, 0.4, -W / 2 + 7 + (i % 3) * 7, h / 2 + 9 + Math.floor(i / 3) * 7, 2, ['#ff7ac8', '#38e8ff', '#8f7bff'][i % 3]);
          }
        } else {
          for (let i = 0; i < 4; i++) {
            glow(W - 8, 0.4, 0.3, 0, h / 2 + 8 + i * 4, 2, '#1f5f78');
          }
        }
      }
      box(2, 4, 1.4, -W / 3, 2, 0, '#151b24', 0.2);
      box(2, 4, 1.4, W / 3, 2, 0, '#151b24', 0.2);
      break;
    }
    case 'holoTable': {
      B.cyl(9, 11, 5, cx, 2.5, cz, '#151b24');
      B.cyl(10, 10, 0.8, cx, 5.4, cz, '#2b3341');
      glow(11, 0.5, 11, 0, 5.9, 0, '#1d6f8c');
      B.torus(6.5, 0.4, cx, 9, cz, accent, Math.PI / 2);
      glow(4, 0.5, 4, 0, 9, 0, '#38e8ff');
      break;
    }
    case 'console': {
      box(W, 11, D, 0, 5.5, 0, '#1a2029', 0.6);
      box(W - 2, 0.8, D - 2, 0, 11.2, 0, '#2b3341', 0.3);
      box(W * 0.5, 8, 1.2, 0, 13, -D / 2 + 2, '#0b0f16', 0.4);
      glow(W * 0.44, 6.6, 0.4, 0, 13, -D / 2 + 2.8, '#2fd6ff');
      break;
    }
    case 'serverRack': {
      box(W, 30, D, 0, 15, 0, '#151b24', 0.5);
      box(W - 2, 28, 0.8, 0, 15, D / 2 - 0.4, '#0d121a', 0.2);
      for (let i = 0; i < 7; i++) {
        const y = 5 + i * 3.6;
        glow(W * 0.18, 0.5, 0.4, -W / 4, y, D / 2 + 0.2, i % 3 === 0 ? '#3ef2a4' : '#2fd6ff');
        box(W * 0.3, 0.6, 0.6, W / 5, y, D / 2 + 0.2, '#232a35', 0.2);
      }
      glow(W - 4, 0.4, 0.4, 0, 29, D / 2 + 0.2, '#8f7bff');
      break;
    }
    case 'locker': {
      box(W, 28, D, 0, 14, 0, '#1b222c', 0.4);
      for (let i = 0; i < 3; i++) {
        box(W - 2, 8, 0.5, 0, 5 + i * 9, D / 2, '#242c37', 0.2);
        glow(1.2, 0.6, 0.4, W / 2 - 3, 7 + i * 9, D / 2 + 0.3, '#2fd6ff');
      }
      break;
    }
    case 'cabinet': {
      box(W, 18, D, 0, 9, 0, '#1e242e', 0.4);
      for (let i = 0; i < 3; i++) {
        box(W - 2, 0.6, 0.6, 0, 4 + i * 5, D / 2, '#2b3341', 0.2);
        box(3, 0.8, 0.8, 0, 6 + i * 5, D / 2 + 0.4, C.metal, 0.2);
      }
      box(W - 4, 0.8, D - 4, 0, 18.4, 0, '#2b3341', 0.3);
      break;
    }
    case 'archiveShelf': {
      box(W, 12, D, 0, 6, 0, '#1a2029', 0.4);
      box(W - 2, 1, D - 2, 0, 12.2, 0, '#2b3341', 0.3);
      for (let i = 0; i < 5; i++) {
        box(6, 5, 7, -W / 2 + 5 + i * ((W - 10) / 5), 8.6, 0, ['#7a5cff', '#2fd6ff', '#ff7ac8', '#3ef2a4', '#ffd24a'][i], 0.3);
      }
      break;
    }
    case 'vending': {
      box(W, 26, D, 0, 13, 0, '#171d26', 0.4);
      glow(W - 5, 17, 0.5, 0, 15, D / 2 + 0.2, '#14405a');
      for (let i = 0; i < 9; i++) {
        glow(1.6, 1.6, 0.4, -W / 2 + 4 + (i % 3) * 5, 9 + Math.floor(i / 3) * 5, D / 2 + 0.6, ['#ff7ac8', '#38e8ff', '#ffd24a'][i % 3]);
      }
      glow(W - 8, 2, 0.5, 0, 5, D / 2 + 0.3, '#38e8ff');
      break;
    }
    case 'fridge': {
      box(W, 26, D, 0, 13, 0, '#1d2530', 0.4);
      box(W - 2, 0.8, 0.6, 0, 13, D / 2, '#2b3341', 0.2);
      box(1.2, 6, 1, -W / 2 + 4, 16, D / 2 + 0.4, C.metal, 0.2);
      box(1.2, 6, 1, -W / 2 + 4, 7, D / 2 + 0.4, C.metal, 0.2);
      glow(1.4, 20, 0.4, W / 2 - 2, 13, D / 2 + 0.2, '#2fd6ff');
      break;
    }
    case 'coffeeMachine': {
      box(W, 10, D, 0, 5, 0, '#20262f', 0.5);
      box(W - 2, 0.8, D - 2, 0, 10.2, 0, '#39434f', 0.3);
      box(9, 10, 7, 0, 15.5, 0, '#151b24', 0.6);
      glow(6, 4, 0.4, 0, 17, 3.6, '#2fd6ff');
      glow(3, 0.5, 0.5, 0, 12.4, 3.6, '#ffd24a');
      B.cyl(1.6, 1.4, 2.4, cx, 11.6, cz + 4, C.white);
      break;
    }
    case 'counter': {
      box(W, 10, D, 0, 5, 0, '#1c222b', 0.4);
      box(W, 1, D, 0, 10.4, 0, '#39434f', 0.3);
      for (let i = 0; i < 3; i++) {
        B.cyl(1.4, 1.2, 2.2, cx - W / 3 + i * (W / 3), 12, cz, ['#e6ecf5', '#38e8ff', '#ff7ac8'][i]);
      }
      break;
    }
    case 'diningTable': {
      box(W, 1.6, D, 0, 11, 0, '#2f3742', 0.6);
      legs(2.4, 11);
      B.cyl(1.8, 1.5, 2, cx + 3, 12.8, cz, C.white);
      break;
    }
    case 'meetingTable': {
      box(W, 2, D, 0, 14, 0, '#2b3441', 0.8);
      glow(W - 12, 0.3, 1.2, 0, 15.2, 0, '#38e8ff');
      legs(5, 13, '#0d1118');
      B.cyl(2.4, 2.8, 1.2, cx, 15.4, cz, '#20262f');
      glow(1.6, 0.5, 1.6, 0, 16, 0, '#8f7bff');
      break;
    }
    case 'rug': {
      box(W, 0.35, D, 0, 0.9, 0, '#182231', 0.2);
      glow(W - 6, 0.1, 0.7, 0, 1.1, -D / 2 + 2, '#255069');
      glow(W - 6, 0.1, 0.7, 0, 1.1, D / 2 - 2, '#255069');
      break;
    }
    case 'audioRack': {
      // Mixer rack with metering strips and near-field speakers.
      box(W, 13, D, 0, 6.5, 0, '#171d26', 0.5);
      box(W - 3, 0.7, D - 3, 0, 13.4, 0, '#2a323d', 0.3);
      // back panel (depth)
      box(W - 4, 8, 1.2, 0, 15.4, -D / 2 + 4, '#10151d', 0.4);
      // front-facing metering panel so levels read from the default camera
      box(W - 4, 8, 1.2, 0, 15.4, D / 2 - 4, '#10151d', 0.4);
      for (let i = 0; i < 8; i++) {
        const fx = -W / 2 + 4 + i * ((W - 8) / 7);
        glow(0.5, 3.2, 0.4, fx, 15.6, D / 2 - 3.1, ['#3ef2a4', '#38e8ff', '#ffd24a'][i % 3]);
        box(1.3, 0.9, 1.6, fx, 13.9, D / 2 - 2.6, '#39434f', 0.2);
        // keep back metering too for depth
        glow(0.4, 2.6, 0.3, fx, 15.6, -D / 2 + 4.9, ['#3ef2a4', '#38e8ff', '#ffd24a'][i % 3]);
      }
      for (const sx of [-1, 1]) {
        box(5.6, 7, 5.2, sx * (W / 2 - 4), 20, 0, '#121820', 0.5);
        B.cyl(2, 1.5, 0.9, cx + sx * (W / 2 - 4), 20.6, cz + 2.7, '#2c3540');
        glow(1.2, 1.2, 0.4, sx * (W / 2 - 4), 20.6, 2.7, '#2fd6ff');
      }
      glow(W - 6, 0.2, 0.5, 0, 12.8, D / 2 - 3, '#3ef2a4');
      break;
    }
    case 'micBoom': {
      // Weighted boom stand with shock mount and pop filter.
      B.cyl(5.4, 6, 1.4, cx, 0.7, cz, '#1b222c', 18);
      B.cyl(1.5, 1.9, 2.4, cx, 2.2, cz, '#2b333f', 14);
      box(1.8, 26, 1.8, 0, 15, 0, '#39434f', 0.3);
      box(1.4, 1.4, 15, 0, 27.6, 5.6, '#2a323d', 0.3, { x: 0.18 });
      B.cyl(1.4, 1.4, 2.4, cx, 27.2, cz + 11.6, '#20262f', 14);
      B.torus(3.1, 0.5, cx, 22.6, cz + 12.4, '#586476', Math.PI / 2);
      B.cyl(2.2, 2.6, 6.4, cx, 22.6, cz + 13.2, '#12171f', 16);
      glow(1.4, 3.6, 0.4, 0, 22.6, 16.2, '#3ef2a4');
      B.torus(4.6, 0.5, cx, 25.6, cz + 15.6, '#222a34', Math.PI / 2);
      B.cyl(4.2, 4.2, 0.3, cx, 25.6, cz + 15.6, '#2f3a47', 20);
      break;
    }
    case 'cameraRig': {
      box(1.1, 12, 1.1, 0, 6, 0, '#2a323d', 0.2);
      box(6, 0.8, 0.8, 0, 0.5, 2.4, '#232b36', 0.2);
      box(6, 0.8, 0.8, 0, 0.5, -2.4, '#232b36', 0.2);
      box(6, 0.8, 0.8, -2.4, 0.5, 0, '#232b36', 0.2);
      box(7.5, 4.6, 4.6, 0, 13.4, 0, '#151b24', 0.6);
      glow(0.9, 0.9, 0.4, 2.2, 14.6, 2, '#3ef2a4');
      B.cyl(2.4, 2.8, 4.4, cx, 13.4, cz + 3.6, '#0c1118', 18);
      glow(1.6, 1.6, 0.3, 0, 13.4, 5.9, '#2fd6ff');
      box(9, 0.5, 0.5, 0, 16.6, -1, '#20262f', 0.2);
      break;
    }
    case 'softbox': {
      box(1, 14, 1, 0, 7, 0, '#2a323d', 0.2);
      box(5, 5, 0.8, 0, 7.6, 1.4, '#0f151d', 0.3);
      glow(4.4, 4.4, 0.3, 0, 7.6, 1.9, '#eaf2ff');
      box(7, 0.6, 7, 0, 0.5, 0, '#232b36', 0.2);
      break;
    }
    case 'bench': {
      box(W, 1.8, D, 0, 9, 0, '#2b3341', 0.7);
      box(2, 9, 2, -W / 2 + 2.5, 4.5, 0, C.darker, 0.3);
      box(2, 9, 2, W / 2 - 2.5, 4.5, 0, C.darker, 0.3);
      break;
    }
    default: {
      box(W, 10, D, 0, 5, 0, '#1e2530', 0.6);
      glow(3, 0.6, 0.6, 0, 9.5, D / 2, accent);
      break;
    }
  }
}

/** Linear pendant fixtures per room — reads as architectural lighting. */
function buildLighting(B: Builder, G: Builder) {
  for (const r of ROOMS_GEO) {
    const x0 = (r.x + 1) * TILE;
    const z0 = (r.y + 1) * TILE;
    const w = (r.w - 2) * TILE;
    const d = (r.h - 2) * TILE;
    const tint = mix(r.accent, '#eaf4ff', 0.45);
    const count = w > 250 ? 3 : 2;
    for (let i = 0; i < count; i++) {
      const cx = x0 + w * ((i + 0.5) / count);
      const cz = z0 + d * 0.42;
      B.box(30, 0.9, 3.2, cx, 17.6, cz, '#10161f', 0.3);
      G.box(27, 0.45, 2.4, cx, 17.05, cz, mix(tint, '#0c1620', 0.18));
      B.box(0.22, 3.2, 0.22, cx - 12, 19.2, cz, '#0b1017', 0.1);
      B.box(0.22, 3.2, 0.22, cx + 12, 19.2, cz, '#0b1017', 0.1);
    }
  }
}

export function buildStaticScene(): StaticScene {
  const B = new Builder();
  const G = new Builder();

  buildFloors(B, G);
  buildWalls(B, G);
  buildLighting(B, G);
  for (const f of MAP.furniture) buildFurniture(B, G, f);

  const solid = B.build();
  const glow = G.build();
  return {
    solid: solid ?? new THREE.BufferGeometry(),
    glow: glow ?? new THREE.BufferGeometry(),
  };
}
