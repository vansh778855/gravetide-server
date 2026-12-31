/**
 * What the dead notice. Nobody tells them where you are: they hear shots, hammers and
 * running feet, they see a torch long before they see whoever holds it, and they smell
 * blood. What one of them learns the others soon know. When all of them have lost you they
 * go to where you were last, and look.
 */
import { FIRE, CAMP_Y, groundY } from './island.js';
import { ST, wrap, absent } from './states.js';
import { seesFar } from './pack.js';
import { SITES, siteAt, storeyOf, cellAt } from './ruins.js';
import { hears } from './newdead.js';
import * as R from './rules.js';

const hyp = Math.hypot, S = R.SENSE;
/** These follow a trail of blood from far away. */
const HOUNDS = new Set(['stalker', 'runner', 'alpha', 'digger', 'mimic']);

/**
 * Where they believe somebody to be. It stands in for the survivor wherever the dead have to
 * walk to a place rather than fight a person, so it answers to the same names.
 */
export function believe(sim, p, x, y, z) {
  const s = (p.spot ??= { ghost: true, id: p.id, vx: 0, vz: 0, hp: 100, state: 'alive', fl: 0, busy: null, gone: false, held: 0, yaw: 0, bag: {}, n: 0 });
  s.x = x; s.y = y; s.z = z;
  s.tower = p.tower; s.yard = p.yard;
  p.rumT = sim.t;
  return s;
}

/** A rumour: roughly there. err: how many metres it may be wrong. */
export function rumour(sim, p, err = S.wrong) {
  const s = p.in && siteAt(p.x, p.z);
  if (s) { // on that storey, but in which room?
    const L = storeyOf(s, p.y), q = s.lv[L];
    for (let i = 0; i < 8; i++) {
      const c = q.walk[(sim.rnd() * q.walk.length) | 0], [x, y, z] = cellAt(s, L, c % q.w, (c / q.w) | 0);
      if (hyp(x - p.x, z - p.z) < err * 0.7) { believe(sim, p, x, y, z).n++; return; }
    }
    believe(sim, p, p.x, p.y, p.z).n++;
    return;
  }
  for (let i = 0; i < 6; i++) {
    const a = sim.rnd() * 6.283, r = err * Math.sqrt(sim.rnd()), x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, y = groundY(x, z), n = sim.nav.id(x, y, z);
    if (y < 0.1 || n < 0 || !sim.nav.cost[n]) continue;
    believe(sim, p, x, y, z).n++;
    return;
  }
  believe(sim, p, p.x, p.y, p.z).n++;
}

/** Is there light on somebody? */
function lit(sim, p) {
  if (hyp(p.x - FIRE.x, p.z - FIRE.z) < 8.5 && p.y < CAMP_Y + 2.5) return true;
  if (p.in) { // the lamps that still burn in there
    const s = SITES[(p.in >> 4) - 1], L = p.in & 15;
    return !(sim.den[s.id]?.dark > sim.t) && s.lv[L].lamps.some((l) => l.on >= 1 && hyp(l.x - p.x, l.z - p.z) < 4.5);
  }
  let on = false;
  sim.build.around(p.x - 7, p.z - 7, p.x + 7, p.z + 7, (o) => { if (!on && o.t === 'lamp' && !o.off && hyp(o.cx - p.x, o.cz - p.z) < 6.5 && Math.abs(o.cy - p.y) < 3) on = true; });
  if (!on) for (const q of sim.pools) if (q.kind !== 'acid' && hyp(q.x - p.x, q.z - p.z) < 5) return true;
  return on;
}

/** How far off this survivor can be made out. */
function shine(sim, p) {
  const low = p.fl & R.PF.sneak ? S.low : 1;
  if (sim.phase !== 'night' && !p.in) return S.day * low; // inside it is always night
  let r = (S.dark + (hyp(p.vx, p.vz) > 4.4 ? 3 : 0)) * low;
  if (p.dim) return r; // nothing shines in there
  if (p.fl & R.PF.light) r = Math.max(r, S.torch);
  if (lit(sim, p)) r = Math.max(r, S.lamp);
  if (sim.t - (p.flash ?? -9) < 0.8) r = Math.max(r, S.flash);
  return sim.omen === 'fog' ? r * 0.6 : r;
}

/** Four times a second: how loud and how visible everybody is, and what the dead make of it. */
export function senses(sim, dt) {
  if ((sim.sniff = (sim.sniff ?? 0) - dt) > 0) return;
  sim.sniff = 0.25;
  const t = sim.t, night = sim.phase === 'night';
  // the last few, a red moon, or a night that has gone on too long: then there is no hiding
  sim.known = night && (sim.last || sim.omen === 'blood' || t - (sim.nightAt ?? t) > S.long);
  for (const p of sim.players.values()) {
    if (absent(p)) continue;
    const v = hyp(p.vx, p.vz), down = p.state === 'down';
    p.loud = down ? 5 : v < 0.3 ? 0 : p.fl & R.PF.sneak || v < 2.1 ? S.creep : v > 4.4 ? S.run : S.walk;
    p.glow = shine(sim, p);
    p.blood = down || p.hp < R.maxHp(p) * S.wound;
    const seen = sim.known || down || t - (p.eyeT ?? -99) < S.grip;
    if (!p.spot) rumour(sim, p);
    else if (seen) believe(sim, p, p.x, p.y, p.z);
    else if (t - p.rumT > S.every) rumour(sim, p);
    const heat = !sim.hot || !sim.zs.size ? 0 : seen ? 2 : t - (p.eyeT ?? -99) < S.after ? 1 : 0, b = p.blood && !down ? 1 : 0;
    if (heat !== p.heat || b !== p.bled) { p.heat = heat; p.bled = b; sim.emit({ e: 'heat', v: heat, b }, p.id); }
  }
}

function notices(sim, z, p) {
  if (R.ZOMBIES[z.kind]?.blind) return hears(sim, z, p, hyp(p.x - z.x, p.z - z.z) + Math.abs(p.y - z.y) * 1.5);
  if (sim.known || p.state === 'down') return true;
  const dx = p.x - z.x, dz = p.z - z.z, up = Math.abs(p.y - z.y), d = hyp(dx, dz), far = d + up * 1.5;
  if (far < 1.7) return true;
  if (far < (p.loud ?? 0) * (z.st === ST.seek || z.st === ST.lurk ? 1.3 : 1)) return true;
  if (p.blood && far < (HOUNDS.has(z.kind) ? S.hound : S.smell)) return true;
  const to = Math.atan2(dx, dz);
  // a beam that falls on them gives you away wherever they look
  const beam = p.fl & R.PF.light && (sim.phase === 'night' || p.in) && d < S.beam && Math.abs(wrap(to + Math.PI - p.yaw)) < 0.24;
  if (!beam && (d > (p.glow ?? S.day) || (d > 3 && Math.cos(wrap(to - z.yaw)) < 0.08))) return false;
  return seesFar(sim, z, p);
}

/** Does z know where p is at this moment? It looks a few times a second and does not forget at once. */
export function aware(sim, z, p) {
  const t = sim.t;
  if (z.den && R.ZOMBIES[z.kind].chief) { p.eyeT = t; return true; } // nobody hides from the one who keeps the house
  if (z.sureOf !== p.id) { z.sureOf = p.id; z.sure = z.senseT = 0; }
  if (t < (z.senseT ?? 0)) return t < z.sure;
  z.senseT = t + 0.22 + sim.rnd() * 0.14;
  if (notices(sim, z, p)) {
    const fresh = t >= (z.sure ?? 0);
    z.sure = t + (z.smart ? S.clever : S.dull);
    if (fresh && !sim.known && t - (p.eyeT ?? -99) > 6 && p.state === 'alive') { // the first to find you says so
      z.found = t;
      sim.emit({ e: 'spot', id: z.id, a: z.st === ST.lurk ? 1 : 0 }, p.id);
    }
    p.eyeT = t;
  }
  return t < z.sure;
}

/**
 * A noise at a place. r: how far it carries; p: whose doing it was. The dead go to where the
 * noise was, which need not be where you are.
 */
export function noise(sim, x, y, z, r, p = null) {
  let heard = false;
  for (const q of sim.zs.values()) {
    if (q.lap !== undefined) continue;
    const d = hyp(q.x - x, q.z - z);
    if (d > r) continue;
    if (q.den) { // through walls and floors little is left of it
      if (Math.abs(q.y - y) > 3.3) continue;
      if (!q.awake) { if (d < r * 0.2) sim.rouse(q, 0); continue; }
    } else if (q.guard && !q.awake) { if (d < r * 0.55) sim.rouse(q, 0); continue; }
    heard = true;
  }
  if (heard && p && !(sim.t - (p.eyeT ?? -99) < S.grip)) believe(sim, p, x, y, z).n++;
}
