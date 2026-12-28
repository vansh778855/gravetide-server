/** Every number that shapes the game, shared by server and clients. */
export const TITLE = 'GRAVETIDE';
export const TICK = 20;
export const MAX_PLAYERS = 4;

// ----------------------------------------------------------------- weapons --
// spread and kick in degrees; fall: [full damage until, minimum from, minimum share]
export const WEAPONS = {
  pistol: { name: 'M9 Sentry', type: 'Sidearm', dmg: 26, rpm: 330, mag: 12, reload: 1.35, spread: 1.1, ads: 0.35, kick: 0.9, range: 70, fall: [16, 42, 0.55], limb: 0.95, head: 2.2, price: 0, start: Infinity, ammo: 0, zoom: 1.25, blurb: 'Never runs out of spare rounds.' },
  revolver: { name: 'Judge .44', type: 'Sidearm', dmg: 95, rpm: 145, mag: 6, reload: 2.2, spread: 0.8, ads: 0.2, kick: 3.4, range: 90, fall: [26, 60, 0.6], limb: 1.5, head: 2.4, price: 800, start: 30, ammo: 24, ammoPrice: 60, zoom: 1.35, pierce: 2, blurb: 'Slow, loud and very final.' },
  smg: { name: 'Viper 9', type: 'Submachine gun', dmg: 22, rpm: 850, mag: 32, reload: 1.7, spread: 1.9, ads: 0.8, kick: 0.55, range: 60, fall: [12, 34, 0.5], limb: 0.8, head: 1.9, price: 1000, start: 160, ammo: 96, ammoPrice: 70, auto: true, zoom: 1.25, blurb: 'Hoses down runners up close.' },
  shotgun: { name: 'Breaker 12', type: 'Shotgun', dmg: 17, pellets: 9, rpm: 72, mag: 7, reload: 2.6, spread: 4.2, ads: 3.2, kick: 4.2, range: 32, fall: [7, 22, 0.25], limb: 1.5, head: 1.5, price: 1400, start: 35, ammo: 21, ammoPrice: 80, zoom: 1.2, stagger: 1, blurb: 'Clears a doorway in one pull.' },
  rifle: { name: 'Ranger AR', type: 'Assault rifle', dmg: 36, rpm: 680, mag: 30, reload: 1.9, spread: 1.3, ads: 0.28, kick: 0.85, range: 110, fall: [32, 80, 0.6], limb: 1, head: 2.1, price: 2800, start: 180, ammo: 90, ammoPrice: 110, auto: true, zoom: 1.5, blurb: 'Does everything well.' },
  sniper: { name: 'Longshot .308', type: 'Marksman rifle', dmg: 195, rpm: 50, mag: 5, reload: 2.5, spread: 2.6, ads: 0.03, kick: 5.2, range: 200, fall: [120, 200, 0.8], limb: 2, head: 2.8, price: 3800, start: 35, ammo: 20, ammoPrice: 120, zoom: 3.6, scope: true, pierce: 3, stagger: 1, blurb: 'Goes through three of them.' },
  lmg: { name: 'Hailstorm', type: 'Machine gun', dmg: 34, rpm: 760, mag: 100, reload: 4.2, spread: 2.3, ads: 1.0, kick: 0.75, range: 90, fall: [28, 70, 0.6], limb: 0.95, head: 1.8, price: 6000, start: 300, ammo: 200, ammoPrice: 200, auto: true, zoom: 1.3, slow: 0.82, blurb: 'A hundred rounds of arguing.' },
  launcher: { name: 'Thumper 40', type: 'Grenade launcher', dmg: 260, rpm: 58, mag: 6, reload: 3.4, spread: 0.5, ads: 0.3, kick: 4.6, range: 90, fall: [90, 90, 1], limb: 1, head: 1, price: 8500, start: 24, ammo: 12, ammoPrice: 320, zoom: 1.2, projectile: 'shell', blurb: 'For crowds. And for captains.' },
};
export const GUNS = Object.keys(WEAPONS);
/** What a bullet can hit. Limbs are numbered the same way everywhere. */
export const PART = { torso: 0, head: 1, armL: 2, armR: 3, legL: 4, legR: 5 };
export const LIMBS = ['left arm', 'right arm', 'left leg', 'right leg'];
export const oneHanded = (w) => WEAPONS[w].type === 'Sidearm';
export const MELEE = { dmg: 62, range: 2.3, arc: 0.45, time: 0.55, hit: 0.24 };
export const MAX_LEVEL = 5;
export const gunDamage = (id, lvl = 0) => WEAPONS[id].dmg * (1 + 0.25 * lvl);
export const upgradePrice = (id, lvl) => Math.round(((WEAPONS[id].price || 600) * (0.35 + 0.28 * lvl) + 180) / 10) * 10;
export function falloff(id, d) {
  const [a, b, m] = WEAPONS[id].fall;
  return d <= a ? 1 : d >= b ? m : 1 - ((d - a) / (b - a)) * (1 - m);
}

export const BLASTS = {
  shell: { dmg: 260, r: 4.6, core: 1.4, v: 34, g: 12, fuse: 6, contact: true, struct: 0 },
  grenade: { dmg: 230, r: 5.2, core: 1.6, v: 15.5, g: 17, fuse: 2.1, contact: false, struct: 0 },
  molotov: { dmg: 30, r: 3.4, core: 1.5, v: 14, g: 17, fuse: 5, contact: true, burn: 7, dps: 42, struct: 0 },
  bomb: { dmg: 120, r: 3.8, core: 1.3, v: 15, g: 13, fuse: 6, contact: true, struct: 0 },
  scrap: { dmg: 42, r: 3.4, core: 1.2, v: 19, g: 13, fuse: 6, contact: true, struct: 650, foe: true },
  spit: { dmg: 12, r: 1.5, core: 0.8, v: 13, g: 11, fuse: 5, contact: true, struct: 24, foe: true, pool: 2.6 },
  // sorcery: turn is how fast it bends toward its victim, in radians a second
  orb: { dmg: 15, r: 1.3, core: 0.7, v: 8.5, g: 0, fuse: 4.2, contact: true, struct: 40, foe: true, turn: 1.25 },
  star: { dmg: 24, r: 1.5, core: 0.8, v: 10, g: 0, fuse: 4.6, contact: true, struct: 60, foe: true, turn: 1.05 },
  disk: { dmg: 40, r: 1.2, core: 0.9, v: 17, g: 0, fuse: 2.4, contact: true, struct: 380, foe: true },
};

// ------------------------------------------------------------------ market --
export const GOODS = {
  medkit: { name: 'Field medkit', price: 150, max: 5, blurb: 'Heals 70. Gets you back up when you are down.' },
  serum: { name: 'Anti-rot serum', price: 120, max: 4, blurb: 'Cures every infected arm and leg. Use it before the limb dies.' },
  surgery: { name: 'Field surgery', price: 400, blurb: 'Silas brings one dead arm or leg back to life.' },
  armor: { name: 'Plate vest', price: 400, blurb: 'Soaks 60 % of damage. Bites rarely get through.' },
  grenade: { name: 'Frag grenade', price: 200, max: 6, blurb: 'Three-second argument winner.' },
  molotov: { name: 'Molotov', price: 180, max: 6, blurb: 'Seven seconds of burning ground.' },
};
export const MATERIALS = {
  wood: { name: 'Timber', price: 100, n: 50, hp: 300, blurb: 'Cheap and quick. Splinters fast.' },
  stone: { name: 'Stone', price: 180, n: 50, hp: 800, blurb: 'Holds against a crowd.' },
  metal: { name: 'Scrap steel', price: 300, n: 50, hp: 1700, blurb: 'Even bosses need a minute.' },
};
export const MATS = Object.keys(MATERIALS);
export const REPAIR_ALL = { rate: 0.32 }; // dollars per missing hit point

// ---------------------------------------------------------------- building --
export const PIECES = {
  wall: { name: 'Wall', slot: 'E', cost: 10, hp: 1 },
  window: { name: 'Window', slot: 'E', cost: 10, hp: 0.85, note: 'Shoot out through the gap' },
  door: { name: 'Door', slot: 'E', cost: 12, hp: 0.8, note: 'Opens for survivors only' },
  barricade: { name: 'Barricade', slot: 'E', cost: 6, hp: 0.55, note: 'Waist high. Jump it' },
  floor: { name: 'Floor', slot: 'F', cost: 8, hp: 0.7 },
  stairs: { name: 'Stairs', slot: 'C', cost: 12, hp: 0.8, turn: true },
  spikes: { name: 'Spike trap', slot: 'C', fixed: { wood: 14 }, hp: 420, turn: true, note: 'Cuts and slows the dead' },
  lamp: { name: 'Lamp post', slot: 'C', fixed: { wood: 5, metal: 2 }, hp: 160, turn: true, note: 'Lights the dark' },
  aid: { name: 'Aid station', slot: 'C', fixed: { wood: 10, stone: 10 }, cash: 250, hp: 300, turn: true, max: 2, note: 'Heals survivors close by' },
  turret: { name: 'Auto gun', slot: 'C', tower: true, fixed: { metal: 30, stone: 10 }, cash: 500, hp: 600, turn: true, note: 'Fast bullets, one target at a time' },
  flame: { name: 'Fire breather', slot: 'C', tower: true, fixed: { metal: 25, wood: 15 }, cash: 450, hp: 800, turn: true, note: 'Burns everything close in front of it' },
  frost: { name: 'Frost stone', slot: 'C', tower: true, fixed: { stone: 35, metal: 5 }, cash: 600, hp: 900, turn: true, note: 'Slows all of them, later freezes them' },
  harpoon: { name: 'Harpoon', slot: 'C', tower: true, fixed: { wood: 35, metal: 25 }, cash: 700, hp: 600, turn: true, note: 'Slow, far, goes through three. Best against brutes and bosses' },
  mortar: { name: 'Mortar', slot: 'C', tower: true, fixed: { metal: 35, stone: 25 }, cash: 900, hp: 700, turn: true, note: 'Shells crowds far away. Blind up close' },
  coil: { name: 'Storm coil', slot: 'C', tower: true, fixed: { metal: 55, stone: 10 }, cash: 1200, hp: 600, turn: true, note: 'Lightning that jumps from one to the next' },
};

// ------------------------------------------------------------------ towers --
// every: seconds between shots; min: blind spot; cone: half angle of the flame; hits: how many one shot reaches;
// heavy: multiplier against brutes and bosses; freeze: chance per pulse, by level
export const TOWERS = {
  turret: { range: 20, every: 0.18, dmg: 14 },
  flame: { range: 8, every: 0.2, dmg: 9, cone: 0.42, burn: 2 },
  frost: { range: 8.5, every: 1.7, dmg: 9, slow: 2.1, freeze: [0, 0.12, 0.25, 0.4, 0.55] },
  harpoon: { range: 30, every: 2.1, dmg: 200, hits: 3, pin: 1.1, heavy: 1.5 },
  mortar: { range: 36, min: 8, every: 3.6, dmg: 120 },
  coil: { range: 13, every: 1.3, dmg: 44, hits: 3 },
};
export const isTower = (t) => Object.hasOwn(TOWERS, t);
export const TOWER_LEVELS = 5;
const BITE = [1, 1.6, 2.5, 3.8, 5.6];
export const towerDmg = (t, lv = 1) => TOWERS[t].dmg * BITE[lv - 1];
export const towerRange = (t, lv = 1) => TOWERS[t].range * (1 + 0.06 * (lv - 1));
export const towerHits = (t, lv = 1) => (TOWERS[t].hits ?? 1) + Math.floor(lv / 2) * (TOWERS[t].hits ? 1 : 0);
/** Whom a tower shoots first. */
export const AIMS = ['Nearest to it', 'Nearest to the fire', 'Strongest', 'Weakest'];
/** How many towers a camp may have: more ground is won as the nights go by. */
export const towerCap = (w) => Math.min(12, 4 + Math.floor((w - 1) / 3));
/** What raising a tower to level lv costs. */
export function towerPrice(t, lv) {
  const P = PIECES[t], k = [1, 0.9, 1.8, 3.2, 5.5][lv - 1], m = [1, 0.5, 0.8, 1.2, 1.8][lv - 1];
  return { ...Object.fromEntries(Object.entries(P.fixed).map(([a, n]) => [a, Math.ceil(n * m)])), cash: Math.round((P.cash * k) / 50) * 50 };
}
export function pieceCost(type, mat) {
  const p = PIECES[type];
  return p.fixed ? { ...p.fixed, cash: p.cash ?? 0 } : { [mat]: p.cost, cash: 0 };
}
export const pieceHp = (type, mat, lv = 1) => (PIECES[type].fixed ? Math.round(PIECES[type].hp * (1 + 0.45 * ((lv || 1) - 1))) : Math.round(PIECES[type].hp * MATERIALS[mat].hp));

// ------------------------------------------------------------------ zombies --
// reach: distance of a swing; r: body radius; struct: multiplier against walls
// skull: share of its health the head can take (none: one bullet ends it)
// dodge: chance to sidestep when someone draws a bead; vault: climbs windows and barricades
export const ZOMBIES = {
  walker: { name: 'Walker', model: 'walker', hp: 70, spd: [1.25, 1.8], dmg: 9, pay: 12, r: 0.36, h: 1.8, reach: 1.45, cd: 1.0, scale: [0.95, 1.05] },
  fisher: { name: 'Fisherman', model: 'fisher', hp: 115, spd: [1.15, 1.5], dmg: 12, pay: 16, r: 0.4, h: 1.85, reach: 1.45, cd: 1.1, scale: [0.98, 1.08] },
  crawler: { name: 'Crawler', model: 'walker', hp: 48, spd: [0.85, 1.25], dmg: 8, pay: 10, r: 0.42, h: 0.7, reach: 1.35, cd: 1.0, scale: [0.95, 1.0], crawl: true },
  runner: { name: 'Runner', model: 'runner', hp: 56, spd: [4.2, 5.0], dmg: 8, pay: 18, r: 0.34, h: 1.75, reach: 1.45, cd: 0.8, scale: [0.94, 1.02], run: true, dodge: 0.4, vault: true, tip: 'Never stops running. Climbs through windows.' },
  spitter: { name: 'Spitter', model: 'spitter', hp: 92, spd: [1.3, 1.7], dmg: 12, pay: 24, r: 0.4, h: 1.75, reach: 1.4, cd: 3.4, scale: [1, 1.06], ranged: 13, keep: 6.5, tip: 'Throws acid from far away. Keep moving.' },
  brute: { name: 'Brute', model: 'brute', hp: 640, spd: [1.25, 1.5], dmg: 32, pay: 80, r: 0.62, h: 2.4, reach: 2.1, cd: 1.7, scale: [1.34, 1.44], struct: 3, heavy: true, skull: 0.24, tip: 'Thick skull, needs several headshots. Sidestep the charge.' },
  stalker: { name: 'Stalker', model: 'stalker', hp: 66, spd: [6.2, 7.0], dmg: 10, pay: 30, r: 0.4, h: 1.2, reach: 1.55, cd: 1.0, scale: [0.98, 1.06], run: true, fours: true, dodge: 0.75, vault: true, leap: 8.5, tip: 'Faster than you, and it leaps. Shoot it while it crouches.' },
  grappler: { name: 'Grappler', model: 'grappler', hp: 290, spd: [1.5, 1.8], dmg: 17, pay: 60, r: 0.5, h: 2.05, reach: 1.7, cd: 1.3, scale: [1.08, 1.15], struct: 1.6, skull: 0.24, hook: 15, tip: 'Hooks you and reels you in. Shoot off the hook arm.' },
  hexer: { name: 'Hexer', model: 'hexer', hp: 160, spd: [1.9, 2.3], dmg: 14, pay: 65, r: 0.4, h: 2.0, reach: 1.7, cd: 2.4, scale: [1.02, 1.1], magic: 24, keep: 9, floats: true, tip: 'Shields the others and opens portals. Kill it first.' },
  bloater: { name: 'Bloater', model: 'bloater', hp: 190, spd: [1.25, 1.55], dmg: 10, pay: 28, r: 0.55, h: 1.85, reach: 1.5, cd: 1.2, scale: [1.05, 1.14], bursts: true, tip: 'Blows up when shot in the belly. Let it reach its friends first.' },
};
/** The night on which each new horror is sure to show itself. */
export const DEBUT = { 2: 'runner', 3: 'stalker', 4: 'spitter', 5: 'grappler', 6: 'bloater', 7: 'hexer', 8: 'brute' };
export const BURST = { dmg: 30, r: 4.2, dead: 210, struct: 240 };
export const WARD = { share: 0.55, len: 9 };
export const KINDS = [...Object.keys(ZOMBIES), 'captain', 'motherrot', 'ironjaw', 'widow', 'tideking'];

export const BOSSES = {
  captain: { name: 'Captain Morrow', title: 'The Drowned', hp: 5200, spd: 1.75, dmg: 38, r: 0.85, h: 3.2, reach: 3.1, scale: 1.72, pay: 1200, struct: 4, abilities: ['slam', 'anchors', 'charge', 'crew'], moves: ['chop', 'backhand', 'boot', 'onetwo'], hue: 'sea', hint: 'Watch the anchor. Step sideways when he lowers his shoulder.' },
  motherrot: { name: 'Mother Rot', title: 'The Brood Carrier', hp: 12000, spd: 1.35, dmg: 42, r: 1.0, h: 3.1, reach: 2.9, scale: 1.8, pay: 2200, struct: 4, abilities: ['bile', 'leech', 'breath', 'brood'], moves: ['sweep', 'backhand', 'flop', 'onetwo'], hue: 'acid', hint: 'Keep your distance. Break the green cord by hiding behind something.' },
  ironjaw: { name: 'Ironjaw', title: 'The Wreck Eater', hp: 22000, spd: 1.55, dmg: 52, r: 1.05, h: 3.4, reach: 3.2, scale: 1.88, pay: 3400, struct: 6, abilities: ['hurl', 'disks', 'hide', 'quake'], moves: ['onetwo', 'headbutt', 'backhand', 'chop'], hue: 'ember', hint: 'When his plates glow, aim for the head. Jump the shockwave.' },
  widow: { name: 'The Pale Widow', title: 'Who Waits Below', hp: 34000, spd: 3.0, dmg: 46, r: 0.7, h: 3.3, reach: 2.8, scale: 1.7, pay: 4800, struct: 3, abilities: ['storm', 'grip', 'shriek', 'blink', 'veil'], moves: ['scissor', 'whirl', 'attack'], hue: 'crimson', hint: 'Run in circles from her red stars. Leave the ring before it closes.' },
  tideking: { name: 'The Tide King', title: 'Lord of the Drowned', hp: 60000, spd: 1.7, dmg: 64, r: 1.1, h: 3.9, reach: 3.6, scale: 2.05, pay: 9000, struct: 6, abilities: ['surge', 'rift', 'thunder', 'grasp', 'court'], moves: ['thrust', 'whirl', 'chop', 'backhand'], hue: 'gold', hint: 'Leave the marked ground at once. Fight his pull.' },
};
/** Boss blows: [seconds, reach, half arc, damage, shove, contact times...] */
export const MOVES = {
  sweep: [1.3, 0.9, 1.15, 1, 6, 0.5], chop: [1.3, 1.1, 0.55, 1.3, 7, 0.5], backhand: [1.3, 1.0, 1.5, 0.9, 8, 0.52], boot: [1.3, 0.5, 0.6, 1.0, 14, 0.5],
  onetwo: [1.9, 0.8, 0.8, 0.75, 5, 0.35, 0.7], headbutt: [1.3, 0.6, 0.6, 1.5, 11, 0.5], flop: [1.7, 1.3, 3.2, 1.2, 9, 0.57],
  attack: [0.95, 0.7, 0.9, 0.9, 5, 0.47], scissor: [1.3, 0.8, 0.8, 1.3, 7, 0.5], whirl: [1.3, 1.0, 3.2, 1, 8, 0.5], thrust: [1.3, 2.2, 0.38, 1.25, 9, 0.5],
};
export const BOSS_ORDER = ['captain', 'motherrot', 'ironjaw', 'widow', 'tideking'];
export const ABILITY = {
  slam: 'Anchor Slam', charge: 'Riptide Charge', crew: 'Call the Crew', bile: 'Bile Rain', breath: 'Plague Breath', brood: 'Burst Brood',
  hurl: 'Scrap Hurl', hide: 'Iron Hide', quake: 'Quake Stomp', shriek: 'Shriek', blink: 'Blink', veil: 'Shadow Veil',
  anchors: 'Ghost Anchors', leech: 'Life Leech', disks: 'Forge Rings', storm: 'Crimson Storm', grip: 'Crimson Grip', rift: 'Rift Spears',
  surge: 'Tidal Surge', thunder: 'Thunder Call', grasp: 'Drowning Grasp', court: 'Court of the Drowned',
};
export const isBossWave = (w) => w % 10 === 0;
export const bossFor = (w) => BOSS_ORDER[(w / 10 - 1) % BOSS_ORDER.length];
export const bossLap = (w) => Math.floor((w / 10 - 1) / BOSS_ORDER.length);

// ------------------------------------------------------------------- waves --
export const hpScale = (w) => 1 + 0.07 * (w - 1) + (w > 25 ? 0.05 * (w - 25) : 0);
export const dmgScale = (w) => 1 + 0.022 * (w - 1);
export const payScale = (w) => 1 + 0.08 * (w - 1);
export const speedScale = (w) => 1 + Math.min(0.25, 0.007 * (w - 1));
export const clearBonus = (w) => 150 + 50 * w;
export const crowdScale = (n) => 1 + 0.6 * (n - 1);
export const bossScale = (n) => 1 + 0.65 * (n - 1);
export const MAX_ALIVE = 46;

export function waveCount(w, players) {
  const n = Math.min(92, 8 + 2.7 * (w - 1)) * (isBossWave(w) ? 0.55 : 1);
  return Math.round(n * crowdScale(players));
}
export function waveMix(w) {
  const m = [['walker', Math.max(3, 10 - w * 0.24)]], on = (k, from, max, rate) => { if (w > from) m.push([k, Math.min(max, (w - from) * rate)]); };
  if (w >= 2) m.push(['fisher', Math.min(4.6, 1.6 + w * 0.2)]);
  on('runner', 2, 4, 0.6);
  if (w >= 4) m.push(['crawler', 1.2]);
  on('stalker', 3, 3, 0.34);
  on('spitter', 4, 2.8, 0.45);
  on('grappler', 5, 1.5, 0.2);
  on('bloater', 6, 2, 0.3);
  on('hexer', 7, 1.2, 0.16);
  on('brute', 7, 2, 0.24);
  return m;
}

// ------------------------------------------------------------ strange nights --
/** Now and then the night itself is wrong. pay multiplies every kill. */
export const OMENS = {
  blood: { name: 'Blood Moon', sub: 'They are faster tonight. They pay double.', pay: 2, speed: 1.18 },
  fog: { name: 'Dead Fog', sub: 'You will hear them before you see them. Half as much again for each.', pay: 1.5, more: ['stalker', 2.4] },
  hex: { name: 'Night of the Hex', sub: 'Doors open in the dark, close to camp. Half as much again for each.', pay: 1.5, more: ['hexer', 1.4], doors: true },
  swarm: { name: 'The Swarm', sub: 'Small, weak and far too many.', pay: 0.8, count: 1.7, hp: 0.55, more: ['crawler', 3] },
};
/** Which omen hangs over a night, if any. The draw is fixed by the seed so a retry meets the same night. */
export function omenFor(w, roll) {
  if (w < 3 || isBossWave(w) || roll > 0.42) return null;
  const l = w < 5 ? ['blood', 'fog'] : ['blood', 'fog', 'swarm', 'hex'];
  return l[Math.min(l.length - 1, Math.floor((roll / 0.42) * l.length))];
}

// ------------------------------------------------------------------- extras --
/** Three are laid out at every dawn; each survivor keeps one. */
export const PERKS = {
  leech: { name: 'Blood Tithe', icon: 'heart', blurb: 'Every kill heals you by 3.' },
  hands: { name: 'Quick Hands', icon: 'reload', blurb: 'Reload a third faster.' },
  boots: { name: 'Wind Boots', icon: 'boot', blurb: 'Move 12 % faster.' },
  hide: { name: 'Thick Hide', icon: 'vest', blurb: 'Take 20 % less damage.' },
  butcher: { name: 'Butcher', icon: 'melee', blurb: 'Arms and legs come off twice as easily.' },
  storm: { name: 'Storm Caller', icon: 'bolt', blurb: 'Your headshots throw lightning at three more.' },
  ember: { name: 'Ember Rounds', icon: 'molotov', blurb: 'One shot in ten sets them on fire.' },
  bang: { name: 'Big Bang', icon: 'grenade', blurb: 'Your explosions hit 40 % harder and wider.' },
  clean: { name: 'Clean Blood', icon: 'serum', blurb: 'Infection creeps at half the speed.' },
  greed: { name: 'Gravedigger', icon: 'coin', blurb: 'Your kills pay 25 % more.' },
  wind: { name: 'Second Wind', icon: 'up', blurb: 'Once a night you get straight back up.' },
  thorns: { name: 'Iron Thorns', icon: 'thorn', blurb: 'Whatever strikes you is hurt and thrown back.' },
  mason: { name: 'Master Mason', icon: 'build', blurb: 'What you build is 40 % tougher.' },
  frost: { name: 'Cold Iron', icon: 'frost', blurb: 'Your shots slow them down.' },
};
export const rank = (p, k) => p?.perks?.[k] ?? 0;
/** What dead limbs cost a survivor. rot holds one percentage for each of LIMBS. */
export function lame(rot) {
  const d = (rot ?? [0, 0, 0, 0]).map((v) => v >= 100), arms = d[0] + d[1], legs = d[2] + d[3];
  return { arms, legs, off: d, wrong: d[1], spread: [1, 1.5, 2.6][arms], reload: [1, 1.5, 2.2][arms], speed: [1, 0.66, 0.42][legs] };
}
export const reloadTime = (w, p) => WEAPONS[w].reload * [1, 0.7, 0.55][rank(p, 'hands')] * lame(p.rot).reload;
export const pace = (p) => (1 + 0.12 * rank(p, 'boots')) * lame(p.rot).speed;
/** Nightly job for everyone: [text, how many on wave w]. */
export const BOUNTIES = {
  heads: ['headshot kills', (w) => 3 + Math.floor(w * 0.5)],
  limbs: ['arms or legs shot off', (w) => 3 + Math.floor(w * 0.4)],
  blade: ['kills with the blade', (w) => 2 + Math.floor(w * 0.12)],
  streak: ['kills in one streak', (w) => 5 + Math.floor(w * 0.35)],
  blast: ['kills with explosions or fire', (w) => 2 + Math.floor(w * 0.25)],
};
export const bountyPay = (w) => 120 + 30 * w;
/** Kills in a row, each within a few seconds of the last. */
export const STREAK = { gap: 4.5, at: [5, 10, 15, 25, 40, 60], names: ['Killing spree', 'Rampage', 'Unstoppable', 'Reaper', 'Nightmare', 'Legend of the island'], pay: [40, 90, 150, 300, 600, 1200] };
/** Rot in a bitten limb: percent on the first bite, percent per second, chance per blow. */
export const ROT = { first: 10, again: 12, rate: 0.62, day: 0.5, chance: 0.55, armoured: 0.18, cure: 1.6 };

// ------------------------------------------------------------- time of day --
export const PHASES = ['lobby', 'day', 'dusk', 'night', 'dawn', 'over'];
export const DAY_LEN = 110;
export const FIRST_DAY = 170;
export const DUSK_LEN = 12;
export const DAWN_LEN = 9;

export const PLAYER = { hp: 100, r: 0.34, h: 1.8, walk: 3.6, run: 5.9, jump: 5.4, grav: 15, bleed: 26, revive: 3, reviveHp: 45, selfHeal: 3.2, medHeal: 70, armorMax: 100, armorTake: 0.6 };
/** Bits a client reports about its own survivor, passed on to the others. */
export const PF = { ads: 1, sprint: 2, air: 4, ready: 8, build: 16, light: 32 };
export const START = { money: 500, wood: 60, stone: 0, metal: 0 };
export const KIT = { medkit: 1, serum: 1, grenade: 1, molotov: 0 };
export const COLORS = [0x3f7fd0, 0xd0662f, 0x4aa35a, 0xb9a23a];
