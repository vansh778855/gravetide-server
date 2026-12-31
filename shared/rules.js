/** Every number that shapes the game, shared by server and clients. */
export const TITLE = 'GRAVETIDE';
export const TICK = 20;
export const MAX_PLAYERS = 6;

// ----------------------------------------------------------------- weapons --
// spread and kick in degrees; fall: [full damage until, minimum from, minimum share]
export const WEAPONS = {
  pistol: { name: 'M9 Sentry', type: 'Sidearm', loud: 34, dmg: 26, rpm: 330, mag: 12, reload: 1.35, spread: 1.1, ads: 0.35, kick: 0.9, range: 70, fall: [16, 42, 0.55], limb: 0.95, head: 2.2, price: 0, start: Infinity, ammo: 0, zoom: 1.25, blurb: 'Never runs out of spare rounds.' },
  revolver: { name: 'Judge .44', type: 'Sidearm', loud: 48, dmg: 95, rpm: 145, mag: 6, reload: 2.2, spread: 0.8, ads: 0.2, kick: 3.4, range: 90, fall: [26, 60, 0.6], limb: 1.5, head: 2.4, price: 800, start: 30, ammo: 24, ammoPrice: 60, zoom: 1.35, pierce: 2, blurb: 'Slow, loud and very final.' },
  sawnoff: { name: 'Twin Stub', type: 'Sidearm', loud: 54, dmg: 19, pellets: 14, rpm: 210, mag: 2, reload: 1.75, spread: 7.2, ads: 5.8, kick: 6, range: 20, fall: [4, 14, 0.15], limb: 1.6, head: 1.4, price: 900, start: 24, ammo: 16, ammoPrice: 60, zoom: 1.1, stagger: 1, blurb: 'Two barrels in one hand. Up close, only.' },
  smg: { name: 'Viper 9', type: 'Submachine gun', loud: 38, dmg: 22, rpm: 850, mag: 32, reload: 1.7, spread: 1.9, ads: 0.8, kick: 0.55, range: 60, fall: [12, 34, 0.5], limb: 0.8, head: 1.9, price: 1000, start: 160, ammo: 96, ammoPrice: 70, auto: true, zoom: 1.25, blurb: 'Hoses down runners up close.' },
  shotgun: { name: 'Breaker 12', type: 'Shotgun', loud: 52, dmg: 17, pellets: 9, rpm: 72, mag: 7, reload: 2.6, spread: 4.2, ads: 3.2, kick: 4.2, range: 32, fall: [7, 22, 0.25], limb: 1.5, head: 1.5, price: 1400, start: 35, ammo: 21, ammoPrice: 80, zoom: 1.2, stagger: 1, blurb: 'Clears a doorway in one pull.' },
  crossbow: { name: 'Nightjar', type: 'Crossbow', loud: 7, dmg: 165, rpm: 66, mag: 5, reload: 2.8, spread: 1.5, ads: 0.08, kick: 1.3, range: 95, fall: [60, 95, 0.85], limb: 1.7, head: 3.2, price: 2200, start: 40, ammo: 20, ammoPrice: 90, zoom: 1.7, pierce: 2, stagger: 1, bolt: true, blurb: 'Silent. The next one never hears it.' },
  rifle: { name: 'Ranger AR', type: 'Assault rifle', loud: 48, dmg: 36, rpm: 680, mag: 30, reload: 1.9, spread: 1.3, ads: 0.28, kick: 0.85, range: 110, fall: [32, 80, 0.6], limb: 1, head: 2.1, price: 2800, start: 180, ammo: 90, ammoPrice: 110, auto: true, zoom: 1.5, blurb: 'Does everything well.' },
  dmr: { name: 'Sexton 14', type: 'Marksman rifle', loud: 55, dmg: 88, rpm: 260, mag: 12, reload: 2.1, spread: 1.8, ads: 0.06, kick: 2.2, range: 150, fall: [70, 140, 0.75], limb: 1.4, head: 2.6, price: 3300, start: 72, ammo: 36, ammoPrice: 110, zoom: 2.2, pierce: 2, blurb: 'One pull, one grave.' },
  sniper: { name: 'Longshot .308', type: 'Sniper rifle', loud: 62, dmg: 195, rpm: 50, mag: 5, reload: 2.5, spread: 2.6, ads: 0.03, kick: 5.2, range: 200, fall: [120, 200, 0.8], limb: 2, head: 2.8, price: 3800, start: 35, ammo: 20, ammoPrice: 120, zoom: 3.6, scope: true, pierce: 3, stagger: 1, blurb: 'Goes through three of them.' },
  autoshot: { name: 'Riot 20', type: 'Drum shotgun', loud: 54, dmg: 14, pellets: 8, rpm: 235, mag: 20, reload: 3.3, spread: 5, ads: 4, kick: 2.4, range: 30, fall: [7, 20, 0.25], limb: 1.3, head: 1.4, price: 5000, start: 100, ammo: 40, ammoPrice: 130, auto: true, zoom: 1.2, stagger: 1, blurb: 'Twenty shells without a pause.' },
  flamer: { name: 'Brimstone', type: 'Flamethrower', loud: 26, dmg: 13, rpm: 600, mag: 90, reload: 3.4, spread: 5, ads: 4, kick: 0.1, range: 10.5, fall: [7, 10.5, 0.5], limb: 0.6, head: 1, price: 5400, start: 270, ammo: 180, ammoPrice: 150, auto: true, zoom: 1.1, slow: 0.92, flame: true, blurb: 'Burns everyone in front of you at once.' },
  lmg: { name: 'Hailstorm', type: 'Machine gun', loud: 56, dmg: 34, rpm: 760, mag: 100, reload: 4.2, spread: 2.3, ads: 1.0, kick: 0.75, range: 90, fall: [28, 70, 0.6], limb: 0.95, head: 1.8, price: 6000, start: 300, ammo: 200, ammoPrice: 200, auto: true, zoom: 1.3, slow: 0.82, blurb: 'A hundred rounds of arguing.' },
  launcher: { name: 'Thumper 40', type: 'Grenade launcher', loud: 40, dmg: 260, rpm: 58, mag: 6, reload: 3.4, spread: 0.5, ads: 0.3, kick: 4.6, range: 90, fall: [90, 90, 1], limb: 1, head: 1, price: 8500, start: 24, ammo: 12, ammoPrice: 320, zoom: 1.2, projectile: 'shell', blurb: 'For crowds. And for captains.' },
  arc: { name: 'Storm Coil', type: 'Arc gun', loud: 40, dmg: 115, rpm: 130, mag: 20, reload: 2.6, spread: 0.9, ads: 0.4, kick: 1.4, range: 45, fall: [30, 45, 0.7], limb: 0.6, head: 1.5, price: 9500, start: 60, ammo: 40, ammoPrice: 260, zoom: 1.3, stagger: 1, arc: 3, blurb: 'Lightning that jumps to the three next to them.' },
};
export const GUNS = Object.keys(WEAPONS);
/** What a bullet can hit. Limbs are numbered the same way everywhere. */
export const PART = { torso: 0, head: 1, armL: 2, armR: 3, legL: 4, legR: 5 };
export const LIMBS = ['left arm', 'right arm', 'left leg', 'right leg'];
export const oneHanded = (w) => WEAPONS[w].type === 'Sidearm';
/** Is this part screwed to that gun of theirs? */
export const fitted = (p, w, k) => !!p?.mods?.[w]?.includes(k);
/** What can be screwed to a gun at the workbench, once somebody has found the parts for it. */
export const MODS = {
  hush: { name: 'Silencer', parts: 3, metal: 10, blurb: 'They only hear it from close by, and see no flash.' },
  laser: { name: 'Laser', parts: 2, metal: 6, blurb: 'Much steadier from the hip. You see where it will hit.' },
  mag: { name: 'Big magazine', parts: 2, metal: 12, blurb: 'Half as many rounds again.' },
};
const FITS = { pistol: ['hush', 'laser', 'mag'], revolver: ['laser'], sawnoff: ['laser'], smg: ['hush', 'laser', 'mag'], shotgun: ['laser', 'mag'], crossbow: ['laser', 'mag'], rifle: ['hush', 'laser', 'mag'], dmr: ['hush', 'laser', 'mag'], sniper: ['hush', 'mag'], autoshot: ['laser', 'mag'], flamer: ['mag'], lmg: ['laser', 'mag'], launcher: ['laser'], arc: ['mag'] };
export const fits = (w, k) => Object.hasOwn(FITS, w) && FITS[w].includes(k);
export const PARTS_MAX = 20;
/** Rounds in a full magazine of theirs. */
export const magOf = (p, w) => (fitted(p, w, 'mag') ? Math.ceil(WEAPONS[w].mag * 1.5) : WEAPONS[w].mag);
/** Only what makes sense, from a save or from the network. */
export const goodMods = (m) => Object.fromEntries(Object.entries(m && typeof m === 'object' ? m : {}).filter(([w, l]) => Object.hasOwn(FITS, w) && Array.isArray(l)).map(([w, l]) => [w, FITS[w].filter((k) => l.includes(k))]).filter(([, l]) => l.length));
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
  bottle: { dmg: 14, r: 2.6, core: 1.2, v: 13, g: 14, fuse: 5, contact: true, struct: 90, foe: true, fire: 5 },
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
  axe: { name: 'Woodcutter\u2019s axe', price: 220, once: true, blurb: 'Fells a tree in half the blows, and bites deeper into the dead.' },
  rod: { name: 'Fishing rod', price: 90, once: true, blurb: 'Stand by any water and cast. Fish is the best meal there is.' },
};
export const MATERIALS = {
  wood: { name: 'Timber', price: 100, n: 50, hp: 300, blurb: 'Cheap and quick. Splinters fast.' },
  stone: { name: 'Stone', price: 180, n: 50, hp: 800, blurb: 'Holds against a crowd.' },
  brick: { name: 'Bricks', price: 240, n: 50, hp: 1250, blurb: 'Stronger than stone, and the warmest-looking house on the island.' },
  metal: { name: 'Scrap steel', price: 300, n: 50, hp: 1700, blurb: 'Even bosses need a minute.' },
};
export const MATS = Object.keys(MATERIALS);
export const REPAIR_ALL = { rate: 0.32 }; // dollars per missing hit point

// ---------------------------------------------------------------- building --
export const PIECES = {
  wall: { name: 'Wall', slot: 'E', cost: 10, hp: 1 },
  window: { name: 'Window', slot: 'E', cost: 10, hp: 0.85, note: 'Shoot out through the gap' },
  glass: { name: 'Glass window', slot: 'E', cost: 12, hp: 0.5, note: 'A wide view. Glass does not hold them long' },
  door: { name: 'Door', slot: 'E', cost: 12, hp: 0.8, note: 'Opens for survivors only' },
  floor: { name: 'Floor', slot: 'F', cost: 8, hp: 0.7 },
  roof: { name: 'Roof', slot: 'R', cost: 7, hp: 0.6, note: 'Lay it over the walls. It finds its own shape' },
  stairs: { name: 'Stairs', slot: 'C', cost: 12, hp: 0.8, turn: true, climb: true },
  ladder: { name: 'Loft ladder', slot: 'C', cost: 6, hp: 0.5, turn: true, climb: true, note: 'Steep, but half the room stays free' },
  pillar: { name: 'Pillar', slot: 'V', cost: 4, hp: 0.7, note: 'Holds up a balcony or a porch without a wall' },
  fence: { name: 'Fence', slot: 'E', cost: 5, hp: 0.4, low: true, note: 'Round a garden, or as a railing upstairs' },
  gate: { name: 'Gate', slot: 'E', cost: 7, hp: 0.4, low: true, note: 'A piece of fence that opens for survivors' },
  barricade: { name: 'Barricade', slot: 'E', cost: 6, hp: 0.55, low: true, note: 'Waist high. Jump it' },
  spikes: { name: 'Spike trap', slot: 'C', fixed: { wood: 16 }, hp: 260, turn: true, note: 'Slows the dead and cuts them. The clever ones learn to walk round it' },
  lamp: { name: 'Lamp post', slot: 'C', fixed: { wood: 5, metal: 2 }, hp: 160, turn: true, note: 'Lights the dark' },
  aid: { name: 'Aid station', slot: 'C', fixed: { wood: 10, stone: 10 }, cash: 300, hp: 300, turn: true, dear: 0.8, note: 'Heals survivors close by' },
  turret: { name: 'Auto gun', slot: 'C', tower: true, fixed: { metal: 30, stone: 10 }, cash: 500, hp: 600, turn: true, note: 'Fast bullets, one target at a time' },
  flame: { name: 'Fire breather', slot: 'C', tower: true, fixed: { metal: 25, wood: 15 }, cash: 450, hp: 800, turn: true, note: 'Burns everything close in front of it' },
  frost: { name: 'Frost stone', slot: 'C', tower: true, fixed: { stone: 35, metal: 5 }, cash: 600, hp: 900, turn: true, note: 'Slows all of them, later freezes them' },
  harpoon: { name: 'Harpoon', slot: 'C', tower: true, fixed: { wood: 35, metal: 25 }, cash: 700, hp: 600, turn: true, note: 'Slow, far, goes through three. Best against brutes and bosses' },
  mortar: { name: 'Mortar', slot: 'C', tower: true, fixed: { metal: 35, stone: 25 }, cash: 900, hp: 700, turn: true, note: 'Shells crowds far away. Blind up close' },
  coil: { name: 'Storm coil', slot: 'C', tower: true, fixed: { metal: 55, stone: 10 }, cash: 1200, hp: 600, turn: true, note: 'Lightning that jumps from one to the next' },
  // home: things to live with. ground: only on bare earth
  plot: { name: 'Farm bed', slot: 'C', home: 'farm', fixed: { wood: 8 }, hp: 200, turn: true, ground: true, note: 'Plant a seed, water it, pull the weeds' },
  barrel: { name: 'Rain barrel', slot: 'C', home: 'farm', fixed: { wood: 12, metal: 2 }, hp: 240, turn: true, note: 'Catches drinking water, faster in the rain' },
  well: { name: 'Well', slot: 'C', home: 'farm', fixed: { stone: 45, wood: 10 }, hp: 900, turn: true, ground: true, note: 'Clean water that never runs dry' },
  stove: { name: 'Stove', slot: 'C', home: 'home', fixed: { stone: 20, metal: 8 }, hp: 420, turn: true, note: 'Cooks twice as fast as the campfire' },
  bed: { name: 'Bed', slot: 'C', home: 'home', fixed: { wood: 22 }, cash: 60, hp: 240, turn: true, note: 'Sleep to heal and rest. You come back here at dawn' },
  cupboard: { name: 'Cupboard', slot: 'C', home: 'home', fixed: { wood: 16 }, hp: 240, turn: true, store: 60, note: 'Keeps food and seeds for everyone' },
  chest: { name: 'Chest', slot: 'C', home: 'home', fixed: { wood: 14, metal: 4 }, hp: 420, turn: true, store: 40, note: 'Keeps anything you carry for everyone' },
  table: { name: 'Table', slot: 'C', home: 'home', fixed: { wood: 14 }, hp: 200, turn: true, note: 'Eat here and every meal goes further' },
  bench: { name: 'Workbench', slot: 'C', home: 'home', fixed: { wood: 24, metal: 8 }, hp: 320, turn: true, note: 'Make grenades, bandages and rounds from scrap' },
  radio: { name: 'Radio', slot: 'C', home: 'home', fixed: { metal: 12, wood: 6 }, cash: 150, hp: 180, turn: true, note: 'Tells you what is coming tonight' },
  // deco: slot D stands wherever you like, slot H hangs on one side of a wall. foot: half its width, half its depth, height
  // on: what it hangs on; dye: cloth that takes colour; many: there is more than one of it to choose from
  sofa: { name: 'Sofa', slot: 'D', home: 'deco', foot: [1.0, 0.44, 0.82], fixed: { wood: 14 }, cash: 160, hp: 260, turn: true, dye: true, note: 'Room for two, in any colour' },
  armchair: { name: 'Armchair', slot: 'D', home: 'deco', foot: [0.46, 0.44, 0.95], fixed: { wood: 9 }, cash: 90, hp: 200, turn: true, dye: true, note: 'Best next to a fire' },
  chair: { name: 'Chair', slot: 'D', home: 'deco', foot: [0.23, 0.24, 0.92], fixed: { wood: 4 }, hp: 90, turn: true, note: 'A table wants a few of these' },
  shelf: { name: 'Bookshelf', slot: 'D', home: 'deco', foot: [0.6, 0.18, 2.0], fixed: { wood: 18 }, cash: 60, hp: 240, turn: true, note: 'Somebody saved the books' },
  hearth: { name: 'Fireplace', slot: 'D', home: 'deco', foot: [0.85, 0.32, 2.7], fixed: { stone: 25, wood: 5 }, cash: 180, hp: 700, turn: true, note: 'Warmth, light and a place to cook' },
  carpet: { name: 'Carpet', slot: 'D', home: 'deco', foot: [1.3, 0.9, 0.03], flat: true, fixed: { wood: 1 }, cash: 90, hp: 120, turn: true, dye: true, note: 'Goes under everything else' },
  candles: { name: 'Candles', slot: 'D', home: 'deco', foot: [0.24, 0.24, 0.75], fixed: { wood: 3 }, cash: 25, hp: 60, turn: true, note: 'A small light keeps the fear away' },
  plant: { name: 'Potted palm', slot: 'D', home: 'deco', foot: [0.24, 0.24, 1.5], fixed: { stone: 2 }, cash: 40, hp: 80, turn: true, note: 'Something here is alive' },
  clock: { name: 'Tall clock', slot: 'D', home: 'deco', foot: [0.27, 0.19, 2.1], fixed: { wood: 12, metal: 2 }, cash: 220, hp: 200, turn: true, note: 'It strikes when night falls' },
  curtain: { name: 'Curtains', slot: 'H', on: 'open', home: 'deco', fixed: { wood: 2 }, cash: 50, hp: 80, dye: true, note: 'On a window. Drawn, nothing outside sees you' },
  sconce: { name: 'Wall candle', slot: 'H', on: 'wall', home: 'deco', fixed: { metal: 2 }, cash: 30, hp: 80, note: 'Light that needs no room' },
  picture: { name: 'Painting', slot: 'H', on: 'wall', home: 'deco', fixed: { wood: 3 }, cash: 75, hp: 80, many: true, note: 'Turn it to choose another one' },
  trophy: { name: 'Trophy', slot: 'H', on: 'wall', home: 'deco', fixed: { wood: 8 }, hp: 200, many: true, note: 'The head of a boss you have beaten' },
};

// ------------------------------------------------------------------ towers --
// every: seconds between shots; min: blind spot; cone: half angle of the flame; hits: how many one shot reaches;
// heavy: multiplier against brutes and bosses; freeze: chance per pulse, by level
// use: share of its ammunition one shot takes, in percent
export const TOWERS = {
  turret: { range: 17, every: 0.2, dmg: 6.5, use: 0.3 },
  flame: { range: 7, every: 0.2, dmg: 4.2, cone: 0.4, burn: 0.9, use: 0.4 },
  frost: { range: 7.5, every: 1.9, dmg: 3, slow: 1.5, freeze: [0, 0.05, 0.10, 0.16, 0.24], use: 1.5 },
  harpoon: { range: 27, every: 2.7, dmg: 88, hits: 2, pin: 0.8, heavy: 1.6, use: 2.4 },
  mortar: { range: 34, min: 9, every: 4.4, dmg: 52, use: 3.6 },
  coil: { range: 11, every: 1.6, dmg: 19, hits: 2, use: 2 },
};
export const isTower = (t) => Object.hasOwn(TOWERS, t);
export const TOWER_LEVELS = 5;
const BITE = [1, 1.35, 1.75, 2.2, 2.75];
export const towerDmg = (t, lv = 1) => TOWERS[t].dmg * BITE[lv - 1];
export const towerRange = (t, lv = 1) => TOWERS[t].range * (1 + 0.06 * (lv - 1));
export const towerHits = (t, lv = 1) => (TOWERS[t].hits ?? 1) + Math.floor(lv / 2) * (TOWERS[t].hits ? 1 : 0);
/** Whom a tower shoots first. */
export const AIMS = ['Nearest to it', 'Nearest to the fire', 'Strongest', 'Weakest'];
/** Every tower already standing makes the next one dearer. */
export const dearer = (t, n) => 1 + n * (PIECES[t].tower ? 0.35 : PIECES[t].dear ?? 0);
/** Steel that fills an empty tower up again. */
export const FEED = 6;
export const feedCost = (p) => ({ metal: Math.max(1, Math.ceil((FEED * (100 - p.am)) / 100)) });
/** What raising a tower to level lv costs. */
export function towerPrice(t, lv) {
  const P = PIECES[t], k = [1, 0.9, 1.8, 3.2, 5.5][lv - 1], m = [1, 0.5, 0.8, 1.2, 1.8][lv - 1];
  return { ...Object.fromEntries(Object.entries(P.fixed).map(([a, n]) => [a, Math.ceil(n * m)])), cash: Math.round((P.cash * k) / 50) * 50 };
}
/** n: how many towers, or how many of this very thing, already stand. */
export function pieceCost(type, mat, n = 0) {
  const p = PIECES[type];
  return p.fixed ? { ...p.fixed, cash: Math.round(((p.cash ?? 0) * dearer(type, n)) / 10) * 10 } : { [mat]: p.cost, cash: 0 };
}
export const pieceHp = (type, mat, lv = 1) => (PIECES[type].fixed ? Math.round(PIECES[type].hp * (1 + 0.45 * ((lv || 1) - 1))) : Math.round(PIECES[type].hp * MATERIALS[mat].hp));

// ------------------------------------------------------------------ zombies --
// reach: distance of a swing; r: body radius; struct: multiplier against walls
// skull: share of its health the head can take (none: one bullet ends it)
// dodge: chance to sidestep when someone draws a bead; vault: climbs windows and barricades
// breaks: goes through walls. The others only get through doors, windows and barricades
// dash: chance to throw itself out of the line of fire
export const ZOMBIES = {
  walker: { name: 'Walker', model: 'walker', hp: 70, spd: [1.45, 2.25], dmg: 9, pay: 12, r: 0.36, h: 1.8, reach: 1.45, cd: 1.0, scale: [0.95, 1.05] },
  fisher: { name: 'Fisherman', model: 'fisher', hp: 115, spd: [1.3, 1.8], dmg: 12, pay: 16, r: 0.4, h: 1.85, reach: 1.45, cd: 1.1, scale: [0.98, 1.08] },
  crawler: { name: 'Crawler', model: 'walker', hp: 48, spd: [0.85, 1.25], dmg: 8, pay: 10, r: 0.42, h: 0.7, reach: 1.35, cd: 1.0, scale: [0.95, 1.0], crawl: true },
  runner: { name: 'Runner', model: 'runner', hp: 56, spd: [4.2, 5.0], dmg: 8, pay: 18, r: 0.34, h: 1.75, reach: 1.45, cd: 0.8, scale: [0.94, 1.02], run: true, dodge: 0.4, dash: 0.55, vault: true, tip: 'Never stops running. Climbs through windows.' },
  spitter: { name: 'Spitter', model: 'spitter', hp: 92, spd: [1.3, 1.7], dmg: 12, pay: 24, r: 0.4, h: 1.75, reach: 1.4, cd: 3.4, scale: [1, 1.06], ranged: 13, keep: 6.5, tip: 'Throws acid from far away. Keep moving.' },
  brute: { name: 'Brute', model: 'brute', hp: 640, spd: [1.25, 1.5], dmg: 32, pay: 80, r: 0.62, h: 2.4, reach: 2.1, cd: 1.7, scale: [1.34, 1.44], struct: 3, breaks: true, heavy: true, skull: 0.24, tip: 'Thick skull, needs several headshots. Sidestep the charge.' },
  stalker: { name: 'Stalker', model: 'stalker', hp: 66, spd: [6.2, 7.0], dmg: 10, pay: 30, r: 0.4, h: 1.2, reach: 1.55, cd: 1.0, scale: [0.98, 1.06], run: true, fours: true, dodge: 0.75, dash: 0.8, vault: true, leap: 8.5, tip: 'Faster than you, and it leaps. Shoot it while it crouches.' },
  grappler: { name: 'Grappler', model: 'grappler', hp: 290, spd: [1.5, 1.8], dmg: 17, pay: 60, r: 0.5, h: 2.05, reach: 1.7, cd: 1.3, scale: [1.08, 1.15], struct: 1.6, skull: 0.24, hook: 15, tip: 'Hooks you and reels you in. Shoot off the hook arm.' },
  hexer: { name: 'Hexer', model: 'hexer', hp: 160, spd: [1.9, 2.3], dmg: 14, pay: 65, r: 0.4, h: 2.0, reach: 1.7, cd: 2.4, scale: [1.02, 1.1], magic: 24, keep: 9, floats: true, tip: 'Shields the others and opens portals. Kill it first.' },
  bloater: { name: 'Bloater', model: 'bloater', hp: 190, spd: [1.25, 1.55], dmg: 10, pay: 28, r: 0.55, h: 1.85, reach: 1.5, cd: 1.2, scale: [1.05, 1.14], bursts: true, tip: 'Blows up when shot in the belly. Let it reach its friends first.' },
  gunner: { name: 'Deserter', model: 'soldier', hp: 110, spd: [1.9, 2.3], dmg: 4.5, pay: 46, r: 0.36, h: 1.82, reach: 1.45, cd: 1.6, scale: [0.98, 1.04], rifle: 27, keep: 10.5, tip: 'A soldier who still remembers his rifle. Break his line of sight, or shoot off the gun arm.' },
  bulwark: { name: 'Bulwark', model: 'soldier', hp: 230, spd: [1.4, 1.6], dmg: 17, pay: 58, r: 0.46, h: 1.9, reach: 1.65, cd: 1.3, scale: [1.08, 1.14], shield: 480, struct: 2, tip: 'Its shield stops bullets and the others walk behind it. Go round it, aim at the legs, or use fire.' },
  alpha: { name: 'Alpha', model: 'alpha', hp: 430, spd: [2.5, 2.9], dmg: 19, pay: 120, r: 0.45, h: 2.0, reach: 1.75, cd: 1.1, scale: [1.16, 1.24], skull: 0.3, struct: 1.6, dodge: 0.45, dash: 0.6, leads: 18, leap: 7, tip: 'It thinks for all of them. Kill it and the pack falls apart.' },
  digger: { name: 'Burrower', model: 'digger', hp: 135, spd: [1.7, 2.0], dmg: 13, pay: 40, r: 0.42, h: 1.5, reach: 1.55, cd: 1.0, scale: [1, 1.08], digs: true, tip: 'Walls mean nothing to it. Watch for earth that moves.' },
  firebug: { name: 'Arsonist', model: 'fisher', hp: 115, spd: [1.7, 2.0], dmg: 12, pay: 42, r: 0.4, h: 1.85, reach: 1.45, cd: 4.2, scale: [0.98, 1.05], hurls: 14, keep: 7, char: true, tip: 'Throws fire at timber and at crops. Stone does not burn.' },
  thief: { name: 'Scavenger', model: 'runner', hp: 64, spd: [4.5, 5.1], dmg: 5, pay: 55, r: 0.34, h: 1.72, reach: 1.4, cd: 0.9, scale: [0.92, 0.98], run: true, dodge: 0.55, dash: 0.55, vault: true, steals: true, tip: 'It wants your food, not you. Drop it before it gets away.' },
  wailer: { name: 'Wailer', model: 'wailer', hp: 95, spd: [2.4, 2.7], dmg: 9, pay: 62, r: 0.36, h: 2.0, reach: 1.5, cd: 1.2, scale: [1.0, 1.05], wails: 60, keep: 15, tip: 'It breathes in, then it screams, and every one of them comes. Kill it before it breathes in.' },
  mimic: { name: 'Mimic', model: 'stalker', hp: 230, spd: [5.6, 6.2], dmg: 17, pay: 110, r: 0.4, h: 1.3, reach: 1.6, cd: 0.9, scale: [1.16, 1.22], run: true, fours: true, dash: 0.7, leap: 8, vault: true, masks: true, tip: 'It wears the face of a friend. A friend carries a torch and makes a sound when walking. This does not.' },
  // the ones who come later (newdead.js). own: has a way of its own and leaves the pack to its games; out: only under the open sky
  officer: { name: 'Officer', model: 'officer', hp: 250, spd: [2.3, 2.6], dmg: 26, pay: 75, r: 0.38, h: 1.86, reach: 2.0, cd: 1.5, scale: [1.03, 1.08], swing: 1.05, skull: 0.3, own: true, tip: 'His sword stops your bullets. Block just as he strikes, then shoot while he reels.' },
  listener: { name: 'Listener', model: 'listener', hp: 260, spd: [4.7, 5.3], dmg: 29, pay: 90, r: 0.38, h: 1.95, reach: 1.7, cd: 0.9, scale: [1.06, 1.12], run: true, blind: true, own: true, tip: 'It is blind, but it hears everything. Creep or stand still, and let it walk past.' },
  clinger: { name: 'Clinger', model: 'clinger', hp: 85, spd: [4.0, 4.6], dmg: 11, pay: 60, r: 0.32, h: 1.1, reach: 1.3, cd: 1.1, scale: [0.8, 0.86], run: true, fours: true, leap: 7, clings: true, dash: 0.4, own: true, tip: 'It jumps on your back and covers your eyes. Swing your blade to throw it off.' },
  poacher: { name: 'Poacher', model: 'poacher', hp: 170, spd: [2.6, 2.9], dmg: 20, pay: 75, r: 0.4, h: 1.85, reach: 1.7, cd: 1.1, scale: [1.02, 1.08], keep: 9, own: true, out: true, tip: 'He lays iron traps where you like to walk. Look at the ground, and set them off with your blade.' },
  gravecaller: { name: 'Gravecaller', model: 'gravecaller', hp: 240, spd: [1.9, 2.2], dmg: 15, pay: 120, r: 0.4, h: 2.05, reach: 1.6, cd: 1.3, scale: [1.08, 1.14], keep: 15, own: true, out: true, tip: 'It wakes those you have killed. Kill it and they all fall again. The burnt do not get up.' },
  gloom: { name: 'Gloom', model: 'gloom', hp: 300, spd: [2.5, 2.8], dmg: 25, pay: 95, r: 0.4, h: 2.1, reach: 1.75, cd: 1.1, scale: [1.1, 1.18], own: true, tip: 'No torch burns near it. When your light fails, step back. It cannot stand fire.' },
  stitched: { name: 'Stitched', model: 'stitched', hp: 420, spd: [2.0, 2.3], dmg: 27, pay: 85, r: 0.5, h: 2.05, reach: 1.8, cd: 1.2, scale: [1.14, 1.2], skull: 0.3, own: true, tip: 'Two dead men in one skin. Shot, it comes apart and both go on. Fire and blasts finish both.' },
  torn: { name: 'Torn Half', model: 'stitched', hp: 105, spd: [3.9, 4.4], dmg: 15, pay: 30, r: 0.34, h: 1.75, reach: 1.45, cd: 0.8, scale: [0.9, 0.94], run: true, own: true },
  saboteur: { name: 'Saboteur', model: 'saboteur', hp: 150, spd: [3.6, 4.0], dmg: 15, pay: 100, r: 0.36, h: 1.8, reach: 1.5, cd: 1.0, scale: [0.98, 1.04], run: true, dash: 0.55, own: true, out: true, tip: 'He turns your towers against you. Kill him and they are yours again.' },
  surgeon: { name: 'Surgeon', model: 'surgeon', hp: 260, spd: [2.7, 3.0], dmg: 17, pay: 130, r: 0.38, h: 1.95, reach: 1.6, cd: 0.9, scale: [1.05, 1.1], keep: 11, rots: true, own: true, tip: 'She sews the others together again, and every cut of hers goes bad. Kill her first.' },
  shellback: { name: 'Shellback', model: 'shellback', hp: 620, spd: [1.5, 1.7], dmg: 34, pay: 140, r: 0.6, h: 1.85, reach: 2.0, cd: 1.6, scale: [1.24, 1.32], heavy: true, struct: 2.6, breaks: true, skull: 0.4, own: true, out: true, swing: 1.6, tip: 'No bullet breaks the shell. Shoot the legs, shoot when it lifts its arms, or turn it over with a grenade.' },
  shade: { name: 'Shade', model: 'shade', hp: 230, spd: [2.9, 3.3], dmg: 28, pay: 130, r: 0.36, h: 2.0, reach: 1.75, cd: 1.7, scale: [1.06, 1.12], swing: 1.2, own: true, tip: 'Bullets go through it until it strikes. Dodge the blow, then shoot. Fire always hurts it.' },
  pallbearer: { name: 'Pallbearer', model: 'pallbearer', hp: 1050, spd: [1.4, 1.6], dmg: 40, pay: 220, r: 0.6, h: 2.35, reach: 2.2, cd: 1.7, scale: [1.3, 1.38], heavy: true, struct: 3, breaks: true, skull: 0.26, own: true, out: true, swing: 1.6, tip: 'There are four more in his coffin. Kill him from far away, before he opens it.' },
  flow: { name: 'Flow', model: 'flow', hp: 9999, spd: [3, 3], dmg: 30, pay: 0, r: 0.6, h: 3.1, reach: 2, cd: 9, scale: [1.62, 1.62], heavy: true, floats: true },
  // the two that keep the towers. chief: no limb comes off, nothing staggers it; swing: seconds a blow takes
  matron: { name: 'Sister Hollow', title: 'She never left the ward', model: 'matron', hp: 1500, spd: [2.35, 2.45], dmg: 21, pay: 420, r: 0.42, h: 2.2, reach: 1.85, cd: 1.1, scale: [1.14, 1.15], skull: 1, heavy: true, chief: true, swing: 1.05, leap: 7.5, wails: 24, tip: 'When the lamps go out she is behind you. Shoot the head, and never stand still in the dark.' },
  porter: { name: 'The Night Porter', title: 'He carries everything down', model: 'porter', hp: 3300, spd: [1.7, 1.8], dmg: 30, pay: 900, r: 0.52, h: 2.55, reach: 2.2, cd: 1.5, scale: [1.3, 1.32], skull: 1, heavy: true, chief: true, swing: 1.45, hook: 13, tip: 'Keep a pillar between you and his hook. Step aside when he lowers his shoulder.' },
  still: { name: 'Still One', model: 'guest', hp: 170, spd: [6.6, 7.2], dmg: 27, pay: 85, r: 0.38, h: 1.82, reach: 1.6, cd: 1.6, scale: [1.06, 1.12], still: 40, tip: 'It moves only while nobody looks at it. Keep your eyes on it, and do not blink.' },
};
/**
 * What gives a survivor away, in metres. Seen: in the dark, by torch, with the beam on them, by
 * lamplight, by the flash of a shot, by day. Heard: creeping, walking, running. grip: seconds the
 * dead stay sure of a place; every, wrong: how often and how badly somebody guesses.
 */
export const SENSE = {
  dark: 10, torch: 27, beam: 44, lamp: 22, flash: 46, day: 34, low: 0.6, creep: 2.4, walk: 7.5, run: 15,
  wound: 0.45, smell: 13, hound: 30, dull: 2.5, clever: 4, grip: 2.6, after: 26, every: 14, wrong: 11, long: 330,
};
/** And how far the rest carries. */
export const LOUD = { hammer: 20, chop: 22, blade: 6, boom: 62, door: 7, cry: 16 };
/** What a silencer leaves of a shot. */
export const HUSHED = 0.24;
/** Doors, windows and barricades give way to anybody, though not quickly; walls only to the big ones. smash: blows of bosses and blasts. */
export const SOFT = new Set(['door', 'window', 'glass', 'barricade', 'fence', 'gate']);
export const BREAK = { soft: 0.75, wall: 0.5, smash: 0.5, fire: 0.55 };
/** Kinds that carry something in their hands. */
export const RIFLE = { shots: 3, gap: 0.13, aim: 1.05, reload: 2.6, bursts: 3 };
/** The night on which each new horror is sure to show itself. */
export const DEBUT = { 2: ['runner'], 3: ['thief'], 4: ['spitter', 'stalker'], 5: ['gunner', 'wailer'], 6: ['alpha', 'bloater'], 7: ['grappler', 'officer'], 8: ['bulwark', 'still'], 9: ['digger', 'hexer'], 11: ['brute'], 12: ['firebug'],
  13: ['listener'], 17: ['clinger'], 22: ['poacher'], 27: ['gravecaller'], 33: ['gloom'], 38: ['stitched'], 44: ['saboteur'], 53: ['surgeon'], 63: ['shellback'], 74: ['shade'], 85: ['pallbearer'] };
/** Numbers for the later ones: traps each and at most, seconds a trap holds and what it takes; calls and bodies a call; how far the dark reaches; and so on. */
export const DREADFUL = { snares: 3, most: 9, held: 2.1, bite: 15, calls: 4, raise: 3, dark: 9.5, rig: 2.6, turned: 26, sew: 2.1, ride: 9, shake: 3, parry: 0.8, bare: 1.9, ears: 3.3 };
export const BURST = { dmg: 30, r: 4.2, dead: 210, struct: 240 };
export const WARD = { share: 0.55, len: 9 };
export const KINDS = [...Object.keys(ZOMBIES), 'captain', 'motherrot', 'ironjaw', 'widow', 'tideking', 'toll', 'keeper', 'ebb', 'sterne', 'undertow'];

export const BOSSES = {
  captain: { name: 'Captain Morrow', title: 'The Drowned', hp: 5200, spd: 1.75, dmg: 38, r: 0.85, h: 3.2, reach: 3.1, scale: 1.72, pay: 1200, struct: 4, abilities: ['slam', 'anchors', 'charge', 'crew'], hue: 'sea', hint: 'Block as the anchor falls. Step aside when it is drawn back.' },
  motherrot: { name: 'Mother Rot', title: 'The Brood Carrier', hp: 12000, spd: 1.35, dmg: 42, r: 1.0, h: 3.1, reach: 2.9, scale: 1.8, pay: 2200, struct: 4, abilities: ['bile', 'leech', 'breath', 'brood'], hue: 'acid', hint: 'Get back when she lifts both arms. Hide to break the cord.' },
  ironjaw: { name: 'Ironjaw', title: 'The Wreck Eater', hp: 22000, spd: 1.55, dmg: 52, r: 1.05, h: 3.4, reach: 3.2, scale: 1.88, pay: 3400, struct: 6, abilities: ['hurl', 'disks', 'hide', 'quake'], hue: 'ember', hint: 'Block left, right, then the head. Jump the shockwave.' },
  widow: { name: 'The Pale Widow', title: 'Who Waits Below', hp: 34000, spd: 3.0, dmg: 46, r: 0.7, h: 3.3, reach: 2.8, scale: 1.7, pay: 4800, struct: 3, abilities: ['storm', 'grip', 'shriek', 'blink', 'veil'], hue: 'crimson', hint: 'She is fast: block in her beat. Run round her red stars.' },
  tideking: { name: 'The Tide King', title: 'Lord of the Drowned', hp: 60000, spd: 1.7, dmg: 64, r: 1.1, h: 3.9, reach: 3.6, scale: 2.05, pay: 9000, struct: 6, abilities: ['surge', 'rift', 'thunder', 'grasp', 'court'], hue: 'gold', hint: 'Leave marked ground, fight his pull, jump the low swing.' },
  toll: { name: 'Brother Toll', title: 'The Bell That Woke Them', hp: 62000, spd: 1.55, dmg: 60, r: 1.05, h: 3.6, reach: 3.3, scale: 1.92, pay: 10500, poise: 1.5, struct: 6, abilities: ['bells', 'knell', 'choir'], hue: 'gold', hint: 'He strikes in a rhythm. Listen, and block on every beat.' },
  keeper: { name: 'The Lampkeeper', title: 'Keeper of the Dark', hp: 64000, spd: 1.9, dmg: 58, r: 0.8, h: 3.7, reach: 3.5, scale: 1.86, pay: 12000, poise: 1.6, struct: 4, abilities: ['dark', 'beam', 'oil', 'moths'], hue: 'lamp', hint: 'In the dark, turn round. Hide from his beam or dodge it.' },
  ebb: { name: 'Ebb and Flow', title: 'The Sisters', hp: 66000, spd: 3.1, dmg: 54, r: 0.7, h: 3.2, reach: 2.8, scale: 1.62, pay: 13500, poise: 2.3, struct: 3, abilities: ['change', 'cross'], hue: 'sea', hint: 'One fights you, the other stands behind you. They change places.' },
  sterne: { name: 'Admiral Sterne', title: 'Who Gave the Order', hp: 58000, spd: 2.4, dmg: 62, r: 0.75, h: 3.0, reach: 3.0, scale: 1.55, pay: 15500, poise: 1.7, struct: 4, abilities: ['flash', 'broadside', 'staff'], hue: 'gold', hint: 'His sword turns bullets. Put the gun away and block.' },
  undertow: { name: 'The Undertow', title: 'It Knows You', hp: 72000, spd: 2.0, dmg: 66, r: 1.05, h: 3.9, reach: 3.4, scale: 1.98, pay: 26000, poise: 1.35, struct: 6, lives: 3, abilities: ['maw', 'wake', 'spears', 'stars', 'ground', 'bells', 'steps', 'yours', 'drown'], hue: 'crimson', hint: 'Three lives. In the last one, it is you.' },
};
/**
 * Their blows. c: seconds of warning before it lands. reach: metres beyond their own. arc: half the
 * angle it covers (w: half the width of a lane instead). k: share of their damage. v: how hard it throws.
 * b: what stopping it does to their balance. red: no blade stops it, and this is how one gets out of it.
 */
export const MOVES = {
  chop: { c: 0.98, reach: 1.1, arc: 0.55, k: 1.2, v: 6, b: 1.25 }, sweep: { c: 0.88, reach: 0.9, arc: 1.15, k: 1, v: 6, b: 1 },
  backhand: { c: 0.86, reach: 1.0, arc: 1.45, k: 0.9, v: 7, b: 1 }, boot: { c: 0.8, reach: 0.5, arc: 0.6, k: 0.9, v: 12, b: 0.9 },
  hookL: { c: 0.78, reach: 0.7, arc: 0.8, k: 0.8, v: 5, b: 0.85 }, hookR: { c: 0.78, reach: 0.7, arc: 0.8, k: 0.8, v: 5, b: 0.85 },
  headbutt: { c: 0.95, reach: 0.6, arc: 0.6, k: 1.35, v: 11, b: 1.4 }, attack: { c: 0.68, reach: 0.7, arc: 0.9, k: 0.7, v: 4, b: 0.7 },
  attack3: { c: 0.68, reach: 0.7, arc: 0.9, k: 0.7, v: 4, b: 0.7 }, scissor: { c: 0.86, reach: 0.8, arc: 0.8, k: 1.2, v: 7, b: 1.2 },
  whirl: { c: 0.92, reach: 1.0, arc: 3.2, k: 1, v: 8, b: 1.1 }, thrust: { c: 0.9, reach: 2.2, arc: 0.38, k: 1.1, v: 8, b: 1.1 },
  stab: { c: 1.12, reach: 3.3, w: 0.78, k: 1.5, v: 10, red: 'side' }, low: { c: 1.15, reach: 2.3, arc: 3.2, k: 1.25, v: 5, red: 'jump' },
  toll: { c: 1.3, reach: 13, arc: 3.2, k: 0.62, v: 5, b: 0.75 },
  grab: { c: 1.15, reach: 1.0, arc: 0.75, k: 1.6, v: 9, red: 'back' }, flop: { c: 1.2, reach: 1.5, arc: 3.2, k: 1.4, v: 9, red: 'back' },
};
/**
 * And how they string them together. L: the life from which on they know it. w: how often. dash: metres they
 * cover on the way in. s: the blows; after the first, the number is the seconds since the one before.
 */
export const STRINGS = {
  captain: [
    { L: 0, w: 3, s: [['chop']] }, { L: 0, w: 3, s: [['backhand'], ['chop', 0.74]] }, { L: 0, w: 2, s: [['boot'], ['backhand', 0.7]] },
    { L: 0, w: 2.2, s: [['stab']] }, { L: 0, w: 2.4, dash: 10, s: [['chop', 1.08]] },
    { L: 1, w: 3, s: [['backhand', 0.78], ['sweep', 0.56], ['chop', 1.02]] }, { L: 1, w: 2.6, s: [['chop', 0.9], ['low', 1.1]] },
    { L: 1, w: 2, s: [['sweep', 0.8], ['boot', 0.6], ['stab', 1.05]] }, { L: 1, w: 1.6, s: [['grab']] }, { L: 1, w: 2.6, dash: 11, s: [['stab', 1.08]] },
  ],
  motherrot: [
    { L: 0, w: 3, s: [['sweep']] }, { L: 0, w: 3, s: [['sweep', 0.92], ['backhand', 0.68]] }, { L: 0, w: 2, s: [['flop']] },
    { L: 0, w: 2, s: [['hookL', 0.84], ['hookR', 0.58]] }, { L: 0, w: 2.2, dash: 9, s: [['sweep', 1.1]] },
    { L: 1, w: 3, s: [['hookL', 0.76], ['hookR', 0.5], ['sweep', 0.88]] }, { L: 1, w: 2.6, s: [['backhand', 0.84], ['low', 1.12]] },
    { L: 1, w: 2.4, s: [['sweep', 0.8], ['grab', 1.08]] }, { L: 1, w: 2.4, dash: 9, s: [['flop', 1.2]] },
  ],
  ironjaw: [
    { L: 0, w: 3, s: [['hookL', 0.8], ['hookR', 0.52]] }, { L: 0, w: 2.4, s: [['headbutt']] }, { L: 0, w: 2.4, s: [['backhand'], ['chop', 0.76]] },
    { L: 0, w: 2, s: [['stab']] }, { L: 0, w: 2.4, dash: 11, s: [['hookR', 1.0]] },
    { L: 1, w: 3, s: [['hookL', 0.74], ['hookR', 0.46], ['hookL', 0.46], ['headbutt', 0.86]] }, { L: 1, w: 2.6, s: [['low']] },
    { L: 1, w: 2.2, s: [['hookR', 0.74], ['grab', 1.06]] }, { L: 1, w: 2.4, dash: 12, s: [['stab', 1.05], ['backhand', 0.72]] },
  ],
  widow: [
    { L: 0, w: 3, s: [['attack'], ['attack3', 0.46]] }, { L: 0, w: 2.4, s: [['scissor']] }, { L: 0, w: 2.4, s: [['whirl']] },
    { L: 0, w: 2.2, s: [['stab', 1.06]] }, { L: 0, w: 2.6, dash: 12, s: [['scissor', 0.98]] },
    { L: 1, w: 3, s: [['attack', 0.64], ['attack3', 0.42], ['attack', 0.42], ['whirl', 0.74]] }, { L: 1, w: 2.4, s: [['whirl', 0.84], ['low', 1.06]] },
    { L: 1, w: 2.2, s: [['attack', 0.64], ['grab', 1.02]] }, { L: 1, w: 2.8, dash: 14, s: [['stab', 1.0], ['scissor', 0.7]] },
  ],
  tideking: [
    { L: 0, w: 3, s: [['whirl'], ['chop', 0.76]] }, { L: 0, w: 2.6, s: [['backhand']] }, { L: 0, w: 2.6, s: [['thrust'], ['backhand', 0.7]] },
    { L: 0, w: 2.2, s: [['stab']] }, { L: 0, w: 2.6, dash: 12, s: [['chop', 1.06]] },
    { L: 1, w: 3, s: [['whirl', 0.84], ['whirl', 0.62], ['chop', 1.0]] }, { L: 1, w: 2.6, s: [['low', 1.1], ['chop', 0.78]] },
    { L: 1, w: 2.2, s: [['thrust', 0.82], ['thrust', 0.5], ['stab', 1.0]] }, { L: 1, w: 2, s: [['backhand', 0.8], ['grab', 1.04]] }, { L: 1, w: 2.8, dash: 14, s: [['stab', 1.02]] },
  ],
  // rings of sound: you block those as well, one beat after the other
  toll: [
    { L: 0, w: 3.4, s: [['toll'], ['toll', 0.66], ['toll', 0.66]] }, { L: 0, w: 2.6, s: [['chop', 1.0], ['chop', 0.8]] }, { L: 0, w: 2.4, s: [['backhand'], ['sweep', 0.66]] },
    { L: 0, w: 2, s: [['low']] }, { L: 0, w: 2.2, dash: 11, s: [['chop', 1.1]] },
    { L: 1, w: 3.6, s: [['toll', 1.1], ['toll', 0.54], ['toll', 0.54], ['toll', 0.92], ['toll', 0.44]] }, { L: 1, w: 2.6, s: [['backhand', 0.8], ['sweep', 0.54], ['chop', 0.54], ['toll', 1.0]] },
    { L: 1, w: 2.2, s: [['toll', 1.0], ['toll', 0.5], ['stab', 1.1]] }, { L: 1, w: 2, s: [['sweep', 0.8], ['grab', 1.06]] },
  ],
  keeper: [
    { L: 0, w: 3, s: [['thrust'], ['thrust', 0.56]] }, { L: 0, w: 2.6, s: [['sweep'], ['backhand', 0.64]] }, { L: 0, w: 2.2, s: [['stab']] }, { L: 0, w: 2, s: [['whirl', 0.96], ['low', 1.1]] },
    { L: 0, w: 2.4, dash: 13, s: [['thrust', 1.0]] },
    { L: 1, w: 3, s: [['thrust', 0.8], ['thrust', 0.44], ['whirl', 0.72], ['chop', 0.92]] }, { L: 1, w: 2.4, s: [['backhand', 0.8], ['stab', 1.02]] }, { L: 1, w: 2.2, s: [['sweep', 0.78], ['grab', 1.04]] },
    { L: 1, w: 2.8, dash: 14, s: [['stab', 1.0], ['backhand', 0.66]] },
  ],
  ebb: [
    { L: 0, w: 3, s: [['attack'], ['attack3', 0.44], ['attack', 0.44]] }, { L: 0, w: 2.4, s: [['whirl'], ['scissor', 0.7]] }, { L: 0, w: 2, s: [['stab', 1.04]] }, { L: 0, w: 2.6, dash: 13, s: [['scissor', 0.96]] }, { L: 0, w: 2.2, s: [['attack3'], ['whirl', 0.62]] },
    { L: 1, w: 3, s: [['attack', 0.62], ['attack3', 0.44], ['attack', 0.44], ['attack3', 0.44], ['scissor', 0.8]] }, { L: 1, w: 2.4, s: [['whirl', 0.82], ['whirl', 0.56], ['low', 1.04]] },
    { L: 1, w: 2.2, s: [['attack', 0.62], ['grab', 1.0]] }, { L: 1, w: 2.8, dash: 15, s: [['stab', 1.02], ['whirl', 0.66]] },
  ],
  sterne: [
    { L: 0, w: 3, s: [['sweep', 0.84], ['backhand', 0.52], ['chop', 0.76]] }, { L: 0, w: 2.6, s: [['chop'], ['sweep', 0.6]] }, { L: 0, w: 2.4, s: [['stab', 1.06]] }, { L: 0, w: 2, s: [['backhand', 0.8], ['low', 1.08]] },
    { L: 0, w: 2.8, dash: 13, s: [['sweep', 0.98], ['backhand', 0.5]] },
    { L: 1, w: 3.2, s: [['sweep', 0.72], ['backhand', 0.44], ['sweep', 0.44], ['backhand', 0.44], ['chop', 0.86]] }, { L: 1, w: 2.8, s: [['chop', 0.86], ['backhand', 0.46], ['stab', 1.00]] },
    { L: 1, w: 2.4, s: [['backhand', 0.72], ['sweep', 0.44], ['low', 1.0], ['chop', 0.74]] }, { L: 1, w: 2, s: [['boot', 0.72], ['stab', 0.98]] }, { L: 1, w: 3, dash: 15, s: [['stab', 1.02], ['sweep', 0.58], ['backhand', 0.44]] },
  ],
  undertow: [
    { L: 0, M: 1, w: 3, s: [['hookL', 0.8], ['hookR', 0.52], ['chop', 0.84]] }, { L: 0, M: 1, w: 2.4, s: [['sweep'], ['low', 1.12]] }, { L: 0, M: 1, w: 2.2, s: [['grab']] }, { L: 0, M: 1, w: 2.4, s: [['stab', 1.06]] },
    { L: 0, M: 1, w: 2.6, dash: 13, s: [['hookR', 1.0], ['hookL', 0.5]] },
    { L: 1, M: 1, w: 3, s: [['hookL', 0.72], ['hookR', 0.44], ['hookL', 0.44], ['sweep', 0.62], ['stab', 1.0]] }, { L: 1, M: 1, w: 2.8, dash: 15, s: [['grab', 1.06], ['chop', 0.8]] }, { L: 1, M: 1, w: 2.4, s: [['hookR', 0.74], ['backhand', 0.5], ['low', 1.06]] }, { L: 1, M: 1, w: 2.2, s: [['chop', 0.84], ['chop', 0.6], ['stab', 1.0]] },
    { L: 2, w: 3.4, s: [['sweep', 0.68], ['backhand', 0.44], ['sweep', 0.44], ['chop', 0.72]] }, { L: 2, w: 2.8, s: [['backhand', 0.68], ['stab', 0.98]] }, { L: 2, w: 2.6, s: [['chop', 0.8], ['sweep', 0.44], ['low', 1.00]] },
    { L: 2, w: 2.2, s: [['boot', 0.7], ['chop', 0.7], ['backhand', 0.44]] }, { L: 2, w: 3.2, dash: 15, s: [['stab', 1.02], ['backhand', 0.52], ['sweep', 0.44]] },
  ],
};
/** The duel itself, for both sides. */
export const DUEL = {
  lives: 2, hp: 0.5, // each life holds this share of all their health
  near: 26, // hands ready for it from here on
  perfect: [0.26, 0.17, 0.11, 0.08], late: 0.06, waste: 1.1, // a block counts as perfect this long before the blow; taps into the air narrow it, for so long
  held: 0.32, arm: 0.3, mend: 0.42, broke: 1.0, // what gets past a blade that is merely held up, what that costs the arms, how fast they recover, and for how long they fail
  safe: 0.36, roll: 0.27, far: 3.3, rest: 0.75, // a dodge: seconds out of reach, seconds on the way, metres, seconds until the next
  tip: 0.12, last: 1.5, answer: 0.17, head: 1.5, body: 0.35, open: 1.7, blade: 0.03, // what shakes their balance
  calm: 1.6, drain: 0.055, // and how they find it again
  kneel: 5.5, brink: 7, spare: 0.16, reach: 3.7, stand: 0.80, finish: 2.4, stroke: 1.1, rise: 3.1, // on its knees; the last stroke; up once more
  pause: [1.15, 0.75], quick: 0.94, // between two strings, by life; and how much faster they are in the second
};
export const BOSS_ORDER = ['captain', 'motherrot', 'ironjaw', 'widow', 'tideking', 'toll', 'keeper', 'ebb', 'sterne', 'undertow'];
/** What the last of them shrinks to once it looks like one of you. */
export const FACE = { scale: 1.42, h: 2.55, r: 0.6, spd: 3.1 };
export const ABILITY = {
  slam: 'Anchor Slam', charge: 'Riptide Charge', crew: 'Call the Crew', bile: 'Bile Rain', breath: 'Plague Breath', brood: 'Burst Brood',
  hurl: 'Scrap Hurl', hide: 'Iron Hide', quake: 'Quake Stomp', shriek: 'Shriek', blink: 'Blink', veil: 'Shadow Veil',
  anchors: 'Ghost Anchors', leech: 'Life Leech', disks: 'Forge Rings', storm: 'Crimson Storm', grip: 'Crimson Grip', rift: 'Rift Spears',
  surge: 'Tidal Surge', thunder: 'Thunder Call', grasp: 'Drowning Grasp', court: 'Court of the Drowned',
  bells: 'Falling Bells', knell: 'Death Knell', choir: 'Call the Choir', dark: 'Lights Out', beam: 'The Great Beam', oil: 'Burning Oil', moths: 'Moths', change: 'Change Places', cross: 'Crossing Tides',
  flash: 'One Cut', broadside: 'Broadside', staff: 'Officers, to Me', maw: 'The Maw', wake: 'Black Wake', spears: 'Rift Spears', stars: 'Red Stars', ground: 'The Ground Remembers', steps: 'Behind You', yours: 'Your Own Gun', drown: 'Everyone It Took',
};
export const isBossWave = (w) => w % 10 === 0;
export const bossFor = (w) => BOSS_ORDER[(w / 10 - 1) % BOSS_ORDER.length];
export const bossLap = (w) => Math.floor((w / 10 - 1) / BOSS_ORDER.length);

// ------------------------------------------------------------------- waves --
/** They grow tougher until the twentieth night, and from then on only a little: late nights are to be dangerous, not long. */
export const hpScale = (w) => 1 + 0.085 * (Math.min(w, 20) - 1) + 0.02 * Math.max(0, Math.min(w, 50) - 20) + 0.006 * Math.max(0, w - 50);
export const dmgScale = (w) => 1 + 0.032 * (w - 1);
export const payScale = (w) => 1 + 0.07 * (w - 1);
export const speedScale = (w) => 1 + Math.min(0.32, 0.013 * (w - 1));
export const clearBonus = (w) => 150 + 50 * w + Math.max(0, 5 - w) * 14;
/**
 * What company costs. Every survivor beyond the first brings more of them, and they come
 * tougher, hit harder, land in more places and bring more leaders. n: survivors at nightfall.
 */
export const crowdScale = (n) => 1 + 0.6 * (n - 1) - 0.15 * Math.max(0, n - 4);
export const bossScale = (n) => 1 + 0.65 * (n - 1);
export const toughScale = (n) => 1 + 0.04 * (n - 1);
export const hitScale = (n) => 1 + 0.03 * (n - 1);
export const moreLeaders = (n) => (n > 5 ? 2 : n > 2 ? 1 : 0);
export const MAX_ALIVE = 48;
/** Seconds after which a night has grown old, and the dead weaker by the minute. */
export const OLD = 270;
/** How many may come beyond a night's plan, called by those who scream and those who open doors. */
export const spare = (plan) => Math.ceil(plan / 3);

/**
 * How many come. The first nights bring fewer than they used to: from the very first these have
 * their wits about them. t: what the night is worth, where that is not its number (see the story)
 */
export function waveCount(w, players, t = w) {
  const n = (Math.min(100, 10 + 2.9 * (t - 1) - Math.max(0, 5 - t) * 0.75) - Math.min(18, 2.5 * Math.max(0, t - 50)) - 0.3 * Math.max(0, Math.min(t, 100) - 57)) * (isBossWave(w) ? 0.55 : 1);
  return Math.round(n * crowdScale(players));
}
export function waveMix(w) {
  const m = [['walker', Math.max(3, 10 - w * 0.24)]], on = (k, from, max, rate) => { if (w > from) m.push([k, Math.min(max, (w - from) * rate)]); };
  if (w >= 2) m.push(['fisher', Math.min(4.6, 1.6 + w * 0.2)]);
  on('runner', 2, 4, 0.6);
  if (w >= 4) m.push(['crawler', 1.2]);
  on('stalker', 4, 3, 0.3);
  on('spitter', 4, 2.6, 0.38);
  on('grappler', 7, 1.5, 0.2);
  on('bloater', 6, 2, 0.3);
  on('hexer', 9, 1.2, 0.18);
  on('brute', 11, 2, 0.3);
  on('thief', 3, 0.7, 0.16);
  on('gunner', 5, 1.7, 0.22);
  on('bulwark', 8, 1.6, 0.26);
  on('digger', 9, 1.6, 0.3);
  on('firebug', 12, 1.3, 0.26);
  on('wailer', 5, 0.8, 0.12);
  on('still', 8, 0.9, 0.12);
  on('officer', 7, 1.2, 0.16);
  on('listener', 13, 1.1, 0.16);
  on('clinger', 17, 1.2, 0.16);
  on('poacher', 22, 0.8, 0.12);
  on('gravecaller', 27, 0.6, 0.1);
  on('gloom', 33, 0.8, 0.12);
  on('stitched', 38, 1.0, 0.14);
  on('saboteur', 44, 0.7, 0.12);
  on('surgeon', 53, 0.7, 0.1);
  on('shellback', 63, 0.9, 0.12);
  on('shade', 74, 1.0, 0.12);
  on('pallbearer', 85, 0.6, 0.1);
  return m; // an alpha leads a pack; they are not drawn from the crowd
}

/** Leaders on a night, each with a pack of its own. */
export const alphas = (w, n = 1) => (w < 6 ? 0 : (w < 13 ? 1 : w < 22 ? 2 : 3) + moreLeaders(n));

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
export const reloadTime = (w, p) => WEAPONS[w].reload * (fitted(p, w, 'mag') ? 1.12 : 1) * [1, 0.7, 0.55][rank(p, 'hands')] * lame(p.rot).reload * (p.boon?.rested ? 0.85 : 1);
export const pace = (p) => (1 + 0.12 * rank(p, 'boots')) * lame(p.rot).speed * (p.boon?.rested ? 1.05 : 1);
/** Health a survivor can have. */
export const maxHp = (p) => 100 + (p?.boon?.hearty ? 25 : 0) + (p?.boon?.cosy ? 15 : 0);
/** Too thirsty to run? */
export const parched = (p) => (p.water ?? 100) < 12;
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
export const DAY_LEN = 150;
export const FIRST_DAY = 210;
export const DUSK_LEN = 12;
export const DAWN_LEN = 9;

export const PLAYER = { hp: 100, r: 0.34, h: 1.8, walk: 3.6, run: 5.9, sneak: 1.85, jump: 5.4, grav: 15, bleed: 26, revive: 3, reviveHp: 45, selfHeal: 3.2, medHeal: 70, armorMax: 100, armorTake: 0.6 };
/** Bits a client reports about its own survivor, passed on to the others. */
export const PF = { ads: 1, sprint: 2, air: 4, ready: 8, build: 16, light: 32, sneak: 64, guard: 128 };
export const START = { money: 450, wood: 50, stone: 0, metal: 0 };
export const KIT = { medkit: 1, serum: 1, grenade: 1, molotov: 0, axe: 0, rod: 0 };

// --------------------------------------------------------- hunger and thirst --
/** Percent lost each second, more when running; below `low` it is felt, at nothing it hurts. */
export const NEED = { food: 0.155, water: 0.215, run: 1.35, low: 25, hurt: 0.7, floor: 12, start: 85, dawn: 45 };
/** What grows in a farm bed. seed: price; n: how many it gives; grow: seconds when watered. */
export const CROPS = {
  carrot: { name: 'Carrot', seed: 12, n: 3, grow: 100, raw: 9 },
  wheat: { name: 'Wheat', seed: 14, n: 4, grow: 130, raw: 0 },
  potato: { name: 'Potato', seed: 18, n: 3, grow: 150, raw: 0 },
  corn: { name: 'Corn', seed: 20, n: 3, grow: 170, raw: 6 },
  tomato: { name: 'Tomato', seed: 26, n: 4, grow: 190, raw: 11 },
  pumpkin: { name: 'Pumpkin', seed: 45, n: 2, grow: 270, raw: 0 },
};
/** Water lasts this long in the soil; dry earth grows at `dry` of the speed, weeds take half of it. */
export const SOIL = { wet: 95, dry: 0.3, weed: 0.45, every: 85 };
/** Everything that can be cooked. boon: what a full belly does for the next while. */
export const DISHES = {
  corncob: { name: 'Roast corn', need: { corn: 1 }, food: 26 },
  jacket: { name: 'Baked potato', need: { potato: 1 }, food: 30 },
  bread: { name: 'Bread', need: { wheat: 2 }, food: 40 },
  grilled: { name: 'Grilled fish', need: { fish: 1 }, food: 42, boon: 'keen' },
  stew: { name: 'Camp stew', need: { potato: 1, carrot: 1, tomato: 1 }, food: 75, water: 15, boon: 'hearty' },
  soup: { name: 'Pumpkin soup', need: { pumpkin: 1, carrot: 1 }, food: 62, water: 40, boon: 'warm' },
  pie: { name: 'Fisher\u2019s pie', need: { fish: 1, potato: 1, wheat: 1 }, food: 95, boon: 'strong' },
};
export const BOONS = {
  keen: { name: 'Steady hands', blurb: 'Shots fly a quarter straighter', len: 240 },
  hearty: { name: 'Hearty', blurb: '25 more health', len: 280 },
  warm: { name: 'Warm inside', blurb: 'Wounds close by themselves', len: 240 },
  strong: { name: 'Strong', blurb: '15 % more damage', len: 280 },
  rested: { name: 'Rested', blurb: 'Reload faster, move a little quicker', len: 260 },
  cosy: { name: 'Cosy', blurb: '15 more health, and hunger waits', len: 420 },
};
/** Things that need no fire. */
export const LARDER = {
  beans: { name: 'Tin of beans', price: 45, food: 36 },
  water: { name: 'Water bottle', price: 25, water: 45 },
};
export const BAG_MAX = 15;
export const itemName = (k) => (k.startsWith('s_') ? `${CROPS[k.slice(2)].name} seeds` : (CROPS[k] ?? DISHES[k] ?? LARDER[k] ?? GOODS[k])?.name ?? (k === 'fish' ? 'Fresh fish' : k));
export const isItem = (k) => k === 'fish' || Object.hasOwn(CROPS, k) || Object.hasOwn(DISHES, k) || Object.hasOwn(LARDER, k) || (k.startsWith('s_') && Object.hasOwn(CROPS, k.slice(2)));
/** What one of these does when it is eaten or drunk; null when it cannot be. */
export function meal(k) {
  if (DISHES[k]) return DISHES[k];
  if (LARDER[k]) return LARDER[k];
  return CROPS[k]?.raw ? { food: CROPS[k].raw } : null;
}
export const BAG = { beans: 1, water: 2, s_carrot: 2, s_wheat: 2 };
/** seconds of cooking; the needle has to be stopped in the green. */
export const COOK = { fire: 5, stove: 2.6 };
/** Rain fills a barrel; so does patience. */
export const BARREL = { full: 6, every: 34, rain: 6 };
/** What a workbench makes. */
export const CRAFT = {
  rounds: { name: 'A box of rounds', need: { metal: 8 }, blurb: 'For the gun in your hands' },
  molotov: { name: 'Molotov', need: { wood: 10, stone: 4 }, blurb: 'Seven seconds of burning ground' },
  grenade: { name: 'Frag grenade', need: { metal: 12, stone: 5 }, blurb: 'Three-second argument winner' },
  medkit: { name: 'Bandages', need: { wood: 6 }, bag: { wheat: 2, water: 1 }, blurb: 'As good as a medkit' },
};
/** Bare hands and patience. hits: blows to fell a tree or empty a rock for the day. */
export const GATHER = { tree: 6, wood: 10, rock: 8, stone: 2 };
export const FISHING = { wait: [2.5, 7], bite: 0.95, fish: 0.86 };
/** Rain, by night and by day: 0 dry .. 1 storm. The sky and the crops ask the same question. */
export const rainOn = (w, dark, omen) => (omen && dark ? 0 : dark && isBossWave(w) ? 1 : dark && w % 10 === 4 ? 0.8 : [0, 0, 0, 0.35, 0, 0, 0.85, 0, 0.45, 0][w % 10]);
/** What tells the survivors apart. */
export const COLORS = [0x3f7fd0, 0xd0662f, 0x4aa35a, 0xb9a23a, 0xa45cc4, 0x35a7a5];
export const colorOf = (slot) => COLORS[(slot ?? 0) % COLORS.length];
