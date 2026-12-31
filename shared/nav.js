/**
 * Flow fields toward the living and toward their food, over the whole island in 1.5 m
 * cells and over every raised floor. A door, a window or a barricade costs so much that the dead
 * take any open way first; walls are no way at all, except for the big ones. The plain field is
 * the short way; the careful one also counts what the clever ones have learned to fear: towers,
 * spikes and the places where their kind fell; the strong one goes through walls.
 */
import { groundY, slopeAt, collidersNear, buildWorld, CELL } from './island.js';
import { LEVELS, OLDL, STOREY, UP, inCell } from './build.js';
import { PIECES } from './rules.js';
import { SITES, siteAt } from './ruins.js';

export const NS = 1.5;
export const NG = 224;
export const NO = 168;
const N0 = NG * NG;
const HIGH = 8600; // raised cells at most, those of the old buildings among them
export const NN = N0 + HIGH;
const BLOCK = 60000;
const NB = 2048; // a power of two
const WALL = 65535;
const SOLID = 30000; // on top of what a wall costs those who can break it
const TOP = 1016; // dearest single step without fear
export const FEAR = 240; // and the most fear can add to it

let first = null, fixed = null;
/** Terrain cost of a cell: 0 blocked, otherwise a multiplier in tenths. */
function costAt(i, j, fell) {
  const x = (i + 0.5) * NS - NO, z = (j + 0.5) * NS - NO, h = groundY(x, z);
  if (h < -7.5) return 0;
  const s = slopeAt(x, z);
  let c = s > 1.35 ? 0 : 10 + Math.round(Math.max(0, s - 0.35) * 22);
  if (c) for (const o of collidersNear(x, z)) {
    if (o.y1 < h + 0.3 || o.y0 > h + 1.6 || (o.t !== undefined && fell?.has(o.t))) continue;
    let d;
    if (o.hx === undefined) d = Math.hypot(x - o.x, z - o.z) - o.r;
    else {
      const dx = x - o.x, dz = z - o.z;
      d = Math.hypot(Math.max(0, Math.abs(dx * o.c - dz * o.s) - o.hx), Math.max(0, Math.abs(dx * o.s + dz * o.c) - o.hz));
    }
    if (d < 0.25) { c = 0; break; }
    if (d < 0.75) c = Math.max(c, 22);
  }
  return c;
}
function baseCost() {
  if (first) return first;
  first = new Uint8Array(N0);
  for (let j = 0; j < NG; j++) for (let i = 0; i < NG; i++) first[j * NG + i] = costAt(i, j, null);
  // a thin old wall can stand between two cells without touching either
  const l = [];
  for (const o of buildWorld().boxes) {
    const r = Math.hypot(o.hx, o.hz) + NS, i0 = Math.floor((o.x - r + NO) / NS), i1 = Math.floor((o.x + r + NO) / NS), j0 = Math.floor((o.z - r + NO) / NS), j1 = Math.floor((o.z + r + NO) / NS);
    for (let j = Math.max(0, j0); j <= Math.min(NG - 2, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(NG - 2, i1); i++) {
      const x = (i + 0.5) * NS - NO, z = (j + 0.5) * NS - NO, h = groundY(x, z);
      if (o.y1 < h + 0.5 || o.y0 > h + 1.6) continue;
      if (cuts(o, x, z, NS, 0)) l.push((j * NG + i) * 2);
      if (cuts(o, x, z, 0, NS)) l.push((j * NG + i) * 2 + 1);
    }
  }
  fixed = Int32Array.from(new Set(l));
  return first;
}
/**
 * The old buildings, worked out once for every camp: their storeys are the first of the raised
 * cells. bars: what cannot be crossed; gates: the same for shutters, by number; gaps: doorways,
 * which have to be walked through in the middle; safe: doors only the living can open.
 */
let ruins = null;
const C0 = NO / NS, kind = (L, i, j) => (L - 1) * N0 + j * NG + i;
function oldWays() {
  if (ruins) return ruins;
  const at = new Map(), hi = [], hj = [], hl = [], bars = [], links = [], gates = new Map(), gaps = new Map(), sharp = [];
  for (const s of SITES) for (const q of s.lv) if (q.L > 0) for (const [x, z] of q.floor) for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
    const i = C0 + (s.x + x) * 2 + a, j = C0 + (s.z + z) * 2 + b;
    at.set(kind(q.L, i, j), N0 + hi.length);
    hi.push(i); hj.push(j); hl.push(q.L);
  }
  const pass = new Uint8Array(NN); // which sides of a cell are doorways: 1 +x, 2 -x, 4 +z, 8 -z
  const node = (L, i, j) => (L === 0 ? j * NG + i : at.get(kind(L, i, j)) ?? -1);
  // a crossing: axis 0 toward +x, 1 toward +z, from the cell on its lower side
  const bar = (list, axis, n, m) => { if (n >= 0) list.push([axis, n]); else if (m >= 0) void m; };
  for (const p of OLDL.flat(2)) {
    const i0 = C0 + p.x * 2, j0 = C0 + p.z * 2;
    if (p.slot === 'E') {
      for (let a = 0; a < 2; a++) {
        const n = p.d === 0 ? node(p.L, i0 + a, j0 - 1) : node(p.L, i0 - 1, j0 + a), axis = p.d === 0 ? 1 : 0, far = node(p.L, i0 + (p.d ? 0 : a), j0 + (p.d ? a : 0));
        if (p.as === 'D' || p.as === 'O' || p.as === 'X' || p.gate !== undefined) { if (n >= 0) { gaps.set(n * 2 + axis, p); pass[n] |= axis ? 4 : 1; } if (far >= 0) pass[far] |= axis ? 8 : 2; }
        if (p.gate !== undefined) { if (!gates.has(p.gate)) gates.set(p.gate, []); bar(gates.get(p.gate), axis, n); } else if (p.as !== 'D' && p.as !== 'O' && p.as !== 'X') bar(bars, axis, n);
      }
    } else if (p.t === 'stairs') {
      const [ux, uz] = UP[p.r];
      for (let a = 0; a < 2; a++) {
        const li = ux ? (ux > 0 ? i0 : i0 + 1) : i0 + a, lj = uz ? (uz > 0 ? j0 : j0 + 1) : j0 + a, h = node(p.L, li + ux, lj + uz), top = node(p.L + 1, li + 2 * ux, lj + 2 * uz);
        if (h >= 0 && top >= 0) links.push([h, top]);
      }
    } else if (p.t === 'thing') for (const o of p.boxes) for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
      const x = p.cx - 0.75 + a * 1.5 - o.x, z = p.cz - 0.75 + b * 1.5 - o.z, n = node(p.L, i0 + a, j0 + b);
      if (n >= 0 && Math.abs(x * o.c - z * o.s) < o.hx + 0.35 && Math.abs(x * o.s + z * o.c) < o.hz + 0.35) sharp.push([n, 46]);
    }
  }
  return (ruins = { at, node, pass, n: hi.length, hi, hj, hl, bars, links, gates, gaps, sharp });
}

/** Does a step from x, z by dx, dz pass through a box? */
function cuts(o, x, z, dx, dz) {
  const ax = x - o.x, az = z - o.z, px = ax * o.c - az * o.s, pz = ax * o.s + az * o.c, vx = dx * o.c - dz * o.s, vz = dx * o.s + dz * o.c;
  let a = 0, b = 1;
  for (const [p, v, h] of [[px, vx, o.hx + 0.1], [pz, vz, o.hz + 0.1]]) {
    if (Math.abs(v) < 1e-6) { if (Math.abs(p) > h) return false; continue; }
    const t0 = (-h - p) / v, t1 = (h - p) / v;
    a = Math.max(a, Math.min(t0, t1));
    b = Math.min(b, Math.max(t0, t1));
  }
  return a <= b;
}

export class Nav {
  constructor(build) {
    this.b = build;
    this.cost = baseCost().slice();
    this.wx = new Uint16Array(NN); // crossing cost toward +x
    this.wz = new Uint16Array(NN); // and toward +z
    this.link = new Int32Array(NN).fill(-1); // stairs, both directions
    this.sharp = new Uint8Array(NN); // extra cost of walking over spikes
    this.fear = new Uint8Array(N0); // what the careful ones add to it
    // 0 the short way to the living, 1 the same for the careful, 2 to their food, 3 for those who break walls
    this.way = [new Uint16Array(NN).fill(65535), new Uint16Array(NN).fill(65535), null, null];
    this.work = new Uint16Array(NN);
    this.head = new Int32Array(NB);
    this.qn = new Int32Array(NN * 4);
    this.qk = new Int32Array(NN * 4);
    this.qd = new Uint16Array(NN * 4);
    this.adj = new Uint16Array(NN * 8).fill(WALL); // step cost to each neighbour, ready to use
    // raised cells: where they are, and who lies next to them
    this.high = new Map();
    this.hi = new Int16Array(HIGH); this.hj = new Int16Array(HIGH); this.hl = new Uint8Array(HIGH);
    this.nb = new Int32Array(HIGH * 4).fill(-1);
    const O = (this.o = oldWays());
    this.hi.set(O.hi); this.hj.set(O.hj); this.hl.set(O.hl);
    this.hn = O.n;
    this.touched = [];
    this.busy = false;
    this.ver = this.gver = -1;
    this.sync();
    for (let n = 0; n < N0; n++) this.#edges(n);
  }

  /** Cell for a position. y picks the storey where floors lie above each other. */
  id(x, y, z) {
    const i = Math.floor((x + NO) / NS), j = Math.floor((z + NO) / NS);
    if (i < 0 || j < 0 || i >= NG || j >= NG) return -1;
    const s = siteAt(x, z);
    if (s) { // down to the first storey with a floor here
      for (let L = Math.min(s.top, Math.floor((y - s.y + 1.1) / STOREY)); L > 0; L--) { const n = this.o.at.get((L - 1) * N0 + j * NG + i); if (n !== undefined) return n; }
      return j * NG + i;
    }
    if (this.hn > this.o.n) {
      const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
      for (let L = LEVELS - 1; L > 0; L--) {
        const f = this.b.get('F', L, cx, cz);
        if (f && y > f.cy - 1.1) { const n = this.high.get((L - 1) * N0 + j * NG + i); if (n !== undefined) return n; }
      }
    }
    return j * NG + i;
  }

  xz(n, out) {
    const i = n < N0 ? n % NG : this.hi[n - N0], j = n < N0 ? (n / NG) | 0 : this.hj[n - N0];
    out[0] = (i + 0.5) * NS - NO;
    out[1] = (j + 0.5) * NS - NO;
    return out;
  }

  level(n) { return n < N0 ? 0 : this.hl[n - N0]; }
  /** The middle of a cell at a height. */
  at(n, y) { this.xz(n, AT); return [AT[0], y, AT[1]]; }

  /** The doorway of an old building between two neighbours, if there is one. */
  gap(a, b) {
    const d = b - a;
    if (a >= N0 || b >= N0) { if (a < N0 || b < N0 || this.hl[a - N0] !== this.hl[b - N0]) return null; const x = this.hi[b - N0] - this.hi[a - N0]; return this.o.gaps.get(x ? (x > 0 ? a : b) * 2 : (this.hj[b - N0] > this.hj[a - N0] ? a : b) * 2 + 1) ?? null; }
    return this.o.gaps.get(d === 1 ? a * 2 : d === -1 ? b * 2 : d === NG ? a * 2 + 1 : d === -NG ? b * 2 + 1 : -1) ?? null;
  }

  /** A tree is gone: look at the ground round it again. */
  felled(x, z, fell) {
    const i0 = Math.floor((x + NO) / NS), j0 = Math.floor((z + NO) / NS);
    for (let j = Math.max(0, j0 - 1); j <= Math.min(NG - 1, j0 + 1); j++) for (let i = Math.max(0, i0 - 1); i <= Math.min(NG - 1, i0 + 1); i++) this.cost[j * NG + i] = costAt(i, j, fell);
    for (let j = Math.max(0, j0 - 2); j <= Math.min(NG - 1, j0 + 2); j++) for (let i = Math.max(0, i0 - 2); i <= Math.min(NG - 1, i0 + 2); i++) this.#edges(j * NG + i);
  }

  /** Rebuild wall costs after something was built or broken. */
  sync() {
    if (this.ver === this.b.ver) return false;
    this.ver = this.b.ver;
    const { wx, wz, sharp, link } = this;
    wx.fill(0); wz.fill(0); link.fill(-1); sharp.fill(0);
    for (const k of fixed) (k & 1 ? wz : wx)[k >> 1] = BLOCK;
    const O = this.o, moved = this.gver !== this.b.gateVer;
    this.gver = this.b.gateVer;
    for (const [a, n] of O.bars) (a ? wz : wx)[n] = BLOCK;
    for (const [g, l] of O.gates) if (!this.b.open.has(g)) for (const [a, n] of l) (a ? wz : wx)[n] = BLOCK;
    for (const [a, b] of O.links) { link[a] = b; link[b] = a; }
    for (const [n, v] of O.sharp) sharp[n] = v;
    this.nb.fill(-1);
    this.high.clear();
    this.hn = O.n;
    const key = kind; // nav index of world x = 0 is C0
    const at = (L, i, j) => (i < 0 || j < 0 || i >= NG || j >= NG ? -1 : L === 0 ? j * NG + i : this.high.get(key(L, i, j)) ?? O.at.get(key(L, i, j)) ?? -1);
    for (const p of this.b.all()) if (p.t === 'floor' && p.L > 0) {
      for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
        if (this.hn >= HIGH) break;
        const i = C0 + p.x * 2 + a, j = C0 + p.z * 2 + b, s = this.hn++;
        this.hi[s] = i; this.hj[s] = j; this.hl[s] = p.L;
        this.high.set(key(p.L, i, j), N0 + s);
      }
    }
    for (let s = 0; s < this.hn; s++) { const L = this.hl[s], i = this.hi[s], j = this.hj[s], o = s * 4; this.nb[o] = at(L, i + 1, j); this.nb[o + 1] = at(L, i - 1, j); this.nb[o + 2] = at(L, i, j + 1); this.nb[o + 3] = at(L, i, j - 1); }
    const bar = (W, n, w) => { if (n >= 0) W[n] = Math.max(W[n], w); };
    for (const p of this.b.all()) {
      const i0 = C0 + p.x * 2, j0 = C0 + p.z * 2;
      if (PIECES[p.t].slot === 'E') {
        const w = PIECES[p.t].low ? 200 + Math.min(250, p.hp / 6) : p.t === 'wall' ? SOLID + 330 + Math.min(560, p.hp / 4.5) : 260 + Math.min(500, p.hp / 4.5);
        for (let a = 0; a < 2; a++) if (p.d === 0) bar(wz, at(p.L, i0 + a, j0 - 1), w); else bar(wx, at(p.L, i0 - 1, j0 + a), w);
      } else if (PIECES[p.t].slot === 'D') { // round the furniture rather than into it
        if (!PIECES[p.t].flat) { const n = at(p.L, C0 + Math.floor(p.cx / NS), C0 + Math.floor(p.cz / NS)); if (n >= 0) sharp[n] = Math.max(sharp[n], 12); }
      } else if (p.t === 'spikes' || p.t === 'plot') { for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) { const n = at(p.L, i0 + a, j0 + b); if (n >= 0) sharp[n] = p.t === 'plot' ? 3 : 16; } } else if (p.t === 'floor' && p.L === 0 && p.boxes.length) {
        // a foundation too tall to step onto has to be torn down or walked around
        const w = SOLID + 330 + Math.min(560, p.hp / 4.5), low = (x, z) => groundY(x, z) < p.cy - 0.75, open = (x, z) => this.b.get('F', 0, x, z) === undefined;
        for (let a = 0; a < 2; a++) {
          const u = p.cx - 0.75 + a * 1.5, v = p.cz - 0.75 + a * 1.5;
          if (open(p.x, p.z - 1) && low(u, p.cz - 1.7)) bar(wz, at(0, i0 + a, j0 - 1), w);
          if (open(p.x, p.z + 1) && low(u, p.cz + 1.7)) bar(wz, at(0, i0 + a, j0 + 1), w);
          if (open(p.x - 1, p.z) && low(p.cx - 1.7, v)) bar(wx, at(0, i0 - 1, j0 + a), w);
          if (open(p.x + 1, p.z) && low(p.cx + 1.7, v)) bar(wx, at(0, i0 + 1, j0 + a), w);
        }
      }
    }
    for (const p of this.b.all()) {
      if (p.t !== 'stairs' && p.t !== 'ladder') continue;
      const i0 = C0 + p.x * 2, j0 = C0 + p.z * 2, [ux, uz] = UP[p.r], put = (W, i, j, v) => { const n = at(p.L, i, j); if (n >= 0) W[n] = v; };
      // walls all round, then reopen the foot and link the head to the storey above
      for (let a = 0; a < 2; a++) { put(wz, i0 + a, j0 - 1, BLOCK); put(wz, i0 + a, j0 + 1, BLOCK); put(wx, i0 - 1, j0 + a, BLOCK); put(wx, i0 + 1, j0 + a, BLOCK); }
      for (let a = 0; a < 2; a++) {
        const li = ux ? (ux > 0 ? i0 : i0 + 1) : i0 + a, lj = uz ? (uz > 0 ? j0 : j0 + 1) : j0 + a;
        if (ux > 0) put(wx, li - 1, lj, 0);
        else if (ux < 0) put(wx, li, lj, 0);
        else if (uz > 0) put(wz, li, lj - 1, 0);
        else put(wz, li, lj, 0);
        const hi = li + ux, hj = lj + uz, top = at(p.L + 1, hi + ux, hj + uz), h = at(p.L, hi, hj);
        if (top >= 0 && h >= 0) { link[h] = top; link[top] = h; }
      }
    }
    // look again at the ground round every piece, and round those that were there before
    const seen = SEEN;
    seen.fill(0);
    const now = [];
    const look = (n) => { if (!seen[n]) { seen[n] = 1; this.#edges(n); } };
    for (const n of this.touched) look(n);
    for (const p of this.b.all()) if (p.L === 0) {
      const fine = PIECES[p.t].slot === 'D', i0 = C0 + (fine ? inCell(p.x) : p.x) * 2, j0 = C0 + (fine ? inCell(p.z) : p.z) * 2;
      for (let j = Math.max(0, j0 - 2); j <= Math.min(NG - 1, j0 + 3); j++) for (let i = Math.max(0, i0 - 2); i <= Math.min(NG - 1, i0 + 3); i++) { const n = j * NG + i; if (seen[n] !== 2) { look(n); seen[n] = 2; now.push(n); } }
    }
    this.touched = now;
    if (moved) for (const l of O.gates.values()) for (const [a, n] of l) if (n < N0) for (const m of [n, n + 1, n - 1, n + NG, n - NG, n + NG + 1, n + NG - 1, n - NG + 1, n - NG - 1, n + 2 * (a ? NG : 1)]) if (m >= 0 && m < N0) this.#edges(m);
    for (let n = N0 + (moved ? 0 : O.n); n < N0 + this.hn; n++) this.#edges(n); // the old storeys only change with their shutters
    return true;
  }

  /** Work out what it costs to leave a cell in every direction. */
  #edges(n) {
    const { adj } = this, o = n * 8, ground = n < N0;
    if (ground && !this.cost[n]) { adj.fill(WALL, o, o + 8); return; }
    const free = FREE, P = this.o.pass;
    for (let a = 0; a < 4; a++) {
      const c = this.#axis(n, a);
      adj[o + a] = c < 0 ? WALL : Math.min(c, TOP) + (this.solid ? SOLID : 0);
      free[a] = c >= 0 && !this.w;
    }
    for (let k = 0; k < 4; k++) {
      const [a, b, dn] = DIAG[k], t = n + dn;
      // no corner cutting through walls on the far side
      const ok = ground && free[a] && free[b] && !((P[n] | P[t]) && (P[n] & ((1 << a) | (1 << b)) || P[t] & ((2 >> a) | (32 >> b)))) && this.cost[t] && !this.wx[a === 0 ? t - 1 : t] && !this.wz[b === 2 ? t - NG : t];
      adj[o + 4 + k] = ok ? Math.round((this.cost[t] + this.sharp[t]) * 1.42) : WALL;
    }
  }

  /** Step cost between neighbours, or -1. dir: 0 +x, 1 -x, 2 +z, 3 -z. */
  #axis(n, dir) {
    let t, wall;
    if (n < N0) {
      const i = n % NG;
      if (dir === 0) { if (i + 1 >= NG) return -1; t = n + 1; wall = this.wx[n]; }
      else if (dir === 1) { if (i < 1) return -1; t = n - 1; wall = this.wx[t]; }
      else if (dir === 2) { t = n + NG; if (t >= N0) return -1; wall = this.wz[n]; }
      else { t = n - NG; if (t < 0) return -1; wall = this.wz[t]; }
      if (!this.cost[t]) return -1;
    } else {
      t = this.nb[(n - N0) * 4 + dir];
      if (t < 0) return -1;
      wall = dir === 0 ? this.wx[n] : dir === 1 ? this.wx[t] : dir === 2 ? this.wz[n] : this.wz[t];
    }
    if (wall >= BLOCK) return -1;
    this.solid = wall >= SOLID;
    if (this.solid) wall -= SOLID;
    this.t = t;
    this.w = wall;
    return (n < N0 ? this.cost[t] : 10) + this.sharp[t] + wall;
  }

  get dist() { return this.way[0]; }

  /** Begin a new field. goals: [[node, startCost], ...]. far: cost beyond which nobody asks. */
  start(goals, which = 0, far = 64000) {
    this.work.fill(65535);
    this.head.fill(-1);
    this.qc = 0;
    this.cur = 0;
    this.left = 0;
    this.which = which;
    this.far = Math.min(64000, far);
    for (const [n, c] of goals) if (n >= 0) this.#put(n, c);
    this.busy = this.left > 0;
  }

  #put(n, d) {
    if (d >= this.work[n] || this.qc >= this.qn.length) return;
    this.work[n] = d;
    const k = d & (NB - 1), q = this.qc++;
    this.qn[q] = n;
    this.qd[q] = d;
    this.qk[q] = this.head[k];
    this.head[k] = q;
    this.left++;
  }

  /** Expand up to `budget` cells; true once the field is ready and live. */
  step(budget) {
    if (!this.busy) return false;
    const { work, adj, head, qn, qk, qd, link, nb, sharp } = this, max = qn.length, fear = this.which === 1 ? this.fear : null, strong = this.which === 3, far = this.far, pass = this.o.pass;
    let { cur, left, qc } = this;
    while (left > 0 && budget > 0) {
      const k = cur & (NB - 1), q = head[k];
      if (q < 0) { cur++; continue; }
      head[k] = qk[q];
      left--;
      const n = qn[q], d = qd[q];
      if (d > work[n]) continue;
      if (d > far) { left = 0; break; }
      budget--;
      const o = n * 8, ground = n < N0, m = ground ? 8 : 4;
      for (let a = 0; a <= m; a++) {
        let t, e;
        if (a === m) { t = link[n]; if (t < 0) break; e = d + 14; } else {
          let c = adj[o + a];
          if (strong && pass[n] & (1 << a)) continue; // no doorway is high enough for them
          if (c >= SOLID) { if (c === WALL || !strong) continue; c -= SOLID; }
          t = ground ? n + STEP0[a] : nb[(n - N0) * 4 + a];
          e = d + c;
        }
        if (fear !== null && t < N0) e += fear[t] + sharp[t] * 4;
        if (e >= work[t] || qc >= max) continue;
        const b = e & (NB - 1);
        work[t] = e;
        qn[qc] = t;
        qd[qc] = e;
        qk[qc] = head[b];
        head[b] = qc++;
        left++;
      }
    }
    this.cur = cur;
    this.left = left;
    this.qc = qc;
    if (left > 0) return false;
    this.busy = false;
    const old = this.way[this.which] ?? new Uint16Array(NN);
    this.way[this.which] = this.work;
    this.work = old;
    return true;
  }

  /** Neighbour of n that leads furthest from everybody, or -1. */
  flee(n) {
    const D = this.way[0];
    let best = D[n] === 65535 ? 0 : D[n], to = -1;
    for (let a = 0; a < 4; a++) if (this.#axis(n, a) >= 0 && !this.w && D[this.t] !== 65535 && D[this.t] > best) { best = D[this.t]; to = this.t; }
    return to;
  }

  /** Best neighbour of n; sets this.nw to the wall cost on the way. which: the field to follow. */
  next(n, which = 0) {
    const D = this.way[which] ?? this.way[0];
    let best = D[n], to = -1, wall = 0;
    const s = FREE;
    s[0] = s[1] = s[2] = s[3] = false;
    for (let a = 0; a < 4; a++) {
      const c = this.#axis(n, a);
      if (c < 0 || (this.solid && which !== 3) || (which === 3 && this.o.pass[n] & (1 << a))) continue;
      if (!this.w) s[a] = true;
      const v = D[this.t] + (this.w ? Math.min(c, TOP) - 10 : 0);
      if (v < best) { best = v; to = this.t; wall = this.w; }
    }
    if (n < N0) for (const [a, b, dn] of DIAG) {
      if (!s[a] || !s[b]) continue;
      const t = n + dn, P = this.o.pass;
      if (!this.cost[t] || this.wx[a === 0 ? t - 1 : t] || this.wz[b === 2 ? t - NG : t] || P[n] & ((1 << a) | (1 << b)) || P[t] & ((2 >> a) | (32 >> b))) continue;
      if (D[t] < best) { best = D[t]; to = t; wall = 0; }
    }
    const l = this.link[n];
    if (l >= 0 && D[l] < best) { to = l; wall = 0; }
    this.nw = wall;
    return to;
  }
}
const AT = [0, 0], FREE = [false, false, false, false], SEEN = new Uint8Array(N0);
const DIAG = [[0, 2, NG + 1], [0, 3, 1 - NG], [1, 2, NG - 1], [1, 3, -NG - 1]];
const STEP0 = [1, -1, NG, -NG, NG + 1, 1 - NG, NG - 1, -NG - 1];
void STOREY;
