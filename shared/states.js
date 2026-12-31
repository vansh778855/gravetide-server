/** What a body is doing, as it travels over the network (one byte), and two helpers for angles. */
import { clamp } from './rng.js';
import { KINDS } from './rules.js';

export const ST = {
  move: 0, idle: 1, attack: 2, rise: 3, spit: 4, stagger: 5, down: 6, getup: 7, feign: 8, howl: 9,
  slam: 10, sweep: 11, wind: 12, charge: 13, roar: 14, cast: 15, throw: 16, gone: 17,
  coil: 18, leap: 19, dodge: 20, vault: 21, twirl: 22, hook: 23, haul: 24, choke: 25, bolt: 26, raise: 27, ward: 28, swell: 29, prowl: 30,
  aim: 31, shoot: 32, crouch: 33, bash: 34, dig: 35, under: 36, emerge: 37, hurl: 38, grab: 39, doze: 40, climb: 41, order: 42, sneak: 43,
  seek: 44, dash: 45, breathe: 46, wail: 47, lurk: 48, unmask: 49, slip: 50, frozen: 51,
  nest: 52, cling: 53, drop: 54, drag: 55, // under a bed, on the ceiling, down from there, and out from under
  kneel: 56, recoil: 57, finish: 58, rage: 59, // a boss: out of balance, thrown back, struck down, and up once more
  taunt: 60, // look at me, and not behind you
  ride: 61, set: 62, call: 63, rig: 64, sew: 65, open: 66, // on your back, a trap laid, the dead called, a tower turned, a limb put back, a coffin opened
};
/** And what can be seen on it besides, in the bits above the state. */
export const FLAG = { hard: 256, veil: 512, burn: 1024, helm: 2048, shield: 4096, sack: 8192, led: 16384, awake: 32768, mask: 65536, sure: 131072 };
export const STATE = 255;
/** Out of everybody's reach: offline, dead until dawn, or already on board. */
export const absent = (p) => p.gone || p.state === 'dead' || p.state === 'aboard';
export const KI = Object.fromEntries(KINDS.map((k, i) => [k, i]));
export const wrap = (a) => { a %= 6.283185307; return a > Math.PI ? a - 6.283185307 : a < -Math.PI ? a + 6.283185307 : a; };
export const turn = (a, b, m) => { const d = wrap(b - a); return wrap(a + clamp(d, -m, m)); };
