import type { AgentRuntime, AgentId, RoomId } from '../../shared/types';
import { AGENTS, AGENT_MAP, CEO_PALETTE, type CharacterPalette, type HairStyle } from '../../shared/agents';
import {
  MAP,
  MAP_H,
  MAP_W,
  TILE,
  findPath,
  nearestWalkable,
  isSolidAt,
  randomWalkableInRoom,
  roomAtTile,
  tileSolid,
  type Furniture,
  type Point,
} from './map';
export type Pose = 'idle' | 'walk' | 'sit' | 'type' | 'think' | 'talk' | 'rest';
export type Dir = 'down' | 'up' | 'left' | 'right';

export type DayPhase = 'morning' | 'afternoon' | 'evening' | 'night';

export function phaseFor(minutes: number): DayPhase {
  const h = Math.floor(minutes / 60) % 24;
  if (h >= 5 && h < 11) return 'morning';
  if (h >= 11 && h < 17) return 'afternoon';
  if (h >= 17 && h < 21) return 'evening';
  return 'night';
}

export function phaseLabel(p: DayPhase): string {
  return p === 'morning' ? 'Morning' : p === 'afternoon' ? 'Afternoon' : p === 'evening' ? 'Evening' : 'Night';
}

export function clockString(minutes: number): string {
  const m = Math.floor(minutes) % 1440;
  const h = Math.floor(m / 60);
  const mm = Math.floor(m % 60);
  return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export interface SimChar {
  id: string;
  name: string;
  x: number;
  y: number;
  dir: Dir;
  pose: Pose;
  path: Point[];
  pathIdx: number;
  /** Smoothed velocity in world units per second (CEO only). */
  vx: number;
  vy: number;
  speed: number;
  mode: 'seat' | 'wander' | 'idle';
  waitTimer: number;
  atSeat: boolean;
  status: AgentRuntime['status'];
  look: { palette: CharacterPalette; hair: HairStyle; glasses?: boolean; headphones?: boolean; isCeo?: boolean; accent: string };
  room: RoomId;
  accent: string;
}

export type SimEvent =
  | { type: 'agent'; agentId: AgentId }
  | { type: 'page'; page: string }
  | { type: 'toast'; message: string };

const CEO_LOOK = {
  palette: CEO_PALETTE,
  hair: 'messy' as HairStyle,
  headphones: true,
  isCeo: true,
  accent: '#38e8ff',
};

export const CEO_SPEED = 66;
const AGENT_SPEED = 36;

export class OfficeSim {
  ceo: SimChar;
  agents: Record<string, SimChar> = {};
  cam = { x: 0, y: 0 };
  zoom = 3;
  viewW = 640;
  viewH = 400;
  timeMin = 8 * 60 + 30;
  speed = 1;
  paused = false;
  keys = new Set<string>();
  events: SimEvent[] = [];
  nearest: { furniture: Furniture; distance: number } | null = null;
  nearestAgentId: AgentId | null = null;
  meeting: Set<string> | null = null;
  meetingSeats: Record<string, Point> = {};
  hoverAgent: string | null = null;
  started = 0;

  constructor() {
    this.ceo = {
      id: 'ceo',
      name: 'PANGID',
      x: MAP.spawn.x,
      y: MAP.spawn.y,
      dir: 'down',
      pose: 'idle',
      path: [],
      pathIdx: 0,
      vx: 0,
      vy: 0,
      speed: CEO_SPEED,
      mode: 'idle',
      waitTimer: 0,
      atSeat: false,
      status: 'idle',
      look: CEO_LOOK,
      room: 'ceo',
      accent: '#38e8ff',
    };
    for (const def of AGENTS) {
      const seat = MAP.agentSeats[def.id];
      this.agents[def.id] = {
        id: def.id,
        name: def.name,
        x: seat ? seat.x * TILE + TILE / 2 : MAP.spawn.x,
        y: seat ? seat.y * TILE + TILE - 2 : MAP.spawn.y,
        dir: 'down',
        pose: 'idle',
        path: [],
        pathIdx: 0,
        vx: 0,
        vy: 0,
        speed: AGENT_SPEED,
        mode: 'seat',
        waitTimer: 2 + Math.random() * 6,
        atSeat: true,
        status: 'idle',
        look: {
          palette: def.palette,
          hair: def.hair,
          glasses: def.glasses,
          headphones: def.headphones,
          accent: def.color,
        },
        room: def.room,
        accent: def.color,
      };
    }
    this.cam.x = this.ceo.x - 160;
    this.cam.y = this.ceo.y - 120;
  }

  setStatuses(agents: AgentRuntime[]): void {
    for (const a of agents) {
      const sim = this.agents[a.id];
      if (sim) {
        sim.status = a.status;
        sim.look.palette = AGENT_MAP[a.id].palette;
      }
    }
  }

  setKey(code: string, pressed: boolean): void {
    if (pressed) this.keys.add(code);
    else this.keys.delete(code);
  }

  clearKeys(): void {
    this.keys.clear();
  }

  setViewport(w: number, h: number): void {
    this.viewW = w;
    this.viewH = h;
    // Keep the visible area inside the map so the canvas never shows empty space.
    const MAP_ART_W = MAP_W * TILE;
    const MAP_ART_H = MAP_H * TILE;
    const fitZoom = Math.max(
      Math.ceil(w / MAP_ART_W),
      Math.ceil(h / MAP_ART_H),
      Math.ceil(Math.max(w / 480, h / 780)),
    );
    this.zoom = Math.max(2, Math.min(4, fitZoom));
  }

  get viewArtW(): number {
    return this.viewW / this.zoom;
  }

  get viewArtH(): number {
    return this.viewH / this.zoom;
  }

  focusAgent(id: AgentId): void {
    const a = this.agents[id];
    if (!a) return;
    this.ceo.x = a.x;
    this.ceo.y = a.y + 24;
    this.ceo.path = [];
    this.cam.x = a.x - this.viewArtW / 2;
    this.cam.y = a.y - this.viewArtH / 2;
  }

  update(dtMs: number): void {
    const dt = Math.min(dtMs, 60) / 1000;
    if (!this.paused) {
      this.timeMin = (this.timeMin + dt * 2 * this.speed) % 1440;
    }
    this.updateCeo(dt);
    for (const agent of Object.values(this.agents)) this.updateAgent(agent, dt);
    this.updateCamera(dt);
    this.updateNearest();
  }

  private updateCeo(dt: number): void {
    const ceo = this.ceo;
    let dx = 0;
    let dy = 0;
    const k = this.keys;
    if (k.has('a') || k.has('arrowleft')) dx -= 1;
    if (k.has('d') || k.has('arrowright')) dx += 1;
    if (k.has('w') || k.has('arrowup')) dy -= 1;
    if (k.has('s') || k.has('arrowdown')) dy += 1;

    const sprint = k.has('shift');
    const speed = (sprint ? CEO_SPEED * 1.7 : CEO_SPEED) * this.speed;
    const len = Math.hypot(dx, dy) || 1;
    // Normalised diagonal input + eased velocity = smooth, never-faster diagonals.
    const targetVX = dx ? (dx / len) * speed : 0;
    const targetVY = dy ? (dy / len) * speed : 0;
    const ease = Math.min(1, dt * 18);
    ceo.vx += (targetVX - ceo.vx) * ease;
    ceo.vy += (targetVY - ceo.vy) * ease;

    if (dx || dy) {
      ceo.path = [];
      ceo.mode = 'idle';
      this.tryMove(ceo, ceo.vx * dt, ceo.vy * dt, 4, 5);
      ceo.pose = 'walk';
      if (Math.abs(dx) >= Math.abs(dy)) ceo.dir = dx > 0 ? 'right' : 'left';
      else ceo.dir = dy > 0 ? 'down' : 'up';
    } else if (ceo.path.length > 0) {
      ceo.vx = 0;
      ceo.vy = 0;
      const moved = this.followPath(ceo, this.ceo.speed * this.speed, dt);
      ceo.pose = moved ? 'walk' : 'idle';
      if (!moved) {
        ceo.path = [];
        ceo.pose = 'idle';
      }
    } else {
      // Glide to a stop instead of snapping — keeps movement from feeling twitchy.
      if (Math.abs(ceo.vx) + Math.abs(ceo.vy) > 3) {
        ceo.vx -= ceo.vx * ease;
        ceo.vy -= ceo.vy * ease;
        this.tryMove(ceo, ceo.vx * dt, ceo.vy * dt, 4, 5);
        ceo.pose = 'walk';
      } else {
        ceo.vx = 0;
        ceo.vy = 0;
        ceo.pose = 'idle';
      }
    }
    ceo.room = roomAtTile(Math.floor(ceo.x / TILE), Math.floor(ceo.y / TILE)) ?? ceo.room;
  }

  private updateAgent(agent: SimChar, dt: number): void {
    const seat = MAP.agentSeats[agent.id];
    const seatPoint = seat ? { x: seat.x * TILE + TILE / 2, y: seat.y * TILE + TILE - 2 } : null;

    // Meeting takes priority over normal desk work.
    if (this.meeting?.has(agent.id)) {
      const target = this.meetingSeats[agent.id];
      if (!target) return;
      const dist = Math.hypot(target.x - agent.x, target.y - agent.y);
      if (dist < 10) {
        agent.x = target.x;
        agent.y = target.y;
        agent.path = [];
        agent.pathIdx = 0;
        agent.pose = 'talk';
        agent.dir = 'down';
        agent.atSeat = true;
      } else {
        if (!agent.path.length) {
          const p = findPath({ x: agent.x, y: agent.y }, target, { maxNodes: 24000 });
          if (p) {
            agent.path = p;
            agent.pathIdx = 0;
          } else {
            agent.x = target.x;
            agent.y = target.y;
          }
        }
        agent.pose = 'walk';
        this.followPath(agent, agent.speed * this.speed, dt);
      }
      return;
    }

    const working = agent.status === 'working' || agent.status === 'reviewing';
    const resting = agent.status === 'resting';

    if (working || agent.status === 'failed') {
      if (seatPoint && !agent.atSeat) {
        if (agent.path.length === 0) {
          const p = findPath({ x: agent.x, y: agent.y }, seatPoint);
          if (p) {
            agent.path = p;
            agent.pathIdx = 0;
          } else {
            agent.x = seatPoint.x;
            agent.y = seatPoint.y;
            agent.atSeat = true;
          }
        }
        agent.pose = 'walk';
        const moved = this.followPath(agent, agent.speed * this.speed, dt);
        if (!moved && agent.path.length === 0) agent.atSeat = true;
      } else {
        agent.atSeat = true;
        agent.pose = agent.status === 'working' || agent.status === 'reviewing' ? 'type' : 'think';
        agent.dir = 'down';
      }
      return;
    }

    if (resting) {
      if (!agent.atSeat) {
        agent.pose = 'walk';
        this.followPath(agent, agent.speed * 0.8 * this.speed, dt);
      } else {
        agent.pose = 'rest';
      }
      return;
    }

    // idle / thinking / talking: wander a bit, then return to seat
    if (this.paused) {
      agent.pose = agent.atSeat ? 'sit' : 'idle';
      return;
    }

    if (agent.waitTimer > 0) {
      agent.waitTimer -= dt * this.speed;
      agent.pose = agent.atSeat ? (agent.status === 'thinking' ? 'think' : 'sit') : 'idle';
      if (agent.waitTimer <= 0 && seatPoint && agent.mode === 'wander') {
        const p = findPath({ x: agent.x, y: agent.y }, seatPoint);
        if (p) {
          agent.path = p;
          agent.pathIdx = 0;
          agent.mode = 'seat';
          agent.atSeat = false;
        }
      }
      return;
    }

    if (agent.path.length > 0) {
      agent.pose = 'walk';
      const moved = this.followPath(agent, agent.speed * this.speed, dt);
      if (!moved) {
        agent.path = [];
        agent.waitTimer = 2 + Math.random() * 4;
      }
      return;
    }

    if (agent.atSeat) {
      agent.pose = agent.status === 'thinking' ? 'think' : agent.status === 'talking' ? 'talk' : 'sit';
      agent.dir = 'down';
    } else {
      agent.pose = 'idle';
    }

    // occasionally wander
    agent.waitTimer -= dt * this.speed;
    if (agent.waitTimer <= 0) {
      const visitBreak = Math.random() < 0.22;
      const socialRooms: RoomId[] = ['pantry', 'lounge', 'garden', 'training', 'studio', 'lab', 'research', 'design'];
      const socialPick = socialRooms[Math.floor(Math.random() * socialRooms.length)];
      const targetRoom: RoomId = visitBreak
        ? Math.random() < 0.55
          ? 'pantry'
          : 'lounge'
        : Math.random() < 0.22
          ? socialPick
          : agent.room;
      const target = randomWalkableInRoom(targetRoom);
      const p = findPath({ x: agent.x, y: agent.y }, target, { maxNodes: 12000 });
      if (p && p.length) {
        agent.path = p;
        agent.pathIdx = 0;
        agent.mode = visitBreak ? 'wander' : 'seat';
        agent.atSeat = false;
      }
      agent.waitTimer = 8 + Math.random() * 10;
    }
  }

  private followPath(char: SimChar, speed: number, dt: number): boolean {
    if (!char.path.length) return false;
    const target = char.path[char.pathIdx];
    const dx = target.x - char.x;
    const dy = target.y - char.y;
    const dist = Math.hypot(dx, dy);
    const step = speed * dt;
    if (dist <= step + 0.5) {
      char.x = target.x;
      char.y = target.y;
      char.pathIdx++;
      if (char.pathIdx >= char.path.length) {
        char.path = [];
        char.pathIdx = 0;
        const seat = MAP.agentSeats[char.id];
        if (seat) {
          const seatPoint = { x: seat.x * TILE + TILE / 2, y: seat.y * TILE + TILE - 2 };
          char.atSeat = Math.abs(seatPoint.x - char.x) < 2 && Math.abs(seatPoint.y - char.y) < 2;
        }
        if (char.id !== 'ceo' && char.mode === 'wander') char.waitTimer = 4 + Math.random() * 5;
        return true;
      }
      return true;
    }
    const nx = (dx / dist) * step;
    const ny = (dy / dist) * step;
    this.tryMove(char, nx, ny, 4, 4);
    if (Math.abs(dx) > Math.abs(dy)) char.dir = dx > 0 ? 'right' : 'left';
    else char.dir = dy > 0 ? 'down' : 'up';
    return true;
  }

  /** Collision test for a character footprint centred on its feet. */
  isBlocked(x: number, y: number, halfW = 4, halfH = 5): boolean {
    const left = Math.floor((x - halfW) / TILE);
    const right = Math.floor((x + halfW) / TILE);
    const top = Math.floor((y - halfH - 3) / TILE);
    const bottom = Math.floor(y / TILE);
    for (let ty = top; ty <= bottom; ty++) {
      for (let tx = left; tx <= right; tx++) {
        if (tileSolid(tx, ty)) return true;
      }
    }
    return false;
  }

  private tryMove(char: SimChar, dx: number, dy: number, halfW: number, halfH: number): void {
    const solidAt = (x: number, y: number): boolean => this.isBlocked(x, y, halfW, halfH);

    if (dx !== 0 && !solidAt(char.x + dx, char.y)) char.x += dx;
    else if (dx !== 0) {
      const step = dx > 0 ? 1 : -1;
      for (let i = 1; i <= Math.abs(dx); i++) {
        if (solidAt(char.x + step, char.y)) break;
        char.x += step;
      }
    }
    if (dy !== 0 && !solidAt(char.x, char.y + dy)) char.y += dy;
    else if (dy !== 0) {
      const step = dy > 0 ? 1 : -1;
      for (let i = 1; i <= Math.abs(dy); i++) {
        if (solidAt(char.x, char.y + step)) break;
        char.y += step;
      }
    }
    char.x = Math.max(8, Math.min((MAP_W - 1) * TILE, char.x));
    char.y = Math.max(TILE, Math.min((MAP_H - 1) * TILE, char.y));
  }

  private updateCamera(dt: number): void {
    const targetX = this.ceo.x - this.viewArtW / 2;
    const targetY = this.ceo.y - this.viewArtH / 2 - 8;
    const k = 1 - Math.pow(0.001, dt);
    this.cam.x += (targetX - this.cam.x) * k;
    this.cam.y += (targetY - this.cam.y) * k;
    this.cam.x = Math.max(0, Math.min(MAP_W * TILE - this.viewArtW, this.cam.x));
    this.cam.y = Math.max(0, Math.min(MAP_H * TILE - this.viewArtH, this.cam.y));
  }

  private updateNearest(): void {
    let best: { furniture: Furniture; distance: number } | null = null;
    for (const f of MAP.interactables) {
      const cx = (f.furniture.x + f.furniture.w / 2) * TILE;
      const cy = (f.furniture.y + f.furniture.h / 2) * TILE;
      const d = Math.hypot(cx - this.ceo.x, cy - this.ceo.y);
      if (d < 40 && (!best || d < best.distance)) best = { furniture: f.furniture, distance: d };
    }
    this.nearest = best;

    let closest: AgentId | null = null;
    let closestDist = 54;
    for (const a of Object.values(this.agents)) {
      const d = Math.hypot(a.x - this.ceo.x, a.y - 4 - this.ceo.y);
      if (d < closestDist) {
        closestDist = d;
        closest = a.id as AgentId;
      }
    }
    this.nearestAgentId = closest;
  }

  setCeoPosition(x: number, y: number): void {
    this.ceo.x = x;
    this.ceo.y = y;
    this.ceo.path = [];
    this.cam.x = x - this.viewArtW / 2;
    this.cam.y = y - this.viewArtH / 2;
  }

  /** Assign agents to physical meeting seats (null ends the meeting). */
  setMeeting(ids: AgentId[] | null): void {
    if (!ids || ids.length === 0) {
      if (this.meeting) {
        for (const id of this.meeting) {
          const agent = this.agents[id];
          const seat = MAP.agentSeats[id];
          if (!agent) continue;
          agent.atSeat = false;
          agent.path = [];
          agent.pathIdx = 0;
          agent.mode = 'seat';
          if (seat) {
            const p = findPath(
              { x: agent.x, y: agent.y },
              { x: seat.x * TILE + TILE / 2, y: seat.y * TILE + TILE - 2 },
              { maxNodes: 24000 },
            );
            if (p) {
              agent.path = p;
              agent.pathIdx = 0;
            }
          }
        }
      }
      this.meeting = null;
      this.meetingSeats = {};
      return;
    }

    this.meeting = new Set(ids);
    this.meetingSeats = {};
    ids.forEach((id, i) => {
      const seat = MAP.meetingSeats[i % Math.max(1, MAP.meetingSeats.length)];
      if (seat) this.meetingSeats[id] = seat;
      const agent = this.agents[id];
      if (agent) {
        agent.path = [];
        agent.pathIdx = 0;
        agent.atSeat = false;
      }
    });
  }

  interactNearest(): void {
    if (this.nearest) this.trigger(this.nearest.furniture);
  }

  private trigger(f: Furniture): void {
    const i = f.interaction;
    if (!i) return;
    if (i.kind === 'agent' && i.agentId) {
      this.events.push({ type: 'agent', agentId: i.agentId });
    } else if (i.kind === 'page' && i.page) {
      this.events.push({ type: 'page', page: i.page });
    } else if (i.kind === 'object' && i.message) {
      this.events.push({ type: 'toast', message: i.message });
    }
  }

  handlePointer(worldX: number, worldY: number): void {
    // Agent click (generous hitbox around the character)
    let picked: SimChar | null = null;
    for (const a of Object.values(this.agents)) {
      if (Math.abs(a.x - worldX) < 11 && worldY > a.y - 34 && worldY < a.y + 6) {
        picked = a;
        break;
      }
    }
    // CEO click
    if (
      !picked &&
      Math.abs(this.ceo.x - worldX) < 11 &&
      worldY > this.ceo.y - 34 &&
      worldY < this.ceo.y + 6
    ) {
      this.events.push({ type: 'toast', message: 'PANGID · CEO & Founder PANGID CORPORATION.' });
      return;
    }
    if (picked) {
      this.events.push({ type: 'agent', agentId: picked.id as AgentId });
      return;
    }

    const tx = Math.floor(worldX / TILE);
    const ty = Math.floor(worldY / TILE);
    const f = MAP.furniture.find(
      (fur) => tx >= fur.x && tx < fur.x + fur.w && ty >= fur.y && ty < fur.y + fur.h,
    );
    if (f?.interaction) {
      const spot = nearestWalkable(tx, ty, 5);
      if (spot) {
        const p = findPath({ x: this.ceo.x, y: this.ceo.y }, {
          x: spot.x * TILE + TILE / 2,
          y: spot.y * TILE + TILE / 2,
        });
        if (p) {
          this.ceo.path = p;
          this.ceo.pathIdx = 0;
          this.ceo.mode = 'idle';
          this.pendingTrigger = { x: spot.x, y: spot.y, furniture: f };
        }
      }
      return;
    }

    const p = findPath({ x: this.ceo.x, y: this.ceo.y }, { x: worldX, y: worldY });
    if (p) {
      this.ceo.path = p;
      this.ceo.pathIdx = 0;
      this.ceo.mode = 'idle';
      this.pendingTrigger = null;
    } else if (!isSolidAt(worldX, worldY)) {
      this.ceo.path = [];
    }
  }

  pendingTrigger: { x: number; y: number; furniture: Furniture } | null = null;

  checkPendingTrigger(): void {
    if (!this.pendingTrigger) return;
    const { x, y, furniture } = this.pendingTrigger;
    const cx = x * TILE + TILE / 2;
    const cy = y * TILE + TILE / 2;
    if (Math.hypot(this.ceo.x - cx, this.ceo.y - cy) < TILE) {
      this.pendingTrigger = null;
      this.trigger(furniture);
    }
  }

  consumeEvents(): SimEvent[] {
    const ev = this.events;
    this.events = [];
    return ev;
  }

  reset(): void {
    this.ceo.x = MAP.spawn.x;
    this.ceo.y = MAP.spawn.y;
    this.ceo.path = [];
    this.ceo.dir = 'down';
    this.ceo.atSeat = false;
    this.timeMin = 8 * 60 + 30;
    for (const agent of Object.values(this.agents)) {
      const seat = MAP.agentSeats[agent.id];
      agent.x = seat ? seat.x * TILE + TILE / 2 : MAP.spawn.x;
      agent.y = seat ? seat.y * TILE + TILE - 2 : MAP.spawn.y;
      agent.path = [];
      agent.pathIdx = 0;
      agent.atSeat = true;
      agent.mode = 'seat';
      agent.waitTimer = 2 + Math.random() * 5;
      agent.pose = 'idle';
      agent.dir = 'down';
    }
    this.cam.x = this.ceo.x - this.viewArtW / 2;
    this.cam.y = this.ceo.y - this.viewArtH / 2;
    this.keys.clear();
    this.events.push({ type: 'toast', message: 'Simulasi kantor direset. Data tugas & arsip tetap aman.' });
  }
}


