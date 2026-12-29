/**
 * What the dead remember, and what the island still hides. At dawn they compare how they
 * died, and the next night they come prepared; by day there are chests to find, some of
 * them watched by dead who did not go back into the sea.
 */
import { PLACES, FIRE, groundY, slopeAt, inTheWay } from './island.js';
import { ST } from './states.js';
import { bagAdd } from './home.js';
import * as R from './rules.js';
import { found, swept } from './story.js';

const hyp = Math.hypot, f2 = (n) => +n.toFixed(2);

// ---------------------------------------------------------------- lessons --
export const NOTHING = () => ({ tower: 0, head: 0, spikes: 0, hide: 0, blast: 0 });
/** Tonight's ways to die, counted afresh every dusk. */
export const DEATHS = () => ({ n: 0, tower: 0, head: 0, spikes: 0, blast: 0, shut: 0, open: 0 });

export function count(sim, how, head) {
  const D = sim.deaths;
  D.n++;
  if (how === 'tower') D.tower++;
  else if (how === 'spikes') D.spikes++;
  else if (how === 'blast' || how === 'fire' || how === 'storm' || how === 'burst') D.blast++;
  else if (head) D.head++;
}

/** The strongest habit of the living teaches them one thing a night; habits given up are forgotten. */
export function learn(sim) {
  const D = sim.deaths, L = sim.lore, n = Math.max(1, D.n);
  const share = { tower: D.tower / n / 0.28, head: D.head / n / 0.62, spikes: D.spikes / n / 0.12, blast: D.blast / n / 0.25, hide: D.shut / Math.max(1, D.shut + D.open) / 0.55 };
  let up = '', best = 1;
  const down = [];
  for (const k of Object.keys(L)) {
    if (share[k] > best && L[k] < 3 && k !== sim.taught && (k !== 'hide' || sim.wave >= 4)) { best = share[k]; up = k; }
    if (share[k] < 0.35 && L[k] > 0) { L[k]--; down.push(k); }
  }
  if (up && sim.wave >= 2 && D.n > 8) L[up]++; else up = '';
  sim.taught = up; // never the same thing two nights running
  sim.emit({ e: 'lesson', l: { ...L }, up, down }, null);
}

/** Tonight's crowd, bent by what they know. */
export function crowd(sim) {
  const L = sim.lore, w = sim.wave, m = R.waveMix(w), by = (k, x) => { for (const q of m) if (q[0] === k) q[1] *= x; };
  const O = R.OMENS[sim.omen];
  if (L.tower) { by('gunner', 1 + 0.4 * L.tower); by('firebug', 1 + 0.5 * L.tower); by('bulwark', 1 + 0.3 * L.tower); }
  if (L.hide) { by('digger', 1 + 0.6 * L.hide); by('brute', 1 + 0.3 * L.hide); by('spitter', 1 + 0.2 * L.hide); }
  if (L.blast) by('bloater', 1 / (1 + L.blast));
  if (O?.more) m.push(O.more);
  return m;
}
export const helmets = (sim) => [0, 0.14, 0.25, 0.36][sim.lore.head];

/** What the radio says about tonight. */
export function forecast(sim) {
  const m = crowd(sim), sum = m.reduce((a, q) => a + q[1], 0), n = R.waveCount(sim.wave, Math.max(1, sim.active().length), sim.tier);
  const l = m.map(([k, v]) => [k, Math.max(1, Math.round((v / sum) * n))]).sort((a, b) => b[1] - a[1]).slice(0, 6);
  return { n, l, boss: R.isBossWave(sim.wave) ? R.bossFor(sim.wave) : '', omen: sim.omen ?? '', alpha: R.alphas(sim.tier, sim.active().length), from: sim.fronts.map((a) => f2(a)), lore: { ...sim.lore }, rain: R.rainOn(sim.wave, true, sim.omen) };
}

// ----------------------------------------------------------------- chests --
/** A place to dig: open ground, far from the fire. */
function burial(sim) {
  for (let i = 0; i < 60; i++) {
    const a = sim.rnd() * 6.283, r = 55 + sim.rnd() * 75, x = Math.cos(a) * r, z = Math.sin(a) * r, y = groundY(x, z);
    if (y > 0.7 && slopeAt(x, z) < 0.35 && !inTheWay(x, z, 1.2, y, y + 1.5, true) && !sim.build.close(x, z, 4)) return { x: f2(x), y: f2(y), z: f2(z) };
  }
  return null;
}

/** Every morning a few places hold something again. */
export function hideAway(sim) {
  for (const c of [...sim.caches.values()]) if (c.at !== 'den') sim.caches.delete(c.id); // what a tower gave up waits for whoever earned it
  const l = PLACES.filter((p) => p.loot.length && !(sim.story && p.site && !swept(sim.story, p.site))), w = sim.wave, n = w === 1 ? 3 : Math.min(8, 5 + Math.floor(w / 5));
  if (w === 1) { l.length = 0; for (const id of sim.story ? ['light', 'ruin', 'relay'] : ['petrol', 'house1', 'light']) l.push(PLACES.find((p) => p.id === id)); }
  for (let i = 0; i < n && l.length; i++) {
    const p = l.splice((sim.rnd() * l.length) | 0, 1)[0], [x, z] = p.loot[(sim.rnd() * p.loot.length) | 0];
    if ([...sim.caches.values()].some((c) => hyp(c.x - x, c.z - z) < 1.2)) continue;
    const c = { id: (sim.cid = (sim.cid ?? 0) + 1), x, y: f2(p.site ? p.site.y : groundY(x, z)), z, at: p.id, r: +(sim.rnd() * 6.28).toFixed(2) };
    sim.caches.set(c.id, c);
    watch(sim, x, z, w === 1 ? 1 : Math.min(6, 1 + Math.floor(w / 3) + ((sim.rnd() * 2) | 0)));
  }
  if (sim.chart) bury(sim);
  sim.emit({ e: 'caches', l: [...sim.caches.values()] }, null);
}

function bury(sim) {
  const at = burial(sim);
  if (!at) return;
  const c = { id: (sim.cid = (sim.cid ?? 0) + 1), ...at, at: 'dig', r: 0, dig: 1 };
  sim.caches.set(c.id, c);
  if (sim.wave > 3) watch(sim, c.x, c.z, 1 + ((sim.rnd() * 3) | 0));
}

/** The dead that stayed ashore: some stand and sway, some lie in the grass. */
function watch(sim, x, z, n) {
  const w = sim.wave, pool = w < 3 ? ['walker'] : w < 7 ? ['walker', 'fisher', 'runner', 'crawler'] : ['fisher', 'runner', 'walker', 'gunner', 'bulwark', 'grappler'];
  for (let i = 0; i < n; i++) {
    const a = sim.rnd() * 6.283, r = 2.6 + sim.rnd() * 4.5, X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r, y = groundY(X, Z);
    if (y < 0.4 || inTheWay(X, Z, 0.4, y, y + 1.5, true) || sim.build.blocked(X, Z, y)) continue;
    const o = sim.spawn(pool[(sim.rnd() * pool.length) | 0], X, Z, false, { guard: { x: X, z: Z }, awake: false });
    o.yaw = sim.rnd() * 6.28 - 3.14;
    o.st = !R.ZOMBIES[o.kind].crawl && sim.rnd() < 0.35 ? ST.feign : ST.doze;
    o.t = 0;
    o.dur = 1e9;
  }
}

/** Dusk: those who slept through the day get up with the rest. */
export function wakeAll(sim) { for (const z of sim.zs.values()) if (z.guard && !z.den) { z.guard = null; z.awake = true; if (z.st === ST.doze || z.st === ST.feign) { z.st = ST.getup; z.t = 0; z.dur = 0.95; } } }

const some = (sim, l) => l[(sim.rnd() * l.length) | 0];
/** What was in it. */
export function loot(sim, p, c) {
  if (!c) return;
  sim.caches.delete(c.id);
  const w = sim.wave, got = [], big = c.dig || c.rich ? 1 : 0, rich = R.payScale(w);
  const give = (k, n) => got.push([k, n]);
  const cash = Math.round(((big ? 420 : 70) + sim.rnd() * (big ? 260 : 70)) * rich / 10) * 10;
  give('cash', cash);
  for (const q of sim.active()) sim.pay(q, cash, 'chest');
  const seeds = (n) => { const k = some(sim, Object.keys(R.CROPS)); if (bagAdd(p, `s_${k}`, n)) give(`s_${k}`, n); };
  const good = (k, n) => { const v = Math.min(R.GOODS[k].max, p.goods[k] + n) - p.goods[k]; p.goods[k] += v; if (v) give(k, v); };
  const mat = (k, n) => { sim.stock[k] += n; give(k, n); };
  const L = [() => seeds(3), () => { const n = bagAdd(p, 'beans', 2); if (n) give('beans', n); }, () => good(some(sim, ['medkit', 'serum']), 1), () => good(some(sim, ['grenade', 'molotov']), 2), () => mat('metal', 14 + w), () => mat('stone', 24 + w), () => { if (Object.keys(p.guns).some((k) => R.WEAPONS[k].ammo)) { sim.refill(p, 1); give('rounds', 1); } else mat('wood', 24 + w); }];
  for (let i = big ? 4 : 2; i > 0 && L.length; i--) L.splice((sim.rnd() * L.length) | 0, 1)[0]();
  if (big) {
    if (c.dig) sim.chart = false;
    const g = p.cur;
    if (p.guns[g] < R.MAX_LEVEL) { p.guns[g]++; give('up', 1); } else { p.armor = 100; give('armor', 1); }
  } else if (!sim.chart && w > 1 && sim.rnd() < 0.3) { sim.chart = true; give('chart', 1); bury(sim); }
  if (big || c.at === 'den' || sim.rnd() < 0.5) { const n = Math.min(R.PARTS_MAX - p.parts, big ? 3 : 1); if (n > 0) { p.parts += n; give('parts', n); } }
  if (!p.goods.rod && sim.rnd() < 0.15) { p.goods.rod = 1; give('rod', 1); }
  if (c.part !== undefined) found(sim, p, c.part);
  sim.shareStock();
  sim.emit({ e: 'looted', id: c.id, by: p.id, l: got }, null);
  sim.emit({ e: 'caches', l: [...sim.caches.values()] }, null);
  sim.sendInv(p);
}
void FIRE;
