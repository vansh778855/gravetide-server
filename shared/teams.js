/**
 * The dead in teams. Whoever has found somebody does not simply walk up to them: twice a second
 * the clever ones around a survivor share out the work. One shows itself and draws the fire, two
 * come round the sides, one crouches in the grass until your hands are full, and whoever carries
 * a shield walks in front of those who throw things. They watch what you do in the same night (the
 * corner you like, the circle you run, the roof you sit on), they remember which of their own
 * tricks hurt you, and when too many fall they go, and come again from the other side.
 */
import { clamp } from './rng.js';
import { groundY } from './island.js';
import { ST, wrap, turn } from './states.js';
import { cover, seesFar } from './pack.js';
import { siteAt } from './ruins.js';
import * as R from './rules.js';

const hyp = Math.hypot, TAU = Math.PI * 2, QUARTER = Math.PI / 4;
const flatD = (a, b) => hyp(b.x - a.x, b.z - a.z);
/** The bearing under which p sees q. */
const from = (p, q) => Math.atan2(q.x - p.x, q.z - p.z);
const fresh = (z, st, dur = 0) => { z.st = st; z.t = 0; z.dur = dur; z.did = false; };

/** What each kind is good for when it is not alone. Who is missing here goes about its own business. */
const TRADE = {
  walker: 'any', fisher: 'front', bulwark: 'front', runner: 'side', stalker: 'side', digger: 'side',
  crawler: 'wait', grappler: 'wait', bloater: 'wait', spitter: 'back', gunner: 'back', hexer: 'back', firebug: 'back', wailer: 'back',
  officer: 'front', stitched: 'any', torn: 'any', gloom: 'side', shade: 'side', shellback: 'front',
};
/** Your hands are full, and they have been waiting for that. */
export const HANDS = new Set(['reload', 'heal', 'cure', 'open', 'revive', 'sleep', 'work', 'cook']);
/** Ways to share out the work: the bearings, seen from the one who draws the fire. */
const PLAYS = {
  pincer: [1.75, -1.75, 2.5, -2.5],
  behind: [Math.PI, Math.PI - 0.55, Math.PI + 0.55, Math.PI - 1],
  ring: [1.25, -1.25, 2.5, -2.5],
};
const MINE = new Set([ST.move, ST.idle, ST.prowl]);
/** Closer than this the job is over and the biting begins. */
const NEAR = { back: 1.8, screen: 6.3, hide: 2.2, stack: 1.2, shelter: 4.2, side: 4.2, bait: 4.2, wait: 4.2, cut: 3.2 };

/** Told once a night, so that whoever plays can see what they have understood. */
function tell(sim, p, k, extra = null) {
  const id = `${k}${p.id}`, W = sim.wise;
  if (W.told.has(id)) return;
  W.told.add(id);
  sim.emit({ e: 'wise', k, ...extra }, p.id);
}

/** Can one stand there? */
function open(sim, x, z) {
  if (groundY(x, z) < 0.2 || siteAt(x, z)) return false;
  const n = sim.nav.id(x, -9, z);
  return n >= 0 && sim.nav.cost[n] > 0;
}

/** Awake, clever, sure of p and free to take on a job? */
function fit(z, p, t) {
  return z.smart && z.lap === undefined && z.hp > 0 && z.awake && !z.den && !z.job && !z.mask && !z.sack && !z.errand && !z.hold && !z.fly && !(z.guard && z.guard.x !== undefined && !z.awake)
    && z.sureOf === p.id && z.sure > t && MINE.has(z.st) && !!TRADE[z.kind] && (!z.low || !!R.ZOMBIES[z.kind].crawl);
}

// ------------------------------------------------------------------ what you do --
/** Which way do they look least? Where the fewest of us have died, and not where they are looking now. */
function blind(p) {
  let best = 0, bs = 1e9;
  for (let i = 0; i < 8; i++) {
    const a = i * QUARTER, s = p.sect[i] * 1.6 + (p.sect[(i + 1) & 7] + p.sect[(i + 7) & 7]) * 0.6 + Math.cos(a - p.yaw) * 1.4;
    if (s < bs) { bs = s; best = a; }
  }
  return best;
}

/** Habits: a corner, a roof, a circle. */
function habits(sim, p) {
  const t = sim.t, T = (p.trail ??= []), S = (p.sect ??= new Float32Array(8)), N = (p.nest ??= { x: p.x, z: p.z, at: t, n: 0 });
  T.push([p.x, p.z]);
  if (T.length > 26) T.shift();
  for (let i = 0; i < 8; i++) S[i] *= 0.988;
  if (hyp(p.x - N.x, p.z - N.z) > 5) Object.assign(N, { x: p.x, z: p.z, at: t, n: 0 });
  const high = p.y > groundY(p.x, p.z) + 2;
  p.camp = N.n >= (high ? 3 : 5) && t - N.at > (high ? 12 : 26) ? (high ? 2 : 1) : 0;
  if (p.camp) tell(sim, p, high ? 'roof' : 'corner');
  // round and round, with all of us in a tail behind
  let sum = 0, way = 0, cx = 0, cz = 0, last = null;
  for (let i = 0; i < T.length; i++) {
    cx += T[i][0]; cz += T[i][1];
    if (!i) continue;
    const dx = T[i][0] - T[i - 1][0], dz = T[i][1] - T[i - 1][1], l = hyp(dx, dz);
    if (l < 1) { last = null; continue; }
    const a = Math.atan2(dx, dz);
    if (last !== null) sum += wrap(a - last);
    last = a; way += l;
  }
  const n = T.length;
  cx /= n; cz /= n;
  const r = hyp(p.x - cx, p.z - cz);
  p.loop = n > 14 && Math.abs(sum) > 4.8 && way > 22 && r > 2.5 && r < 24 ? { x: cx, z: cz, r, w: sum / ((n - 1) * 0.5) } : null;
}

/** One of us has died. By whose hand, and where did they stand? */
export function fallen(sim, z, p) {
  if (!p || sim.phase !== 'night') return;
  (p.toll ??= []).push(sim.t);
  if (p.sect) p.sect[Math.round(((from(p, z) + TAU) % TAU) / QUARTER) & 7] += 1;
  if (p.nest) p.nest.n++;
}

// -------------------------------------------------------------- who does what --
/** Those near enough for a job, the nearest first. */
function around(sim, p, lo, hi) {
  const t = sim.t, l = [];
  for (const z of sim.zs.values()) { if (!fit(z, p, t)) continue; const d = flatD(z, p); if (d > lo && d < hi && Math.abs(z.y - p.y) < 6) l.push(z); }
  return l.sort((a, b) => flatD(a, p) - flatD(b, p));
}

/** What hurt you last time is what they try again. */
function choose(sim) {
  const P = sim.wise.plays;
  let best = 'pincer', bs = -1;
  for (const k of Object.keys(PLAYS)) { const [n, h] = P[k], s = ((h + 9) / (n + 1)) * (0.6 + sim.rnd() * 0.8); if (s > bs) { bs = s; best = k; } }
  return best;
}

/** The wall to go up by: outside, with that roof right behind it, and nearest to those who are to climb it. */
function rampart(sim, p, l) {
  const cx = l.reduce((a, z) => a + z.x, 0) / l.length, cz = l.reduce((a, z) => a + z.z, 0) / l.length;
  let best = null, bs = 1e9;
  sim.build.around(p.x - 13, p.z - 13, p.x + 13, p.z + 13, (w) => {
    if (R.PIECES[w.t].slot !== 'E' || w.t === 'barricade' || sim.build.get('E', w.L + 1, w.x, w.z, w.d)) return;
    for (const s of [-1, 1]) {
      const X = w.cx + (w.d ? s * 0.9 : 0), Z = w.cz + (w.d ? 0 : s * 0.9), roof = sim.build.get('F', w.L + 1, Math.floor((w.cx - (w.d ? s : 0)) / 3), Math.floor((w.cz - (w.d ? 0 : s)) / 3));
      if (!roof || Math.abs(p.y - roof.cy) > 1.3 || sim.build.get('F', w.L + 1, Math.floor(X / 3), Math.floor(Z / 3)) || Math.abs(groundY(X, Z) - w.cy) > 0.7 || !open(sim, X + (w.d ? s : 0), Z + (w.d ? 0 : s))) continue;
      const d = hyp(X - cx, Z - cz);
      if (d < bs) { bs = d; best = { id: w.id, s }; }
    }
  });
  return best;
}

/** They have learned the roof: out of its sight, then all together to one wall, and up over each other's backs. */
function storm(sim, p) {
  const t = sim.t, need = sim.wave < 8 ? 4 : 3, l = [];
  for (const z of sim.zs.values()) { // by now they need not see anybody up there to know
    const T = TRADE[z.kind];
    if (!z.smart || z.lap !== undefined || !z.awake || z.den || z.job || z.low || z.mask || z.sack || z.errand || z.hold || z.shield > 0 || R.ZOMBIES[z.kind].heavy || (T !== 'any' && T !== 'front' && T !== 'side')) continue;
    if ((MINE.has(z.st) || z.st === ST.lurk || z.st === ST.seek || z.st === ST.sneak) && flatD(z, p) < 34) l.push(z);
  }
  l.sort((a, b) => flatD(a, p) - flatD(b, p));
  l.length = Math.min(l.length, 6);
  const at = l.length >= need && rampart(sim, p, l);
  p.crewAt = t + (at ? 6 : 1.5);
  if (!at) return;
  for (const z of l) { const to = lee(sim, z, p); if (z.st !== ST.move) fresh(z, ST.move); z.perch = z.wall = null; z.job = { k: 'hide', p: p.id, to, until: t + 9, here: !to }; z.way = z.nook = z.send = null; }
  p.crews.push({ k: 'roof', at, ids: l.map((z) => z.id), wait: [], until: t + 6, go: 0 });
}

function climbers(sim, p, C) {
  const t = sim.t, l = C.ids.map((id) => sim.zs.get(id)).filter((z) => z && (z.job?.k === 'hide' || z.job?.k === 'stack'));
  if (!sim.build.byId.has(C.at.id) || l.length < 2 || p.camp !== 2 || (C.go && t - C.go > 18)) { for (const z of l) z.job = null; return true; }
  if (!C.go && (t > C.until || l.filter((z) => z.job.here).length >= l.length * 0.7)) {
    C.go = t;
    l.forEach((z, i) => { z.job = { k: 'stack', p: p.id, w: C.at.id, s: C.at.s, i, until: t + 18 }; z.shaken = true; if (z.st === ST.sneak) fresh(z, ST.move); });
    sim.emit({ e: 'wise', k: 'climb', n: l.length }, p.id);
  }
  return false;
}

function muster(sim, p) {
  const t = sim.t, w = sim.wave, L = p.crews;
  if (t < (p.crewAt ??= t + 2.5) || L.length >= (w < 5 ? 1 : w < 12 ? 2 : 3)) return;
  if (p.camp === 2 && !L.some((C) => C.k === 'roof')) return storm(sim, p);
  if (sim.last) return;
  const l = around(sim, p, 6.5, 30), hands = l.filter((z) => TRADE[z.kind] !== 'back');
  if (hands.length < 2) { p.crewAt = t + 1; return; }
  const face = (z) => Math.cos(from(p, z) - p.yaw), fast = (z) => z.spd;
  // whoever stands in front of you anyway, and can take a few bullets
  const show = [...hands].sort((a, b) => face(b) + (TRADE[b.kind] === 'front' ? 0.9 : 0) + (b.shield > 0 ? 0.6 : 0) - face(a) - (TRADE[a.kind] === 'front' ? 0.9 : 0) - (a.shield > 0 ? 0.6 : 0)).find((z) => TRADE[z.kind] !== 'wait' && !z.low);
  if (!show) { p.crewAt = t + 1; return; }
  const rest = hands.filter((z) => z !== show), k = choose(sim), base = from(p, show), many = w < 3 ? 2 : w < 9 ? 3 : 4;
  const wait = rest.filter((z) => TRADE[z.kind] === 'wait').slice(0, 2), quick = rest.filter((z) => !wait.includes(z) && !z.low && !R.ZOMBIES[z.kind].heavy).sort((a, b) => fast(b) - fast(a)).slice(0, many);
  if (!wait.length && quick.length > 2) wait.push(quick.pop());
  if (!quick.length && !wait.length) { p.crewAt = t + 1; return; }
  const C = { k, bait: show.id, ids: quick.map((z) => z.id), wait: wait.map((z) => z.id), at: t, until: t + 9 + (w < 4 ? 2 : 0), go: 0, sore: p.sore ?? 0 };
  // everyone takes the way that is nearest to where it stands; a corner they know is taken from its blind side
  const turned = p.camp || k === 'behind' ? wrap(blind(p) - base - Math.PI) : 0, free = PLAYS[k].slice(0, Math.max(2, quick.length)).map((a) => wrap(base + a + turned));
  for (const z of quick) {
    const b = from(p, z);
    let i = 0;
    free.forEach((a, j) => { if (Math.abs(wrap(a - b)) < Math.abs(wrap(free[i] - b))) i = j; });
    z.job = { k: 'side', p: p.id, a: free.splice(i, 1)[0], r: 8 + sim.rnd() * 2, until: C.until + 1.5, here: false };
    z.way = z.nook = z.send = null;
  }
  for (const z of wait) z.job = { k: 'wait', p: p.id, a: wrap(from(p, z) + z.orbit * (0.3 + sim.rnd() * 0.5)), r: R.ZOMBIES[z.kind].hook ? 11.5 : 9.5, until: t + 24, here: false };
  show.job = { k: 'bait', p: p.id, until: C.until + 1, r: show.shield > 0 ? 8.5 : 10.5, call: t + 0.8 };
  show.way = show.nook = show.send = null;
  L.push(C);
  p.crewAt = t + (w < 5 ? 8 : 5) + sim.rnd() * 4;
  if (w >= 3 && sim.rnd() < 0.6) sim.emit({ e: 'hush', t: 3 }, p.id);
}

/** Now. */
function release(sim, p, C, why) {
  const t = sim.t;
  C.go = t;
  let back = 0, n = 0;
  for (const id of [C.bait, ...C.ids]) {
    const z = sim.zs.get(id);
    if (!z || z.job?.p !== p.id) continue;
    n++;
    if (id !== C.bait && Math.cos(from(p, z) - p.yaw) < -0.1 && flatD(z, p) < 13) back++;
    z.job = { k: 'rush', p: p.id, until: t + 5 };
    z.rage = t + 4.5;
    z.held = -1;
    z.think = 0;
    if (z.st === ST.prowl || z.st === ST.sneak) fresh(z, ST.move);
    if (id === C.bait && n && why === 'set' && flatD(z, p) > 6 && !z.low && z.st === ST.move) fresh(z, ST.howl, 1.4); // and it calls the rest
  }
  if (n > 2 && why !== 'busy') sim.emit({ e: 'rushed', n, back: back ? 1 : 0, side: 1 }, p.id);
}

function follow(sim, p, C) {
  const t = sim.t;
  if (C.k === 'roof') return climbers(sim, p, C);
  if (C.go) { // did it hurt?
    if (t - C.go < 8) return false;
    const P = sim.wise.plays[C.k], got = (p.sore ?? 0) - C.sore;
    P[0]++; P[1] += got;
    if (got > 25) tell(sim, p, 'worked');
    return true;
  }
  const on = C.ids.map((id) => sim.zs.get(id)).filter((z) => z?.job?.k === 'side' && z.job.p === p.id), bait = sim.zs.get(C.bait), there = on.filter((z) => z.job.here).length;
  const busy = p.busy && HANDS.has(p.busy.k), alone = !C.again && bait?.job?.k !== 'bait'; // whoever comes again needs nobody in front
  if (busy || p.held || t > C.until || alone || !on.length || there === on.length) release(sim, p, C, busy ? 'busy' : there === on.length ? 'set' : 'now');
  return false;
}

/** The one in the grass: when you look away, or when the others have you busy. */
function waiting(sim, p) {
  const t = sim.t, busy = (p.busy && HANDS.has(p.busy.k)) || p.held, near = [...sim.zs.values()].some((z) => z.st === ST.attack && z.prey === 'player' && flatD(z, p) < 2.4);
  for (const z of sim.zs.values()) {
    const J = z.job;
    if (J?.k !== 'wait' || J.p !== p.id) continue;
    const d = flatD(z, p), off = Math.cos(from(p, z) - p.yaw) < -0.1;
    if (!(busy || near || t > J.until - 1 || d < 5.5 || (J.here && off && d < 12 && (J.off = (J.off ?? 0) + 1) > 1))) continue;
    z.job = { k: 'rush', p: p.id, until: t + 5 };
    z.rage = t + 4;
    z.dash = t + 1.2;
    z.held = -1;
    z.think = 0;
    if (z.st === ST.sneak || z.st === ST.prowl) fresh(z, ST.move);
  }
}

/** Somebody has hold of you. The quick ones do not need to be told. */
function pounce(sim, p) {
  if (!p.held || p.heldBy === p.held) { if (!p.held) p.heldBy = 0; return; }
  p.heldBy = p.held;
  const t = sim.t;
  for (const z of sim.zs.values()) {
    if (z.id === p.held || !z.smart || z.lap !== undefined || z.den || flatD(z, p) > 24 || R.ZOMBIES[z.kind].heavy || !(z.sure > t)) continue;
    z.job = { k: 'rush', p: p.id, until: t + 5 };
    z.rage = t + 4;
    z.dash = t + 2.5;
    z.held = -1;
    z.think = 0;
    if (z.st === ST.sneak || z.st === ST.prowl) fresh(z, ST.move);
  }
  tell(sim, p, 'held');
}

/** Too many of us, too quickly: out of the light, round, and in again from where nobody looks. */
function pull(sim, p) {
  const t = sim.t, l = (p.toll ??= []);
  while (l.length && t - l[0] > 7.5) l.shift();
  if (l.length < 3 || t < (p.pullAt ?? 0) || sim.last || sim.known) return;
  const near = [];
  for (const z of sim.zs.values()) {
    const J = z.job?.k;
    if (z.lap !== undefined || !z.smart || z.den || z.low || z.mask || z.sack || !TRADE[z.kind] || TRADE[z.kind] === 'back' || (J && J !== 'side' && J !== 'bait' && J !== 'rush') || !(z.sure > t) || z.sureOf !== p.id || !MINE.has(z.st)) continue;
    const d = flatD(z, p);
    if (d > 3 && d < 20) near.push(z);
  }
  if (near.length < 2 || l.length < near.length * 0.7 + 1) return;
  const side = blind(p);
  p.crews.length = 0;
  near.forEach((z, i) => {
    const b = from(p, z), s = Math.sign(wrap(side - b)) || z.orbit;
    z.job = { k: 'back', p: p.id, a: wrap(b + s * 0.35), r: 25 + sim.rnd() * 5, until: t + 7, side: wrap(side + (i % 2 ? 1 : -1) * 0.35 * Math.ceil(i / 2)) };
    z.rage = 0;
    z.way = z.nook = z.send = z.wall = null;
    z.held = -1;
    if (z.st !== ST.move) fresh(z, ST.move);
  });
  l.length = 0;
  p.pullAt = t + 24 + sim.rnd() * 14;
  p.crewAt = Math.max(p.crewAt ?? 0, t + 11);
  sim.emit({ e: 'wise', k: 'pull', n: near.length }, p.id);
}

/** Across the circle instead of after you. */
function cut(sim, p) {
  const O = p.loop, t = sim.t;
  if (!O) return;
  const phi = Math.atan2(p.x - O.x, p.z - O.z);
  let n = 0;
  for (const z of sim.zs.values()) {
    if (!z.smart || z.lap !== undefined || z.den || z.low || z.job?.k === 'cut' || z.job?.k === 'back' || !TRADE[z.kind] || TRADE[z.kind] === 'back' || !(z.sure > t) || z.sureOf !== p.id || !MINE.has(z.st)) continue;
    const d = flatD(z, p);
    if (d < 5 || d > 34) continue;
    for (let T = 1.5; T <= 8; T += 0.5) {
      const a = phi + O.w * T, x = O.x + Math.sin(a) * O.r, y = O.z + Math.cos(a) * O.r;
      if (hyp(x - z.x, y - z.z) > z.spd * 1.35 * T || !open(sim, x, y)) continue;
      z.job = { k: 'cut', p: p.id, x, z: y, until: t + T + 1.5 };
      z.way = z.nook = z.send = null;
      n++;
      break;
    }
  }
  if (n > 1) tell(sim, p, 'circle');
}

/** Steel in front, and behind it whoever throws, shoots or merely has thin skin. */
function screens(sim) {
  const t = sim.t, wall = [], back = [];
  for (const z of sim.zs.values()) {
    if (z.lap !== undefined || z.den || z.low || !z.awake || !(z.sure > t) || !(MINE.has(z.st) || z.st === ST.spit || z.st === ST.aim || z.st === ST.shoot || z.st === ST.bolt || z.st === ST.hurl || z.st === ST.crouch)) continue;
    if (z.shield > 0 || z.kind === 'brute') wall.push(z);
    else if (z.smart && (TRADE[z.kind] === 'back' || (!z.job && (z.kind === 'walker' || z.kind === 'fisher')))) back.push(z);
  }
  for (const b of wall) {
    const p = sim.players.get(b.sureOf), d = p ? flatD(b, p) : 0;
    if (!p || p.state !== 'alive' || d < 6.5 || (b.job && b.job.k !== 'screen')) continue;
    const l = back.filter((z) => z.sureOf === p.id && !z.cov && flatD(z, b) < 13 && flatD(z, p) > 6).sort((x, y) => (TRADE[y.kind] === 'back') - (TRADE[x.kind] === 'back') || flatD(x, b) - flatD(y, b)).slice(0, 4);
    if (!l.length) { if (b.job?.k === 'screen') b.job = null; continue; }
    if (!R.ZOMBIES[b.kind].heavy || flatD(l[0], p) < d + 4) b.job = { k: 'screen', p: p.id, of: l[0].id, until: t + 1.2 };
    l.forEach((z, i) => { z.cov = true; z.job = { k: 'shelter', p: p.id, of: b.id, i, until: t + 1.2 }; });
  }
  for (const z of back) z.cov = false;
}

/** Twice a second, while it is dark. */
export function teams(sim) {
  if (!sim.wise || sim.wise.at !== sim.nightAt) sim.wise = { at: sim.nightAt, told: new Set(), plays: { pincer: [0, 0], behind: [0, 0], ring: [0, 0] } };
  for (const p of sim.living()) {
    p.crews ??= [];
    if (p.tower) { p.crews.length = 0; continue; }
    habits(sim, p);
    pounce(sim, p);
    pull(sim, p);
    for (let i = p.crews.length - 1; i >= 0; i--) if (follow(sim, p, p.crews[i])) p.crews.splice(i, 1);
    waiting(sim, p);
    cut(sim, p);
    muster(sim, p);
  }
  screens(sim);
  for (const o of sim.build.all()) if (o.toll > 4 && o.t === 'door') { const p = sim.nearest(o.cx, o.cy, o.cz, 16, false); if (p) tell(sim, p, 'door'); }
}

// --------------------------------------------------------------- doing the job --
/** Sideways or back, with the eyes on p. */
function ease(sim, z, p, x, y, sp, dt) {
  const dx = x - z.x, dz = y - z.z, l = hyp(dx, dz) || 1, m = Math.min(sp * dt, l), ox = z.x, oz = z.z;
  z.yaw = turn(z.yaw, Math.atan2(p.x - z.x, p.z - z.z), dt * 5);
  sim.shove(z, (dx / l) * m, (dz / l) * m);
  if (m > 0.001 && hyp(z.x - ox, z.z - oz) < m * 0.3) z.orbit = -z.orbit;
  sim.fall(z, dt);
}

/** Along a wide bow to a bearing: nobody who means to come from behind walks through the middle. */
function round(sim, z, p, a, r, sp, dt) {
  const b = from(p, z), e = wrap(a - b), d = flatD(z, p), s = Math.abs(e) > 0.45 ? Math.sign(e) : 0, wide = s ? clamp(d, 11.5, 16) : r, at = s ? b + s * 0.42 : a;
  let x = p.x + Math.sin(at) * wide, y = p.z + Math.cos(at) * wide;
  if (!open(sim, x, y)) { // something is there: a little further out, or further in
    const q = [wide + 3.5, wide - 3, wide + 7].find((k) => open(sim, p.x + Math.sin(at) * k, p.z + Math.cos(at) * k));
    if (q === undefined) return false;
    x = p.x + Math.sin(at) * q; y = p.z + Math.cos(at) * q;
  }
  sim.walk(z, x, y, sp, dt, 6);
  if (z.wall || z.bump) { z.wall = z.bump = null; z.job.jam = (z.job.jam ?? 0) + dt; }
  return !(z.job.jam > 0.7 || z.jam > 1);
}

/**
 * What somebody with a job does this instant. wary(): does it have to jump out of the way first?
 * Returns true when that is all for now.
 */
export function drill(sim, z, dt, K, wary) {
  const J = z.job, t = sim.t, p = sim.players.get(J.p);
  if (t > J.until || !p || p.state !== 'alive' || z.den || (z.low && !K.crawl) || z.scare > t || z.errand || p.tower) { z.job = null; return false; }
  if (J.k === 'rush') return false;
  if ((J.k === 'side' || J.k === 'bait') && !z.shaken && z.hp < z.max * 0.5) { z.job = null; return false; } // enough of that
  const d = flatD(z, p), quick = K.run ? 0.85 : 1.35;
  if (d < NEAR[J.k] && Math.abs(p.y - z.y) < 1.6) { z.job = null; z.think = 0; return false; }
  if (z.rage > t && (J.k === 'side' || J.k === 'bait' || J.k === 'wait' || J.k === 'cut')) { z.job = null; return false; }
  if ((J.look = (J.look ?? 0) - dt) <= 0) { J.look = 0.28; if (J.k !== 'shelter' && J.k !== 'screen' && J.k !== 'hide' && wary(sim, z, K)) return true; }
  z.st = ST.move;
  z.wall = null;
  switch (J.k) {
    case 'bait': { // look at me, not behind you
      if (t > J.call && d > 6 && !K.crawl) { J.call = t + 3.4 + sim.rnd() * 2.5; fresh(z, ST.taunt, 1.1); return true; }
      if (sim.rnd() < dt * 0.5) z.orbit = -z.orbit;
      const b = from(p, z), off = wrap(b - p.yaw), a = Math.abs(off) > 0.75 ? p.yaw + Math.sign(off) * 0.6 : b + z.orbit * 0.3;
      ease(sim, z, p, p.x + Math.sin(a) * J.r, p.z + Math.cos(a) * J.r, clamp(z.spd * 1.3, 2, 3.4), dt);
      return true;
    }
    case 'side': {
      if (J.here || (Math.abs(wrap(J.a - from(p, z))) < 0.4 && Math.abs(d - J.r) < 2.2)) { // in place
        J.here = true;
        const a = from(p, z) + z.orbit * 0.12;
        ease(sim, z, p, p.x + Math.sin(a) * J.r, p.z + Math.cos(a) * J.r, Math.min(1.1, z.spd * 0.6), dt);
        return true;
      }
      if (round(sim, z, p, J.a, J.r, z.spd * quick, dt)) return true;
      z.job = null;
      return false;
    }
    case 'wait': {
      if (!J.to) {
        const c = cover(sim, z, p, 9, 0, 7, 15);
        J.to = c ?? [p.x + Math.sin(J.a) * J.r, p.z + Math.cos(J.a) * J.r];
        if (!open(sim, ...J.to)) J.to = [z.x, z.z];
      }
      if (!J.here && hyp(J.to[0] - z.x, J.to[1] - z.z) > 0.7) {
        sim.walk(z, J.to[0], J.to[1], z.spd * (K.run ? 0.7 : 1.15), dt, 6);
        if (z.wall || z.bump || z.jam) { z.wall = z.bump = null; J.here = true; }
        return true;
      }
      J.here = true;
      if (d > 17) { J.to = null; J.here = false; J.a = from(p, z); return true; } // it has gone elsewhere: after it
      if (K.crawl) { z.vx = z.vz = 0; z.yaw = turn(z.yaw, Math.atan2(p.x - z.x, p.z - z.z), dt * 4); sim.fall(z, dt); return true; }
      fresh(z, ST.sneak, 1.1);
      return true;
    }
    case 'back': {
      const x = p.x + Math.sin(J.a) * J.r, y = p.z + Math.cos(J.a) * J.r;
      if (d > J.r - 2.5 || t > J.until - 0.4 || !open(sim, x, y)) { z.job = { k: 'side', p: p.id, a: J.side, r: 9, until: t + 14, here: false }; adopt(sim, p, z); return true; }
      sim.walk(z, x, y, Math.max(2.6, z.spd * 1.6), dt, 7);
      if (z.wall || z.bump) { z.wall = z.bump = null; J.a += z.orbit * 0.3; }
      return true;
    }
    case 'cut': {
      if (hyp(J.x - z.x, J.z - z.z) > 0.9) { sim.walk(z, J.x, J.z, z.spd * 1.35, dt, 6); if (z.wall || z.bump) { z.job = null; return false; } } else ease(sim, z, p, z.x, z.z, 0, dt);
      return true;
    }
    case 'hide': { // nobody has to stand there and be shot from a roof
      if (!J.here && hyp(J.to[0] - z.x, J.to[1] - z.z) > 0.7) {
        sim.walk(z, J.to[0], J.to[1], z.spd * (K.run ? 1 : 1.6), dt, 7);
        if (z.wall || z.bump || z.jam) { z.wall = z.bump = null; J.here = true; }
        return true;
      }
      J.here = true;
      fresh(z, ST.sneak, 0.8);
      return true;
    }
    case 'stack': { // all to the same wall. pack.js does the rest: enough of them there, and one goes over their backs
      const w = sim.build.byId.get(J.w);
      if (!w) { z.job = null; return false; }
      const o = z.r + (J.i > 2 ? 0.95 : 0.45), a = ((J.i % 3) - 1) * 0.95, x = w.cx + (w.d ? J.s * o : a), y = w.cz + (w.d ? a : J.s * o);
      if (hyp(x - z.x, y - z.z) > 0.75) {
        const inn = w.d ? (z.x - w.cx) * J.s < 0.3 : (z.z - w.cz) * J.s < 0.3; // still on the wrong side of the house: round it
        if (inn) { z.job = null; return false; }
        sim.walk(z, x, y, z.spd * (K.run ? 1 : 1.65), dt, 7);
        z.wall = z.bump = null;
        if (z.jam > 1) z.job = null;
        return true;
      }
      z.st = ST.idle;
      z.wall = w;
      z.yaw = turn(z.yaw, w.d ? (J.s > 0 ? -Math.PI / 2 : Math.PI / 2) : J.s > 0 ? Math.PI : 0, dt * 6);
      z.vx = z.vz = 0;
      sim.fall(z, dt);
      return true;
    }
    case 'screen': {
      const s = sim.zs.get(J.of);
      if (!s || s.hp <= 0) { z.job = null; return false; }
      const a = from(p, s), r = Math.max(6.2, flatD(s, p) - 2.1);
      ease(sim, z, p, p.x + Math.sin(a) * r, p.z + Math.cos(a) * r, z.spd * 1.4, dt);
      return true;
    }
    case 'shelter': {
      const b = sim.zs.get(J.of);
      if (!b || b.hp <= 0 || (b.shield <= 0 && b.kind !== 'brute')) { z.job = null; return false; }
      const a = from(p, b), r = flatD(b, p) + 1.7 + (J.i >> 1) * 1.15, o = J.i % 2 ? 0.55 : J.i ? -0.55 : 0;
      ease(sim, z, p, p.x + Math.sin(a) * r + Math.cos(a) * o, p.z + Math.cos(a) * r - Math.sin(a) * o, z.spd * 1.5, dt);
      return true;
    }
    default: z.job = null; return false;
  }
}

/** Those who went off together come in together. */
function adopt(sim, p, z) {
  let C = p.crews.find((c) => c.again && !c.go);
  if (!C) { C = { k: 'behind', again: true, bait: 0, ids: [], wait: [], at: sim.t, until: sim.t + 13, go: 0, sore: p.sore ?? 0 }; p.crews.push(C); }
  C.ids.push(z.id);
}

/** Somewhere near where whoever shoots from up there cannot see it. */
function lee(sim, z, p) {
  const a0 = from(p, z);
  for (let i = 0; i < 12; i++) {
    const a = a0 + (sim.rnd() - 0.5) * 2.6, r = 2.5 + i * 0.7, x = z.x + Math.sin(a) * r, y = z.z + Math.cos(a) * r;
    if (!open(sim, x, y)) continue;
    const at = { x, y: groundY(x, y), z: y, scale: 1 };
    if (!seesFar(sim, at, p, 1.2, 1.5)) return [x, y];
  }
  return null;
}
