/** Flight of anything thrown, stepped the same way by server and clients. */
import { groundY, rayStatic } from './island.js';

const hyp = Math.hypot;
export const groundN = (x, z) => { const a = groundY(x - 0.4, z) - groundY(x + 0.4, z), b = groundY(x, z - 0.4) - groundY(x, z + 0.4), l = hyp(a, 0.8, b); return [a / l, 0.8 / l, b / l]; };

/** Advance q {x,y,z,vx,vy,vz} by h seconds. Returns the surface normal it met, or null. */
export function fly(q, B, h, build) {
  q.vy -= B.g * h;
  const dx = q.vx * h, dy = q.vy * h, dz = q.vz * h, l = hyp(dx, dy, dz) || 1e-6;
  const u = [dx / l, dy / l, dz / l];
  let t = l, n = null;
  const st = rayStatic(q.x, q.y, q.z, u[0], u[1], u[2], l + 0.12);
  if (st.kind && st.t < t + 0.1) { t = Math.max(0, st.t - 0.08); n = st.kind === 1 ? groundN(q.x + u[0] * t, q.z + u[2] * t) : [-u[0], 0.2, -u[2]]; }
  const br = build.ray(q.x, q.y, q.z, u[0], u[1], u[2], t + 0.1);
  if (br.piece) { t = Math.max(0, br.t - 0.08); n = br.piece.t === 'floor' ? [0, u[1] < 0 ? 1 : -1, 0] : br.piece.d === 0 ? [0, 0, -Math.sign(u[2]) || 1] : [-Math.sign(u[0]) || 1, 0, 0]; }
  q.x += u[0] * t;
  q.y += u[1] * t;
  q.z += u[2] * t;
  if (n && !B.contact) {
    const d = q.vx * n[0] + q.vy * n[1] + q.vz * n[2];
    q.vx = (q.vx - 1.4 * d * n[0]) * 0.62;
    q.vy = (q.vy - 1.4 * d * n[1]) * 0.62;
    q.vz = (q.vz - 1.4 * d * n[2]) * 0.62;
  }
  return n;
}

/** Bend a homing shot toward a point, no faster than its kind can turn. */
export function home(q, B, h, x, y, z) {
  const v = hyp(q.vx, q.vy, q.vz) || 1, dx = x - q.x, dy = y - q.y, dz = z - q.z, d = hyp(dx, dy, dz) || 1;
  const c = (q.vx * dx + q.vy * dy + q.vz * dz) / (v * d), a = Math.acos(Math.max(-1, Math.min(1, c)));
  if (a < 1e-3) return;
  const u = Math.min(1, (B.turn * h) / a);
  q.vx += (dx / d * v - q.vx) * u;
  q.vy += (dy / d * v - q.vy) * u;
  q.vz += (dz / d * v - q.vz) * u;
  const n = v / (hyp(q.vx, q.vy, q.vz) || 1);
  q.vx *= n; q.vy *= n; q.vz *= n;
}
