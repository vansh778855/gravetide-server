/**
 * The island. Everything here is a pure function of the seed so the server,
 * every client and offline play agree on terrain, props and collision without
 * sending any of it over the network.
 */
import { mulberry, fbm, vnoise, smooth, clamp, lerp } from './rng.js';
import { SITES, levelled, builtUp, siteNear, dice, TOWERS_OLD } from './ruins.js';
import { DESK, PAD, ROAD_W, along, pave } from './roads.js';

export const SEED = 7;
export const SEA = 0;
export const CAMP_Y = 6;
export const CAMP_R = 25; // the clearing round the fire, kept free of trees
export const CELL = 3; // building grid
export const HALF = 182; // world half extent
export const FIRE = { x: 1.5, z: 1.5 }; // centre of cell (0,0)

export const MARKET = { x: -31.5, z: 7, r: 10 };
export const STALL_GUNS = { x: -33.2, z: 1.8, yaw: Math.PI / 2 - 0.22 };
export const STALL_BUILD = { x: -33.4, z: 13.2, yaw: Math.PI / 2 + 0.22 };
export const LIGHTHOUSE = { x: 13, z: -70, yaw: 0.2 };
export const PIER = { x: 9, z: 70.5, yaw: 0 };
export const WRECK = { x: 55, z: 51, yaw: -0.75 };
/** Places worth the walk. r: ground kept clear of trees; loot: where a chest may stand. */
const CLEARED = [
  { id: 'farm', name: 'Old farm', x: -98, z: 14, r: 15, y: 6.4, loot: [[-101.5, 9.5], [-90.5, 21]] },
  { id: 'army', name: 'Soldiers\u2019 camp', x: 99, z: -20, r: 14, y: 5.8, loot: [[104.5, -24.5], [93, -13]] },
  { id: 'graves', name: 'Graveyard', x: -92, z: -44, r: 13, y: 7.6, loot: [[-98, -49], [-86, -51]] },
  { id: 'village', name: 'Fishing huts', x: -128, z: 1, r: 12, y: 3.4, loot: [[-131.5, -3.5], [-124, 8]] },
  { id: 'relay', name: 'Radio mast', x: 66, z: -52, r: 9, y: 9.2, loot: [[70, -55.5]] },
  { id: 'ruin', name: 'Stone ruin', x: 62, z: 6, r: 10, y: 6.8, loot: [[65, 9.5]] },
  { id: 'wreck', name: 'Wreck', x: WRECK.x, z: WRECK.z, r: 0, loot: [[47.5, 46.5]] },
  { id: 'light', name: 'Lighthouse', x: LIGHTHOUSE.x, z: LIGHTHOUSE.z, r: 0, loot: [[18.4, -66]] },
];
/** The same with the old buildings. The towers keep their own treasures. */
export const PLACES = [...CLEARED, ...SITES.map((s) => ({ id: s.id, name: s.name, x: s.cx, z: s.cz, r: 0, site: s, tower: s.kind === 'tower', loot: s.kind === 'tower' ? [] : s.lv.flatMap((q) => q.chests) }))];
/** Fresh water, level with the sea so that one surface serves both. */
export const LAGOON = { x: -58, z: 45, r: 11 };

const PATHS = [
  { w: 2.3, p: [[9, 72], [8, 60], [3, 47], [4, 35], [1, 24]] }, // beach to camp
  { w: 2.0, p: [[-22, 6], [-27, 7], [-30, 7]] }, // market
  { w: 1.8, p: [[-40, 8], [-52, 14], [-68, 17], [-84, 14], [-98, 14]] }, // farm
  { w: 1.5, p: [[-104, 12], [-114, 6], [-126, 1]] }, // huts
  { w: 1.4, p: [[-96, 2], [-97, -16], [-92, -34]] }, // graveyard
  { w: 1.7, p: [[44, 6], [58, -2], [74, -8], [90, -16], [99, -20]] }, // soldiers
  { w: 1.4, p: [[74, -8], [73, -24], [68, -42], [66, -50]] }, // mast
  { w: 1.3, p: [[-52, 14], [-55, 24], [-57, 33]] }, // lagoon
  { w: 1.7, p: [[4, -22], [9, -33], [3, -45], [9, -57], [13, -64]] }, // lighthouse
  { w: 1.5, p: [[22, 8], [34, 12], [44, 30], [51, 42]] }, // wreck
  { w: 1.6, p: [[34, 12], [44, 6]] },
];

/** A long arm of land pointing one way. */
const arm = (a, c, w) => { let d = (a - c) % 6.283185307; if (d > Math.PI) d -= 6.283185307; if (d < -Math.PI) d += 6.283185307; return Math.exp(-((d / w) ** 2)); };
export function coastRadius(a) {
  return 57 * arm(a, -0.2, 0.52) + 63 * arm(a, 3.08, 0.56) + 14 * arm(a, 2.35, 0.3) + 83 + 9 * Math.sin(a * 2 + 0.6) + 6 * Math.sin(a * 3 + 2) + 3.5 * Math.sin(a * 5 + 1) + 5 * vnoise(Math.cos(a) * 3.1 + 5, Math.sin(a) * 3.1, 3);
}

function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const t = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz), 0, 1);
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}

/** 0..1 strength of trodden paths. */
export function pathMask(x, z) {
  let m = 0;
  const wob = vnoise(x * 0.35, z * 0.35, 40) * 0.7;
  for (const P of PATHS) {
    for (let i = 0; i < P.p.length - 1; i++) {
      const d = segDist(x, z, P.p[i][0], P.p[i][1], P.p[i + 1][0], P.p[i + 1][1]) + wob;
      if (d < P.w * 1.6) m = Math.max(m, 1 - smooth(P.w * 0.45, P.w * 1.6, d));
    }
  }
  return m;
}

export function shoreDist(x, z) {
  return coastRadius(Math.atan2(z, x)) - Math.hypot(x, z);
}

function rawHeight(x, z) {
  const d = shoreDist(x, z);
  let h;
  if (d < 0) {
    h = Math.max(-9, d * 0.105 - 0.0016 * d * d) + 0.12 * vnoise(x * 0.08, z * 0.08, 9);
  } else {
    h = 0.055 * Math.min(d, 30) + 1.0 * smooth(0, 18, d) + 3.5 * smooth(13, 44, d);
    const inland = smooth(16, 46, d);
    h += inland * (2.1 * fbm(x * 0.024, z * 0.024, 4, 21) + 0.35 * vnoise(x * 0.11, z * 0.11, 5));
    h += smooth(2, 14, d) * (1 - inland) * 0.55 * fbm(x * 0.05, z * 0.05, 3, 33);
  }
  // north headland with the lighthouse, dropping to cliffs on the sea side
  const hx = (x - 12) / 27, hz = (z + 62) / 25;
  const hill = Math.exp(-(hx * hx + hz * hz)) * 12.5 * smooth(-3, 7, d + 2.5 * vnoise(x * 0.12, z * 0.12, 61));
  h += hill;
  // western ridge
  const rx = (x + 60) / 16, rz = (z + 24) / 24;
  h += Math.exp(-(rx * rx + rz * rz)) * 6 * smooth(3, 16, d);
  // eastern knoll
  const ex = (x - 58) / 15, ez = (z + 14) / 17;
  h += Math.exp(-(ex * ex + ez * ez)) * 5 * smooth(3, 16, d);
  // the sea floor drops away before the map ends
  const e = Math.max(Math.abs(x), Math.abs(z)) - (HALF - 26);
  return e > 0 ? h - e * 0.3 : h;
}

function flat(h, x, z, cx, cz, r0, r1, y) {
  const w = 1 - smooth(r0, r1, Math.hypot(x - cx, z - cz));
  return w > 0 ? lerp(h, y, w) : h;
}

/** The ground as it was before anybody built on it. What grows on the island was sown by this one, and saved camps count on it. */
function wild(x, z) {
  let h = rawHeight(x, z);
  h = flat(h, x, z, MARKET.x, MARKET.z, 9, 19, CAMP_Y);
  h = flat(h, x, z, 0, 0, 35, 47, CAMP_Y);
  h = flat(h, x, z, LIGHTHOUSE.x, LIGHTHOUSE.z, 5.2, 12, 14.6);
  for (const p of CLEARED) if (p.r) h = flat(h, x, z, p.x, p.z, p.r * 0.8, p.r * 1.9, p.y);
  const q = Math.hypot(x - LAGOON.x, z - LAGOON.z) + 1.6 * vnoise(x * 0.16, z * 0.16, 71);
  if (q < LAGOON.r * 2.1) h = lerp(-1.75, h, smooth(LAGOON.r * 0.55, LAGOON.r * 1.75, q));
  const p = pathMask(x, z);
  if (p > 0) h -= 0.10 * p;
  return h;
}

// ------------------------------------------------------------ height grid --
export const GRID = 1.0;
export const GN = Math.round((HALF * 2) / GRID) + 1;
let H = null, HW = null, ROAD = null;

export function heightGrid() {
  if (H) return H;
  HW = new Float32Array(GN * GN);
  for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) HW[j * GN + i] = wild(i * GRID - HALF, j * GRID - HALF);
  H = HW.slice();
  for (const s of SITES) {
    const a = s.w * 1.5 + 12, b = s.d * 1.5 + 12;
    for (let z = Math.floor(s.cz - b); z <= s.cz + b; z++) for (let x = Math.floor(s.cx - a); x <= s.cx + a; x++) { const k = (z + HALF) * GN + x + HALF; H[k] = levelled(HW[k], x, z); }
  }
  // the road comes last, and keeps off the walls
  ROAD = pave(H, GN, GRID, -HALF, (x, z) => SITES.reduce((m, s) => Math.min(m, smooth(0.3, 2.3, Math.hypot(Math.max(0, Math.abs(x - s.cx) - s.w * 1.5), Math.max(0, Math.abs(z - s.cz) - s.d * 1.5)))), 1));
  const e = Math.ceil(PAD.r + 5);
  for (let z = Math.floor(PAD.z) - e; z <= PAD.z + e; z++) for (let x = Math.floor(PAD.x) - e; x <= PAD.x + e; x++) { const k = (z + HALF) * GN + x + HALF; H[k] = flat(H[k], x, z, PAD.x, PAD.z, PAD.r + 0.6, PAD.r + 5, PAD.y); }
  return H;
}
/** Metres to the middle of the nearest road, up to 7; 99 where there is none. */
export function roadDist(x, z) {
  if (!ROAD) heightGrid();
  const i = Math.round((x + HALF) / GRID), j = Math.round((z + HALF) / GRID);
  return i < 0 || j < 0 || i >= GN || j >= GN ? 99 : ROAD[j * GN + i];
}

/** Terrain height, matching the rendered triangles' vertices. */
export function groundY(x, z) {
  const g = H || heightGrid();
  const fx = clamp((x + HALF) / GRID, 0, GN - 1.001), fz = clamp((z + HALF) / GRID, 0, GN - 1.001);
  const i = fx | 0, j = fz | 0;
  const u = fx - i, v = fz - j;
  const k = j * GN + i;
  return (g[k] * (1 - u) + g[k + 1] * u) * (1 - v) + (g[k + GN] * (1 - u) + g[k + GN + 1] * u) * v;
}

export function slopeAt(x, z) {
  const e = 0.8;
  return Math.hypot(groundY(x + e, z) - groundY(x - e, z), groundY(x, z + e) - groundY(x, z - e)) / (2 * e);
}

// --------------------------------------------------------------- scatter --
/** @typedef {{k:string,x:number,y:number,z:number,s:number,r:number,c?:number,h?:number}} Item */
let world = null;

/** From the wild ground to the levelled one: what stood where a building is now is gone, the rest is lifted along. */
function settle(now, W) {
  const old = H, lift = (o) => { H = old; const a = groundY(o.x, o.z); H = now; return groundY(o.x, o.z) - a; };
  for (const l of [W.trees, W.rocks, W.brush, W.props]) for (const o of l) { if (!o.float) o.y += lift(o); if (l !== W.props && builtUp(o.x, o.z, l === W.brush ? 0.6 : 2.2)) o.gone = true; }
  // the road is clear; here and there something has come up through it
  for (const o of W.trees) if (roadDist(o.x, o.z) < ROAD_W + 1) o.gone = true;
  for (const o of W.rocks) if (roadDist(o.x, o.z) < ROAD_W + 0.4 + o.s * (o.k[0] === 'c' ? 2.6 : 1)) o.gone = true;
  W.brush.forEach((o, i) => { if (roadDist(o.x, o.z) < ROAD_W - 0.2 && dice(i, 8) < 0.9) o.gone = true; });
  for (const l of [W.circles, W.boxes]) for (const o of l) { const d = lift(o); o.y0 += d; o.y1 += d; if ((o.t !== undefined && W.trees[o.t].gone) || (o.q !== undefined && W.rocks[o.q].gone)) o.gone = true; }
  // room for a rotor
  // the landing place: broad crowns have to keep clear of the blades
  for (const [l, r] of [[W.trees, PAD.r + 2.8], [W.rocks, PAD.r + 1.4], [W.brush, PAD.r + 0.3]]) for (const o of l) if (Math.hypot(o.x - PAD.x, o.z - PAD.z) < r + (l === W.trees && o.k[0] === 't' ? 4.8 : 0)) o.gone = true;
  for (const l of [W.circles, W.boxes]) for (const o of l) if ((o.t !== undefined && W.trees[o.t].gone) || (o.q !== undefined && W.rocks[o.q].gone)) o.gone = true;
  // nothing green lasts long near the towers, and little of it elsewhere
  W.trees.forEach((o, i) => { if (o.k[0] === 't' && dice(i, 5) < (TOWERS_OLD.some((s) => Math.hypot(o.x - s.cx, o.z - s.cz) < 34) ? 0.72 : roadDist(o.x, o.z) < 7 ? 0.4 : 0.15)) o.k = dice(i, 6) < 0.6 ? 'dead1' : 'dead2'; });
  H = now;
}

/** [what, which road, metres along, metres beside its middle, turned by, nose up, leaning] */
const LEFT = [
  ['car2', 0, 27, 0.7, 0.5], ['car1', 0, 46.5, -1.2, 3.05], ['barrier', 0, 74.5, -1.5, 1.7], ['barrier', 0, 75.1, 0.5, 1.42], ['barrier', 0, 73.6, 2.6, 1.95], ['car2', 0, 78.5, -0.4, 0.35],
  ['car3', 0, 95, 0.9, 0.14], ['car1', 0, 121, -1.0, -0.2], ['car3', 0, 148.5, -0.3, 0.62], ['car2', 0, 153.4, 0.4, 0.24], ['car1', 0, 157.8, -0.9, -0.5], ['car3', 0, 181, -2.7, -0.75, 0, 0.06],
  ['car2', 0, 206, 0.2, 1.42], ['barrier', 0, 233, -1.2, 1.5], ['barrier', 0, 233.8, 1.1, 1.75], ['bus', 0, 275, 0.2, 0.15],
  ['car1', 1, 15, 1.3, 0.12], ['car2', 1, 37, -0.8, -0.42], ['car3', 1, 90, -1.3, 2.9], ['car1', 2, 21, 1.4, 0.05], ['car3', 2, 41, -1.5, -0.3],
  ['barrier', 3, 8, -1.9, 1.6], ['barrier', 3, 8.6, 0.2, 1.5], ['barrier', 3, 7.7, 2.2, 1.72], ['car2', 3, 13, -1.6, 0.4],
];
const HULK = { car: [0.86, 2.16, 1.4], ambulance: [0.98, 2.55, 2.1], bus: [1.2, 4.42, 2.75], barrier: [0.95, 0.24, 0.85] };

/** Cars nobody came back for, poles with their wires, lamps that still burn. Returns where the wires hang: pairs of poles. */
function wayside(put, lbox, circle) {
  /** Stands as the ground does. */
  const park = (k, x, z, yaw, up = 0, lean = 0) => {
    const [hx, hz, h] = HULK[k.replace(/\d/, '')], c = Math.cos(yaw), s = Math.sin(yaw), g = (a, b) => groundY(x + a * c + b * s, z - a * s + b * c), q = hz * 0.65, p = hx * 0.85;
    const f = g(0, q), b = g(0, -q), r = g(p, 0), l = g(-p, 0);
    const o = put(k, x, z, yaw, 1, (f + b + r + l) / 4 - 0.03, { rx: Math.atan2(b - f, 2 * q) - up, rz: Math.atan2(r - l, 2 * p) + lean });
    lbox(o, 0, 0, hx, hz, -0.6, h);
    return o;
  };
  for (const [k, r, s, off, turn, up, lean] of LEFT) { const p = along(r, s, off); park(k, p.x, p.z, p.yaw + turn, up, lean); }
  park('ambulance', -35.2, 27.4, -2.02);
  park('car3', 40.35, 25.1, 0.07);
  const pu = put('pumps', 37.7, 24, 0, 1, groundY(37.7, 24) - 0.02);
  lbox(pu, 0, 0, 0.5, 1.8, 0, 1.75);
  for (const [x, z, yaw] of [[-21.5, 28.6, 3.0], [-41.5, 28.2, 3.3], [-20.5, -28.6, 0.1], [-39.6, -28.4, -0.2], [42.0, 15.5, 1.4], [77.6, 4.6, -1.7], [-83.6, -5.6, 3.2]]) {
    const o = put('streetlight', x, z, yaw, 1, groundY(x, z) - 0.03, { rz: (dice(x + 99, 3) - 0.5) * 0.14, rx: (dice(z + 99, 4) - 0.5) * 0.10 });
    circle(x, z, 0.12, o.y - 1, o.y + 5);
  }
  const desk = put('radiodesk', DESK.x, DESK.z, DESK.yaw, 1, groundY(DESK.x, DESK.z) - 0.02);
  lbox(desk, 0, 0, 0.78, 0.4, -0.3, 0.95);
  const wires = [];
  let last = null;
  for (let i = 0; i < 9; i++) {
    const p = along(0, 47 + i * 24.5, -3.7), o = put('pole', p.x, p.z, p.yaw, 1, groundY(p.x, p.z), { rz: (dice(i, 41) - 0.5) * 0.16, rx: (dice(i, 42) - 0.5) * 0.10 });
    circle(p.x, p.z, 0.16, o.y - 1, o.y + 7);
    if (last) wires.push([last, o]);
    last = i === 4 ? null : o; // here they came down
  }
  return wires;
}

export function buildWorld() {
  if (world) return world;
  const now = heightGrid();
  H = HW; // sown on the wild ground
  const R = mulberry(SEED * 7919);
  const trees = [], rocks = [], brush = [], props = [];
  const circles = []; // {x,z,r,y0,y1}
  const boxes = []; // {x,z,hx,hz,c,s,y0,y1}
  const solids = [];

  const put = (k, x, z, yaw = 0, s = 1, y = groundY(x, z), extra = {}) => {
    const o = { k, x, y, z, s, r: yaw, ...extra };
    props.push(o);
    return o;
  };
  const circle = (x, z, r, y0, y1, k = 0, more = null) => circles.push({ x, z, r, y0, y1, k, ...more });
  const box = (x, z, hx, hz, yaw, y0, y1, k = 0) => boxes.push({ x, z, hx, hz, c: Math.cos(yaw), s: Math.sin(yaw), y0, y1, k });
  /** Box given in the local space of a placed prop. */
  const lbox = (o, lx, lz, hx, hz, y0, y1, k = 0) => {
    const c = Math.cos(o.r), s = Math.sin(o.r);
    box(o.x + lx * c + lz * s, o.z - lx * s + lz * c, hx, hz, o.r, o.y + y0, o.y + y1, k);
  };

  // landmarks
  const lh = put('lighthouse', LIGHTHOUSE.x, LIGHTHOUSE.z, LIGHTHOUSE.yaw);
  circle(lh.x, lh.z, 4.2, lh.y - 2, lh.y + 30);
  const pier = put('pier', PIER.x, PIER.z, 0, 1, 0);
  const wr = put('wreck', WRECK.x, WRECK.z, WRECK.yaw, 1, groundY(WRECK.x, WRECK.z) - 0.55, { rx: -0.05, rz: 0.24 });
  for (const lz of [-6, -3, 0, 3]) lbox(wr, 0, lz, 2.35, 1.5, -2, 6);
  lbox(wr, 0, 5.8, 1.6, 1.6, -2, 6);
  put('rowboat', 17.5, 73.5, 2.3, 1, 0, { float: 1 });
  const rb = put('rowboat', -14, 68, 0.9, 1, groundY(-14, 68) - 0.02, { rz: 0.32 });
  lbox(rb, 0, 0, 0.7, 1.9, -1, 0.9);

  // market
  const sg = put('stall_guns', STALL_GUNS.x, STALL_GUNS.z, STALL_GUNS.yaw, 1, CAMP_Y);
  lbox(sg, -0.35, 0.92, 1.85, 0.36, 0, 1.15);
  lbox(sg, 0, -1.5, 2.5, 0.12, 0, 3);
  lbox(sg, -2.45, -0.35, 0.1, 1.1, 0, 1.2);
  lbox(sg, 2.45, -0.35, 0.1, 1.1, 0, 1.2);
  lbox(sg, 1.85, -0.95, 0.45, 0.4, 0, 1.3);
  lbox(sg, 1.85, 0.8, 0.4, 0.4, 0, 0.7);
  lbox(sg, -3.1, 0.5, 0.42, 0.7, 0, 0.95);
  const sb = put('stall_build', STALL_BUILD.x, STALL_BUILD.z, STALL_BUILD.yaw, 1, CAMP_Y);
  lbox(sb, -0.35, 1.04, 1.45, 0.33, 0, 1.05);
  lbox(sb, 0, -1.56, 2.5, 0.12, 0, 1.6);
  lbox(sb, -3.34, 0, 0.6, 1.6, 0, 0.75);
  lbox(sb, 3.75, -0.55, 0.7, 0.7, 0, 1.0);
  for (const s of [-1, 1]) for (const z of [-1.5, 1.5]) lbox(sb, s * 2.5, z, 0.12, 0.12, 0, 3);
  const deco = (k, x, z, yaw, r, h = 1) => {
    const o = put(k, x, z, yaw);
    if (r) circle(x, z, r, o.y - 0.5, o.y + h);
    return o;
  };
  deco('crate_p', -27.4, 16.8, 0.4, 0.55, 0.8);
  deco('crate_p', -28.5, 17.5, 1.1, 0.55, 0.8);
  deco('barrel_p', -27.6, -3.2, 0, 0.34, 0.9);
  deco('barrel_r', -26.9, -2.6, 1, 0.34, 0.9);
  deco('signpost', -24.2, 3.2, 2.5, 0.12, 2);
  deco('lamp', -26.6, 6.2, 0.6, 0.12, 2.6);
  deco('lamp', -28.2, 13.6, 1.1, 0.12, 2.6);

  // abandoned camp at the edge of the clearing
  const t1 = deco('tent', 14.5, -26.5, 2.7, 0);
  lbox(t1, 0, 0, 1.2, 1.5, 0, 1.6);
  const t2 = deco('tent', 20.2, -23, 2.1, 0);
  lbox(t2, 0, 0, 1.2, 1.5, 0, 1.6);
  deco('crate_p', 17.6, -28.2, 0.3, 0.55, 0.8);
  deco('barrel_p', 11.6, -28.6, 0, 0.34, 0.9);
  for (const [x, z, y] of [[-6, 31.5, 0.1], [-9.4, 31.8, -0.06], [10.5, 31.2, 0.05], [27.5, -14, 1.3], [28.4, -10.6, 1.35], [-20, -23, 0.75]]) put('fence', x, z, y);
  deco('barrel_r', 12, 72.6, 0, 0.34, 0.9);
  deco('crate_p', 5.4, 69.4, 0.7, 0.55, 0.8);

  // a hut put together from the same planks the camp uses. c: cells wide and deep; gaps: walls that are missing
  const hut = (cx, cz, yaw, w, d, m, gaps, roof = false) => {
    const y = groundY(cx, cz), C = Math.cos(yaw), S = Math.sin(yaw), at = (lx, lz) => [cx + lx * C + lz * S, cz - lx * S + lz * C];
    const side = (lx, lz, turn, i) => {
      const t = gaps[i] ?? 'wall';
      if (!t) return;
      const [x, z] = at(lx, lz), o = put(`${t}_${m}`, x, z, yaw + turn, 1, y - 0.04);
      if (t === 'door') { lbox(o, -1.09, 0, 0.41, 0.13, 0, 3); lbox(o, 1.09, 0, 0.41, 0.13, 0, 3); } else lbox(o, 0, 0, 1.5, t === 'barricade' ? 0.24 : 0.13, 0, t === 'barricade' ? 1 : 3);
    };
    let i = 0;
    for (let a = 0; a < w; a++) { side((a - (w - 1) / 2) * 3, -d * 1.5, 0, i++); side((a - (w - 1) / 2) * 3, d * 1.5, Math.PI, i++); }
    for (let b = 0; b < d; b++) { side(-w * 1.5, (b - (d - 1) / 2) * 3, Math.PI / 2, i++); side(w * 1.5, (b - (d - 1) / 2) * 3, -Math.PI / 2, i++); }
    for (let a = 0; a < w; a++) for (let b = 0; b < d; b++) { const [x, z] = at((a - (w - 1) / 2) * 3, (b - (d - 1) / 2) * 3); put(`floor_${m === 'metal' ? 'wood' : m}`, x, z, yaw, 1, y + 0.03); if (roof) put(`floor_${m}`, x, z, yaw, 1, y + 2.98); }
    return { at, y };
  };
  // the farm: a house without a roof, a shed, fences round what used to be fields
  hut(-101, 9, 0.35, 2, 2, 'wood', { 0: 'window', 1: 'door', 3: 'barricade', 5: null, 6: 'window' });
  hut(-91, 22, -0.5, 1, 1, 'wood', { 1: 'door' }, true);
  for (const [x, z, y] of [[-108, 19, 1.4], [-107, 23, 1.2], [-104, 26, 0.3], [-100.6, 27, 0.2], [-97, 27.5, 0.1]]) put('fence', x, z, y);
  deco('barrel_p', -96.6, 7.2, 0.4, 0.34, 0.9); deco('crate_p', -88.4, 19.4, 0.8, 0.55, 0.8); deco('signpost', -84, 11.6, 1.2, 0.12, 2);
  // soldiers who thought they could hold a beach
  for (const [x, z, y] of [[96.5, -26, 0.4], [102.6, -27, -0.2], [106.4, -20.5, -1.3]]) lbox(deco('tent', x, z, y, 0), 0, 0, 1.2, 1.5, 0, 1.6);
  for (const [x, z, y] of [[90.5, -9.6, 0.3], [87.6, -11.6, 0.8], [98.4, -7.6, 0], [108.4, -13.5, -0.9]]) lbox(put('barricade_stone', x, z, y), 0, 0, 1.45, 0.24, 0, 1);
  deco('lamp', 99.4, -16.4, 0.4, 0.12, 2.6); deco('barrel_r', 94.6, -17.8, 0, 0.34, 0.9); deco('barrel_r', 95.4, -18.4, 1, 0.34, 0.9);
  for (const [x, z, y] of [[101.6, -18, 0.3], [102.8, -18.6, 1.2], [92.2, -22.4, 0.7]]) deco('crate_p', x, z, y, 0.55, 0.8);
  // the graveyard gave the island its other name
  for (let i = 0; i < 26; i++) {
    const a = Math.floor(i / 7), b = i % 7, x = -92 + (b - 3) * 2.9 + (R() - 0.5) * 0.7, z = -47.5 + a * 3.6 + (R() - 0.5) * 0.6;
    if (R() < 0.12) continue;
    const o = put(R() < 0.55 ? 'grave1' : 'grave2', x, z, (R() - 0.5) * 0.5, 0.9 + R() * 0.25, groundY(x, z), { rz: (R() - 0.5) * 0.18 });
    circle(o.x, o.z, 0.3, o.y - 0.5, o.y + 1);
  }
  for (const [x, z, y] of [[-102.5, -51, 1.5], [-102.8, -46, 1.6], [-81.8, -50, 1.5], [-81.6, -44.6, 1.6], [-97, -55, 0], [-88, -55.2, 0]]) put('fence', x, z, y);
  deco('dead2', -100.4, -38.6, 1, 0.24, 6);
  // huts by the western beach
  hut(-131, -4, 0.15, 1, 1, 'wood', { 1: 'door', 2: 'window' }, true);
  hut(-124.5, 6.5, 2.6, 2, 1, 'wood', { 1: 'door', 0: 'window', 4: null });
  const rb2 = put('rowboat', -135.5, 7, 1.1, 1, groundY(-135.5, 7) - 0.02, { rz: 0.3 });
  lbox(rb2, 0, 0, 0.7, 1.9, -1, 0.9);
  deco('barrel_p', -127.4, -2.2, 0, 0.34, 0.9); deco('crate_p', -120.6, 3.4, 1, 0.55, 0.8);
  // the mast on the knoll, and what is left of a chapel
  const mast = put('mast', 66, -52, 0.4);
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) lbox(mast, a * 1.15, b * 1.15, 0.16, 0.16, -1, 9);
  hut(71.5, -56, 0.4, 1, 1, 'metal', { 0: null, 2: 'window' }, true);
  deco('barrel_r', 63, -48.4, 0, 0.34, 0.9);
  hut(63, 7, 0.6, 2, 3, 'stone', { 0: 'window', 1: 'door', 3: null, 5: 'window', 6: 'barricade', 8: null, 9: 'window' });

  // driftwood
  for (let i = 0; i < 24; i++) {
    const a = R() * 6.283;
    const rr = coastRadius(a) - 3 - R() * 7;
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    if (groundY(x, z) < 0.35 || groundY(x, z) > 2.2 || Math.hypot(x - 9, z - 72) < 7) continue;
    put('drift', x, z, R() * 6.28, 0.7 + R() * 0.7);
  }

  const far = (x, z, o, d) => Math.hypot(x - o.x, z - o.z) > d;
  const open = (x, z, pad) => Math.hypot(x, z) > CAMP_R + 6 + pad && far(x, z, MARKET, 11.5 + pad) && far(x, z, LIGHTHOUSE, 8.5 + pad) && far(x, z, WRECK, 11 + pad) && far(x, z, { x: 17, z: -25 }, 6.5) && far(x, z, { x: -14, z: 68 }, 3.4 + pad) && far(x, z, LAGOON, LAGOON.r * 0.9 + pad) && CLEARED.every((p) => !p.r || far(x, z, p, p.r + pad)) && pathMask(x, z) < 0.05 && !(Math.abs(x - PIER.x) < 5 && z > 60);

  // big rocks: headland cliffs, points along the coast, a few inland
  const rock = (k, x, z, s, sink) => {
    const y = groundY(x, z) - sink * s;
    const o = { k, x, y, z, s, r: R() * 6.283, t: (R() - 0.5) * 0.3 };
    rocks.push(o);
    const base = { rock1: 1.05, rock2: 0.85, rock3: 1.25, rock4: 0.8, cliff1: 2.4, cliff2: 2.9 }[k];
    const top = { rock1: 0.8, rock2: 1.15, rock3: 0.55, rock4: 0.7, cliff1: 3.2, cliff2: 2.2 }[k];
    circle(x, z, base * s * 0.88, y - 3, y + top * s, 1, { q: rocks.length - 1 });
  };
  for (let i = 0; i < 26; i++) {
    const a = -Math.PI / 2 + (R() - 0.5) * 2.1;
    const rr = coastRadius(a) + 1 - R() * 7;
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    if (!far(x, z, LIGHTHOUSE, 9)) continue;
    rock(R() < 0.5 ? 'cliff1' : 'cliff2', x, z, 0.75 + R() * 0.75, 0.9);
  }
  for (let i = 0; i < 96; i++) {
    const a = R() * 6.283;
    const rr = coastRadius(a) + 5 - R() * 11;
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    if (!open(x, z, 0) || Math.sin(a) > 0.82) continue;
    const c = vnoise(x * 0.05, z * 0.05, 77);
    if (c < 0.05) continue;
    rock(['rock1', 'rock2', 'rock3'][(R() * 3) | 0], x, z, 0.8 + R() * 1.4, 0.35);
    if (R() < 0.6) rock('rock4', x + (R() - 0.5) * 4, z + (R() - 0.5) * 4, 0.5 + R() * 0.7, 0.3);
  }
  for (let i = 0; i < 150; i++) {
    const a = R() * 6.283, rr = 34 + R() * (coastRadius(a) - 42);
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    if (groundY(x, z) < 1.5 || !open(x, z, 1.5) || vnoise(x * 0.06, z * 0.06, 88) < 0.1) continue;
    rock(['rock1', 'rock3', 'rock4', 'rock2'][(R() * 4) | 0], x, z, 0.6 + R() * 1.1, 0.35);
  }

  // trees on a jittered grid; type follows distance from the sea
  const step = 4.6;
  for (let gz = -HALF; gz < HALF; gz += step) {
    for (let gx = -HALF; gx < HALF; gx += step) {
      const x = gx + (R() - 0.1) * step * 0.95, z = gz + (R() - 0.1) * step * 0.95;
      const q = R(), q2 = R(), q3 = R();
      const y = groundY(x, z);
      if (y < 1.35 || !open(x, z, 1.4)) continue;
      const sl = slopeAt(x, z);
      if (sl > 0.75) continue;
      const den = 0.52 + 0.75 * fbm(x * 0.045, z * 0.045, 2, 55);
      const d = shoreDist(x, z);
      const inland = smooth(20, 36, d);
      if (q > den * lerp(0.34, 0.92, inland)) continue;
      let blocked = false;
      for (const c of circles) if (c.k === 1 && Math.hypot(c.x - x, c.z - z) < c.r + 0.8) { blocked = true; break; }
      if (blocked) continue;
      const dry = vnoise(x * 0.03, z * 0.03, 91) > 0.42 || (z < -48 && q2 < 0.35);
      let k;
      if (d < 21 || q2 < 0.22 - inland * 0.06) k = ['palm1', 'palm2', 'palm3'][(q3 * 3) | 0];
      else if (dry && q2 < 0.62) k = q3 < 0.6 ? 'dead1' : 'dead2';
      else k = ['tree1', 'tree2', 'tree3'][(q3 * 3) | 0];
      const s = 0.82 + R() * 0.42;
      const rad = { p: 0.2, t: 0.34, d: 0.26 }[k[0]] * s;
      trees.push({ k, x, y: y - 0.05, z, s, r: R() * 6.283 });
      circle(x, z, rad, y - 1, y + 6, 2, { t: trees.length - 1 });
      // undergrowth clusters
      const nb = inland > 0.4 ? 2 + (R() * 3) | 0 : R() < 0.5 ? 1 : 0;
      for (let i = 0; i < nb; i++) {
        const a = R() * 6.283, rr = 0.8 + R() * 2.6;
        const bx = x + Math.cos(a) * rr, bz = z + Math.sin(a) * rr;
        if (!open(bx, bz, -1.5)) continue;
        const by = groundY(bx, bz);
        if (by < 1.6) continue;
        const w = R();
        brush.push({ k: w < 0.42 ? 'fern' : w < 0.74 ? 'shrub' : 'leafy', x: bx, y: by - 0.03, z: bz, s: 0.75 + R() * 0.75, r: R() * 6.283 });
      }
    }
  }
  // dune grass and clearing edges
  for (let i = 0; i < 2000; i++) {
    const a = R() * 6.283, rr = 30 + R() * (coastRadius(a) - 26);
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    const y = groundY(x, z);
    if (y < 1.25 || !open(x, z, -4.5)) continue;
    const dune = y < 3.1;
    if (dune ? vnoise(x * 0.09, z * 0.09, 66) < 0.05 : R() > 0.22) continue;
    brush.push({ k: 'reed', x, y: y - 0.04, z, s: 0.7 + R() * 0.7, r: R() * 6.283 });
  }

  settle(now, { trees, rocks, brush, props, circles, boxes });
  const from = props.length, wires = wayside(put, lbox, circle);
  // nothing grows where a wreck stands, or under the roof of the petrol station
  const under = (o, pad) => (Math.abs(o.x - 37.6) < 4.6 && Math.abs(o.z - 24) < 4.6) || props.slice(from).some((p) => { const h = HULK[p.k.replace(/\d/, '')]; return h && Math.hypot(o.x - p.x, o.z - p.z) < (h[1] > 2.4 ? h[1] + 1.2 : h[1] * 0.8) + pad; });
  for (const l of [trees, brush]) for (const o of l) if (!o.gone && under(o, l === trees ? 0.9 : 0.3)) o.gone = true;
  for (const o of circles) if (o.t !== undefined && trees[o.t].gone) o.gone = true;
  // younger wood, most of it dead before it was grown
  for (let i = 0, n = 0; i < 700 && n < 66; i++) {
    const a = dice(i, 21) * 6.283, rr = 34 + dice(i, 22) * (coastRadius(a) - 50), x = Math.cos(a) * rr, z = Math.sin(a) * rr, y = groundY(x, z);
    if (y < 1.5 || !open(x, z, 1.4) || builtUp(x, z, 3.4) || roadDist(x, z) < 4.4 || Math.hypot(x - PAD.x, z - PAD.z) < PAD.r + 7.6 || slopeAt(x, z) > 0.7 || trees.some((o) => !o.gone && Math.hypot(o.x - x, o.z - z) < 3.3) || rocks.some((o) => !o.gone && Math.hypot(o.x - x, o.z - z) < 1.6 * o.s + 0.8)) continue;
    const s = 0.8 + dice(i, 23) * 0.42, q = dice(i, 24), k = q < 0.40 ? 'dead1' : q < 0.66 ? 'dead2' : ['tree1', 'tree2', 'tree3'][Math.floor(dice(i, 25) * 3)];
    trees.push({ k, x, y: y - 0.05, z, s, r: dice(i, 26) * 6.283 });
    circle(x, z, (k[0] === 't' ? 0.34 : 0.26) * s, y - 1, y + 6, 2, { t: trees.length - 1 });
    n++;
  }
  // where the land ends in the west and in the east it breaks off
  for (let i = 0; i < 46; i++) {
    const a = (i % 2 ? -0.12 : 3.06) + (dice(i, 31) - 0.5) * 1.5, rr = coastRadius(a) - 1.5 - dice(i, 32) * 8, x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    if (groundY(x, z) < 0.2 || !open(x, z, 0) || roadDist(x, z) < 8) continue;
    rock(dice(i, 33) < 0.5 ? 'cliff1' : 'cliff2', x, z, 0.8 + dice(i, 34) * 0.9, 0.9);
  }
  world = { trees, rocks, brush: brush.filter((o) => !o.gone), props, wires, circles: circles.filter((o) => !o.gone), boxes, solids, pier };
  world.hash = makeHash(world.circles, boxes);
  return world;
}

// ------------------------------------------------------------- collision --
const HC = 4;
const HN = Math.ceil((HALF * 2) / HC);
function makeHash(circles, boxes) {
  const cells = new Array(HN * HN);
  const add = (o, x0, z0, x1, z1) => {
    const i0 = clamp(Math.floor((x0 + HALF) / HC), 0, HN - 1), i1 = clamp(Math.floor((x1 + HALF) / HC), 0, HN - 1);
    const j0 = clamp(Math.floor((z0 + HALF) / HC), 0, HN - 1), j1 = clamp(Math.floor((z1 + HALF) / HC), 0, HN - 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) (cells[j * HN + i] ??= []).push(o);
  };
  const pad = 0.8;
  for (const c of circles) add(c, c.x - c.r - pad, c.z - c.r - pad, c.x + c.r + pad, c.z + c.r + pad);
  for (const b of boxes) {
    const ex = Math.abs(b.c) * b.hx + Math.abs(b.s) * b.hz, ez = Math.abs(b.s) * b.hx + Math.abs(b.c) * b.hz;
    add(b, b.x - ex - pad, b.z - ez - pad, b.x + ex + pad, b.z + ez + pad);
  }
  return cells;
}

/**
 * Trees that are no longer there. The island is shared by every camp on a server, so
 * each camp says which of them it has cut down before it moves anybody.
 */
let FELL = null;
export const useFelled = (set) => { FELL = set; };
const cut = (o) => o.t !== undefined && FELL !== null && FELL.has(o.t);

const NONE = [];
export function collidersNear(x, z) {
  const i = Math.floor((x + HALF) / HC), j = Math.floor((z + HALF) / HC);
  if (i < 0 || j < 0 || i >= HN || j >= HN) return NONE;
  return (world ?? buildWorld()).hash[j * HN + i] ?? NONE;
}

/** Push a vertical capsule out of trees, rocks and props. Mutates p {x,z}. */
export function pushStatic(p, r, y0, y1) {
  let hit = false;
  for (const o of collidersNear(p.x, p.z)) {
    if (y1 < o.y0 || y0 > o.y1 - 0.05 || cut(o)) continue;
    if (o.r !== undefined && o.hx === undefined) {
      const dx = p.x - o.x, dz = p.z - o.z;
      const m = o.r + r;
      const d2 = dx * dx + dz * dz;
      if (d2 < m * m) {
        const d = Math.sqrt(d2) || 1e-4;
        p.x = o.x + (dx / d) * m;
        p.z = o.z + (dz / d) * m;
        hit = true;
      }
    } else {
      const dx = p.x - o.x, dz = p.z - o.z;
      const lx = dx * o.c - dz * o.s, lz = dx * o.s + dz * o.c;
      const cx = clamp(lx, -o.hx, o.hx), cz = clamp(lz, -o.hz, o.hz);
      let ex = lx - cx, ez = lz - cz;
      const d2 = ex * ex + ez * ez;
      if (d2 >= r * r) continue;
      let nx, nz;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        nx = cx + (ex / d) * r;
        nz = cz + (ez / d) * r;
      } else if (o.hx - Math.abs(lx) < o.hz - Math.abs(lz)) {
        nx = Math.sign(lx || 1) * (o.hx + r);
        nz = lz;
      } else {
        nx = lx;
        nz = Math.sign(lz || 1) * (o.hz + r);
      }
      p.x = o.x + nx * o.c + nz * o.s;
      p.z = o.z - nx * o.s + nz * o.c;
      hit = true;
    }
  }
  return hit;
}

/** The pier deck is the only walkable surface off the terrain besides builds. */
export function deckY(x, z) {
  return Math.abs(x - PIER.x) < 1.42 && z > PIER.z - 0.2 && z < PIER.z + 27.1 ? 1.33 : -99;
}

/** First thing a ray meets among static colliders and terrain. */
export function rayStatic(ox, oy, oz, dx, dy, dz, max) {
  let best = max, kind = 0;
  // terrain by marching then bisection
  let t = 0, pt = 0;
  let prev = oy - groundY(ox, oz);
  while (t < best) {
    t += Math.max(0.35, Math.min(4, Math.abs(prev) * 0.6));
    const x = ox + dx * t, y = oy + dy * t, z = oz + dz * t;
    const g = y - Math.max(groundY(x, z), y > -0.5 && y < 0.02 ? 0 : -99);
    if (g < 0) {
      let a = pt, b = t;
      for (let i = 0; i < 9; i++) {
        const m = (a + b) / 2;
        if (oy + dy * m - groundY(ox + dx * m, oz + dz * m) < 0) b = m;
        else a = m;
      }
      if (b < best) { best = b; kind = 1; }
      break;
    }
    prev = g;
    pt = t;
    if (oy + dy * t > 40 && dy > 0) break;
  }
  // colliders: walk the hash cells
  const L = Math.min(best, max);
  const n = Math.ceil(L / 2);
  let last = null;
  const seen = new Set();
  for (let i = 0; i <= n; i++) {
    const s = (i / n) * L;
    const c = collidersNear(ox + dx * s, oz + dz * s);
    if (c === last) continue;
    last = c;
    for (const o of c) {
      if (seen.has(o) || cut(o)) continue;
      seen.add(o);
      const h = o.hx === undefined ? rayCyl(o, ox, oy, oz, dx, dy, dz) : rayBox(o, ox, oy, oz, dx, dy, dz);
      if (h > 0 && h < best) { best = h; kind = o.k === 2 ? 2 : o.k === 1 ? 3 : 4; }
    }
  }
  return { t: best, kind };
}

function rayCyl(o, ox, oy, oz, dx, dy, dz) {
  const x = ox - o.x, z = oz - o.z;
  const a = dx * dx + dz * dz;
  if (a < 1e-9) return -1;
  const b = x * dx + z * dz, c = x * x + z * z - o.r * o.r;
  const D = b * b - a * c;
  if (D < 0) return -1;
  const t = (-b - Math.sqrt(D)) / a;
  if (t < 0) return -1;
  const y = oy + dy * t;
  if (y > o.y0 && y < o.y1) return t;
  if (dy < 0 && y >= o.y1) {
    const t2 = (o.y1 - oy) / dy;
    const qx = x + dx * t2, qz = z + dz * t2;
    if (t2 > 0 && qx * qx + qz * qz < o.r * o.r) return t2;
  }
  return -1;
}

export function rayBox(o, ox, oy, oz, dx, dy, dz) {
  const px = ox - o.x, pz = oz - o.z;
  const lx = px * o.c - pz * o.s, lz = px * o.s + pz * o.c;
  const vx = dx * o.c - dz * o.s, vz = dx * o.s + dz * o.c;
  let t0 = 0, t1 = 1e9;
  for (const [p, v, a, b] of [[lx, vx, -o.hx, o.hx], [oy, dy, o.y0, o.y1], [lz, vz, -o.hz, o.hz]]) {
    if (Math.abs(v) < 1e-9) { if (p < a || p > b) return -1; continue; }
    let q = (a - p) / v, w = (b - p) / v;
    if (q > w) [q, w] = [w, q];
    if (q > t0) t0 = q;
    if (w < t1) t1 = w;
    if (t0 > t1) return -1;
  }
  return t0 > 0 ? t0 : -1;
}

/** Trees standing within r of a point, by number. */
export function treesNear(x, z, r) {
  const W = world ?? buildWorld(), out = [];
  for (const c of W.circles) if (c.t !== undefined && !cut(c) && Math.hypot(c.x - x, c.z - z) < r + c.r) out.push(c.t);
  return out;
}

/** Trunks and rocks near a point that somebody could stand behind. */
export function coverNear(x, z, r) {
  const out = new Set();
  for (let a = -r; a <= r; a += HC) for (let b = -r; b <= r; b += HC) for (const o of collidersNear(x + a, z + b)) if ((o.k === 1 || o.k === 2) && o.r > 0.15 && !cut(o)) out.add(o);
  return out;
}

/** The rock a blade would strike from here, or null. */
export function rockAhead(x, z, fx, fz) {
  for (const o of collidersNear(x + fx, z + fz)) if (o.k === 1 && o.q !== undefined && Math.hypot(x + fx * 1.1 - o.x, z + fz * 1.1 - o.z) < o.r + 0.55) return o;
  return null;
}

/** Rock, tree or prop in the way of something r wide? Trees can be asked to count or not. */
export function inTheWay(x, z, r, y0, y1, trees = false) {
  const seen = new Set();
  for (const [a, b] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) for (const o of collidersNear(x + a, z + b)) {
    if (seen.has(o)) continue;
    seen.add(o);
    if ((o.k === 2 && !trees) || cut(o) || y1 < o.y0 || y0 > o.y1) continue;
    const d = o.hx === undefined ? Math.hypot(o.x - x, o.z - z) - o.r : Math.hypot(Math.max(0, Math.abs((x - o.x) * o.c - (z - o.z) * o.s) - o.hx), Math.max(0, Math.abs((x - o.x) * o.s + (z - o.z) * o.c) - o.hz));
    if (d < r) return o;
  }
  return null;
}

/** Is there water to fish or drink from a couple of steps ahead? */
export function waterAhead(x, z, yaw, far = 3) {
  for (let d = 0.8; d <= far; d += 0.7) if (groundY(x + Math.sin(yaw) * d, z + Math.cos(yaw) * d) < -0.35) return true;
  return deckY(x, z) > -50 && Math.abs(x + Math.sin(yaw) * 2 - PIER.x) > 1.4;
}
export const atLagoon = (x, z, pad = 5) => Math.hypot(x - LAGOON.x, z - LAGOON.z) < LAGOON.r + pad;
