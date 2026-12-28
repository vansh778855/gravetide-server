/**
 * How the common dead think. They pick on the weak, come from more than one side,
 * wait for company before they rush, sidestep a steady aim, keep out of fire and
 * climb through what a slower corpse would have to break.
 */
import { clamp, lerp } from './rng.js';
import { groundY } from './island.js';
import { ST, wrap, turn } from './states.js';
import { portal } from './extras.js';
import * as R from './rules.js';

const hyp = Math.hypot;
/** Bits of z.lost, in the order of R.LIMBS. */
export const ARMS = 3, LEGS = 12, HOOK_ARM = 2;
/** Share of the dead clever enough for tactics on a given night. */
export const cunning = (w) => clamp(0.1 + (w - 1) * 0.06, 0, 0.85);

export const go = (z, st, dur = 0) => { z.st = st; z.t = 0; z.dur = dur; z.did = false; };
const ang = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
const flatD = (a, b) => hyp(b.x - a.x, b.z - a.z);
const sees = (sim, z, p, up = 1.2) => sim.build.clear(z.x, z.y + (z.low ? 0.7 : up), z.z, p.x, p.y + 1.2, p.z);
const rest = (sim, z, dt) => { if (z.t >= z.dur) go(z, ST.move); sim.fall(z, dt); };
const reach = (z, K) => (z.low && !K.crawl ? 1.35 : K.reach) * z.scale - ((z.lost & ARMS) === ARMS ? 0.3 : 0);
const bite = (z) => ((z.lost & ARMS) === ARMS ? 0.65 : z.lost & ARMS ? 0.8 : 1);
/** Kinds with a trade of their own do not wait about with the pack. */
const plain = (K) => !K.heavy && !K.hook && !K.magic && !K.bursts && !K.ranged && !K.leap;

/** Whom to hunt: near, hurt, busy or alone, and not already mobbed. */
function prey(sim, z) {
  let p = sim.players.get(z.aim);
  if (p && (p.gone || p.state === 'dead')) p = null;
  if (p && sim.t < z.aimAt) return p;
  z.aimAt = sim.t + 0.7 + sim.rnd() * 0.5;
  let best = null, bs = 1e9;
  for (const q of sim.players.values()) {
    if (q.gone || q.state === 'dead') continue;
    let s = hyp(q.x - z.x, (q.y - z.y) * 1.3, q.z - z.z) + (q.state === 'down' ? 6 : 0) - (q.id === z.aim ? 1.5 : 0);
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
    if (Math.abs(wrap(Math.atan2(dx, dz) - p.yaw)) * d < 0.8) return true;
  }
  return false;
}

/** Everyone who was waiting comes at once. */
export function rally(sim, z, r) {
  for (const q of sim.zs.values()) {
    if (q.lap !== undefined || flatD(q, z) > r) continue;
    q.rage = sim.t + 6;
    q.held = -1;
    q.way = null;
    if (q.st === ST.prowl) go(q, ST.move);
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

/** Move while keeping the eyes on somebody. */
function strafe(sim, z, p, tx, tz, sp, dt) {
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
  if (z.hp <= 0 || z.lap !== undefined || z.st === ST.gone || (z.st === ST.rise && !always) || (z.st === ST.swell && !always)) return;
  if (z.hold || z.fly) letGo(sim, z, true);
  go(z, z.low && st === ST.down ? ST.stagger : st, dur);
}

/** Still holding? Anything that would loosen a grip does. */
function grip(sim, z, p) {
  if (p && p.state === 'alive' && !p.gone && !(z.lost & HOOK_ARM) && z.gripHp - z.hp < z.max * 0.3 && (p.fight ?? 0) < 7) return true;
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
      sim.hurt(p, K.dmg * 0.5 * R.dmgScale(sim.wave), z, 'hook');
      return;
    }
    if (h.l > K.hook + 2.5 || y < groundY(x, q)) return back();
  }
}

/** Reappear somewhere less dangerous. */
function blinkAway(sim, z, p) {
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
      const n = K.dmg * R.dmgScale(sim.wave) * bite(z);
      if (wall) { if (z.wall && sim.build.byId.get(z.wall.id)) sim.hitPiece(z.wall, n * (K.struct ?? 1) * 1.5, z); } else if (p) {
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
      sim.lob('spit', o, [p.x + p.vx * T + Math.cos(a) * r, p.y + 0.9, p.z + p.vz * T + Math.sin(a) * r], z, K.dmg * R.dmgScale(sim.wave));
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
        sim.hurt(p, K.dmg * 1.6 * R.dmgScale(sim.wave), z, 'maul');
        sim.emit({ e: 'knock', v: [Math.sin(a) * 5, 2.2, Math.cos(a) * 5] }, p.id);
      });
      break;
    }
    if (u < 1 || z.hp <= 0) return;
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
    if ((z.gnaw -= dt) <= 0) { z.gnaw = 0.85; sim.hurt(p, K.dmg * 0.55 * R.dmgScale(sim.wave), z, 'choke'); }
    if (z.t >= z.dur || flatD(z, p) > 3.2) letGo(sim, z);
  },

  // ------------------------------------------------------------------ hexer
  [ST.bolt](sim, z, dt, K) {
    const p = prey(sim, z);
    if (p) z.yaw = turn(z.yaw, ang(z, p), dt * 5);
    if (!z.did && z.t >= z.dur * 0.55 && p) {
      z.did = true;
      sim.orb('orb', [z.x + Math.sin(z.yaw) * 0.7, z.y + 1.55 * z.scale, z.z + Math.cos(z.yaw) * 0.7], p, z, K.dmg * R.dmgScale(sim.wave));
    }
    if (z.t >= z.dur) { go(z, ST.move); z.cd = K.cd * (0.8 + sim.rnd() * 0.6); }
    sim.fall(z, dt);
  },
  [ST.raise](sim, z, dt) {
    if (!z.did && z.t >= z.dur * 0.5) {
      z.did = true;
      z.raised++;
      const p = prey(sim, z), at = [];
      // one door behind you, one beside the caster
      for (let i = 0; i < 14 && at.length < (sim.wave < 11 ? 1 : 2) && p; i++) {
        const back = at.length === 0, c = back ? p : z, a = back ? p.yaw + Math.PI + (sim.rnd() - 0.5) * 2 : sim.rnd() * 6.283, r = back ? 7.5 + sim.rnd() * 3 : 3 + sim.rnd() * 2, x = c.x + Math.sin(a) * r, y = c.z + Math.cos(a) * r, n = sim.nav.id(x, 0, y);
        if (n >= 0 && sim.nav.cost[n] && groundY(x, y) > 0.3 && !sim.build.blocked(x, y, groundY(x, y))) at.push([x, y]);
      }
      const l = sim.wave >= 12 ? ['runner', 'fisher', 'walker'] : ['walker', 'crawler', 'runner'];
      for (const [x, y] of at) portal(sim, x, y, [l[(sim.rnd() * 3) | 0], 'walker'], 'crimson');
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
      sim.area((q) => q === p && flatD(at, p) < 1.7, K.dmg * 1.1 * R.dmgScale(sim.wave), z, 10, 4, 'hit');
    }
    if (z.hp <= 0) return;
    const w = z.wall;
    z.wall = null;
    if (w && sim.build.byId.get(w.id)) { sim.hitPiece(w, 420 * R.dmgScale(sim.wave), z); sim.emit({ e: 'fx', k: 'crash', x: w.cx, y: w.cy + 1, z: w.cz, r: 1.6 }, null); go(z, ST.stagger, 0.9); } else if (hyp(z.x - ox, z.z - oz) < V * dt * 0.2) go(z, ST.stagger, 0.8);
    else if (z.t >= z.dur) { go(z, ST.move); z.cd = 0.8; }
  },

  // ------------------------------------------------------------ the pack waits
  [ST.prowl](sim, z, dt) {
    const p = prey(sim, z);
    if (!p) return go(z, ST.idle);
    const a = Math.atan2(z.x - p.x, z.z - p.z) + z.orbit * 0.35, d = flatD(z, p);
    strafe(sim, z, p, p.x + Math.sin(a) * 13.5, p.z + Math.cos(a) * 13.5, Math.min(1.7, z.spd * 1.1), dt);
    if ((z.think -= dt) > 0) return;
    z.think = 0.4;
    let n = 1;
    for (const q of sim.zs.values()) if (q !== z && q.st === ST.prowl && flatD(q, z) < 16) n++;
    if (n >= Math.min(6, 3 + Math.floor(sim.wave / 8))) go(z, ST.howl, 1.4);
    else if (sim.t > z.held || d < 7.5 || (z.eyed = sighted(sim, z) ? (z.eyed ?? 0) + 0.4 : 0) > 1.4) { z.held = -1; z.rage = sim.t + 5; go(z, ST.move); }
  },
};

// ------------------------------------------------------------ tricks of a trade --
/** Fight from where the bullets are thinner. */
function hang(sim, z, p, flat, dt, K) {
  if (z.low || flat > (K.ranged ?? K.magic) * 0.85 || !sees(sim, z, p)) return false;
  const a = Math.atan2(z.x - p.x, z.z - p.z), away = flat < K.keep, b = a + z.orbit * (away ? 0.35 : 0.5), r = away ? K.keep + 2.5 : Math.max(K.keep, flat);
  z.st = ST.move;
  strafe(sim, z, p, p.x + Math.sin(b) * r, p.z + Math.cos(b) * r, z.spd * (away ? 1.25 : 0.8), dt);
  return true;
}

const SPECIAL = {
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
      if (t > z.raiseAt && z.raised < (sim.wave < 11 ? 1 : 3) && sim.zs.size < R.MAX_ALIVE - 5) { z.raiseAt = t + 15 + sim.rnd() * 6; go(z, ST.raise, 1.9); return true; }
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
/** Every quarter second: where to, and is there something cleverer to do? */
function decide(sim, z, p, flat, dy, K) {
  const t = sim.t, smart = z.smart;
  z.dirOk = flat < (K.fours ? 11 : 6.5) && Math.abs(dy) < 1.1 && sim.build.clear(z.x, z.y + 0.7, z.z, p.x, p.y + 0.7, p.z);
  z.off = null;
  // a steady aim is an invitation to be somewhere else
  const nimble = z.low ? 0 : K.dodge ?? (smart && sim.wave >= 4 && !K.heavy && !K.bursts ? 0.3 : 0);
  if (nimble && t > z.dodgeAt) {
    z.eyed = sighted(sim, z) ? (z.eyed ?? 0) + 0.28 : 0;
    if (z.eyed > 0.5) {
      z.eyed = 0;
      z.dodgeAt = t + 2.2 + sim.rnd() * 2.8;
      if (sim.rnd() < nimble) { z.dodge = sim.rnd() < 0.5 ? -1 : 1; go(z, ST.dodge, 0.42); return; }
    }
  }
  if (smart) for (const q of sim.projs) if (q.by && q.kind === 'grenade' && q.t > 0.35 && hyp(q.x - z.x, q.z - z.z) < 4.8) { z.scare = t + 1.1; z.from = [q.x, q.z]; }
  if (z.scare > t) { z.tx = z.x + (z.x - z.from[0]) * 3; z.tz = z.z + (z.z - z.from[1]) * 3; z.dirOk = false; z.wall = null; return; }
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
    if (smart && !K.heavy && !z.low) {
      if (!z.went && flat < 28 && flat > 14) { z.went = true; if (sim.rnd() < 0.6) longWay(sim, z, p); if (z.way) { z.tx = z.way[0]; z.tz = z.way[1]; z.wall = null; return; } }
      if (!z.held && sim.wave >= 3 && flat < 17 && flat > 10.5 && plain(K) && !(z.rage > t)) { z.held = t + 3 + sim.rnd() * 2.5; z.think = 0.4; go(z, ST.prowl); return; }
    }
    if (!sim.steer(z)) { // no way on: tear at whatever holds the survivor up
      z.wall = sim.pieceNear(z, 2.4);
      z.tx = p.x + z.side * 2;
      z.tz = p.z - z.side * 2;
    }
  }
  if (z.wit < 0.8) for (const q of sim.pools) if (q.kind === 'fire') skirt(z, q.x, q.z, q.r + z.r + 0.4);
}

/** Over a barricade or through a window, if there is room on the far side. */
function climb(sim, z, w, K) {
  if (!K.vault || z.low || (z.lost & ARMS) === ARMS || (w.t !== 'window' && w.t !== 'barricade') || Math.abs(w.cy - z.y) > 0.7) return false;
  const o = z.r + 0.55, x = w.d === 1 ? w.cx + (z.x < w.cx ? o : -o) : clamp(z.x, w.cx - 0.7, w.cx + 0.7), q = w.d === 0 ? w.cz + (z.z < w.cz ? o : -o) : clamp(z.z, w.cz - 0.7, w.cz + 0.7);
  const y = sim.build.surface(x, q, z.y + 0.3, 0.75);
  if (Math.abs(y - z.y) > 1.2 || sim.build.blocked(x, q, y)) return false;
  z.over = [z.x, z.y, z.z, x, y, q, w.t === 'window' ? 0.95 : 0.8];
  z.yaw = Math.atan2(x - z.x, q - z.z);
  go(z, ST.vault, w.t === 'window' ? 1.05 : 0.7);
  return true;
}

function roam(sim, z, dt, K) {
  const p = prey(sim, z);
  if (!p) { z.st = ST.idle; return; }
  const flat = flatD(z, p), dy = p.y - z.y, dist = hyp(flat, dy * 1.3), R0 = reach(z, K), fled = z.flee > sim.t;
  if (z.cd <= 0 && !fled && flat < R0 + 0.1 && Math.abs(dy) < 1.5 && !K.bursts && sees(sim, z, p)) { sim.strike(z, 'player', ang(z, p), K.heavy ? 1.5 : K.run ? 0.72 : 0.95); return; }
  if (SPECIAL[z.kind]?.(sim, z, p, flat, dy, dt, K)) return;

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
        if (K.bursts && z.cd <= 0) { go(z, ST.swell, 1.05); return; }
        if (z.cd <= 0) sim.strike(z, 'wall', Math.atan2(nx - z.x, nz - z.z), K.heavy ? 1.5 : 0.95);
        else z.st = ST.idle;
        sim.fall(z, dt);
        return;
      }
    }
  }

  z.st = ST.move;
  if (z.dirOk) {
    const k = z.off ? 0 : z.smart && flat > 2.5 ? 0.35 : 0; // cut you off rather than follow
    z.tx = p.x + (z.off ? z.off[0] : p.vx * k);
    z.tz = p.z + (z.off ? z.off[1] : p.vz * k);
  }
  let sp = z.spd * (z.rage > sim.t ? 1.3 : 1);
  if (z.low && !K.crawl) sp = Math.min(sp * 0.5, K.run ? 1.9 : 1.15) * ((z.lost & LEGS) === LEGS ? 0.65 : 1);
  // out of sight they hurry, so nights do not drag
  if (dist > 26 && (!K.run || z.low)) sp *= lerp(1, 2.5, clamp((dist - 26) / 12, 0, 1));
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
    sim.damage(z, 26 * dt * R.hpScale(sim.wave) ** 0.5, z.burnBy, 'fire');
    if (z.hp <= 0) return;
  }
  if (z.kick) { // thrown back by a blast or a heavy round
    sim.shove(z, z.kick[0] * dt, z.kick[1] * dt);
    const k = Math.max(0, 1 - 7 * dt);
    z.kick[0] *= k; z.kick[1] *= k;
    if (hyp(...z.kick) < 0.3) z.kick = null;
  }
  const act = DOING[z.st];
  if (act) act(sim, z, dt, K);
  else roam(sim, z, dt, K);
}
