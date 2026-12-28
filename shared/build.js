/**
 * The shelter. Pieces snap to a 3 m grid: E on cell edges, F as floors, C inside
 * a cell. Used for placement rules, collision, bullets and support.
 */
import { CAMP_R, CAMP_Y, CELL, groundY, deckY, rayBox } from './island.js';
import { PIECES, isTower, pieceHp } from './rules.js';

export const LEVELS = 3;
export const STOREY = 3;
export const BN = 10; // cells run -BN..BN-1
const TH = 0.13; // half thickness of a wall
export const TYPES = Object.keys(PIECES);

const SL = { E: 0, F: 1, C: 2 };
/** Unique integer for a grid slot. d matters only for edges: 0 along x, 1 along z. */
export const keyOf = (slot, L, x, z, d = 0) => ((((((SL[slot] << 2) | L) << 5) | (x + BN)) << 5 | (z + BN)) << 1) | (slot === 'E' ? d : 0);

const inCamp = (x, z) => Math.hypot(x, z) <= CAMP_R + 0.8;

/** Centre, yaw and height of a piece for drawing and collision. */
export function placeOf(p) {
  const y = CAMP_Y + p.L * STOREY;
  if (PIECES[p.t].slot === 'E') {
    return p.d === 0 ? { x: (p.x + 0.5) * CELL, y, z: p.z * CELL, r: p.f ? Math.PI : 0 } : { x: p.x * CELL, y, z: (p.z + 0.5) * CELL, r: p.f ? -Math.PI / 2 : Math.PI / 2 };
  }
  return { x: (p.x + 0.5) * CELL, y: y + (p.t === 'floor' && p.L === 0 ? 0.05 : 0), z: (p.z + 0.5) * CELL, r: (p.r ?? 0) * Math.PI / 2 };
}

export const UP = [[0, 1], [1, 0], [0, -1], [-1, 0]]; // climb direction of stairs by rotation

export class Build {
  constructor() {
    this.m = new Map();
    this.ver = 0;
    this.nextId = 1;
    this.byId = new Map();
    this.cap = 99; // towers allowed; the game lowers it
  }

  get towers() { let n = 0; for (const p of this.m.values()) if (isTower(p.t)) n++; return n; }

  get(slot, L, x, z, d = 0) { return this.m.get(keyOf(slot, L, x, z, d)); }
  all() { return this.m.values(); }
  get size() { return this.m.size; }

  /** Reason a piece cannot go here, or '' when it can. */
  why(t, L, x, z, d = 0) {
    const P = PIECES[t];
    if (!P) return 'Unknown piece';
    if (L < 0 || L >= LEVELS || (t === 'stairs' && L >= LEVELS - 1)) return 'Too high';
    if (P.slot === 'E') {
      const ok = d === 0 ? inCamp((x + 0.5) * CELL, z * CELL) : inCamp(x * CELL, (z + 0.5) * CELL);
      if (!ok || x < -BN || z < -BN || x >= BN || z >= BN) return 'Outside the camp';
    } else if (!inCamp((x + 0.5) * CELL, (z + 0.5) * CELL)) return 'Outside the camp';
    if (this.get(P.slot, L, x, z, d)) return 'Something is already here';
    if (P.slot === 'C') {
      if (L === 0 && x === 0 && z === 0) return 'The campfire is here';
      if (L > 0 && !this.get('F', L, x, z)) return 'Needs a floor';
      if (t === 'stairs' && this.get('F', L + 1, x, z)) return 'The floor above is in the way';
      if (P.max && [...this.all()].filter((q) => q.t === t).length >= P.max) return `Only ${P.max} allowed`;
      if (P.tower && this.towers >= this.cap) return `Only ${this.cap} towers for now`;
      if (t === 'mortar') for (let l = L + 1; l < LEVELS; l++) if (this.get('F', l, x, z)) return 'Needs open sky above';
    }
    if (P.slot === 'F') {
      if (L > 0 && this.get('C', L - 1, x, z)?.t === 'stairs') return 'Stairs need this gap';
      if (L > 0 && this.#reach(x, z, L) > 2) return 'Needs a wall underneath';
    }
    if (P.slot === 'E' && L > 0 && !this.#edgeHeld(L, x, z, d)) return 'Needs a wall or floor below';
    return '';
  }

  #edgeHeld(L, x, z, d) {
    if (this.get('E', L - 1, x, z, d)) return true;
    return !!(this.get('F', L, x, z) || (d === 0 ? this.get('F', L, x, z - 1) : this.get('F', L, x - 1, z)));
  }

  /** Floors away from the nearest wall holding this storey up. */
  #reach(x, z, L, skip = null) {
    const seen = new Set([x * 64 + z]);
    let edge = [[x, z]];
    for (let n = 0; n <= 2; n++) {
      const next = [];
      for (const [a, b] of edge) {
        for (const [ex, ez, d] of [[a, b, 0], [a, b + 1, 0], [a, b, 1], [a + 1, b, 1]]) {
          const q = this.get('E', L - 1, ex, ez, d);
          if (q && q !== skip && q.t !== 'barricade') return n;
        }
        for (const [dx, dz] of UP) {
          const s = this.get('C', L - 1, a - dx, b - dz);
          if (n === 0 && s?.t === 'stairs' && UP[s.r][0] === dx && UP[s.r][1] === dz) return 1;
          const k = (a + dx) * 64 + b + dz;
          if (seen.has(k) || !this.get('F', L, a + dx, b + dz)) continue;
          seen.add(k);
          next.push([a + dx, b + dz]);
        }
      }
      edge = next;
    }
    return 9;
  }

  add(p) {
    const P = PIECES[p.t];
    p.k = keyOf(P.slot, p.L, p.x, p.z, p.d);
    p.id ??= this.nextId++;
    this.nextId = Math.max(this.nextId, p.id + 1);
    if (isTower(p.t)) { p.lv ||= 1; p.aim ||= 0; p.kills ||= 0; }
    p.max ??= pieceHp(p.t, p.m, p.lv);
    p.hp ??= p.max;
    const o = placeOf(p);
    Object.assign(p, { cx: o.x, cy: o.y, cz: o.z, yaw: o.r });
    p.boxes = boxesOf(p);
    this.m.set(p.k, p);
    this.byId.set(p.id, p);
    this.ver++;
    return p;
  }

  remove(p) {
    if (this.m.get(p.k) === p) this.m.delete(p.k);
    this.byId.delete(p.id);
    this.ver++;
  }

  /** Pieces left hanging once something is gone. */
  fallen() {
    const out = [];
    let again = true;
    while (again) {
      again = false;
      for (const p of this.m.values()) {
        if (p.L === 0) continue;
        const s = PIECES[p.t].slot;
        const ok = s === 'E' ? this.#edgeHeld(p.L, p.x, p.z, p.d) : s === 'F' ? this.#reach(p.x, p.z, p.L) <= 2 : !!this.get('F', p.L, p.x, p.z);
        if (!ok) { out.push(p); this.remove(p); again = true; }
      }
    }
    return out;
  }

  /** Highest surface a body at height y can stand on. */
  surface(x, z, y, step = 0.62) {
    let best = Math.max(groundY(x, z), -99);
    const dk = deckY(x, z);
    if (dk > best && dk <= y + step) best = dk;
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    if (cx < -BN || cz < -BN || cx >= BN || cz >= BN) return best;
    for (let L = 0; L < LEVELS; L++) {
      const f = this.get('F', L, cx, cz);
      if (f && f.cy <= y + step && f.cy > best) best = f.cy;
      const c = this.get('C', L, cx, cz);
      if (c?.t === 'stairs') {
        const [ux, uz] = UP[c.r];
        const t = Math.min(1, Math.max(0, ((x - c.cx) * ux + (z - c.cz) * uz) / CELL + 0.5));
        const h = CAMP_Y + L * STOREY + t * STOREY;
        if (h <= y + step + 0.25 && h > best) best = h;
      }
    }
    return best;
  }

  /** Lowest ceiling above y, for jumping. */
  ceiling(x, z, y) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    let c = 1e9;
    for (let L = 1; L < LEVELS; L++) {
      const f = this.get('F', L, cx, cz);
      if (f && f.cy - 0.2 > y && f.cy - 0.2 < c) c = f.cy - 0.2;
    }
    return c;
  }

  #near(x, z, pad, fn) {
    const x0 = Math.floor((x - pad) / CELL), x1 = Math.floor((x + pad) / CELL), z0 = Math.floor((z - pad) / CELL), z1 = Math.floor((z + pad) / CELL);
    if (x1 < -BN || z1 < -BN || x0 > BN || z0 > BN) return;
    for (let L = 0; L < LEVELS; L++) {
      for (let a = x0; a <= x1 + 1; a++) for (let b = z0; b <= z1 + 1; b++) {
        if (a < -BN || b < -BN || a > BN || b > BN) continue;
        for (let d = 0; d < 2; d++) { const e = this.m.get(keyOf('E', L, a, b, d)); if (e) fn(e); }
        if (a <= x1 && b <= z1) { const c = this.m.get(keyOf('C', L, a, b)); if (c) fn(c); }
      }
    }
  }

  /** Push a body out of walls. dead: zombies cannot use doors. Returns the piece touched. */
  push(p, r, y0, y1, dead = false) {
    let hit = null;
    this.#near(p.x, p.z, r + 0.4, (e) => {
      for (const o of e.boxes) {
        if (o.door && !dead) continue;
        if (y1 < o.y0 || y0 > o.y1 - 0.08) continue;
        if (o.ramp) {
          // only the tall part of a staircase blocks from the side and below
          const [ux, uz] = UP[e.r];
          const t = ((p.x - e.cx) * ux + (p.z - e.cz) * uz) / CELL + 0.5;
          if (y0 >= e.cy + Math.min(1, Math.max(0, t)) * STOREY - 0.75) continue;
          if (t < 0.12) continue;
        }
        const dx = p.x - o.x, dz = p.z - o.z;
        const lx = dx * o.c - dz * o.s, lz = dx * o.s + dz * o.c;
        const cx = Math.max(-o.hx, Math.min(o.hx, lx)), cz = Math.max(-o.hz, Math.min(o.hz, lz));
        const ex = lx - cx, ez = lz - cz, d2 = ex * ex + ez * ez;
        if (d2 >= r * r) continue;
        let nx, nz;
        if (d2 > 1e-8) { const d = Math.sqrt(d2); nx = cx + (ex / d) * r; nz = cz + (ez / d) * r; }
        else if (o.hx - Math.abs(lx) < o.hz - Math.abs(lz)) { nx = Math.sign(lx || 1) * (o.hx + r); nz = lz; }
        else { nx = lx; nz = Math.sign(lz || 1) * (o.hz + r); }
        p.x = o.x + nx * o.c + nz * o.s;
        p.z = o.z - nx * o.s + nz * o.c;
        hit = e;
      }
    });
    return hit;
  }

  /** Does something stand where a body wants to be? */
  blocked(x, z, y, r = 0.35) { return !!this.push({ x, z }, r, y + 0.1, y + 1.5, true); }

  /** How far along a line this wall or floor stands, its openings counted as solid; -1 when it is missed or only grazed. */
  #meet(p, o, d) {
    const s = PIECES[p.t].slot, floor = s === 'F';
    if ((s !== 'E' && !floor) || p.t === 'barricade') return -1;
    const n = floor ? 1 : p.d ? 0 : 2, c = floor ? p.cy : p.d ? p.cx : p.cz;
    if (Math.abs(d[n]) < 0.09) return -1;
    const t = (c - o[n]) / d[n];
    if (t < 0) return -1;
    const x = o[0] + d[0] * t - p.cx, y = o[1] + d[1] * t - p.cy, z = o[2] + d[2] * t - p.cz, h = CELL / 2 + 0.12;
    return (floor ? Math.abs(x) < h && Math.abs(z) < h : Math.abs(p.d ? z : x) < h && y > -0.1 && y < STOREY + 0.1) ? t : -1;
  }

  /** Distance to the first wall along a line, windows and doorways included. */
  wall(o, d, len) {
    let best = len;
    for (const p of this.m.values()) { const t = this.#meet(p, o, d); if (t >= 0 && t < best) best = t; }
    return best;
  }

  /** Walls and floors a straight line passes, together with the rest of each of those walls. */
  crossed(o, d, len) {
    const out = new Set();
    for (const p of this.m.values()) { const t = this.#meet(p, o, d); if (t >= 0 && t <= len) out.add(p); }
    // a wall is one thing to the eye: take its neighbours in the same line along
    for (const p of [...out]) for (const q of this.m.values()) {
      if (PIECES[q.t].slot !== PIECES[p.t].slot || Math.abs(q.cx - o[0]) + Math.abs(q.cz - o[2]) > 13) continue;
      if (PIECES[p.t].slot === 'F' ? q.L === p.L : q.d === p.d && (p.d ? q.x === p.x : q.z === p.z)) out.add(q);
    }
    return out;
  }

  /** First piece a ray meets. open(p) says whether a door is standing open. */
  ray(ox, oy, oz, dx, dy, dz, max, open = null, skip = null) {
    let best = max, piece = null;
    const R = (CAMP_R + 4) ** 2;
    if (ox * ox + oz * oz > R) {
      const b = ox * dx + oz * dz, a = dx * dx + dz * dz;
      if (b > 0 || b * b - a * (ox * ox + oz * oz - R) < 0) return { t: max, piece: null };
    }
    for (const p of this.m.values()) {
      if (skip?.has(p)) continue;
      const rx = p.cx - ox, rz = p.cz - oz, ry = p.cy + 1.5 - oy;
      const b = rx * dx + ry * dy + rz * dz;
      if (b < -3 || b - 3 > best) continue;
      if (rx * rx + ry * ry + rz * rz - b * b > 7.5) continue;
      for (const o of p.shots) {
        if (o.door && open?.(p)) continue;
        const t = rayBox(o, ox, oy, oz, dx, dy, dz);
        if (t > 0 && t < best) { best = t; piece = p; }
      }
    }
    return { t: best, piece };
  }

  /** Is the straight line between two points free of walls? */
  clear(x0, y0, z0, x1, y1, z1) {
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, l = Math.hypot(dx, dy, dz) || 1;
    return !this.ray(x0, y0, z0, dx / l, dy / l, dz / l, l).piece;
  }
}

/** Movement boxes; also fills p.shots with the boxes that stop bullets. */
function boxesOf(p) {
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw), y = p.cy;
  const B = (lx, lz, hx, hz, y0, y1, extra) => ({ x: p.cx + lx * c + lz * s, z: p.cz - lx * s + lz * c, hx, hz, c, s, y0: y + y0, y1: y + y1, ...extra });
  let b, shots = null;
  switch (p.t) {
    case 'wall': b = [B(0, 0, 1.5, TH, 0, 3)]; break;
    case 'window':
      b = [B(0, 0, 1.5, TH, 0, 3)];
      shots = [B(0, 0, 1.5, TH, 0, 1.05), B(0, 0, 1.5, TH, 1.95, 3), B(-1.06, 0, 0.44, TH, 1.05, 1.95), B(1.06, 0, 0.44, TH, 1.05, 1.95)];
      break;
    case 'door':
      b = [B(-1.09, 0, 0.41, TH, 0, 3), B(1.09, 0, 0.41, TH, 0, 3), B(0, 0, 0.68, TH, 0, 2.28, { door: true })];
      shots = [...b, B(0, 0, 0.68, TH, 2.28, 3)];
      break;
    case 'barricade': b = [B(0, 0, 1.45, 0.24, 0, 1.0)]; break;
    case 'floor': b = []; shots = [B(0, 0, 1.5, 1.5, -0.2, 0)]; break;
    case 'stairs': b = [B(0, 0, 1.4, 1.5, 0, 3, { ramp: true })]; shots = [B(0, 0.9, 1.4, 0.6, 1.2, 2.4), B(0, 0, 1.4, 0.4, 0.6, 1.4)]; break;
    case 'lamp': b = [B(0, 0, 0.12, 0.12, 0, 2.6)]; break;
    case 'aid': b = [B(0, 0, 0.6, 0.36, 0, 1.1)]; break;
    case 'turret': case 'flame': case 'harpoon': case 'mortar': case 'coil': case 'frost': b = [B(0, 0, 0.5, 0.5, 0, 1.3)]; shots = [B(0, 0, 0.4, 0.4, 0, 0.8)]; break;
    default: b = []; shots = [];
  }
  p.shots = shots ?? b;
  return b;
}
