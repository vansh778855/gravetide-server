/**
 * The old road, from when the island had a hospital, a hotel and a school: once round the
 * camp, with an arm down to the pier, one to the church and one to the soldiers. Server and
 * phones both read it: nothing grows on it, the ground under it is even, and what was left
 * standing on it is a wall.
 */
import { smooth } from './rng.js';

export const ROAD_W = 2.35; // half its width
/** Where the soldiers once landed: round, level and made of concrete. r: its edge. */
export const PAD = { x: 110.5, z: -27.5, y: 5.72, r: 6.6, yaw: 0.62 };
/** The desk under the mast where the island's radio stood. */
export const DESK = { x: 68.1, z: -49.8, yaw: 0.76 };

const LINES = [
  // from the pier past the hospital, the market and the hotel, round behind the camp to the school
  [[8.8, 65], [7.6, 56], [4.6, 47], [-2, 38], [-9.5, 30], [-18.5, 25.8], [-28.5, 24.9], [-40, 23.4], [-49, 17], [-53.5, 6], [-52, -8], [-46, -19], [-37.5, -24.8], [-28.5, -25.5], [-17, -25.8], [-7, -28.8], [6, -32], [20, -33.6], [33, -31], [47, -29.4], [59, -27.5], [69, -21], [74, -10], [75.2, 2], [74.6, 13], [72, 22]],
  // the short way: from the pier past the petrol station
  [[7.6, 56], [17, 54.5], [28, 47.5], [38, 40], [44, 31], [45.2, 20], [46.4, 9], [50, -1.5], [59, -6.5], [68, -5.5], [75.2, 2]],
  // out to the church
  [[-53.5, 6], [-60, -1.5], [-68, -4.2], [-79, -3.6], [-88.5, -2.8], [-97, 1.5]],
  // to the soldiers
  [[74, -10], [82, -14.5], [91, -17.5]],
];

/** A smooth line through a few points, with a spot every metre and a half. */
function curve(p) {
  const q = [], P = (i) => p[Math.max(0, Math.min(p.length - 1, i))];
  for (let i = 0; i < p.length - 1; i++) {
    const [a, b, c, d] = [P(i - 1), P(i), P(i + 1), P(i + 2)];
    for (let k = 0; k < 16; k++) {
      const t = k / 16;
      q.push([0, 1].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t)));
    }
  }
  q.push(p.at(-1));
  let len = 0;
  const L = q.map((o, i) => (len += i ? Math.hypot(o[0] - q[i - 1][0], o[1] - q[i - 1][1]) : 0)), n = Math.round(len / 1.5), out = [];
  for (let i = 0, k = 0; i <= n; i++) {
    const s = (len * i) / n;
    while (k < q.length - 2 && L[k + 1] < s) k++;
    const u = (s - L[k]) / (L[k + 1] - L[k] || 1), dx = q[k + 1][0] - q[k][0], dz = q[k + 1][1] - q[k][1], l = Math.hypot(dx, dz) || 1;
    out.push({ x: q[k][0] + dx * u, z: q[k][1] + dz * u, dx: dx / l, dz: dz / l, s });
  }
  return out;
}
/** Every road as spots in its middle: where, which way it runs, and how many metres along. */
export const ROADS = LINES.map(curve);

/** Visits the spots of a square grid near a road: f(index, metres from the middle, which road, how many spots along). */
export function stamp(n, step, off, reach, f) {
  const C = (v) => Math.max(0, Math.min(n - 1, v));
  ROADS.forEach((R, r) => {
    for (let i = 0; i < R.length - 1; i++) {
      const a = R[i], b = R[i + 1], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
      const i0 = C(Math.ceil((Math.min(a.x, b.x) - reach - off) / step)), i1 = C(Math.floor((Math.max(a.x, b.x) + reach - off) / step));
      const j0 = C(Math.ceil((Math.min(a.z, b.z) - reach - off) / step)), j1 = C(Math.floor((Math.max(a.z, b.z) + reach - off) / step));
      for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) {
        const px = k * step + off - a.x, pz = j * step + off - a.z, t = Math.max(0, Math.min(1, (px * dx + pz * dz) / l2)), d = Math.hypot(px - dx * t, pz - dz * t);
        if (d < reach) f(j * n + k, d, r, i + t);
      }
    }
  });
}

/** A spot on a road: s metres along, off metres to its right, with the direction it runs there. */
export function along(r, s, off = 0) {
  const R = ROADS[r], i = Math.max(0, Math.min(R.length - 2, Math.floor((s / R.at(-1).s) * (R.length - 1)))), a = R[i], b = R[i + 1], t = Math.max(0, Math.min(1, (s - a.s) / (b.s - a.s || 1)));
  return { x: a.x + (b.x - a.x) * t + a.dz * off, z: a.z + (b.z - a.z) * t - a.dx * off, yaw: Math.atan2(a.dx, a.dz) };
}

/** Evens out the ground under the roads. H: heights on an n x n grid, keep(x, z): 0 where nothing may be touched. Returns how far each spot is from a road. */
export function pave(H, n, step, off, keep) {
  const at = (x, z) => { const u = (x - off) / step, v = (z - off) / step, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * n + i; return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + n] * (1 - a) + H[k + n + 1] * a) * b; };
  const hs = ROADS.map((R) => {
    let h = R.map((p) => at(p.x, p.z));
    for (let k = 0; k < 3; k++) h = h.map((_, i) => { let t = 0, w = 0; for (let j = Math.max(0, i - 3); j <= Math.min(h.length - 1, i + 3); j++) { t += h[j]; w++; } return t / w; });
    return h;
  });
  const D = new Float32Array(n * n).fill(99), A = new Float64Array(n * n), B = new Float64Array(n * n);
  stamp(n, step, off, 7, (k, d, r, u) => {
    const i = Math.min(Math.floor(u), hs[r].length - 2), w = 1 / (0.3 + d * d) ** 2;
    if (d < D[k]) D[k] = d;
    A[k] += (hs[r][i] + (hs[r][i + 1] - hs[r][i]) * (u - i)) * w;
    B[k] += w;
  });
  for (let k = 0; k < D.length; k++) if (D[k] < 6.4) H[k] += (A[k] / B[k] - H[k]) * (1 - smooth(ROAD_W + 0.4, 6.4, D[k])) * keep((k % n) * step + off, Math.floor(k / n) * step + off);
  return D;
}
