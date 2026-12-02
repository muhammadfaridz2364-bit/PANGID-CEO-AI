import type { AgentId, RoomId } from '../../shared/agents';
import { EXTENSION_MODULES } from './modules';

export const TILE = 16;
export const MAP_W = 88;
export const MAP_H = 76;

export type FloorKind = 'woodDark' | 'wood' | 'carpet' | 'grid' | 'tile' | 'concrete' | 'corridor';

export interface RoomGeo {
  id: RoomId;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  floor: FloorKind;
  accent: string;
  windows?: boolean;
}

export interface Interaction {
  kind: 'agent' | 'page' | 'object';
  agentId?: AgentId;
  page?: string;
  message?: string;
}

export interface Furniture {
  id: string;
  type: string;
  x: number;
  y: number;
  w: number;
  h: number;
  solid: boolean;
  room: RoomId;
  variant?: number;
  agentId?: AgentId;
  label?: string;
  interaction?: Interaction;
}

export interface OfficeMap {
  rooms: RoomGeo[];
  furniture: Furniture[];
  solid: Uint8Array;
  roomOf: Uint8Array;
  doors: { x: number; y: number; w: number; h: number }[];
  agentSeats: Record<string, { x: number; y: number }>;
  meetingSeats: { x: number; y: number }[];
  interactables: { furniture: Furniture }[];
  spawn: { x: number; y: number };
}

export const ROOMS_GEO: RoomGeo[] = [
  { id: 'ceo', name: 'CEO ROOM', x: 2, y: 2, w: 18, h: 15, floor: 'woodDark', accent: '#38e8ff', windows: true },
  { id: 'command', name: 'COMMAND CENTER', x: 24, y: 2, w: 19, h: 15, floor: 'grid', accent: '#7c8cff' },
  { id: 'development', name: 'DEVELOPMENT', x: 47, y: 2, w: 19, h: 15, floor: 'carpet', accent: '#3ef2a4' },
  { id: 'meeting', name: 'MEETING ROOM', x: 70, y: 2, w: 17, h: 15, floor: 'wood', accent: '#b479ff' },
  { id: 'research', name: 'RESEARCH', x: 2, y: 21, w: 18, h: 15, floor: 'carpet', accent: '#4fd8c8' },
  { id: 'writer', name: 'WRITER ROOM', x: 24, y: 21, w: 19, h: 15, floor: 'wood', accent: '#ff7ac8' },
  { id: 'design', name: 'DESIGN STUDIO', x: 47, y: 21, w: 19, h: 15, floor: 'carpet', accent: '#b479ff' },
  { id: 'security', name: 'SECURITY', x: 70, y: 21, w: 17, h: 15, floor: 'concrete', accent: '#ff5c6e' },
  { id: 'data', name: 'DATA ANALYSIS', x: 2, y: 40, w: 18, h: 15, floor: 'carpet', accent: '#58a6ff' },
  { id: 'mlbb', name: 'MLBB ANALYSIS', x: 24, y: 40, w: 19, h: 15, floor: 'carpet', accent: '#ff6a4d' },
  { id: 'football', name: 'FOOTBALL ANALYSIS', x: 47, y: 40, w: 19, h: 15, floor: 'carpet', accent: '#ffd24a' },
  { id: 'pantry', name: 'PANTRY', x: 70, y: 40, w: 17, h: 8, floor: 'tile', accent: '#ffb84a' },
  { id: 'lounge', name: 'LOUNGE', x: 70, y: 48, w: 17, h: 7, floor: 'carpet', accent: '#8bf0c6' },
  ...EXTENSION_MODULES.map((m) => m.room),
];

const ROOM_INDEX = new Map<RoomId, number>(ROOMS_GEO.map((r, i) => [r.id, i]));

function buildMap(): OfficeMap {
  const solid = new Uint8Array(MAP_W * MAP_H).fill(1);
  const roomOf = new Uint8Array(MAP_W * MAP_H).fill(255);
  const idx = (x: number, y: number) => y * MAP_W + x;
  const carve = (x: number, y: number) => {
    if (x >= 0 && y >= 0 && x < MAP_W && y < MAP_H) solid[idx(x, y)] = 0;
  };

  // Room interiors
  for (const r of ROOMS_GEO) {
    for (let y = r.y + 1; y < r.y + r.h - 1; y++) {
      for (let x = r.x + 1; x < r.x + r.w - 1; x++) {
        carve(x, y);
        roomOf[idx(x, y)] = ROOM_INDEX.get(r.id)!;
      }
    }
    // perimeter room id too (for wall accents)
    for (let x = r.x; x < r.x + r.w; x++) {
      roomOf[idx(x, r.y)] = ROOM_INDEX.get(r.id)!;
      roomOf[idx(x, r.y + r.h - 1)] = ROOM_INDEX.get(r.id)!;
    }
    for (let y = r.y; y < r.y + r.h; y++) {
      roomOf[idx(r.x, y)] = ROOM_INDEX.get(r.id)!;
      roomOf[idx(r.x + r.w - 1, y)] = ROOM_INDEX.get(r.id)!;
    }
  }

  // Corridors
  const hBands = [
    { y: 17, h: 4 },
    { y: 36, h: 4 },
    { y: 55, h: 4 },
  ];
  for (const band of hBands) {
    for (let y = band.y; y < band.y + band.h; y++) {
      for (let x = 2; x < MAP_W - 2; x++) carve(x, y);
    }
  }
  for (const vx of [20, 43, 66]) {
    for (let y = 2; y < MAP_H - 2; y++) {
      for (let x = vx; x < vx + 4; x++) carve(x, y);
    }
  }

  // Doors: connect rooms to corridors
  const isCorridor = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < MAP_W && y < MAP_H && solid[idx(x, y)] === 0 && roomOf[idx(x, y)] === 255;

  const doors: { x: number; y: number; w: number; h: number }[] = [];
  for (const r of ROOMS_GEO) {
    const midX = r.x + Math.floor(r.w / 2) - 1;
    const midY = r.y + Math.floor(r.h / 2) - 1;
    // top / bottom (horizontal doors, 3 wide)
    if (isCorridor(midX, r.y - 1)) {
      doors.push({ x: midX, y: r.y, w: 3, h: 1 });
    }
    if (isCorridor(midX, r.y + r.h)) {
      doors.push({ x: midX, y: r.y + r.h - 1, w: 3, h: 1 });
    }
    // left / right (vertical doors, 3 tall)
    if (isCorridor(r.x - 1, midY)) {
      doors.push({ x: r.x, y: midY, w: 1, h: 3 });
    }
    if (isCorridor(r.x + r.w, midY)) {
      doors.push({ x: r.x + r.w - 1, y: midY, w: 1, h: 3 });
    }
  }
  for (const d of doors) {
    for (let y = d.y; y < d.y + d.h; y++) {
      for (let x = d.x; x < d.x + d.w; x++) carve(x, y);
    }
  }

  const furniture: Furniture[] = [];
  let fid = 0;
  const add = (
    room: RoomId,
    type: string,
    x: number,
    y: number,
    w: number,
    h: number,
    opts: Partial<Furniture> = {},
  ) => {
    furniture.push({
      id: `f${fid++}`,
      room,
      type,
      x,
      y,
      w,
      h,
      solid: opts.solid ?? true,
      ...opts,
    });
  };

  for (const r of ROOMS_GEO) {
    const ix = r.x + 1;
    const iy = r.y + 1;
    switch (r.id) {
      case 'ceo': {
        add('ceo', 'rug', ix + 4, iy + 6, 8, 4, { solid: false });
        add('ceo', 'ceoDesk', ix + 5, iy + 3, 6, 2, {
          interaction: { kind: 'page', page: 'workstation' },
          label: 'CEO Workstation',
        });
        add('ceo', 'gamingChair', ix + 7, iy + 2, 1, 1, {
          solid: false,
          agentId: 'ceo' as unknown as AgentId,
          interaction: { kind: 'page', page: 'workstation' },
        });
        add('ceo', 'sofa', ix + 1, iy + 8, 4, 2);
        add('ceo', 'coffeeTable', ix + 1, iy + 11, 3, 1);
        add('ceo', 'bookshelf', ix + 13, iy + 4, 1, 3);
        add('ceo', 'decorShelf', ix + 14, iy + 2, 1, 4, {
          interaction: { kind: 'object', message: 'Rak dekorasi CEO: piala, vas, dan sketsa identitas PANGID.' },
        });
        add('ceo', 'plantTall', ix + 1, iy + 1, 1, 1);
        add('ceo', 'plantTall', ix + 15, iy + 1, 1, 1);
        add('ceo', 'plant', ix + 15, iy + 11, 1, 1);
        add('ceo', 'lamp', ix + 12, iy + 10, 1, 1);
        add('ceo', 'armchair', ix + 11, iy + 8, 2, 2);
        break;
      }
      case 'command': {
        add('command', 'holoScreen', ix + 2, iy, 8, 1, {
          interaction: { kind: 'page', page: 'command' },
        });
        add('command', 'desk', ix + 1, iy + 4, 4, 2, { variant: 2 });
        add('command', 'chair', ix + 2, iy + 3, 1, 1, {
          solid: false,
          agentId: 'nova',
          interaction: { kind: 'agent', agentId: 'nova' },
        });
        add('command', 'desk', ix + 10, iy + 4, 4, 2, { variant: 1 });
        add('command', 'chair', ix + 11, iy + 3, 1, 1, {
          solid: false,
          agentId: 'mika',
          interaction: { kind: 'agent', agentId: 'mika' },
        });
        add('command', 'holoTable', ix + 5, iy + 7, 3, 2);
        add('command', 'console', ix + 1, iy + 9, 2, 1);
        add('command', 'console', ix + 14, iy + 9, 2, 1);
        add('command', 'serverRack', ix + 15, iy + 11, 2, 2);
        add('command', 'plantTall', ix + 1, iy + 1, 1, 1);
        add('command', 'plant', ix + 15, iy + 1, 1, 1);
        add('command', 'lamp', ix + 8, iy + 10, 1, 1);
        break;
      }
      case 'development': {
        add('development', 'whiteboard', ix + 2, iy, 5, 1);
        add('development', 'desk', ix + 1, iy + 4, 4, 2, { variant: 2 });
        add('development', 'chair', ix + 2, iy + 3, 1, 1, {
          solid: false,
          agentId: 'kai',
          interaction: { kind: 'agent', agentId: 'kai' },
        });
        add('development', 'desk', ix + 6, iy + 4, 4, 2, { variant: 1 });
        add('development', 'chair', ix + 7, iy + 3, 1, 1, { solid: false });
        add('development', 'desk', ix + 11, iy + 4, 4, 2, { variant: 1 });
        add('development', 'chair', ix + 12, iy + 3, 1, 1, { solid: false });
        add('development', 'desk', ix + 1, iy + 9, 4, 2, { variant: 3 });
        add('development', 'chair', ix + 2, iy + 8, 1, 1, { solid: false });
        add('development', 'desk', ix + 6, iy + 9, 4, 2, { variant: 1 });
        add('development', 'chair', ix + 7, iy + 8, 1, 1, { solid: false });
        add('development', 'serverRack', ix + 14, iy + 9, 2, 2);
        add('development', 'bookshelf', ix + 15, iy + 3, 1, 3);
        add('development', 'plantTall', ix + 1, iy + 1, 1, 1);
        add('development', 'plant', ix + 13, iy + 12, 1, 1);
        break;
      }
      case 'meeting': {
        add('meeting', 'holoScreen', ix + 5, iy, 6, 1, {
          interaction: { kind: 'page', page: 'meeting' },
        });
        add('meeting', 'meetingTable', ix + 4, iy + 5, 8, 3, {
          interaction: { kind: 'page', page: 'meeting' },
          label: 'Meeting Table',
        });
        for (let i = 0; i < 4; i++) {
          add('meeting', 'chair', ix + 5 + i * 2, iy + 4, 1, 1, { solid: false });
          add('meeting', 'chair', ix + 5 + i * 2, iy + 8, 1, 1, { solid: false });
        }
        add('meeting', 'rug', ix + 3, iy + 4, 10, 5, { solid: false });
        add('meeting', 'cabinet', ix + 12, iy + 4, 1, 2);
        add('meeting', 'plantTall', ix + 1, iy + 1, 1, 1);
        add('meeting', 'plantTall', ix + 13, iy + 1, 1, 1);
        add('meeting', 'plant', ix + 1, iy + 12, 1, 1);
        add('meeting', 'plant', ix + 13, iy + 12, 1, 1);
        break;
      }
      case 'research': {
        add('research', 'desk', ix + 1, iy + 3, 4, 2, { variant: 3 });
        add('research', 'chair', ix + 2, iy + 2, 1, 1, {
          solid: false,
          agentId: 'eira',
          interaction: { kind: 'agent', agentId: 'eira' },
        });
        add('research', 'desk', ix + 6, iy + 3, 4, 2, { variant: 1 });
        add('research', 'chair', ix + 7, iy + 2, 1, 1, { solid: false });
        add('research', 'bookshelf', ix + 12, iy + 1, 1, 4, {
          interaction: { kind: 'page', page: 'archive' },
        });
        add('research', 'bookshelf', ix + 13, iy + 1, 1, 4);
        add('research', 'archiveShelf', ix + 1, iy + 10, 5, 1);
        add('research', 'plantTall', ix + 14, iy + 9, 1, 1);
        add('research', 'rug', ix + 6, iy + 8, 6, 3, { solid: false });
        add('research', 'lamp', ix + 12, iy + 10, 1, 1);
        break;
      }
      case 'writer': {
        add('writer', 'desk', ix + 1, iy + 3, 4, 2, { variant: 3 });
        add('writer', 'chair', ix + 2, iy + 2, 1, 1, {
          solid: false,
          agentId: 'lexi',
          interaction: { kind: 'agent', agentId: 'lexi' },
        });
        add('writer', 'desk', ix + 6, iy + 3, 4, 2, { variant: 1 });
        add('writer', 'chair', ix + 7, iy + 2, 1, 1, { solid: false });
        add('writer', 'bookshelf', ix + 1, iy + 9, 4, 1);
        add('writer', 'bookshelf', ix + 14, iy + 1, 1, 4);
        add('writer', 'sofa', ix + 1, iy + 10, 4, 2);
        add('writer', 'rug', ix + 6, iy + 7, 6, 3, { solid: false });
        add('writer', 'plantTall', ix + 14, iy + 9, 1, 1);
        add('writer', 'lamp', ix + 12, iy + 9, 1, 1);
        break;
      }
      case 'design': {
        add('design', 'moodboard', ix + 7, iy, 5, 1);
        add('design', 'desk', ix + 1, iy + 3, 4, 2, { variant: 3 });
        add('design', 'chair', ix + 2, iy + 2, 1, 1, {
          solid: false,
          agentId: 'pixel',
          interaction: { kind: 'agent', agentId: 'pixel' },
        });
        add('design', 'desk', ix + 6, iy + 3, 4, 2, { variant: 2 });
        add('design', 'chair', ix + 7, iy + 2, 1, 1, { solid: false });
        add('design', 'desk', ix + 1, iy + 8, 4, 2, { variant: 2 });
        add('design', 'chair', ix + 2, iy + 7, 1, 1, { solid: false });
        add('design', 'cabinet', ix + 14, iy + 4, 2, 2);
        add('design', 'rug', ix + 6, iy + 7, 6, 3, { solid: false });
        add('design', 'plantTall', ix + 1, iy + 11, 1, 1);
        add('design', 'plant', ix + 14, iy + 1, 1, 1);
        break;
      }
      case 'security': {
        add('security', 'consoleWall', ix + 3, iy, 6, 1, {
          interaction: { kind: 'page', page: 'agents' },
        });
        add('security', 'desk', ix + 1, iy + 4, 4, 2, { variant: 2 });
        add('security', 'chair', ix + 2, iy + 3, 1, 1, {
          solid: false,
          agentId: 'sentinel',
          interaction: { kind: 'agent', agentId: 'sentinel' },
        });
        add('security', 'serverRack', ix + 7, iy + 3, 2, 2);
        add('security', 'serverRack', ix + 10, iy + 3, 2, 2);
        add('security', 'locker', ix + 13, iy + 3, 1, 3);
        add('security', 'console', ix + 1, iy + 9, 2, 1);
        add('security', 'rug', ix + 5, iy + 9, 6, 2, { solid: false });
        add('security', 'plantTall', ix + 1, iy + 1, 1, 1);
        add('security', 'plant', ix + 13, iy + 11, 1, 1);
        break;
      }
      case 'data': {
        add('data', 'chartBoard', ix + 9, iy, 5, 1);
        add('data', 'desk', ix + 1, iy + 3, 4, 2, { variant: 2 });
        add('data', 'chair', ix + 2, iy + 2, 1, 1, {
          solid: false,
          agentId: 'orion',
          interaction: { kind: 'agent', agentId: 'orion' },
        });
        add('data', 'desk', ix + 6, iy + 3, 4, 2, { variant: 1 });
        add('data', 'chair', ix + 7, iy + 2, 1, 1, { solid: false });
        add('data', 'desk', ix + 1, iy + 8, 4, 2, { variant: 1 });
        add('data', 'chair', ix + 2, iy + 7, 1, 1, { solid: false });
        add('data', 'cabinet', ix + 14, iy + 3, 1, 3);
        add('data', 'rug', ix + 6, iy + 8, 7, 3, { solid: false });
        add('data', 'plantTall', ix + 14, iy + 11, 1, 1);
        add('data', 'plant', ix + 13, iy + 1, 1, 1);
        break;
      }
      case 'mlbb': {
        add('mlbb', 'holoScreen', ix + 2, iy, 7, 1, {
          interaction: { kind: 'agent', agentId: 'ryu' },
        });
        add('mlbb', 'gamingDesk', ix + 1, iy + 3, 4, 2);
        add('mlbb', 'gamingChair', ix + 2, iy + 2, 1, 1, {
          solid: false,
          agentId: 'ryu',
          interaction: { kind: 'agent', agentId: 'ryu' },
        });
        add('mlbb', 'gamingDesk', ix + 6, iy + 3, 4, 2);
        add('mlbb', 'gamingChair', ix + 7, iy + 2, 1, 1, { solid: false });
        add('mlbb', 'tacticalBoard', ix + 12, iy, 4, 1);
        add('mlbb', 'sofa', ix + 1, iy + 10, 4, 2);
        add('mlbb', 'trophyShelf', ix + 14, iy + 4, 1, 3);
        add('mlbb', 'rug', ix + 6, iy + 7, 6, 3, { solid: false });
        add('mlbb', 'plantTall', ix + 14, iy + 10, 1, 1);
        add('mlbb', 'plant', ix + 13, iy + 1, 1, 1);
        break;
      }
      case 'football': {
        add('football', 'holoScreen', ix + 2, iy, 8, 1, {
          interaction: { kind: 'agent', agentId: 'victor' },
        });
        add('football', 'desk', ix + 1, iy + 3, 4, 2, { variant: 2 });
        add('football', 'chair', ix + 2, iy + 2, 1, 1, {
          solid: false,
          agentId: 'victor',
          interaction: { kind: 'agent', agentId: 'victor' },
        });
        add('football', 'desk', ix + 6, iy + 3, 4, 2, { variant: 1 });
        add('football', 'chair', ix + 7, iy + 2, 1, 1, { solid: false });
        add('football', 'tacticalBoard', ix + 12, iy, 5, 1);
        add('football', 'sofa', ix + 1, iy + 10, 4, 2);
        add('football', 'armchair', ix + 6, iy + 10, 2, 2);
        add('football', 'rug', ix + 6, iy + 7, 7, 3, { solid: false });
        add('football', 'plantTall', ix + 14, iy + 10, 1, 1);
        add('football', 'plant', ix + 14, iy + 1, 1, 1);
        break;
      }
      case 'pantry': {
        add('pantry', 'coffeeMachine', ix + 1, iy, 2, 1, {
          interaction: { kind: 'object', message: 'Kopi panas siap. Agen yang lelah akan mampir sebentar lagi.' },
        });
        add('pantry', 'counter', ix + 3, iy, 3, 1);
        add('pantry', 'fridge', ix + 7, iy, 1, 2);
        add('pantry', 'vending', ix + 9, iy, 1, 2);
        add('pantry', 'diningTable', ix + 1, iy + 3, 3, 1);
        add('pantry', 'chair', ix + 1, iy + 2, 1, 1, { solid: false });
        add('pantry', 'chair', ix + 3, iy + 2, 1, 1, { solid: false });
        add('pantry', 'plantTall', ix + 13, iy + 1, 1, 1);
        add('pantry', 'plant', ix + 13, iy + 5, 1, 1);
        break;
      }
      case 'lounge': {
        add('lounge', 'tvWall', ix + 4, iy, 5, 1);
        add('lounge', 'sofa', ix + 1, iy + 2, 4, 2);
        add('lounge', 'sofa', ix + 8, iy + 2, 4, 2);
        add('lounge', 'coffeeTable', ix + 5, iy + 3, 3, 1);
        add('lounge', 'rug', ix + 4, iy + 2, 5, 3, { solid: false });
        add('lounge', 'plantTall', ix + 1, iy + 1, 1, 1);
        add('lounge', 'plantTall', ix + 13, iy + 1, 1, 1);
        add('lounge', 'plant', ix + 13, iy + 5, 1, 1);
        add('lounge', 'lamp', ix + 12, iy + 4, 1, 1);
        break;
      }
    }
    // common wall-mounted light switch near the entrance of every room
    add(r.id, 'lightSwitch', ix, iy + 1, 1, 1, { solid: false });
  }

  for (const m of EXTENSION_MODULES) m.furnish(add);

  // Corridor props so the office never looks empty between rooms.
  const corridorDecor: [string, number, number, number, number][] = [
    ['bench', 21, 18, 2, 1],
    ['bench', 44, 38, 2, 1],
    ['bench', 67, 56, 2, 1],
    ['bench', 44, 18, 2, 1],
    ['plantTall', 20, 34, 1, 1],
    ['plantTall', 23, 53, 1, 1],
    ['plantTall', 43, 20, 1, 1],
    ['plantTall', 46, 34, 1, 1],
    ['plantTall', 66, 20, 1, 1],
    ['plantTall', 69, 53, 1, 1],
    ['plant', 21, 56, 1, 1],
    ['plant', 44, 19, 1, 1],
    ['plant', 67, 38, 1, 1],
    ['plant', 22, 37, 1, 1],
    ['plant', 68, 20, 1, 1],
  ];
  for (const [type, cx, cy, cw, ch] of corridorDecor) add('ceo', type, cx, cy, cw, ch);

  for (const f of furniture) {
    if (!f.solid) continue;
    for (let y = f.y; y < f.y + f.h; y++) {
      for (let x = f.x; x < f.x + f.w; x++) {
        if (x >= 0 && y >= 0 && x < MAP_W && y < MAP_H) solid[idx(x, y)] = 1;
      }
    }
  }

  const agentSeats: Record<string, { x: number; y: number }> = {};
  for (const f of furniture) {
    if (f.agentId && (f.type === 'chair' || f.type === 'gamingChair')) {
      agentSeats[f.agentId] = { x: f.x, y: f.y };
    }
  }

  const meetingSeats = furniture
    .filter((f) => f.room === 'meeting' && f.type === 'chair')
    .map((f) => ({ x: f.x * TILE + TILE / 2, y: f.y * TILE + TILE - 2 }));

  const interactables = furniture.filter((f) => f.interaction).map((furniture) => ({ furniture }));

  return {
    rooms: ROOMS_GEO,
    furniture,
    solid,
    roomOf,
    doors,
    agentSeats,
    meetingSeats,
    interactables,
    spawn: { x: 10 * TILE + TILE / 2, y: 11 * TILE + TILE / 2 },
  };
}

export const MAP: OfficeMap = buildMap();

export function tileSolid(tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= MAP_W || ty >= MAP_H) return true;
  return MAP.solid[ty * MAP_W + tx] === 1;
}

export function roomAtTile(tx: number, ty: number): RoomId | null {
  if (tx < 0 || ty < 0 || tx >= MAP_W || ty >= MAP_H) return null;
  const i = MAP.roomOf[ty * MAP_W + tx];
  return i === 255 ? null : ROOMS_GEO[i].id;
}

export function isSolidAt(px: number, py: number): boolean {
  return tileSolid(Math.floor(px / TILE), Math.floor(py / TILE));
}

export interface Point {
  x: number;
  y: number;
}

/** BFS pathfinding over the tile grid. Returns waypoints in pixel space. */
export function findPath(
  from: Point,
  to: Point,
  opts: { maxNodes?: number; avoidTiles?: Set<number> } = {},
): Point[] | null {
  const sx = Math.max(0, Math.min(MAP_W - 1, Math.floor(from.x / TILE)));
  const sy = Math.max(0, Math.min(MAP_H - 1, Math.floor(from.y / TILE)));
  let gx = Math.floor(to.x / TILE);
  let gy = Math.floor(to.y / TILE);
  gx = Math.max(0, Math.min(MAP_W - 1, gx));
  gy = Math.max(0, Math.min(MAP_H - 1, gy));
  if (tileSolid(gx, gy)) {
    const alt = nearestWalkable(gx, gy);
    if (!alt) return null;
    gx = alt.x;
    gy = alt.y;
  }
  const start = sy * MAP_W + sx;
  const goal = gy * MAP_W + gx;
  if (start === goal) return [{ x: gx * TILE + TILE / 2, y: gy * TILE + TILE / 2 }];

  const maxNodes = opts.maxNodes ?? 6000;
  const prev = new Int32Array(MAP_W * MAP_H).fill(-1);
  const seen = new Uint8Array(MAP_W * MAP_H);
  const queue = new Int32Array(maxNodes);
  let head = 0;
  let tail = 0;
  queue[tail++] = start;
  seen[start] = 1;
  const avoid = opts.avoidTiles;
  let found = false;

  while (head < tail) {
    const cur = queue[head++];
    if (cur === goal) {
      found = true;
      break;
    }
    const cx = cur % MAP_W;
    const cy = (cur - cx) / MAP_W;
    const neighbours = [
      cur - MAP_W,
      cur + MAP_W,
      cx > 0 ? cur - 1 : -1,
      cx < MAP_W - 1 ? cur + 1 : -1,
    ];
    for (const n of neighbours) {
      if (n < 0 || seen[n]) continue;
      if (MAP.solid[n] === 1) continue;
      if (avoid && avoid.has(n) && n !== goal) continue;
      seen[n] = 1;
      prev[n] = cur;
      if (tail >= maxNodes) break;
      queue[tail++] = n;
    }
    if (tail >= maxNodes) break;
  }
  if (!found) return null;

  const path: Point[] = [];
  let node = goal;
  while (node !== start && node !== -1) {
    const nx = node % MAP_W;
    const ny = (node - nx) / MAP_W;
    path.push({ x: nx * TILE + TILE / 2, y: ny * TILE + TILE / 2 });
    node = prev[node];
  }
  path.reverse();
  return path;
}

export function nearestWalkable(tx: number, ty: number, radius = 6): Point | null {
  for (let r = 1; r <= radius; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
        const x = tx + dx;
        const y = ty + dy;
        if (!tileSolid(x, y)) return { x, y };
      }
    }
  }
  return null;
}

export function randomWalkableInRoom(roomId: RoomId): Point {
  const room = MAP.rooms.find((r) => r.id === roomId) ?? MAP.rooms[0];
  for (let attempt = 0; attempt < 80; attempt++) {
    const x = room.x + 1 + Math.floor(Math.random() * (room.w - 2));
    const y = room.y + 1 + Math.floor(Math.random() * (room.h - 2));
    if (!tileSolid(x, y)) return { x: x * TILE + TILE / 2, y: y * TILE + TILE / 2 };
  }
  return { x: (room.x + 1) * TILE + 8, y: (room.y + 2) * TILE };
}

export function roomCenter(roomId: RoomId): Point {
  const room = MAP.rooms.find((r) => r.id === roomId) ?? MAP.rooms[0];
  return {
    x: (room.x + room.w / 2) * TILE,
    y: (room.y + room.h / 2) * TILE,
  };
}
