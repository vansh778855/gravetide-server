/**
 * The duel: how one of the five is fought up close.
 *
 * It has two lives. Its blows can be blocked; blocked at the last moment they cost nothing
 * and shake its balance. Out of balance, or out of health, it goes down on its knees, and
 * whoever steps up then takes a life. Some of its blows glow red: no blade stops those, and
 * each kind has its own way out. It watches how its opponents move, and uses it.
 *
 * Whether a block came in time is judged by what its owner saw: every press travels with the
 * moment that was on their screen, so the length of the line makes no difference.
 */
import { clamp } from './rng.js';
import { ST, wrap } from './states.js';
import { pushStatic } from './island.js';
import { reborn } from './deep.js';
import * as R from './rules.js';

const hyp = Math.hypot, D = R.DUEL;
const f2 = (n) => +n.toFixed(2);

/** What a survivor's arms are doing about it. v: when the blade came up, dv: the last dodge, both as they saw it. */
export const ARMS = () => ({ on: false, v: -9, waste: 0, met: true, tired: 0, dv: -9, dx: 0, dz: 0, side: 0 });
/** What makes one of the five a duellist. */
export const spirit = (kind) => ({ lives: R.BOSSES[kind].lives ?? D.lives, life: 0, bal: 0, tipAt: -9, broken: false, str: null, n: 0, said: null, lead: 0, minds: new Map(), stalk: 1, stalkT: 0, t0: 0, hitT: 0, red: null, marks: marks(kind, 0) });

/** At which health it calls for others: [first life, second life]. */
const CALLS = { captain: [[0.5], [0.6, 0.25]], motherrot: [[0.6, 0.25], [0.7, 0.35]], tideking: [[0.55], [0.7, 0.35]], toll: [[0.55], [0.6]], keeper: [[0.5], [0.55]], sterne: [[], [0.6]], undertow: [[0.5], [0.6], []] };
const marks = (kind, life) => (CALLS[kind]?.[life] ?? []).slice();

/** Is there somebody here worth raising a blade for? */
export const matched = (sim, p) => !!sim.boss && !p.tower && hyp(sim.boss.x - p.x, sim.boss.z - p.z) < D.near + 4 || swords(sim, p);
const swords = (sim, p) => { for (const z of sim.zs.values()) if (z.kind === 'officer' && hyp(z.x - p.x, z.z - p.z) < 14) return true; return false; };
/** The moment they were looking at when they pressed. */
const seenAt = (sim, p, v) => (Number.isFinite(v) && v > 0 ? clamp(v, sim.t - 1, sim.t + 0.05) : sim.t);
/** The moment they are looking at now. */
export const nowOf = (sim, p) => (p.view > 0 ? p.view : sim.t);
const both = (p) => R.lame(p.rot).arms > 1; // neither arm can lift anything
const facing = (p, x, z) => Math.abs(wrap(Math.atan2(x - p.x, z - p.z) - p.yaw)) < 1.75;

// ------------------------------------------------------------- the survivor --
/** The blade comes up at moment v. Taps into the air: whoever hammers the button has to be more exact. */
export function raise(G, v) {
  G.waste = v - G.v > D.waste ? 0 : G.met ? G.waste : Math.min(D.perfect.length - 1, G.waste + 1);
  Object.assign(G, { on: true, v, met: false });
}

/** The blade goes up, or comes down again. */
export function guard(sim, p, m) {
  const G = (p.g ??= ARMS()), v = seenAt(sim, p, m.v);
  if (!m.on) { G.on = false; return; }
  if (p.state !== 'alive' || p.held || p.busy?.k === 'finish' || both(p)) return;
  raise(G, v);
  if (p.busy) p.busy = null;
}

/** A quick step out of the way. */
export function dodge(sim, p, m) {
  const G = (p.g ??= ARMS()), v = seenAt(sim, p, m.v), l = hyp(m.x, m.z);
  if (p.state !== 'alive' || p.held || p.busy?.k === 'finish' || !(l > 0.01) || v - G.dv < D.rest * 0.8 || !matched(sim, p)) return;
  Object.assign(G, { dv: v, dx: m.x / l, dz: m.z / l, on: false });
  p.slack = Math.min(9, (p.slack ?? 3) + D.far);
  if (p.busy) p.busy = null;
  sim.emit({ e: 'dodge', id: p.id, x: f2(G.dx), z: f2(G.dz) }, null);
  const z = sim.boss;
  if (!z) return;
  const ux = p.x - z.x, uz = p.z - z.z, d = hyp(ux, uz) || 1;
  if (d > 9) return;
  const across = (uz * G.dx - ux * G.dz) / d, away = (ux * G.dx + uz * G.dz) / d; // + is their own right hand side
  G.side = Math.abs(across) > 0.5 ? Math.sign(across) : 0;
  const H = mind(z, p);
  H.l *= 0.86; H.r *= 0.86; H.b *= 0.86;
  if (G.side) H[G.side > 0 ? 'r' : 'l']++; else if (away > 0.5) H.b++;
}

/** The step up to one that kneels. */
export function finish(sim, p) {
  const z = sim.boss;
  if (!z || z.st !== ST.kneel || p.state !== 'alive' || p.held || p.tower || hyp(p.x - z.x, p.z - z.z) > D.reach + 0.9 || Math.abs(p.y - z.y) > 2 || !sim.build.clear(p.x, p.y + 1.1, p.z, z.x, z.y + 1.1, z.z)) return;
  const by = D.stand * z.scale, b = Math.atan2(p.x - z.x, p.z - z.z); // close enough for a short blade
  // from where they stand, or a little round it if there is a wall
  const a = b + (ROUND.find((d) => { const x = z.x + Math.sin(b + d) * by, q = z.z + Math.cos(b + d) * by; return !sim.build.blocked(x, q, p.y) && !pushStatic({ x, z: q }, 0.34, p.y, p.y + 1.5); }) ?? 0);
  Object.assign(z, { st: ST.finish, t: 0, dur: D.finish, step: 0, yaw: a, slayer: p.id });
  p.busy = { k: 'finish', at: sim.t + D.finish };
  p.safe = sim.t + D.finish + 0.9;
  (p.g ??= ARMS()).on = false;
  p.slack = Math.min(9, (p.slack ?? 3) + 3);
  sim.emit({ e: 'finish', id: z.id, p: p.id, at: +sim.t.toFixed(3), x: f2(z.x + Math.sin(a) * by), z: f2(z.z + Math.cos(a) * by), yaw: f2(a), last: z.life + 1 >= z.lives ? 1 : 0 }, null);
}

/** Ways round a kneeling boss, the nearest first. */
const ROUND = [0, 0.4, -0.4, 0.8, -0.8, 1.3, -1.3, 1.9, -1.9, 2.5, -2.5, Math.PI];
/** Arms recover. */
export function rested(p, dt) { const G = p.g; if (G?.tired > 0 && !(G.sore > 0 && (G.sore -= dt) > 0)) G.tired = Math.max(0, G.tired - dt * D.mend); }

/**
 * A raised blade also helps against the claws of the ordinary dead, as long as they come from
 * the front. Returns the share of the blow that gets through.
 */
export function ward(sim, p, z, how) {
  const G = p.g;
  if (!G || !z || z.lap !== undefined || (how !== 'hit' && how !== 'maul') || !facing(p, z.x, z.z)) return 1;
  const early = nowOf(sim, p) - G.v;
  if (early >= -D.late && early < 0.3 && !G.met) {
    G.met = true;
    sim.emit({ e: 'parry', id: p.id, z: z.id, q: 1, s: 1 }, null);
    return 0;
  }
  return G.on ? 0.45 : 1;
}

// ------------------------------------------------------------------ the boss --
/** What it has noticed about one of them. l r b: steps to either side and back; far: how far they like to stay; stop: how much they block. */
export function mind(z, p) {
  let H = z.minds.get(p.id);
  if (!H) z.minds.set(p.id, (H = { l: 0, r: 0, b: 0, far: 5, stop: 0.3, told: {} }));
  return H;
}
/** The side somebody always takes: 1 their right, -1 their left, 0 none. */
export const favourite = (H) => { const n = H.l + H.r + H.b; return n < 2.4 ? 0 : H.r / n > 0.62 ? 1 : H.l / n > 0.62 ? -1 : 0; };

/** Its balance suffers. The more they are, the less each of them does to it. */
export function tip(sim, z, n) {
  if (z.lives === undefined || z.broken || z.st === ST.kneel || z.st === ST.finish || z.st === ST.rage) return;
  z.bal += n / (1 + 0.15 * (sim.team - 1)) / (R.BOSSES[z.kind].poise ?? 1);
  z.tipAt = sim.t;
  if (z.bal >= 1) down(sim, z, false);
}

/** It cannot hold itself up any more. out: because it has no health left. */
export function down(sim, z, out) {
  if (z.doing === 'leech') sim.emit({ e: 'beam', id: z.id, off: 1 }, null);
  const dur = out ? D.brink : D.kneel;
  Object.assign(z, { st: ST.kneel, t: 0, dur, step: 0, doing: null, str: null, red: null, bal: 1, broken: out, veil: 0, hard: 0, cd: 1 });
  sim.emit({ e: 'kneel', id: z.id, t: dur, out: out ? 1 : 0 }, null);
}

/**
 * Damage in a duel. Returns what of it reaches its health.
 * by: whose; how: gun, melee, blast, fire, tower…
 */
export function wear(sim, z, n, by, how, head) {
  if (z.lives === undefined) return n;
  if (z.st === ST.finish || z.st === ST.rage) return 0;
  if (z.broken) { // a shot in the right place is a way to end it, too
    if (head && by && how === 'gun' && z.t > 0.8) lose(sim, z, by, 'shot');
    return 0;
  }
  if (z.st === ST.kneel) return n * 1.25;
  const open = z.st === ST.recoil ? D.open : 1;
  if (by && how !== 'fire' && how !== 'tower') tip(sim, z, how === 'melee' ? D.blade * open : ((head ? D.head : D.body) * n * open) / z.max);
  return n;
}

/** Out of health, but not out of the fight. */
export function brink(sim, z) {
  z.hp = 1;
  if (z.st === ST.kneel) { z.broken = true; z.dur = z.t + D.brink; sim.emit({ e: 'kneel', id: z.id, t: D.brink, out: 1 }, null); } else down(sim, z, true);
}

/** One life less. */
export function lose(sim, z, by, how) {
  z.life++;
  const p = sim.players.get(by);
  sim.emit({ e: 'life', id: z.id, n: z.life, of: z.lives, by, how }, null);
  if (p && how === 'blade') {
    p.hp = Math.min(R.maxHp(p), p.hp + 35);
    sim.refill(p, 0.4);
    sim.pay(p, 120 * R.payScale(sim.wave), 'finish');
    sim.sendInv(p);
  }
  if (z.life >= z.lives) return sim.slay(z, by, how);
  Object.assign(z, { hp: z.max, bal: 0, broken: false, wary: null, taste: {}, marks: marks(z.kind, z.life), relief: 0 });
  reborn(sim, z);
  if (z.st !== ST.finish) rise(sim, z);
}

const rise = (sim, z) => { Object.assign(z, { st: ST.rage, t: 0, dur: D.rise, step: 0 }); sim.emit({ e: 'rage', id: z.id, n: z.life }, null); };

/** Kneeling, struck down, getting up, thrown back: whatever keeps it from thinking. true: that is all for now. */
export function stricken(sim, z, dt) {
  if (z.st >= ST.kneel && sim.ring) sim.ring.until = sim.t + 1.5; // they hold their breath
  switch (z.st) {
    case ST.kneel:
      if (z.t < z.dur) return true;
      // nobody came
      if (z.broken) z.hp = z.max * D.spare;
      Object.assign(z, { broken: false, bal: 0.4, tipAt: sim.t, st: ST.move, t: 0, cd: 0.7 });
      return true;
    case ST.finish: {
      if (!z.step && z.t >= D.stroke) { z.step = 1; lose(sim, z, z.slayer, 'blade'); if (z.hp <= 0) return true; }
      if (z.t >= z.dur) rise(sim, z);
      return true;
    }
    case ST.rage:
      if (!z.step && z.t > D.rise * 0.52) { // the ground around it is no place to stand
        z.step = 1;
        sim.emit({ e: 'fx', k: 'rage', id: z.id, x: f2(z.x), y: f2(z.y), z: f2(z.z), r: 9 }, null);
        for (const p of sim.living()) {
          const dx = p.x - z.x, dz = p.z - z.z, l = hyp(dx, dz) || 1;
          if (l < 9 && !p.tower && Math.abs(p.y - z.y) < 3) sim.emit({ e: 'knock', v: [(dx / l) * 10, 3.4, (dz / l) * 10] }, p.id);
        }
      }
      if (z.t >= z.dur) Object.assign(z, { st: ST.move, t: 0, cd: 0.4 });
      return true;
    case ST.recoil:
      if (z.t < 0.3) sim.shove(z, -Math.sin(z.yaw) * 2.6 * dt, -Math.cos(z.yaw) * 2.6 * dt);
      if (z.t >= z.dur) Object.assign(z, { st: ST.move, t: 0, cd: 0.35 + sim.rnd() * 0.3 });
      return true;
    default: return false;
  }
}

/** Balance comes back when nobody keeps at it: slowly in one that is badly hurt, quickly when they all run. */
export function steady(sim, z, dt, near) {
  if (z.bal <= 0 || sim.t - z.tipAt < D.calm) return;
  z.bal = Math.max(0, z.bal - dt * D.drain * (0.3 + 0.7 * (z.hp / z.max)) * (near > 12 ? 3 : 1));
}

// -------------------------------------------------------------- its blows --
/** How far away it can begin this one. */
const span = (B, s) => s.dash ?? B.reach + R.MOVES[s.s[0][0]].reach + 0.7;

/** Which string comes next against this one, at this distance? null: come closer first. */
export function choose(sim, z, p, d) {
  const B = R.BOSSES[z.kind], H = mind(z, p), w = [];
  let sum = 0;
  for (const s of R.STRINGS[z.kind]) {
    if (s.L > z.life || s.M < z.life || d > span(B, s) || (s.dash && d < 4.4)) continue;
    let q = s.w * (s.L < z.life ? 0.5 : 1) * (s === z.said ? 0.22 : 1);
    const last = R.MOVES[s.s.at(-1)[0]], red = s.s.some(([k]) => R.MOVES[k].red);
    if (red) q *= 0.75 + 1.2 * H.stop; // whoever blocks everything gets what cannot be blocked
    if (H.b > 1.6 && (last.red === 'side' || s.dash)) q *= 1.9; // whoever always backs off is followed
    if (H.far > 7 && s.dash) q *= 1.6;
    if (q > 0) { w.push([s, q]); sum += q; }
  }
  let r = sim.rnd() * sum;
  for (const [s, q] of w) if ((r -= q) <= 0) return s;
  return w.length ? w[0][0] : null;
}

/** Begin a string, or its next blow. */
export function strike(sim, z, p, yaw, s = null) {
  if (s) { z.str = s; z.said = s; z.n = 0; z.target = p?.id ?? 0; z.yaw = yaw; }
  const [k, c] = z.str.s[z.n], M = R.MOVES[k], last = z.n === z.str.s.length - 1, quick = z.life ? D.quick : 1;
  const hit = (c ?? M.c) * quick - (z.n ? LINK : 0);
  Object.assign(z, { st: ST.sweep, t: 0, step: 0, move: k, red: M.red ?? null, t0: sim.t, hitT: hit, dur: hit + (last ? TAIL : LINK), veil: 0, lead: 0 });
  // the side they always take is where this one is going to be
  const H = p && z.minds.get(p.id), side = H ? favourite(H) : 0;
  if (side && M.arc !== 3.2 && sim.rnd() < 0.72) {
    z.lead = side * (M.red ? 0.42 : 0.5);
    tell(sim, z, p, H, side > 0 ? 'right' : 'left');
  }
  sim.emit({ e: 'blow', id: z.id, k, c: +hit.toFixed(3), d: +z.dur.toFixed(3), at: +sim.t.toFixed(3), n: z.str.s.length - 1 - z.n, p: z.target, ...(z.str.dash && !z.n ? { a: 1 } : null) }, null);
  if (M.red) {
    const B = R.BOSSES[z.kind], r = B.reach + M.reach;
    sim.tele({ k: M.w ? 'line' : M.arc > 3 ? 'circle' : 'cone', x: f2(z.x), z: f2(z.z), yaw: f2(z.yaw), len: r + (z.str.dash && !z.n ? 6 : 0), w: (M.w ?? 0) * 2 + 0.5, r, a: M.arc ?? 0, t: +hit.toFixed(2), c: 'red', id: z.id, way: M.red });
  }
}
/** Seconds between a contact and the next wind-up, and what it needs to collect itself after the last. */
const LINK = 0.1, TAIL = 0.8;

/** It lets them know what it has understood, once in a while. */
function tell(sim, z, p, H, k) {
  if (H.told[k] > sim.t - 40) return;
  H.told[k] = sim.t;
  sim.emit({ e: 'learnt', id: z.id, k }, p.id);
}

/** The blow is there: everybody within reach answers for themselves, in their own time. */
export function contact(sim, z) {
  const M = R.MOVES[z.move], C = { x: z.x, y: z.y, z: z.z, yaw: z.yaw, at: z.t0 + z.hitT, life: z.life, k: z.move, last: !z.str || z.n >= z.str.s.length - 1, n: z.n, str: z.str };
  if (z.move === 'toll') sim.emit({ e: 'fx', k: 'toll', id: z.id, x: f2(z.x), y: f2(z.y), z: f2(z.z), r: R.BOSSES[z.kind].reach + M.reach }, null);
  for (const p of sim.living()) {
    if (p.tower || p.safe > sim.t) continue;
    p.due.push({ at: C.at + D.late, by: sim.t + Math.max(D.late + 0.02, late(p)), test: yes, hit: () => verdict(sim, z, p, M, C) });
  }
}
const yes = () => true;
/** How long to wait for their answer: a good line needs none of it, one that stutters gets the benefit of the doubt. */
export const late = (p) => (p.lag < 0.06 ? 0 : Math.min(0.95, p.lag + 0.45));

/** Does it reach them? */
function reached(build, kind, p, M, C) {
  const dx = p.x - C.x, dz = p.z - C.z, d = hyp(dx, dz), r = R.BOSSES[kind].reach + M.reach;
  if (d > r || Math.abs(p.y - C.y) > 2.6) return [false, d, r];
  if (M.w) { const s = Math.sin(C.yaw), c = Math.cos(C.yaw), along = dx * s + dz * c; if (along < -0.3 || Math.abs(dx * c - dz * s) > M.w) return [false, d, r]; }
  else if (d > 1.4 && Math.abs(wrap(Math.atan2(dx, dz) - C.yaw)) > M.arc) return [false, d, r];
  return [build.clear(C.x, C.y + 1.4, C.z, p.x, p.y + 1.3, p.z), d, r];
}

/**
 * What becomes of a blow for one of them: '' (it does not reach them), 'answer' (the right way out of a red one),
 * 'slip', 'parry', 'hold' or 'hit'. The phone asks this, too, so that nobody has to wait for the line.
 * C: where the blow came from and when; G: their arms; air: off the ground; idle: hands that cannot lift a blade.
 */
export function outcome(build, kind, p, M, C, G, air, idle) {
  const [there, d, r] = reached(build, kind, p, M, C), since = C.at - G.dv, away = since > -0.05 && since < D.safe;
  if (M.red === 'jump') return d > r ? '' : air ? 'answer' : there ? 'hit' : '';
  if (M.red) return away || (!there && since < 0.9 && d < r + 3) ? 'answer' : there ? 'hit' : '';
  if (!there) return '';
  if (away) return 'slip';
  const early = C.at - G.v;
  if (idle || !facing(p, C.x, C.z)) return 'hit';
  return early >= -D.late && early <= D.perfect[G.waste] ? 'parry' : G.on && early > 0 ? 'hold' : 'hit';
}

function verdict(sim, z, p, M, C) {
  if (z.hp <= 0 || z.life !== C.life || z.st === ST.kneel || z.st === ST.finish || p.safe > sim.t) return; // it did not come to that
  const G = (p.g ??= ARMS()), H = mind(z, p), air = !!(p.fl & R.PF.air) || p.y > sim.build.surface(p.x, p.z, p.y + 0.2) + 0.3;
  switch (outcome(sim.build, z.kind, p, M, C, G, air, both(p) || !!p.held)) {
    case '': return;
    case 'answer': return answered(sim, z, p, C, M.red);
    case 'slip': sim.emit({ e: 'slip', id: p.id }, p.id); return;
    case 'parry': return parried(sim, z, p, M, C, G, H);
    case 'hold': {
      H.stop += (1 - H.stop) * 0.12;
      G.met = true;
      G.tired += D.arm * M.k;
      G.sore = 0.7;
      if (G.tired < 1) {
        sim.emit({ e: 'parry', id: p.id, z: z.id, q: 0, w: f2(G.tired), k: C.k }, null);
        const dx = p.x - C.x, dz = p.z - C.z, l = hyp(dx, dz) || 1;
        sim.emit({ e: 'knock', v: [(dx / l) * M.v * 0.45, 0, (dz / l) * M.v * 0.45] }, p.id);
        sim.hurt(p, z.dmg * M.k * D.held, z, 'block');
        tip(sim, z, 0.02);
        return;
      }
      // the arms give way
      G.tired = 0;
      G.on = false;
      sim.emit({ e: 'parry', id: p.id, z: z.id, q: -1 }, null);
      sim.emit({ e: 'stun', t: D.broke }, p.id);
      break;
    }
    default:
  }
  // it lands
  H.stop *= 0.93;
  const dx = p.x - C.x, dz = p.z - C.z, l = hyp(dx, dz) || 1, own = z.lap !== undefined;
  if (own && z.kind === 'motherrot' && C.k === 'flop') sim.pool('acid', C.x + Math.sin(C.yaw) * 1.6, C.z + Math.cos(C.yaw) * 1.6, 2.6, 4, 8);
  sim.emit({ e: 'felt', id: p.id, z: z.id, k: C.k }, null);
  sim.hurt(p, z.dmg * M.k, z, 'hit');
  sim.emit({ e: 'knock', v: [(dx / l) * M.v, C.k === 'grab' ? 4.5 : 2.5, (dz / l) * M.v] }, p.id);
}

/** Steel on steel, at the last moment. */
function parried(sim, z, p, M, C, G, H) {
  G.met = true;
  G.waste = 0;
  G.tired = Math.max(0, G.tired - 0.3);
  H.stop += (1 - H.stop) * 0.16;
  sim.emit({ e: 'parry', id: p.id, z: z.id, q: 1, k: C.k, last: C.last ? 1 : 0 }, null);
  thrown(sim, z, p, C);
  tip(sim, z, D.tip * M.b * (C.last ? D.last : 1));
}

/** They knew what to do about the red one. */
function answered(sim, z, p, C, how) {
  sim.emit({ e: 'answer', id: p.id, z: z.id, k: how }, null);
  thrown(sim, z, p, C);
  tip(sim, z, D.answer);
}

/** The last blow of a string was stopped: for a moment it stands open. Only its own opponent can do that to it. */
function thrown(sim, z, p, C) {
  z.near = p.id;
  if (C.last && z.str === C.str && z.n === C.n && z.st === ST.sweep && (z.target === p.id || sim.team < 2)) { Object.assign(z, { st: ST.recoil, t: 0, dur: 1.0, str: null, red: null }); sim.emit({ e: 'recoil', id: z.id, t: 1.0 }, null); }
}
