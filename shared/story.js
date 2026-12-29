/**
 * The story. Tobias Wren kept the island's radio. When every ship he called for help was lost,
 * he took the radio apart, so that nobody else would come and die here, and hid its six pieces
 * in the old buildings. The frequency he had split among five friends, one number each, and
 * those five are the ones the sea sends every tenth night. Whoever holds the pieces and the
 * numbers and has fifty nights behind them, in whatever order, can call; and then has to be
 * alive when help comes down.
 */
import { SITES, siteBy, cellAt, farFrom } from './ruins.js';
import { PAD, DESK } from './roads.js';
import { groundY } from './island.js';
import { cells, dead, empty, settle, tell } from './haunt.js';
import { crowd } from './lore.js';
import { spawnBoss } from './boss.js';
import { stun, letGo } from './brain.js';
import { ST, absent } from './states.js';
import * as R from './rules.js';

const hyp = Math.hypot, f2 = (n) => +n.toFixed(2);

export const NIGHTS = 50;
export const FREQ = '12150'; // 121.50, one figure from each of the five
export const BOSSES = 5;
/** The pieces of the radio, and the buildings that have to be cleared for each. */
export const PARTS = [
  { k: 'battery', name: 'Battery', at: ['petrol'] },
  { k: 'phones', name: 'Headphones', at: ['house1', 'house2', 'house3', 'house4'] },
  { k: 'speaker', name: 'Loudspeaker', at: ['school'] },
  { k: 'aerial', name: 'Aerial', at: ['church'] },
  { k: 'sender', name: 'Transmitter', at: ['hospital'] },
  { k: 'receiver', name: 'Receiver', at: ['hotel'] },
];
export const partOf = (id) => PARTS.findIndex((P) => P.at.includes(id));
/** Seconds: from nightfall to the landing, and how long they wait. */
export const FLIGHT = { eta: 165, wait: 80, dusk: 15, near: 38 };

/** s: small places cleared; p: pieces found; b: numbers known; r: is the radio whole; h: the house cleared last; f: nights lost in a row; o: got away. */
export const STORY = () => ({ s: 0, p: 0, b: 0, r: 0, h: 0, f: 0, o: 0 });
export const bits = (n) => { let c = 0; for (; n; n &= n - 1) c++; return c; };
const SMALL = SITES.filter((s) => s.kind === 'place'), HOUSES = PARTS[1].at, EVERY = SMALL.reduce((a, s) => a | (1 << s.i), 0);
export const swept = (S, s) => !!(S.s & (1 << s.i));

/** What a camp says about its story, checked. */
export function goodStory(q, wave) {
  const S = STORY(), int = (v, a, b) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v | 0)) : a);
  if (q && typeof q === 'object') Object.assign(S, { s: int(q.s, 0, 65535) & EVERY, p: int(q.p, 0, 63), b: int(q.b, 0, BOSSES), r: q.r ? 1 : 0, h: int(q.h, 0, SITES.length), f: int(q.f, 0, LOST), o: int(q.o, 0, 99) });
  S.b = Math.max(S.b, Math.min(BOSSES, Math.floor((wave - 1) / 10))); // nobody gets past a tenth night without its boss
  if (S.p !== 63) S.r = 0;
  return S;
}

/** A camp starts on the story, or goes on with it. */
export function begin(sim, S) {
  sim.story = S;
  sim.build.pad = S ? PAD : null;
  if (S) for (const s of SMALL) sim.den[s.id] = { live: -1, n: 0, all: 0, team: 1, killAt: 0, away: 0, told: -2 };
}

/** What still keeps them from calling, or ''. */
export function missing(S, wave) {
  if (S.p !== 63) return `${bits(S.p)} of ${PARTS.length} pieces of the radio found`;
  if (S.b < BOSSES) return `${S.b} of ${BOSSES} numbers known`;
  if (wave <= NIGHTS) return `${wave - 1} of ${NIGHTS} nights survived`;
  return '';
}

/** Nights lost in a row that still count, and what is left of the next one after them. */
export const LOST = 8;
const eased = (S) => (S ? 1 - 0.08 * S.f : 1);
export const mercy = (sim) => eased(sim.story);
/**
 * How strong the dead are, and how many, counted in nights. In the story they grow slower once
 * the first boss is behind you, and a night that was lost comes back a little weaker: whoever
 * keeps trying gets to the end.
 */
export const strength = (w, S) => (S ? Math.max(1, (w > 10 ? 10 + (w - 10) * 0.36 : w) * eased(S)) : w);
export const tier = (sim) => strength(sim.wave, sim.story) * (sim.flight ? 0.75 : 1); // the last night has other ways to be terrible

const news = (sim) => sim.emit({ e: 'story', ...sim.story }, null);
/** What is found stays found, whatever the night brings. */
function kept(sim) {
  if (sim.phase === 'day') { sim.saved = sim.save(); sim.emit({ e: 'saved', by: 'story' }, null); return; }
  const { s, p, r, h } = sim.story;
  for (const o of [sim.saved, sim.eve]) if (o) o.story = { ...STORY(), ...o.story, s, p, r, h };
}

// -------------------------------------------------------- the small places --
// Who has stayed there. kind, and from which night on; until then a walker stands in for it.
const LEFT = {
  petrol: [['walker', 1], ['fisher', 1], ['walker', 1], ['bloater', 5], ['firebug', 10]],
  house1: [['walker', 1], ['crawler', 1], ['walker', 1], ['runner', 2], ['grappler', 7]],
  house2: [['crawler', 1], ['walker', 1], ['fisher', 1], ['runner', 2], ['stalker', 4]],
  house3: [['walker', 1], ['fisher', 1], ['runner', 2], ['stalker', 4], ['wailer', 6]],
  house4: [['walker', 1], ['walker', 1], ['crawler', 1], ['runner', 2], ['still', 6]],
  school: [['crawler', 1], ['walker', 1], ['runner', 2], ['walker', 1], ['crawler', 1], ['runner', 3], ['still', 6], ['still', 8], ['wailer', 5]],
  church: [['walker', 1], ['fisher', 1], ['walker', 1], ['walker', 1], ['fisher', 1], ['still', 6], ['wailer', 5], ['hexer', 9]],
};
const YARD = 17, NIGH = 22, FAR = 30;

/** They are in there before anybody can look through a window. */
function wake(sim, s, people) {
  const d = sim.den[s.id], q = s.lv[0], w = sim.wave, l = LEFT[s.id], rnd = sim.rnd, all = l.length + Math.min(5, Math.floor(w / 7));
  const free = () => { const c = cells(sim, s, 0, s.w * s.d > 12 ? 4.4 : 2.7); return c.length ? c : q.walk; };
  Object.assign(d, { live: 0, n: 0, team: people, killAt: sim.t, told: -2, away: 0 });
  const beds = q.things.filter((o) => o.k === 'bed' && q.walk.includes(o.z * q.w + o.x)).map((o) => o.z * q.w + o.x);
  for (let i = 0, n = Math.round(all * (1 + 0.5 * (people - 1))); i < n; i++) {
    const [k, from] = l[i % l.length], kind = w >= from ? k : 'walker', c = free();
    // in every house one lies under the bed
    if (!i && beds.length) { if (settle(sim, s, 0, 'walker', beds[0], 'nest')) continue; }
    const z = settle(sim, s, 0, kind, c[(rnd() * c.length) | 0]);
    if (z && i === l.length - 1) { z.hp = z.max = Math.round(z.max * 1.6); z.keeps = true; } // the one the place belongs to
  }
  d.all = dead(sim, s, 0).length;
  tell(sim, s, d);
}

export const fee = (w) => Math.round((150 * R.payScale(w)) / 5) * 5;

/** The last one in there fell. */
function sweep(sim, s) {
  const S = sim.story, pay = fee(sim.wave), by = [...sim.players.values()].filter((p) => !p.gone && farFrom(s, p.x, p.z) < FAR), friend = by.find((p) => p.state === 'alive');
  S.s |= 1 << s.i;
  if (HOUSES.includes(s.id)) S.h = s.i;
  sim.den[s.id].live = -1;
  for (const p of by) {
    if (p.state !== 'alive' && p.state !== 'aboard' && friend) sim.revive(p, friend);
    sim.pay(p, pay, 'swept');
    sim.salvage(p, 1);
    sim.refill(p, 0.3);
    sim.sendInv(p);
  }
  sim.emit({ e: 'swept', i: s.i, pay, by: by.map((p) => p.id) }, null);
  news(sim);
  leave(sim);
  // the other houses had something of their own to hide
  if (![...sim.caches.values()].some((c) => c.part !== undefined && c.i === s.i)) lay(sim, s, {});
  kept(sim);
}

/** Four times a second. */
export function places(sim) {
  const S = sim.story;
  if (!S || sim.phase === 'over') return;
  for (const s of SMALL) {
    if (S.s & (1 << s.i)) continue;
    const d = sim.den[s.id];
    let best = 1e9, n = 0;
    for (const p of sim.players.values()) {
      if (absent(p)) continue;
      const q = farFrom(s, p.x, p.z);
      if (q < best) best = q;
      if (q < YARD) { p.yard = p.yard || s.i; n++; }
    }
    d.away = best < FAR ? 0 : d.away + 0.25;
    if (d.live < 0) { if (best < (sim.phase === 'night' ? 9 : NIGH)) wake(sim, s, Math.max(1, n)); continue; }
    if (d.away > 25) { empty(sim, s); continue; }
    if (!tell(sim, s, d)) { sweep(sim, s); continue; }
    if (n > d.team && d.n > 1) { // more of you, more of them
      const c = cells(sim, s, 0, 4);
      for (let i = (n - d.team) * Math.round(LEFT[s.id].length * 0.5); i > 0 && c.length; i--) settle(sim, s, 0, i % 3 ? 'walker' : 'fisher', c.splice((sim.rnd() * c.length) | 0, 1)[0]);
      d.team = n;
      d.all = dead(sim, s, 0).length;
      d.told = -2;
    }
    // the last ones do not wait to be found
    if (d.n <= 2 && best < 6 && sim.t - d.killAt > 22) { d.killAt = sim.t; for (const z of dead(sim, s, 0)) sim.rouse(z, 0); }
  }
}

// -------------------------------------------------------------- the pieces --
/** Has everything been cleared that stood between them and this piece? */
export const freed = (sim, k) => PARTS[k].at.every((id) => (siteBy[id].kind === 'tower' ? sim.haunt[id].t > 0 : swept(sim.story, siteBy[id])));
/** A tower is not taken back while its piece still lies on the roof. */
export const waits = (sim, id) => { const k = sim.story ? partOf(id) : -1; return k >= 0 && !(sim.story.p & (1 << k)) && freed(sim, k); };

/** Where a building keeps what it gives up. */
function hoard(s) {
  const L = s.kind === 'tower' ? s.top : 0, q = s.lv[L], c = (L ? q.box : q.chests[0]) ?? cellAt(s, L, q.walk[0] % q.w, (q.walk[0] / q.w) | 0).filter((_, i) => i !== 1);
  return [f2(c[0]), f2(s.y + L * 3), f2(c[1])];
}
function lay(sim, s, more) {
  const [x, y, z] = hoard(s);
  let rich = more.rich;
  for (const c of [...sim.caches.values()]) if (hyp(c.x - x, c.z - z) < 1.1 && Math.abs(c.y - y) < 1.5) { sim.caches.delete(c.id); rich ||= c.rich; }
  const o = { id: (sim.cid = (sim.cid ?? 0) + 1), x, y, z, at: 'den', i: s.i, r: f2(sim.rnd() * 6.28), ...more, ...(rich ? { rich: 1 } : null) };
  sim.caches.set(o.id, o);
  sim.emit({ e: 'caches', l: [...sim.caches.values()] }, null);
}

/** Whatever has been earned and not yet picked up lies there again: every morning, and in a camp that was put away. */
export function leave(sim) {
  const S = sim.story;
  if (!S) return;
  PARTS.forEach((P, k) => {
    if (S.p & (1 << k) || !freed(sim, k) || [...sim.caches.values()].some((c) => c.part === k)) return;
    lay(sim, siteBy[k === 1 && S.h ? SITES[S.h - 1].id : P.at[P.at.length - 1]], { part: k });
  });
}

/** It lay in the chest. */
export function found(sim, p, k) {
  const S = sim.story;
  if (!S || !(PARTS[k] && !(S.p & (1 << k)))) return;
  S.p |= 1 << k;
  sim.emit({ e: 'part', k, by: p.id, n: bits(S.p) }, null);
  news(sim);
  kept(sim);
}

/** One of the five is dead, for good this time, and with him goes his number. */
export function numbered(sim, kind) {
  const S = sim.story;
  if (!S || S.b >= BOSSES || sim.flight || R.BOSS_ORDER[S.b] !== kind) return;
  S.b++;
  sim.emit({ e: 'digit', n: S.b, v: FREQ[S.b - 1], kind }, null);
  news(sim);
}

// ----------------------------------------------------------------- the call --
const at = (p, o, r) => hyp(p.x - o.x, p.z - o.z) < r && Math.abs(p.y - groundY(o.x, o.z)) < 2;

/** At the desk under the mast. Returns what is wrong, or ''. */
export function mast(sim, p) {
  const S = sim.story;
  if (!S) return 'Only the desk is left. The radio is gone';
  if (!at(p, DESK, 2.6)) return 'Too far away';
  if (sim.flight) return 'They are on their way';
  if (S.p !== 63) return missing(S, sim.wave);
  if (S.r) {
    const no = missing(S, sim.wave);
    if (no) return no;
    if (sim.phase !== 'day') return 'Nobody flies into this dark. Call by day';
  }
  p.busy = { k: S.r ? 'call' : 'mast', at: sim.t + (S.r ? 3 : 4.5), x: p.x, z: p.z };
  sim.emit({ e: 'desk', id: p.id, k: p.busy.k }, null);
  return '';
}

/** Six pieces, one radio. */
export function whole(sim, p) {
  const S = sim.story;
  if (!S || S.p !== 63 || S.r) return;
  S.r = 1;
  sim.emit({ e: 'whole', by: p.id }, null);
  news(sim);
  kept(sim);
}

/** Somebody hears them. And everything else on the island hears it too. */
export function call(sim, p) {
  const S = sim.story;
  if (!S || !S.r || sim.flight || sim.phase !== 'day' || missing(S, sim.wave)) return;
  sim.saved = sim.save();
  sim.emit({ e: 'saved', by: 'story' }, null);
  sim.flight = { s: 'coming', at: sim.t + FLIGHT.dusk + FLIGHT.eta, step: 0, shot: 0 };
  sim.omen = null;
  sim.emit({ e: 'flight', s: 'call', by: p.id, left: FLIGHT.dusk + FLIGHT.eta }, null);
  sim.setPhase('dusk', FLIGHT.dusk);
}

/** How much of the last night is over, 0 to 1. */
export const lastNight = (sim) => { const F = sim.flight, all = FLIGHT.eta + FLIGHT.wait; return Math.max(0, Math.min(1, F.s === 'coming' ? 1 - (F.at - sim.t + FLIGHT.wait) / all : 1 - (F.until - sim.t) / all)); };

const say = (sim, s, left) => sim.emit({ e: 'flight', s, left: Math.max(0, Math.round(left * 10) / 10) }, null);
const onPad = (p, r) => hyp(p.x - PAD.x, p.z - PAD.z) < r;

/** Every tick while somebody is on the way. */
export function inbound(sim) {
  const F = sim.flight;
  if (!F || sim.phase === 'over' || sim.phase === 'dawn') return;
  const left = F.at - sim.t;
  if (F.s === 'coming') {
    if (F.step === 0 && left < FLIGHT.eta * 0.55 && sim.phase === 'night') { // the sea sends one of the five once more
      F.step = 1;
      const o = spawnBoss(sim, R.BOSS_ORDER[(sim.rnd() * 5) | 0], 0);
      o.hp = o.max = Math.round(o.max * 0.4);
      o.marks = o.marks.map((m) => m * 0.4);
      say(sim, 'half', left);
    }
    if (F.step === 1 && left < FLIGHT.near) { F.step = 2; say(sim, 'near', left); }
    if (left <= 0) land(sim, F);
  } else {
    guns(sim, F);
    const on = sim.active().filter((p) => p.state === 'aboard').length;
    if (on && !sim.living().length) F.until = Math.min(F.until, sim.t + 2.2); // nobody left to wait for
    if (sim.t >= F.until) return away(sim, F);
  }
  // as long as something in the sky makes that noise, they keep coming
  // as many as those by the red light can just about bear: a trickle first, a flood when they land
  const m = sim.active().length;
  sim.gap = (3.6 - 2 * Math.min(1, lastNight(sim) * 1.4)) * (m < 2 ? 1.25 : 1) / R.crowdScale(m) ** 0.8 / sim.mercy;
  if (sim.phase === 'night' && sim.queue.length < 3 && sim.zs.size < Math.min(R.MAX_ALIVE - 6, 15 + 7 * m)) {
    const mix = crowd(sim), sum = mix.reduce((a, q) => a + q[1], 0), n = 5 + 3 * m;
    for (let i = 0; i < n; i++) { let r = sim.rnd() * sum; for (const [k, c] of mix) if ((r -= c) <= 0) { sim.queue.unshift(k); break; } }
    sim.total += n;
  }
}

/** Down between them. The gust sweeps the place, and the crew gets everybody back on their feet. */
function land(sim, F) {
  F.s = 'here';
  F.until = sim.t + FLIGHT.wait;
  const y = groundY(PAD.x, PAD.z);
  for (const z of sim.zs.values()) if (z.lap === undefined && hyp(z.x - PAD.x, z.z - PAD.z) < 12 && Math.abs(z.y - y) < 3) { stun(sim, z, 1.6, ST.down); sim.push(z, [z.x - PAD.x, z.z - PAD.z], 9); }
  sim.active().forEach((p, i) => {
    if (p.state === 'alive') return;
    const a = 2.2 + i * 0.7;
    p.state = 'dead'; // wherever they lie, they are brought here
    sim.revive(p, { x: PAD.x + Math.cos(a) * 4.6, y: groundY(PAD.x + Math.cos(a) * 4.6, PAD.z + Math.sin(a) * 4.6), z: PAD.z + Math.sin(a) * 4.6 });
    sim.sendInv(p);
  });
  sim.build.craft = true;
  say(sim, 'here', FLIGHT.wait);
}

/** The gunner in the door: a short burst, then a pause. */
function guns(sim, F) {
  if (sim.t < F.shot) return;
  F.burst = ((F.burst ?? 0) + 1) % 5;
  F.shot = sim.t + (F.burst ? 0.13 : 1.5);
  if (F.burst === 1 || !(F.on?.hp > 0)) {
    F.on = null;
    let best = 27;
    const y = groundY(PAD.x, PAD.z) + 1.9;
    for (const z of sim.zs.values()) {
      const d = hyp(z.x - PAD.x, z.z - PAD.z) - (z.lap !== undefined ? 6 : 0);
      if (d < best && z.st !== ST.under && z.st !== ST.gone && sim.build.clear(PAD.x, y, PAD.z, z.x, z.y + 1.1, z.z)) { best = d; F.on = z; }
    }
  }
  const z = F.on;
  if (!z) return;
  sim.emit({ e: 'mg', x: f2(z.x), y: f2(z.y + (z.low ? 0.4 : 1.1)), z: f2(z.z) }, null);
  sim.damage(z, 34 * R.hpScale(sim.tier) ** 0.8, 0, 'craft', false, [z.x - PAD.x, z.z - PAD.z]);
}

/** Up into the door. Returns what is wrong, or ''. */
export function board(sim, p) {
  const F = sim.flight;
  if (!F || F.s !== 'here') return 'Nothing to board';
  if (!onPad(p, 6.4) || Math.abs(p.y - groundY(PAD.x, PAD.z)) > 2.4) return 'Too far away';
  take(sim, p);
  return '';
}
function take(sim, p) {
  for (const z of sim.zs.values()) if (z.hold === p.id) letGo(sim, z);
  Object.assign(p, { state: 'aboard', busy: null, held: 0, fl: 0, vx: 0, vz: 0, x: PAD.x, y: groundY(PAD.x, PAD.z) + 0.9, z: PAD.z, tele: true });
  const l = sim.active();
  sim.emit({ e: 'aboard', id: p.id, n: l.filter((q) => q.state === 'aboard').length, of: l.length }, null);
}

/** Off again, with or without them. */
function away(sim) {
  const S = sim.story, all = sim.active();
  sim.build.craft = false;
  if (all.some((p) => p.state === 'aboard')) for (const p of all) if ((p.state === 'down' || p.state === 'dead') && onPad(p, 18)) take(sim, p); // whoever lies close by is pulled in
  const on = all.filter((p) => p.state === 'aboard');
  sim.flight = null;
  if (!on.length) { say(sim, 'gone', 0); return; }
  S.o = Math.min(99, S.o + 1);
  S.f = 0;
  // the camp is still there, should anybody ever want to come back
  const day = sim.save();
  day.wave++;
  day.omen = null;
  sim.saved = day;
  sim.eve = null;
  sim.setPhase('over', 0);
  sim.emit({ e: 'escape', by: on.map((p) => p.id), wave: sim.wave, age: Math.round(sim.age), n: S.o, players: all.map((p) => sim.pub(p)) }, null);
  sim.emit({ e: 'saved', by: 'story' }, null);
}
