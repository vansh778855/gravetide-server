/**
 * A camp that its members carry home. The free server forgets everything when it
 * sleeps or restarts, so every phone holds a signed copy of the last morning and can
 * open the camp again, a minute or a month later. Copies come from strangers' phones:
 * nothing in them is believed before it has been checked.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { BN, Build, MOST_PIECES, PER } from '../shared/build.js';
import * as R from '../shared/rules.js';
import { buildWorld } from '../shared/island.js';
import { NOTHING } from '../shared/lore.js';
import { STOWED } from '../shared/home.js';
import { goodPaint, twoFaced, variants } from '../shared/decor.js';
import { goodHaunt } from '../shared/haunt.js';
import { goodStory } from '../shared/story.js';
import { goodLook, goodCoat } from '../shared/looks.js';

/** Signs what the server hands out. The same after a restart when the host gives it something steady to hold on to. */
const SEED = createHash('sha256').update(process.env.SIGN_KEY || process.env.RENDER_SERVICE_ID || randomBytes(32)).digest();
let seed = SEED;
export const reseed = (s) => { seed = s ? createHash('sha256').update(s).digest() : SEED; };
export const sign = (text, len = 22) => createHmac('sha256', seed).update(text).digest('base64url').slice(0, len);
export const signed = (text, sig) => { const a = Buffer.from(sign(text, String(sig ?? '').length || 22)), b = Buffer.from(String(sig ?? '')); return b.length >= 16 && a.length === b.length && timingSafeEqual(a, b); };
/** The public face of a phone's private number. */
export const face = (uid) => createHash('sha256').update(`gravetide:${uid}`).digest('base64url').slice(0, 16);
export const goodUid = (u) => typeof u === 'string' && /^[\w-]{16,40}$/.test(u);

// foul words end a name, in English and in Hindi as people type it
const FOUL = /f+u+c+k|sh[i1]t|b[i1]tch|n[i1]gg|c[u*]nt|wh[o0]re|r[a4]pe|h[i1]tler|p[o0]rn|chut[iy]|bh?en?ch[o0]d|m[a4]d[a4]rch[o0]d|g[a4]{1,2}nd[uo]|l[a4]{1,2}ud[ae]|r[a4]nd[iy]|bh[o0]sd/i;
export const cleanName = (s) => {
  const n = String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069<>]/g, '').trim().slice(0, 14);
  return n && !FOUL.test(n.replace(/[\s._-]/g, '')) ? n : 'Survivor';
};

// ------------------------------------------------------------------ writing --
const F = ['t', 'm', 'L', 'x', 'z', 'd', 'r', 'f', 'hp', 'max', 'by', 'lv', 'aim', 'id', 'b', 'am', 'off', 'c', 'c2', 'v', 'shut'], F5 = F.slice(0, 17), F4 = F.slice(0, 16), TORN = [...F.slice(0, 8), 'c', 'c2', 'v'];
export const COPY = 6;
/** What a piece holds: a farm bed its crop, a barrel its water, a cupboard its shelves. */
const held = (p) => (p.t === 'plot' ? [p.crop ?? '', p.g ?? 0, p.wet ?? 0, p.weed ?? 0, p.wt ?? 60] : p.t === 'barrel' ? p.n ?? 0 : p.store ?? 0);
export const flat = (p) => [...F.map((k) => p[k] ?? 0), held(p)];
/** Something they tore down that one word can put back. */
export const torn = (p) => TORN.map((k) => p[k] ?? 0);

// ------------------------------------------------------------------ reading --
const own = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);
const int = (v, a, b, d = a) => (Number.isFinite(v) ? Math.min(b, Math.max(a, Math.round(v))) : d);
const each = (table, o, f) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k]) => own(table, k)).map(([k, v]) => [k, f(v, k)]));

/** Food, seeds and bottles, no more of each than a bag takes. */
const larder = (o, most) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k]) => R.isItem(k)).map(([k, v]) => [k, int(v, 0, most)]).filter(([, n]) => n > 0));

function readHeld(n, q) {
  const P = R.PIECES[n.t];
  if (n.t === 'plot') {
    const a = Array.isArray(q) ? q : [];
    n.crop = own(R.CROPS, a[0]) ? a[0] : '';
    n.g = n.crop && Number.isFinite(a[1]) ? Math.min(1, Math.max(0, a[1])) : 0;
    n.wet = int(a[2], 0, 100);
    n.weed = n.crop && a[3] ? 1 : 0;
    n.wt = int(a[4], 0, 600, 60);
  } else if (n.t === 'barrel') n.n = int(q, 0, R.BARREL.full, 2);
  else if (P.store) n.store = shelf(q, P.store, n.t === 'chest');
}
/** What lies on a shelf with room for so many. goods: does it take more than food? */
function shelf(q, room, goods) {
  const all = { ...larder(q, room), ...(goods ? Object.fromEntries(STOWED.map((k) => [k, int(q?.[k], 0, room)]).filter(([, v]) => v > 0)) : null) }, out = {};
  for (const [k, v] of Object.entries(all)) { const c = Math.min(room, v); if (c) { out[k] = c; room -= c; } }
  return out;
}

function readPlayer(q) {
  if (!q || typeof q !== 'object') return null;
  const guns = { pistol: 0, ...each(R.WEAPONS, q.guns, (v) => int(v, 0, R.MAX_LEVEL)) }, mods = Object.fromEntries(Object.entries(R.goodMods(q.mods)).filter(([k]) => own(guns, k)));
  return {
    h: String(q.h ?? '').slice(0, 16), name: cleanName(q.name), look: goodLook(q.look), coat: goodCoat(q.coat),
    money: int(q.money, 0, 1e7), guns, mag: each(guns, q.mag, (v, k) => int(v, 0, R.magOf({ mods }, k))), res: each(guns, q.res, (v) => int(v, 0, 5000)), cur: own(guns, q.cur) ? q.cur : 'pistol', mods, parts: int(q.parts, 0, R.PARTS_MAX),
    goods: each(R.KIT, q.goods, (v, k) => int(v, 0, R.GOODS[k].max ?? 1)), armor: int(q.armor, 0, 100),
    kills: int(q.kills, 0, 1e6), heads: int(q.heads, 0, 1e6), dmg: int(q.dmg, 0, 1e10), earned: int(q.earned, 0, 1e9), downs: int(q.downs, 0, 1e5), built: int(q.built, 0, 1e6), nights: int(q.nights, 0, 9999),
    rot: [0, 1, 2, 3].map((i) => int(q.rot?.[i], 0, 100)), perks: each(R.PERKS, q.perks, (v) => int(v, 0, 2)),
    offer: Array.isArray(q.offer) ? q.offer.filter((k) => own(R.PERKS, k)).slice(0, 3) : null,
    food: int(q.food, 0, 100, R.NEED.start), water: int(q.water, 0, 100, R.NEED.start), bag: q.bag ? larder(q.bag, R.BAG_MAX) : { ...R.BAG }, boon: each(R.BOONS, q.boon, (v, k) => int(v, 0, R.BOONS[k].len)), bed: int(q.bed, 0, 1e6),
  };
}

/** People whose belongings a camp remembers. */
export const MOST_SEATS = 18;
/** A copy longer than this is not a camp. */
export const MOST_TEXT = 420000;
/** The camp in a copy, or null when it is not one. The third version knew no farms and no hunger. */
export function readKeep(text, sig = '') {
  if (typeof text !== 'string' || text.length > MOST_TEXT) return null;
  let s;
  try { s = JSON.parse(text); } catch { return null; }
  if (!s || !(s.v >= 3 && s.v <= COPY) || !Number.isFinite(s.wave) || !Array.isArray(s.pieces) || !Array.isArray(s.players) || !s.players.length) return null;
  const fs = s.v === COPY ? F : s.v === 5 ? F5 : F4, b = new Build(), timber = Object.fromEntries(R.MATS.map((k) => [k, 0])), left = s.pieces.slice(0, MOST_PIECES).filter(Array.isArray).map((a) => ({ ...Object.fromEntries(fs.map((k, i) => [k, a[i]])), has: a[fs.length] })), pieces = [], ids = new Set();
  const plain = (p) => {
    const P = R.PIECES[p.t], far = P.slot === 'D' ? BN * 3 * PER : BN, dye = (c) => c && goodPaint(p.t, c);
    return { t: p.t, m: P.fixed || !own(R.MATERIALS, p.m) ? 'wood' : p.m, L: int(p.L, 0, 3), x: int(p.x, -far, far), z: int(p.z, -far, far), d: p.d ? 1 : 0, r: int(p.r, 0, P.slot === 'D' ? 7 : 3), f: p.f ? 1 : 0,
      ...(dye(p.c) ? { c: p.c } : null), ...(twoFaced(p.t) && dye(p.c2) ? { c2: p.c2 } : null), ...(P.many && p.v ? { v: int(p.v, 0, variants(p.t) - 1) } : null), ...(p.shut && p.t === 'curtain' ? { shut: 1 } : null) };
  };
  // storey by storey, floors before what stands on them, so that every piece finds its support
  const rank = { F: 0, V: 1, E: 1, R: 2, C: 3, D: 4, H: 4 }, order = (p) => (p.L | 0) * 8 + rank[R.PIECES[p.t].slot];
  let queue = left.filter((p) => own(R.PIECES, p.t)).sort((p, q) => order(p) - order(q)), tries = 0;
  const put = (p) => {
    const n = { ...plain(p), by: int(p.by, 0, 9999), ...(p.off && p.t === 'lamp' ? { off: 1 } : null) };
    if (R.isTower(n.t)) { n.lv = int(p.lv, 1, R.TOWER_LEVELS); n.aim = int(p.aim, 0, R.AIMS.length - 1); n.am = int(p.am, 0, 100, 100); }
    // the island has changed since: what cannot stand there any more comes back as material
    if (b.why(n.t, n.L, n.x, n.z, n.d, n.f, n.r)) { if (tries < 3) return queue.push(p); if (!b.get(R.PIECES[n.t].slot, n.L, n.x, n.z, n.d, n.f)) for (const [k, v] of Object.entries(R.pieceCost(n.t, n.m))) if (k in timber) timber[k] += v; return; }
    n.max = int(p.max, 1, R.pieceHp(n.t, n.m, n.lv) * 2);
    n.hp = int(p.hp, 1, n.max);
    const at = b.base(n.t, n.L, n.x, n.z, n.d);
    n.b = int(p.b, at - 25, at + 25, at);
    if (Number.isInteger(p.id) && p.id > 0 && p.id < 1e6 && !ids.has(p.id)) ids.add(n.id = p.id);
    readHeld(n, p.has);
    pieces.push(n);
    b.add({ ...n });
  };
  // what still lacks its support is asked again once the rest stands
  for (; queue.length && tries < 4; tries++) { const now = queue; queue = []; now.forEach(put); }
  return {
    code: /^[A-HJ-NP-Z]{4}$/.test(s.code) ? s.code : '', open: false, mode: s.mode === 'story' ? 'story' : 'endless', story: s.mode === 'story' ? goodStory(s.story, int(s.wave, 1, 9999)) : null, clean: signed(text, sig) && s.clean !== false, crew: int(s.crew, 1, R.MAX_PLAYERS),
    wave: int(s.wave, 1, 9999), omen: own(R.OMENS, s.omen) ? s.omen : null, stock: { ...timber, ...each(R.MATERIALS, s.stock, (v, k) => int(v, 0, 1e5) + timber[k]) },
    age: int(s.age, 0, 1e8, int(s.wave, 1, 9999) * 120), chart: s.chart ? 1 : 0, lore: each(NOTHING(), s.lore, (v) => int(v, 0, 3)), haunt: goodHaunt(s.haunt), box: shelf(s.box, R.PIECES.chest.store, true),
    felled: (Array.isArray(s.felled) ? s.felled : []).slice(0, 5000).filter((f) => Array.isArray(f) && Number.isInteger(f[0]) && f[0] >= 0 && f[0] < buildWorld().trees.length).map(([i, w]) => [i, int(w, 0, 9999)]),
    gone: (Array.isArray(s.gone) ? s.gone : []).slice(0, 160).filter(Array.isArray).map((a) => Object.fromEntries(TORN.map((k, i) => [k, a[i]]))).filter((p) => own(R.PIECES, p.t)).map(plain),
    pieces, players: s.players.slice(0, MOST_SEATS).map(readPlayer).filter(Boolean),
  };
}
