/**
 * What the survivors have built. Pieces snap to a 3 m grid laid over the whole island:
 * E on cell edges, F as floors, C inside a cell. Used for placement rules, collision,
 * bullets and support. Every piece knows the height of the ground it was begun on
 * (b, in tenths of a metre), and what is joined to it shares that height.
 */
import { CAMP_Y, CELL, MARKET, groundY, deckY, rayBox, inTheWay, roadDist } from './island.js';
import { PIECES, isTower, pieceHp } from './rules.js';
import { CELLS, SITES, THINGS, FRONT, siteAt, siteNear, gateOf, builtUp } from './ruins.js';
import { PAD } from './roads.js';

export const LEVELS = 3;
export const STOREY = 3;
export const BN = CELLS; // cells run -BN..BN-1
export const SINK = 1.9; // how far a foundation can reach down
const B0 = CAMP_Y * 10;
const TH = 0.13; // half thickness of a wall
const CH = 12; // metres to a side of the squares pieces are filed under
const fileOf = (x, z) => (Math.floor(x / CH) + 64) * 128 + Math.floor(z / CH) + 64;
export const TYPES = Object.keys(PIECES);

const SL = { E: 0, F: 1, C: 2 };
/** Unique integer for a grid slot. d matters only for edges: 0 along x, 1 along z. */
export const keyOf = (slot, L, x, z, d = 0) => ((((((SL[slot] << 4) | L) << 7) | (x + BN)) << 7 | (z + BN)) << 1) | (slot === 'E' ? d : 0);
const slotOf = (p) => p.slot ?? PIECES[p.t].slot;
/** The middle of the slot a piece takes. */
const mid = (q) => { const e = PIECES[q.t].slot === 'E'; return [(q.x + (e && q.d ? 0 : 0.5)) * CELL, (q.z + (e && !q.d ? 0 : 0.5)) * CELL]; };

/** Highest and lowest ground under a slot. */
const HL = [0, 0];
function lay(slot, x, z, d) {
  let hi = -99, lo = 99;
  const at = (a, b) => { const h = groundY(a * CELL, b * CELL); if (h > hi) hi = h; if (h < lo) lo = h; };
  if (slot === 'E') for (let i = 0; i <= 2; i++) at(x + (d ? 0 : i / 2), z + (d ? i / 2 : 0));
  else for (let i = 0; i <= 2; i++) for (let j = 0; j <= 2; j++) at(x + i / 2, z + j / 2);
  HL[0] = hi; HL[1] = lo;
  return HL;
}

/** Centre, yaw and height of a piece for drawing and collision. */
export function placeOf(p) {
  const y = (p.b ?? B0) / 10 + p.L * STOREY;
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
    this.file = new Map(); // square -> pieces in it
    this.open = new Set(); // shutters of the old buildings that are up, see gateOf()
    this.gateVer = 0;
    this.ajar = new Set(); // steel doors somebody stands in
    this.pad = null; // a landing place nobody may build on
    this.craft = false; // is something standing on it?
  }

  /** The steel doors of the safe rooms stand open for whoever is in them or walks up to them, and for whatever follows. at: [x, y, z, vx, vz] of the living. */
  hold(at) {
    this.ajar.clear();
    for (const [x, y, z, vx = 0, vz = 0] of at) for (const p of STEEL) {
      if (Math.abs(p.cy - y) > 1.5) continue;
      const dx = p.cx - x, dz = p.cz - z, on = Math.abs(p.d ? dz : dx), off = p.d ? dx : dz, v = p.d ? vx : vz;
      if (on < 0.95 && Math.abs(off) < 0.95 + Math.max(0, v * Math.sign(off)) * 0.25) this.ajar.add(p);
    }
  }

  /** Raise or lower a shutter. */
  gate(g, up) { if (this.open.has(g) === up) return; if (up) this.open.add(g); else this.open.delete(g); this.gateVer++; this.ver++; }

  /** Part of an old building, or undefined. */
  old(slot, L, x, z, d = 0) { return OLD.get(keyOf(slot, L, x, z, d)); }

  /** How many of a kind stand. With no kind: how many towers. */
  /** How many stand of what makes the next one dearer. */
  standing(t) { return this.count(isTower(t) ? null : t); }
  count(t = null) { let n = 0; for (const p of this.m.values()) if (t ? p.t === t : isTower(p.t)) n++; return n; }

  /** Does anything stand within about r of here? */
  close(x, z, r = 3) { return !!siteNear(x, z) || this.#ours(x, z, r); }
  #ours(x, z, r) {
    if (!this.m.size) return false;
    for (let a = Math.floor((x - r) / CH); a <= Math.floor((x + r) / CH); a++) for (let b = Math.floor((z - r) / CH); b <= Math.floor((z + r) / CH); b++) if (this.file.get((a + 64) * 128 + b + 64)?.size) return true;
    return false;
  }

  /** Pieces filed in the squares a box touches. */
  around(x0, z0, x1, z1, fn) {
    if (!this.m.size) return;
    if (this.file.size < 6) { for (const p of this.m.values()) fn(p); return; }
    for (let a = Math.floor(x0 / CH); a <= Math.floor(x1 / CH); a++) for (let b = Math.floor(z0 / CH); b <= Math.floor(z1 / CH); b++) { const l = this.file.get((a + 64) * 128 + b + 64); if (l) for (const p of l) fn(p); }
  }

  /**
   * The height a new piece stands on: that of whatever it is joined to, if the ground
   * allows it, otherwise the highest ground beneath it. In tenths of a metre.
   */
  base(t, L, x, z, d = 0) {
    const s = PIECES[t].slot, get = (S, l, a, b, e = 0) => this.m.get(keyOf(S, l, a, b, e));
    if (L > 0) {
      const q = s === 'E' ? get('E', L - 1, x, z, d) ?? get('F', L, x, z) ?? (d ? get('F', L, x - 1, z) : get('F', L, x, z - 1)) : s === 'C' ? get('F', L, x, z) : null;
      if (q) return q.b ?? B0;
      if (s === 'F') {
        for (const [a, b, e] of [[x, z, 0], [x, z + 1, 0], [x, z, 1], [x + 1, z, 1]]) { const w = get('E', L - 1, a, b, e); if (w) return w.b ?? B0; }
        for (const [a, b] of UP) { const f = get('F', L, x + a, z + b) ?? get('C', L - 1, x - a, z - b); if (f) return f.b ?? B0; }
      }
      return B0;
    }
    const [hi, lo] = lay(s, x, z, d);
    if (Math.abs(hi - CAMP_Y) < 0.3 && Math.abs(lo - CAMP_Y) < 0.3) return B0;
    const slack = s === 'E' ? 0.5 : 0.04, fits = (b) => hi <= b / 10 + slack && lo >= b / 10 - SINK;
    const near = s === 'E'
      ? (d ? [['F', x, z], ['F', x - 1, z], ['C', x, z], ['C', x - 1, z], ['E', x, z - 1, 1], ['E', x, z + 1, 1], ['E', x, z, 0], ['E', x - 1, z, 0], ['E', x, z + 1, 0], ['E', x - 1, z + 1, 0]]
        : [['F', x, z], ['F', x, z - 1], ['C', x, z], ['C', x, z - 1], ['E', x - 1, z, 0], ['E', x + 1, z, 0], ['E', x, z, 1], ['E', x, z - 1, 1], ['E', x + 1, z, 1], ['E', x + 1, z - 1, 1]])
      : [['F', x, z], ['C', x, z], ['E', x, z, 0], ['E', x, z + 1, 0], ['E', x, z, 1], ['E', x + 1, z, 1], ['F', x + 1, z], ['F', x - 1, z], ['F', x, z + 1], ['F', x, z - 1], ['C', x + 1, z], ['C', x - 1, z], ['C', x, z + 1], ['C', x, z - 1]];
    for (const [S, a, b, e] of near) { const q = get(S, 0, a, b, e); if (q && fits(q.b ?? B0)) return q.b ?? B0; }
    return Math.ceil((hi + 0.02) * 10);
  }

  get(slot, L, x, z, d = 0) { return this.m.get(keyOf(slot, L, x, z, d)); }
  /** Does an old building, a wreck or a rock stand where this piece was? Camps older than those ask. */
  ruin(q) { const [X, Z] = mid(q); return !!(siteAt(X + 0.1, Z + 0.1) || siteAt(X - 0.1, Z - 0.1)) || (q.L === 0 && this.#land(PIECES[q.t].slot, q.x, q.z, q.d ? 1 : 0) === BLOCKED); }
  /** Was the ground under this piece made level after it was built? */
  adrift(q) {
    const [X, Z] = mid(q);
    if (!builtUp(X, Z, 11) && roadDist(X, Z) > 6 && Math.hypot(X - PAD.x, Z - PAD.z) > PAD.r + 6) return false;
    const [hi, lo] = lay(PIECES[q.t].slot, q.x, q.z, q.d), b = (q.b ?? B0) / 10;
    return hi > b + 0.5 || lo < b - SINK - 0.05;
  }
  all() { return this.m.values(); }
  get size() { return this.m.size; }

  /** What the ground itself has against a piece. It never changes, so it is only asked once. */
  #land(s, x, z, d) {
    const k = keyOf(s, 0, x, z, d), was = LAND.get(k);
    if (was !== undefined) return was;
    const X = (x + (s === 'E' && d ? 0 : 0.5)) * CELL, Z = (z + (s === 'E' && !d ? 0 : 0.5)) * CELL, [hi, lo] = lay(s, x, z, d);
    let r = '';
    if (siteAt(X + 0.1, Z + 0.1) || siteAt(X - 0.1, Z - 0.1)) r = 'This belongs to the old building';
    else if (lo < 0.25) r = 'Too close to the sea';
    else if (hi - lo > SINK - 0.15) r = 'Too steep here';
    else if (Math.hypot(X - MARKET.x, Z - MARKET.z) < MARKET.r + 1) r = 'This ground belongs to the traders';
    else if (s === 'E') { for (const o of [-1.1, -0.4, 0.4, 1.1]) if (inTheWay(X + (d ? 0 : o), Z + (d ? o : 0), 0.2, lo, hi + 1.6)) r = BLOCKED; }
    else for (const [a, b] of [[0, 0], [0.8, 0.8], [-0.8, 0.8], [0.8, -0.8], [-0.8, -0.8]]) if (inTheWay(X + a, Z + b, 0.55, lo, hi + 1.2)) r = BLOCKED;
    LAND.set(k, r);
    return r;
  }

  /** Reason a piece cannot go here, or '' when it can. */
  why(t, L, x, z, d = 0) {
    const P = PIECES[t];
    if (!P) return 'Unknown piece';
    if (L < 0 || L >= LEVELS || (t === 'stairs' && L >= LEVELS - 1)) return 'Too high';
    if (x < -BN || z < -BN || x >= BN || z >= BN) return 'Too far out';
    if (P.ground && L > 0) return 'Needs the ground';
    if (this.get(P.slot, L, x, z, d)) return 'Something is already here';
    if (this.m.size >= MOST_PIECES) return 'The island can hold no more';
    if (this.pad) { const [X, Z] = mid({ t, x, z, d }); if (Math.hypot(X - PAD.x, Z - PAD.z) < PAD.r + 1.6) return 'Keep the landing place clear'; }
    if (L === 0) { const no = this.#land(P.slot, x, z, d); if (no) return no; }
    if (P.ground && this.get('F', 0, x, z)) return 'Needs bare earth';
    if (P.slot === 'F' && L === 0 && PIECES[this.get('C', 0, x, z)?.t]?.ground) return 'Something is already here';
    if (P.slot === 'C') {
      if (L === 0 && x === 0 && z === 0) return 'The campfire is here';
      if (L > 0 && !this.get('F', L, x, z)) return 'Needs a floor';
      if (t === 'stairs' && this.get('F', L + 1, x, z)) return 'The floor above is in the way';
      if (P.tower && this.count() >= MOST_TOWERS) return 'The island has no room for more towers';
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
    const seen = new Set([x * 256 + z]);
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
          const k = (a + dx) * 256 + b + dz;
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
    if (isTower(p.t)) { p.lv ||= 1; p.aim ||= 0; p.kills ||= 0; p.am ??= 100; }
    p.max ??= pieceHp(p.t, p.m, p.lv);
    p.hp ??= p.max;
    const o = placeOf(p);
    Object.assign(p, { cx: o.x, cy: o.y, cz: o.z, yaw: o.r });
    p.boxes = boxesOf(p);
    this.m.set(p.k, p);
    this.byId.set(p.id, p);
    const f = fileOf(p.cx, p.cz);
    (this.file.get(f) ?? this.file.set(f, new Set()).get(f)).add(p);
    this.ver++;
    return p;
  }

  remove(p) {
    if (this.m.get(p.k) === p) this.m.delete(p.k);
    this.byId.delete(p.id);
    const f = fileOf(p.cx, p.cz), l = this.file.get(f);
    if (l) { l.delete(p); if (!l.size) this.file.delete(f); }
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
    const s = siteAt(x, z);
    if (s) return Math.max(best, oldFloor(s, cx, cz, x, z, y, step));
    for (let L = 0; L < LEVELS; L++) {
      const f = this.get('F', L, cx, cz);
      if (f && f.cy <= y + step && f.cy > best) best = f.cy;
      const c = this.get('C', L, cx, cz);
      if (c?.t === 'stairs') {
        const [ux, uz] = UP[c.r];
        const t = Math.min(1, Math.max(0, ((x - c.cx) * ux + (z - c.cz) * uz) / CELL + 0.5));
        const h = c.cy + t * STOREY;
        if (h <= y + step + 0.25 && h > best) best = h;
      }
    }
    return best;
  }

  /** Lowest ceiling above y, for jumping. */
  ceiling(x, z, y) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), s = siteAt(x, z);
    let c = 1e9;
    if (s) {
      for (let L = Math.max(1, Math.floor((y - s.y) / STOREY)); L <= s.top + 1; L++) { const f = OLD.get(keyOf('F', L, cx, cz)); if (f && f.cy - 0.2 > y) return f.cy - 0.2; }
      return c;
    }
    for (let L = 1; L < LEVELS; L++) {
      const f = this.get('F', L, cx, cz);
      if (f && f.cy - 0.2 > y && f.cy - 0.2 < c) c = f.cy - 0.2;
    }
    return c;
  }

  #near(x, z, pad, fn, y0 = 0, y1 = 0) {
    if (this.craft && Math.abs(x - PAD.x) < 9 && Math.abs(z - PAD.z) < 9) fn(CRAFT);
    const s = siteNear(x, z);
    if (s) {
      const a0 = Math.floor((x - pad) / CELL), a1 = Math.floor((x + pad) / CELL), b0 = Math.floor((z - pad) / CELL), b1 = Math.floor((z + pad) / CELL);
      for (let L = Math.max(0, Math.floor((y0 - s.y) / STOREY)), M = Math.min(s.top, Math.floor((y1 - s.y) / STOREY)); L <= M; L++) for (let a = a0; a <= a1 + 1; a++) for (let b = b0; b <= b1 + 1; b++) {
        for (let d = 0; d < 2; d++) { const e = OLD.get(keyOf('E', L, a, b, d)); if (e) fn(e); }
        if (a <= a1 && b <= b1) { const c = OLD.get(keyOf('C', L, a, b)); if (c) fn(c); }
      }
    }
    if (!this.#ours(x, z, pad + 2)) return;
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

  /** Push a body out of walls. dead: zombies cannot use doors, unless somebody holds one open. Returns the piece touched. */
  push(p, r, y0, y1, dead = false) {
    let hit = null;
    this.#near(p.x, p.z, r + 0.4, (e) => {
      for (const o of e.boxes) {
        if ((o.door && (!dead || this.ajar.has(e))) || (o.gate !== undefined && this.open.has(o.gate))) continue;
        if (y1 < o.y0 || y0 > o.y1 - (o.step ?? 0.08)) continue;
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
    }, y0, y1);
    return hit;
  }

  /** Does something stand where a body wants to be? */
  blocked(x, z, y, r = 0.35) { return !!this.push({ x, z }, r, y + 0.1, y + 1.5, true); }

  /** How far along a line this wall or floor stands, its openings counted as solid; -1 when it is missed or only grazed. */
  #meet(p, o, d) {
    const s = slotOf(p), floor = s === 'F';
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
    const look = (p) => { const t = this.#meet(p, o, d); if (t >= 0 && t < best) best = t; };
    this.around(o[0] - len - 2, o[2] - len - 2, o[0] + len + 2, o[2] + len + 2, look);
    storeys(o, 1, look);
    return best;
  }

  /** Walls and floors of ours a straight line passes, together with the rest of each of those walls. Old walls stay out of it. */
  crossed(o, d, len) {
    const out = new Set(), all = [];
    this.around(o[0] - 13, o[2] - 13, o[0] + 13, o[2] + 13, (p) => all.push(p));
    for (const p of all) { const t = this.#meet(p, o, d); if (t >= 0 && t <= len) out.add(p); }
    // a wall is one thing to the eye: take its neighbours in the same line along
    for (const p of [...out]) for (const q of all) {
      if (slotOf(q) !== slotOf(p) || Math.abs(q.cx - o[0]) + Math.abs(q.cz - o[2]) > 13) continue;
      if (slotOf(p) === 'F' ? q.L === p.L : q.d === p.d && (p.d ? q.x === p.x : q.z === p.z)) out.add(q);
    }
    return out;
  }

  /** First piece a ray meets. open(p) says whether a door is standing open. */
  ray(ox, oy, oz, dx, dy, dz, max, open = null, skip = null) {
    let best = max, piece = null;
    const x1 = ox + dx * max, z1 = oz + dz * max, look = (p) => {
      if (skip?.has(p)) return;
      const rx = p.cx - ox, rz = p.cz - oz, ry = p.cy + 1.5 - oy;
      const b = rx * dx + ry * dy + rz * dz;
      if (b < -3 || b - 3 > best) return;
      if (rx * rx + ry * ry + rz * rz - b * b > 7.5) return;
      for (const o of p.shots) {
        if ((o.door && (open?.(p) || this.ajar.has(p))) || (o.gate !== undefined && this.open.has(o.gate))) continue;
        const t = rayBox(o, ox, oy, oz, dx, dy, dz);
        if (t > 0 && t < best) { best = t; piece = p; }
      }
    };
    this.around(Math.min(ox, x1) - 2.2, Math.min(oz, z1) - 2.2, Math.max(ox, x1) + 2.2, Math.max(oz, z1) + 2.2, look);
    for (const s of SITES) {
      // through the building at all? and between which storeys
      const a = span(ox, dx, s.cx - s.w * 1.5 - 0.3, s.cx + s.w * 1.5 + 0.3, 0, best), b = a && span(oz, dz, s.cz - s.d * 1.5 - 0.3, s.cz + s.d * 1.5 + 0.3, a[0], a[1]), c = b && span(oy, dy, s.y - 0.3, s.y + s.h + 1.3, b[0], b[1]);
      if (!c) continue;
      const y0 = oy + dy * c[0], y1 = oy + dy * c[1], l = OLDL[s.i - 1];
      for (let L = Math.max(0, Math.floor((Math.min(y0, y1) - s.y) / STOREY)), M = Math.min(l.length - 1, Math.floor((Math.max(y0, y1) - s.y + 0.25) / STOREY)); L <= M; L++) for (const p of l[L]) look(p);
    }
    return { t: best, piece };
  }

  /** Is the straight line between two points free of walls? */
  clear(x0, y0, z0, x1, y1, z1) {
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, l = Math.hypot(dx, dy, dz) || 1;
    return !this.ray(x0, y0, z0, dx / l, dy / l, dz / l, l).piece;
  }
}

// ------------------------------------------------------------ the old buildings --
/** The part of a line, from t0 to t1, that lies between two planes; null when there is none. */
function span(o, d, a, b, t0, t1) {
  if (Math.abs(d) < 1e-9) return o < a || o > b ? null : [t0, t1];
  let p = (a - o) / d, q = (b - o) / d;
  if (p > q) [p, q] = [q, p];
  p = Math.max(p, t0); q = Math.min(q, t1);
  return p > q ? null : [p, q];
}
/** Parts of the building around a point, on its storey and the ones next to it. */
function storeys(o, more, fn) {
  const s = siteNear(o[0], o[2]);
  if (!s) return;
  const l = OLDL[s.i - 1], L = Math.floor((o[1] - s.y) / STOREY);
  for (let k = Math.max(0, L - more); k <= Math.min(l.length - 1, L + more); k++) for (const p of l[k]) fn(p);
}
/** Highest floor or step of an old building that a body at height y can stand on. */
function oldFloor(s, cx, cz, x, z, y, step) {
  let best = -99;
  for (let L = Math.min(s.top + 1, Math.floor((y + step - s.y) / STOREY)); L >= 0; L--) {
    const f = OLD.get(keyOf('F', L, cx, cz)), c = OLD.get(keyOf('C', L, cx, cz));
    if (f && f.cy <= y + step) best = f.cy;
    if (c?.t === 'stairs') {
      const [ux, uz] = UP[c.r], h = c.cy + Math.min(1, Math.max(0, ((x - c.cx) * ux + (z - c.cz) * uz) / CELL + 0.5)) * STOREY;
      if (h <= y + step + 0.25 && h > best) best = h;
    }
    if (best > -99) break;
  }
  return best;
}
const EDGES = { '#': 'wall', W: 'window', D: 'door', O: 'door', X: 'door', S: 'door', G: 'wall', P: 'barricade' };
/** Every part of every old building, by slot, and by building and storey. */
const OLD = new Map();
export const OLDL = SITES.map((s) => Array.from({ length: s.top + 2 }, () => []));
function raise(s) {
  const put = (p) => {
    const E = p.slot === 'E', y = s.y + p.L * STOREY;
    Object.assign(p, { old: s.i, site: s, m: 'stone', b: Math.round(s.y * 10), id: 0, hp: 1, max: 1, f: 0 }, E ? { cx: (p.x + (p.d ? 0 : 0.5)) * CELL, cy: y, cz: (p.z + (p.d ? 0.5 : 0)) * CELL, yaw: p.d ? Math.PI / 2 : 0 } : { cx: (p.x + 0.5) * CELL, cy: y, cz: (p.z + 0.5) * CELL, yaw: (p.r ?? 0) * Math.PI / 2 });
    p.k = keyOf(p.slot, p.L, p.x, p.z, p.d);
    p.boxes = oldBoxes(p);
    OLD.set(p.k, p);
    OLDL[s.i - 1][p.L].push(p);
  };
  for (const q of s.lv) {
    // the wall at the head of the stairs ends under the feet of whoever comes up
    const [hx, hz] = q.stair ? UP[q.stair.r] : [0, 0], head = (x, z, d) => !!q.stair && (d ? hx && z === q.stair.z && x === q.stair.x + (hx > 0 ? 1 : 0) : hz && x === q.stair.x && z === q.stair.z + (hz > 0 ? 1 : 0));
    for (const [x, z] of q.floor) put({ t: 'floor', slot: 'F', L: q.L, x: s.x + x, z: s.z + z, d: 0 });
    for (let z = 0; z <= s.d; z++) for (let x = 0; x < s.w; x++) { const k = q.ex[z * s.w + x]; if (EDGES[k]) put({ t: EDGES[k], as: k, slot: 'E', L: q.L, x: s.x + x, z: s.z + z, d: 0, head: head(x, z, 0) }); }
    for (let z = 0; z < s.d; z++) for (let x = 0; x <= s.w; x++) { const k = q.ez[z * (s.w + 1) + x]; if (EDGES[k]) put({ t: EDGES[k], as: k, slot: 'E', L: q.L, x: s.x + x, z: s.z + z, d: 1, head: head(x, z, 1) }); }
    if (q.stair) put({ t: 'stairs', slot: 'C', L: q.L, x: s.x + q.stair.x, z: s.z + q.stair.z, d: 0, r: q.stair.r });
    for (const o of q.things) put({ t: 'thing', as: o.k, slot: 'C', L: q.L, x: s.x + o.x, z: s.z + o.z, d: 0, r: o.r, box: o.b, v: o.v });
  }
  if (s.kind !== 'tower') for (let x = 0; x < s.w; x++) for (let z = 0; z < s.d; z++) put({ t: 'floor', slot: 'F', L: s.top + 1, x: s.x + x, z: s.z + z, d: 0, lid: true });
}
/** Half the width of an opening. */
export const GAP = { D: 0.68, S: 0.68, O: 0.74, X: 1.15, G: 1.0 };
function oldBoxes(p) {
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw), y = p.cy, B = (lx, lz, hx, hz, y0, y1, extra) => ({ x: p.cx + lx * c + lz * s, z: p.cz - lx * s + lz * c, hx, hz, c, s, y0: y + y0, y1: y + y1, ...extra });
  let b, shots = null;
  const g = GAP[p.as];
  if (g) {
    const w = (1.5 - g) / 2, k = p.as === 'G' ? gateOf(p.site, p.L) : p.as === 'X' && p.site.after ? gateOf(p.site, FRONT) : undefined;
    b = [B(-g - w, 0, w, TH, 0, 3), B(g + w, 0, w, TH, 0, 3)];
    if (k !== undefined) { b.push(B(0, 0, g, TH, 0, 3, { gate: k })); p.gate = k; }
    if (p.as === 'S') b.push(B(0, 0, g, TH, 0, 2.28, { door: true }));
    shots = [...b, B(0, 0, g, TH, 2.28, 3)];
  } else if (p.t === 'wall' || p.t === 'window') b = [B(0, 0, 1.5, TH, 0, 3, p.head ? { step: 0.8 } : null)];
  else if (p.t === 'barricade') b = [B(0, 0, 1.5, 0.15, -0.3, 1.05)];
  else if (p.t === 'floor') { b = []; shots = [B(0, 0, 1.5, 1.5, -0.2, 0)]; }
  else if (p.t === 'stairs') { b = [B(0, 0, 1.4, 1.5, 0, 3, { ramp: true })]; shots = [B(0, 0.9, 1.4, 0.6, 1.2, 2.4), B(0, 0, 1.4, 0.4, 0.6, 1.4)]; }
  else b = p.box ? [B(p.box[0], p.box[1], p.box[2], p.box[3], 0, p.box[4])] : [];
  p.shots = shots ?? b;
  return b;
}
void THINGS;

/** Cabin and tail of what lands on the pad, for whoever walks into it. */
const CRAFT = { t: 'craft', old: 1, r: 0, cx: PAD.x, cy: PAD.y, cz: PAD.z, boxes: [[0, 0.35, 1.12, 2.3, 0.35, 2.7], [0, -4.4, 0.28, 2.5, 1.2, 2.5]].map(([lx, lz, hx, hz, y0, y1]) => { const c = Math.cos(PAD.yaw), s = Math.sin(PAD.yaw); return { x: PAD.x + lx * c + lz * s, z: PAD.z - lx * s + lz * c, hx, hz, c, s, y0: PAD.y + y0, y1: PAD.y + y1 }; }) };
const LAND = new Map(), BLOCKED = 'Something is in the way'; // what the ground says about each slot
export const MOST_TOWERS = 24;
/** Enough for a town. More would only make every phone slower. */
export const MOST_PIECES = 2500;

/** Movement boxes; also fills p.shots with the boxes that stop bullets. */
function boxesOf(p) {
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw), y = p.cy;
  const B = (lx, lz, hx, hz, y0, y1, extra) => ({ x: p.cx + lx * c + lz * s, z: p.cz - lx * s + lz * c, hx, hz, c, s, y0: y + y0, y1: y + y1, ...extra });
  let b, shots = null;
  const low = p.L === 0 && (p.b ?? B0) !== B0 ? -SINK : 0; // on a slope the footing closes the gap below
  switch (p.t) {
    case 'wall': b = [B(0, 0, 1.5, TH, low, 3)]; break;
    case 'window':
      b = [B(0, 0, 1.5, TH, low, 3)];
      shots = [B(0, 0, 1.5, TH, low, 1.05), B(0, 0, 1.5, TH, 1.95, 3), B(-1.06, 0, 0.44, TH, 1.05, 1.95), B(1.06, 0, 0.44, TH, 1.05, 1.95)];
      break;
    case 'door':
      b = [B(-1.09, 0, 0.41, TH, low, 3), B(1.09, 0, 0.41, TH, low, 3), B(0, 0, 0.68, TH, 0, 2.28, { door: true })];
      if (low) b.push(B(0, 0, 0.68, TH, low, 0, { step: 0.75 }));
      shots = [...b, B(0, 0, 0.68, TH, 2.28, 3)];
      break;
    case 'barricade': b = [B(0, 0, 1.45, 0.24, 0, 1.0)]; break;
    case 'floor': // on a slope the foundation is a step up, or a wall
      b = p.L === 0 && (p.b ?? B0) !== B0 ? [B(0, 0, 1.48, 1.48, -SINK, 0, { step: 0.75 })] : [];
      shots = [B(0, 0, 1.5, 1.5, -0.2, 0)];
      break;
    case 'stairs': b = [B(0, 0, 1.4, 1.5, 0, 3, { ramp: true })]; shots = [B(0, 0.9, 1.4, 0.6, 1.2, 2.4), B(0, 0, 1.4, 0.4, 0.6, 1.4)]; break;
    case 'lamp': b = [B(0, 0, 0.12, 0.12, 0, 2.6)]; break;
    case 'aid': b = [B(0, 0, 0.6, 0.36, 0, 1.1)]; break;
    // furniture stands against the back of its cell
    case 'bed': b = [B(0, -0.35, 0.55, 1.05, 0, 0.62)]; break;
    case 'chest': b = [B(0, -1.0, 0.6, 0.36, 0, 0.75)]; break;
    case 'cupboard': b = [B(0, -1.12, 0.62, 0.28, 0, 2.0)]; break;
    case 'stove': b = [B(0, -0.98, 0.58, 0.42, 0, 1.0)]; shots = [B(0, -0.98, 0.58, 0.42, 0, 1.0)]; break;
    case 'table': b = [B(0, 0, 0.8, 0.48, 0, 0.8)]; break;
    case 'radio': b = [B(0, -1.05, 0.5, 0.32, 0, 1.05)]; break;
    case 'bench': b = [B(0, -0.95, 0.95, 0.4, 0, 1.0)]; break;
    case 'barrel': b = [B(0, -0.75, 0.5, 0.5, 0, 1.25)]; break;
    case 'well': b = [B(0, 0, 0.85, 0.85, 0, 1.0)]; break;
    case 'plot': b = []; shots = []; break;
    case 'turret': case 'flame': case 'harpoon': case 'mortar': case 'coil': case 'frost': b = [B(0, 0, 0.5, 0.5, 0, 1.3)]; shots = [B(0, 0, 0.4, 0.4, 0, 0.8)]; break;
    default: b = []; shots = [];
  }
  p.shots = shots ?? b;
  return b;
}
SITES.forEach(raise);
/** The doors of the safe rooms. */
export const STEEL = OLDL.flat(2).filter((p) => p.as === 'S');
/** The shutters, and the front doors that are nailed shut. */
export const GATES = OLDL.flat(2).filter((p) => p.gate !== undefined);
