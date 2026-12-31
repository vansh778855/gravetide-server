/** Five named bosses, one every tenth night, then again and stronger. */
import { clamp } from './rng.js';
import { groundY } from './island.js';
import { ST, wrap, turn, KI, absent } from './states.js';
import { portal } from './extras.js';
import { SITES } from './ruins.js';
import { spirit, stricken, steady, choose, strike, contact, mind, favourite } from './duel.js';
import { deeds, has, born, turned } from './deep.js';
import * as R from './rules.js';

const hyp = Math.hypot;

export function spawnBoss(sim, kind, lap) {
  const B = R.BOSSES[kind], n = Math.max(1, sim.active().length);
  const { x, z } = sim.landing(Math.PI / 2 + 0.12);
  const hp = Math.round(B.hp * R.DUEL.hp * R.bossScale(n) * (1 + 0.9 * lap) * sim.mercy);
  const o = {
    id: 65001 + (sim.wave % 400), kind, lap, x, y: groundY(x, z), z, yaw: Math.PI, hp, max: hp, spd: B.spd, st: ST.move, t: 0, dur: 0, r: B.r, h: B.h, scale: B.scale,
    cd: 2, think: 0, tx: 0, tz: 0, by: new Map(), side: 0, stuck: 0, slow: 0, burn: 0, look: 0, wall: null, vx: 0, vz: 0,
    dmg: B.dmg * (1 + 0.3 * lap) * sim.mercy ** 0.5, abil: {}, step: 0, hard: 0, veil: 0, lost: 0, move: 'chop', aim: 0, aimAt: 0, since: 0, ...spirit(kind),
  };
  for (const k of B.abilities) o.abil[k] = sim.t + 4 + sim.rnd() * 5;
  sim.zs.set(o.id, o);
  sim.boss = o;
  sim.bossDue = false;
  sim.ring = null;
  sim.emit({ e: 'spawn', id: o.id, k: KI[kind], x: +x.toFixed(2), z: +z.toFixed(2), rise: 0, look: 0, s: B.scale }, null);
  born(sim, o);
  sim.emit({ e: 'boss', b: sim.bossInfo() }, null);
  return o;
}

/** Damage taken after hides and veils. */
export function bossHurt(sim, z, n, head, how) {
  if (z.hard > sim.t) n *= head ? 0.8 : 0.2;
  if (how === 'fire') n *= 0.6;
  n = turned(sim, z, n, head, how);
  // it remembers what hurts it. A gun that has done too much of the work finds its skin grown over
  const g = sim.gun;
  if (g && (how === 'gun' || how === 'blast')) {
    const T = (z.taste ??= {});
    if (z.wary === g) n *= 0.45;
    else {
      T[g] = (T[g] ?? 0) + n;
      if (z.wary && (z.relief += n) > z.max * 0.14) { z.wary = null; sim.emit({ e: 'wary', id: z.id, w: '' }, null); }
      if (T[g] > z.max * 0.24) { T[g] = 0; z.relief = 0; z.wary = g; sim.emit({ e: 'wary', id: z.id, w: g }, null); }
    }
  }
  if (z.veil > sim.t) {
    z.veilHit = (z.veilHit ?? 0) + n;
    if (z.veilHit > z.max * 0.03) z.veil = 0;
  }
  return n;
}

const say = (sim, z, k) => sim.emit({ e: 'abil', id: z.id, k, n: R.ABILITY[k] }, null);
const go = (z, st, dur) => { z.st = st; z.t = 0; z.dur = dur; z.step = 0; };
const front = (z, d) => [z.x + Math.sin(z.yaw) * d, z.z + Math.cos(z.yaw) * d];
const circle = (x, z, r) => (p) => hyp(p.x - x, p.z - z) < r;
const f2 = (n) => +n.toFixed(2);
const open = (z, p) => Math.abs(wrap(Math.atan2(p.x - z.x, p.z - z.z) - z.yaw)) < 1.6;

/** What stands in the way gets a plain blow from above. */
const WALL = { L: 0, w: 1, s: [['chop']] };
/** Hands that are busy with something else, in front of it. */
const BUSY = new Set(['reload', 'heal', 'cure', 'eat', 'drink', 'revive', 'open', 'work', 'cook', 'sleep']);

/** The crew does not walk in. It steps out of doors in the air. */
function summon(sim, z, list) {
  const hue = R.BOSSES[z.kind].hue, n = Math.min(4, Math.ceil(list.length / 3)), a0 = sim.rnd() * 6.283;
  for (let i = 0; i < n; i++) {
    let x = z.x, y = z.z;
    for (let k = 0; k < 8; k++) {
      const a = a0 + (i / n) * 6.283 + k * 0.4, r = 5 + sim.rnd() * 4;
      x = z.x + Math.cos(a) * r;
      y = z.z + Math.sin(a) * r;
      if (groundY(x, y) > 0.2 && !sim.build.blocked(x, y, groundY(x, y))) break;
    }
    portal(sim, x, y, list.filter((_, q) => q % n === i), hue);
  }
}

/** Ability table. can: when it may start; run: called every tick with step control. */
const A = {
  // ---------------------------------------------------------- Captain Morrow
  slam: {
    cd: 7, can: (s, z, d) => d < 7.5,
    start(s, z) { go(z, ST.slam, 1.7); const [x, y] = front(z, 2.6); z.at = [x, y]; s.tele({ k: 'circle', x, z: y, r: 4.3, t: 0.98 }); },
    run(s, z) {
      if (z.step || z.t < 0.97) return;
      z.step = 1;
      s.emit({ e: 'fx', k: 'slam', x: z.at[0], y: z.y, z: z.at[1], r: 4.3 }, null);
      s.area(circle(...z.at, 4.3), z.dmg * 1.25, z, 9, 4.5);
      s.smash(z.at[0], z.y + 1, z.at[1], 3, 420);
    },
  },
  charge: {
    cd: 11, can: (s, z, d) => d > 7 && d < 30,
    start(s, z, tgt) { go(z, ST.wind, 0.95); z.yaw = Math.atan2(tgt.x - z.x, tgt.z - z.z); z.hitSet = new Set(); s.tele({ k: 'line', x: z.x, z: z.z, yaw: z.yaw, len: 19, w: 2.6, t: 0.95 }); },
    run(s, z, dt) {
      if (!z.step) {
        if (z.t < 0.95) return;
        z.step = 1;
        z.st = ST.charge;
        z.dur = 0.95 + 1.45;
      }
      const ox = z.x, oz = z.z;
      s.walk(z, z.x + Math.sin(z.yaw) * 5, z.z + Math.cos(z.yaw) * 5, 13, dt, 0);
      for (const p of s.living()) if (!z.hitSet.has(p.id) && hyp(p.x - z.x, p.z - z.z) < 1.7 && Math.abs(p.y - z.y) < 2) { z.hitSet.add(p.id); s.area((q) => q === p, z.dmg, z, 12, 5); }
      if (z.wall) { const w = z.wall; z.wall = null; if (s.build.byId.get(w.id)) { s.hitPiece(w, 900 * R.BREAK.wall, z); s.emit({ e: 'fx', k: 'crash', x: w.cx, y: w.cy + 1, z: w.cz, r: 2 }, null); } }
      if (hyp(z.x - ox, z.z - oz) < 13 * dt * 0.2) { s.smash(z.x + Math.sin(z.yaw), z.y + 1, z.z + Math.cos(z.yaw), 1.4, 600 * dt * 4); }
    },
  },
  anchors: {
    cd: 13, can: (s, z, d) => d < 42,
    start(s, z) { go(z, ST.cast, 2.7); },
    run(s, z) {
      const L = s.living(), n = 4 + 2 * L.length + 2 * z.lap;
      if (!L.length || z.step >= n || z.t < 0.6 + z.step * 0.17) return;
      const i = z.step++, p = L[i % L.length], a = s.rnd() * 6.28, r = i < L.length ? 0 : 1.5 + s.rnd() * 4.5, T = 1.2;
      const x = p.x + p.vx * 0.6 + Math.cos(a) * r, y = p.z + p.vz * 0.6 + Math.sin(a) * r, g = s.build.surface(x, y, 20);
      s.tele({ k: 'circle', x, z: y, r: 2.4, t: T, c: 'sea' });
      s.emit({ e: 'fx', k: 'anchor', x: f2(x), y: f2(g), z: f2(y), r: 2.4, t: T }, null);
      s.after(T, () => { s.area(circle(x, y, 2.4), z.dmg * 0.8, { x, z: y }, 5, 4); s.smash(x, g + 1, y, 1.7, 260); });
    },
  },
  crew: { mark: true, start(s, z) { go(z, ST.roar, 2.0); }, run(s, z) { if (!z.step && z.t > 0.6) { z.step = 1; const n = s.active().length; summon(s, z, [...Array(4 + 2 * n)].map((_, i) => (i % 3 ? 'fisher' : 'walker'))); } } },
  // ------------------------------------------------------------- Mother Rot
  bile: {
    cd: 9, can: (s, z, d) => d < 34,
    start(s, z) { go(z, ST.cast, 2.0); },
    run(s, z) {
      if (z.step || z.t < 0.5) return;
      z.step = 1;
      const L = s.living(), n = 6 + 2 * L.length;
      for (let i = 0; i < n && L.length; i++) {
        const p = L[i % L.length], a = s.rnd() * 6.28, r = i < L.length ? 0 : 2 + s.rnd() * 5, T = 1.0 + i * 0.13;
        const x = p.x + p.vx * 0.5 + Math.cos(a) * r, y = p.z + p.vz * 0.5 + Math.sin(a) * r;
        s.tele({ k: 'circle', x, z: y, r: 2.2, t: T, c: 'acid' });
        s.after(T, () => { s.emit({ e: 'fx', k: 'bile', x, y: groundY(x, y), z: y, r: 2.2 }, null); s.area(circle(x, y, 2.2), z.dmg * 0.5, z, 0, 0, 'acid'); s.pool('acid', x, y, 2.2, 6, 9); s.smash(x, groundY(x, y) + 1, y, 1.4, 120); });
      }
    },
  },
  leech: {
    cd: 14, can: (s, z, d) => d > 2.5 && d < 17,
    start(s, z, tgt) { go(z, ST.cast, 4); z.prey = tgt.id; z.cut = false; z.gnaw = 0; s.emit({ e: 'beam', id: z.id, p: tgt.id, at: 0.7, t: 3.6, c: 'acid' }, null); },
    run(s, z, dt) {
      const p = s.players.get(z.prey);
      if (p) z.yaw = turn(z.yaw, Math.atan2(p.x - z.x, p.z - z.z), dt * 3);
      if (z.cut || z.t < 0.7 || z.t > 3.6) return;
      if (!p || p.state !== 'alive' || hyp(p.x - z.x, p.z - z.z) > 18 || !s.build.clear(z.x, z.y + 2.2, z.z, p.x, p.y + 1.1, p.z) || !open(z, p)) {
        z.cut = true;
        z.t = Math.max(z.t, z.dur - 0.7);
        s.emit({ e: 'beam', id: z.id, off: 1 }, null);
        return;
      }
      if ((z.gnaw -= dt) > 0) return;
      z.gnaw = 0.4;
      s.hurt(p, z.dmg * 0.13, z, 'leech');
      z.hp = Math.min(z.max, z.hp + z.max * 0.0035);
    },
  },
  breath: {
    cd: 7.5, can: (s, z, d) => d < 8,
    start(s, z) { go(z, ST.roar, 2.1); s.tele({ k: 'cone', x: z.x, z: z.z, yaw: z.yaw, r: 9, a: 0.62, t: 0.6, c: 'acid' }); },
    run(s, z) {
      if (z.t < 0.6 + z.step * 0.3 || z.step > 4) return;
      z.step++;
      s.emit({ e: 'fx', k: 'breath', x: z.x, y: z.y + 2.4, z: z.z, yaw: z.yaw, r: 9 }, null);
      s.area((p) => { const dx = p.x - z.x, dy = p.z - z.z, d = hyp(dx, dy); return d < 9 && Math.abs(wrap(Math.atan2(dx, dy) - z.yaw)) < 0.62; }, z.dmg * 0.3, z, 0, 0, 'acid');
    },
  },
  brood: { mark: true, start(s, z) { go(z, ST.roar, 2.0); }, run(s, z) { if (!z.step && z.t > 0.6) { z.step = 1; const n = s.active().length; summon(s, z, [...Array(4 + 2 * n)].map((_, i) => (i % 2 ? 'crawler' : 'runner'))); } } },
  // ---------------------------------------------------------------- Ironjaw
  hurl: {
    cd: 6.5, can: (s, z, d) => d > 7 && d < 46,
    start(s, z, tgt) { go(z, ST.throw, 1.5); z.prey = tgt.id; },
    run(s, z, dt) {
      const p = s.players.get(z.prey);
      if (!p) return;
      if (z.step) return;
      z.yaw = turn(z.yaw, Math.atan2(p.x - z.x, p.z - z.z), dt * 4);
      if (z.t < 0.82) return;
      z.step = 1;
      const to = [p.x + p.vx * 0.8, p.y, p.z + p.vz * 0.8];
      const T = s.lob('scrap', [z.x + Math.sin(z.yaw) * 1.2, z.y + 3.6, z.z + Math.cos(z.yaw) * 1.2], to, z, z.dmg);
      s.tele({ k: 'circle', x: to[0], z: to[2], r: 3.4, t: T });
    },
  },
  disks: {
    cd: 10, can: (s, z, d) => d > 6 && d < 36,
    start(s, z, tgt) { go(z, ST.cast, 2.6); z.prey = tgt.id; },
    run(s, z, dt) {
      const p = s.players.get(z.prey), n = z.hp < z.max * 0.5 ? 5 : 3;
      if (!p) return;
      z.yaw = turn(z.yaw, Math.atan2(p.x - z.x, p.z - z.z), dt * 4);
      if (z.step >= n || z.t < 0.95 + z.step * 0.27) return;
      const T = hyp(p.x - z.x, p.z - z.z) / 17, a = Math.atan2(p.x + p.vx * T * 0.6 - z.x, p.z + p.vz * T * 0.6 - z.z) + [0, 0.22, -0.22, 0.1, -0.1][z.step++];
      const y = Math.max(z.y, p.y) + 1.05, o = [z.x + Math.sin(a) * 1.5, y, z.z + Math.cos(a) * 1.5];
      s.launch('disk', o, [Math.sin(a) * 17, 0, Math.cos(a) * 17], z, z.dmg * 0.75);
    },
  },
  hide: { cd: 21, can: (s, z) => z.hp < z.max * 0.92, start(s, z) { go(z, ST.roar, 1.4); z.hard = s.t + 8; }, run() {} },
  quake: {
    cd: 9, can: (s, z, d) => d < 13,
    start(s, z) { go(z, ST.slam, 1.7); s.tele({ k: 'ring', x: z.x, z: z.z, r: 14, t: 0.97 }); },
    run(s, z) {
      if (z.step || z.t < 0.97) return;
      z.step = 1;
      const x = z.x, y = z.z, base = z.y, hit = new Set();
      s.emit({ e: 'fx', k: 'quake', x, y: base, z: y, r: 14 }, null);
      s.smash(x, base + 1, y, 3.4, 460);
      for (let i = 1; i <= 24; i++) s.after(i * 0.065, () => {
        const r = i * 0.065 * 9;
        for (const p of s.living()) {
          const d = hyp(p.x - x, p.z - y);
          if (hit.has(p.id) || Math.abs(d - r) > 0.75 || p.y > s.build.surface(p.x, p.z, p.y) + 0.4 || Math.abs(p.y - base) > 2.4) continue;
          hit.add(p.id);
          s.area((q) => q === p, z.dmg * 0.85, { x, z: y }, 5, 6);
        }
      });
    },
  },
  // --------------------------------------------------------------- the Widow
  storm: {
    cd: 13, can: (s, z, d) => d < 36,
    start(s, z) { go(z, ST.cast, 3.9); s.emit({ e: 'fx', k: 'stars', id: z.id, n: 6 + 2 * s.living().length, t: 3.4 }, null); },
    run(s, z) {
      const L = s.living(), n = 6 + 2 * L.length;
      if (!L.length || z.step >= n || z.t < 1.0 + z.step * 0.24) return;
      const i = z.step++, a = (i / n) * 6.283 + z.t * 1.4, p = L[i % L.length];
      s.orb('star', [z.x + Math.cos(a) * 1.9, z.y + 3.3, z.z + Math.sin(a) * 1.9], p, z, z.dmg * 0.42);
    },
  },
  grip: {
    cd: 15, can: (s, z, d) => d > 4 && d < 28,
    start(s, z, tgt) {
      go(z, ST.cast, 2.9);
      z.yaw = Math.atan2(tgt.x - z.x, tgt.z - z.z);
      z.at = s.living().slice(0, 1 + z.lap).map((_, i) => { const p = i ? s.living().find((q) => q !== tgt) ?? tgt : tgt; return [p.x + p.vx * 0.5, p.z + p.vz * 0.5]; });
      for (const [x, y] of z.at) { s.tele({ k: 'circle', x, z: y, r: 2.9, t: 1.15, c: 'crimson' }); s.emit({ e: 'fx', k: 'grip', x: f2(x), y: f2(s.build.surface(x, y, 20)), z: f2(y), r: 2.9, t: 1.15 }, null); }
    },
    run(s, z) {
      if (z.step || z.t < 1.15) return;
      z.step = 1;
      for (const p of s.living()) {
        if (p.tower || !z.at.some(([x, y]) => hyp(p.x - x, p.z - y) < 2.9)) continue;
        s.emit({ e: 'grip', id: p.id, t: 1.5 }, null);
        s.hurt(p, z.dmg * 0.25, z, 'grip');
        s.after(1.5, () => { if (z.hp > 0 && p.state === 'alive') s.hurt(p, z.dmg * 0.6, z, 'grip'); });
      }
    },
  },
  shriek: {
    cd: 13, can: (s, z, d) => d < 14,
    start(s, z) { go(z, ST.roar, 1.8); z.veil = 0; s.tele({ k: 'ring', x: z.x, z: z.z, r: 13, t: 0.7, c: 'pale' }); },
    run(s, z) {
      if (z.step || z.t < 0.7) return;
      z.step = 1;
      s.emit({ e: 'fx', k: 'shriek', x: z.x, y: z.y + 2.8, z: z.z, r: 13 }, null);
      for (const p of s.living()) if (!p.tower && hyp(p.x - z.x, p.z - z.z) < 13) { s.hurt(p, z.dmg * 0.3, z, 'shriek'); s.emit({ e: 'stun', t: 3 }, p.id); }
    },
  },
  blink: {
    cd: 8, can: (s, z, d) => d > 5,
    start(s, z, tgt) { go(z, ST.gone, 0.75); z.prey = tgt.id; s.emit({ e: 'fx', k: 'blink', x: z.x, y: z.y, z: z.z, r: 2 }, null); },
    run(s, z) {
      if (z.step || z.t < 0.6) return;
      z.step = 1;
      const p = s.players.get(z.prey);
      if (!p || absent(p)) return;
      for (let i = 0; i < 6; i++) {
        const a = p.yaw + Math.PI + (i - 2) * 0.5, x = p.x + Math.sin(a) * 2.6, y = p.z + Math.cos(a) * 2.6;
        if (groundY(x, y) < -1.2 || !s.build.clear(p.x, p.y + 1, p.z, x, p.y + 1, y)) continue;
        z.x = x; z.z = y; z.y = s.build.surface(x, y, p.y + 0.3);
        break;
      }
      z.yaw = Math.atan2(p.x - z.x, p.z - z.z);
      s.emit({ e: 'fx', k: 'blink', x: z.x, y: z.y, z: z.z, r: 2 }, null);
      z.cd = 0.35;
    },
  },
  veil: { cd: 17, can: () => true, start(s, z) { go(z, ST.cast, 0.9); z.veil = s.t + 7; z.veilHit = 0; s.emit({ e: 'fx', k: 'blink', x: z.x, y: z.y, z: z.z, r: 2 }, null); }, run() {} },
  // ------------------------------------------------------------ the Tide King
  surge: {
    cd: 8, can: (s, z, d) => d < 26,
    start(s, z, tgt) {
      go(z, ST.slam, 1.7);
      z.yaw = Math.atan2(tgt.x - z.x, tgt.z - z.z);
      z.rays = (z.hp < z.max * 0.5 ? [-0.7, -0.35, 0, 0.35, 0.7] : [-0.42, 0, 0.42]).map((a) => z.yaw + a);
      for (const a of z.rays) s.tele({ k: 'line', x: z.x, z: z.z, yaw: a, len: 27, w: 2.9, t: 0.98, c: 'sea' });
    },
    run(s, z) {
      if (z.step || z.t < 0.97) return;
      z.step = 1;
      s.emit({ e: 'fx', k: 'surge', x: z.x, y: z.y, z: z.z, a: z.rays.map((n) => +n.toFixed(2)), r: 27 }, null);
      s.area((p) => z.rays.some((a) => { const dx = p.x - z.x, dy = p.z - z.z, u = dx * Math.sin(a) + dy * Math.cos(a), w = Math.abs(dx * Math.cos(a) - dy * Math.sin(a)); return u > 0 && u < 27 && w < 1.6 && p.y < z.y + 2.4; }), z.dmg, z, 10, 5);
      for (const a of z.rays) for (let u = 3; u < 26; u += 3) s.smash(z.x + Math.sin(a) * u, z.y + 1, z.z + Math.cos(a) * u, 1, 210);
    },
  },
  rift: {
    cd: 12, can: (s, z, d) => d < 48,
    start(s, z) { go(z, ST.cast, 3.0); },
    run(s, z) {
      const L = s.living(), n = 5 + L.length + z.lap;
      if (!L.length || z.step >= n || z.t < 0.55 + z.step * 0.26) return;
      const p = L[z.step++ % L.length], a = s.rnd() * 6.283, T = 1.05, w = 1.9, len = 19;
      const x = p.x + p.vx * 0.5 - Math.sin(a) * 8.5, y = p.z + p.vz * 0.5 - Math.cos(a) * 8.5, g = p.y;
      s.tele({ k: 'line', x, z: y, yaw: a, len, w, t: T, c: 'gold' });
      s.emit({ e: 'fx', k: 'rift', x: f2(x), y: f2(g + 1.5), z: f2(y), yaw: f2(a), r: len, t: T }, null);
      s.after(T, () => {
        s.area((q) => { const dx = q.x - x, dy = q.z - y, u = dx * Math.sin(a) + dy * Math.cos(a), v = Math.abs(dx * Math.cos(a) - dy * Math.sin(a)); return u > 0 && u < len && v < w / 2 + 0.25 && Math.abs(q.y - g) < 2; }, z.dmg * 0.75, { x, z: y }, 7, 3);
        for (let u = 3; u < len; u += 3) s.smash(x + Math.sin(a) * u, g + 1, y + Math.cos(a) * u, 0.8, 190);
      });
    },
  },
  thunder: {
    cd: 12, can: (s, z, d) => d < 60,
    start(s, z) { go(z, ST.cast, 2.4); },
    run(s, z) {
      if (z.step >= 9 || z.t < 0.4 + z.step * 0.22) return;
      z.step++;
      const L = s.living();
      if (!L.length) return;
      const p = L[z.step % L.length], near = z.step % 3 === 0 ? 5 : 1.2;
      const x = p.x + p.vx * 0.7 + (s.rnd() - 0.5) * near * 2, y = p.z + p.vz * 0.7 + (s.rnd() - 0.5) * near * 2;
      s.tele({ k: 'circle', x, z: y, r: 2.7, t: 0.95, c: 'bolt' });
      s.after(0.95, () => { s.emit({ e: 'fx', k: 'bolt', x, y: s.build.surface(x, y, 20), z: y, r: 2.7 }, null); s.area(circle(x, y, 2.7), z.dmg * 0.9, { x, z: y }, 4, 4); s.smash(x, s.build.surface(x, y, 20) + 1, y, 1.8, 320); });
    },
  },
  grasp: {
    cd: 16, can: (s, z, d) => d > 5 && d < 20,
    start(s, z) { go(z, ST.cast, 2.8); s.emit({ e: 'pull', id: z.id, r: 20, t: 2.6, s: 5.2 }, null); },
    run(s, z) { if (z.t < 0.5 + z.step * 0.4 || z.step > 5) return; z.step++; s.area((p) => hyp(p.x - z.x, p.z - z.z) < 20, z.dmg * 0.08, z, 0, 0, 'sea'); },
  },
  court: { mark: true, start(s, z) { go(z, ST.cast, 2.0); }, run(s, z) { if (!z.step && z.t > 0.6) { z.step = 1; const n = s.active().length; summon(s, z, ['brute', ...[...Array(5 + 2 * n)].map((_, i) => ['fisher', 'runner', 'spitter', 'walker'][i % 4])]); } } },
};

Object.assign(A, deeds(summon, A));

/** It does not fit through that door. So it stands before it, and sends others in. */
function besiege(sim, z, dt, s, settle) {
  const x = s.door.x + s.door.nx * 9, y = s.door.z + s.door.nz * 9, d = hyp(x - z.x, y - z.z), t = sim.t;
  if (d > 2.5) {
    z.st = ST.move;
    if ((z.think -= dt) <= 0) {
      z.think = 0.25;
      const a = Math.atan2(x - z.x, y - z.z), round = Math.abs(z.x - s.cx) < s.w * 1.5 + 4 && Math.abs(z.z - s.cz) < s.d * 1.5 + 4 && !sim.build.clear(z.x, z.y + 1.4, z.z, x, z.y + 1.4, y);
      if (round) { const o = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [s.cx + i * (s.w * 1.5 + 5), s.cz + j * (s.d * 1.5 + 5)]).filter(([i, j]) => sim.build.clear(z.x, z.y + 1.4, z.z, i, z.y + 1.4, j)).sort((p, q) => hyp(p[0] - x, p[1] - y) - hyp(q[0] - x, q[1] - y))[0]; z.tx = o ? o[0] : z.x + Math.sin(a + 1.4) * 6; z.tz = o ? o[1] : z.z + Math.cos(a + 1.4) * 6; } else { z.tx = x; z.tz = y; }
      z.wall = null;
    }
    return sim.walk(z, z.tx, z.tz, z.spd * (d > 30 ? 2.2 : 1.2), dt, 3.2);
  }
  z.yaw = turn(z.yaw, Math.atan2(-s.door.nx, -s.door.nz), dt * 2);
  if (z.st === ST.roar) {
    if (!z.step && z.t > 0.7) { z.step = 1; summon(sim, z, [...Array(2 + 2 * sim.living().length)].map((_, i) => ['runner', 'walker', 'fisher'][i % 3])); }
    if (z.t >= z.dur) { z.st = ST.idle; z.t = 0; }
  } else {
    z.st = ST.idle;
    if (t > (z.sendAt ??= t + 5) && sim.abroad < 26) { z.sendAt = t + 19; go(z, ST.roar, 2); }
  }
  return settle();
}

export function bossThink(sim, z, dt) {
  const B = R.BOSSES[z.kind];
  z.t += dt;
  z.cd -= dt;
  if (z.burn > 0) {
    z.burn -= dt;
    sim.damage(z, 40 * dt * R.hpScale(sim.tier) ** 0.4, z.burnBy, 'fire');
    if (z.hp <= 0) return;
  }
  const settle = () => { const g = sim.build.surface(z.x, z.z, z.y, 0.9); z.y = g > z.y ? Math.min(g, z.y + dt * 6) : Math.max(g, z.y - dt * 9); };
  if (stricken(sim, z, dt)) return settle();
  if (z.kind === 'motherrot') {
    z.aura = (z.aura ?? 0) - dt;
    if (z.aura <= 0) { z.aura = 0.5; for (const p of sim.living()) if (hyp(p.x - z.x, p.z - z.z) < 1.9 && Math.abs(p.y - z.y) < 2.5) sim.hurt(p, 2, z, 'acid'); }
  }
  if (z.doing) {
    A[z.doing].run(sim, z, dt);
    if (z.doing && z.t >= z.dur) { z.doing = null; z.st = ST.move; z.t = 0; z.cd = Math.max(z.cd, 0.5); }
    settle();
    return;
  }
  if (sim.t > z.aimAt) {
    // it remembers who hurt it most
    z.aimAt = sim.t + 7 + sim.rnd() * 4;
    let top = 0;
    z.aim = 0;
    for (const [id, n] of z.by) { const q = n - (z.seen?.get(id) ?? 0); if (q > top) { top = q; z.aim = id; } }
    z.seen = new Map(z.by);
    if (z.near) { z.aim = z.near; z.near = 0; } // but whoever just stopped its blade comes first
  }
  const foe = sim.players.get(z.aim), near = sim.nearest(z.x, z.y, z.z), dn = near ? hyp(near.x - z.x, near.z - z.z) : 99;
  let tgt = foe && foe.state === 'alive' && !foe.gone && near && dn > B.reach && hyp(foe.x - z.x, foe.z - z.z) < 32 ? foe : near;
  if (z.st === ST.sweep && z.prey !== 'wall') { const o = sim.players.get(z.target); if (o && !absent(o) && o.state === 'alive' && !o.tower) tgt = o; } // a string belongs to one of them
  steady(sim, z, dt, dn);
  if (!tgt) { z.st = ST.idle; z.str = null; return; }
  if (tgt.tower && z.st !== ST.sweep) return besiege(sim, z, dt, SITES[tgt.tower - 1], settle);
  const dx = tgt.x - z.x, dz = tgt.z - z.z, d = hyp(dx, dz), dy = Math.abs(tgt.y - z.y), at = Math.atan2(dx, dz), H = mind(z, tgt);
  H.far += (Math.min(d, 20) - H.far) * dt * 0.2;
  if (d < 10 && z.dirOk && tgt.state === 'alive') { const g = (sim.ring ??= { next: sim.t + 9 }); Object.assign(g, { p: tgt.id, x: (z.x + tgt.x) / 2, z: (z.z + tgt.z) / 2, until: sim.t + 1.5, life: z.life }); } // the others keep out of this

  if (z.st === ST.sweep) {
    const left = z.hitT - z.t, M = R.MOVES[z.move], wall = z.prey === 'wall', dash = !z.n && z.str?.dash;
    if (!wall) {
      // it follows with its eyes, and commits just before it strikes
      const lead = z.lead * clamp(1 - (left - 0.12) / 0.4, 0, 1);
      z.yaw = turn(z.yaw, at + lead, dt * (left > (M.w ? 0.34 : 0.2) ? 3.6 : left > 0 ? (z.lead ? 2.4 : 0.6) : 0.9));
      const gap = d - B.reach * 0.72, from = dash ? z.hitT * 0.38 : 0;
      if (gap > 0 && left > 0.04 && z.t > from) { const v = Math.min(dash ? 13 : 2.7, gap / Math.max(0.14, left - 0.06)); sim.shove(z, (dx / d) * v * dt, (dz / d) * v * dt); }
    }
    if (!z.step && z.t >= z.hitT) {
      z.step = 1;
      if (wall) { if (z.wall && sim.build.byId.get(z.wall.id)) sim.hitPiece(z.wall, z.dmg * B.struct * 1.6 * R.BREAK.wall, z); } else contact(sim, z);
      if (z.move === 'flop') sim.smash(z.x + Math.sin(z.yaw) * 1.5, z.y + 1, z.z + Math.cos(z.yaw) * 1.5, 2.4, 380);
    }
    if (z.t >= z.dur) {
      if (!wall && z.str && z.n < z.str.s.length - 1 && d < B.reach + 4.5) { z.n++; strike(sim, z, tgt, at); }
      else { z.st = ST.move; z.t = 0; z.str = z.red = null; z.prey = 'player'; z.since++; z.cd = R.DUEL.pause[Math.min(1, z.life)] * (0.75 + sim.rnd() * 0.6); }
    }
    settle();
    return;
  }

  const land = z.y > 0.2 || hyp(z.x, z.z) < 74;
  if (land) {
    if (z.marks.length && Math.max(1 - z.hp / z.max, z.bal * 0.8) >= 1 - z.marks[0]) { // hurt, or losing its balance: it calls the others
      z.marks.shift();
      const k = B.abilities.find((q) => A[q].mark);
      z.doing = k;
      say(sim, z, k);
      A[k].start(sim, z, tgt);
      return;
    }
    // somebody has their hands full in front of it. It was waiting for that
    if (tgt.busy && tgt.busy !== z.noted && BUSY.has(tgt.busy.k) && d < 11 && dy < 2.4) {
      z.noted = tgt.busy;
      if (sim.rnd() < (z.life ? 0.95 : 0.75)) { z.cd = Math.min(z.cd, 0.12); z.greedy = sim.t + 1.2; sim.emit({ e: 'sees', id: z.id, p: tgt.id }, null); }
    }
    if (z.cd <= 0) {
      const mad = z.hp < z.max * 0.35 ? 0.72 : 1, greedy = z.greedy > sim.t, s = dy < 2.4 && (z.dirOk || d < 3) ? choose(sim, z, tgt, d) : null;
      const ready = greedy && s ? [] : B.abilities.filter((k) => !A[k].mark && has(z, k) && z.abil[k] <= sim.t && A[k].can(sim, z, d));
      // up close it mostly fights with its hands; what it can do besides comes in between, or when they keep away
      if (ready.length && (!s || (z.since > 0 && sim.rnd() < (d > 7 ? 0.7 : 0.5)))) {
        const U = (z.shown ??= {});
        ready.sort((p, q) => (U[p] ?? 0) - (U[q] ?? 0) || z.abil[p] - z.abil[q]); // what they have seen least of, mostly
        const k = ready[sim.rnd() < 0.75 ? 0 : (sim.rnd() * ready.length) | 0], a = A[k];
        U[k] = (U[k] ?? 0) + 1;
        z.abil[k] = sim.t + a.cd * mad * (0.85 + sim.rnd() * 0.4);
        for (const o of B.abilities) if (o !== k && !A[o].mark) z.abil[o] = Math.max(z.abil[o], sim.t + 2.2 * mad);
        z.doing = k;
        z.since = 0;
        say(sim, z, k);
        A[k].start(sim, z, tgt);
        return;
      }
      if (s) { z.prey = 'player'; strike(sim, z, tgt, turn(z.yaw, at, 0.9), s); settle(); return; }
    }
  }

  z.think -= dt;
  if (z.think <= 0) {
    z.think = 0.25;
    z.dirOk = d < 14 && dy < 1.6 && sim.build.clear(z.x, z.y + 1.4, z.z, tgt.x, tgt.y + 1.2, tgt.z);
    if (!z.dirOk && !sim.steer(z)) { z.tx = tgt.x; z.tz = tgt.z; }
    if (z.dirOk) z.wall = null;
  }
  if (z.dirOk) { z.tx = tgt.x; z.tz = tgt.z; }
  if (z.wall) {
    const w = z.wall;
    if (!sim.build.byId.get(w.id)) z.wall = null;
    else if (hyp(w.cx - z.x, w.cz - z.z) < 2.9) {
      if (z.cd <= 0) { z.prey = 'wall'; strike(sim, z, null, Math.atan2(w.cx - z.x, w.cz - z.z), WALL); } else z.st = ST.idle;
      settle();
      return;
    }
  }
  z.st = ST.move;
  let sp = z.spd * (z.hp < z.max * 0.35 ? 1.15 : 1) * (z.veil > sim.t ? 1.35 : 1);
  const ring = B.reach * 0.92 + 0.5;
  if (land && z.dirOk && d < ring + 1.4) {
    // eye to eye: it does not stand and wait, it walks round them and looks for a gap
    if ((z.stalkT -= dt) <= 0) { z.stalkT = 1.1 + sim.rnd() * 1.5; z.stalk = favourite(H) ? -favourite(H) : sim.rnd() < 0.5 ? -1 : 1; }
    const q = at + Math.PI + z.stalk * 0.5, ex = tgt.x + Math.sin(q) * ring - z.x, ez = tgt.z + Math.cos(q) * ring - z.z, l = hyp(ex, ez) || 1, v = Math.min(l, sp * 0.62 * dt), ox = z.x, oz = z.z;
    sim.shove(z, (ex / l) * v, (ez / l) * v);
    if (hyp(z.x - ox, z.z - oz) < v * 0.3) z.stalk *= -1; // something is in its way
    z.yaw = turn(z.yaw, at, dt * 3.2);
    return settle();
  }
  if (d > 5) sp *= 1 + clamp((d - 5) / 5, 0, 1) * (z.life ? 1.5 : 1.15); // nobody simply walks away from it
  sp = Math.min(sp, z.life ? 6.2 : 5.3);
  if (d > 30) sp *= 1 + 0.5 * clamp((d - 30) / 12, 0, 1);
  if (z.slow > 0) { z.slow -= dt; sp *= 0.75; }
  sim.walk(z, z.tx, z.tz, sp, dt, 3.2);
}
