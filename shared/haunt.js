/**
 * The towers. A storey sleeps until somebody sets foot on it. Once nothing moves there any
 * more the shutter to the next one goes up, and everybody inside is paid. Behind the last
 * shutter waits the one the others are afraid of. On some storeys there is a room the dead
 * cannot enter: a lamp, a box, a lift, and the camp is saved. While all the living are
 * inside by day the sun stands still. After some nights the dead move back in.
 */
import { FRONT, SITES, TOWERS_OLD, cellAt, farFrom, gateOf, safeAt, siteAt, storeyOf, within } from './ruins.js';
import { ST, absent } from './states.js';
import * as R from './rules.js';
import { leave, places, waits } from './story.js';

const hyp = Math.hypot, f2 = (n) => +n.toFixed(2);
/** What a camp remembers of a tower. n: storeys cleared; t: how often it was beaten; w: on which day last; s: highest safe room seen. */
export const UNTOUCHED = () => Object.fromEntries(TOWERS_OLD.map((s) => [s.id, { n: 0, t: 0, w: 0, s: 0 }]));
/** What goes on in there at the moment. live: the storey that is awake; n of all: how many still move; away: seconds since the last of the living left. */
export const DENS = () => Object.fromEntries(TOWERS_OLD.map((s) => [s.id, { live: -1, n: 0, all: 0, team: 1, killAt: 0, away: 0, told: -2 }]));
/** Nights until they are back. */
export const REFILL = 4;
/** Everybody's things, in the box of every safe room alike. */
export const BOX = -1;
/** How high above the floor the ones on the ceiling hang. */
export const CLING = 2.74;

/** The tower somebody is in, its roof included. */
export function towerOf(p) { const s = siteAt(p.x, p.z); return s?.kind === 'tower' && p.y > s.y - 1.2 ? s : null; }

/** Set the shutters the way a camp left them. */
export function shutters(build, H) {
  for (const s of TOWERS_OLD) {
    for (let L = 0; L < s.n; L++) build.gate(gateOf(s, L), L < (H[s.id]?.n ?? 0));
    if (s.after) build.gate(gateOf(s, FRONT), (H[s.after]?.t ?? 0) > 0);
  }
}
export const locked = (H, s) => !!s.after && !(H[s.after]?.t > 0);

/** Where a lift stops, from the lobby up. */
export function stops(H, s) {
  const h = H[s.id], l = [0];
  for (const L of s.safe) if (L <= h.s) l.push(L);
  if (h.n >= s.n) l.push(s.top);
  return l;
}
/** The stop after this one; from the last one it goes back to the street. */
export const nextStop = (H, s, L) => { const l = stops(H, s); return l.find((k) => k > L) ?? (L > 0 ? 0 : -1); };

/** What everybody inside is paid for a storey: money, and parts for a gun. */
export function wages(s, L, w) {
  const top = L === s.n - 1;
  return [Math.round((95 + 17 * L) * (s.after ? 1.3 : 1) * R.payScale(w) * (top ? 3.5 : 1) / 5) * 5, top ? (s.after ? 8 : 5) : L % 2 ? 2 : 1];
}

// ---------------------------------------------------------------- who lives there --
// kind, from which grade on, how many of a dozen
const TENANTS = [['walker', 0, 6], ['crawler', 0, 2], ['fisher', 1, 3], ['runner', 2, 2.4], ['spitter', 3, 1.2], ['bloater', 3, 1], ['stalker', 4, 1.6], ['grappler', 6, 1], ['bulwark', 7, 1.2], ['wailer', 6, 0.8]];
/** How bad a storey is: higher up, later in the game, and in the hotel. */
export const grade = (sim, s, L) => L + (s.after ? 4 : 0) + Math.floor((sim.wave - 1) / 4) + sim.haunt[s.id].t;
/** Which kinds one has to expect on a storey. */
export const guests = (sim, s, L) => TENANTS.filter(([, from]) => from <= grade(sim, s, L)).map(([k]) => k);
export const tenants = (s, L, people, t = 0) => Math.min(22, Math.round((s.after ? 5.5 + L * 0.55 : 5 + L * 0.9) * (1 + 0.5 * (people - 1)) * (1 + 0.12 * t)));

const inTower = (sim, s) => [...sim.players.values()].filter((p) => !p.gone && towerOf(p) === s);
export const dead = (sim, s, L) => { const l = []; for (const z of sim.zs.values()) if (z.den === s.i && z.floor === L) l.push(z); return l; };

/** Room for a body in a cell, or null. */
function place(sim, s, L, c, r) {
  const q = s.lv[L], [x, y, z] = cellAt(s, L, c % q.w, (c / q.w) | 0);
  for (let i = 0; i < 9; i++) {
    const a = x + (sim.rnd() - 0.5) * 2, b = z + (sim.rnd() - 0.5) * 2;
    if (!sim.build.blocked(a, b, y, r)) return [a, y, b];
  }
  return null;
}
/** Cells of a storey where nobody stands yet, away from the stairs one comes up by and from everybody. */
export function cells(sim, s, L, away = 6.5) {
  const q = s.lv[L], people = [...sim.players.values()].filter((p) => !p.gone && Math.abs(p.y - (s.y + L * 3)) < 2.5);
  return q.walk.filter((c) => {
    const [x, , z] = cellAt(s, L, c % q.w, (c / q.w) | 0);
    return q.from.every(([a, b]) => { const f = cellAt(s, L, a, b); return hyp(f[0] - x, f[2] - z) > away; }) && people.every((p) => hyp(p.x - x, p.z - z) > away - 1);
  });
}

export function settle(sim, s, L, kind, c, how = '') {
  const K = R.ZOMBIES[kind], q = s.lv[L], cx = c % q.w, cz = (c / q.w) | 0, at = how === 'nest' || how === 'cling' ? cellAt(s, L, cx, cz) : place(sim, s, L, c, K.r);
  if (!at) return null;
  const o = how === 'nest' ? sim.build.old('C', L, s.x + cx, s.z + cz) : null, y = at[1] + (how === 'cling' ? CLING : 0);
  if (o?.boxes[0]) { at[0] = o.boxes[0].x + Math.sin(o.yaw) * 0.25; at[2] = o.boxes[0].z + Math.cos(o.yaw) * 0.25; } // along the bed, head toward the room
  const z = sim.spawn(kind, at[0], at[2], false, { y, den: s.i, floor: L, guard: { x: at[0], z: at[2] }, awake: false, went: true, held: -1, st: how ? ST[how] : !K.crawl && !K.heavy && !K.still && sim.rnd() < 0.3 ? ST.feign : ST.doze, dur: 1e9 });
  z.yaw = o ? o.yaw : sim.rnd() * 6.28 - 3.14;
  z.think = sim.rnd() * 0.3;
  return z;
}

/** Fill a storey. */
function wake(sim, s, L, people) {
  const d = sim.den[s.id], q = s.lv[L], g = grade(sim, s, L), top = L === s.n - 1, l = cells(sim, s, L), rnd = sim.rnd, t = sim.haunt[s.id].t;
  const pick = () => l.length ? l[(rnd() * l.length) | 0] : q.walk[(rnd() * q.walk.length) | 0];
  Object.assign(d, { live: L, team: people, killAt: sim.t, told: -2 });
  let n = tenants(s, L, people, t);
  if (top) { // the one they are afraid of, in the middle of the largest room, and a few of its own
    const mid = q.walk.map((c) => [c, hyp((c % q.w) - (q.w - 1) / 2, ((c / q.w) | 0) - (q.d - 1) / 2)]).sort((a, b) => a[1] - b[1])[0][0];
    const z = settle(sim, s, L, s.boss, mid, 'doze');
    if (z) z.hp = z.max = Math.round(z.max * R.bossScale(people) * (1 + 0.35 * t));
    n = Math.round(n * 0.5);
  }
  // some do not stand about: they lie under a bed, or hang from the ceiling
  const beds = q.things.filter((o) => o.k === 'bed' && q.walk.includes(o.z * q.w + o.x)).map((o) => o.z * q.w + o.x), dark = l.filter((c) => !q.things.some((o) => o.z * q.w + o.x === c && o.b && o.b[4] > 1.2));
  const pool = TENANTS.filter(([, from]) => from <= g), sum = pool.reduce((a, o) => a + o[2], 0);
  let hide = g < 1 ? 0 : Math.max(1, Math.round(n * Math.min(0.42, 0.16 + g * 0.03))), statue = g >= 3 && rnd() < 0.5 ? 1 : 0;
  for (let i = 0; i < n; i++) {
    let r = rnd() * sum, kind = 'walker';
    for (const [k, , c] of pool) if ((r -= c) <= 0) { kind = k; break; }
    if (hide > 0) {
      hide--;
      const bed = beds.length && rnd() < 0.55, from = bed ? beds : dark;
      if (from.length) { settle(sim, s, L, bed ? 'walker' : g > 4 && rnd() < 0.4 ? 'stalker' : 'walker', from.splice((rnd() * from.length) | 0, 1)[0], bed ? 'nest' : 'cling'); continue; }
    }
    if (statue) { statue = 0; kind = 'still'; }
    settle(sim, s, L, kind, pick());
  }
  d.all = dead(sim, s, L).length;
  tell(sim, s, d);
}

/** How many are left. Everybody hears when it changes. */
export function tell(sim, s, d) {
  const n = dead(sim, s, d.live).length;
  if (n < d.n) d.killAt = sim.t;
  if (n === d.n && d.told === d.live) return n;
  d.n = n;
  d.told = d.live;
  sim.emit({ e: 'den', i: s.i, L: d.live, n, of: d.all }, null);
  return n;
}

/** The last of them fell. */
function clear(sim, s, L) {
  const h = sim.haunt[s.id], d = sim.den[s.id], top = L === s.n - 1, w = sim.wave, inside = inTower(sim, s), [pay, parts] = wages(s, L, w);
  h.n = L + 1;
  d.live = -1;
  sim.build.gate(gateOf(s, L), true);
  sim.navT.fill(0);
  if (top) { h.t++; h.w = w; for (const o of TOWERS_OLD) if (o.after === s.id) sim.build.gate(gateOf(o, FRONT), true); }
  const friend = inside.find((p) => p.state === 'alive');
  for (const p of inside) {
    if (p.state !== 'alive' && friend) sim.revive(p, friend);
    sim.pay(p, pay, 'storey');
    sim.salvage(p, parts);
    sim.refill(p, top ? 1 : 0.35);
    if (top && p.guns[p.cur] < R.MAX_LEVEL) p.guns[p.cur]++;
    sim.sendInv(p);
  }
  // something they had kept to themselves: at the foot of the stairs one came up by, or on the roof
  const q = s.lv[top ? s.top : L], c = top ? q.box : cellAt(s, L, ...q.from[0]).filter((_, i) => i !== 1);
  if (c) {
    const o = { id: (sim.cid = (sim.cid ?? 0) + 1), x: f2(c[0]), y: f2(s.y + (top ? s.top : L) * 3), z: f2(c[1]), at: 'den', r: f2(sim.rnd() * 6.28), ...(top ? { rich: 1 } : null) };
    sim.caches.set(o.id, o);
    sim.emit({ e: 'caches', l: [...sim.caches.values()] }, null);
  }
  sim.emit({ e: 'floor', i: s.i, L, n: h.n, t: h.t, pay, parts, by: inside.map((p) => p.id) }, null);
  if (top) leave(sim);
}

/** Everybody has gone: what is left of the storey goes back to sleep. */
export function empty(sim, s) {
  for (const z of [...sim.zs.values()]) if (z.den === s.i) { sim.zs.delete(z.id); sim.emit({ e: 'left', id: z.id }, null); }
  sim.den[s.id].live = -1;
}

/** Each morning: after some nights a beaten tower fills again. */
export function moveIn(sim) {
  for (const s of TOWERS_OLD) {
    const h = sim.haunt[s.id];
    if (h.n < s.n || sim.wave - h.w < REFILL || inTower(sim, s).length || waits(sim, s.id)) continue;
    h.n = 0;
    for (let L = 0; L < s.n; L++) sim.build.gate(gateOf(s, L), false);
    sim.emit({ e: 'floor', i: s.i, L: -1, n: 0, t: h.t }, null);
  }
}

/** Four times a second. */
export function haunt(sim, dt) {
  if ((sim.hauntT = (sim.hauntT ?? 0) - dt) > 0) return;
  sim.hauntT = 0.25;
  let all = 0, inn = 0;
  for (const p of sim.players.values()) {
    if (p.gone) continue;
    p.in = within(p.x, p.y, p.z);
    p.tower = towerOf(p)?.i ?? 0;
    p.yard = p.tower || (TOWERS_OLD.find((s) => farFrom(s, p.x, p.z) < 9)?.i ?? 0);
    if (absent(p)) continue;
    all++;
    if (p.tower) inn++;
    const s = p.tower && SITES[p.tower - 1], was = p.haven;
    p.haven = s && p.state === 'alive' && safeAt(p.x, p.y, p.z) ? s.i * 16 + storeyOf(s, p.y) : 0;
    if (!p.haven) continue;
    if (sim.t - p.hurtAt > 2 && p.hp < R.maxHp(p)) p.hp = Math.min(R.maxHp(p), p.hp + 1.4);
    const L = p.haven & 15, h = sim.haunt[s.id];
    if (L > h.s) { h.s = L; sim.emit({ e: 'haven', i: s.i, L, s: h.s, by: p.id }, null); }
    if (!was && sim.phase === 'day' && !(sim.t - (sim.keptAt ?? -99) < 20)) { // nothing found up to here is lost any more
      sim.keptAt = sim.t;
      sim.saved = sim.save();
      sim.emit({ e: 'saved', at: s.i * 16 + L }, null);
    }
  }
  sim.indoors = all > 0 && inn === all;
  sim.build.hold(sim.living().filter((p) => p.tower).map((p) => [p.x, p.y, p.z, p.vx, p.vz]));
  places(sim);
  for (const s of TOWERS_OLD) {
    const h = sim.haunt[s.id], d = sim.den[s.id], people = inTower(sim, s), nigh = people.length || [...sim.players.values()].some((p) => !p.gone && p.yard === s.i);
    d.away = nigh ? 0 : d.away + 0.25;
    if (!nigh) { if (d.live >= 0 && d.away > 25) empty(sim, s); continue; }
    if (h.n >= s.n || sim.phase === 'over' || locked(sim.haunt, s)) continue;
    const up = people.filter((p) => p.state === 'alive');
    if (d.live !== h.n) {
      // the ground floor stirs before anybody has a hand on the door
      if (up.some((p) => p.in && (p.in & 15) === h.n) || (h.n === 0 && nigh)) wake(sim, s, h.n, Math.max(1, up.length || sim.living().filter((p) => p.yard === s.i).length));
      continue;
    }
    if (!tell(sim, s, d)) { clear(sim, s, h.n); continue; }
    if (up.length > d.team && d.n > 1) { // more of you, more of them
      const more = tenants(s, h.n, up.length, h.t) - tenants(s, h.n, d.team, h.t), l = cells(sim, s, h.n, 7.5);
      d.team = up.length;
      for (let i = 0; i < more && l.length; i++) settle(sim, s, h.n, i % 3 ? 'walker' : grade(sim, s, h.n) > 1 ? 'runner' : 'fisher', l.splice((sim.rnd() * l.length) | 0, 1)[0]);
      d.all = dead(sim, s, h.n).length;
      d.told = -2;
    }
    // nobody should have to look behind every door for the last one: first they come, then they are there
    const p = d.n <= 3 && up.find((q) => (q.in & 15) === h.n);
    if (!p || sim.t - d.killAt < 26) continue;
    for (const z of dead(sim, s, h.n)) sim.rouse(z, 0);
    if (sim.t - d.killAt < 70) continue;
    d.killAt = sim.t - 26;
    for (const z of dead(sim, s, h.n)) { const at = hyp(z.x - p.x, z.z - p.z) > 9 && lair(sim, z.floor * 3 + s.y, p, 6, 13); if (at) { [z.x, z.y, z.z] = at; z.nook = z.wall = z.way = null; z.st = ST.move; z.t = 0; } }
  }
}

/** Somewhere on the storey of a survivor that nobody can see from where they stand, or null. */
export function lair(sim, y, p, near = 5, far = 13) {
  const s = siteAt(p.x, p.z);
  if (!s) return null;
  const L = storeyOf(s, y), q = s.lv[L], l = q.walk.slice();
  for (let i = 0; i < 14 && l.length; i++) {
    const at = place(sim, s, L, l.splice((sim.rnd() * l.length) | 0, 1)[0], 0.4), d = at && hyp(at[0] - p.x, at[2] - p.z);
    if (at && d > near && d < far && sim.living().every((o) => Math.abs(o.y - at[1]) > 2 || !sim.build.clear(o.x, o.y + 1.5, o.z, at[0], at[1] + 1.2, at[2]))) return at;
  }
  return null;
}

/** On the storey of a survivor, or next to it, where something can come out of the ceiling. For nights spent in a tower. */
export function crevice(sim, p) {
  const s = p.tower && SITES[p.tower - 1];
  if (!s) return null;
  const h = sim.haunt[s.id], L0 = storeyOf(s, p.y), L = Math.max(0, Math.min(s.n - 1, h.n, L0 + ((sim.rnd() * 3) | 0) - 1)), l = cells(sim, s, L, 7);
  for (let i = 0; i < 6 && l.length; i++) {
    const at = place(sim, s, L, l.splice((sim.rnd() * l.length) | 0, 1)[0], 0.4);
    if (at && sim.living().every((q) => Math.abs(q.y - at[1]) > 2 || hyp(q.x - at[0], q.z - at[2]) > 7)) return { x: at[0], y: at[1], z: at[2] };
  }
  return null;
}
/** Out of the ceiling, close to somebody who thought a tower would keep them safe. */
export function descend(sim, p, kind) {
  const at = crevice(sim, p);
  if (!at) return null;
  const z = sim.spawn(kind, at.x, at.z, false, { y: at.y + CLING, base: at.y, st: ST.drop, dur: 2, rage: sim.t + 6 });
  sim.emit({ e: 'fx', k: 'hatch', x: f2(at.x), y: f2(at.y + 2.8), z: f2(at.z) }, null);
  return z;
}

/** Every lamp on a storey dies for a while. */
export function lightsOut(sim, z, len = 9) {
  const s = SITES[z.den - 1];
  if (!s) return;
  sim.den[s.id].dark = sim.t + len;
  sim.emit({ e: 'dark', i: s.i, L: z.floor, t: len }, null);
}

/** The box of a safe room, if one is within reach. */
export function boxHere(sim, p) {
  const s = p.haven && SITES[(p.haven >> 4) - 1], b = s && s.lv[p.haven & 15].box;
  return b ? { id: BOX, t: 'chest', store: sim.box, cx: b[0], cy: s.y + (p.haven & 15) * 3, cz: b[1] } : null;
}

/** Ride to another stop. Returns what is wrong, or ''. */
export function ride(sim, p, L) {
  const s = p.tower && SITES[p.tower - 1], from = s ? storeyOf(s, p.y) : 0, a = s?.lv[from].lift;
  if (!a || hyp(p.x - a[0], p.z - a[1]) > 2.4) return 'No lift here';
  if (!stops(sim.haunt, s).includes(L) || L === from) return 'The lift does not move';
  const b = s.lv[L].lift, r = p.id * 1.3;
  p.x = b[0] + Math.sin(r) * 0.5; p.z = b[1] + Math.cos(r) * 0.5; p.y = s.y + L * 3;
  p.tele = true;
  p.busy = null;
  p.in = within(p.x, p.y, p.z);
  sim.emit({ e: 'lift', id: p.id, i: s.i, from, L }, null);
  sim.emit({ e: 'warp', id: p.id, x: f2(p.x), y: f2(p.y), z: f2(p.z), yaw: p.yaw }, null);
  return '';
}

/** What a camp says about its towers, checked. */
export function goodHaunt(q) {
  const H = UNTOUCHED(), int = (v, a, b) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v | 0)) : a);
  for (const s of TOWERS_OLD) { const o = q && typeof q === 'object' && Object.hasOwn(q, s.id) ? q[s.id] : null; if (o && typeof o === 'object') H[s.id] = { n: int(o.n, 0, s.n), t: int(o.t, 0, 999), w: int(o.w, 0, 9999), s: int(o.s, 0, s.n) }; }
  if (!(H.hospital.t > 0)) H.hotel = UNTOUCHED().hotel;
  return H;
}
