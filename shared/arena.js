/** Boss Duel: one of the ten at once, with everything you need, and nothing at stake. Only alone, never saved. */
import * as R from './rules.js';

/** What you are given against the n-th of them, counted from 0. */
const KIT = [['smg', 2], ['shotgun', 3], ['rifle', 4], ['rifle', 5], ['lmg', 5], ['lmg', 5], ['lmg', 5], ['rifle', 5], ['lmg', 5], ['lmg', 5]];

export function arena(sim, kind) {
  const i = R.BOSS_ORDER.indexOf(kind);
  if (i < 0) return false;
  sim.duel = { kind, t: 0 };
  sim.wave = (i + 1) * 10;
  sim.omen = null;
  sim.saved = null;
  for (const p of sim.players.values()) {
    const [g, lvl] = KIT[i];
    p.guns = { ...p.guns, revolver: Math.min(5, 1 + (i >> 1)), [g]: lvl };
    for (const k of Object.keys(p.guns)) { p.mag[k] = R.WEAPONS[k].mag; if (R.WEAPONS[k].ammo) p.res[k] = 900; }
    p.cur = g;
    Object.assign(p.goods, { medkit: 4 });
    p.armor = 100;
    if (i) Object.assign(p.perks, { hide: 1, tough: 1 });
    p.food = p.water = 100;
    sim.sendInv(p);
  }
  sim.setPhase('dusk', 3);
  return true;
}

/** It is dead. */
export function won(sim) {
  const D = sim.duel;
  if (!D || D.over) return;
  D.over = true;
  sim.queue.length = 0;
  sim.after(4.5, () => { sim.setPhase('over', 0); sim.emit({ e: 'duelwon', kind: D.kind, t: +(sim.t - D.t0).toFixed(1) }, null); });
}
