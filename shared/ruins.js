/**
 * The old buildings: a hospital and a hotel to climb floor by floor, and the houses, the
 * school, the church and the petrol station round them. All of them stand on the same three
 * metre grid the survivors build on, but nobody can add to them or pull them down. A plan is
 * drawn in letters, one storey at a time: cells, and between them whatever parts them.
 *
 *   between   # wall   W boarded window   D door   O doorway   X way in   P parapet
 *             G shutter, opens once the floor is clear   S steel door, only for the living
 *   cells     . floor   o hole above a staircase   ^ v < > staircase   _ nothing at all
 *             L lift   * box of a safe room, or the reward on the roof   $ chest
 *             anything else is furniture (y is the water tank on a roof), see THINGS
 */
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const CELLS = 56; // cells run -CELLS..CELLS-1, as in build.js
const ST_H = 3;

/** Furniture. b: what is in the way, as [x, z, half width, half depth, height] with the wall behind it at -z. */
export const THINGS = {
  b: { k: 'bed', b: [0, -0.4, 0.55, 1.04, 0.62] },
  k: { k: 'cabinet', b: [0, -1.12, 0.6, 0.27, 1.95] },
  t: { k: 'desk', b: [0, -0.86, 0.75, 0.4, 0.78] },
  s: { k: 'sofa', b: [0, -1.0, 0.95, 0.4, 0.5] },
  r: { k: 'counter', b: [0, 0, 1.4, 0.34, 1.08] },
  g: { k: 'gurney', b: [-0.85, -0.1, 0.36, 0.98, 0.84] },
  h: { k: 'wheelchair', b: [0.75, -0.7, 0.34, 0.36, 0.9] },
  m: { k: 'slab', b: [0, 0, 0.42, 1.0, 0.92] },
  u: { k: 'sink', b: [0, -1.08, 0.62, 0.3, 0.9] },
  p: { k: 'pot', b: [-1.0, -1.0, 0.24, 0.24, 0.9] },
  x: { k: 'rubble', b: null },
  e: { k: 'pew', b: [0, 0, 1.25, 0.26, 0.85] },
  a: { k: 'altar', b: [0, -0.5, 0.95, 0.4, 1.0] },
  c: { k: 'pupil', b: [0, 0, 0.62, 0.42, 0.74] },
  n: { k: 'piano', b: [0, -0.95, 0.78, 0.36, 1.25] },
  q: { k: 'shelf', b: [0, 0, 1.15, 0.24, 1.5] },
  y: { k: 'tank', b: [0, 0, 1.05, 1.05, 2.2] },
};

// ------------------------------------------------------------------ the plans --
const HOSPITAL = [`
+W+W+#+W+W+W+#+
#x#. .#t .#. u#
+#+ + + + + + +
#^#. s#. k#. .#
+G+D+#+D+#+#+D+
W. . . . . . .W
+ + + + +#+D+#+
#. s . r#k .#x#
+ + + + + + + +
#L . . .#. b#.W
+#+W+W+X+W+W+W+`, `
+#+W+W+W+W+W+#+
#.D. .#b b#. .#
+ + + + + + + +
#o#. .#. .#. k#
+#+D+#+D+#+D+#+
W. . g . . h .W
+#+D+#+#+D+#+G+
#b . b#. .#t#v#
+ + + + + + +#+
#b . b#b .Dk#x#
+W+W+W+W+W+#+#+`, `
+#+W+W+W+W+W+#+
#x#b b#m .#k .#
+#+ + + + + + +
#^#. .#. u#. t#
+G+D+#+D+#+#+D+
W. . h . g . .W
+S+#+D+#+D+#+#+
#* .#. b#b .#o#
+ + + + + + + +
#L .#b .#. .D.#
+#+#+W+W+W+W+#+`, `
+#+W+W+W+W+W+#+
#.D. .#u m .#k#
+ + + + + + + +
#o#k t#. . .D.#
+#+D+#+D+#+#+#+
W. . x . . g .W
+#+D+#+D+#+#+G+
#m .#t .#x .#v#
+ + + + + + +#+
#. k#. kD. b#x#
+W+W+W+W+W+W+#+`, `
+#+W+W+W+W+W+#+
#x#. . m . . k#
+#+ + + + + + +
#^#. . . . . .#
+G+ + + + + + +
W. . . . . . .W
+#+#+ + + + +#+
#k .#. m . .#o#
+ + + + + + + +
#. .D. . . .D.#
+W+W+W+W+W+W+#+`, `
+P+P+P+P+P+P+P+
P. . . . . . yP
+ + + + + + + +
PoP. . . * . .P
+P+ + + + + + +
P. . . . . . .P
+ + + + + + + +
P. . . . . . .P
+ + + + + + + +
PL . . . . . .P
+P+P+P+P+P+P+P+`];

const LOBBY = `
+W+W+W+W+W+W+#+
#x#s .#t t#k u#
+#+ + + + + + +
#^#. t#. .#. .#
+G+ + +D+#+#+D+
W. p . . . . .#
+ + + + +#+D+#+
Ws . . r#n .#x#
+ + + + + + + +
#L . p .#. kD.#
+#+W+W+X+W+W+#+`, DINING = `
+#+W+W+W+W+W+#+
#.D. t . t#u t#
+ + + + + + + +
#o#t . t .Dk .#
+#+ + +#+D+#+#+
W. . x . . . .W
+#+D+#+#+D+#+G+
#k .#t t#. .#v#
+ + + + + + +#+
#. u#. .D. k#x#
+W+W+W+W+W+W+#+`, ROOMS = `
+#+W+W+W+W+W+#+
#x#b k#b .#. b#
+#+ + + + + + +
#^#. .#. k#t .#
+G+D+#+D+#+D+#+
W. . . p . . .W
+D+#+#+D+#+D+#+
#. b#k .#k .#o#
+ + + + + + + +
#u .#b .#. .D.#
+W+W+W+W+W+W+#+`, REFUGE = `
+#+W+W+W+W+W+#+
#.D. .#b .#u b#
+ + + + + + + +
#o#t .#. k#. .#
+#+D+#+D+#+#+D+
W. . . . p . .W
+#+S+#+#+D+#+G+
#* .#b .#. s#v#
+ + + + + + +#+
#L .#. kDt .#x#
+#+#+W+W+W+W+#+`, SUITES = `
+#+W+W+W+W+W+#+
#x#t . . s#b u#
+#+ + + + + + +
#^#. s . .#. .#
+G+#+D+#+#+#+D+
W. . . . h . .W
+#+D+#+D+#+D+#+
#b .#. k#. t#o#
+ + + + + + + +
#. u#b .#k .D.#
+W+W+W+W+W+W+#+`, LOUNGE = `
+#+W+W+W+W+W+#+
#.D. b#. s t .#
+ + + + + + + +
#o#k .#. . . x#
+#+D+#+ + +D+#+
W. . g . . . .W
+#+D+#+D+#+#+G+
#b .#b .#k .#v#
+ + + + + + +#+
#. k#. uD. b#x#
+W+W+W+W+W+W+#+`, BALL = `
+#+W+W+W+W+W+#+
#.D. . . . . .#
+ + + + + + + +
#o#. t . t . .#
+#+ + + + + + +
W. . . . . . .W
+ + + + + + +G+
W. . t . t .#v#
+ + + + + + +#+
Wn s . . . s#x#
+W+W+W+W+W+W+#+`, ROOF = `
+P+P+P+P+P+P+P+
Py . . . . . .P
+ + + + + + + +
P. . . . . . .P
+ + + + + + + +
P. . . * . . .P
+ + + + + + +P+
P. . . . . .PoP
+ + + + + + + +
PL . . . . . .P
+P+P+P+P+P+P+P+`;

const HOUSE = [`
+W+W+W+
#b .#$#
+ + + +
W. .Dt#
+#+O+#+
#k . sW
+W+X+W+`], HOUSE2 = [`
+W+O+W+
#k . tW
+ + +#+
W. .D$#
+#+D+#+
#b .O.W
+W+W+X+`], SCHOOL = [`
+W+W+W+W+W+W+
#c . c#c . c#
+ + + + + + +
#. c .#. c $#
+D+#+#+#+#+D+
X. . . . k .W
+#+D+#+O+#+#+
#$ t#. . s x#
+W+W+W+O+W+W+`], CHURCH = [`
+#+W+#+
#. a $#
+ + + +
W. . .W
+ + + +
We . eW
+ + + +
We . eW
+ + + +
#. . .#
+#+X+#+`, `
+#+W+#+
#_ _ _#
+ + + +
W_ _ _W
+ + + +
W_ _ _W
+ + + +
W_ _ _W
+ + + +
#_ _ _#
+#+W+#+`], SHOP = [`
+W+W+W+
#r . .X
+ + + +
#$ q k#
+#+#+#+`];

/**
 * The buildings. x, z: cell of the north-west corner; y: height of the ground floor; fz: plan
 * turned upside down, so that the way in faces the camp; pad: how far the levelled ground reaches.
 */
const DRAWN = [
  { id: 'hospital', name: 'Saltmercy Hospital', kind: 'tower', skin: 'ward', x: -13, z: 10, y: 5.5, fz: 1, plans: HOSPITAL, boss: 'matron' },
  { id: 'hotel', name: 'Grand Ebbing Hotel', kind: 'tower', skin: 'hotel', x: -13, z: -15, y: 6.6, plans: [LOBBY, DINING, ROOMS, REFUGE, SUITES, LOUNGE, ROOMS, REFUGE, SUITES, BALL, ROOF], boss: 'porter', after: 'hospital' },
  { id: 'school', name: 'School', kind: 'place', skin: 'school', x: 26, z: 1, y: 6.2, plans: SCHOOL, roof: 'hip' },
  { id: 'church', name: 'Church', kind: 'place', skin: 'church', x: -31, z: -7, y: 6.2, plans: CHURCH, roof: 'steep' },
  { id: 'petrol', name: 'Petrol station', kind: 'place', skin: 'shop', x: 8, z: 7, y: 6, plans: SHOP, roof: 'flat' },
  { id: 'house1', name: 'Old house', kind: 'place', skin: 'house', x: 10, z: -9, y: 7, plans: HOUSE, roof: 'gable' },
  { id: 'house2', name: 'Old house', kind: 'place', skin: 'house', x: 13, z: -14, y: 7, plans: HOUSE2, roof: 'gable' },
  { id: 'house3', name: 'Old house', kind: 'place', skin: 'house', x: -25, z: 0, y: 7.2, plans: HOUSE2, roof: 'gable', fz: 1 },
  { id: 'house4', name: 'Old house', kind: 'place', skin: 'house', x: 18, z: 7, y: 5.8, plans: HOUSE, roof: 'gable', fz: 1 },
];

/** The same dice for everybody, wherever they are asked. */
export function dice(a, b = 0, c = 0, d = 0) {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647 + d * 1274126177) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

const TURNED = { '^': 'v', v: '^' };
/** What the letters say. ex: what lies along x at the north of a cell, ez: along z at its west. */
function read(text, fz) {
  const rows = text.split('\n').filter((r) => r.length), d = (rows.length - 1) / 2, w = (rows[0].length - 1) / 2;
  if (rows.some((r) => r.length !== w * 2 + 1)) throw new Error(`crooked plan:\n${text}`);
  const c = [], ex = [], ez = [];
  for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) { const k = rows[(fz ? d - 1 - z : z) * 2 + 1][x * 2 + 1]; c.push(fz ? TURNED[k] ?? k : k); }
  for (let z = 0; z <= d; z++) for (let x = 0; x < w; x++) ex.push(rows[(fz ? d - z : z) * 2][x * 2 + 1]);
  for (let z = 0; z < d; z++) for (let x = 0; x <= w; x++) ez.push(rows[(fz ? d - 1 - z : z) * 2 + 1][x * 2]);
  return { w, d, c, ex, ez };
}

const R_OF = { v: 0, '>': 1, '^': 2, '<': 3 }, STEP = [[0, 1], [1, 0], [0, -1], [-1, 0]];

export const SITES = DRAWN.map((D, i) => {
  const plans = D.plans.map((t) => read(t, D.fz)), { w, d } = plans[0], tower = D.kind === 'tower';
  const S = { ...D, i: i + 1, w, d, n: tower ? plans.length - 1 : plans.length, top: plans.length - 1, lv: [], safe: [], cx: (D.x + w / 2) * 3, cz: (D.z + d / 2) * 3, h: plans.length * ST_H };
  delete S.plans;
  plans.forEach((P, L) => {
    const at = (x, z) => (x < 0 || z < 0 || x >= w || z >= d ? '' : P.c[z * w + x]), ex = (x, z) => P.ex[z * w + x], ez = (x, z) => P.ez[z * (w + 1) + x];
    const q = { L, w, d, c: P.c, ex: P.ex, ez: P.ez, at, floor: [], stair: null, hole: null, come: null, lift: null, box: null, chests: [], things: [], lamps: [], room: new Int16Array(w * d).fill(-1), safe: new Set() };
    for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) {
      const k = at(x, z), mid = [(D.x + x + 0.5) * 3, (D.z + z + 0.5) * 3];
      if (k === '_') continue;
      if (k === 'o') { q.hole = [x, z]; continue; }
      q.floor.push([x, z]);
      if (R_OF[k] !== undefined) q.stair = { x, z, r: R_OF[k] };
      else if (k === 'L') q.lift = mid;
      else if (k === '*') q.box = mid;
      else if (k === '$') q.chests.push(mid);
      if (!THINGS[k] && k !== '*' && k !== 'L') continue;
      // against a wall, with its back to it
      const solid = (e) => e === '#' || e === 'W', sides = [ex(x, z), ez(x, z), ex(x, z + 1), ez(x + 1, z)], first = Math.floor(dice(S.i, L, x, z) * 4);
      let r = -1;
      for (const want of [(e) => e === '#', solid]) for (let j = 0; j < 4 && r < 0; j++) if (want(sides[(first + j) % 4])) r = (first + j) % 4;
      if (k === 'L') r = [1, 0, 3, 2].find((j) => sides[j] === '#' || sides[j] === 'P') ?? 1;
      if ('mr'.includes(k)) r = k === 'r' ? 1 : first;
      if (k === 'g' && r >= 0) r = (r + 3) % 4; // along the wall, or nobody gets past
      if (k === 'e' || k === 'a' || k === 'c') r = 0;
      q.things.push({ k: k === '*' ? 'box' : k === 'L' ? 'lift' : THINGS[k].k, x, z, r: r < 0 ? first : r, b: k === '*' ? [0, -0.98, 0.6, 0.36, 0.75] : k === 'L' ? null : THINGS[k].b, v: dice(S.i + 9, L, x, z) });
    }
    // rooms: everything one can walk to without a door
    let n = 0;
    for (let s = 0; s < w * d; s++) {
      if (q.room[s] >= 0 || P.c[s] === '_') continue;
      const todo = [s], own = [];
      q.room[s] = n;
      while (todo.length) {
        const c = todo.pop(), x = c % w, z = (c / w) | 0;
        own.push(c);
        for (const [a, b, e] of [[x, z - 1, ex(x, z)], [x, z + 1, ex(x, z + 1)], [x - 1, z, ez(x, z)], [x + 1, z, ez(x + 1, z)]]) if (e === ' ' && a >= 0 && b >= 0 && a < w && b < d && q.room[b * w + a] < 0) { q.room[b * w + a] = n; todo.push(b * w + a); }
      }
      if (own.some((c) => P.c[c] === '*') && P.ex.includes('S')) for (const c of own) q.safe.add(c);
      n++;
    }
    q.rooms = n;
    // where feet can get to from the way in, without the staircase and the safe room
    const low = S.lv[L - 1]?.stair, from = [];
    if (low) from.push([low.x + STEP[low.r][0], low.z + STEP[low.r][1]]);
    else for (let x = 0; x < w; x++) for (let z = 0; z < d; z++) if (ex(x, z) === 'X' || ex(x, z + 1) === 'X' || ez(x, z) === 'X' || ez(x + 1, z) === 'X') from.push([x, z]);
    const open = (e) => e === ' ' || e === 'D' || e === 'O', been = new Set(from.map(([x, z]) => z * w + x)), todo = [...from];
    while (todo.length) {
      const [x, z] = todo.pop();
      for (const [a, b, e] of [[x, z - 1, ex(x, z)], [x, z + 1, ex(x, z + 1)], [x - 1, z, ez(x, z)], [x + 1, z, ez(x + 1, z)]]) if (open(e) && a >= 0 && b >= 0 && a < w && b < d && !been.has(b * w + a) && !'o_'.includes(at(a, b))) { been.add(b * w + a); todo.push([a, b]); }
    }
    q.walk = [...been];
    q.from = from;
    S.lv.push(q);
  });
  // the way in, and which way is out
  const g = S.lv[0];
  for (let x = 0; x <= w && !S.door; x++) for (let z = 0; z <= d && !S.door; z++) {
    if (x < w && g.ex[z * w + x] === 'X') S.door = { x: (S.x + x + 0.5) * 3, z: (S.z + z) * 3, nx: 0, nz: z === 0 ? -1 : 1 };
    else if (z < d && g.ez[z * (w + 1) + x] === 'X') S.door = { x: (S.x + x) * 3, z: (S.z + z + 0.5) * 3, nx: x === 0 ? -1 : 1, nz: 0 };
  }
  for (const q of S.lv) {
    if (q.safe.size) S.safe.push(q.L);
    const low = S.lv[q.L - 1]?.stair;
    if (low) q.come = [low.x + STEP[low.r][0], low.z + STEP[low.r][1]];
    // most of the lamps are dead, some cannot make up their minds
    if (q.L < S.n) for (const [x, z] of q.floor) {
      const X = (S.x + x + 0.5) * 3, Z = (S.z + z + 0.5) * 3, near = q.lamps.filter((l) => Math.hypot(l.x - X, l.z - Z) < 11).map((l) => l.ch), ch = [0, 1, 2].find((c) => !near.includes(c));
      if (ch === undefined) continue; // no more than three may reach a spot
      const v = dice(S.i, q.L, x + 31, z + 17), safe = q.safe.has(z * q.w + x), hall = q.c[z * q.w + x] === '.' && q.ex[z * q.w + x] === ' ' ? 1 : 0;
      if (safe ? q.c[z * q.w + x] !== '*' && ![...q.lamps].some((l) => l.on === 2) : tower ? v < (hall ? 0.2 : 0.16) : v < 0.05) q.lamps.push({ x: X, z: Z, y: S.y + q.L * 3 + 2.62, ch, on: safe ? 2 : v < 0.07 ? 1 : 0.5 });
    }
  }
  return S;
});
export const TOWERS_OLD = SITES.filter((s) => s.kind === 'tower');
export const siteBy = Object.fromEntries(SITES.map((s) => [s.id, s]));

// ----------------------------------------------------------------- where is what --
const N = CELLS * 2, GROUND = new Uint8Array(N * N), NEAR = new Uint8Array(N * N);
for (const s of SITES) {
  for (let x = -1; x <= s.w; x++) for (let z = -1; z <= s.d; z++) {
    const k = (s.x + x + CELLS) * N + s.z + z + CELLS;
    NEAR[k] = s.i;
    if (x >= 0 && z >= 0 && x < s.w && z < s.d) GROUND[k] = s.i;
  }
}
const cellOf = (x, z) => { const a = Math.floor(x / 3) + CELLS, b = Math.floor(z / 3) + CELLS; return a < 0 || b < 0 || a >= N || b >= N ? -1 : a * N + b; };
/** The building that stands on this spot, or null. */
export const siteAt = (x, z) => { const k = cellOf(x, z), i = k < 0 ? 0 : GROUND[k]; return i ? SITES[i - 1] : null; };
/** The building whose walls may be within a cell of here, or null. */
export const siteNear = (x, z) => { const k = cellOf(x, z), i = k < 0 ? 0 : NEAR[k]; return i ? SITES[i - 1] : null; };
export const storeyOf = (s, y) => Math.max(0, Math.min(s.top, Math.floor((y - s.y + 0.7) / ST_H)));
/** The same for something in the air rather than on its feet. */
export const levelOf = (s, y) => Math.max(0, Math.min(s.top, Math.floor((y - s.y + 0.12) / ST_H)));
/** Two heights at a spot: is there a floor of an old building between them? */
export const parted = (x, z, y0, y1) => { const s = siteAt(x, z); return !!s && levelOf(s, y0) !== levelOf(s, y1); };
/** How far a spot lies outside the walls of a building. */
export const farFrom = (s, x, z) => Math.hypot(Math.max(0, Math.abs(x - s.cx) - s.w * 1.5), Math.max(0, Math.abs(z - s.cz) - s.d * 1.5));
/**
 * Where in the old buildings a point is: 0 outside and on the roofs, else the building's number
 * times sixteen, plus the storey.
 */
export function within(x, y, z) {
  const s = siteAt(x, z);
  if (!s || y < s.y - 1.2) return 0;
  const L = storeyOf(s, y);
  return s.kind === 'tower' && L >= s.n ? 0 : y > s.y + s.h ? 0 : s.i * 16 + L;
}
/** Is this in the safe room of a tower? */
export function safeAt(x, y, z) {
  const s = siteAt(x, z);
  if (!s || !s.safe.length) return false;
  const q = s.lv[storeyOf(s, y)];
  return q.safe.has((Math.floor(z / 3) - s.z) * s.w + Math.floor(x / 3) - s.x);
}
/** The middle of a cell on a storey, in metres. */
export const cellAt = (s, L, x, z) => [(s.x + x + 0.5) * 3, s.y + L * ST_H, (s.z + z + 0.5) * 3];

/** The number a shutter goes by. 15 stands for a tower's front door. */
export const gateOf = (s, L) => s.i * 16 + L;
export const FRONT = 15;

// --------------------------------------------------------------- level ground --
/** The ground was made level before anybody built here. */
export function levelled(h, x, z) {
  for (const s of SITES) {
    const dx = Math.max(0, Math.abs(x - s.cx) - s.w * 1.5), dz = Math.max(0, Math.abs(z - s.cz) - s.d * 1.5), r = Math.hypot(dx, dz);
    if (r < 9.5) { const k = 1 - smooth(2.4, 9.5, r); h += (s.y - 0.05 - h) * k; }
  }
  return h;
}
/** Does a spot lie on or right next to a building? */
export const builtUp = (x, z, pad = 1.5) => SITES.some((s) => Math.abs(x - s.cx) < s.w * 1.5 + pad && Math.abs(z - s.cz) < s.d * 1.5 + pad);
