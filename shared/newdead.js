/**
 * The twelve who come later, from the seventh night to the eighty-fifth. Each of them is a
 * question with one good answer, and the answer is never more bullets.
 *
 * FIRST: what a kind does before it thinks of biting. true: that was all for this tick.
 * DEEDS: things that take a moment, by state. struck: what a blow does to one of them.
 * passed: what their death leaves behind. dreadful: once a tick, whatever outlives a thought.
 */
import { clamp } from './rng.js';
import { groundY } from './island.js';
import { ST, turn, wrap, absent } from './states.js';
import { seesFar } from './pack.js';
import { siteAt } from './ruins.js';
import { flesh } from './wounds.js';
import { go, stun, prey, strafe, hang, straight } from './brain.js';
import * as R from './rules.js';

const hyp = Math.hypot, f2 = (n) => +n.toFixed(2);
const flatD = (a, b) => hyp(b.x - a.x, b.z - a.z), ang = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
const fx = (sim, k, z, o = null) => sim.emit({ e: 'fx', k, id: z.id, x: f2(z.x), y: f2(z.y), z: f2(z.z), ...o }, null);
const D = R.DREADFUL;

// ------------------------------------------------------------------ first --
/** Straight to a place, if nothing is in the way. */
function toward(sim, z, x, y, sp, dt) {
  if (!straight(sim, z, x, y)) return false;
  z.st = ST.move;
  z.wall = z.way = null;
  sim.walk(z, x, y, sp, dt, 6);
  return true;
}

export const FIRST = {
  /** He walks up to you upright, and waits for his moment. */
  officer(sim, z, p, dt, K) {
    const d = flatD(z, p);
    if (z.low || z.cd <= 0 || d > 3.6 || d < 1.2 || !seesFar(sim, z, p)) return false;
    const a = ang(p, z) + z.orbit * 0.5;
    z.st = ST.move;
    strafe(sim, z, p, p.x + Math.sin(a) * 2.5, p.z + Math.cos(a) * 2.5, z.spd * 0.6, dt);
    void K;
    return true;
  },

  /** Iron where you have walked before, and will walk again. */
  poacher(sim, z, p, dt, K) {
    const t = sim.t, d = flatD(z, p);
    if (z.low || z.lost & 3 || p.snared > t || z.rage > t) return false; // somebody is caught: now he comes
    z.laid ??= 0;
    if (z.laid < D.snares && t > (z.layAt ??= t + 1 + sim.rnd() * 2) && d < 34 && !p.tower) {
      if (!z.plot || t > z.plotT) {
        const T = (p.trail ?? []).filter(([x, y]) => hyp(x - p.x, y - p.z) > 5 && hyp(x - z.x, y - z.z) < 17), q = T.length ? T[(sim.rnd() * T.length) | 0] : null;
        z.plot = q && groundY(...q) > 0.4 ? [q[0], q[1]] : [z.x, z.z];
        z.plotT = t + 6;
      }
      const near = hyp(z.plot[0] - z.x, z.plot[1] - z.z);
      if (near < 0.8 || (d < 11 && d > 5 && !siteAt(z.x, z.z))) {
        if (sim.snares.length < D.most && groundY(z.x, z.z) > 0.4 && !sim.snares.some((s) => hyp(s.x - z.x, s.z - z.z) < 2.2)) { go(z, ST.set, 1.5); return true; }
        z.plot = null;
        z.layAt = t + 1.5;
      } else if (toward(sim, z, ...z.plot, z.spd * 1.15, dt)) return true;
      else z.plot = null;
    }
    return d < 13 && d > 2.2 && z.laid > 0 && t < (z.patience ??= t + 28) && hang(sim, z, p, d, dt, { ranged: 18, keep: K.keep });
  },

  /** Those you have killed are not finished. */
  gravecaller(sim, z, p, dt, K) {
    const t = sim.t, d = flatD(z, p);
    if (t > (z.callAt ??= t + 3) && (z.calls ?? 0) < D.calls && d < 46 && sim.zs.size < R.MAX_ALIVE + 4 && fallenNear(sim, z).length) {
      z.callAt = t + 13 + sim.rnd() * 4;
      z.calls = (z.calls ?? 0) + 1;
      go(z, ST.call, 2.8);
      fx(sim, 'gravecall', z, { l: fallenNear(sim, z).slice(0, D.raise).map((g) => [f2(g.x), f2(g.y), f2(g.z)]) });
      return true;
    }
    return !z.low && d > 2.4 && hang(sim, z, p, d, dt, { ranged: 26, keep: K.keep });
  },

  /** A machine can be made to change its mind. */
  saboteur(sim, z, p, dt) {
    if (z.low || z.lost & 3 || z.turned) return false;
    let b = null, bd = 16;
    sim.build.around(z.x - 16, z.z - 16, z.x + 16, z.z + 16, (o) => { if (!o.lv || o.turned) return; const d = hyp(o.cx - z.x, o.cz - z.z); if (d < bd && Math.abs(o.cy - z.y) < 2) { bd = d; b = o; } });
    if (!b || flatD(z, p) < 1.7) return false;
    if (bd < 1.9) { z.yaw = Math.atan2(b.cx - z.x, b.cz - z.z); z.mark = b.id; go(z, ST.rig, D.rig); fx(sim, 'rigging', z, { t: b.id }); return true; }
    const k = (bd - 1.6) / bd;
    return toward(sim, z, z.x + (b.cx - z.x) * k, z.z + (b.cz - z.z) * k, z.spd * 1.1, dt);
  },

  /** She sews them together again as fast as you take them apart. */
  surgeon(sim, z, p, dt, K) {
    const t = sim.t, d = flatD(z, p);
    if (z.low || (z.lost & 3) === 3) return false;
    if (t > (z.sewAt ?? 0) && d > 2.2) {
      let q = z.care && sim.zs.get(z.care);
      if (!q || !wants(q) || flatD(q, z) > 17) {
        q = null;
        let bs = 15;
        for (const o of sim.zs.values()) if (o !== z && wants(o) && !(o.sewn >= 2)) { const s = flatD(o, z) - (o.lost ? 3 : 0); if (s < bs) { bs = s; q = o; } }
        z.care = q?.id ?? 0;
      }
      if (q) {
        if (flatD(q, z) < 1.5) { z.yaw = ang(z, q); go(z, ST.sew, D.sew); return true; }
        if (toward(sim, z, q.x, q.z, z.spd * 1.3, dt)) return true;
        z.care = 0;
      }
    }
    return d < 16 && d > 2.2 && hang(sim, z, p, d, dt, { ranged: 20, keep: K.keep });
  },

  /** Four of them in a box, and he would rather not carry it all the way. */
  pallbearer(sim, z, p) {
    if (z.open || (!(z.hp < z.max * 0.6) && !(flatD(z, p) < 10 && seesFar(sim, z, p)))) return false;
    z.open = true;
    go(z, ST.open, 2.4);
    fx(sim, 'coffin', z);
    return true;
  },

  /** On to your back, if it is free. */
  clinger(sim, z, p) {
    const d = flatD(z, p);
    if (z.low || (z.lost & 3) === 3 || p.clung || p.tower || p.state !== 'alive' || z.cd > 0 || d < 1.2 || d > 7 || z.flee > sim.t || Math.abs(p.y - z.y) > 1.8 || !seesFar(sim, z, p)) return false;
    go(z, ST.coil, 0.55);
    return true;
  },
};

const wants = (o) => o.hp > 0 && o.lap === undefined && !o.thrall && o.kind !== 'torn' && o.awake && o.st !== ST.under && o.st !== ST.rise && ((o.lost && !R.ZOMBIES[o.kind].crawl) || o.hp < o.max * 0.5);
const fallenNear = (sim, z) => sim.graves.filter((g) => hyp(g.x - z.x, g.z - z.z) < 30 && ![...sim.players.values()].some((p) => hyp(p.x - g.x, p.z - g.z) < 2.5)).slice(-D.raise);

/** It lands on somebody's shoulders. */
export function latch(sim, z, p) {
  if (p.clung || p.held || p.state !== 'alive' || z.hp <= 0) return false;
  p.clung = z.id;
  p.shake = 0;
  z.rideOn = p.id;
  z.gnaw = 0.9;
  go(z, ST.ride, D.ride);
  sim.emit({ e: 'cling', id: z.id, p: p.id, on: 1 }, null);
  return true;
}
function loosen(sim, p) {
  const z = sim.zs.get(p.clung);
  p.clung = 0;
  p.shake = 0;
  sim.emit({ e: 'cling', id: z?.id ?? 0, p: p.id, on: 0 }, null);
  if (!z) return;
  z.rideOn = 0;
  z.flee = sim.t + 2.5;
  z.cd = 2.5;
}

// ------------------------------------------------------------------ deeds --
export const DEEDS = {
  [ST.ride](sim, z, dt, K) {
    const p = sim.players.get(z.rideOn);
    if (!p || p.clung !== z.id || absent(p) || p.state !== 'alive') { if (p?.clung === z.id) loosen(sim, p); return go(z, ST.move); }
    z.yaw = p.yaw;
    z.x = p.x - Math.sin(p.yaw) * 0.26;
    z.z = p.z - Math.cos(p.yaw) * 0.26;
    z.y = p.y + 0.34;
    z.vx = z.vz = 0;
    if ((z.gnaw -= dt) <= 0) { z.gnaw = 0.95; sim.hurt(p, K.dmg * 0.5 * R.dmgScale(sim.tier), z, 'choke'); }
    if (z.hp <= 0) return;
    if (p.shake >= D.shake || z.t > z.dur) { // over the shoulder it goes
      loosen(sim, p);
      z.y = p.y;
      stun(sim, z, 1.5, ST.down);
      sim.push(z, [Math.sin(p.yaw), Math.cos(p.yaw)], 6);
    }
  },
  [ST.set](sim, z, dt) {
    sim.fall(z, dt);
    if (z.t < z.dur) return;
    const s = { id: (sim.sid = (sim.sid ?? 0) + 1), x: f2(z.x + Math.sin(z.yaw) * 0.5), z: f2(z.z + Math.cos(z.yaw) * 0.5) };
    s.y = f2(sim.build.surface(s.x, s.z, z.y + 0.4));
    sim.snares.push(s);
    sim.emit({ e: 'snare', id: s.id, x: s.x, y: s.y, z: s.z, on: 1 }, null);
    z.laid++;
    z.plot = null;
    z.layAt = sim.t + 3 + sim.rnd() * 3;
    go(z, ST.move);
  },
  [ST.call](sim, z, dt) {
    sim.fall(z, dt);
    if (!z.did && z.t >= 1.6) {
      z.did = true;
      for (const g of fallenNear(sim, z)) {
        sim.graves.splice(sim.graves.indexOf(g), 1);
        const o = sim.spawn(g.kind, g.x, g.z, true, { thrall: z.id });
        o.hp = o.max = Math.round(o.max * 0.6);
        flesh(o, R.ZOMBIES[g.kind]);
        o.rage = sim.t + 8;
        sim.total++;
      }
    }
    if (z.t >= z.dur) go(z, ST.move);
  },
  [ST.rig](sim, z, dt) {
    const o = sim.build.byId.get(z.mark);
    sim.fall(z, dt);
    if (!o || o.turned) return go(z, ST.move);
    if (z.t < z.dur) return;
    o.turned = z.id;
    o.turnT = sim.t + D.turned;
    z.turned = o.id;
    sim.emit({ e: 'turned', id: o.id, by: z.id, on: 1 }, null);
    go(z, ST.move);
  },
  [ST.sew](sim, z, dt) {
    const q = sim.zs.get(z.care);
    sim.fall(z, dt);
    if (!q || flatD(q, z) > 2.6) { z.care = 0; return go(z, ST.move); }
    z.yaw = turn(z.yaw, ang(z, q), dt * 5);
    if (q.st === ST.move || q.st === ST.idle) go(q, ST.stagger, 0.5); // it holds still for her
    if (z.t < z.dur) return;
    const K = R.ZOMBIES[q.kind], hp = Math.max(q.hp, q.max * 0.8);
    q.hp = hp;
    q.h = K.h;
    flesh(q, K);
    q.sewn = (q.sewn ?? 0) + 1;
    go(q, ST.getup, 0.95);
    sim.emit({ e: 'sewn', id: q.id, by: z.id }, null);
    z.care = 0;
    z.sewAt = sim.t + 5;
    go(z, ST.move);
  },
  [ST.open](sim, z, dt) {
    sim.fall(z, dt);
    if (!z.did && z.t > 1.0) {
      z.did = true;
      const s = Math.sin(z.yaw), c = Math.cos(z.yaw);
      ['runner', 'walker', sim.wave > 60 ? 'stalker' : 'runner', 'fisher'].forEach((k, i) => sim.after(i * 0.32, () => {
        if (sim.phase !== 'night' || sim.zs.size >= R.MAX_ALIVE + 8) return;
        const w = (i % 2 ? 1 : -1) * (0.6 + 0.4 * (i >> 1)), o = sim.spawn(k, z.x + s * 1.2 + c * w, z.z + c * 1.2 - s * w, false);
        o.y = z.y;
        o.yaw = z.yaw;
        o.rage = sim.t + 7;
        go(o, ST.getup, 0.95);
        sim.total++;
      }));
    }
    if (z.t < z.dur) return;
    z.spd *= 1.7; // so much lighter now
    go(z, ST.move);
  },
};

// ------------------------------------------------------------------ struck --
/** What of a blow gets through to one of these. -1: nothing at all, and everybody can see that. */
export function struck(sim, z, n, by, how, head, dir, part) {
  const t = sim.t, close = z.st === ST.stagger || z.st === ST.down || z.st === ST.getup;
  switch (z.kind) {
    case 'officer': {
      if (close) return n * 1.5; // his guard is broken
      if ((how !== 'gun' && how !== 'melee' && how !== 'tower') || !dir || z.st === ST.attack || z.lost & 2 || part > 3) return n;
      const l = hyp(...dir) || 1;
      if (-(dir[0] * Math.sin(z.yaw) + dir[1] * Math.cos(z.yaw)) / l < 0.3 || sim.rnd() > (how === 'melee' ? 0.6 : D.parry)) return n;
      if (t > (z.ringT ?? 0)) { z.ringT = t + 0.09; fx(sim, 'deflect', z, { y: f2(z.y + 1.35) }); }
      return -1;
    }
    case 'shade': // there is nothing there to hit, until it means to hit you
      return how === 'fire' || how === 'blast' || how === 'storm' || z.bare > t || close || z.st === ST.attack ? n : -1;
    case 'shellback':
      if (how === 'blast') { if (z.st !== ST.down) { go(z, ST.down, 3); fx(sim, 'flipped', z); } return n * 1.4; }
      if (z.cracked || how === 'fire' || how === 'spikes' || close || part > 3 || (z.st === ST.attack && z.t > z.dur * 0.18)) return n;
      z.dent = (z.dent ?? 0) + n;
      if (z.dent > z.max * 0.5) { z.cracked = true; go(z, ST.down, 2.4); fx(sim, 'flipped', z); return n; } // enough lead goes through anything
      if (t > (z.ringT ?? 0)) { z.ringT = t + 0.09; fx(sim, 'deflect', z, { y: f2(z.y + 1.3), s: 1 }); }
      return -1;
    case 'gloom': return how === 'fire' ? n * 2.5 : n; // it cannot bear light
    default: return n;
  }
}

/** Somebody died, one of these or anybody else. */
export function passed(sim, z, by, how) {
  if (z.lap !== undefined || z.den || sim.phase !== 'night') return;
  if (z.rideOn) { const p = sim.players.get(z.rideOn); if (p?.clung === z.id) loosen(sim, p); }
  if (COMMON.has(z.kind) && !z.thrall && z.y > 0.3 && how !== 'fire') { // ashes do not get up
    sim.graves.push({ x: z.x, y: z.y, z: z.z, kind: z.kind });
    if (sim.graves.length > 16) sim.graves.shift();
  }
  if (z.kind === 'gravecaller') {
    let n = 0;
    for (const q of [...sim.zs.values()]) if (q.thrall === z.id) { sim.damage(q, q.hp + 1, by, 'burst'); n++; }
    if (n) fx(sim, 'unbound', z, { n });
  }
  if (z.kind === 'stitched' && how !== 'blast' && how !== 'fire') {
    const s = Math.sin(z.yaw), c = Math.cos(z.yaw);
    fx(sim, 'split', z);
    for (const w of [1, -1]) {
      const o = sim.spawn('torn', z.x + c * 0.42 * w, z.z - s * 0.42 * w, false);
      Object.assign(o, { y: z.y, yaw: z.yaw, rage: sim.t + 20, look: z.look });
      o.lost = w > 0 ? 2 : 1; // the left half has the left arm
      go(o, ST.stagger, 0.8);
      sim.total++;
    }
  }
}
const COMMON = new Set(['walker', 'fisher', 'runner', 'crawler', 'stalker', 'spitter', 'thief']);

// -------------------------------------------------------------- every tick --
export function dreadful(sim, dt) {
  const t = sim.t;
  void dt;
  let gloom = null;
  for (const z of sim.zs.values()) {
    if (z.kind === 'shade') { if (z.st === ST.attack) z.bare = Math.max(z.bare ?? 0, t + D.bare); z.veil = z.bare > t ? 0 : t + 0.5; } else if (z.kind === 'gloom') (gloom ??= []).push(z);
  }
  for (const p of sim.players.values()) {
    if (p.gone) { if (p.clung) loosen(sim, p); continue; }
    p.dim = p.dimT > t || !!gloom && gloom.some((z) => flatD(z, p) < D.dark);
    if (p.clung) { const z = sim.zs.get(p.clung); if (!z || z.st !== ST.ride) loosen(sim, p); }
    if (p.state !== 'alive' || p.fl & R.PF.air) continue;
    for (let i = sim.snares.length - 1; i >= 0; i--) {
      const s = sim.snares[i];
      if (hyp(p.x - s.x, p.z - s.z) > 0.5 || Math.abs(p.y - s.y) > 0.6) continue;
      spring(sim, i, p);
      p.snared = t + D.held;
      sim.hurt(p, D.bite * R.dmgScale(sim.tier), { x: s.x, z: s.z }, 'snare');
      for (const z of sim.zs.values()) if (z.lap === undefined && z.awake && flatD(z, p) < 26) { z.rage = z.sure = t + 4; z.sureOf = p.id; z.held = -1; if (z.st === ST.prowl || z.st === ST.sneak || z.st === ST.seek) go(z, ST.move); }
      break;
    }
  }
}

function spring(sim, i, p) {
  const [s] = sim.snares.splice(i, 1);
  sim.emit({ e: 'snare', id: s.id, x: s.x, y: s.y, z: s.z, on: 0, ...(p ? { p: p.id, t: D.held } : null) }, null);
}
/** A blade put into one sets it off, and nobody is in it. */
export function poke(sim, p, fx0, fz0) {
  for (let i = sim.snares.length - 1; i >= 0; i--) {
    const s = sim.snares[i], dx = s.x - p.x, dz = s.z - p.z, d = hyp(dx, dz);
    if (d < 2.4 && Math.abs(s.y - p.y) < 1.4 && (d < 0.8 || (dx * fx0 + dz * fz0) / d > 0.3)) { spring(sim, i, null); return true; }
  }
  return false;
}
/** Daylight: nothing of it is left lying about. */
export function sweep(sim) {
  while (sim.snares.length) spring(sim, 0, null);
  sim.graves.length = 0;
  for (const o of sim.build.all()) if (o.turned) free(sim, o);
}
function free(sim, o) { o.turned = 0; sim.emit({ e: 'turned', id: o.id, on: 0 }, null); }

/** A tower that has changed sides: slower than it was, but it knows where you live. */
export function traitor(sim, o, dt, mouth) {
  const z = sim.zs.get(o.turned);
  if (!z || z.hp <= 0 || sim.t > o.turnT) { if (z) z.turned = 0; free(sim, o); return; }
  o.cd = (o.cd ?? 0) - dt;
  if (o.cd > 0) return;
  const y = o.cy + mouth, far = Math.min(24, R.towerRange(o.t, o.lv));
  let p = null, bd = far;
  for (const q of sim.living()) {
    const d = hyp(q.x - o.cx, q.z - o.cz), k = 0.6 / (d || 1);
    if (d < bd && d > 1 && !q.tower && sim.build.clear(o.cx + (q.x - o.cx) * k, y, o.cz + (q.z - o.cz) * k, q.x, q.y + 1.1, q.z)) { bd = d; p = q; }
  }
  if (!p) { o.cd = 0.3; return; }
  o.cd = clamp(R.TOWERS[o.t].every * 2, 0.55, 3);
  const n = clamp(R.towerDmg(o.t, o.lv) * 0.2, 4, 14) * R.dmgScale(sim.tier) * clamp(o.cd, 0.6, 1.6), wide = hyp(p.vx, p.vz) > 4 ? 0.6 : 0.15, miss = sim.rnd() < wide;
  sim.emit({ e: 'tshot', id: o.id, to: [f2(p.x + (miss ? 0.9 : 0)), f2(p.y + 1.1), f2(p.z + (miss ? 0.7 : 0))] }, null);
  if (!miss) sim.hurt(p, n, { x: o.cx, z: o.cz }, 'shot');
}

/** Blind, but it hears the grass. */
export const hears = (sim, z, p, far) => far < Math.max(1.25, (p.loud ?? 0) * D.ears) || (sim.t - (p.flash ?? -9) < 0.6 && far < 75);
export const facing = (z, p) => Math.abs(wrap(ang(z, p) - z.yaw)) < 1;
