/**
 * Living on the island: hunger and thirst, beds of earth and beds to sleep in, what can
 * be cooked, caught, kept, made and gathered. The rules decide everything here; phones
 * only say what their survivor would like to do.
 */
import { BOX, boxHere, ride } from './haunt.js';
import { FIRE, groundY, atLagoon, waterAhead, treesNear, rockAhead, buildWorld } from './island.js';
import { comfort } from './decor.js';
import * as R from './rules.js';
import { board, call, mast, whole } from './story.js';

const hyp = Math.hypot, f2 = (n) => +n.toFixed(2);
const own = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);
/** Goods a chest will take besides food. */
export const STOWED = ['medkit', 'serum', 'grenade', 'molotov'];
const near = (p, o, r) => hyp(p.x - o.cx, p.z - o.cz) < r && Math.abs(p.y - o.cy) < 1.8;
const byFire = (p) => hyp(p.x - FIRE.x, p.z - FIRE.z) < 3.8 && Math.abs(p.y - groundY(FIRE.x, FIRE.z)) < 1.6;

// ----------------------------------------------------------------- the bag --
export const bagAdd = (p, k, n) => { const had = p.bag[k] ?? 0, v = Math.min(R.BAG_MAX, had + n); if (v > 0) p.bag[k] = v; return v - had; };
export function bagTake(p, k, n = 1) {
  if (!((p.bag[k] ?? 0) >= n)) return false;
  if (!(p.bag[k] -= n)) delete p.bag[k];
  return true;
}
/** Any piece of a kind within reach. */
function close(sim, p, t, r) { for (const o of sim.build.all()) if (o.t === t && near(p, o, r)) return o; return null; }

// ------------------------------------------------------- hunger and thirst --
export function needs(sim, p, dt) {
  if (sim.phase === 'lobby' || sim.phase === 'over' || (sim.hold && sim.phase === 'day')) return;
  const N = R.NEED, run = (hyp(p.vx, p.vz) > 4.4 ? N.run : p.busy?.k === 'sleep' ? 0.4 : 1) * (sim.indoors && sim.phase === 'day' ? 0.5 : 1) * (p.boon.cosy ? 0.7 : 1); // while the sun stands still, hunger nearly does
  p.food = Math.max(0, p.food - N.food * dt * run);
  p.water = Math.max(0, p.water - N.water * dt * run);
  const empty = (p.food <= 0 ? 1 : 0) + (p.water <= 0 ? 1 : 0);
  if (empty && p.hp > N.floor) p.hp = Math.max(N.floor, p.hp - N.hurt * empty * dt);
  if (p.boon.warm && p.hp < R.maxHp(p)) p.hp = Math.min(R.maxHp(p), p.hp + 1.1 * dt);
  for (const k in p.boon) if (sim.t > p.boon[k]) { delete p.boon[k]; p.hp = Math.min(p.hp, R.maxHp(p)); sim.sendInv(p); }
  const f = Math.ceil(p.food), w = Math.ceil(p.water);
  if ((f !== p.toldF || w !== p.toldW) && sim.t - (p.toldAt ?? -9) > 1) {
    p.toldF = f; p.toldW = w; p.toldAt = sim.t;
    sim.emit({ e: 'need', f, w }, p.id);
  }
}

export function feast(sim, p, k) {
  p.boon[k] = sim.t + R.BOONS[k].len;
  if (k === 'hearty') p.hp = Math.min(R.maxHp(p), p.hp + 25);
}

/** What is left of every good meal, in seconds: for the bag and for the morning's save. */
export const boons = (sim, p) => Object.fromEntries(Object.entries(p.boon).map(([k, t]) => [k, Math.max(1, Math.round(t - sim.t))]));

// ---------------------------------------------------------------- the farm --
export const seedOf = (k) => k.slice(2);
const share = (o) => ({ e: 'plot', id: o.id, c: o.crop ?? '', g: f2(o.g ?? 0), w: Math.max(0, Math.round(o.wet ?? 0)), q: o.weed ? 1 : 0 });
/** How fast a bed grows, in shares of a harvest a second. */
export const growth = (o) => (o.crop && o.g < 1 ? (1 / R.CROPS[o.crop].grow) * (o.wet > 0 ? 1 : R.SOIL.dry) * (o.weed ? R.SOIL.weed : 1) : 0);

/** Beds grow, barrels fill. Twice a second is plenty. */
export function season(sim, dt) {
  if (sim.phase === 'lobby' || sim.phase === 'over' || ((sim.hold || sim.indoors) && sim.phase === 'day')) return;
  const rain = R.rainOn(sim.wave, sim.phase === 'night', sim.omen);
  for (const o of sim.build.all()) {
    if (o.t === 'plot') {
      const was = (o.wet > 0 ? 1 : 0) + (o.weed ? 2 : 0) + (o.g >= 1 ? 4 : 0);
      o.wet = rain > 0.5 ? R.SOIL.wet : Math.max(0, (o.wet ?? 0) - dt);
      if (o.crop) {
        o.g = Math.min(1, o.g + growth(o) * dt);
        if (!o.weed && o.g < 1 && (o.wt -= dt) <= 0) o.weed = 1;
      }
      if (was !== (o.wet > 0 ? 1 : 0) + (o.weed ? 2 : 0) + (o.g >= 1 ? 4 : 0)) sim.emit(share(o), null);
    } else if (o.t === 'barrel' && o.n < R.BARREL.full) {
      if ((o.drip = (o.drip ?? 0) + dt) >= (rain > 0.2 ? R.BARREL.rain : R.BARREL.every)) { o.drip = 0; o.n++; sim.emit({ e: 'fill', id: o.id, n: o.n }, null); }
    }
  }
}

/** Water for the earth comes from a barrel or a well close by, else from a bottle. */
function pour(sim, p, o) {
  for (const q of sim.build.all()) if ((q.t === 'well' || (q.t === 'barrel' && q.n > 0)) && hyp(q.cx - o.cx, q.cz - o.cz) < 13) {
    if (q.t === 'barrel' && sim.rnd() < 0.34) { q.n--; sim.emit({ e: 'fill', id: q.id, n: q.n }, null); }
    return true;
  }
  return atLagoon(o.cx, o.cz, 9) || bagTake(p, 'water');
}

const FARM = {
  plant(sim, p, o, v) {
    if (o.crop) return 'Something grows here already';
    if (!own(R.CROPS, v) || !bagTake(p, `s_${v}`)) return 'You have no such seed';
    Object.assign(o, { crop: v, g: 0, weed: 0, wt: R.SOIL.every * (0.7 + sim.rnd() * 0.8), neat: true });
    return '';
  },
  water(sim, p, o) {
    if (o.wet > R.SOIL.wet * 0.8) return 'The earth is wet enough';
    if (!pour(sim, p, o)) return 'No water. Build a barrel or a well, or bring a bottle';
    o.wet = R.SOIL.wet;
    return '';
  },
  weed(sim, p, o) {
    if (!o.weed) return 'No weeds here';
    o.weed = 0;
    o.wt = R.SOIL.every * (0.8 + sim.rnd() * 0.8);
    if (sim.rnd() < 0.3) bagAdd(p, `s_${o.crop}`, 1);
    return '';
  },
  reap(sim, p, o) {
    if (!o.crop || o.g < 1) return 'Not ripe yet';
    const C = R.CROPS[o.crop], n = C.n + (sim.rnd() < 0.35 ? 1 : 0), got = bagAdd(p, o.crop, n);
    if (!got) return 'Your bag is full';
    if (sim.rnd() < 0.55) bagAdd(p, `s_${o.crop}`, 1);
    sim.emit({ e: 'got', k: o.crop, n: got, why: 'farm' }, p.id);
    Object.assign(o, { crop: '', g: 0, weed: 0 });
    return '';
  },
};

// ------------------------------------------------------------- the kitchen --
/** Stores within a few steps, for a cook who does not want to carry everything. */
function shelves(sim, p) { const l = []; for (const o of sim.build.all()) if (o.store && near(p, o, 7)) l.push(o); return l; }
export function pantry(sim, p, k) { let n = p.bag[k] ?? 0; for (const o of shelves(sim, p)) n += o.store[k] ?? 0; return n; }
function useUp(sim, p, k, n) {
  const own = Math.min(n, p.bag[k] ?? 0);
  if (own) bagTake(p, k, own);
  n -= own;
  for (const o of shelves(sim, p)) {
    const q = Math.min(n, o.store[k] ?? 0);
    if (!q) continue;
    if (!(o.store[k] -= q)) delete o.store[k];
    n -= q;
    sim.emit({ e: 'store', id: o.id, s: o.store }, null);
  }
}

// ------------------------------------------------------------ things to do --
/** Hands busy for a while; walking off or being struck ends it. */
const at = (sim, p, k, len, more) => { p.busy = { k, at: sim.t + len, x: p.x, z: p.z, ...more }; };
const DO = {
  eat(sim, p, m) {
    const M = R.isItem(m.v ?? '') && R.meal(m.v);
    if (!M || !(p.bag[m.v] > 0)) return 'You have none left';
    if (!(M.food && p.food < 97) && !(M.water && p.water < 97) && !(M.boon && !p.boon[M.boon])) return M.food ? 'You could not eat another bite' : 'You are not thirsty';
    at(sim, p, 'eat', 1.2, { v: m.v });
  },
  drink(sim, p, m) {
    const o = m.id && sim.build.byId.get(m.id);
    if (o ? !near(p, o, 3.2) || !(o.t === 'well' || (o.t === 'barrel' && o.n > 0)) : !atLagoon(p.x, p.z, 4)) return o?.t === 'barrel' ? 'The barrel is empty' : 'No fresh water here';
    if (m.v !== 'fill' && p.water > 97) return 'You are not thirsty';
    if (m.v === 'fill' && (p.bag.water ?? 0) >= R.BAG_MAX) return 'You cannot carry more';
    at(sim, p, 'drink', 1.0, { id: o?.id ?? 0, v: m.v === 'fill' ? 'fill' : 'drink' });
  },
  farm(sim, p, m) {
    const o = sim.build.byId.get(m.id);
    if (!o || o.t !== 'plot' || !near(p, o, 3.6) || !own(FARM, m.v)) return 'Too far away';
    if (sim.t < (p.farmAt ?? 0)) return '';
    const no = FARM[m.v](sim, p, o, m.s);
    if (no) return no;
    p.farmAt = sim.t + 0.35;
    sim.emit({ ...share(o), by: p.id, a: m.v }, null);
    sim.sendInv(p);
  },
  cook(sim, p, m) {
    const D = own(R.DISHES, m.v) && R.DISHES[m.v], o = m.id ? sim.build.byId.get(m.id) : null;
    if (!D) return '';
    if (o ? (o.t !== 'stove' && o.t !== 'hearth') || !near(p, o, 3.4) : !byFire(p)) return 'Cook at a fire or a stove';
    for (const [k, n] of Object.entries(D.need)) if (pantry(sim, p, k) < n) return `You need ${n} ${R.itemName(k).toLowerCase()}`;
    if ((p.bag[m.v] ?? 0) >= R.BAG_MAX) return 'Your bag is full';
    const quick = o?.t === 'stove' ? R.COOK.stove : R.COOK.fire;
    at(sim, p, 'cook', quick, { v: m.v, stove: !!o, from: sim.t });
    sim.emit({ e: 'cook', id: p.id, v: m.v, t: quick }, null);
  },
  /** The needle stopped in the green: the pot gives a second helping. */
  stir(sim, p) { if (p.busy?.k === 'cook' && !p.busy.stirred && sim.t - p.busy.from > 0.5) p.busy.stirred = true; },
  sleep(sim, p, m) {
    const o = sim.build.byId.get(m.id);
    if (!o || o.t !== 'bed' || !near(p, o, 3.4)) return 'Too far away';
    if (sim.phase !== 'day') return 'Nobody sleeps while they are out there';
    if (p.slept === sim.wave) { p.bed = o.id; return 'You have slept enough today. This is your bed now'; }
    at(sim, p, 'sleep', 4, { id: o.id });
  },
  put(sim, p, m) { return move(sim, p, m, 1); },
  take(sim, p, m) { return move(sim, p, m, -1); },
  craft(sim, p, m) {
    const C = own(R.CRAFT, m.v) && R.CRAFT[m.v], o = sim.build.byId.get(m.id);
    if (!C || !o || o.t !== 'bench' || !near(p, o, 3.4)) return 'Too far away';
    if (m.v === 'rounds' && !R.WEAPONS[p.cur].ammo) return 'Hold the gun you want rounds for';
    if (own(R.GOODS, m.v) && p.goods[m.v] >= R.GOODS[m.v].max) return 'You cannot carry more';
    for (const k of R.MATS) if ((C.need[k] ?? 0) > sim.stock[k]) return `Not enough ${R.MATERIALS[k].name.toLowerCase()}`;
    for (const [k, n] of Object.entries(C.bag ?? {})) if (pantry(sim, p, k) < n) return `You need ${n} ${R.itemName(k).toLowerCase()}`;
    at(sim, p, 'work', 1.6, { v: m.v });
  },
  /** Screw something to the gun in their hands. */
  fit(sim, p, m) {
    const M = own(R.MODS, m.v) && R.MODS[m.v], o = sim.build.byId.get(m.id);
    if (!M || !o || o.t !== 'bench' || !near(p, o, 3.4)) return 'Too far away';
    if (!R.fits(p.cur, m.v)) return 'It does not fit this gun';
    if (R.fitted(p, p.cur, m.v)) return 'It is on already';
    if (p.parts < M.parts) return 'You need more gun parts';
    if (sim.stock.metal < M.metal) return `Not enough ${R.MATERIALS.metal.name.toLowerCase()}`;
    at(sim, p, 'work', 2.2, { v: m.v, fit: p.cur });
  },
  listen(sim, p, m) {
    const o = sim.build.byId.get(m.id);
    if (!o || o.t !== 'radio' || !near(p, o, 3.6)) return 'Too far away';
    sim.emit({ e: 'radio', ...sim.forecast() }, p.id);
  },
  cast(sim, p) {
    if (!p.goods.rod) return 'Silas sells fishing rods';
    if (!atLagoon(p.x, p.z, 4) && !waterAhead(p.x, p.z, p.yaw, 5)) return 'Stand by the water and face it';
    const [a, b] = R.FISHING.wait;
    at(sim, p, 'fish', a + sim.rnd() * (b - a), { bite: 0 });
    sim.emit({ e: 'cast', id: p.id }, null);
  },
  reel(sim, p) {
    if (p.busy?.k !== 'fish') return '';
    const hit = p.busy.bite && sim.t - p.busy.bite < R.FISHING.bite + 0.35 + p.lag;
    p.busy = null;
    if (!hit) { sim.emit({ e: 'line', r: 'early' }, p.id); return ''; }
    const r = sim.rnd();
    if (r < R.FISHING.fish) { const n = bagAdd(p, 'fish', 1); sim.emit({ e: 'line', r: n ? 'fish' : 'full' }, p.id); } else { sim.emit({ e: 'line', r: 'junk' }, p.id); sim.pay(p, 40, 'found'); }
    sim.sendInv(p);
  },
  open(sim, p, m) {
    const c = sim.caches.get(m.id);
    if (!c || hyp(c.x - p.x, c.z - p.z) > 2.8 || Math.abs(c.y - p.y) > 2) return 'Too far away';
    at(sim, p, 'open', c.dig ? 3 : c.rich ? 2.2 : 1.3, { id: c.id });
  },
  /** The lift of a tower. v: the storey to stop at. */
  lift(sim, p, m) { return ride(sim, p, m.v | 0); },
};

/** Between a survivor's pockets and a shelf. */
function move(sim, p, m, way) {
  const o = m.id === BOX ? boxHere(sim, p) : sim.build.byId.get(m.id), k = m.v, good = STOWED.includes(k);
  if (!o?.store || !near(p, o, 3.6)) return 'Too far away';
  if (typeof k !== 'string' || !(good || R.isItem(k))) return '';
  if (good && o.t !== 'chest') return 'Only food and seeds in here';
  const n = Math.max(1, Math.min(R.BAG_MAX, m.n | 0));
  if (way > 0) {
    const room = R.PIECES[o.t].store - Object.values(o.store).reduce((a, b) => a + b, 0), q = Math.min(n, room, good ? p.goods[k] : p.bag[k] ?? 0);
    if (q <= 0) return room <= 0 ? 'It is full' : '';
    if (good) p.goods[k] -= q; else bagTake(p, k, q);
    o.store[k] = (o.store[k] ?? 0) + q;
  } else {
    let q = Math.min(n, o.store[k] ?? 0);
    q = good ? Math.min(q, R.GOODS[k].max - p.goods[k]) : bagAdd(p, k, q);
    if (q <= 0) return 'You cannot carry more';
    if (good) p.goods[k] += q;
    if (!(o.store[k] -= q)) delete o.store[k];
  }
  sim.emit({ e: 'store', id: o.id, s: o.store }, null);
  sim.sendInv(p);
}

/** What hands were busy with is done. */
const DONE = {
  eat(sim, p, b) {
    const M = R.meal(b.v);
    if (!bagTake(p, b.v)) return;
    const k = close(sim, p, 'table', 3.4) ? 1.25 : 1;
    p.food = Math.min(100, p.food + (M.food ?? 0) * k);
    p.water = Math.min(100, p.water + (M.water ?? 0));
    if (M.boon) feast(sim, p, M.boon);
    sim.emit({ e: 'ate', id: p.id, k: b.v, boon: M.boon ?? '', table: k > 1 ? 1 : 0 }, null);
    p.toldAt = -9;
  },
  drink(sim, p, b) {
    const o = b.id && sim.build.byId.get(b.id);
    if (b.id && !o) return;
    if (o?.t === 'barrel') { if (o.n < 1) return; o.n--; sim.emit({ e: 'fill', id: o.id, n: o.n }, null); }
    if (b.v === 'fill') bagAdd(p, 'water', 1); else p.water = Math.min(100, p.water + 45);
    sim.emit({ e: 'ate', id: p.id, k: b.v === 'fill' ? 'fill' : 'drink', boon: '', table: 0 }, null);
    p.toldAt = -9;
  },
  cook(sim, p, b) {
    const D = R.DISHES[b.v];
    for (const [k, n] of Object.entries(D.need)) if (pantry(sim, p, k) < n) return;
    for (const [k, n] of Object.entries(D.need)) useUp(sim, p, k, n);
    const n = bagAdd(p, b.v, b.stirred ? 2 : 1);
    sim.emit({ e: 'got', k: b.v, n, why: b.stirred ? 'perfect' : 'cook' }, p.id);
  },
  sleep(sim, p, b) {
    p.slept = sim.wave;
    p.bed = b.id;
    feast(sim, p, 'rested');
    const o = sim.build.byId.get(b.id), n = o ? comfort(sim.build, o.cx, o.cy, o.cz) : 0;
    if (n > 1) p.boon.cosy = sim.t + R.BOONS.cosy.len * [0, 0, 0.55, 0.8, 1][n];
    p.hp = R.maxHp(p);
    sim.emit({ e: 'slept', id: p.id, n }, null);
  },
  work(sim, p, b) {
    if (b.fit) {
      const M = R.MODS[b.v];
      if (p.parts < M.parts || sim.stock.metal < M.metal || R.fitted(p, b.fit, b.v)) return;
      p.parts -= M.parts;
      sim.stock.metal -= M.metal;
      (p.mods[b.fit] ??= []).push(b.v);
      sim.shareStock();
      sim.dressed(p);
      sim.emit({ e: 'fitted', id: p.id, w: b.fit, k: b.v }, null);
      sim.sendInv(p);
      return;
    }
    const C = R.CRAFT[b.v];
    for (const k of R.MATS) if ((C.need[k] ?? 0) > sim.stock[k]) return;
    for (const [k, n] of Object.entries(C.bag ?? {})) if (pantry(sim, p, k) < n) return;
    for (const k of R.MATS) sim.stock[k] -= C.need[k] ?? 0;
    for (const [k, n] of Object.entries(C.bag ?? {})) useUp(sim, p, k, n);
    if (b.v === 'rounds') { const W = R.WEAPONS[p.cur]; if (W.ammo) p.res[p.cur] = (p.res[p.cur] ?? 0) + Math.ceil(W.ammo * 0.6); } else p.goods[b.v] = Math.min(R.GOODS[b.v].max, p.goods[b.v] + 1);
    sim.shareStock();
    sim.emit({ e: 'got', k: b.v, n: 1, why: 'craft' }, p.id);
  },
  open(sim, p, b) { sim.loot(p, sim.caches.get(b.id)); },
};
/** Everything in here ends when the survivor walks away from it. */
const STAY = new Set(['drink', 'cook', 'sleep', 'work', 'open', 'fish', 'mast', 'call']);
// the radio, and the helicopter
DO.mast = (sim, p) => mast(sim, p);
DO.board = (sim, p) => board(sim, p);
DONE.mast = (sim, p) => whole(sim, p);
DONE.call = (sim, p) => call(sim, p);

/** One tick of whatever a survivor's hands are at. */
export function busy(sim, p) {
  const b = p.busy;
  if (!b || !(DONE[b.k] || b.k === 'fish')) return;
  if (STAY.has(b.k) && hyp(p.x - b.x, p.z - b.z) > 1.3) { p.busy = null; if (b.k === 'fish') sim.emit({ e: 'line', r: 'off' }, p.id); return; }
  if (sim.t < b.at) return;
  if (b.k === 'fish') {
    if (!b.bite) { b.bite = sim.t; sim.emit({ e: 'line', r: 'bite' }, p.id); } else if (sim.t - b.bite > R.FISHING.bite + 0.5 + p.lag) { p.busy = null; sim.emit({ e: 'line', r: 'late' }, p.id); }
    return;
  }
  p.busy = null;
  DONE[b.k](sim, p, b);
  sim.sendInv(p);
}

/** A wish from a phone: { t: 'use', a: what, id: which piece, v: which thing, n: how many }. */
export function use(sim, p, m) {
  if (p.state !== 'alive' || sim.phase === 'lobby' || sim.phase === 'over' || !own(DO, m.a)) return;
  if (m.a === 'stop') { if (p.busy && STAY.has(p.busy.k)) p.busy = null; return; }
  if (p.held || (p.busy && m.a !== 'reel' && m.a !== 'stir' && m.a !== 'put' && m.a !== 'take')) return;
  const no = DO[m.a](sim, p, m);
  if (no) sim.no(p, no);
}
DO.stop = () => '';
/** Put a lamp back on that somebody has seen to. */
DO.light = (sim, p, m) => {
  const o = sim.build.byId.get(m.id);
  if (!o || o.t !== 'lamp' || !near(p, o, 2.8)) return 'Too far away';
  if (!o.off) return '';
  o.off = 0;
  sim.emit({ e: 'lamp', id: o.id, v: 1 }, null);
  return '';
};

/** Draw the curtains, or open them. */
DO.curtain = (sim, p, m) => {
  const o = sim.build.byId.get(m.id);
  if (!o || o.t !== 'curtain' || !near(p, o, 3.2)) return 'Too far away';
  o.shut = o.shut ? 0 : 1;
  const w = sim.build.get('E', o.L, o.x, o.z, o.d);
  if (w) sim.build.dress(w);
  sim.emit({ e: 'curtain', id: o.id, v: o.shut, by: p.id }, null);
  return '';
};

// --------------------------------------------------------- timber and stone --
/** A swing that met no corpse may meet a tree or a rock. Returns true when it did. */
export function gather(sim, p, fx, fz) {
  if (sim.phase === 'lobby' || sim.phase === 'over') return false;
  const W = buildWorld(), x = p.x + fx * 1.15, z = p.z + fz * 1.15, bite = p.goods.axe ? 2 : 1;
  let tree = -1, bd = 1.15;
  for (const t of treesNear(x, z, 1.1)) { const T = W.trees[t], d = hyp(T.x - x, T.z - z); if (d < bd + 0.4) { bd = d; tree = t; } }
  if (tree >= 0) {
    const n = (sim.hacked.get(tree) ?? 0) + bite;
    sim.emit({ e: 'chop', id: p.id, i: tree, x: f2(x), y: f2(p.y + 1.1), z: f2(z) }, null);
    if (n < R.GATHER.tree) { sim.hacked.set(tree, n); return true; }
    fell(sim, tree, [fx, fz], p);
    return true;
  }
  const rock = rockAhead(p.x, p.z, fx, fz);
  if (!rock) return false;
  const k = 1e4 + rock.q, n = (sim.hacked.get(k) ?? 0) + 1;
  if (n > R.GATHER.rock) { if (n === R.GATHER.rock + 1) { sim.hacked.set(k, n); sim.no(p, 'Nothing loose left on this rock today'); } return true; }
  sim.hacked.set(k, n);
  sim.stock.stone += R.GATHER.stone;
  sim.shareStock();
  sim.emit({ e: 'chop', id: p.id, i: -1, x: f2(x), y: f2(p.y + 0.9), z: f2(z), n: R.GATHER.stone }, null);
  return true;
}

/** Timber. p: who gets the credit, if anyone. */
export function fell(sim, i, dir = [1, 0], p = null) {
  if (sim.felled.has(i)) return;
  const T = buildWorld().trees[i], l = hyp(...dir) || 1;
  sim.felled.set(i, sim.wave);
  sim.hacked.delete(i);
  sim.nav.felled(T.x, T.z, sim.felled);
  sim.stock.wood += R.GATHER.wood;
  sim.shareStock();
  sim.emit({ e: 'fell', i, d: [f2(dir[0] / l), f2(dir[1] / l)], n: R.GATHER.wood, by: p?.id ?? 0 }, null);
}

/** Stumps sprout again after a few nights, unless something was built there. */
export function regrow(sim) {
  const W = buildWorld(), back = [];
  for (const [i, w] of sim.felled) if (sim.wave - w >= 4 && !sim.build.close(W.trees[i].x, W.trees[i].z, 4)) { sim.felled.delete(i); back.push(i); sim.nav.felled(W.trees[i].x, W.trees[i].z, sim.felled); }
  if (back.length) sim.emit({ e: 'grown', l: back }, null);
  sim.hacked.clear();
}
