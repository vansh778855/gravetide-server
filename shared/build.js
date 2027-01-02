/**
 * What the survivors have built. Pieces snap to a 3 m grid laid over the whole island:
 * E on cell edges, F as floors, C inside a cell, V at the corners, R as roofs. Two slots are
 * finer: D stands anywhere, counted in eighths of a metre, H hangs on one side of a wall.
 * Used for placement rules, collision, bullets and support. Every piece knows the height of
 * the ground it was begun on (b, in tenths of a metre), and what is joined to it shares that height.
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
const SOLID = { wood: 0.15, metal: 0.13, stone: 0.23, brick: 0.21 }; // and of what one sees of it
const CH = 12; // metres to a side of the squares pieces are filed under
const fileOf = (x, z) => (Math.floor(x / CH) + 64) * 128 + Math.floor(z / CH) + 64;
export const TYPES = Object.keys(PIECES);

const SL = { E: 0, F: 1, C: 2, R: 3, H: 4, V: 6 }, FINE = 1 << 27;
/** Slot D counts in so many steps to a metre. */
export const PER = 8;
/**
 * Unique integer for a grid slot. d matters only for edges: 0 along x, 1 along z; f only for what
 * hangs on them: 0 the side toward +z or +x, 1 the other. Slot D has numbers of its own.
 */
export const keyOf = (slot, L, x, z, d = 0, f = 0) => (slot === 'D' ? FINE + ((((L << 12) | (x + 2048)) << 12) | (z + 2048))
  : (((((((SL[slot] + (slot === 'H' && f ? 1 : 0)) << 4) | L) << 7) | (x + BN)) << 7 | (z + BN)) << 1) | (slot === 'E' || slot === 'H' ? d : 0));
const slotOf = (p) => p.slot ?? PIECES[p.t].slot;
/** The key of a piece, or of the place a lost one stood. */
export const keyFor = (q) => keyOf(PIECES[q.t].slot, q.L, q.x, q.z, q.d, q.f);
/** The middle of the slot a piece takes. */
export const mid = (q) => {
  const s = PIECES[q.t].slot, e = s === 'E' || s === 'H';
  if (s === 'D') return [q.x / PER, q.z / PER];
  return [(q.x + (s === 'V' || (e && q.d) ? 0 : 0.5)) * CELL, (q.z + (s === 'V' || (e && !q.d) ? 0 : 0.5)) * CELL];
};
/** The cell a finer place lies in. */
export const inCell = (q) => Math.floor(q / (CELL * PER));

/** Highest and lowest ground under a slot. */
const HL = [0, 0];
function lay(slot, x, z, d) {
  let hi = -99, lo = 99;
  const at = (a, b) => { const h = groundY(a * CELL, b * CELL); if (h > hi) hi = h; if (h < lo) lo = h; };
  if (slot === 'V') at(x, z);
  else if (slot === 'D') for (const [a, b] of [[0, 0], [0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]]) at((x / PER + a) / CELL, (z / PER + b) / CELL);
  else if (slot === 'E') for (let i = 0; i <= 2; i++) at(x + (d ? 0 : i / 2), z + (d ? i / 2 : 0));
  else for (let i = 0; i <= 2; i++) for (let j = 0; j <= 2; j++) at(x + i / 2, z + j / 2);
  HL[0] = hi; HL[1] = lo;
  return HL;
}

/** How far the faces of a wall stand from its middle: the front, then the back. */
export const FACE = { wood: [0.056, 0.10], stone: [0.205, 0.205], brick: [0.165, 0.165], metal: [0.056, 0.085] };
/** Centre, yaw and height of a piece for drawing and collision. w, wf: what the wall it hangs on is made of, and whether that is turned round. */
export function placeOf(p) {
  const y = (p.b ?? B0) / 10 + p.L * STOREY, s = PIECES[p.t].slot;
  if (s === 'E' || s === 'H') {
    const o = s === 'H' ? (p.f ? -1 : 1) * FACE[p.w ?? 'wood'][(p.f ? 1 : 0) ^ (p.wf ? 1 : 0)] : 0;
    return p.d === 0 ? { x: (p.x + 0.5) * CELL, y, z: p.z * CELL + o, r: p.f ? Math.PI : 0 } : { x: p.x * CELL + o, y, z: (p.z + 0.5) * CELL, r: p.f ? -Math.PI / 2 : Math.PI / 2 };
  }
  if (s === 'V') return { x: p.x * CELL, y, z: p.z * CELL, r: 0 };
  if (s === 'D') return { x: p.x / PER, y: y + (p.L === 0 && p.on ? 0.05 : 0), z: p.z / PER, r: (p.r ?? 0) * Math.PI / 4 };
  return { x: (p.x + 0.5) * CELL, y: y + (p.t === 'floor' && p.L === 0 ? 0.05 : 0), z: (p.z + 0.5) * CELL, r: (p.r ?? 0) * Math.PI / 2 };
}

export const UP = [[0, 1], [1, 0], [0, -1], [-1, 0]]; // climb direction of stairs by rotation
/** How far up a flight of stairs a point lies, from 0 at the foot to 1. A ladder does it in half the way. */
const flight = (p, x, z) => { const [ux, uz] = UP[p.r], a = (x - p.cx) * ux + (z - p.cz) * uz; return p.t === 'ladder' ? (a - 0.1) / 1.4 : a / CELL + 0.5; };
const RUNG = 0.62; // half the width of a ladder
const climbs = (p) => !!p && (p.t === 'stairs' || p.t === 'ladder');

/** A roof climbs this much every one and a half metres, and stops climbing after so many. It lies a little above the walls, or their tops would show through. */
export const RISE = 0.9, RIDGE = 4, LIFT = 0.14;
/** How high a roof stands over its own foot at a point of its cell. */
export function slope(p, x, z) {
  const u = Math.min(1.9999, Math.max(0, (x - p.x * CELL) / 1.5)), v = Math.min(1.9999, Math.max(0, (z - p.z * CELL) / 1.5)), a = u | 0, c = v | 0, f = u - a, g = v - c, i = c * 3 + a, q = p.q, A = q[i], B = q[i + 1], C = q[i + 3], D = q[i + 4];
  // each quarter is two triangles; they meet in the corner that differs from the rest
  return (B === C ? (f > g ? A + (B - A) * f + (D - B) * g : A + (C - A) * g + (D - C) * f) : f + g < 1 ? A + (B - A) * f + (C - A) * g : D + (C - D) * (1 - f) + (B - D) * (1 - g)) * RISE + LIFT;
}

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
    this.deco = new Map(); // cell -> things that stand in it or reach into it
    this.nD = this.nV = this.nR = this.nC = 0; // furniture, pillars, roofs, ladders
    this.roofVer = 0;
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
    if (s === 'H') return get('E', L, x, z, d)?.b ?? B0;
    if (s === 'D') { const f = get('F', L, inCell(x), inCell(z)); if (f || L > 0) return f?.b ?? B0; const h = groundY(x / PER, z / PER); return Math.abs(h - CAMP_Y) < 0.06 ? B0 : Math.floor(h * 10); }
    if (L > 0) {
      const q = s === 'E' ? get('E', L - 1, x, z, d) ?? get('F', L, x, z) ?? (d ? get('F', L, x - 1, z) : get('F', L, x, z - 1)) : s === 'C' ? get('F', L, x, z)
        : s === 'V' ? get('V', L - 1, x, z) ?? get('F', L, x, z) ?? get('F', L, x - 1, z) ?? get('F', L, x, z - 1) ?? get('F', L, x - 1, z - 1) : s === 'R' ? get('F', L, x, z) : get('R', L, x, z);
      if (q) return q.b ?? B0;
      if (s === 'F' || s === 'R') {
        for (const [a, b, e] of [[x, z, 0], [x, z + 1, 0], [x, z, 1], [x + 1, z, 1]]) { const w = get('E', L - 1, a, b, e); if (w) return w.b ?? B0; }
        for (const [a, b] of [[x, z], [x + 1, z], [x, z + 1], [x + 1, z + 1]]) { const w = get('V', L - 1, a, b); if (w) return w.b ?? B0; }
        for (const [a, b] of UP) { const f = get('F', L, x + a, z + b) ?? get('R', L, x + a, z + b) ?? (s === 'F' ? get('C', L - 1, x - a, z - b) : null); if (f) return f.b ?? B0; }
      }
      return B0;
    }
    const [hi, lo] = lay(s, x, z, d);
    if (Math.abs(hi - CAMP_Y) < 0.3 && Math.abs(lo - CAMP_Y) < 0.3) return B0;
    const slack = s === 'E' || s === 'V' ? 0.5 : 0.04, fits = (b) => hi <= b / 10 + slack && lo >= b / 10 - SINK;
    const near = s === 'V' ? [['F', x, z], ['F', x - 1, z], ['F', x, z - 1], ['F', x - 1, z - 1], ['E', x, z, 0], ['E', x - 1, z, 0], ['E', x, z, 1], ['E', x, z - 1, 1], ['V', x + 1, z], ['V', x - 1, z], ['V', x, z + 1], ['V', x, z - 1]]
      : s === 'E'
      ? (d ? [['F', x, z], ['F', x - 1, z], ['C', x, z], ['C', x - 1, z], ['E', x, z - 1, 1], ['E', x, z + 1, 1], ['E', x, z, 0], ['E', x - 1, z, 0], ['E', x, z + 1, 0], ['E', x - 1, z + 1, 0]]
        : [['F', x, z], ['F', x, z - 1], ['C', x, z], ['C', x, z - 1], ['E', x - 1, z, 0], ['E', x + 1, z, 0], ['E', x, z, 1], ['E', x, z - 1, 1], ['E', x + 1, z, 1], ['E', x + 1, z - 1, 1]]).concat([['V', x, z], d ? ['V', x, z + 1] : ['V', x + 1, z]])
      : [['F', x, z], ['C', x, z], ['E', x, z, 0], ['E', x, z + 1, 0], ['E', x, z, 1], ['E', x + 1, z, 1], ['F', x + 1, z], ['F', x - 1, z], ['F', x, z + 1], ['F', x, z - 1], ['C', x + 1, z], ['C', x - 1, z], ['C', x, z + 1], ['C', x, z - 1]];
    for (const [S, a, b, e] of near) { const q = get(S, 0, a, b, e); if (q && fits(q.b ?? B0)) return q.b ?? B0; }
    return Math.ceil((hi + 0.02) * 10);
  }

  get(slot, L, x, z, d = 0, f = 0) { return this.m.get(keyOf(slot, L, x, z, d, f)); }
  /** Does an old building, a wreck or a rock stand where this piece was? Camps older than those ask. */
  ruin(q) { const [X, Z] = mid(q); return !!(siteAt(X + 0.1, Z + 0.1) || siteAt(X - 0.1, Z - 0.1)) || (q.L === 0 && PIECES[q.t].slot !== 'H' && this.#land(PIECES[q.t].slot, q.x, q.z, q.d ? 1 : 0) === BLOCKED); }
  /** Was the ground under this piece made level after it was built? */
  adrift(q) {
    const [X, Z] = mid(q);
    if ('HR'.includes(PIECES[q.t].slot)) return false; // they follow the walls
    if (!builtUp(X, Z, 11) && roadDist(X, Z) > 6 && Math.hypot(X - PAD.x, Z - PAD.z) > PAD.r + 6) return false;
    const [hi, lo] = lay(PIECES[q.t].slot, q.x, q.z, q.d), b = (q.b ?? B0) / 10;
    return hi > b + 0.5 || lo < b - SINK - 0.05;
  }
  all() { return this.m.values(); }
  get size() { return this.m.size; }

  /** What the ground itself has against a piece. It never changes, so it is only asked once. */
  #land(s, x, z, d) {
    const k = keyOf(s, 0, x, z, d), was = LAND.get(k), fine = s === 'D', post = s === 'V';
    if (was !== undefined) return was;
    const X = fine ? x / PER : (x + (post || (s === 'E' && d) ? 0 : 0.5)) * CELL, Z = fine ? z / PER : (z + (post || (s === 'E' && !d) ? 0 : 0.5)) * CELL, [hi, lo] = lay(s, x, z, d);
    let r = '';
    if (siteAt(X + 0.1, Z + 0.1) || siteAt(X - 0.1, Z - 0.1)) r = 'This belongs to the old building';
    else if (lo < 0.25) r = 'Too close to the sea';
    else if (hi - lo > SINK - 0.15) r = 'Too steep here';
    else if (Math.hypot(X - MARKET.x, Z - MARKET.z) < MARKET.r + 1) r = 'This ground belongs to the traders';
    else if (fine || post) r = inTheWay(X, Z, 0.3, lo, hi + 1.2) ? BLOCKED : '';
    else if (s === 'E') { for (const o of [-1.1, -0.4, 0.4, 1.1]) if (inTheWay(X + (d ? 0 : o), Z + (d ? o : 0), 0.2, lo, hi + 1.6)) r = BLOCKED; }
    else for (const [a, b] of [[0, 0], [0.8, 0.8], [-0.8, 0.8], [0.8, -0.8], [-0.8, -0.8]]) if (inTheWay(X + a, Z + b, 0.55, lo, hi + 1.2)) r = BLOCKED;
    if (!fine) LAND.set(k, r);
    return r;
  }

  /** Reason a piece cannot go here, or '' when it can. f: the side of the wall it hangs on; r: which way it is turned. Both only for the finer slots. */
  why(t, L, x, z, d = 0, f = 0, r = 0) {
    const P = PIECES[t];
    if (!P) return 'Unknown piece';
    if (L < 0 || L >= LEVELS + (P.slot === 'R' ? 1 : 0) || (P.climb && L >= LEVELS - 1)) return 'Too high';
    if (P.slot === 'D') return this.#whyHere(P, t, L, x, z, r);
    if (x < -BN || z < -BN || x >= BN || z >= BN) return 'Too far out';
    if (P.ground && L > 0) return 'Needs the ground';
    if (this.get(P.slot, L, x, z, d, f)) return 'Something is already here';
    if (this.m.size >= MOST_PIECES) return 'The island can hold no more';
    if (this.pad) { const [X, Z] = mid({ t, x, z, d }); if (Math.hypot(X - PAD.x, Z - PAD.z) < PAD.r + 1.6) return 'Keep the landing place clear'; }
    if (P.slot === 'H') {
      const w = this.get('E', L, x, z, d);
      return P.on === 'open' ? (w && (w.t === 'window' || w.t === 'glass') ? '' : 'Needs a window') : w?.t === 'wall' ? '' : 'Needs a plain wall';
    }
    if (P.slot === 'R') return this.#whyRoof(L, x, z);
    if (L === 0) { const no = this.#land(P.slot, x, z, d); if (no) return no; }
    if (this.nR && L > 0) {
      const R = (a, b, l = L) => !!this.get('R', l, a, b), over = 'The roof is in the way';
      if (P.slot === 'C' ? R(x, z) : P.slot === 'E' ? R(x, z) && (d ? R(x - 1, z) : R(x, z - 1)) : P.slot === 'F' ? L > 1 && R(x, z, L - 1) : R(x, z) || R(x - 1, z) || R(x, z - 1) || R(x - 1, z - 1)) return over;
    }
    if (this.nD && P.slot !== 'F' && this.#cramped(t, L, x, z, d, r)) return 'Furniture is in the way';
    if (P.slot === 'V') return L === 0 || this.get('V', L - 1, x, z) || this.get('F', L, x, z) || this.get('F', L, x - 1, z) || this.get('F', L, x, z - 1) || this.get('F', L, x - 1, z - 1) ? '' : 'Needs a floor or a pillar below';
    if (P.ground && this.get('F', 0, x, z)) return 'Needs bare earth';
    if (P.slot === 'F' && L === 0 && PIECES[this.get('C', 0, x, z)?.t]?.ground) return 'Something is already here';
    if (P.slot === 'C') {
      if (L === 0 && x === 0 && z === 0) return 'The campfire is here';
      if (L > 0 && !this.get('F', L, x, z)) return 'Needs a floor';
      if (P.climb && this.get('F', L + 1, x, z)) return 'The floor above is in the way';
      if (P.climb && this.get('R', L + 1, x, z)) return 'The roof above is in the way';
      if (P.tower && this.count() >= MOST_TOWERS) return 'The island has no room for more towers';
      if (t === 'mortar') for (let l = L + 1; l <= LEVELS; l++) if (this.get('F', l, x, z) || this.get('R', l, x, z)) return 'Needs open sky above';
    }
    if (P.slot === 'F') {
      if (L > 0 && climbs(this.get('C', L - 1, x, z))) return 'Stairs need this gap';
      if (L > 0 && this.#reach(x, z, L) > 2) return 'Needs a wall underneath';
    }
    if (P.slot === 'E' && L > 0 && !this.#edgeHeld(L, x, z, d)) return 'Needs a wall or floor below';
    return '';
  }

  /** Roofs lie on walls, on pillars, or on a floor of their own height. */
  #whyRoof(L, x, z) {
    if (L === 0) return 'Needs walls underneath';
    const c = this.get('C', L - 1, x, z);
    if (climbs(c)) return 'Stairs need this gap';
    for (let l = L - 1; l >= 0; l--) if (this.get('C', l, x, z)?.t === 'mortar') return 'The mortar needs open sky';
    if (this.get('F', L + 1, x, z) || this.get('C', L, x, z)) return 'Something stands in the way up there';
    for (const [a, b, d, u, v] of [[x, z, 0, x, z - 1], [x, z + 1, 0, x, z + 1], [x, z, 1, x - 1, z], [x + 1, z, 1, x + 1, z]]) if (this.get('E', L, a, b, d) && this.get('R', L, u, v)) return 'A wall is in the way up there';
    for (const [a, b] of [[x, z], [x + 1, z], [x, z + 1], [x + 1, z + 1]]) if (this.get('V', L, a, b)) return 'A pillar is in the way up there';
    for (const q of this.deco.get(x * 4096 + z) ?? []) if (q.L === L) return 'Furniture is in the way up there';
    return this.get('F', L, x, z) || this.#reach(x, z, L) <= 2 ? '' : 'Needs a wall or a pillar close by';
  }

  /** Furniture goes wherever there is a floor or level ground and nothing else stands. */
  #whyHere(P, t, L, x, z, r) {
    const X = x / PER, Z = z / PER, cx = inCell(x), cz = inCell(z), under = this.get('F', L, cx, cz);
    if (cx < -BN || cz < -BN || cx >= BN || cz >= BN) return 'Too far out';
    if (this.get('D', L, x, z)) return 'Something is already here';
    if (this.m.size >= MOST_PIECES || this.nD >= MOST_DECOR) return 'The island can hold no more';
    if (this.pad && Math.hypot(X - PAD.x, Z - PAD.z) < PAD.r + 1) return 'Keep the landing place clear';
    if (!under) { if (L > 0) return 'Needs a floor'; const no = this.#land('D', x, z, 0); if (no) return no; if (Math.hypot(X - 1.5, Z - 1.5) < 1.6) return 'The campfire is here'; }
    if (this.nR && this.get('R', L, cx, cz)) return 'No room under the roof';
    const c = this.get('C', L, cx, cz);
    if (c && !P.flat && (c.t === 'spikes' || c.t === 'plot' || c.t === 'aid')) return 'Something is already here';
    if (c && P.flat && (climbs(c) || c.t === 'plot')) return 'Something is already here';
    const me = boxesOf({ t, L, x, z, r, cx: X, cy: 0, cz: Z, yaw: r * Math.PI / 4 }, true)[0];
    // a big thing must not hang over the edge of its floor
    if (L > 0) for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const u = a * (me.hx - 0.1), v = b * (me.hz - 0.1); if (!this.get('F', L, Math.floor((X + u * me.c + v * me.s) / CELL), Math.floor((Z - u * me.s + v * me.c) / CELL))) return 'Needs a floor'; }
    let no = '';
    this.around(X - 3, Z - 3, X + 3, Z + 3, (p) => {
      if (no || p.L !== L) return;
      const s = PIECES[p.t].slot;
      if (s === 'H' || s === 'F' || s === 'R' || (s === 'D' ? !!PIECES[p.t].flat !== !!P.flat : P.flat && s === 'C' && !climbs(p))) return;
      for (const o of s === 'D' ? boxesOf(p, true) : p.boxes) if (touch(me, o)) { no = s === 'D' ? 'Something is already here' : 'No room here'; return; }
    });
    return no;
  }

  /** Would a wall, a pillar or a bigger thing run through the furniture? */
  #cramped(t, L, x, z, d, r) {
    const q = { t, L, x, z, d, r: r & 3, f: 0, m: 'wood', b: this.base(t, L, x, z, d) }, o = placeOf(q), l = boxesOf({ ...q, cx: o.x, cy: o.y, cz: o.z, yaw: o.r }), out = new Set();
    for (let a = Math.floor((o.x - 1.6) / CELL); a <= Math.floor((o.x + 1.6) / CELL); a++) for (let b = Math.floor((o.z - 1.6) / CELL); b <= Math.floor((o.z + 1.6) / CELL); b++) for (const p of this.deco.get(a * 4096 + b) ?? []) if (p.L === L && !PIECES[p.t].flat) out.add(p);
    for (const p of out) for (const a of l) for (const b of p.boxes) if (touch(a, b)) return true;
    return false;
  }

  #edgeHeld(L, x, z, d) {
    const w = this.get('E', L - 1, x, z, d);
    if (w && w.t !== 'fence' && w.t !== 'gate') return true;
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
          if (q && q !== skip && !PIECES[q.t].low) return n;
        }
        if (this.nV) for (const [ex, ez] of [[a, b], [a + 1, b], [a, b + 1], [a + 1, b + 1]]) if (this.get('V', L - 1, ex, ez)) return n;
        for (const [dx, dz] of UP) {
          const s = this.get('C', L - 1, a - dx, b - dz);
          if (n === 0 && climbs(s) && UP[s.r][0] === dx && UP[s.r][1] === dz) return 1;
          const k = (a + dx) * 256 + b + dz;
          if (seen.has(k) || !(this.get('F', L, a + dx, b + dz) || (this.nR && this.get('R', L, a + dx, b + dz)))) continue;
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
    p.k = keyFor(p);
    p.id ??= this.nextId++;
    this.nextId = Math.max(this.nextId, p.id + 1);
    if (isTower(p.t)) { p.lv ||= 1; p.aim ||= 0; p.kills ||= 0; p.am ??= 100; }
    p.max ??= pieceHp(p.t, p.m, p.lv);
    p.hp ??= p.max;
    if (P.slot === 'D') p.on = this.get('F', p.L, inCell(p.x), inCell(p.z)) ? 1 : 0;
    const wall = P.slot === 'H' ? this.get('E', p.L, p.x, p.z, p.d) : null;
    if (wall) { p.w = wall.m; p.wf = wall.f; }
    const o = placeOf(p);
    Object.assign(p, { cx: o.x, cy: o.y, cz: o.z, yaw: o.r });
    p.boxes = boxesOf(p);
    this.m.set(p.k, p);
    this.byId.set(p.id, p);
    const f = fileOf(p.cx, p.cz);
    (this.file.get(f) ?? this.file.set(f, new Set()).get(f)).add(p);
    if (P.slot === 'D') { this.nD++; this.#cells(p, (k) => (this.deco.get(k) ?? this.deco.set(k, new Set()).get(k)).add(p)); }
    else if (P.slot === 'V') this.nV++;
    else if (P.slot === 'R') { this.nR++; this.roofVer++; }
    else if (p.t === 'ladder') this.nC++;
    this.ver++;
    if (P.slot === 'E') this.dress(p); else if (wall) this.dress(wall);
    return p;
  }

  /** The cells a thing stands in or reaches into. */
  #cells(p, fn) {
    const [a, b] = PIECES[p.t].foot, r = Math.hypot(a, b);
    for (let i = Math.floor((p.cx - r) / CELL); i <= Math.floor((p.cx + r) / CELL); i++) for (let j = Math.floor((p.cz - r) / CELL); j <= Math.floor((p.cz + r) / CELL); j++) fn(i * 4096 + j);
  }

  /** What hangs on a wall follows it: another material is thicker or thinner. Drawn curtains close its view. */
  dress(w) {
    w.veil = null;
    for (let f = 0; f < 2; f++) {
      const q = this.get('H', w.L, w.x, w.z, w.d, f);
      if (!q) continue;
      q.w = w.m; q.wf = w.f; q.b = w.b;
      const o = placeOf(q);
      Object.assign(q, { cx: o.x, cy: o.y, cz: o.z, yaw: o.r });
      q.boxes = boxesOf(q);
      if (q.shut) w.veil = [{ x: w.cx, z: w.cz, hx: 1.05, hz: 0.1, c: Math.cos(w.yaw), s: Math.sin(w.yaw), y0: w.cy + 0.6, y1: w.cy + 2.4 }];
    }
  }

  remove(p) {
    if (this.m.get(p.k) === p) this.m.delete(p.k);
    this.byId.delete(p.id);
    const slot = PIECES[p.t].slot;
    if (slot === 'D') { this.nD--; this.#cells(p, (k) => { const l = this.deco.get(k); if (l) { l.delete(p); if (!l.size) this.deco.delete(k); } }); }
    else if (slot === 'V') this.nV--;
    else if (slot === 'R') { this.nR--; this.roofVer++; }
    else if (p.t === 'ladder') this.nC--;
    else if (slot === 'H') { const w = this.get('E', p.L, p.x, p.z, p.d); if (w) this.dress(w); }
    const f = fileOf(p.cx, p.cz), l = this.file.get(f);
    if (l) { l.delete(p); if (!l.size) this.file.delete(f); }
    this.ver++;
  }

  /**
   * Roofs find their own shape: every corner of a quarter lies as high as it is far from the
   * edge, so that hips, valleys and ridges come by themselves. p.q: the nine corners of a cell.
   */
  crown() {
    if (this.roofed === this.roofVer) return;
    this.roofed = this.roofVer;
    const H = new Map(), q = [], key = (L, i, j) => (((L << 10) | (i + 512)) << 10) | (j + 512), all = [];
    for (const p of this.m.values()) if (p.t === 'roof') all.push(p);
    for (const p of all) for (let c = 0; c < 3; c++) for (let a = 0; a < 3; a++) {
      const i = p.x * 2 + a, j = p.z * 2 + c, k = key(p.L, i, j);
      if (H.has(k)) continue;
      let inside = true;
      for (let u = i - 1; u <= i; u++) for (let v = j - 1; v <= j; v++) if (this.get('R', p.L, u >> 1, v >> 1)?.b !== p.b) inside = false;
      H.set(k, inside ? RIDGE : 0);
      if (!inside) q.push([p.L, i, j, 0]);
    }
    for (let n = 0; n < q.length; n++) {
      const [L, i, j, h] = q[n];
      if (h + 1 >= RIDGE) continue;
      for (let u = i - 1; u <= i + 1; u++) for (let v = j - 1; v <= j + 1; v++) if (H.get(key(L, u, v)) > h + 1) { H.set(key(L, u, v), h + 1); q.push([L, u, v, h + 1]); }
    }
    for (const p of all) { p.q = []; for (let c = 0; c < 3; c++) for (let a = 0; a < 3; a++) p.q.push(H.get(key(p.L, p.x * 2 + a, p.z * 2 + c))); }
  }

  /** What the roofs would look like with one more. fn is called while it lies there. */
  tryRoof(p, fn) {
    const k = keyFor(p);
    if (this.m.has(k)) return;
    this.m.set(k, p); this.roofVer++;
    this.crown();
    fn();
    this.m.delete(k); this.roofVer++;
  }

  /** The roof of a cell on a storey, in its present shape. */
  roof(L, x, z) { if (!this.nR) return undefined; const p = this.get('R', L, x, z); if (p) this.crown(); return p; }

  /** Pieces left hanging once something is gone. */
  fallen() {
    const out = [];
    let again = true;
    while (again) {
      again = false;
      for (const p of this.m.values()) {
        const s = PIECES[p.t].slot;
        if (p.L === 0 && s !== 'H' && !(s === 'D' && p.on)) continue;
        const ok = s === 'E' ? this.#edgeHeld(p.L, p.x, p.z, p.d) : s === 'F' ? this.#reach(p.x, p.z, p.L) <= 2 : s === 'R' ? !!this.get('F', p.L, p.x, p.z) || this.#reach(p.x, p.z, p.L) <= 2
          : s === 'H' ? !!this.get('E', p.L, p.x, p.z, p.d) : s === 'D' ? !!this.get('F', p.L, inCell(p.x), inCell(p.z)) : s === 'V' ? !this.why('pillar', p.L, p.x, p.z).startsWith('Needs') : !!this.get('F', p.L, p.x, p.z);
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
      if (climbs(c)) {
        const t = flight(c, x, z), h = c.cy + Math.min(1, Math.max(0, t)) * STOREY;
        if (h <= y + step + 0.25 && h > best && (c.t !== 'ladder' || (t > 0 && Math.abs((x - c.cx) * UP[c.r][1] - (z - c.cz) * UP[c.r][0]) < RUNG))) best = h;
      }
    }
    if (this.nR) for (let L = 1; L <= LEVELS; L++) { const r = this.roof(L, cx, cz); if (r && r.cy <= y + step) { const h = r.cy + slope(r, x, z) + 0.07; if (h <= y + step && h > best) best = h; } }
    return best;
  }

  /** Is this body on a ladder? Nobody runs up one of those. */
  rung(x, z, y) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    if (cx < -BN || cz < -BN || cx >= BN || cz >= BN || !this.m.size) return false;
    for (let L = 0; L < LEVELS - 1; L++) { const c = this.get('C', L, cx, cz); if (c?.t === 'ladder' && y > c.cy - 0.3 && y < c.cy + STOREY + 0.1) { const t = flight(c, x, z); return t > -0.05 && t < 1.05 && Math.abs((x - c.cx) * UP[c.r][1] - (z - c.cz) * UP[c.r][0]) < RUNG; } }
    return false;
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
    if (this.nR) for (let L = 1; L <= LEVELS; L++) { const r = this.roof(L, cx, cz); if (!r) continue; const h = r.cy + slope(r, x, z) - 0.12; if (h > y && h < c) c = h; }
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
    if (this.nD) for (let a = x0; a <= x1; a++) for (let b = z0; b <= z1; b++) { const l = this.deco.get(a * 4096 + b); if (l) for (const q of l) fn(q); }
    if (this.nV) for (let L = 0; L < LEVELS; L++) for (let a = x0; a <= x1 + 1; a++) for (let b = z0; b <= z1 + 1; b++) { const v = this.get('V', L, a, b); if (v) fn(v); }
    for (let L = 0; L < LEVELS; L++) {
      for (let a = x0; a <= x1 + 1; a++) for (let b = z0; b <= z1 + 1; b++) {
        if (a < -BN || b < -BN || a > BN || b > BN) continue;
        for (let d = 0; d < 2; d++) { const e = this.m.get(keyOf('E', L, a, b, d)); if (e) fn(e); }
        if (a <= x1 && b <= z1) { const c = this.m.get(keyOf('C', L, a, b)); if (c) fn(c); }
      }
    }
  }

  /** Push a body out of walls. dead: zombies cannot use doors, unless somebody holds one open; 2: one of them that was stuck climbs over the furniture. Returns the piece touched. */
  push(p, r, y0, y1, dead = false) {
    let hit = null;
    this.#near(p.x, p.z, r + 0.4, (e) => {
      if (dead === 2 && !e.old && PIECES[e.t].slot === 'D') return;
      for (const o of e.boxes) {
        if ((o.door && (!dead || this.ajar.has(e))) || (o.gate !== undefined && this.open.has(o.gate))) continue;
        if (y1 < o.y0 || y0 > o.y1 - (o.step ?? 0.08)) continue;
        if (o.ramp) {
          // only the tall part of a staircase blocks from the side and below
          const t = flight(e, p.x, p.z);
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
  #meet(p, o, d, flat = 0.09) {
    const s = slotOf(p), floor = s === 'F' || s === 'R';
    if ((s !== 'E' && !floor) || p.t === 'barricade' || p.t === 'fence' || p.t === 'gate') return -1;
    const n = floor ? 1 : p.d ? 0 : 2, c = floor ? p.cy : p.d ? p.cx : p.cz;
    if (Math.abs(d[n]) < flat) return -1;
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

  /** The walls, floors and eaves of ours that a straight line passes. n: which way it faces (0 x, 1 y, 2 z), c: where it stands, t: how far along,
   *  h: half its thickness, door: the line goes through a doorway. Old walls stay out of it. */
  planes(o, d, len) {
    const out = [];
    this.around(o[0] - len - 2, o[2] - len - 2, o[0] + len + 2, o[2] + len + 2, (p) => {
      const t = this.#meet(p, o, d, 0.004);
      if (t < 0 || t > len) return;
      const E = slotOf(p) === 'E', n = E ? (p.d ? 0 : 2) : 1, c = E ? (p.d ? p.cx : p.cz) : p.cy;
      let q = out.find((w) => w.n === n && Math.abs(w.c - c) < 0.01);
      if (!q) out.push(q = { n, c, t, h: 0, door: false, p });
      q.h = Math.max(q.h, SOLID[p.m] ?? 0.22);
      if (p.t === 'door' && Math.abs(p.d ? o[2] + d[2] * t - p.cz : o[0] + d[0] * t - p.cx) < 0.68 && o[1] + d[1] * t < p.cy + 2.3) q.door = true;
    });
    return out;
  }

  /** All of one wall, for a wall is one thing to the eye: everything in the same line as one of these planes. */
  along(q, x, z, out) {
    this.around(x - 13, z - 13, x + 13, z + 13, (p) => { if (slotOf(p) === 'E' && (p.d ? 0 : 2) === q.n && Math.abs((p.d ? p.cx : p.cz) - q.c) < 0.01) out.add(p); });
  }

  /** Furniture and hangings that would stand before a lens: what it nearly touches, and what lies between it and the one it follows. */
  before(o, to, near = 0.45) {
    const out = [], l = Math.hypot(to[0] - o[0], to[1] - o[1], to[2] - o[2]) || 1, d = [(to[0] - o[0]) / l, (to[1] - o[1]) / l, (to[2] - o[2]) / l];
    this.around(o[0] - 3, o[2] - 3, o[0] + 3, o[2] + 3, (p) => {
      const P = PIECES[p.t], b = p.pick?.[0];
      if (!b || P.flat || (P.slot !== 'D' && P.slot !== 'H')) return;
      const x = o[0] - b.x, z = o[2] - b.z, a = Math.max(0, Math.abs(x * b.c - z * b.s) - b.hx), c = Math.max(0, Math.abs(x * b.s + z * b.c) - b.hz), h = Math.max(0, b.y0 - o[1], o[1] - b.y1);
      if (Math.hypot(a, h, c) < near) { out.push(p); return; }
      const t = rayBox(b, ...o, ...d);
      if (t > 0 && t < l - 0.4) out.push(p);
    });
    return out;
  }

  /** First piece a ray meets. open(p) says whether a door is standing open. how: 1 what the eye sees, drawn curtains count; 2 what a hand could point at, everything counts. */
  ray(ox, oy, oz, dx, dy, dz, max, open = null, skip = null, how = 0) {
    let best = max, piece = null;
    if (this.nR) this.crown();
    const x1 = ox + dx * max, z1 = oz + dz * max, look = (p) => {
      if (skip?.has(p)) return;
      const rx = p.cx - ox, rz = p.cz - oz, ry = p.cy + 1.5 - oy;
      const b = rx * dx + ry * dy + rz * dz;
      if (b < -3 || b - 3 > best) return;
      if (rx * rx + ry * ry + rz * rz - b * b > (p.q ? 11 : 7.5)) return;
      if (p.q) { const t = onRoof(p, ox, oy, oz, dx, dy, dz, best); if (t < best) { best = t; piece = p; } return; }
      if (how === 1 && p.veil) for (const o of p.veil) { const t = rayBox(o, ox, oy, oz, dx, dy, dz); if (t > 0 && t < best) { best = t; piece = p; } }
      for (const o of (how === 2 && p.pick) || p.shots) {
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
    return !this.ray(x0, y0, z0, dx / l, dy / l, dz / l, l, null, null, 1).piece;
  }
}

/** Where a line meets the slopes of a roof; Infinity when it misses. */
function onRoof(p, ox, oy, oz, dx, dy, dz, max) {
  let best = Infinity;
  for (let c = 0; c < 2; c++) for (let a = 0; a < 2; a++) {
    const i = c * 3 + a, q = p.q, x = p.x * CELL + a * 1.5, z = p.z * CELL + c * 1.5, y = p.cy + LIFT, V = [[x, y + q[i] * RISE, z], [x + 1.5, y + q[i + 1] * RISE, z], [x, y + q[i + 3] * RISE, z + 1.5], [x + 1.5, y + q[i + 4] * RISE, z + 1.5]];
    for (const [A, B, C] of q[i + 1] === q[i + 3] ? [[V[0], V[1], V[3]], [V[0], V[2], V[3]]] : [[V[0], V[1], V[2]], [V[3], V[1], V[2]]]) {
      const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], h = [dy * e2[2] - dz * e2[1], dz * e2[0] - dx * e2[2], dx * e2[1] - dy * e2[0]], det = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2];
      if (Math.abs(det) < 1e-7) continue;
      const s = [ox - A[0], oy - A[1], oz - A[2]], u = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) / det;
      if (u < 0 || u > 1) continue;
      const k = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]], v = (dx * k[0] + dy * k[1] + dz * k[2]) / det;
      if (v < 0 || u + v > 1) continue;
      const t = (e2[0] * k[0] + e2[1] * k[1] + e2[2] * k[2]) / det;
      if (t > 0 && t < max && t < best) best = t;
    }
  }
  return best;
}

/** Do two boxes overlap on the ground plan? A little touching is allowed. */
function touch(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z, G = 0.03;
  for (const [ux, uz] of [[a.c, -a.s], [a.s, a.c], [b.c, -b.s], [b.s, b.c]]) {
    const r = (o) => Math.abs(ux * o.c - uz * o.s) * o.hx + Math.abs(ux * o.s + uz * o.c) * o.hz;
    if (Math.abs(dx * ux + dz * uz) > r(a) + r(b) - G) return false;
  }
  return true;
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
export const MOST_DECOR = 400;

/** Movement boxes; also fills p.shots with the boxes that stop bullets, and p.pick with those a hand can point at. whole: the room a flat thing takes as well. */
function boxesOf(p, whole = false) {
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
    case 'glass':
      b = [B(0, 0, 1.5, TH, low, 3)];
      shots = [B(0, 0, 1.5, TH, low, 0.75), B(0, 0, 1.5, TH, 2.25, 3), B(-1.225, 0, 0.275, TH, 0.75, 2.25), B(1.225, 0, 0.275, TH, 0.75, 2.25)];
      break;
    case 'fence': b = [B(0, 0, 1.5, 0.12, low, 1.0)]; if (p.m === 'wood' || p.m === 'metal') shots = []; break;
    case 'gate': b = [B(-1.09, 0, 0.41, 0.12, low, 1.0), B(1.09, 0, 0.41, 0.12, low, 1.0), B(0, 0, 0.68, 0.12, 0, 1.0, { door: true })]; if (low) b.push(B(0, 0, 0.68, 0.12, low, 0, { step: 0.75 })); if (p.m === 'wood' || p.m === 'metal') shots = []; break;
    case 'pillar': b = [B(0, 0, 0.15, 0.15, low, 3)]; break;
    case 'roof': case 'curtain': case 'sconce': case 'picture': case 'trophy': b = []; shots = []; break;
    case 'barricade': b = [B(0, 0, 1.45, 0.24, 0, 1.0)]; break;
    case 'floor': // on a slope the foundation is a step up, or a wall
      b = p.L === 0 && (p.b ?? B0) !== B0 ? [B(0, 0, 1.48, 1.48, -SINK, 0, { step: 0.75 })] : [];
      shots = [B(0, 0, 1.5, 1.5, -0.2, 0)];
      break;
    case 'stairs': b = [B(0, 0, 1.4, 1.5, 0, 3, { ramp: true })]; shots = [B(0, 0.9, 1.4, 0.6, 1.2, 2.4), B(0, 0, 1.4, 0.4, 0.6, 1.4)]; break;
    case 'ladder': b = [B(0, 0.8, 0.5, 0.7, 0, 3, { ramp: true })]; shots = []; break;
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
    default: {
      const P = PIECES[p.t], f = P.foot;
      b = f && (!P.flat || whole) ? [B(0, 0, f[0], f[1], 0, f[2])] : [];
      if (!f || P.flat) shots = [];
    }
  }
  p.shots = shots ?? b;
  // what a hand can point at: the openings of a wall as well, and things that stop no bullet
  switch (PIECES[p.t].slot) {
    case 'E': p.pick = [B(0, 0, 1.5, TH, low, PIECES[p.t].low ? 1.05 : 3)]; break;
    case 'H': p.pick = [p.t === 'curtain' ? B(0, 0.08, 1.2, 0.09, 0.5, 2.6) : p.t === 'sconce' ? B(0, 0.09, 0.16, 0.12, 1.45, 2.15) : p.t === 'trophy' ? B(0, 0.24, 0.5, 0.28, 1.45, 2.65) : B(0, 0.03, 0.62, 0.06, 1.2, 2.15)]; break;
    case 'D': p.pick = [B(0, 0, PIECES[p.t].foot[0], PIECES[p.t].foot[1], 0, Math.max(0.05, PIECES[p.t].foot[2]))]; break;
    case 'C': if (!p.shots.length) p.pick = [p.t === 'ladder' ? B(0, 0.8, 0.5, 0.7, 0, 2.6) : B(0, 0, 1.3, 1.3, 0, 0.25)]; break;
    default:
  }
  return b;
}
SITES.forEach(raise);
/** The doors of the safe rooms. */
export const STEEL = OLDL.flat(2).filter((p) => p.as === 'S');
/** The shutters, and the front doors that are nailed shut. */
export const GATES = OLDL.flat(2).filter((p) => p.gate !== undefined);
