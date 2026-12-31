/**
 * How the common dead think. They want you, not your house: what they cannot see, hear or
 * smell they have to look for (senses.js), and they only tear at a door when there is no other
 * way. The dull ones walk. The clever ones pick on the weak, run from cover to cover, come from
 * more than one side, wait for company before they rush, throw themselves out of the line of
 * fire, open doors without a sound, stand beside them in the dark, and put out your lamps.
 */
import { clamp, lerp } from './rng.js';
import { groundY, rayStatic, coverNear } from './island.js';
import { ST, wrap, turn, absent } from './states.js';
import { portal, called } from './extras.js';
import { seesFar, cover } from './pack.js';
import { drill } from './teams.js';
import { bagTake } from './home.js';
import { aware, rumour } from './senses.js';
import { SITES, siteAt } from './ruins.js';
import { FIRST, DEEDS, latch } from './newdead.js';
import { CLING, descend, lair, lightsOut } from './haunt.js';
import * as R from './rules.js';

const hyp = Math.hypot;
/** Bits of z.lost, in the order of R.LIMBS. */
export const ARMS = 3, LEGS = 12, HOOK_ARM = 2;
/** Share of the dead clever enough for tactics on a given night. */
export const cunning = (w) => clamp(0.8 + (w - 1) * 0.02, 0, 0.95);

export const go = (z, st, dur = 0) => { z.st = st; z.t = 0; z.dur = dur; z.did = false; };
const ang = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
const flatD = (a, b) => hyp(b.x - a.x, b.z - a.z);
const sees = (sim, z, p, up = 1.2) => sim.build.clear(z.x, z.y + (z.low ? 0.7 : up), z.z, p.x, p.y + 1.2, p.z);
const rest = (sim, z, dt) => { if (z.t >= z.dur) go(z, ST.move); sim.fall(z, dt); };
const reach = (z, K) => (z.low && !K.crawl ? 1.35 : K.reach) * z.scale - ((z.lost & ARMS) === ARMS ? 0.3 : 0);
const bite = (z) => ((z.lost & ARMS) === ARMS ? 0.65 : z.lost & ARMS ? 0.8 : 1);
/** Kinds with a trade of their own do not wait about with the pack. */
const plain = (K) => !K.heavy && !K.hook && !K.magic && !K.bursts && !K.ranged && !K.leap && !K.rifle && !K.shield && !K.digs && !K.hurls && !K.steals && !K.wails && !K.still && !K.own;
/** Jobs that do not need to see you. */
const OWN = new Set(['back', 'hide', 'stack']);
/** Who has the sense to use what stands about, and to wait for the others. */
const sly = (K) => !K.heavy && !K.shield && !K.steals && !K.still && !K.leads && !K.wails && !K.bursts && !K.own;
/** Can it get through that? */
export const gives = (z, o) => !o.old && (z.lap !== undefined || R.ZOMBIES[z.kind].breaks ? o.t !== 'spikes' && o.t !== 'plot' && R.PIECES[o.t].home !== 'deco' : R.SOFT.has(o.t));
/** How likely it is to throw itself aside when somebody draws a bead. */
export const nimble = (sim, z, K) => (z.low || z.shield > 0 || z.mask ? 0 : K.dash ?? (z.smart && sly(K) && z.wit < (sim.wave < 4 ? 0.25 : 0.45) ? 0.4 : 0));

/** Whom to hunt: near, hurt, busy or alone, and not already mobbed. */
export function prey(sim, z) {
  let p = sim.players.get(z.aim);
  if (p && (absent(p) || (z.den && p.yard !== z.den))) p = null;
  if (p && sim.t < z.aimAt) return p;
  z.aimAt = sim.t + 0.7 + sim.rnd() * 0.5;
  let best = null, bs = 1e9;
  for (const q of sim.players.values()) {
    if (absent(q) || (z.den && q.yard !== z.den)) continue; // those of a tower keep to it
    const c = sim.known ? q : q.spot ?? q; // where they think you are
    let s = hyp(c.x - z.x, (c.y - z.y) * 1.3, c.z - z.z) + (q.state === 'down' ? 6 : 0) - (q.id === z.aim ? 1.5 : 0);
    if (z.smart) s += Math.min(6, (sim.hunted.get(q.id) ?? 0) * 0.35) - (q.hp < 40 ? 4 : 0) - (q.busy ? 2 : 0);
    if (s < bs) { bs = s; best = q; }
  }
  z.aim = best?.id ?? 0;
  return best;
}

/** Is somebody drawing a bead on this one? */
function sighted(sim, z) {
  for (const p of sim.players.values()) {
    if (p.gone || p.state !== 'alive' || !(p.fl & (R.PF.ads | R.PF.ready))) continue;
    const dx = z.x - p.x, dz = z.z - p.z, d = hyp(dx, dz);
    if (d < 2.5 || d > 38) continue;
    if (Math.abs(wrap(Math.atan2(dx, dz) - p.yaw)) * d < 0.8) { AIMER.x = p.x; AIMER.z = p.z; return true; }
  }
  return false;
}
const AIMER = { x: 0, z: 0 };

/** Out of the line of fire, faster than any man. from: where the shot comes from. */
export function evade(sim, z, from) {
  const t = sim.t;
  if (t < (z.dashAt ?? 0) || z.sack || (z.st !== ST.move && z.st !== ST.prowl && z.st !== ST.idle && z.st !== ST.seek)) return false;
  const a = Math.atan2(z.x - from.x, z.z - from.z);
  for (let i = 0, s = sim.rnd() < 0.5 ? -1 : 1; i < 2; i++, s = -s) {
    const x = z.x + Math.cos(a) * s * 3, q = z.z - Math.sin(a) * s * 3, n = sim.nav.id(x, z.y, q);
    if (groundY(x, q) < -0.5 || n < 0 || Math.abs(sim.build.surface(x, q, z.y + 0.2) - z.y) > 0.9 || (z.y < groundY(x, q) + 1.5 && !sim.nav.cost[n]) || !sim.build.clear(z.x, z.y + 0.7, z.z, x, z.y + 0.7, q)) continue;
    z.dodge = s;
    z.face = a;
    z.dashAt = t + 2.6 + sim.rnd() * 1.9;
    z.nook = null;
    go(z, ST.dash, 0.3);
    return true;
  }
  z.dashAt = t + 0.8;
  return false;
}

// ------------------------------------------------------------ looking for you --
/** Can it walk there in a straight line? */
export const straight = (sim, z, x, y) => free(sim, z, x, y);
function free(sim, z, x, y) {
  const s = siteAt(z.x, z.z);
  if (s) return siteAt(x, y) === s && Math.abs(sim.build.surface(x, y, z.y + 0.2) - z.y) < 0.4 && sim.build.clear(z.x, z.y + 0.7, z.z, x, z.y + 0.7, y) && !sim.build.blocked(x, y, z.y);
  if (groundY(x, y) < 0.1 || !sim.build.clear(z.x, z.y + 0.7, z.z, x, Math.max(z.y, groundY(x, y)) + 0.7, y)) return false;
  for (let i = 1; i <= 5; i++) { const n = sim.nav.id(lerp(z.x, x, i / 5), -9, lerp(z.z, y, i / 5)); if (n < 0 || !sim.nav.cost[n]) return false; }
  return true;
}
/** Somewhere near to look: behind a tree if it has any sense, else wherever its feet take it. */
function corner(sim, z) {
  const [hx, hz] = z.home;
  if (z.smart) {
    const l = coverNear(hx, hz, 11);
    for (let i = 0; i < 3 && l.length; i++) {
      const o = l.splice((sim.rnd() * l.length) | 0, 1)[0], a = Math.atan2(o.x - z.x, o.z - z.z) + (sim.rnd() - 0.5) * 1.4, x = o.x + Math.sin(a) * (o.r + 1.2), y = o.z + Math.cos(a) * (o.r + 1.2);
      if (free(sim, z, x, y)) return [x, y];
    }
  }
  for (let i = 0; i < 6; i++) { const a = sim.rnd() * 6.283, r = siteAt(hx, hz) ? 1.5 + sim.rnd() * 5 : 3 + sim.rnd() * 7, x = hx + Math.cos(a) * r, y = hz + Math.sin(a) * r; if (free(sim, z, x, y)) return [x, y]; }
  return null;
}
/** You were here a moment ago. */
function search(sim, z, s) {
  z.home = [s.x, s.z];
  z.heard = s.n;
  z.pt = z.nook = z.way = z.send = z.wall = null;
  z.hush = 0.5 + sim.rnd() * 1.4; // stand and listen first
  go(z, ST.seek, 9 + sim.rnd() * 7);
}
/** Nobody found. The clever ones pick a door and wait beside it. */
function ambush(sim, z) {
  const [hx, hz] = z.home;
  let b = null, bd = 12;
  sim.build.around(hx - 12, hz - 12, hx + 12, hz + 12, (o) => {
    if (o.L || (o.t !== 'door' && o.t !== 'window' && o.t !== 'glass')) return;
    const d = hyp(o.cx - z.x, o.cz - z.z);
    if (d < bd && ![...sim.zs.values()].some((q) => q !== z && q.perch && hyp(q.perch[0] - o.cx, q.perch[1] - o.cz) < 1.8)) { bd = d; b = o; }
  });
  if (!b) return false;
  const s = sim.rnd() < 0.5 ? -1 : 1, out = b.d ? Math.sign(z.x - b.cx) || 1 : Math.sign(z.z - b.cz) || 1, k = z.r + 0.3, x = b.cx + (b.d ? out * k : s * 1.25), y = b.cz + (b.d ? s * 1.25 : out * k);
  if (sim.build.blocked(x, y, groundY(x, y), z.r * 0.8)) return false;
  z.perch = [x, y, Math.atan2(b.cx - x, b.cz - y)];
  go(z, ST.lurk, 15 + sim.rnd() * 12);
  return true;
}
/** The mask comes off. */
export function unmask(sim, z, p = null) {
  if (!z.mask) return;
  z.mask = null;
  z.sure = z.rage = sim.t + 6;
  if (p) { z.sureOf = p.id; z.yaw = ang(z, p); }
  go(z, ST.unmask, 0.9);
  sim.emit({ e: 'unmask', id: z.id, x: +z.x.toFixed(2), y: +z.y.toFixed(2), z: +z.z.toFixed(2) }, null);
}

/** Everyone who was waiting comes at once. */
export function rally(sim, z, r) {
  for (const q of sim.zs.values()) {
    if (q.lap !== undefined || flatD(q, z) > r) continue;
    if (!q.awake) { sim.rouse(q); continue; }
    q.rage = sim.t + 6;
    q.held = -1;
    q.way = q.nook = q.send = null;
    if (q.st === ST.prowl || q.st === ST.sneak) go(q, ST.move);
  }
}

/** Bend a straight path around a circle. */
function skirt(z, cx, cz, r) {
  const dx = z.tx - z.x, dz = z.tz - z.z, l = hyp(dx, dz) || 1, ux = dx / l, uz = dz / l;
  const px = cx - z.x, pz = cz - z.z, along = px * ux + pz * uz, side = px * uz - pz * ux;
  if (along < 0 || along > l + r || Math.abs(side) > r || hyp(px, pz) < r - 0.5) return;
  const s = side > 0 ? 1 : -1;
  z.tx = cx - uz * s * r * 1.15;
  z.tz = cz + ux * s * r * 1.15;
}

/**
 * When one of the five has found his opponent, the others give him room: they make a ring round
 * the two of them and watch. Only now and then one of them cannot wait.
 */
function ringside(sim, z, p, flat, dt, K) {
  const A = sim.ring;
  if (!A || A.until < sim.t || A.p !== p.id || z.den || z.mask || z.low || z.dare > sim.t || K.still || K.steals || Math.abs(p.y - z.y) > 2.6) return false;
  const dx = z.x - A.x, dz = z.z - A.z, d = hyp(dx, dz) || 1, r = 8.4 + (z.id % 6) * 0.5;
  const far = K.rifle || K.ranged || K.magic || K.hook || K.hurls; // these would spoil it from where they are
  if (d > r + (far ? 18 : 3)) return false; // not there yet
  if (flat < 1.9 && z.cd <= 0) return false; // whoever walks into the ring gets bitten
  if (sim.t > A.next && flat > 3 && !K.heavy) {
    A.next = sim.t + (A.life ? 7 : 11) + sim.rnd() * 5;
    z.dare = sim.t + 9;
    z.rage = sim.t + 6;
    sim.emit({ e: 'fx', k: 'dare', id: z.id, x: +z.x.toFixed(1), y: +z.y.toFixed(1), z: +z.z.toFixed(1) }, null);
    return false;
  }
  const a = Math.atan2(dx, dz) + z.orbit * 0.22;
  z.st = ST.move;
  z.wall = z.way = z.nook = null;
  strafe(sim, z, p, A.x + Math.sin(a) * r, A.z + Math.cos(a) * r, d < r - 1.6 ? 2.6 : d > r + 2 ? z.spd : Math.min(1.1, z.spd * 0.7), dt);
  return true;
}

/** Move while keeping the eyes on somebody. */
export function strafe(sim, z, p, tx, tz, sp, dt) {
  const dx = tx - z.x, dz = tz - z.z, l = hyp(dx, dz) || 1, ox = z.x, oz = z.z, m = Math.min(sp * dt, l);
  z.yaw = turn(z.yaw, ang(z, p), dt * 5);
  sim.shove(z, (dx / l) * m, (dz / l) * m);
  if (hyp(z.x - ox, z.z - oz) < m * 0.3 || groundY(z.x, z.z) < -0.7) z.orbit = -z.orbit;
  sim.fall(z, dt);
}

/** A point off to one side of the survivor, if the ground there can be walked. */
function longWay(sim, z, p) {
  const a = Math.atan2(z.x - p.x, z.z - p.z) + z.orbit * (0.8 + sim.rnd() * 1.2), r = 11.5 + sim.rnd() * 3;
  const x = p.x + Math.sin(a) * r, y = p.z + Math.cos(a) * r;
  if (groundY(x, y) < 0.2) return;
  for (let i = 1; i <= 6; i++) { const n = sim.nav.id(lerp(z.x, x, i / 6), 0, lerp(z.z, y, i / 6)); if (n < 0 || !sim.nav.cost[n]) return; }
  z.way = [x, y, sim.t + 8];
}

/** Let go of whoever hangs on the chain. hurtBy: torn loose rather than finished. */
export function letGo(sim, z, torn = false) {
  const p = sim.players.get(z.hold);
  if (p && p.held === z.id) { p.held = 0; p.fight = 0; }
  if (z.hold || z.fly) sim.emit({ e: 'hook', id: z.id, k: 'off' }, null);
  z.hold = 0;
  z.fly = null;
  z.hookAt = sim.t + 7 + sim.rnd() * 4;
  if (z.hp > 0) go(z, torn ? ST.stagger : ST.move, torn ? 1.1 : 0);
}

/** Knock somebody out of whatever they were at. */
export function stun(sim, z, dur, st = ST.stagger, always = false) {
  if (z.hp <= 0 || z.lap !== undefined || z.st === ST.gone || z.st === ST.under || z.st === ST.climb || (z.st === ST.rise && !always) || (z.st === ST.swell && !always)) return;
  if (z.hold || z.fly) letGo(sim, z, true);
  z.nook = null;
  go(z, z.low && st === ST.down ? ST.stagger : st, dur);
}

/** Still holding? Anything that would loosen a grip does. */
function grip(sim, z, p) {
  if (p && p.state === 'alive' && !p.gone && !(z.lost & HOOK_ARM) && z.gripHp - z.hp < z.max * (R.ZOMBIES[z.kind].chief ? 0.07 : 0.3) && (p.fight ?? 0) < 7) return true;
  letGo(sim, z, true);
  return false;
}

function flyHook(sim, z, dt, K) {
  const h = z.fly, n = 3, s = (K.fling ?? 23) * dt / n;
  const back = () => { z.fly = null; sim.emit({ e: 'hook', id: z.id, k: 'back' }, null); z.hookAt = sim.t + 4.5 + sim.rnd() * 2.5; go(z, ST.haul, 0.65); };
  for (let i = 0; i < n; i++) {
    const x = h.x + h.dx * s, y = h.y + h.dy * s, q = h.z + h.dz * s;
    if (!sim.build.clear(h.x, h.y, h.z, x, y, q)) { sim.smash(x, y, q, 0.5, 130); return back(); }
    h.x = x; h.y = y; h.z = q;
    h.l += s;
    for (const p of sim.living()) {
      if (p.held || hyp(p.x - x, p.z - q) > 0.62 || y < p.y || y > p.y + 1.95) continue;
      z.fly = null;
      z.hold = p.id;
      z.gripHp = z.hp;
      p.held = z.id;
      p.fight = 0;
      go(z, ST.haul, 3.4);
      sim.emit({ e: 'hook', id: z.id, k: 'hit', p: p.id }, null);
      sim.hurt(p, K.dmg * 0.5 * R.dmgScale(sim.tier), z, 'hook');
      return;
    }
    if (h.l > K.hook + 2.5 || y < groundY(x, q)) return back();
  }
}

/** A step behind somebody's back, if there is room. */
function heel(sim, z, p) {
  for (const [da, r] of [[0, 2.7], [0.5, 2.8], [-0.5, 2.8], [1, 2.8], [-1, 2.8], [0, 3.6]]) {
    const a = p.yaw + Math.PI + da, x = p.x + Math.sin(a) * r, y = p.z + Math.cos(a) * r, g = sim.build.surface(x, y, p.y + 0.3);
    if (Math.abs(g - p.y) < 0.5 && !sim.build.blocked(x, y, g, z.r) && sim.build.clear(p.x, p.y + 1, p.z, x, g + 1, y)) return [x, g, y];
  }
  return null;
}
/** Reappear somewhere less dangerous. */
function blinkAway(sim, z, p) {
  if (siteAt(z.x, z.z)) { const at = z.behind ? heel(sim, z, p) ?? lair(sim, z.y, p, 3.5, 9) : lair(sim, z.y, p, 4.5, 14); z.behind = false; if (at) [z.x, z.y, z.z] = at; z.yaw = ang(z, p); return; }
  for (let i = 0; i < 10; i++) {
    const a = Math.atan2(z.x - p.x, z.z - p.z) + (sim.rnd() - 0.5) * (1.6 + i * 0.5), r = 11 + sim.rnd() * 4, x = p.x + Math.sin(a) * r, y = p.z + Math.cos(a) * r, n = sim.nav.id(x, 0, y);
    if (n < 0 || !sim.nav.cost[n] || groundY(x, y) < 0.3) continue;
    z.x = x; z.z = y; z.y = sim.build.surface(x, y, groundY(x, y) + 0.5);
    break;
  }
  z.yaw = ang(z, p);
}

// -------------------------------------------------- things that take a moment --
const DOING = {
  ...DEEDS,
  [ST.rise]: rest,
  [ST.stagger]: rest,
  [ST.getup]: rest,
  [ST.down](sim, z, dt) { if (z.t >= z.dur) go(z, ST.getup, 0.95); sim.fall(z, dt); },
  /** Not dead. Waiting for you to walk past. */
  [ST.feign](sim, z, dt) { if (z.t >= z.dur) { go(z, ST.getup, 0.95); z.rage = sim.t + 7; } sim.fall(z, dt); },
  [ST.howl](sim, z, dt) {
    const p = prey(sim, z);
    if (p) z.yaw = turn(z.yaw, ang(z, p), dt * 4);
    if (!z.did && z.t > 0.5) { z.did = true; rally(sim, z, 17); }
    rest(sim, z, dt);
  },

  [ST.attack](sim, z, dt, K) {
    const p = prey(sim, z), wall = z.prey === 'wall', flat = p ? flatD(z, p) : 99;
    if (!wall && p) {
      z.yaw = turn(z.yaw, ang(z, p), dt * 5);
      if (!z.did && flat > 0.95 && !z.low) sim.shove(z, Math.sin(z.yaw) * 1.5 * dt, Math.cos(z.yaw) * 1.5 * dt); // a step into the blow
    }
    if (!z.did && z.t >= z.dur * 0.47) {
      z.did = true;
      const n = K.dmg * R.dmgScale(sim.tier) * bite(z);
      if (wall) { if (z.wall && sim.build.byId.get(z.wall.id)) sim.hitPiece(z.wall, n * (K.struct ?? 1) * (z.smart ? 1.9 : 1.5) * (R.SOFT.has(z.wall.t) ? R.BREAK.soft : R.BREAK.wall), z); } else if (K.steals && p && flat < 1.7 && snatch(sim, z, p)) { /* gone with it */ } else if (p) {
        const at = { x: z.x, y: z.y, z: z.z, low: z.low }, far = reach(z, K) + 0.5;
        sim.fair(p, () => flatD(at, p) < far && Math.abs(p.y - at.y) < 1.7 && sees(sim, at, p), () => sim.hurt(p, n, z));
      }
      if (z.hp <= 0) return; // thorns
    }
    if (z.t >= z.dur) {
      go(z, ST.move);
      z.cd = K.cd * (0.7 + sim.rnd() * 0.6);
      if (K.leap && !wall && !z.low) z.flee = sim.t + 0.9 + sim.rnd() * 1.2; // tear and run
    }
    sim.fall(z, dt);
  },

  [ST.spit](sim, z, dt, K) {
    const p = prey(sim, z);
    if (p) z.yaw = turn(z.yaw, ang(z, p), dt * 3);
    if (!z.did && z.t >= z.dur * 0.52 && p) {
      z.did = true;
      const o = [z.x + Math.sin(z.yaw) * 0.4, z.y + (z.low ? 0.6 : 1.5) * z.scale, z.z + Math.cos(z.yaw) * 0.4];
      // they are not marksmen: the further away, the wider it lands
      const a = sim.rnd() * 6.283, r = Math.sqrt(sim.rnd()) * (0.35 + 0.05 * flatD(z, p)), T = clamp(flatD(z, p) / 13, 0.35, 1.2) * (z.smart ? 0.75 : 0.35);
      sim.lob('spit', o, [p.x + p.vx * T + Math.cos(a) * r, p.y + 0.9, p.z + p.vz * T + Math.sin(a) * r], z, K.dmg * R.dmgScale(sim.tier));
    }
    if (z.t >= z.dur) { go(z, ST.move); z.cd = K.cd * (0.7 + sim.rnd() * 0.6); }
    sim.fall(z, dt);
  },

  // ---------------------------------------------------------------- stalker
  [ST.coil](sim, z, dt, K) {
    const p = prey(sim, z);
    if (p) z.yaw = turn(z.yaw, ang(z, p), dt * 7);
    sim.fall(z, dt);
    if (z.t < z.dur) return;
    if (!p) return go(z, ST.move);
    const T = clamp(flatD(z, p) / 11.5, 0.42, 0.78), x = p.x + p.vx * T * 0.7, y = p.z + p.vz * T * 0.7;
    const m = Math.min(1, (K.leap + 1.5) / (hyp(x - z.x, y - z.z) || 1)), ex = lerp(z.x, x, m), ez = lerp(z.z, y, m);
    z.leap = [z.x, z.y, z.z, ex, sim.build.surface(ex, ez, p.y + 0.6), ez];
    go(z, ST.leap, T);
  },
  [ST.leap](sim, z, dt, K) {
    const u = Math.min(1, z.t / z.dur), L = z.leap, x = lerp(L[0], L[3], u), q = lerp(L[2], L[5], u), y = lerp(L[1], L[4], u) + 4 * (0.65 + z.dur) * u * (1 - u);
    if (!sim.build.clear(z.x, y + 0.55, z.z, x, y + 0.55, q)) { go(z, ST.stagger, 0.55); return; }
    z.x = x; z.z = q; z.y = y;
    if (!z.did && u > 0.72) for (const p of sim.living()) {
      if (flatD(z, p) > 1.45 || Math.abs(p.y - z.y) > 1.7) continue;
      const at = { x, y, z: q }, a = z.yaw;
      z.did = true;
      sim.fair(p, () => flatD(at, p) < 1.6 && Math.abs(p.y - at.y) < 1.8, () => {
        if (K.clings && latch(sim, z, p)) return;
        sim.hurt(p, K.dmg * 1.6 * R.dmgScale(sim.tier), z, 'maul');
        sim.emit({ e: 'knock', v: [Math.sin(a) * 5, 2.2, Math.cos(a) * 5] }, p.id);
      });
      break;
    }
    if (u < 1 || z.hp <= 0 || z.st !== ST.leap) return;
    const hit = z.did;
    sim.shove(z, 0, 0);
    go(z, ST.move);
    z.cd = 0.8;
    z.flee = sim.t + (hit ? 1.4 : 0.35) + sim.rnd() * 0.8;
  },
  [ST.dodge](sim, z, dt, K) {
    const s = Math.sin(Math.min(1, z.t / z.dur) * Math.PI) * (K.leap ? 9 : K.run ? 7 : 4) * z.dodge * dt;
    sim.shove(z, Math.cos(z.yaw) * s, -Math.sin(z.yaw) * s);
    rest(sim, z, dt);
  },
  /** Three metres to the side before you can blink. */
  [ST.dash](sim, z, dt) {
    const v = Math.max(0, 1 - z.t / z.dur) * (6.4 / z.dur) * z.dodge * dt;
    sim.shove(z, Math.cos(z.face) * v, -Math.sin(z.face) * v);
    z.think = 0;
    rest(sim, z, dt);
  },
  /** Looking for somebody who was here. */
  [ST.seek](sim, z, dt, K) {
    const p = prey(sim, z), s = p?.spot;
    if (!p) return go(z, ST.move);
    if (aware(sim, z, p) || z.rage > sim.t || (s && s.n !== z.heard && hyp(s.x - z.home[0], s.z - z.home[1]) > 4.5)) return go(z, ST.move);
    if (s) z.heard = s.n;
    z.vx = z.vz = 0;
    if (z.hush > 0) { // the head goes from side to side
      z.hush -= dt;
      z.yaw = turn(z.yaw, z.yaw + Math.sin(sim.t * 1.3 + z.id) * 0.9, dt * 1.5);
      return sim.fall(z, dt);
    }
    if (!z.pt || sim.t > z.ptT || hyp(z.pt[0] - z.x, z.pt[1] - z.z) < 0.7) {
      if (z.pt) z.hush = 0.6 + sim.rnd() * 1.5;
      z.pt = corner(sim, z);
      z.ptT = sim.t + 5.5;
      if (!z.pt) { z.hush = 1.5; z.home = [z.x, z.z]; }
      return sim.fall(z, dt);
    }
    sim.walk(z, z.pt[0], z.pt[1], z.spd * (z.low && !K.crawl ? 0.5 : K.run ? 0.42 : 0.85), dt, 4);
    if (z.wall || z.bump) { z.wall = z.bump = null; z.pt = null; }
    if (z.t < z.dur) return;
    z.t = 0;
    if (z.guard && sim.phase === 'day') { z.awake = false; go(z, ST.doze, 1e9); } else if (z.smart && !z.low && !K.heavy && sim.rnd() < 0.5) ambush(sim, z);
  },
  /** Beside a door, or in front of a wall it cannot get through. Quite still. */
  [ST.lurk](sim, z, dt) {
    const p = prey(sim, z), P = z.perch, t = sim.t;
    z.vx = z.vz = 0;
    if (!p || z.rage > t) { z.perch = null; return go(z, ST.move); }
    if (P && hyp(P[0] - z.x, P[1] - z.z) > 0.35) {
      sim.walk(z, P[0], P[1], z.spd * 0.8, dt, 6);
      z.wall = z.bump = null;
      if (z.t > 9) { z.perch = null; go(z, ST.move); }
      return;
    }
    z.yaw = turn(z.yaw, P ? P[2] : ang(z, p), dt * 4);
    sim.fall(z, dt);
    if ((z.think -= dt) > 0) return;
    z.think = 0.2;
    const d = flatD(z, p), near = p.state === 'alive' && d < (P ? 3.4 : 2) && Math.abs(p.y - z.y) < 1.5 && sees(sim, z, p);
    if (near) { // now
      if (P && t > (p.jumpAt ?? 0)) { p.jumpAt = t + 12; sim.emit({ e: 'spot', id: z.id, a: 1 }, p.id); }
      z.perch = null;
      z.sure = z.rage = t + 4;
      z.sureOf = p.id;
      z.dash = t + 0.9;
      return go(z, ST.move);
    }
    if (z.t > z.dur || (!P && (z.t > 1.2 && opened(sim, z)))) { z.perch = null; z.wall = null; z.round = t + 5; go(z, ST.move); }
  },
  /** The breath before the scream. */
  [ST.breathe](sim, z, dt) {
    const p = prey(sim, z);
    if (p) z.yaw = turn(z.yaw, ang(z, p), dt * 4);
    sim.fall(z, dt);
    if (z.t >= z.dur) go(z, ST.wail, 2.3);
  },
  [ST.wail](sim, z, dt, K) {
    if (!z.did && z.t > 0.25) { z.did = true; if (z.den) shout(sim, z, K); else outcry(sim, z, K); answer(sim, z); }
    rest(sim, z, dt);
  },
  [ST.unmask](sim, z, dt) { sim.fall(z, dt); if (z.t >= z.dur) { const p = prey(sim, z); z.cd = 0; if (p && flatD(z, p) > 2.4 && flatD(z, p) < 9 && sees(sim, z, p, 1.5)) go(z, ST.coil, 0.35); else go(z, ST.move); } },
  /** The handle goes down, slowly. */
  [ST.slip](sim, z, dt) {
    const V = z.over, u = clamp((z.t - 0.7) / (z.dur - 0.7), 0, 1), k = u * u * (3 - 2 * u);
    void dt;
    z.x = lerp(V[0], V[3], k); z.z = lerp(V[2], V[5], k); z.y = lerp(V[1], V[4], k);
    if (u < 1) return;
    z.wall = null;
    z.think = 0;
    z.rage = sim.t + 2.5;
    go(z, ST.move);
  },
  [ST.vault](sim, z) {
    const u = Math.min(1, z.t / z.dur), V = z.over, k = u * u * (3 - 2 * u);
    z.x = lerp(V[0], V[3], k); z.z = lerp(V[2], V[5], k);
    z.y = lerp(V[1], V[4], k) + Math.sin(u * Math.PI) * V[6];
    if (u < 1) return;
    go(z, ST.move);
    z.wall = null;
    z.think = 0;
    z.cd = Math.max(z.cd, 0.35);
  },

  // --------------------------------------------------------------- grappler
  [ST.twirl](sim, z, dt) {
    const p = prey(sim, z);
    if (p) z.yaw = turn(z.yaw, ang(z, p), dt * 4);
    sim.fall(z, dt);
    if (z.t < z.dur) return;
    if (!p || p.state !== 'alive' || z.lost & HOOK_ARM || !sees(sim, z, p, 1.5)) return go(z, ST.move);
    go(z, ST.hook, 1.3);
  },
  [ST.hook](sim, z, dt, K) {
    sim.fall(z, dt);
    if (!z.did && z.t >= 0.28) {
      z.did = true;
      const p = prey(sim, z), o = [z.x + Math.sin(z.yaw) * 0.6, z.y + 1.5 * z.scale, z.z + Math.cos(z.yaw) * 0.6];
      if (!p) return go(z, ST.move);
      const T = flatD(z, p) / 23, v = [p.x + p.vx * T * 0.7 - o[0], p.y + 1.05 - o[1], p.z + p.vz * T * 0.7 - o[2]], l = hyp(...v) || 1, f = (n) => +n.toFixed(2);
      z.fly = { x: o[0], y: o[1], z: o[2], dx: v[0] / l, dy: v[1] / l, dz: v[2] / l, l: 0 };
      sim.emit({ e: 'hook', id: z.id, k: 'out', o: o.map(f), d: v.map((n) => +(n / l).toFixed(3)) }, null);
    }
    if (z.fly) flyHook(sim, z, dt, K);
    else if (z.t >= z.dur) go(z, ST.move);
  },
  /** Winding in: an empty chain, or somebody on the end of it. */
  [ST.haul](sim, z, dt) {
    if (!z.hold) return rest(sim, z, dt);
    const p = sim.players.get(z.hold);
    sim.fall(z, dt);
    if (!grip(sim, z, p)) return;
    z.yaw = turn(z.yaw, ang(z, p), dt * 6);
    if (flatD(z, p) < 1.8) { go(z, ST.choke, 4.2); z.gnaw = 0.45; } else if (z.t >= z.dur) letGo(sim, z);
  },
  [ST.choke](sim, z, dt, K) {
    const p = sim.players.get(z.hold);
    sim.fall(z, dt);
    if (!grip(sim, z, p)) return;
    z.yaw = turn(z.yaw, ang(z, p), dt * 6);
    if ((z.gnaw -= dt) <= 0) { z.gnaw = 0.85; sim.hurt(p, K.dmg * 0.55 * R.dmgScale(sim.tier), z, 'choke'); }
    if (z.t >= z.dur || flatD(z, p) > 3.2) letGo(sim, z);
  },

  // ------------------------------------------------------------------ hexer
  [ST.bolt](sim, z, dt, K) {
    const p = prey(sim, z);
    if (p) z.yaw = turn(z.yaw, ang(z, p), dt * 5);
    if (!z.did && z.t >= z.dur * 0.55 && p) {
      z.did = true;
      sim.orb('orb', [z.x + Math.sin(z.yaw) * 0.7, z.y + 1.55 * z.scale, z.z + Math.cos(z.yaw) * 0.7], p, z, K.dmg * R.dmgScale(sim.tier));
    }
    if (z.t >= z.dur) { go(z, ST.move); z.cd = K.cd * (0.8 + sim.rnd() * 0.6); }
    sim.fall(z, dt);
  },
  [ST.raise](sim, z, dt) {
    if (!z.did && z.t >= z.dur * 0.5) {
      z.did = true;
      z.raised++;
      const p = prey(sim, z), at = [];
      if (p?.tower) { for (let i = 0; i < (sim.wave < 11 ? 1 : 2); i++) descend(sim, p, 'walker'); return; } // no room for doors in the air
      // one door behind you, one beside the caster
      for (let i = 0; i < 14 && at.length < (sim.wave < 11 ? 1 : 2) && p; i++) {
        const back = at.length === 0, c = back ? p : z, a = back ? p.yaw + Math.PI + (sim.rnd() - 0.5) * 2 : sim.rnd() * 6.283, r = back ? 7.5 + sim.rnd() * 3 : 3 + sim.rnd() * 2, x = c.x + Math.sin(a) * r, y = c.z + Math.cos(a) * r, n = sim.nav.id(x, 0, y);
        if (n >= 0 && sim.nav.cost[n] && groundY(x, y) > 0.3 && !sim.build.blocked(x, y, groundY(x, y))) at.push([x, y]);
      }
      const l = sim.wave >= 12 ? ['runner', 'fisher', 'walker'] : ['walker', 'crawler', 'runner'];
      for (const [x, y] of at) portal(sim, x, y, called(sim, 2, () => (sim.rnd() < 0.5 ? l[(sim.rnd() * 3) | 0] : 'walker')), 'crimson');
    }
    rest(sim, z, dt);
  },
  [ST.ward](sim, z, dt) {
    if (!z.did && z.t >= z.dur * 0.55) {
      z.did = true;
      const p = prey(sim, z) ?? z;
      const l = [...sim.zs.values()].filter((q) => q !== z && q.lap === undefined && !(q.hard > sim.t) && q.st !== ST.feign && flatD(q, z) < 12).sort((a, b) => flatD(a, p) - flatD(b, p)).slice(0, 3);
      if (l.length < 2 && !(z.hard > sim.t)) l.push(z);
      for (const q of l) { q.hard = sim.t + R.WARD.len; q.ward = q.max * R.WARD.share * (R.ZOMBIES[q.kind].heavy ? 0.4 : 1); }
      if (l.length) sim.emit({ e: 'fx', k: 'ward', x: z.x, y: z.y + 1.4, z: z.z, l: l.map((q) => q.id) }, null);
    }
    rest(sim, z, dt);
  },
  // ------------------------------------------------- where nobody looks for them
  [ST.nest](sim, z) { z.vx = z.vz = 0; },
  [ST.cling](sim, z) { z.vx = z.vz = 0; },
  /** Down from the ceiling, on to whoever stands there. */
  [ST.drop](sim, z, dt, K) {
    const p = sim.players.get(z.aim), g = z.base ?? sim.build.surface(z.x, z.z, z.y - 1);
    if (p && Math.abs(p.y - g) < 1.5) {
      z.yaw = turn(z.yaw, ang(z, p), dt * 8);
      const d = flatD(z, p), m = Math.min(3.4 * dt, Math.max(0, d - 0.35));
      if (d < 3.2 && d > 0.35) sim.shove(z, Math.sin(ang(z, p)) * m, Math.cos(ang(z, p)) * m);
    }
    z.y = Math.max(g, (z.top ??= z.y) - 11 * z.t * z.t);
    if (z.y > g + 0.01) return;
    z.y = g;
    const at = { x: z.x, y: g, z: z.z };
    let hit = false;
    for (const q of sim.living()) {
      if (flatD(at, q) > 1.35 || Math.abs(q.y - g) > 1.2) continue;
      hit = true;
      sim.fair(q, () => flatD(at, q) < 1.6 && Math.abs(q.y - g) < 1.4, () => { sim.hurt(q, K.dmg * 1.3 * R.dmgScale(sim.tier), z, 'maul'); sim.emit({ e: 'knock', v: [(q.x - at.x) * 3, 1.5, (q.z - at.z) * 3] }, q.id); });
    }
    z.base = undefined;
    sim.emit({ e: 'fx', k: 'thump', id: z.id, x: +z.x.toFixed(2), y: +g.toFixed(2), z: +z.z.toFixed(2) }, null);
    if (z.hp > 0) go(z, hit ? ST.stagger : ST.getup, hit ? 0.45 : 0.75);
  },
  /** A hand closes round an ankle; the rest of it follows. */
  [ST.drag](sim, z, dt, K) {
    const p = sim.players.get(z.aim), V = z.over;
    if (!z.did && z.t > 0.12) {
      z.did = true;
      const at = { x: z.x, y: z.y, z: z.z };
      if (p && p.state === 'alive') sim.fair(p, () => flatD(at, p) < 2.3 && Math.abs(p.y - at.y) < 1.2, () => { sim.hurt(p, K.dmg * 0.8 * R.dmgScale(sim.tier), z, 'grab'); sim.emit({ e: 'trip', id: z.id, t: 1 }, p.id); });
    }
    const u = clamp((z.t - 0.25) / (z.dur - 0.25), 0, 1), k = u * u * (3 - 2 * u);
    z.x = lerp(V[0], V[2], k); z.z = lerp(V[1], V[3], k);
    if (p) z.yaw = turn(z.yaw, ang(z, p), dt * 3);
    if (u < 1) return;
    sim.fall(z, dt);
    go(z, ST.getup, 0.95);
  },

  [ST.gone](sim, z) {
    if (!z.did && z.t >= z.dur * 0.75) {
      z.did = true;
      const p = prey(sim, z);
      if (p) blinkAway(sim, z, p);
      sim.emit({ e: 'fx', k: 'blink', x: z.x, y: z.y, z: z.z, r: 1.4, c: 'crimson' }, null);
    }
    if (z.t >= z.dur) go(z, ST.move);
  },

  // ----------------------------------------------------------- bloater, brute
  [ST.swell](sim, z, dt) { sim.fall(z, dt); if (z.t >= z.dur) sim.burst(z); },
  [ST.wind](sim, z, dt) { sim.fall(z, dt); if (z.t >= z.dur) { go(z, ST.charge, 1.35); z.struck = new Set(); } },
  [ST.charge](sim, z, dt, K) {
    const ox = z.x, oz = z.z, V = 8.6;
    sim.walk(z, z.x + Math.sin(z.yaw) * 5, z.z + Math.cos(z.yaw) * 5, V, dt, 0);
    for (const p of sim.living()) {
      if (z.struck.has(p.id) || flatD(z, p) > 1.4 || Math.abs(p.y - z.y) > 1.8) continue;
      z.struck.add(p.id);
      const at = { x: z.x, z: z.z };
      sim.area((q) => q === p && flatD(at, p) < 1.7, K.dmg * 1.1 * R.dmgScale(sim.tier), z, 10, 4, 'hit');
    }
    if (z.hp <= 0) return;
    const w = z.wall;
    z.wall = null;
    if (w && sim.build.byId.get(w.id)) { sim.hitPiece(w, 420 * R.dmgScale(sim.tier) * R.BREAK.wall, z); sim.emit({ e: 'fx', k: 'crash', x: w.cx, y: w.cy + 1, z: w.cz, r: 1.6 }, null); go(z, ST.stagger, 0.9); } else if (hyp(z.x - ox, z.z - oz) < V * dt * 0.2) go(z, ST.stagger, 0.8);
    else if (z.t >= z.dur) { go(z, ST.move); z.cd = 0.8; }
  },

  // ---------------------------------------------------------- those who hide
  /** Behind a trunk, waiting for the barrel to swing away. */
  [ST.sneak](sim, z, dt) {
    const p = prey(sim, z);
    if (p) z.yaw = turn(z.yaw, ang(z, p), dt * 6);
    sim.fall(z, dt);
    if (z.t < z.dur && p && !(z.rage > sim.t) && flatD(z, p) > 5) return;
    z.nook = null;
    z.hopAt = sim.t + 0.5 + sim.rnd() * 0.8;
    go(z, ST.move);
  },
  /** Asleep on its feet until somebody comes too close. */
  [ST.doze](sim, z, dt) { sim.fall(z, dt); if (!z.guard) go(z, ST.move); },

  // --------------------------------------------------------------- deserter
  [ST.aim](sim, z, dt, K) {
    const q = mark(sim, z, K);
    sim.fall(z, dt);
    if (!q) return go(z, ST.move);
    z.yaw = turn(z.yaw, ang(z, q), dt * 3.4);
    // the barrel follows a running target, but always a little late
    const k = 1 - Math.exp(-dt * 6);
    z.hx = lerp(z.hx ?? q.x, q.x, k); z.hz = lerp(z.hz ?? q.z, q.z, k); z.hy = q.y;
    if (z.t > 0.4 && !seesFar(sim, z, q)) { z.cd = 0.5; return go(z, ST.move); }
    if (z.t >= z.dur) { z.n = 0; go(z, ST.shoot, 0.12 + R.RIFLE.shots * R.RIFLE.gap + 0.3); }
  },
  [ST.shoot](sim, z, dt, K) {
    const q = mark(sim, z, K);
    sim.fall(z, dt);
    if (q) { const k = 1 - Math.exp(-dt * 5); z.hx = lerp(z.hx, q.x, k); z.hz = lerp(z.hz, q.z, k); z.hy = q.y; z.yaw = turn(z.yaw, Math.atan2(z.hx - z.x, z.hz - z.z), dt * 3); }
    while (z.n < R.RIFLE.shots && z.t >= 0.05 + z.n * R.RIFLE.gap) { z.n++; bullet(sim, z, K); }
    if (z.t < z.dur) return;
    z.rounds--;
    z.cd = 1.3 + sim.rnd() * (z.smart ? 1.2 : 2.2);
    z.orbit = -z.orbit;
    go(z, ST.move);
  },
  /** Down on one knee with an empty rifle. */
  [ST.crouch](sim, z, dt) {
    sim.fall(z, dt);
    if (z.t < z.dur) return;
    z.rounds = R.RIFLE.bursts;
    z.nook = null;
    go(z, ST.move);
  },

  // ---------------------------------------------------------------- burrower
  [ST.dig](sim, z, dt) { sim.fall(z, dt); if (z.t < z.dur) return; z.nook = z.wall = null; go(z, ST.under, 14); },
  /** Under the ground nothing is in the way but stone. */
  [ST.under](sim, z, dt) {
    const p = prey(sim, z);
    if (!p) return surface(sim, z);
    const w = sim.known || p.loud > 3 || !p.spot ? p : p.spot; // it feels your steps. Stand still and it has to guess
    const flat = flatD(z, w), a = ang(z, w), s = Math.min(flat, 4.3 * R.speedScale(sim.tier) * dt);
    z.yaw = a;
    if (siteAt(z.x + Math.sin(a) * 1.6, z.z + Math.cos(a) * 1.6)) return surface(sim, z); // stone floors
    if (flat > 1.1) { z.x += Math.sin(a) * s; z.z += Math.cos(a) * s; }
    z.y = groundY(z.x, z.z);
    if (z.y < -0.6) return surface(sim, z);
    if ((flat < 2.6 && z.t > 1) || z.t > z.dur) surface(sim, z, w);
  },
  [ST.emerge](sim, z, dt, K) {
    sim.fall(z, dt);
    if (!z.did && z.t > 0.25) {
      z.did = true;
      const at = { x: z.x, y: z.y, z: z.z };
      sim.area((q) => flatD(at, q) < 1.9 && Math.abs(q.y - at.y) < 1.5, K.dmg * 0.9 * R.dmgScale(sim.tier), z, 5, 3.5, 'hit');
    }
    if (z.t >= z.dur) { go(z, ST.move); z.digAt = sim.t + 14 + sim.rnd() * 8; }
  },

  // ---------------------------------------------------------------- arsonist
  [ST.hurl](sim, z, dt, K) {
    const m = z.mark;
    sim.fall(z, dt);
    if (m) z.yaw = turn(z.yaw, Math.atan2(m[0] - z.x, m[2] - z.z), dt * 5);
    if (!z.did && z.t >= z.dur * 0.5 && m) {
      z.did = true;
      const r = 0.3 + 0.04 * hyp(m[0] - z.x, m[2] - z.z), a = sim.rnd() * 6.283;
      sim.lob('bottle', [z.x + Math.sin(z.yaw) * 0.4, z.y + 1.7 * z.scale, z.z + Math.cos(z.yaw) * 0.4], [m[0] + Math.cos(a) * r, m[1], m[2] + Math.sin(a) * r], z, K.dmg * R.dmgScale(sim.tier));
    }
    if (z.t >= z.dur) { go(z, ST.move); z.cd = K.cd * (0.7 + sim.rnd() * 0.6); }
  },

  // --------------------------------------------------------------- scavenger
  [ST.grab](sim, z, dt) {
    sim.fall(z, dt);
    if (!z.did && z.t >= z.dur * 0.6) { z.did = true; if (z.errand) douse(sim, z); else plunder(sim, z); }
    if (z.t >= z.dur) go(z, ST.move);
  },

  // ------------------------------------------------------- over their backs
  [ST.climb](sim, z) {
    const u = Math.min(1, z.t / z.dur), V = z.over, up = Math.min(1, u / 0.55), k = clamp((u - 0.5) / 0.28, 0, 1), f = clamp((u - 0.74) / 0.26, 0, 1), top = V[1] + V[6];
    z.x = lerp(V[0], V[3], k * k * (3 - 2 * k)); z.z = lerp(V[2], V[5], k * k * (3 - 2 * k));
    z.y = f > 0 ? lerp(top, V[4], f * f) : lerp(V[1], top, up * (2 - up));
    if (u < 1) return;
    z.rage = sim.t + 5;
    z.wall = null;
    z.think = 0;
    go(z, ST.stagger, 0.35);
  },

  // ------------------------------------------------------------------- alpha
  [ST.order](sim, z, dt, K) {
    const p = prey(sim, z);
    if (p) z.yaw = turn(z.yaw, ang(z, p), dt * 5);
    if (!z.did && z.t > 0.55) { z.did = true; const r = K.leads ?? 20; if (z.den) shout(sim, z, K); else rally(sim, z, r); sim.emit({ e: 'fx', k: K.leads ? 'order' : 'bell', id: z.id, x: +z.x.toFixed(2), y: +z.y.toFixed(2), z: +z.z.toFixed(2), r }, null); answer(sim, z); }
    rest(sim, z, dt);
  },

  /** Come on, then. Look at me. */
  [ST.taunt](sim, z, dt) {
    const p = prey(sim, z);
    if (p) z.yaw = turn(z.yaw, ang(z, p), dt * 6);
    if (p && flatD(z, p) < 4.6) return go(z, ST.move);
    rest(sim, z, dt);
  },

  // ------------------------------------------------------------ the pack waits
  [ST.prowl](sim, z, dt) {
    const p = prey(sim, z);
    if (!p) return go(z, ST.idle);
    const a = Math.atan2(z.x - p.x, z.z - p.z) + z.orbit * 0.35, d = flatD(z, p);
    strafe(sim, z, p, p.x + Math.sin(a) * 13.5, p.z + Math.cos(a) * 13.5, Math.min(1.7, z.spd * 1.1), dt);
    if ((z.think -= dt) > 0) return;
    z.think = 0.4;
    if (z.job || !aware(sim, z, p)) return go(z, ST.move);
    let n = 1;
    for (const q of sim.zs.values()) if (q !== z && q.st === ST.prowl && flatD(q, z) < 16) n++;
    if (n >= Math.min(6, 3 + Math.floor(sim.wave / 8))) go(z, ST.howl, 1.4);
    else if (sim.t > z.held || d < 7.5 || (z.eyed = sighted(sim, z) ? (z.eyed ?? 0) + 0.4 : 0) > 1.4) { z.held = -1; z.rage = sim.t + 5; go(z, ST.move); }
  },
};

// ------------------------------------------------------------ tricks of a trade --
/** Fight from where the bullets are thinner. */
export function hang(sim, z, p, flat, dt, K) {
  if (z.low || flat > (K.ranged ?? K.magic) * 0.85 || !sees(sim, z, p)) return false;
  const a = Math.atan2(z.x - p.x, z.z - p.z), away = flat < K.keep, b = a + z.orbit * (away ? 0.35 : 0.5), r = away ? K.keep + 2.5 : Math.max(K.keep, flat);
  z.st = ST.move;
  strafe(sim, z, p, p.x + Math.sin(b) * r, p.z + Math.cos(b) * r, z.spd * (away ? 1.25 : 0.8), dt);
  return true;
}

/** Whom a rifle is pointed at: the living, or a machine they have learned to hate. */
function mark(sim, z, K) {
  if (sim.lore.tower && z.at) { const o = sim.build.byId.get(z.at); if (o && hyp(o.cx - z.x, o.cz - z.z) < K.rifle) return { x: o.cx, y: o.cy, z: o.cz, piece: o }; z.at = 0; }
  const p = prey(sim, z);
  return p && !absent(p) ? p : null;
}

/** One round from a dead man's rifle. It goes where you were, not where you are. */
function bullet(sim, z, K) {
  const s = Math.sin(z.yaw), c = Math.cos(z.yaw), o = [z.x + s * 0.75, z.y + 1.38 * z.scale, z.z + c * 0.75], far = hyp(z.hx - z.x, z.hz - z.z), w = (0.16 + 0.011 * far) * (z.smart ? 0.85 : 1.3) * (z.lost & 1 ? 2.2 : 1), r = () => (sim.rnd() + sim.rnd() - 1) * w;
  const d = [z.hx + r() - o[0], z.hy + 1.05 + r() * 0.8 - o[1], z.hz + r() - o[2]], l = hyp(...d) || 1;
  d[0] /= l; d[1] /= l; d[2] /= l;
  const T = sim.build.ray(...o, ...d, K.rifle + 8), S = rayStatic(...o, ...d, T.t), end = Math.min(T.t, S.t), f = (n) => +n.toFixed(2), n = K.dmg * R.dmgScale(sim.tier);
  sim.emit({ e: 'zshot', id: z.id, to: [f(o[0] + d[0] * end), f(o[1] + d[1] * end), f(o[2] + d[2] * end)], h: S.t < T.t ? S.kind : T.piece ? 5 : 0 }, null);
  if (T.piece && T.t <= S.t) sim.hitPiece(T.piece, n * (T.piece.lv ? 5 : 1.1), z);
  for (const p of sim.living()) {
    const near = () => { const ux = p.x - o[0], uy = p.y + 0.95 - o[1], uz = p.z - o[2], a = ux * d[0] + uy * d[1] + uz * d[2]; return a > 0 && a < end + 0.3 && hyp(ux - d[0] * a, uz - d[2] * a) < 0.4 && Math.abs(uy - d[1] * a) < 0.95; };
    sim.fair(p, near, () => sim.hurt(p, n, z.hp > 0 ? z : { x: z.x, z: z.z }, 'shot'), 0.05);
  }
}

/** Come up again: beside the survivor if the ground allows, never through stone or steel. */
function surface(sim, z, p = null) {
  const c = p ?? z;
  for (let i = 0; i < 14; i++) {
    const a = sim.rnd() * 6.283, r = i === 0 ? 0.9 : 1.2 + i * 0.35, x = c.x + Math.sin(a) * r, y = c.z + Math.cos(a) * r, f = sim.build.get('F', 0, Math.floor(x / 3), Math.floor(y / 3)), g = groundY(x, y);
    if (g < 0.2 || siteAt(x, y) || (f && f.m !== 'wood') || sim.build.blocked(x, y, g)) continue;
    if (f) sim.breakPiece(f, null); // boards do not hold it
    z.x = x; z.z = y;
    break;
  }
  z.y = groundY(z.x, z.z);
  if (p) z.yaw = ang(z, p);
  sim.shove(z, 0, 0);
  sim.emit({ e: 'fx', k: 'burrow', id: z.id, x: +z.x.toFixed(2), y: +z.y.toFixed(2), z: +z.z.toFixed(2) }, null);
  go(z, ST.emerge, 0.95);
}

/** Something that burns, within a throw: machines first, then beds of crops, then timber. */
function timber(sim, z, r) {
  let b = null, bs = 1e9;
  sim.build.around(z.x - r, z.z - r, z.x + r, z.z + r, (o) => {
    if (o.m !== 'wood' && o.t !== 'plot') return;
    if (R.PIECES[o.t].fixed && !o.lv && o.t !== 'plot' && o.t !== 'spikes') return;
    const d = hyp(o.cx - z.x, o.cz - z.z);
    if (d > r || d < 3) return;
    const s = d - (o.lv ? 6 + 4 * sim.lore.tower : o.t === 'plot' && o.crop ? 6 : 0) + sim.rnd() * 4;
    if (s < bs) { bs = s; b = o; }
  });
  return b;
}

/** Out of your pocket and gone. */
function snatch(sim, z, p) {
  const l = Object.keys(p.bag).filter((k) => !k.startsWith('s_'));
  if (!l.length || z.sack) return false;
  const k = l[(sim.rnd() * l.length) | 0], n = Math.min(2, p.bag[k]);
  bagTake(p, k, n);
  z.sack = { [k]: n };
  sim.sendInv(p);
  sim.emit({ e: 'stolen', id: z.id, k, n, from: p.id }, null);
  return true;
}
/** Off the shelf, or out of the earth. */
function plunder(sim, z) {
  const o = z.loot && sim.build.byId.get(z.loot);
  if (!o || hyp(o.cx - z.x, o.cz - z.z) > 3.2) return;
  if (o.t === 'plot') {
    if (!o.crop) return;
    if (o.g > 0.6) z.sack = { [o.crop]: R.CROPS[o.crop].n };
    sim.emit({ e: 'stolen', id: z.id, k: o.crop, n: o.g > 0.6 ? R.CROPS[o.crop].n : 0, from: 0 }, null);
    Object.assign(o, { crop: '', g: 0, weed: 0 });
    sim.emit({ e: 'plot', id: o.id, c: '', g: 0, w: Math.round(o.wet), q: 0 }, null);
    if (!z.sack) z.flee = sim.t + 2;
  } else if (o.store) {
    const l = Object.keys(o.store);
    z.sack = {};
    for (let i = 0; i < 2 && l.length; i++) { const k = l.splice((sim.rnd() * l.length) | 0, 1)[0], n = Math.min(3, o.store[k]); z.sack[k] = n; if (!(o.store[k] -= n)) delete o.store[k]; }
    if (!Object.keys(z.sack).length) { z.sack = null; return; }
    sim.emit({ e: 'store', id: o.id, s: o.store }, null);
    sim.emit({ e: 'stolen', id: z.id, k: Object.keys(z.sack)[0], n: Object.values(z.sack)[0], from: 0 }, null);
  }
}

/** And out goes the light. */
function douse(sim, z) {
  const o = sim.build.byId.get(z.errand);
  z.errand = 0;
  if (!o || o.off || hyp(o.cx - z.x, o.cz - z.z) > 2.4) return;
  o.off = 1;
  sim.emit({ e: 'lamp', id: o.id, v: 0 }, null);
}

/** The scream: everyone hears it, everyone comes, and with them some who had not set out yet. */
function outcry(sim, z, K) {
  const t = sim.t, p = prey(sim, z), f = (n) => +n.toFixed(2);
  z.wailed = (z.wailed ?? 0) + 1;
  z.wailAt = t + 18 + sim.rnd() * 7;
  for (const q of sim.living()) if (flatD(q, z) < K.wails) q.eyeT = t;
  for (const q of [...sim.zs.values()]) {
    if (q === z || q.lap !== undefined || q.mask || flatD(q, z) > K.wails) continue;
    if (!q.awake) { sim.rouse(q); continue; }
    q.rage = t + 5;
    q.sure = t + 5;
    q.held = -1;
    q.wait = 0;
    if (q.st === ST.prowl || q.st === ST.sneak || q.st === ST.seek || q.st === ST.lurk) { q.perch = null; go(q, ST.move); }
  }
  if (p && sim.phase === 'night') for (const k of called(sim, Math.min(6, 1 + sim.living().length + (sim.wave > 9 ? 1 : 0), R.MAX_ALIVE - sim.zs.size), () => (sim.rnd() < 0.5 ? 'runner' : 'walker'))) {
    const at = sim.landing(), o = sim.spawn(k, at.x, at.z, !!at.rise);
    sim.total++;
    o.rage = t + 10;
  }
  sim.emit({ e: 'fx', k: 'wail', id: z.id, x: f(z.x), y: f(z.y + 1.7), z: f(z.z), r: K.wails }, null);
}

/** The same between four walls: the storey hears it, the rest of the island does not. */
function shout(sim, z, K) {
  z.wailed = (z.wailed ?? 0) + 1;
  z.wailAt = sim.t + 16 + sim.rnd() * 7;
  for (const q of sim.zs.values()) if (q !== z && q.den === z.den && q.floor === z.floor) { if (!q.awake) sim.rouse(q); else { q.rage = q.sure = sim.t + 5; if (q.st === ST.seek || q.st === ST.lurk) { q.perch = null; go(q, ST.move); } } }
  if (K.wails) sim.emit({ e: 'fx', k: 'wail', id: z.id, x: +z.x.toFixed(2), y: +(z.y + 1.7).toFixed(2), z: +z.z.toFixed(2), r: 24 }, null);
}

/** Is there a way in again? */
function opened(sim, z) { const N = sim.nav, n = N.id(z.x, z.y, z.z); return n >= 0 && N.next(n, 0) >= 0; }

/** Does anybody look at it? In the dark a look needs light to go with it. */
function watched(sim, z, K) {
  const t = sim.t;
  if (t < (z.eyeAt ?? 0)) return z.eyes;
  z.eyeAt = t + 0.1;
  z.eyes = false;
  for (const p of sim.living()) {
    const dx = z.x - p.x, dz = z.z - p.z, d = hyp(dx, dz);
    if (d > K.still || Math.abs(wrap(Math.atan2(dx, dz) - p.yaw)) > (d < 3 ? 1 : 0.68)) continue;
    if ((sim.phase === 'night' || z.den) && d > 13 && !(p.fl & R.PF.light) && t - (p.flash ?? -9) > 0.5) continue;
    if (!seesFar(sim, z, p)) continue;
    z.eyes = true;
    break;
  }
  return z.eyes;
}

/** The Mimic, still wearing somebody's face: it comes along the way a friend would. */
function charade(sim, z, p, dt, K) {
  const t = sim.t, flat = flatD(z, p), dy = Math.abs(p.y - z.y), A = (z.act ??= { end: t + 46, said: 0, stop: 0 });
  void K;
  z.st = ST.move;
  if (t > A.end || (flat < 3 && dy < 1.6)) return unmask(sim, z, p);
  if (A.stop > t) {
    z.yaw = turn(z.yaw, ang(z, p), dt * 6);
    z.vx = z.vz = 0;
    z.st = ST.idle;
    return sim.fall(z, dt);
  }
  if ((z.think -= dt) <= 0) {
    z.think = 0.25;
    const seen = flat < 24 && seesFar(sim, z, p);
    if (seen && ((!A.said && flat < 18) || (A.said === 1 && flat < 9))) { // words first
      A.said++;
      A.stop = t + (A.said === 1 ? 2.4 : 1.5);
      sim.emit({ e: 'lure', id: z.id, i: ((sim.rnd() * 4) | 0) + (sim.players.size > 1 ? 0 : 4) }, null);
      return;
    }
    // an aim held on it makes it stop and wait. Then it has had enough
    if (seen && sighted(sim, z) && (A.held = (A.held ?? 0) + 0.25) > 2.2) return unmask(sim, z, p);
    z.dirOk = flat < 14 && dy < 1.2 && free(sim, z, p.x, p.z);
    z.wall = null;
    if (z.dirOk) { z.tx = p.x; z.tz = p.z; } else if (!sim.steer(z)) { z.tx = p.x; z.tz = p.z; if (z.bump) return unmask(sim, z, p); }
  }
  const w = z.wall;
  if (w && hyp(clamp(z.x, w.cx - (w.d === 1 ? 0 : 1.5), w.cx + (w.d === 1 ? 0 : 1.5)) - z.x, clamp(z.z, w.cz - (w.d === 0 ? 0 : 1.5), w.cz + (w.d === 0 ? 0 : 1.5)) - z.z) < 0.95 + z.r) { if (w.t === 'door' && slipIn(sim, z, w, true)) return; return unmask(sim, z, p); }
  sim.walk(z, z.tx, z.tz, flat > 20 ? 5.2 : flat > 9 ? 3.3 : 2.1, dt, 6);
}

/** Hurt badly enough, the keeper of a tower calls the others and puts out the lamps. */
function summons(sim, z, K) {
  if (!z.sum?.length || z.hp > z.max * z.sum[0]) return false;
  z.sum.shift();
  z.calls = true;
  if (K.wails) go(z, ST.breathe, 1.1); else go(z, ST.order, 1.5);
  return true;
}
/** What comes when it calls. */
function answer(sim, z) {
  if (!z.calls) return;
  z.calls = false;
  lightsOut(sim, z, 10);
  const l = sim.living().filter((p) => p.tower === z.den), n = Math.min(6, 1 + Math.ceil(l.length * 0.8) + (R.ZOMBIES[z.kind].hook ? 1 : 0));
  for (let i = 0; i < n && l.length; i++) sim.after(0.7 + i * 0.6, () => { if (z.hp <= 0) return; const o = descend(sim, l[i % l.length], i % 3 === 2 && sim.wave > 5 ? 'runner' : 'walker'); if (o) Object.assign(o, { den: z.den, floor: z.floor }); });
}

const SPECIAL = {
  matron(sim, z, p, flat, dy, dt, K) {
    const t = sim.t;
    if (summons(sim, z, K)) return true;
    if (t > z.blinkAt && flat > 4) { // gone, and behind you
      z.blinkAt = t + (z.hp < z.max * 0.5 ? 6.5 : 9.5) + sim.rnd() * 3;
      z.behind = true;
      sim.emit({ e: 'fx', k: 'blink', x: z.x, y: z.y, z: z.z, r: 1.4, c: 'pale' }, null);
      go(z, ST.gone, 0.8);
      return true;
    }
    if (z.cd <= 0 && flat > 3 && flat < K.leap && Math.abs(dy) < 1.4 && sees(sim, z, p, 1.5)) { go(z, ST.coil, 0.55); return true; }
    if (z.den && sim.den[SITES[z.den - 1].id].dark > t) z.rage = t + 0.5; // faster while it is dark
    return false;
  },
  porter(sim, z, p, flat, dy, dt, K) {
    const t = sim.t;
    if (summons(sim, z, K)) return true;
    if (t > z.hookAt && flat > 4 && flat < K.hook && Math.abs(dy) < 2.2 && !p.held && p.state === 'alive' && sees(sim, z, p, 1.5)) { go(z, ST.twirl, 1.1); z.yaw = ang(z, p); return true; }
    if (t > z.rushAt && flat > 4.5 && flat < 14 && Math.abs(dy) < 1 && sees(sim, z, p, 0.9)) {
      z.rushAt = t + 9 + sim.rnd() * 4;
      z.yaw = ang(z, p);
      go(z, ST.wind, 0.85);
      sim.tele({ k: 'line', x: z.x, y: z.y, z: z.z, yaw: z.yaw, len: 11, w: 1.9, t: 0.85 });
      return true;
    }
    return false;
  },
  wailer(sim, z, p, flat, dy, dt, K) {
    const t = sim.t;
    void dy;
    if (z.low) return false;
    z.wailAt ??= t + 1.5; // it wants to be sure of you first
    if (t > z.wailAt && flat < 34 && flat > 2.5 && seesFar(sim, z, p)) {
      z.yaw = ang(z, p);
      go(z, ST.breathe, 1.35);
      sim.emit({ e: 'fx', k: 'breathe', id: z.id, x: +z.x.toFixed(2), y: +(z.y + 1.7).toFixed(2), z: +z.z.toFixed(2) }, null);
      return true;
    }
    if (flat > K.keep + 8) return false;
    const away = flat < K.keep, a = Math.atan2(z.x - p.x, z.z - p.z) + z.orbit * (away ? 0.4 : 0.3), r = away ? K.keep + 5 : flat; // it does not want to fight
    z.st = ST.move;
    strafe(sim, z, p, p.x + Math.sin(a) * r, p.z + Math.cos(a) * r, z.spd * (away ? 1.3 : 0.6), dt);
    return true;
  },
  mimic(sim, z, p, flat, dy, dt, K) { return SPECIAL.stalker(sim, z, p, flat, dy, dt, K); },
  gunner(sim, z, p, flat, dy, dt, K) {
    if (z.low || z.lost & 2) return false; // no gun arm, no rifle
    if (z.rounds <= 0) { // empty: behind something first, if there is anything
      z.nook ??= z.smart ? cover(sim, z, p, 9, 0, 7, 30) : null;
      if (z.nook && hyp(z.nook[0] - z.x, z.nook[1] - z.z) > 0.6 && z.t < 5) { z.st = ST.move; sim.walk(z, z.nook[0], z.nook[1], z.spd * 1.3, dt); return true; }
      go(z, ST.crouch, R.RIFLE.reload);
      z.yaw = ang(z, p);
      return true;
    }
    z.eye = (z.eye ?? 0) - dt;
    if (z.eye <= 0) {
      z.eye = 0.25;
      z.at = 0;
      if (sim.lore.tower && z.smart && flat > 9) sim.build.around(z.x - 22, z.z - 22, z.x + 22, z.z + 22, (o) => { if (o.lv && !z.at && seesFar(sim, z, { x: o.cx, y: o.cy, z: o.cz }, 1.35, 1)) z.at = o.id; });
      z.clear = !!z.at || (flat < K.rifle && flat > 2.4 && seesFar(sim, z, p));
    }
    if (z.clear && z.cd <= 0 && sim.t > (sim.volley ?? 0)) {
      // they do not all fire at once: somebody has to keep your head down while the others move
      let n = 0;
      for (const o of sim.zs.values()) if (o !== z && (o.st === ST.aim || o.st === ST.shoot)) n++;
      if (n >= sim.living().length + Math.floor(sim.wave / 10)) z.cd = 0.5;
      const q = n >= sim.living().length + Math.floor(sim.wave / 10) ? null : mark(sim, z, K);
      if (q) { z.hx = q.x; z.hz = q.z; z.hy = q.y; z.yaw = ang(z, q); go(z, ST.aim, Math.max(0.65, R.RIFLE.aim - sim.wave * 0.012)); return true; }
    }
    if (!z.clear) return false; // find a better place
    const a = Math.atan2(z.x - p.x, z.z - p.z), away = flat < K.keep, b = a + z.orbit * (away ? 0.3 : 0.45), r = away ? K.keep + 3 : clamp(flat, K.keep, 19);
    z.st = ST.move;
    strafe(sim, z, p, p.x + Math.sin(b) * r, p.z + Math.cos(b) * r, z.spd * (away ? 1.15 : 0.7), dt);
    return true;
  },
  bulwark(sim, z, p, flat, dy, dt, K) {
    if (z.shield <= 0 || z.low || flat > 6 || z.cd > 0.2) return false;
    void K; void dy; void dt;
    return false;
  },
  alpha(sim, z, p, flat, dy, dt, K) {
    const pack = z.pack ?? 0, t = sim.t;
    if (pack >= 2 && flat < 24 && t > (z.callAt ??= t + 5)) { z.callAt = t + 11 + sim.rnd() * 5; go(z, ST.order, 1.5); return true; }
    if (!z.low && z.cd <= 0 && !(z.flee > t) && flat > 3 && flat < K.leap && Math.abs(dy) < 1.6 && sees(sim, z, p, 1.5)) { go(z, ST.coil, 0.5); return true; }
    if (pack >= 3 && flat < 15 && flat > 5 && !sim.last) { // let the others go first
      const a = Math.atan2(z.x - p.x, z.z - p.z) + z.orbit * 0.4;
      z.st = ST.move;
      strafe(sim, z, p, p.x + Math.sin(a) * 13, p.z + Math.cos(a) * 13, z.spd * 0.8, dt);
      return true;
    }
    return false;
  },
  digger(sim, z, p, flat, dy, dt, K) {
    void dy; void dt; void K;
    if (z.low || p.tower || siteAt(z.x, z.z) || (z.lost & ARMS) === ARMS || sim.t < z.digAt || flat < 7 || flat > 44 || z.y < 0.4 || Math.abs(z.y - groundY(z.x, z.z)) > 0.3) return false;
    go(z, ST.dig, 1.25);
    sim.emit({ e: 'fx', k: 'burrow', id: z.id, x: +z.x.toFixed(2), y: +z.y.toFixed(2), z: +z.z.toFixed(2) }, null);
    return true;
  },
  firebug(sim, z, p, flat, dy, dt, K) {
    if (z.lost & 2 || z.low) return false;
    if (z.cd <= 0) {
      const o = timber(sim, z, K.hurls), q = o ? [o.cx, o.cy + (R.PIECES[o.t].slot === 'E' ? 1.4 : 0.6), o.cz] : flat < K.hurls && flat > 3.5 && sees(sim, z, p, 1.5) ? [p.x + p.vx * 0.6, p.y + 0.2, p.z + p.vz * 0.6] : null;
      if (q) { z.mark = q; go(z, ST.hurl, 1.05); return true; }
    }
    return z.cd > 0.3 && flat < K.hurls * 0.8 && sees(sim, z, p) && hang(sim, z, p, flat, dt, { ranged: K.hurls, keep: K.keep });
  },
  thief(sim, z, p, flat, dy, dt) {
    void dy;
    if (z.sack) { // away with it
      if (flat > 40 || z.y < -0.8) {
        sim.emit({ e: 'fx', k: 'escape', x: +z.x.toFixed(2), y: +z.y.toFixed(2), z: +z.z.toFixed(2) }, null);
        z.sack = null;
        sim.vanish(z);
        return true;
      }
      if ((z.think -= dt) <= 0) {
        z.think = 0.25;
        const N = sim.nav, n = N.id(z.x, z.y, z.z), m = n < 0 ? -1 : N.flee(n), k = m < 0 ? -1 : N.flee(m);
        if (m >= 0) { N.xz(k >= 0 ? k : m, Q2); z.tx = Q2[0]; z.tz = Q2[1]; } else { const a = Math.atan2(z.x - p.x, z.z - p.z) + (sim.rnd() - 0.5); z.tx = z.x + Math.sin(a) * 6; z.tz = z.z + Math.cos(a) * 6; }
      }
      z.st = ST.move;
      sim.walk(z, z.tx, z.tz, z.spd * 1.12, dt, 7);
      return true;
    }
    if ((z.sniff = (z.sniff ?? 0) - dt) <= 0) {
      z.sniff = 0.3;
      z.loot = 0;
      sim.build.around(z.x - 2, z.z - 2, z.x + 2, z.z + 2, (o) => { if (!z.loot && ((o.t === 'plot' && o.crop) || (o.store && Object.keys(o.store).length)) && hyp(o.cx - z.x, o.cz - z.z) < 1.9 && Math.abs(o.cy - z.y) < 1.2) z.loot = o.id; });
      if (z.loot) { const o = sim.build.byId.get(z.loot); z.yaw = Math.atan2(o.cx - z.x, o.cz - z.z); go(z, ST.grab, 1.0); return true; }
    }
    return false;
  },
  spitter(sim, z, p, flat, dy, dt, K) {
    if (z.cd <= 0 && hyp(flat, dy) < K.ranged && flat > 2.5 && sees(sim, z, p, 1.5)) { go(z, ST.spit, 1.1); z.yaw = ang(z, p); return true; }
    return sim.wave >= 3 && z.cd > 0.4 && hang(sim, z, p, flat, dt, K);
  },
  stalker(sim, z, p, flat, dy, dt, K) {
    if (z.low || z.cd > 0 || z.flee > sim.t || flat < 3 || flat > K.leap || Math.abs(dy) > 1.6 || !sees(sim, z, p, 1.5)) return false;
    go(z, ST.coil, 0.45);
    return true;
  },
  grappler(sim, z, p, flat, dy, dt, K) {
    if (z.low || z.lost & HOOK_ARM || sim.t < z.hookAt || flat < 4.5 || flat > K.hook || Math.abs(dy) > 2.6 || p.held || p.state !== 'alive' || !sees(sim, z, p, 1.5)) return false;
    go(z, ST.twirl, 1.0);
    z.yaw = ang(z, p);
    return true;
  },
  hexer(sim, z, p, flat, dy, dt, K) {
    if ((z.lost & ARMS) === ARMS) return false; // no hands, no magic
    if (flat < 4.4 && sim.t > z.blinkAt) {
      z.blinkAt = sim.t + 8 + sim.rnd() * 4;
      sim.emit({ e: 'fx', k: 'blink', x: z.x, y: z.y, z: z.z, r: 1.4, c: 'crimson' }, null);
      go(z, ST.gone, 0.6);
      return true;
    }
    if (z.cd <= 0 && flat < K.magic) {
      const t = sim.t;
      if (t > z.wardAt) {
        let n = 0;
        for (const q of sim.zs.values()) if (q !== z && q.lap === undefined && !(q.hard > t) && flatD(q, z) < 12) n++;
        if (n > 1) { z.wardAt = t + 12 + sim.rnd() * 5; go(z, ST.ward, 1.5); return true; }
      }
      if (t > z.raiseAt && z.raised < (sim.wave < 11 ? 1 : 3) && sim.zs.size < R.MAX_ALIVE - 5 && (sim.queue.length > 1 || sim.spare > 1 || p.tower)) { z.raiseAt = t + 15 + sim.rnd() * 6; go(z, ST.raise, 1.9); return true; }
      if (flat > 3 && sees(sim, z, p, 1.6)) { go(z, ST.bolt, 1.2); z.yaw = ang(z, p); return true; }
    }
    return hang(sim, z, p, flat, dt, K);
  },
  bloater(sim, z, p, flat, dy) {
    if (flat > 2.4 || Math.abs(dy) > 1.6 || !sees(sim, z, p)) return false;
    go(z, ST.swell, 1.05);
    return true;
  },
  brute(sim, z, p, flat, dy) {
    if (z.low || sim.t < z.rushAt || flat < 5.5 || flat > 15 || Math.abs(dy) > 1 || z.y < 0.5 || !sees(sim, z, p, 0.9)) return false;
    z.rushAt = sim.t + 11 + sim.rnd() * 5;
    z.yaw = ang(z, p);
    go(z, ST.wind, 0.8);
    sim.tele({ k: 'line', x: z.x, z: z.z, yaw: z.yaw, len: 12, w: 2.1, t: 0.8 });
    return true;
  },
};

// ------------------------------------------------------------------- roaming --
/** A steady aim is an invitation to be somewhere else. */
function wary(sim, z, K) {
  const t = sim.t, jump = nimble(sim, z, K), step = z.low || K.still ? 0 : K.dodge ?? (z.smart && !K.heavy && !K.bursts ? (sim.wave < 4 ? 0.2 : 0.3) : 0);
  if (!(jump || step) || t <= z.dodgeAt) return false;
  z.eyed = sighted(sim, z) ? (z.eyed ?? 0) + 0.28 : 0;
  if (z.eyed <= 0.5) return false;
  z.eyed = 0;
  z.dodgeAt = t + 1.7 + sim.rnd() * 2.6;
  const r = sim.rnd();
  if (r < jump && evade(sim, z, AIMER)) return true;
  if (r >= jump + step * (1 - jump)) return false;
  z.dodge = sim.rnd() < 0.5 ? -1 : 1;
  go(z, ST.dodge, 0.42);
  return true;
}

/** Every quarter second: where to, and is there something cleverer to do? */
function decide(sim, z, p, flat, dy, K) {
  const t = sim.t, smart = z.smart;
  z.dirOk = flat < (K.fours ? 11 : 6.5) && Math.abs(dy) < 1.1 && sim.build.clear(z.x, z.y + 0.7, z.z, p.x, p.y + 0.7, p.z);
  z.off = null;
  if (wary(sim, z, K)) return;
  if (z.errand) { // a lamp to see to
    const o = sim.build.byId.get(z.errand), d = o ? hyp(o.cx - z.x, o.cz - z.z) : 99;
    if (d > 14 || o.off || z.rage > t || flat < 5) z.errand = 0;
    else if (d < 1.3) { z.yaw = Math.atan2(o.cx - z.x, o.cz - z.z); go(z, ST.grab, 0.9); return; } else { z.tx = o.cx; z.tz = o.cz; z.dirOk = false; z.wall = null; return; }
  }
  if (smart) for (const q of sim.projs) if (q.by && q.kind === 'grenade' && q.t > 0.35 && hyp(q.x - z.x, q.z - z.z) < 4.8) { z.scare = t + 1.1; z.from = [q.x, q.z]; }
  if (z.scare > t) { z.tx = z.x + (z.x - z.from[0]) * 3; z.tz = z.z + (z.z - z.from[1]) * 3; z.dirOk = false; z.wall = null; return; }
  // hurt and alone in the open: get out of sight, then come back with the others
  const shy = smart && !z.den && !sim.last && !K.heavy && !z.low && !(z.rage > t) && !K.shield && !K.steals;
  if (shy && !z.shaken && z.hp < z.max * 0.55 && t - z.hurtAt < 0.7 && flat > 4.5) {
    z.shaken = true;
    z.nook = sim.rnd() < 0.75 ? cover(sim, z, p, 13, 0, Math.max(6, flat - 3), 40) : null;
    z.lie = 2.2 + sim.rnd() * 1.6;
  }
  // nobody has to walk straight into a barrel: this way, that way, and quicker
  if (shy && sly(K) && !K.floats && flat > 5 && flat < 36 && (t - z.hurtAt < 0.8 || sighted(sim, z))) z.weave = t + 2.4;
  // from tree to tree while somebody is watching
  if (shy && !z.nook && sly(K) && flat > 9 && flat < 38 && (z.hops ?? 0) < 5 && t > (z.hopAt ?? 0) && (t - z.hurtAt < 1.2 || sighted(sim, z))) {
    z.hopAt = t + 0.8;
    z.nook = cover(sim, z, p, 8.5, 2.2, 6, 34);
    if (z.nook) { z.hops = (z.hops ?? 0) + 1; z.lie = 0.6 + sim.rnd() * 1.1; }
  }
  if (z.nook) {
    const d = hyp(z.nook[0] - z.x, z.nook[1] - z.z);
    if (d < 0.55) { go(z, ST.sneak, z.lie ?? 1); return; }
    if (d > 15 || flat < 4) z.nook = null;
    else { z.tx = z.nook[0]; z.tz = z.nook[1]; z.dirOk = false; z.wall = null; z.dash = t + 0.4; return; }
  }
  if (z.flee > t) {
    const a = Math.atan2(z.x - p.x, z.z - p.z) + z.orbit * 0.9;
    z.tx = p.x + Math.sin(a) * 8.5; z.tz = p.z + Math.cos(a) * 8.5; z.dirOk = false; z.wall = null;
    return;
  }
  if (z.dirOk) {
    z.wall = z.way = null;
    z.tx = p.x; z.tz = p.z;
    // somebody is already standing between us: go round
    let n = 0;
    for (const q of sim.zs.values()) if (q !== z && (q.x - z.x) ** 2 + (q.z - z.z) ** 2 < 2.6 && flatD(q, p) < flat - 0.25) n++;
    if (n && flat > 1.5) { const b = Math.atan2(z.x - p.x, z.z - p.z) + z.orbit * Math.min(1.15, 0.5 + n * 0.25), r = Math.max(1.2, flat * 0.82); z.off = [Math.sin(b) * r, Math.cos(b) * r]; }
  } else if (z.way && t < z.way[2] && hyp(z.way[0] - z.x, z.way[1] - z.z) > 1.6) {
    z.tx = z.way[0]; z.tz = z.way[1]; z.wall = null;
  } else {
    z.way = null;
    if (z.send && z.led > t && flat > 5) { // the leader pointed somewhere
      const [a, r] = z.send, x = p.x + Math.sin(a) * r, y = p.z + Math.cos(a) * r;
      if (hyp(x - z.x, y - z.z) < 2.5 || groundY(x, y) < 0.2) z.send = null;
      else {
        let ok = true;
        for (let i = 1; i <= 6 && ok; i++) { const n = sim.nav.id(lerp(z.x, x, i / 6), -9, lerp(z.z, y, i / 6)); ok = n >= 0 && sim.nav.cost[n] > 0; }
        if (ok) { z.way = [x, y, t + 7]; z.send = null; z.tx = x; z.tz = y; z.wall = null; return; }
        z.send = null;
      }
    }
    if (z.wait > t && !(z.rage > t) && !z.low && flat < 21 && flat > 9.5 && sly(K) && !sim.last) { z.held = z.wait; z.think = 0.4; go(z, ST.prowl); return; }
    if (smart && !K.heavy && !z.low) {
      if (!z.went && flat < 28 && flat > 14) { z.went = true; if (sim.rnd() < 0.6) longWay(sim, z, p); if (z.way) { z.tx = z.way[0]; z.tz = z.way[1]; z.wall = null; return; } }
      if (!z.held && sim.wave >= 2 && flat < 17 && flat > 10.5 && plain(K) && !(z.rage > t) && !sim.last) { z.held = t + 3 + sim.rnd() * 2.5; z.think = 0.4; go(z, ST.prowl); return; }
    }
    if (!sim.steer(z)) { // no way on
      z.wall = sim.pieceNear(z, K.breaks ? 2.4 : 1.4, true);
      z.tx = p.x + z.side * 2;
      z.tz = p.z - z.side * 2;
      if (!K.breaks && !z.wall) { // nothing here it could open: round the house, and then to stand in front of it
        z.shut = t + 1.5;
        if (z.round > t) { const a = Math.atan2(z.x - p.x, z.z - p.z) + z.orbit * 0.7, r = Math.max(4.5, flat); z.tx = p.x + Math.sin(a) * r; z.tz = p.z + Math.cos(a) * r; } else if (z.bump || flat < 2.2) {
          z.wall = z.bump;
          z.bump = z.perch = null;
          go(z, ST.lurk, 3.5 + sim.rnd() * 6);
          return;
        }
      }
    }
  }
  if (z.wit < 0.8 || smart) for (const q of sim.pools) if (q.kind !== 'acid') skirt(z, q.x, q.z, q.r + z.r + 0.4);
  if (smart && sim.lore.spikes) sim.build.around(z.x - 4, z.z - 4, z.x + 4, z.z + 4, (o) => { if (o.t === 'spikes') skirt(z, o.cx, o.cz, 1.9 + z.r); });
}

const KEEPS = new Set(['wailer', 'spitter', 'hexer', 'firebug', 'gravecaller', 'gunner', 'poacher', 'surgeon']);
/** Over a barricade or through a window, if there is room on the far side. */
const Q2 = [0, 0];
function climb(sim, z, w, K) {
  if (!K.vault || z.low || (z.lost & ARMS) === ARMS || (w.t !== 'window' && !R.PIECES[w.t].low) || Math.abs(w.cy - z.y) > 0.7) return false;
  const o = z.r + 0.55, x = w.d === 1 ? w.cx + (z.x < w.cx ? o : -o) : clamp(z.x, w.cx - 0.7, w.cx + 0.7), q = w.d === 0 ? w.cz + (z.z < w.cz ? o : -o) : clamp(z.z, w.cz - 0.7, w.cz + 0.7);
  const y = sim.build.surface(x, q, z.y + 0.3, 0.75);
  if (Math.abs(y - z.y) > 1.2 || sim.build.blocked(x, q, y)) return false;
  z.over = [z.x, z.y, z.z, x, y, q, w.t === 'window' ? 0.95 : 0.8];
  z.yaw = Math.atan2(x - z.x, q - z.z);
  go(z, ST.vault, w.t === 'window' ? 1.05 : 0.7);
  return true;
}

/** Through a door the way you do it, if it is only wood. */
function slipIn(sim, z, w, always = false) {
  if (!always && (w.m !== 'wood' || !z.smart || z.wit > 0.55 || sim.wave < 4 || z.low || (z.lost & ARMS) === ARMS || sim.t < (w.openT ?? 0))) return false;
  const o = z.r + 0.7, x = w.d === 1 ? w.cx + (z.x < w.cx ? o : -o) : w.cx, q = w.d === 0 ? w.cz + (z.z < w.cz ? o : -o) : w.cz, y = sim.build.surface(x, q, z.y + 0.3, 0.75);
  if (Math.abs(w.cy - z.y) > 0.9 || Math.abs(y - z.y) > 1 || sim.build.blocked(x, q, y)) return false;
  w.openT = sim.t + 1.4;
  z.over = [z.x, z.y, z.z, x, y, q];
  z.yaw = Math.atan2(x - z.x, q - z.z);
  go(z, ST.slip, 1.7);
  sim.emit({ e: 'fx', k: 'creak', id: w.id, by: z.id, x: +w.cx.toFixed(1), y: +w.cy.toFixed(1), z: +w.cz.toFixed(1) }, null);
  return true;
}

function roam(sim, z, dt, K) {
  const real = prey(sim, z);
  if (!real) { z.st = ST.idle; return; }
  if (z.mask) return charade(sim, z, real, dt, K);
  // who is not seen, heard or smelled has to be looked for where they were last
  if (K.chief && !z.met) { z.met = true; z.sum = [0.7, 0.4, 0.15]; z.hookAt = z.blinkAt = sim.t + 4; sim.emit({ e: 'chief', id: z.id, k: z.kind, i: z.den ?? 0 }, null); }
  const hot = aware(sim, z, real), p = hot || K.steals || !real.spot ? real : real.spot;
  const flat = flatD(z, p), dy = p.y - z.y, dist = hyp(flat, dy * 1.3), R0 = reach(z, K), fled = z.flee > sim.t;
  if (p.ghost && flat < 3 && Math.abs(dy) < 2.6) return search(sim, z, p);
  if (sim.ring && hot && ringside(sim, z, p, flat, dt, K)) return;
  if ((hot || K.out) && !fled && FIRST[z.kind]?.(sim, z, real, dt, K)) return;
  if (hot && z.cd <= 0 && !fled && flat < R0 + 0.1 && Math.abs(dy) < 1.5 && !K.bursts && sees(sim, z, p)) { sim.strike(z, 'player', ang(z, p), K.swing ?? (K.heavy ? 1.5 : K.run ? 0.72 : 0.95)); return; }
  if (z.job && !fled && (hot || OWN.has(z.job.k))) { // part of something: whoever walks behind steel still throws and shoots
    const own = z.job.k === 'shelter' && !p.ghost && (z.kind === 'wailer' ? sim.t > (z.wailAt ?? 0) : z.cd <= 0);
    if (own && SPECIAL[z.kind]?.(sim, z, p, flat, dy, dt, K)) return;
    if (drill(sim, z, dt, K, wary)) return;
  }
  const bold = KEEPS.has(z.kind) && sim.last && sim.weak > 0.2; // the last ones stop hanging back
  if (!p.ghost && !bold && SPECIAL[z.kind]?.(sim, z, p, flat, dy, dt, K)) return;

  if ((z.think -= dt) <= 0) {
    z.think = 0.22 + sim.rnd() * 0.12;
    decide(sim, z, p, flat, dy, K);
    if (z.st !== ST.move && z.st !== ST.idle) return;
  }
  const w = z.wall;
  if (w) {
    if (!sim.build.byId.get(w.id)) { z.wall = null; z.think = 0; } else {
      const nx = clamp(z.x, w.cx - (w.d === 1 ? 0 : 1.5), w.cx + (w.d === 1 ? 0 : 1.5)), nz = clamp(z.z, w.cz - (w.d === 0 ? 0 : 1.5), w.cz + (w.d === 0 ? 0 : 1.5));
      if (hyp(nx - z.x, nz - z.z) < 0.95 + z.r) {
        if (z.cd <= 0 && climb(sim, z, w, K)) return;
        if (w.t === 'door' && slipIn(sim, z, w)) return;
        if (K.bursts && z.cd <= 0) { go(z, ST.swell, 1.05); return; }
        if (z.cd <= 0) sim.strike(z, 'wall', Math.atan2(nx - z.x, nz - z.z), K.heavy ? 1.5 : 0.95);
        else z.st = ST.idle;
        sim.fall(z, dt);
        return;
      }
    }
  }

  z.st = ST.move;
  if (z.weave > sim.t && flat > 4 && !z.low) {
    if (sim.t > (z.tack ?? 0)) { z.tack = sim.t + 0.55 + sim.rnd() * 0.6; z.lean = z.lean > 0 ? -1 : 1; }
    const dx = z.tx - z.x, dz = z.tz - z.z, l = hyp(dx, dz) || 1, k = z.lean * Math.min(3.4, 1.2 + flat * 0.14);
    if (l > 2.5 && !z.wall) { // a line that bends is hard to hit
      const x = z.x + (dx / l) * 3 + (dz / l) * k, y = z.z + (dz / l) * 3 - (dx / l) * k, n = sim.nav.id(x, -9, y);
      if (z.y > groundY(z.x, z.z) + 1 || (n >= 0 && sim.nav.cost[n])) return sim.walk(z, x, y, z.spd * (K.run ? 1.02 : 1.5) * (z.led > sim.t ? 1.1 : 1), dt, 7);
      z.lean = -z.lean;
    }
  }
  if (z.dirOk) {
    const k = z.off ? 0 : z.smart && flat > 2.5 ? 0.35 : 0; // cut you off rather than follow
    z.tx = p.x + (z.off ? z.off[0] : p.vx * k);
    z.tz = p.z + (z.off ? z.off[1] : p.vz * k);
  }
  // the last steps are the quick ones
  if (z.smart && z.dirOk && !z.low && !K.heavy && !K.bursts && !K.shield && flat < 6.2 && flat > 2.1 && sim.t > (z.rushT ?? 0)) { z.rushT = sim.t + 3.2 + sim.rnd() * 2.4; z.dash = sim.t + 1; }
  let sp = z.spd * (z.rage > sim.t ? 1.3 : 1) * (z.led > sim.t ? 1.1 : 1) * (z.dash > sim.t ? (K.run ? 1.15 : 1.75) : 1);
  if (z.low && !K.crawl) sp = Math.min(sp * 0.5, K.run ? 1.9 : 1.15) * ((z.lost & LEGS) === LEGS ? 0.65 : 1);
  // out of sight they hurry, so nights do not drag
  if (dist > 26 && (!(K.run || K.still) || z.low)) sp *= lerp(1, 2.7, clamp((dist - 26) / 12, 0, 1));
  if (K.shield && z.shield <= 0) sp *= 1.35; // nothing left to carry
  if (z.slow > 0) { z.slow -= dt; sp *= 0.5; }
  if (z.y < -0.9) sp *= 0.85;
  sim.walk(z, z.tx, z.tz, z.dirOk && flat < R0 - 0.25 ? 0 : sp, dt, K.fours ? 7.5 : 5);
}

/** One of the common dead, one tick. */
export function think(sim, z, dt) {
  const K = R.ZOMBIES[z.kind];
  z.t += dt;
  z.cd -= dt;
  if (z.burn > 0) {
    z.burn -= dt;
    sim.damage(z, 26 * dt * R.hpScale(sim.tier) ** 0.5, z.burnBy, 'fire');
    if (z.hp <= 0) return;
  }
  if (z.kick) { // thrown back by a blast or a heavy round
    sim.shove(z, z.kick[0] * dt, z.kick[1] * dt);
    const k = Math.max(0, 1 - 7 * dt);
    z.kick[0] *= k; z.kick[1] *= k;
    if (hyp(...z.kick) < 0.3) z.kick = null;
  }
  if (z.guard && !drowse(sim, z, dt)) return;
  if (K.still && z.st !== ST.rise) { // only while nobody looks
    if (watched(sim, z, K)) { if (z.st !== ST.frozen) go(z, ST.frozen); z.vx = z.vz = 0; z.still = 0; sim.fall(z, dt); return; }
    if (z.st === ST.frozen) { go(z, ST.move); z.think = 0; z.cd = Math.max(z.cd, 0.2); }
  }
  // whoever has been going nowhere for a quarter of a minute, out of everybody's sight, tries again from elsewhere
  if ((z.still = (z.still ?? 0) + dt) > 14) {
    const p = sim.nearest(z.x, z.y, z.z);
    if (p && !z.den && !(p.haven && siteAt(z.x, z.z)) && hyp(z.x - (z.wx ?? 1e9), z.z - z.wz) < 3 && flatD(z, p) > 14 && !z.wall && z.st !== ST.aim && z.st !== ST.shoot && z.st !== ST.crouch && z.st !== ST.seek && z.st !== ST.lurk && !z.mask && !z.job && sim.phase === 'night') {
      const at = sim.landing();
      z.x = at.x; z.z = at.z; z.y = groundY(at.x, at.z);
      z.nook = z.way = z.send = null;
      z.jam = 0;
      go(z, ST.rise, 2.1);
    }
    z.wx = z.x; z.wz = z.z; z.still = 0;
  }
  const act = DOING[z.st];
  if (act) act(sim, z, dt, K);
  else roam(sim, z, dt, K);
}

/** Under a bed they wait for an ankle, on a ceiling until you have walked past. */
function hidden(sim, z) {
  const up = z.st === ST.cling, y = up ? z.y - CLING : z.y;
  z.think = 0.1;
  for (const p of sim.living()) {
    if (Math.abs(p.y - y) > 1.2) continue;
    const d = flatD(z, p);
    if (up ? !(d < 0.8 || (d < 2.7 && Math.cos(ang(p, z) - p.yaw) < -0.15)) : d > 1.85) continue;
    if (!sim.build.clear(z.x, y + 1.3, z.z, p.x, p.y + 1.3, p.z)) continue;
    z.aim = p.id;
    z.aimAt = sim.t + 3;
    z.sureOf = p.id;
    z.sure = sim.t + 5;
    sim.rouse(z, 6);
    sim.emit({ e: 'spot', id: z.id, a: up ? 3 : 2 }, p.id);
    return true;
  }
  return false;
}
/** Out from under the bed on the side somebody stands on. */
export function crawlOut(sim, z) {
  const p = sim.players.get(z.aim) ?? sim.nearest(z.x, z.y, z.z), a0 = p ? Math.atan2(p.x - z.x, p.z - z.z) : z.yaw;
  let x = z.x, q = z.z;
  for (const [da, r] of [[0, 1.15], [0.6, 1.2], [-0.6, 1.2], [1.2, 1.25], [-1.2, 1.25], [0, 1.6], [2, 1.3], [-2, 1.3]]) {
    const a = a0 + da, X = z.x + Math.sin(a) * r, Z = z.z + Math.cos(a) * r;
    if (Math.abs(sim.build.surface(X, Z, z.y + 0.2) - z.y) > 0.3 || sim.build.blocked(X, Z, z.y, z.r)) continue;
    x = X; q = Z;
    break;
  }
  z.over = [z.x, z.z, x, q];
  go(z, ST.drag, 1.15);
}

/** The ones that stayed ashore by day. Returns true once it is awake and hunting. */
function drowse(sim, z, dt) {
  if ((z.think -= dt) > 0 && !z.awake) { z.t = 0; return false; }
  if (!z.awake) {
    if (z.st === ST.nest || z.st === ST.cling) return hidden(sim, z);
    z.think = 0.3;
    const lying = z.st === ST.feign;
    if (z.den) { // walls and doors swallow most of what one hears
      for (const p of sim.players.values()) {
        if (absent(p) || (SITES[z.den - 1].kind === 'tower' ? p.tower : p.yard) !== z.den || Math.abs(p.y - z.y) > 1.8) continue;
        const d = flatD(z, p), far = lying ? 3.4 : Math.max(3, p.loud ?? 7.5);
        if (d < far && (d < far * 0.5 || sees(sim, z, p))) { sim.rouse(z, 9); return true; }
      }
      return false;
    }
    for (const p of sim.players.values()) {
      if (absent(p)) continue;
      if (flatD(z, p) < (lying ? 4.2 : Math.max(3.4, p.loud ?? 7.5)) && Math.abs(p.y - z.y) < 5) { sim.rouse(z, 9); return true; }
    }
    return false;
  }
  if (z.den) {
    if (prey(sim, z)) { z.bored = 0; return true; }
    if ((z.bored = (z.bored ?? 0) + dt) < 7 || (z.st !== ST.move && z.st !== ST.idle)) return true;
    z.awake = false; z.think = 1; z.bored = 0; // they have gone. It can wait
    go(z, ST.doze, 1e9);
    return false;
  }
  if (sim.phase === 'night' || sim.phase === 'dusk') return true;
  const p = sim.nearest(z.x, z.y, z.z);
  if (z.st === ST.move && p && flatD(z, p) > 34 && !(z.rage > sim.t)) { z.awake = false; z.think = 1; go(z, ST.doze, 1e9); return false; } // lost interest
  return true;
}
