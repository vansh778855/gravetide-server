/**
 * How the dead work together: leaders who send them round the sides, ground they have
 * learned to fear, cover they run between, and a ladder made of each other when a wall
 * will not give.
 */
import { groundY, coverNear, rayStatic } from './island.js';
import { ST } from './states.js';
import { NG, NS, NO, FEAR } from './nav.js';
import * as R from './rules.js';

const hyp = Math.hypot, N0 = NG * NG;
const flatD = (a, b) => hyp(b.x - a.x, b.z - a.z);

/** Can it see that far, past trees, rocks, hills and walls? */
export function seesFar(sim, z, p, up = 1.35, at = 1.1) {
  const x = z.x, y = z.y + up * (z.scale ?? 1), q = z.z, dx = p.x - x, dy = p.y + at - y, dz = p.z - q, l = hyp(dx, dy, dz) || 1;
  if (!sim.build.clear(x, y, q, p.x, p.y + at, p.z)) return false;
  return rayStatic(x, y, q, dx / l, dy / l, dz / l, l - 0.5).t >= l - 0.51;
}

/** A trunk or a rock to stand behind. closer: how much nearer to the survivor it has to be. */
export function cover(sim, z, p, r = 9, closer = 0, min = 6, max = 28) {
  const D = flatD(z, p);
  let best = null, bs = 1e9;
  for (const o of coverNear(z.x, z.z, r)) {
    if (o.k === 1 && o.y1 - groundY(o.x, o.z) < 0.9) continue; // a stone nobody can hide behind
    const dx = o.x - p.x, dz = o.z - p.z, d = hyp(dx, dz) || 1, k = o.r + z.r + 0.3, x = o.x + (dx / d) * k, y = o.z + (dz / d) * k, far = d + k, walk = hyp(x - z.x, y - z.z);
    if (far < min || far > max || walk > r || (closer && far > D - closer) || groundY(x, y) < 0.2 || walk < 0.6) continue;
    let taken = false;
    for (const q of sim.zs.values()) if (q !== z && q.nook && hyp(q.nook[0] - x, q.nook[1] - y) < 0.9) { taken = true; break; }
    if (taken) continue;
    const s = walk - (closer ? (D - far) * 0.6 : 0);
    if (s < bs) { bs = s; best = [x, y]; }
  }
  return best;
}

// ------------------------------------------------------------------- dread --
/** Somebody fell here. */
export function dread(sim, x, z) {
  const D = (sim.dread ??= new Uint8Array(N0)), i = Math.floor((x + NO) / NS), j = Math.floor((z + NO) / NS);
  for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) {
    const u = i + a, v = j + b;
    if (u < 0 || v < 0 || u >= NG || v >= NG) continue;
    const n = v * NG + u;
    D[n] = Math.min(200, D[n] + 26 - 6 * Math.max(Math.abs(a), Math.abs(b)));
  }
}

/** Fold what they fear into the map the careful ones walk by. keep: how much of old deaths they still remember. */
export function afraid(sim, keep = 1) {
  const D = (sim.dread ??= new Uint8Array(N0)), F = sim.nav.fear;
  if (keep < 1) for (let n = 0; n < N0; n++) D[n] *= keep;
  F.set(D);
  const add = (cx, cz, r, v) => {
    const c = Math.ceil(r / NS), i = Math.floor((cx + NO) / NS), j = Math.floor((cz + NO) / NS);
    for (let b = -c; b <= c; b++) for (let a = -c; a <= c; a++) {
      const u = i + a, w = j + b, d = hyp(a, b) * NS;
      if (d > r || u < 0 || w < 0 || u >= NG || w >= NG) continue;
      const n = w * NG + u;
      F[n] = Math.min(FEAR, F[n] + v);
    }
  };
  for (const p of sim.build.all()) if (p.lv && p.am > 0) add(p.cx, p.cz, R.towerRange(p.t, p.lv) * 0.8, 6 + 7 * sim.lore.tower);
  for (const q of sim.pools) if (q.kind !== 'acid') add(q.x, q.z, q.r + 0.6, 90);
  // doors that have cost too many of them
  for (const o of sim.build.all()) if (o.toll > 3) add(o.cx, o.cz, 2.8, Math.min(130, o.toll * 9));
  // enough of them at that wall: the next ones look for another
  for (const [id, n] of sim.press ?? []) { const w = n > 3 && sim.build.byId.get(id); if (w) add(w.cx, w.cz, 2.6, 18 * (n - 3)); }
}

// ------------------------------------------------------------------ orders --
/** Twice a second, while it is dark: leaders look at the ground and send their dead. */
export function orders(sim) {
  const t = sim.t, press = (sim.press ??= new Map());
  press.clear();
  let thief = false, smart = false, big = false, shut = 0, all = 0;
  for (const z of sim.zs.values()) {
    if (z.kind === 'thief' && !z.sack) thief = true;
    if (z.smart) smart = true;
    if (z.lap !== undefined || R.ZOMBIES[z.kind].breaks) big = true;
    else { all++; if (z.shut > t) shut++; }
    if (z.wall && (z.st === ST.attack || z.st === ST.idle || z.st === ST.lurk)) press.set(z.wall.id, (press.get(z.wall.id) ?? 0) + 1);
  }
  sim.thieves = thief;
  sim.clever = smart;
  sim.big = big;
  siege(sim, shut, all);
  knock(sim);
  moments(sim);
  for (const p of sim.living()) ploy(sim, p);
  snuff(sim);
  if ((sim.dreadN = (sim.dreadN ?? 0) + 1) % 5 === 0) afraid(sim, sim.dreadN % 40 === 0 ? 0.85 : 1);
  for (const a of sim.zs.values()) {
    if (a.kind !== 'alpha' || a.hp <= 0) continue;
    const who = sim.nearest(a.x, a.y, a.z), l = [];
    if (!who) continue;
    const p = sim.known || a.sure > t ? who : who.spot ?? who; // it cannot send them where it does not know
    for (const q of sim.zs.values()) if (q !== a && q.lap === undefined && q.kind !== 'alpha' && q.awake && flatD(q, a) < R.ZOMBIES.alpha.leads) l.push(q);
    a.pack = l.length;
    const back = Math.atan2(a.x - p.x, a.z - p.z);
    l.forEach((q, i) => {
      q.led = t + 1.1;
      q.smart = true;
      if (q.laneT > t || q.low || R.ZOMBIES[q.kind].heavy) return;
      q.laneT = t + 9;
      const side = [-1, 1, 0, 2][i % 4]; // some to the left, some to the right, some straight on, and some have to wait
      if (side === 2) { if (flatD(q, p) > 11) q.wait = t + 6.5; } else if (side && flatD(q, p) > 9) q.send = [back + side * (1.5 + sim.rnd() * 0.6), 11 + sim.rnd() * 3];
    });
  }
  ladder(sim, press);
}

/** The leader is dead: nobody knows what to do. */
export function leaderless(sim, a, stun) {
  for (const q of sim.zs.values()) {
    if (q === a || q.lap !== undefined || flatD(q, a) > R.ZOMBIES.alpha.leads + 4 || q.kind === 'alpha') continue;
    q.led = 0;
    q.smart = false;
    q.send = q.way = q.nook = null;
    q.rage = q.wait = q.ploy = q.bait = 0;
    stun(sim, q, 1 + sim.rnd() * 1.2);
  }
  sim.emit({ e: 'fx', k: 'lost', x: +a.x.toFixed(2), y: +a.y.toFixed(2), z: +a.z.toFixed(2), r: 18 }, null);
}

// ------------------------------------------------------- tricks for two or more --
const HANDS = new Set(['reload', 'heal', 'cure', 'open', 'revive', 'sleep', 'work', 'cook']);
/** Your hands are full. They have been waiting for that. */
function moments(sim) {
  for (const p of sim.living()) {
    const b = p.busy && HANDS.has(p.busy.k) ? p.busy : null;
    if (b === p.caught) continue;
    p.caught = b;
    if (!b) continue;
    let n = 0;
    for (const z of sim.zs.values()) {
      if (!z.smart || !(z.sure > sim.t) || z.sureOf !== p.id || z.low || flatD(z, p) > 16) continue;
      z.rage = sim.t + 2.5;
      z.held = -1;
      z.wait = 0;
      if (z.st === ST.prowl || z.st === ST.sneak) { z.st = ST.move; z.t = 0; z.nook = null; }
      n++;
    }
    if (n > 1) sim.emit({ e: 'rushed', n }, p.id);
  }
}

/** One of them shows itself and takes your bullets while the others walk round behind you. */
function ploy(sim, p) {
  const t = sim.t, P = p.ploy;
  if (P) {
    const l = P.ids.map((id) => sim.zs.get(id)).filter((z) => z && z.hp > 0), b = sim.zs.get(P.bait);
    const back = l.filter((z) => flatD(z, p) < 12.5 && Math.cos(Math.atan2(z.x - p.x, z.z - p.z) - p.yaw) < -0.25).length;
    if (t < P.until && b && l.length && back < Math.min(2, l.length)) return;
    p.ploy = null;
    for (const z of [...l, b]) if (z) { z.rage = t + 4; z.bait = z.ploy = 0; z.held = -1; if (z.st === ST.prowl) { z.st = ST.move; z.t = 0; } }
    if (back) sim.emit({ e: 'rushed', n: l.length, back: 1 }, p.id);
    return;
  }
  if (sim.wave < 4 || t < (p.ployAt ??= t + 8) || sim.last) return;
  const l = [];
  for (const z of sim.zs.values()) {
    const K = R.ZOMBIES[z.kind], d = flatD(z, p);
    if (z.smart && !z.low && z.lap === undefined && z.sure > t && z.sureOf === p.id && d > 8 && d < 26 && z.st === ST.move && !K.heavy && !K.leads && !K.rifle && !K.magic && !K.wails && !K.masks && !K.still && !K.steals && !K.digs && !K.bursts && !K.shield) l.push(z);
  }
  if (l.length < 4) { p.ployAt = t + 2; return; }
  const face = (z) => Math.cos(Math.atan2(z.x - p.x, z.z - p.z) - p.yaw);
  l.sort((a, b) => face(b) - face(a));
  const bait = l.shift(), team = l.slice(-4);
  p.ployAt = t + 22 + sim.rnd() * 12;
  p.ploy = { bait: bait.id, ids: team.map((z) => z.id), until: t + 8.5 };
  bait.bait = bait.held = t + 9;
  bait.st = ST.prowl; bait.t = 0; bait.think = 0.4;
  for (const z of team) {
    z.ploy = t + 8.5;
    z.way = z.nook = null;
    z.send = [p.yaw + Math.PI + (sim.rnd() - 0.5) * 1.3, 8 + sim.rnd() * 2.5];
  }
  sim.emit({ e: 'hush', t: 3.5 }, p.id);
}

/** Lamps are in their way. One of the clever ones sees to that. */
function snuff(sim) {
  if (sim.wave < 2 || sim.t < (sim.snuffAt ??= sim.t + 14)) return;
  sim.snuffAt = sim.t + 1.5;
  const l = [];
  for (const o of sim.build.all()) if (o.t === 'lamp' && !o.off && !sim.living().some((p) => hyp(p.x - o.cx, p.z - o.cz) < 5)) l.push(o);
  if (!l.length) return;
  for (const z of sim.zs.values()) {
    if (!z.smart || z.wit > 0.6 || z.low || z.lap !== undefined || z.st !== ST.move || z.errand || z.mask || (z.lost & 3) === 3) continue;
    const o = l.find((q) => hyp(q.cx - z.x, q.cz - z.z) < 11 && Math.abs(q.cy - z.y) < 1.5);
    if (!o) continue;
    z.errand = o.id;
    sim.snuffAt = sim.t + 9 + sim.rnd() * 9;
    return;
  }
}

/** Shut up behind good walls they cannot reach you. So they send for something that can. */
function siege(sim, shut, all) {
  sim.shutT = shut >= 3 && shut > all * 0.5 && sim.living().some((p) => !p.tower) ? (sim.shutT ?? 0) + 0.5 : Math.max(0, (sim.shutT ?? 0) - 1);
  if (sim.shutT < 32 || sim.zs.size >= R.MAX_ALIVE) return;
  sim.shutT = 0;
  const n = (sim.shutN = (sim.shutN ?? 0) + 1), k = n % 2 ? 'digger' : 'brute', at = sim.landing();
  const z = sim.spawn(k, at.x, at.z, !!at.rise);
  z.digAt = 0;
  sim.total++;
  sim.emit({ e: 'fx', k: 'called', id: z.id, x: +at.x.toFixed(1), y: 0, z: +at.z.toFixed(1) }, null);
}

/** They know that you are in there. */
function knock(sim) {
  if (sim.t < (sim.knockAt ?? 0)) return;
  sim.knockAt = sim.t + 0.8;
  const l = [];
  for (const z of sim.zs.values()) if (z.st === ST.lurk && (z.wall || z.bump) && z.t > 1 && !z.perch) l.push(z);
  if (!l.length) return;
  const z = l[(sim.rnd() * l.length) | 0], w = z.wall ?? z.bump;
  if (!sim.build.byId.has(w.id) && w.as !== 'S') return;
  sim.knockAt = sim.t + 2.2 + sim.rnd() * 5;
  sim.emit({ e: 'fx', k: 'knock', id: w.id, by: z.id, x: +z.x.toFixed(1), y: +(z.y + 1.3).toFixed(1), z: +z.z.toFixed(1), n: sim.rnd() < 0.4 ? 3 : 1 }, null);
}

/** Five against one wall, and the sixth goes over their backs: over the wall, or up to whoever stands on the roof. */
function ladder(sim, press) {
  if (sim.wave < 3 || sim.t < (sim.ladderAt ?? 0)) return;
  for (const [id, n] of press) {
    const w = n >= (sim.wave < 8 ? 5 : 4) && sim.build.byId.get(id);
    if (!w || R.PIECES[w.t].slot !== 'E' || w.t === 'barricade') continue;
    const l = [...sim.zs.values()].filter((z) => z.wall === w && !z.low && !R.ZOMBIES[z.kind].heavy && !z.shield && (z.st === ST.attack || z.st === ST.idle || z.st === ST.lurk) && Math.abs(z.y - w.cy) < 0.8);
    if (l.length < 4) continue;
    const z = l[(sim.rnd() * l.length) | 0], o = z.r + 0.75, x = w.d === 1 ? w.cx + (z.x < w.cx ? o : -o) : Math.max(w.cx - 0.9, Math.min(w.cx + 0.9, z.x)), y = w.d === 0 ? w.cz + (z.z < w.cz ? o : -o) : Math.max(w.cz - 0.9, Math.min(w.cz + 0.9, z.z));
    const roof = sim.build.get('F', w.L + 1, Math.floor(x / 3), Math.floor(y / 3));
    const up = roof && sim.living().some((p) => Math.abs(p.y - roof.cy) < 1.3 && hyp(p.x - w.cx, p.z - w.cz) < 14);
    if (sim.build.get('E', w.L + 1, w.x, w.z, w.d) || (roof && !up)) continue; // a roof with nobody on it keeps them out
    const h = roof ? roof.cy : sim.build.surface(x, y, w.cy + 0.3, 0.75);
    if (sim.build.blocked(x, y, h)) continue;
    z.over = [z.x, z.y, z.z, x, h, y, roof ? h - z.y + 0.25 : 3.15];
    z.yaw = Math.atan2(x - z.x, y - z.z);
    z.st = ST.climb; z.t = 0; z.dur = 2.1; z.did = false; z.wall = null;
    sim.ladderAt = sim.t + Math.max(2.5, 7 - sim.wave * 0.2);
    return;
  }
}
