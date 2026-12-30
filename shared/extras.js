/** What makes one night unlike the last: gifts at dawn, jobs, streaks, omens, doors and crates. */
import { groundY, slopeAt, MARKET, FIRE } from './island.js';
import { ST } from './states.js';
import * as R from './rules.js';

const hyp = Math.hypot, f2 = (n) => +n.toFixed(2);

/** Somewhere a body can stand, r0 to r1 from the fire (or from c) and not in anyone's face. */
export function spot(sim, r0, r1, away = 9, c = FIRE) {
  for (let i = 0; i < 50; i++) {
    const a = sim.rnd() * 6.283, r = r0 + sim.rnd() * (r1 - r0), x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r, y = groundY(x, z), n = sim.nav.id(x, -9, z);
    if (y < 0.6 || slopeAt(x, z) > 0.4 || n < 0 || sim.nav.cost[n] !== 10 || hyp(x - MARKET.x, z - MARKET.z) < 11 || sim.build.blocked(x, z, y)) continue;
    if ([...sim.players.values()].some((p) => hyp(p.x - x, p.z - z) < away)) continue;
    return { x, z };
  }
  return null;
}

// ------------------------------------------------------------ gifts at dawn --
export function offer(sim) {
  for (const p of sim.active()) {
    const l = Object.keys(R.PERKS).filter((k) => R.rank(p, k) < 2);
    p.offer = [];
    while (p.offer.length < 3 && l.length) p.offer.push(l.splice((sim.rnd() * l.length) | 0, 1)[0]);
    if (p.offer.length) sim.emit({ e: 'offer', l: p.offer }, p.id);
  }
}

export function pick(sim, p, k, auto = 0) {
  if (!p.offer?.includes(k)) return;
  p.offer = null;
  p.perks[k] = R.rank(p, k) + 1;
  sim.emit({ e: 'perk', id: p.id, k, n: p.perks[k], auto }, null);
  sim.sendInv(p);
}

// ------------------------------------------------------------ the night's job --
export function hire(sim) {
  const l = Object.keys(R.BOUNTIES), k = l[(sim.rnd() * l.length) | 0], need = Math.round(R.BOUNTIES[k][1](sim.wave) * (k === 'streak' ? 1 : 1 + 0.5 * (sim.active().length - 1)));
  sim.bounty = { k, need, n: 0, done: false, pay: R.bountyPay(sim.wave) };
  sim.emit({ e: 'bounty', ...sim.bounty }, null);
}

export function tally(sim, k, p, n = 1) {
  const b = sim.bounty;
  if (!b || b.done || b.k !== k || !p) return;
  const v = k === 'streak' ? Math.max(b.n, n) : b.n + n;
  if (v === b.n) return;
  b.n = Math.min(b.need, v);
  b.done = b.n >= b.need;
  sim.emit({ e: 'bounty', ...b }, null);
  if (b.done) for (const q of sim.active()) sim.pay(q, b.pay, 'bounty');
}

/** One more in a row. */
export function streak(sim, p) {
  const S = R.STREAK, s = p.streak;
  s.n = sim.t - s.at < S.gap ? s.n + 1 : 1;
  s.at = sim.t;
  tally(sim, 'streak', p, s.n);
  const i = S.at.indexOf(s.n);
  if (i < 0) return;
  sim.pay(p, S.pay[i], 'streak');
  sim.emit({ e: 'streak', id: p.id, i, n: s.n }, null);
}

// ------------------------------------------------------------- doors, crates --
/** Tear a door open and let them walk out of it. */
export function portal(sim, x, z, kinds, hue = 'crimson', yaw = null) {
  if (!kinds.length) return;
  const y = groundY(x, z), p = sim.nearest(x, y, z);
  yaw ??= p ? Math.atan2(p.x - x, p.z - z) : sim.rnd() * 6.283;
  const last = 0.9 + (kinds.length - 1) * 0.45;
  sim.emit({ e: 'fx', k: 'portal', x: f2(x), y: f2(y), z: f2(z), yaw: f2(yaw), c: hue, t: f2(last + 0.7) }, null);
  sim.calm = Math.max(sim.calm, sim.t + last + 0.4);
  kinds.forEach((k, i) => sim.after(0.9 + i * 0.45, () => {
    if (sim.phase !== 'night' || sim.zs.size >= R.MAX_ALIVE + 10) return;
    const o = sim.spawn(k, x + Math.sin(yaw) * 0.4, z + Math.cos(yaw) * 0.4, false);
    o.yaw = yaw;
    o.rage = sim.t + 5;
    sim.total++;
  }));
}

/**
 * Who comes when one of them calls: first those who are still on their way, and when nobody is,
 * others, but only so many in one night. Each of them is counted as it arrives.
 */
export function called(sim, n, other) {
  const l = [];
  while (l.length < n) {
    const k = sim.queue.pop();
    if (k) { sim.total--; l.push(k); } else if (sim.spare > 0) { sim.spare--; l.push(other()); } else break;
  }
  return l;
}

/** A crate under a parachute, somewhere you would rather not walk to. */
export function crate(sim) {
  if (sim.phase === 'over' || sim.phase === 'lobby') return;
  const at = spot(sim, 23, 48, 14, sim.heart());
  if (!at) return;
  const fall = 11, d = { id: 100000 + (sim.dropId = (sim.dropId ?? 0) + 1), k: 'crate', x: f2(at.x), y: f2(groundY(at.x, at.z)), z: f2(at.z), at: sim.t + fall, until: sim.t + 260 };
  sim.drops.set(d.id, d);
  sim.emit({ e: 'drop', d: { ...d, fall } }, null);
}

export function unpack(sim, p) {
  const cash = Math.round((80 + 40 * sim.wave) / 10) * 10, r = sim.rnd(), gun = p.cur;
  let item = r < 0.28 ? 'serum' : r < 0.46 ? 'medkit' : r < 0.64 ? 'armor' : r < 0.8 ? 'grenade' : 'up';
  if (item === 'up' && p.guns[gun] >= R.MAX_LEVEL) item = 'armor';
  if (item === 'up') p.guns[gun]++;
  else if (item === 'armor') p.armor = 100;
  else p.goods[item] = Math.min(R.GOODS[item].max, p.goods[item] + 2);
  sim.salvage(p, 2);
  for (const q of sim.active()) {
    sim.refill(q, 0.6);
    sim.pay(q, cash, 'crate');
    sim.sendInv(q);
  }
  sim.emit({ e: 'crate', by: p.id, item, gun }, null);
}

// ----------------------------------------------------------------- lightning --
/** Storm Caller: a headshot leaps on to the next ones. */
/** Lightning that goes on to the ones who stand nearest. */
export function leap(sim, z, p, n, dmg, reach) {
  const at = [[f2(z.x), f2(z.y + z.h * 0.7), f2(z.z)]], done = new Set([z]);
  for (let from = z; n-- > 0;) {
    let best = null, bd = reach;
    for (const q of sim.zs.values()) { if (done.has(q) || q.hp <= 0 || q.st === ST.gone || q.st === ST.under) continue; const d = hyp(q.x - from.x, q.z - from.z, q.y - from.y); if (d < bd) { bd = d; best = q; } }
    if (!best) break;
    done.add(best);
    at.push([f2(best.x), f2(best.y + best.h * 0.6), f2(best.z)]);
    sim.damage(best, dmg, p.id, 'storm', false, [best.x - from.x, best.z - from.z]);
    from = best;
    dmg *= 0.8;
  }
  if (at.length > 1) sim.emit({ e: 'fx', k: 'chain', l: at }, null);
}

export function chain(sim, z, p) {
  if (sim.t < p.zapAt) return;
  p.zapAt = sim.t + 0.4;
  const at = [[f2(z.x), f2(z.y + z.h * 0.8), f2(z.z)]], n = 1 + 2 * R.rank(p, 'storm');
  const l = [...sim.zs.values()].filter((q) => q !== z && q.hp > 0 && q.st !== ST.gone && hyp(q.x - z.x, q.z - z.z) < 7.5).sort((a, b) => hyp(a.x - z.x, a.z - z.z) - hyp(b.x - z.x, b.z - z.z)).slice(0, n);
  if (!l.length) return;
  for (const q of l) {
    at.push([f2(q.x), f2(q.y + q.h * 0.6), f2(q.z)]);
    sim.damage(q, 42 * R.hpScale(sim.tier) ** 0.8, p.id, 'storm', false, [q.x - z.x, q.z - z.z]);
  }
  sim.emit({ e: 'fx', k: 'chain', l: at }, null);
}
