/**
 * What the five beyond the fiftieth night can do. The ringer is fought to a beat, the
 * Lampkeeper in the dark, the sisters from two sides at once, the Admiral with nothing but
 * steel, and the last one knows who you are.
 */
import { ST, wrap, turn, absent } from './states.js';
import { groundY, rayStatic } from './island.js';
import * as R from './rules.js';

const hyp = Math.hypot, f2 = (n) => +n.toFixed(2);
const go = (z, st, dur) => { z.st = st; z.t = 0; z.dur = dur; z.step = 0; };
const circle = (x, z, r) => (p) => hyp(p.x - x, p.z - z) < r;
/** Inside a strip that starts at (x, z) and runs along a. */
const strip = (x, z, a, len, w, y) => (p) => { const dx = p.x - x, dy = p.z - z, u = dx * Math.sin(a) + dy * Math.cos(a), v = Math.abs(dx * Math.cos(a) - dy * Math.sin(a)); return u > -0.4 && u < len && v < w / 2 + 0.25 && Math.abs(p.y - y) < 2.4; };
const aim = (z, p) => Math.atan2(p.x - z.x, p.z - z.z);
const lead = (p, t) => [p.x + p.vx * t, p.z + p.vz * t];

/** Things that come down on where somebody stands. k: what the phone draws; r: how wide. */
const rain = (k, c, r, gap, T, dmg) => ({
  start(s, z) { go(z, ST.cast, 2.7); },
  run(s, z) {
    const L = s.living(), n = 4 + 2 * L.length + 2 * z.lap + z.life;
    if (!L.length || z.step >= n || z.t < 0.6 + z.step * gap) return;
    const i = z.step++, p = L[i % L.length], a = s.rnd() * 6.283, d = i < L.length ? 0 : 1.5 + s.rnd() * 4.5, [px, pz] = lead(p, 0.6), x = px + Math.cos(a) * d, y = pz + Math.sin(a) * d, g = s.build.surface(x, y, 20);
    s.tele({ k: 'circle', x, z: y, r, t: T, c });
    s.emit({ e: 'fx', k, x: f2(x), y: f2(g), z: f2(y), r, t: T }, null);
    s.after(T, () => { s.area(circle(x, y, r), z.dmg * dmg, { x, z: y }, 5, 4); s.smash(x, g + 1, y, 1.7, 260); });
  },
});

/** Behind somebody's back, if there is room. */
function behind(s, z, p, r = 2.6) {
  s.emit({ e: 'fx', k: 'blink', x: f2(z.x), y: f2(z.y), z: f2(z.z), r: 2 }, null);
  for (let i = 0; i < 6; i++) {
    const a = p.yaw + Math.PI + [0, 0.5, -0.5, 1, -1, 1.6][i], x = p.x + Math.sin(a) * r, y = p.z + Math.cos(a) * r;
    if (groundY(x, y) < -1.2 || !s.build.clear(p.x, p.y + 1, p.z, x, p.y + 1, y)) continue;
    z.x = x; z.z = y; z.y = s.build.surface(x, y, p.y + 0.3);
    break;
  }
  z.yaw = aim(z, p);
  s.emit({ e: 'fx', k: 'blink', x: f2(z.x), y: f2(z.y), z: f2(z.z), r: 2 }, null);
}

/** For the table in boss.js. summon: opens doors in the air for a list of the dead. */
export const deeds = (summon, old) => ({
  // ------------------------------------------------------------ Brother Toll
  bells: { cd: 13, can: (s, z, d) => d < 42, ...rain('bell', 'gold', 2.7, 0.24, 1.35, 0.8) },
  knell: { ...old.quake, cd: 10 },
  choir: { mark: true, start(s, z) { go(z, ST.roar, 2); }, run(s, z) { if (!z.step && z.t > 0.6) { z.step = 1; summon(s, z, [...Array(3 + 2 * s.active().length)].map((_, i) => ['listener', 'fisher', 'walker'][i % 3])); } } },
  // ---------------------------------------------------------- the Lampkeeper
  dark: {
    cd: 24, can: () => true,
    start(s, z, tgt) { go(z, ST.cast, 2.5); z.prey = tgt.id; s.emit({ e: 'lights', id: z.id, t: 10 }, null); },
    run(s, z) {
      if (z.step || z.t < 1.9) return;
      z.step = 1;
      const p = s.players.get(z.prey);
      for (const q of s.living()) q.dimT = s.t + 8;
      if (p && !absent(p) && !p.tower) behind(s, z, p, 3.4);
      z.cd = 0.55; // long enough to hear it breathe
    },
  },
  beam: {
    cd: 13, can: (s, z, d) => d > 3 && d < 30,
    start(s, z, tgt) {
      go(z, ST.cast, 4.9);
      const w = s.rnd() < 0.5 ? 1 : -1, a = aim(z, tgt);
      Object.assign(z, { yaw: a, ray: [a - w * 1.5, w * 3.4], burnt: new Map() });
      s.emit({ e: 'fx', k: 'ray', id: z.id, x: f2(z.x), y: f2(z.y), z: f2(z.z), a: f2(z.ray[0]), w: f2(z.ray[1]), at: 1.1, t: 3.4, r: 30 }, null);
    },
    run(s, z) {
      const u = (z.t - 1.1) / 3.4;
      if (u < 0 || u > 1) return;
      const a = z.ray[0] + z.ray[1] * u;
      for (const p of s.living()) {
        const d = hyp(p.x - z.x, p.z - z.z);
        if (p.tower || d > 30 || d < 0.8 || p.safe > s.t || Math.abs(wrap(aim(z, p) - a)) > 0.05 + 0.4 / d || s.t - (z.burnt.get(p.id) ?? -9) < 1.5 || !s.build.clear(z.x, z.y + 2.4, z.z, p.x, p.y + 1.2, p.z)) continue;
        z.burnt.set(p.id, s.t);
        const G = p.g; // a step through it at the right time is as good as a wall
        if (G && s.t - G.dv < 0.42) { s.emit({ e: 'slip', id: p.id }, p.id); continue; }
        s.hurt(p, z.dmg * 0.7, z, 'beam');
        s.emit({ e: 'stun', t: 0.7 }, p.id);
      }
    },
  },
  oil: {
    cd: 9, can: (s, z, d) => d > 4 && d < 32,
    start(s, z, tgt) { go(z, ST.throw, 1.8); z.prey = tgt.id; },
    run(s, z, dt) {
      const p = s.players.get(z.prey);
      if (!p || z.step >= 3 || z.t < 0.75 + z.step * 0.24) return;
      z.yaw = turn(z.yaw, aim(z, p), dt * 5);
      const i = z.step++, a = z.yaw + 1.57, [x, y] = lead(p, 0.7), w = (i - 1) * 3.1, to = [x + Math.sin(a) * w, p.y, y + Math.cos(a) * w];
      const T = s.lob('bottle', [z.x + Math.sin(z.yaw), z.y + 3.1, z.z + Math.cos(z.yaw)], to, z, z.dmg * 0.35);
      s.tele({ k: 'circle', x: to[0], z: to[2], r: 2.6, t: T, c: 'ember' });
    },
  },
  moths: { mark: true, start(s, z) { go(z, ST.roar, 2); }, run(s, z) { if (!z.step && z.t > 0.6) { z.step = 1; summon(s, z, [...Array(3 + 2 * s.active().length)].map((_, i) => ['runner', 'stalker', 'crawler'][i % 3])); } } },
  // ----------------------------------------------------------- Ebb and Flow
  change: {
    cd: 9, can: (s, z) => !!z.half,
    start(s, z) { go(z, ST.gone, 0.9); for (const q of [z, z.half]) if (q) s.emit({ e: 'fx', k: 'blink', x: f2(q.x), y: f2(q.y), z: f2(q.z), r: 2 }, null); },
    run(s, z) {
      const q = z.half;
      if (z.step || z.t < 0.7 || !q) return;
      z.step = 1;
      [z.x, z.y, z.z, q.x, q.y, q.z] = [q.x, q.y, q.z, z.x, z.y, z.z];
      for (const o of [z, q]) { const p = s.nearest(o.x, o.y, o.z); if (p) o.yaw = aim(o, p); s.emit({ e: 'fx', k: 'blink', x: f2(o.x), y: f2(o.y), z: f2(o.z), r: 2 }, null); }
      z.cd = 0.4;
    },
  },
  cross: { // both of them cut the ground, and the cuts meet where you stand
    cd: 11, can: (s, z, d) => !!z.half && d < 24,
    start(s, z, tgt) {
      go(z, ST.slam, 1.9);
      const [x, y] = lead(tgt, 0.55);
      z.cuts = [z, z.half].flatMap((q) => { const a = Math.atan2(x - q.x, y - q.z); return (z.life ? [-0.24, 0.24] : [0]).map((o) => [q.x, q.y, q.z, a + o]); });
      z.yaw = aim(z, tgt);
      go(z.half, ST.cast, 1.9);
      for (const [cx, , cz, a] of z.cuts) s.tele({ k: 'line', x: cx, z: cz, yaw: a, len: 27, w: 2.5, t: 1.1, c: 'sea' });
    },
    run(s, z) {
      if (z.step || z.t < 1.1) return;
      z.step = 1;
      let hit = new Set();
      for (const [x, y, q, a] of z.cuts) {
        s.emit({ e: 'fx', k: 'surge', x: f2(x), y: f2(y), z: f2(q), a: [f2(a)], r: 27 }, null);
        const inside = strip(x, q, a, 27, 2.5, y);
        s.area((p) => !hit.has(p.id) && inside(p) && !!hit.add(p.id), z.dmg * 0.95, z, 9, 5);
        for (let u = 3; u < 26; u += 3) s.smash(x + Math.sin(a) * u, y + 1, q + Math.cos(a) * u, 1, 190);
      }
      hit = null;
    },
  },
  // --------------------------------------------------------- Admiral Sterne
  flash: { // the hand on the hilt, one breath, and he is behind you
    cd: 10, can: (s, z, d) => d > 4 && d < 17,
    start(s, z, tgt) { go(z, ST.wind, 1.02); z.prey = tgt.id; z.runs = z.life ? 2 : 1; line(s, z, tgt, 1.02); },
    run(s, z, dt) {
      if (!z.step) {
        if (z.t < z.hot) return;
        z.step = 1; z.cut = new Set(); z.st = ST.charge; z.left = 13; z.dur = z.t + 0.9;
      }
      if (z.step === 1) {
        const v = Math.min(z.left, 34 * dt), ox = z.x, oz = z.z;
        s.shove(z, Math.sin(z.yaw) * v, Math.cos(z.yaw) * v);
        z.left -= v;
        for (const p of s.living()) if (!z.cut.has(p.id) && !p.tower && hyp(p.x - z.x, p.z - z.z) < 1.55 && Math.abs(p.y - z.y) < 2) { z.cut.add(p.id); s.area((q) => q === p, z.dmg * 1.15, z, 6, 3); }
        if (z.left > 0.05 && hyp(z.x - ox, z.z - oz) > v * 0.2) return;
        z.step = 2;
        const p = s.players.get(z.prey);
        if (--z.runs > 0 && p && !absent(p)) { go(z, ST.wind, 0.78); line(s, z, p, 0.78); } else z.dur = z.t + 0.75;
      }
    },
  },
  broadside: { cd: 15, can: (s, z, d) => d < 44, ...rain('shell', 'ember', 2.9, 0.2, 1.3, 0.75) },
  staff: { mark: true, start(s, z) { go(z, ST.roar, 1.8); }, run(s, z) { if (!z.step && z.t > 0.6) { z.step = 1; summon(s, z, ['officer', 'fisher', 'fisher', ...(s.active().length > 2 ? ['officer', 'gunner'] : [])]); } } },
  // ----------------------------------------------------------- the Undertow
  maw: { ...old.grasp, cd: 15 },
  wake: { ...old.surge, cd: 9 },
  spears: { ...old.rift, cd: 12 },
  stars: { ...old.storm, cd: 13 },
  ground: { ...old.quake, cd: 10 },
  drown: { mark: true, start(s, z) { go(z, ST.roar, 2); }, run(s, z) { if (!z.step && z.t > 0.6) { z.step = 1; summon(s, z, [...Array(4 + 2 * s.active().length)].map((_, i) => ['runner', 'fisher', 'stalker', 'walker'][i % 4])); } } },
  yours: { // your own gun
    cd: 7, can: (s, z, d) => d > 3.5 && d < 38,
    start(s, z, tgt) { go(z, ST.shoot, 2.7); z.prey = tgt.id; s.emit({ e: 'fx', k: 'cock', id: z.id, x: f2(z.x), y: f2(z.y), z: f2(z.z) }, null); },
    run(s, z, dt) {
      const p = s.players.get(z.prey);
      if (!p || absent(p)) return;
      z.yaw = turn(z.yaw, aim(z, p), dt * 2.6); // slower than somebody who keeps running round it
      if (z.step >= 11 || z.t < 0.85 + z.step * 0.13) return;
      z.step++;
      const sn = Math.sin(z.yaw), c = Math.cos(z.yaw), o = [z.x + sn * 0.9, z.y + 1.9, z.z + c * 0.9], far = hyp(p.x - z.x, p.z - z.z), w = 0.035, r = () => (s.rnd() - 0.5) * 2 * w;
      const a = z.yaw + r(), up = (p.y + 1.15 - o[1]) / Math.max(1, far) + r(), l = hyp(1, up), d = [Math.sin(a) / l, up / l, Math.cos(a) / l];
      const T = s.build.ray(...o, ...d, 44), W = rayStatic(...o, ...d, T.t);
      let end = Math.min(T.t, W.t), hit = null;
      for (const q of s.living()) {
        const ex = q.x - o[0], ey = q.y + 1 - o[1], ez = q.z - o[2], t = ex * d[0] + ey * d[1] + ez * d[2];
        if (t > 0 && t < end && hyp(ex - d[0] * t, ez - d[2] * t) < 0.42 && Math.abs(ey - d[1] * t) < 1) { end = t; hit = q; }
      }
      s.emit({ e: 'zshot', id: z.id, to: [f2(o[0] + d[0] * end), f2(o[1] + d[1] * end), f2(o[2] + d[2] * end)], h: hit ? 0 : W.t < T.t ? W.kind : T.piece ? 5 : 0 }, null);
      if (hit) { const G = hit.g, up2 = G?.on && Math.abs(wrap(Math.atan2(z.x - hit.x, z.z - hit.z) - hit.yaw)) < 1.2; s.hurt(hit, z.dmg * (up2 ? 0.045 : 0.15), z, 'shot'); } else if (T.piece && T.t <= W.t) s.hitPiece(T.piece, 60, z);
    },
  },
  steps: { ...old.blink, cd: 7 },
});

function line(s, z, p, t) {
  z.yaw = aim(z, p); z.hot = t;
  s.tele({ k: 'line', x: z.x, z: z.z, yaw: z.yaw, len: 13.5, w: 2, t, c: 'gold' });
  s.emit({ e: 'fx', k: 'hilt', id: z.id, x: f2(z.x), y: f2(z.y), z: f2(z.z), t }, null);
}

/** Which powers belong to which of its lives. Not listed: all of them. */
const LIVES = { maw: [0], wake: [0], spears: [0, 1], stars: [1], ground: [1], bells: null, yours: [2], steps: [1, 2], drown: [0, 1] };
export const has = (z, k) => z.kind !== 'undertow' || !LIVES[k] || LIVES[k].includes(z.life);

/** Something about one of them the moment it comes. */
export function born(sim, z) {
  if (z.kind === 'ebb') {
    const o = sim.spawn('flow', z.x + 5, z.z - 3, false);
    if (o) { Object.assign(o, { twin: z, awake: false, smart: false, hp: 1e6, max: 1e6, scale: R.BOSSES.ebb.scale, st: ST.move, cutAt: sim.t + 6 }); z.half = o; }
  }
  if (z.kind === 'undertow') { // it takes the face of whoever has killed most
    let top = null;
    for (const p of sim.active()) if (!top || p.kills > top.kills) top = p;
    z.face = top ? { l: top.look, c: top.coat, s: top.slot, g: top.gun } : null;
  }
}

/** The sister who does not fight hand to hand: always where you are not looking. */
export function sister(sim, z, dt) {
  const b = z.twin;
  if (!b || b.hp <= 0 || sim.boss !== b) { sim.zs.delete(z.id); return; }
  z.t += dt;
  const p = sim.players.get(b.target || b.aim) ?? sim.nearest(b.x, b.y, b.z), q = p && !absent(p) && p.state === 'alive' ? p : sim.nearest(z.x, z.y, z.z);
  const settle = () => { const g = sim.build.surface(z.x, z.z, z.y, 0.9); z.y += Math.max(-dt * 9, Math.min(dt * 6, g - z.y)); };
  if (b.st >= ST.kneel && b.st <= ST.recoil) { z.st = ST.idle; z.cutAt = Math.max(z.cutAt, sim.t + 1.6); return settle(); } // she cannot help her now
  if (b.st === ST.gone) { z.st = ST.gone; return; }
  if (!q) { z.st = ST.idle; return settle(); }
  if (z.st === ST.cast) {
    if (b.doing === 'cross') { if (z.t > z.dur) go(z, ST.move, 0); return settle(); }
    if (!z.step && z.t >= 1.15 && z.cut) {
      z.step = 1;
      const [x, y, w, a] = z.cut;
      sim.emit({ e: 'fx', k: 'surge', x: f2(x), y: f2(y), z: f2(w), a: [f2(a)], r: 22 }, null);
      sim.area(strip(x, w, a, 22, 2.3, y), b.dmg * 0.6, z, 6, 4);
    }
    if (z.t > 1.6) go(z, ST.move, 0);
    return settle();
  }
  // the far side of whoever her sister is fighting
  const a = Math.atan2(q.x - b.x, q.z - b.z), x = q.x + Math.sin(a) * 9, y = q.z + Math.cos(a) * 9, dx = x - z.x, dz = y - z.z, d = hyp(dx, dz) || 1, v = Math.min(d, Math.min(7.5, 1.6 + d) * dt);
  z.st = ST.move;
  sim.shove(z, (dx / d) * v, (dz / d) * v);
  if (d > 26) { z.x = x; z.z = y; }
  z.yaw = turn(z.yaw, aim(z, q), dt * 5);
  if (sim.t > z.cutAt && d < 5 && !b.doing) {
    z.cutAt = sim.t + (b.life ? 3.6 : 5.4) + sim.rnd() * 1.6;
    go(z, ST.cast, 1.6);
    const [px, pz] = lead(q, 0.35), w = Math.atan2(px - z.x, pz - z.z);
    z.yaw = w;
    z.cut = [z.x, z.y, z.z, w];
    sim.tele({ k: 'line', x: f2(z.x), z: f2(z.z), yaw: f2(w), len: 22, w: 2.3, t: 1.15, c: 'pale' });
  }
  settle();
}

/** The Admiral turns bullets with his blade as long as he is on his feet and sees them come. */
export function turned(sim, z, n, head, how) {
  if (z.kind !== 'sterne' || (how !== 'gun' && how !== 'tower') || z.doing || (z.st !== ST.move && z.st !== ST.idle && z.st !== ST.sweep)) return n;
  if (sim.t - (z.rang ?? -9) > 0.09) { z.rang = sim.t; sim.emit({ e: 'fx', k: 'deflect', id: z.id, x: f2(z.x), y: f2(z.y + 2), z: f2(z.z) }, null); }
  return n * (head ? 0.4 : 0.25);
}

/** A new life. The last one is about you. */
export function reborn(sim, z) {
  if (z.kind === 'undertow' && z.life === 2) Object.assign(z, { scale: R.FACE.scale, h: R.FACE.h, r: R.FACE.r, spd: R.FACE.spd });
  if (z.kind === 'undertow') for (const k of Object.keys(z.abil)) z.abil[k] = sim.t + 3 + sim.rnd() * 3;
}
