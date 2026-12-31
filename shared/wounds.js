/** Flesh: limbs of the dead come off, limbs of the living go bad. */
import { ST, wrap } from './states.js';
import * as R from './rules.js';
import { stun, letGo } from './brain.js';
import { tally } from './extras.js';

const SHARE = [0.28, 0.28, 0.34, 0.34];

/** Every body part starts whole. */
export function flesh(z, K) {
  z.limbs = SHARE.map((s) => s * z.max);
  z.skull = (K.skull ?? 0) * z.max;
  z.lost = 0;
  z.low = !!K.crawl;
}

/** A rune shield drinks the damage until it bursts. Returns what gets through. */
export function soak(sim, z, n) {
  if (!(z.hard > sim.t) || z.ward === undefined) return n;
  z.ward -= n;
  if (z.ward > 0) return 0;
  z.hard = 0;
  sim.emit({ e: 'fx', k: 'shatter', id: z.id, x: +z.x.toFixed(2), y: +z.y.toFixed(2), z: +z.z.toFixed(2) }, null);
  return -z.ward;
}

/** A blow to one part. Returns what it takes from the whole body. */
export function maim(sim, z, n, part, p, dir, rip = 1) {
  const K = R.ZOMBIES[z.kind];
  if (K.chief) return part > 1 ? n * 0.8 : n;
  if (part === R.PART.head) {
    if (!K.skull) return z.hp;
    z.skull -= n;
    return z.skull <= 0 ? z.hp : n;
  }
  const i = part - 2;
  if (i < 0) return n;
  if (!(z.lost & (1 << i))) {
    z.limbs[i] -= n * rip * (1 + R.rank(p, 'butcher'));
    if (z.limbs[i] <= 0) sever(sim, z, i, dir, p);
    else if (i > 1 && !K.heavy && !K.floats && (z.st === ST.move || z.st === ST.prowl) && sim.rnd() < 0.3) stun(sim, z, 0.45);
  }
  return n * 0.6;
}

/** Off it comes. Without a leg they crawl; without arms they bite. */
export function sever(sim, z, i, dir, p = null) {
  if (z.lost & (1 << i) || R.ZOMBIES[z.kind].chief) return;
  const K = R.ZOMBIES[z.kind], l = dir ? Math.hypot(...dir) || 1 : 1;
  z.lost |= 1 << i;
  sim.emit({ e: 'limb', id: z.id, i, by: p?.id ?? 0, d: dir ? [+(dir[0] / l).toFixed(2), +(dir[1] / l).toFixed(2)] : null }, null);
  if (p) tally(sim, 'limbs', p);
  if (i === 1 && (z.hold || z.fly)) letGo(sim, z, true);
  if (i > 1 && !K.floats) {
    z.low = true;
    z.h = 0.75;
    z.wall = z.way = null;
    z.held = -1;
    stun(sim, z, 0.8, ST.stagger, true);
  } else stun(sim, z, K.heavy ? 0.6 : 0.5);
}

/** A blast tears at whoever it leaves standing. */
export function shred(sim, z, n, dir, p) {
  const K = R.ZOMBIES[z.kind], u = n / z.max;
  if (u < 0.2) return;
  for (let k = u > 0.55 ? 2 : 1; k > 0; k--) if (sim.rnd() < 0.35 + u * 0.5) sever(sim, z, (sim.rnd() * 4) | 0, dir, p);
  if (!K.heavy && !z.low && !K.floats) stun(sim, z, 0.7, ST.down);
}

const BITES = new Set(['hit', 'maul', 'hook', 'choke', 'burst', 'grab']);

/** The bitten limb: the side the blow came from; those on the ground go for the legs. Returns its number or -1. */
export function infect(sim, p, z, how) {
  if (!BITES.has(how) || !z || z.kind === undefined || sim.rnd() > (R.ZOMBIES[z.kind]?.rots ? 1 : p.armor > 0 ? R.ROT.armoured : R.ROT.chance)) return -1;
  const K = R.ZOMBIES[z.kind], a = wrap(Math.atan2(z.x - p.x, z.z - p.z) - p.yaw), front = Math.abs(Math.sin(a)) < 0.45;
  const right = front ? sim.rnd() < 0.5 : a < 0, legs = how === 'grab' || sim.rnd() < (z.low ? 0.9 : K?.fours ? 0.5 : 0.22), i = (legs ? 2 : 0) + (right ? 1 : 0), was = p.rot[i];
  if (was >= 100) return -1;
  p.rot[i] = Math.min(99, was + (was ? R.ROT.again : R.ROT.first));
  sim.emit({ e: 'bite', i, v: Math.round(p.rot[i]), first: was ? 0 : 1 }, p.id);
  return i;
}

/** Rot climbs until it is cured or the limb is dead. */
export function fester(sim, p, dt) {
  if (p.haven) return; // not in a safe room
  const rate = R.ROT.rate * (sim.phase === 'night' ? 1 : R.ROT.day) * 0.5 ** R.rank(p, 'clean') * (p.aided > sim.t ? 0 : 1);
  for (let i = 0; i < 4; i++) {
    const v = p.rot[i];
    if (v <= 0 || v >= 100) continue;
    p.rot[i] = v + rate * dt;
    if (p.rot[i] < 100) continue;
    p.rot[i] = 100;
    if (i < 2) sim.armed(p);
    sim.emit({ e: 'limbdead', id: p.id, i }, null);
    sim.sendInv(p);
  }
}
