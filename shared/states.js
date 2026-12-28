/** What a body is doing, as it travels over the network (five bits), and two helpers for angles. */
import { clamp } from './rng.js';
import { KINDS } from './rules.js';

export const ST = {
  move: 0, idle: 1, attack: 2, rise: 3, spit: 4, stagger: 5, down: 6, getup: 7, feign: 8, howl: 9,
  slam: 10, sweep: 11, wind: 12, charge: 13, roar: 14, cast: 15, throw: 16, gone: 17,
  coil: 18, leap: 19, dodge: 20, vault: 21, twirl: 22, hook: 23, haul: 24, choke: 25, bolt: 26, raise: 27, ward: 28, swell: 29, prowl: 30,
};
export const FLAG = { hard: 32, veil: 64, burn: 128 };
export const KI = Object.fromEntries(KINDS.map((k, i) => [k, i]));
export const wrap = (a) => { a %= 6.283185307; return a > Math.PI ? a - 6.283185307 : a < -Math.PI ? a + 6.283185307 : a; };
export const turn = (a, b, m) => { const d = wrap(b - a); return wrap(a + clamp(d, -m, m)); };
