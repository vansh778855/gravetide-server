/**
 * Flow field toward the living. 1.5 m cells over the island plus two raised
 * storeys inside the camp. Walls cost more the stronger they are, so the dead
 * take the open door first and the weakest wall when there is none.
 */
import { groundY, slopeAt, collidersNear, CAMP_Y, CELL } from './island.js';
import { BN, LEVELS, STOREY, UP } from './build.js';

export const NS = 1.5;
export const NG = 150;
export const NO = 112.5;
const UN = BN * 4; // nav cells across the raised storeys
const U0 = NO / NS - BN * 2;
const N0 = NG * NG;
export const NN = N0 + UN * UN * (LEVELS - 1);
const BLOCK = 60000;
const NB = 1024; // a power of two
const WALL = 65535;

let base = null;
/** Terrain cost per cell: 0 blocked, otherwise a multiplier in tenths. */
function baseCost() {
  if (base) return base;
  base = new Uint8Array(N0);
  for (let j = 0; j < NG; j++) for (let i = 0; i < NG; i++) {
    const x = (i + 0.5) * NS - NO, z = (j + 0.5) * NS - NO;
    const h = groundY(x, z);
    if (h < -7.5) continue;
    const s = slopeAt(x, z);
    let c = s > 1.35 ? 0 : 10 + Math.round(Math.max(0, s - 0.35) * 22);
    if (c) for (const o of collidersNear(x, z)) {
      if (o.y1 < h + 0.3 || o.y0 > h + 1.6) continue;
      let d;
      if (o.hx === undefined) d = Math.hypot(x - o.x, z - o.z) - o.r;
      else {
        const dx = x - o.x, dz = z - o.z;
        d = Math.hypot(Math.max(0, Math.abs(dx * o.c - dz * o.s) - o.hx), Math.max(0, Math.abs(dx * o.s + dz * o.c) - o.hz));
      }
      if (d < 0.25) { c = 0; break; }
      if (d < 0.75) c = Math.max(c, 22);
    }
    base[j * NG + i] = c;
  }
  return base;
}

export class Nav {
  constructor(build) {
    this.b = build;
    this.cost = baseCost();
    this.wx = new Uint16Array(NN); // crossing cost toward +x
    this.wz = new Uint16Array(NN); // and toward +z
    this.link = new Int32Array(NN).fill(-1); // stairs, both directions
    this.up = new Uint8Array(NN); // walkable raised cell
    this.sharp = new Uint8Array(NN); // extra cost of walking over spikes
    this.dist = new Uint16Array(NN).fill(65535);
    this.work = new Uint16Array(NN);
    this.head = new Int32Array(NB);
    this.qn = new Int32Array(NN * 10);
    this.qk = new Int32Array(NN * 10);
    this.qd = new Uint16Array(NN * 10);
    this.adj = new Uint16Array(NN * 8).fill(WALL); // step cost to each neighbour, ready to use
    this.busy = false;
    this.ver = -1;
    this.sync(true);
  }

  /** Cell for a position. y picks the storey inside the camp. */
  id(x, y, z) {
    const i = Math.floor((x + NO) / NS), j = Math.floor((z + NO) / NS);
    if (i < 0 || j < 0 || i >= NG || j >= NG) return -1;
    if (y > CAMP_Y + 1.9) {
      const a = i - U0, b = j - U0;
      if (a >= 0 && b >= 0 && a < UN && b < UN) {
        const L = Math.min(LEVELS - 1, Math.round((y - CAMP_Y) / STOREY));
        for (let q = L; q > 0; q--) { const n = N0 + (q - 1) * UN * UN + b * UN + a; if (this.up[n]) return n; }
      }
    }
    return j * NG + i;
  }

  xz(n, out) {
    let i, j;
    if (n < N0) { i = n % NG; j = (n / NG) | 0; } else { const m = (n - N0) % (UN * UN); i = (m % UN) + U0; j = ((m / UN) | 0) + U0; }
    out[0] = (i + 0.5) * NS - NO;
    out[1] = (j + 0.5) * NS - NO;
    return out;
  }

  level(n) { return n < N0 ? 0 : 1 + (((n - N0) / (UN * UN)) | 0); }

  /** Rebuild wall costs after the shelter changed. */
  sync(all = false) {
    if (this.ver === this.b.ver) return false;
    this.ver = this.b.ver;
    this.wx.fill(0);
    this.wz.fill(0);
    this.link.fill(-1);
    this.up.fill(0);
    this.sharp.fill(0);
    const at = (L, i, j) => (L === 0 ? j * NG + i : N0 + (L - 1) * UN * UN + (j - U0) * UN + (i - U0));
    const C0 = U0 + BN * 2; // nav index of world x = 0
    for (const p of this.b.all()) if (p.t === 'floor' && p.L > 0) {
      for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) this.up[at(p.L, C0 + p.x * 2 + a, C0 + p.z * 2 + b)] = 1;
    }
    for (const p of this.b.all()) {
      const w = p.t === 'barricade' ? 90 + Math.min(250, p.hp / 6) : 130 + Math.min(560, p.hp / 4.5);
      if (p.d === 0 && (p.t === 'wall' || p.t === 'window' || p.t === 'door' || p.t === 'barricade')) {
        for (let a = 0; a < 2; a++) { const j = C0 + p.z * 2 - 1; if (j >= U0 || p.L === 0) this.wz[at(p.L, C0 + p.x * 2 + a, j)] = w; }
      } else if (p.d === 1 && (p.t === 'wall' || p.t === 'window' || p.t === 'door' || p.t === 'barricade')) {
        for (let b = 0; b < 2; b++) { const i = C0 + p.x * 2 - 1; if (i >= U0 || p.L === 0) this.wx[at(p.L, i, C0 + p.z * 2 + b)] = w; }
      }
    }
    for (const p of this.b.all()) {
      if (p.t === 'spikes') for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) this.sharp[at(p.L, C0 + p.x * 2 + a, C0 + p.z * 2 + b)] = 16;
      if (p.t !== 'stairs') continue;
      const i0 = C0 + p.x * 2, j0 = C0 + p.z * 2, [ux, uz] = UP[p.r];
      // walls all round, then reopen the foot and link the head to the storey above
      for (let a = 0; a < 2; a++) {
        this.wz[at(p.L, i0 + a, j0 - 1)] = BLOCK;
        this.wz[at(p.L, i0 + a, j0 + 1)] = BLOCK;
        this.wx[at(p.L, i0 - 1, j0 + a)] = BLOCK;
        this.wx[at(p.L, i0 + 1, j0 + a)] = BLOCK;
      }
      for (let a = 0; a < 2; a++) {
        const li = ux ? (ux > 0 ? i0 : i0 + 1) : i0 + a, lj = uz ? (uz > 0 ? j0 : j0 + 1) : j0 + a;
        if (ux > 0) this.wx[at(p.L, li - 1, lj)] = 0;
        else if (ux < 0) this.wx[at(p.L, li, lj)] = 0;
        else if (uz > 0) this.wz[at(p.L, li, lj - 1)] = 0;
        else this.wz[at(p.L, li, lj)] = 0;
        const hi = li + ux, hj = lj + uz, ti = hi + ux, tj = hj + uz;
        if (ti < U0 || tj < U0 || ti >= U0 + UN || tj >= U0 + UN) continue;
        const top = at(p.L + 1, ti, tj), h = at(p.L, hi, hj);
        if (this.up[top]) { this.link[h] = top; this.link[top] = h; }
      }
    }
    // walls only stand in the camp, so only the camp has to be looked at again
    if (all) for (let n = 0; n < N0; n++) this.#edges(n);
    else for (let j = U0 - 3; j < U0 + UN + 3; j++) for (let i = U0 - 3; i < U0 + UN + 3; i++) this.#edges(j * NG + i);
    for (let n = N0; n < NN; n++) this.#edges(n);
    return true;
  }

  /** Work out what it costs to leave a cell in every direction. */
  #edges(n) {
    const { adj } = this, o = n * 8, ground = n < N0;
    if (ground ? !this.cost[n] : !this.up[n]) { adj.fill(WALL, o, o + 8); return; }
    const free = [false, false, false, false];
    for (let a = 0; a < 4; a++) {
      const c = this.#axis(n, a);
      adj[o + a] = c < 0 ? WALL : Math.min(c, NB - 8); // big wall costs are clamped below the bucket span
      free[a] = c >= 0 && !this.w;
    }
    for (let k = 0; k < 4; k++) {
      const [a, b, dn] = DIAG[k], t = n + dn;
      // no corner cutting through walls on the far side
      const ok = ground && free[a] && free[b] && this.cost[t] && !this.wx[a === 0 ? t - 1 : t] && !this.wz[b === 2 ? t - NG : t];
      adj[o + 4 + k] = ok ? Math.round((this.cost[t] + this.sharp[t]) * 1.42) : WALL;
    }
  }

  /** Step cost between neighbours, or -1. dir: 0 +x, 1 -x, 2 +z, 3 -z. */
  #axis(n, dir) {
    let W, m;
    if (n < N0) { W = NG; m = n; } else { W = UN; m = (n - N0) % (UN * UN); }
    const i = m % W, j = (m / W) | 0;
    let t, wall;
    if (dir === 0) { if (i + 1 >= W) return -1; t = n + 1; wall = this.wx[n]; }
    else if (dir === 1) { if (i < 1) return -1; t = n - 1; wall = this.wx[t]; }
    else if (dir === 2) { if (j + 1 >= W) return -1; t = n + W; wall = this.wz[n]; }
    else { if (j < 1) return -1; t = n - W; wall = this.wz[t]; }
    if (wall >= BLOCK) return -1;
    if (n < N0 ? !this.cost[t] : !this.up[t]) return -1;
    this.t = t;
    this.w = wall;
    return (n < N0 ? this.cost[t] : 10) + this.sharp[t] + wall;
  }

  /** Begin a new field. goals: [[node, startCost], ...]. */
  start(goals) {
    this.work.fill(65535);
    this.head.fill(-1);
    this.qc = 0;
    this.cur = 0;
    this.left = 0;
    for (const [n, c] of goals) if (n >= 0) this.#put(n, c);
    this.busy = this.left > 0;
  }

  #put(n, d) {
    if (d >= this.work[n] || this.qc >= this.qn.length) return;
    this.work[n] = d;
    const k = d % NB, q = this.qc++;
    this.qn[q] = n;
    this.qd[q] = d;
    this.qk[q] = this.head[k];
    this.head[k] = q;
    this.left++;
  }

  /** Expand up to `budget` cells; true once the field is ready and live. */
  step(budget) {
    if (!this.busy) return false;
    const { work, adj, head, qn, qk, qd, link } = this, max = qn.length;
    let { cur, left, qc } = this;
    while (left > 0 && budget > 0) {
      const k = cur & (NB - 1), q = head[k];
      if (q < 0) { cur++; continue; }
      head[k] = qk[q];
      left--;
      const n = qn[q], d = qd[q];
      if (d > work[n]) continue;
      budget--;
      const o = n * 8, ground = n < N0, D = ground ? STEP0 : STEP1;
      for (let a = 0; a < (ground ? 8 : 4) + 1; a++) {
        let t, e;
        if (a === (ground ? 8 : 4)) { t = link[n]; if (t < 0) break; e = d + 14; } else {
          const c = adj[o + a];
          if (c === WALL) continue;
          t = n + D[a];
          e = d + c;
        }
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
    [this.dist, this.work] = [this.work, this.dist];
    return true;
  }

  /** Best neighbour of n; sets this.nw to the wall cost on the way. */
  next(n) {
    const D = this.dist;
    let best = D[n], to = -1, wall = 0;
    const s = [false, false, false, false];
    for (let a = 0; a < 4; a++) {
      const c = this.#axis(n, a);
      if (c < 0) continue;
      if (!this.w) s[a] = true;
      const v = D[this.t] + (this.w ? Math.min(c, NB - 8) - 10 : 0);
      if (v < best) { best = v; to = this.t; wall = this.w; }
    }
    if (n < N0) for (const [a, b, dn] of DIAG) {
      if (!s[a] || !s[b]) continue;
      const t = n + dn;
      if (!this.cost[t] || this.wx[a === 0 ? t - 1 : t] || this.wz[b === 2 ? t - NG : t]) continue;
      if (D[t] < best) { best = D[t]; to = t; wall = 0; }
    }
    const l = this.link[n];
    if (l >= 0 && D[l] < best) { to = l; wall = 0; }
    this.nw = wall;
    return to;
  }
}
const DIAG = [[0, 2, NG + 1], [0, 3, 1 - NG], [1, 2, NG - 1], [1, 3, -NG - 1]];
const STEP0 = [1, -1, NG, -NG, NG + 1, 1 - NG, NG - 1, -NG - 1], STEP1 = [1, -1, UN, -UN];
