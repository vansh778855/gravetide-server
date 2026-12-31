/** What the camp's machines do on their own: whom they pick, and what happens to it. */
import { FIRE } from './island.js';
import { ST } from './states.js';
import * as R from './rules.js';
import { stun } from './brain.js';
import { traitor } from './newdead.js';

const hyp = Math.hypot, f2 = (n) => +n.toFixed(2);
/** Lower is better, in the order of R.AIMS. */
const WISH = [(p, z, d) => d, (p, z) => hyp(z.x - FIRE.x, z.z - FIRE.z), (p, z, d) => -z.max * 1e3 + d, (p, z, d) => z.hp * 1e3 + d];
const real = (sim, z) => z.st !== ST.gone && z.st !== ST.feign && z.st !== ST.under && z.st !== ST.doze && !(z.veil > sim.t) && z.hp > 0;
const heavy = (z) => z.lap !== undefined || !!R.ZOMBIES[z.kind]?.heavy;
/** Nothing between the machine and its target. Its own body does not count. */
function sees(sim, p, z, up) {
  const dx = z.x - p.cx, dz = z.z - p.cz, d = hyp(dx, dz) || 1, y = p.cy + up;
  return sim.build.clear(p.cx + (dx / d) * 0.6, y, p.cz + (dz / d) * 0.6, z.x, z.y + z.h * 0.55, z.z);
}
/** The mouth of each machine above the ground, for sight and for sparks. */
export const MOUTH = { turret: 1.1, flame: 1.15, frost: 1.9, harpoon: 1.35, mortar: 1.2, coil: 2.5 };

/** The best target in reach, or null. */
function pick(sim, p, T) {
  const far = R.towerRange(p.t, p.lv), l = [];
  for (const z of sim.zs.values()) {
    const d = hyp(z.x - p.cx, z.z - p.cz);
    if (d < far + z.r && d > (T.min ?? 0) && real(sim, z)) l.push([WISH[p.aim](p, z, d), z]);
  }
  if (!l.length) return null;
  l.sort((a, b) => a[0] - b[0]);
  if (p.t === 'mortar') { // not one of them: the thick of it
    let best = null, bs = -1;
    for (const [, z] of l.slice(0, 16)) { let n = 0; for (const [, q] of l) if (hyp(q.x - z.x, q.z - z.z) < 3.4) n++; if (n > bs) { bs = n; best = z; } }
    return best;
  }
  if (p.t === 'frost') return l[0][1];
  for (const [, z] of l) if (sees(sim, p, z, MOUTH[p.t])) return z;
  return null;
}

const hit = (sim, p, z, n, dir) => { sim.tool = p; const dead = sim.damage(z, n, p.by, 'tower', false, dir); sim.tool = null; return dead; };

const ACT = {
  turret(sim, p, z, n) { hit(sim, p, z, n * (0.8 + sim.rnd() * 0.4), [z.x - p.cx, z.z - p.cz]); },

  /** Everything in the mouth of it burns. */
  flame(sim, p, z, n, T) {
    const a = Math.atan2(z.x - p.cx, z.z - p.cz), far = R.towerRange(p.t, p.lv);
    for (const q of [...sim.zs.values()]) {
      const dx = q.x - p.cx, dz = q.z - p.cz, d = hyp(dx, dz);
      if (d > far + q.r || !real(sim, q)) continue;
      const off = Math.abs(((Math.atan2(dx, dz) - a + 9.42477796) % 6.283185307) - Math.PI);
      if (off > T.cone && d > 1.2) continue;
      if (q !== z && !sees(sim, p, q, MOUTH.flame)) continue;
      if (!hit(sim, p, q, n * (1 - 0.4 * (d / far)), null)) { q.burn = Math.max(q.burn, T.burn); q.burnBy = p.by; }
    }
  },

  /** A ring of cold: slow at first, stiff once the stone is strong. */
  frost(sim, p, z, n, T) {
    const far = R.towerRange(p.t, p.lv), ice = T.freeze[p.lv - 1];
    for (const q of [...sim.zs.values()]) {
      if (hyp(q.x - p.cx, q.z - p.cz) > far + q.r || Math.abs(q.y - p.cy) > 4 || !real(sim, q)) continue;
      q.slow = Math.max(q.slow, T.slow);
      if (!hit(sim, p, q, n, null) && !heavy(q) && sim.rnd() < ice) stun(sim, q, 1.1);
    }
    sim.emit({ e: 'fx', k: 'frost', id: p.id, x: f2(p.cx), y: f2(p.cy), z: f2(p.cz), r: f2(far) }, null);
  },

  /** One bolt, straight through the line. */
  harpoon(sim, p, z, n, T) {
    const o = [p.cx, p.cy + MOUTH.harpoon, p.cz], v = [z.x - o[0], z.y + z.h * 0.55 - o[1], z.z - o[2]], l = hyp(...v) || 1, d = v.map((k) => k / l), far = R.towerRange(p.t, p.lv), row = [];
    for (const q of sim.zs.values()) {
      if (!real(sim, q)) continue;
      const u = [q.x - o[0], q.y + q.h * 0.5 - o[1], q.z - o[2]], a = u[0] * d[0] + u[1] * d[1] + u[2] * d[2];
      if (a > 0 && a < far + 4 && hyp(u[0] - d[0] * a, (u[1] - d[1] * a) * 0.6, u[2] - d[2] * a) < q.r + 0.35) row.push([a, q]);
    }
    row.sort((a, b) => a[0] - b[0]);
    const got = row.slice(0, R.towerHits(p.t, p.lv)), end = got.length ? Math.max(l, got.at(-1)[0] + 1.5) : l;
    for (const [, q] of got) if (!hit(sim, p, q, n * (heavy(q) ? T.heavy : 1), [d[0], d[2]]) && q.lap === undefined) stun(sim, q, T.pin, R.ZOMBIES[q.kind].heavy ? ST.stagger : ST.down);
    sim.emit({ e: 'fx', k: 'harpoon', id: p.id, to: [f2(o[0] + d[0] * end), f2(o[1] + d[1] * end), f2(o[2] + d[2] * end)] }, null);
  },

  /** High over the walls and down on the crowd. */
  mortar(sim, p, z, n) {
    const o = [p.cx, p.cy + MOUTH.mortar, p.cz], T = 1.4 + hyp(z.x - o[0], z.z - o[2]) / 19, B = R.BLASTS.bomb, k = z.st === ST.move ? 0.8 : 0;
    const to = [z.x + (z.vx || 0) * T * k, z.y + 0.2, z.z + (z.vz || 0) * T * k];
    const q = sim.launch('bomb', o, [(to[0] - o[0]) / T, (to[1] - o[1]) / T + 0.5 * B.g * T, (to[2] - o[2]) / T], p.by, n);
    q.tool = p;
  },

  /** From one to the next to the next. */
  coil(sim, p, z, n) {
    const at = [[f2(p.cx), f2(p.cy + MOUTH.coil), f2(p.cz)]], seen = new Set();
    let q = z, k = 1;
    for (let i = R.towerHits(p.t, p.lv); i > 0 && q; i--) {
      seen.add(q);
      at.push([f2(q.x), f2(q.y + q.h * 0.6), f2(q.z)]);
      const from = q;
      if (!hit(sim, p, q, n * k, null) && !heavy(q) && sim.rnd() < 0.4) stun(sim, q, 0.35);
      k *= 0.85;
      q = null;
      let bd = 6;
      for (const r of sim.zs.values()) { const d = hyp(r.x - from.x, r.z - from.z); if (d < bd && !seen.has(r) && real(sim, r)) { bd = d; q = r; } }
    }
    sim.emit({ e: 'fx', k: 'chain', id: p.id, l: at }, null);
  },
};

/** One machine, one tick. */
export function work(sim, p, dt) {
  if (p.turned) return traitor(sim, p, dt, MOUTH[p.t]);
  const T = R.TOWERS[p.t];
  p.cd = (p.cd ?? 0) - dt;
  p.look = (p.look ?? sim.rnd() * 0.3) - dt;
  let z = p.at ? sim.zs.get(p.at) : null;
  if (z && !real(sim, z)) z = null;
  if (p.look <= 0 || !z) {
    if (p.look > 0 && !p.at) return; // looked a moment ago and saw nobody
    p.look = 0.3;
    z = pick(sim, p, T);
    p.at = z?.id ?? 0;
  }
  if (!z) return;
  if (!(p.am > 0)) { // empty: it says so once
    if (!p.dry) { p.dry = true; sim.emit({ e: 'dry', id: p.id }, null); }
    return;
  }
  p.dry = false;
  sim.tshots.push([p.id, z.id]);
  if (p.cd > 0) return;
  p.cd = T.every;
  p.am = Math.max(0, p.am - T.use);
  sim.busyT.add(p);
  ACT[p.t](sim, p, z, R.towerDmg(p.t, p.lv), T);
}

/** What went into it so far, for the day it is sold. */
export function worth(p) {
  const all = { cash: 0, wood: 0, stone: 0, metal: 0 };
  for (let l = 1; l <= p.lv; l++) for (const [k, n] of Object.entries(R.towerPrice(p.t, l))) all[k] += n;
  return all;
}
