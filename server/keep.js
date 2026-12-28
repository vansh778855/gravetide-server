/**
 * A camp that its members carry home. The free server forgets everything when it
 * sleeps or restarts, so every phone holds a signed copy of the last morning and can
 * open the camp again, a minute or a month later. Copies come from strangers' phones:
 * nothing in them is believed before it has been checked.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Build } from '../shared/build.js';
import * as R from '../shared/rules.js';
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
const F = ['t', 'm', 'L', 'x', 'z', 'd', 'r', 'f', 'hp', 'max', 'by', 'lv', 'aim'];
export const flat = (p) => F.map((k) => p[k] ?? 0);

// ------------------------------------------------------------------ reading --
const own = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);
const int = (v, a, b, d = a) => (Number.isFinite(v) ? Math.min(b, Math.max(a, Math.round(v))) : d);
const each = (table, o, f) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k]) => own(table, k)).map(([k, v]) => [k, f(v, k)]));

function readPlayer(q) {
  if (!q || typeof q !== 'object') return null;
  const guns = { pistol: 0, ...each(R.WEAPONS, q.guns, (v) => int(v, 0, R.MAX_LEVEL)) };
  return {
    h: String(q.h ?? '').slice(0, 16), name: cleanName(q.name), look: goodLook(q.look), coat: goodCoat(q.coat),
    money: int(q.money, 0, 1e7), guns, mag: each(guns, q.mag, (v, k) => int(v, 0, R.WEAPONS[k].mag)), res: each(guns, q.res, (v) => int(v, 0, 5000)), cur: own(guns, q.cur) ? q.cur : 'pistol',
    goods: each(R.KIT, q.goods, (v, k) => int(v, 0, R.GOODS[k].max ?? 1)), armor: int(q.armor, 0, 100),
    kills: int(q.kills, 0, 1e6), heads: int(q.heads, 0, 1e6), dmg: int(q.dmg, 0, 1e10), earned: int(q.earned, 0, 1e9), downs: int(q.downs, 0, 1e5), built: int(q.built, 0, 1e6), nights: int(q.nights, 0, 9999),
    rot: [0, 1, 2, 3].map((i) => int(q.rot?.[i], 0, 100)), perks: each(R.PERKS, q.perks, (v) => int(v, 0, 2)),
    offer: Array.isArray(q.offer) ? q.offer.filter((k) => own(R.PERKS, k)).slice(0, 3) : null,
  };
}

/** The camp in a copy, or null when it is not one. */
export function readKeep(text, sig = '') {
  if (typeof text !== 'string' || text.length > 200000) return null;
  let s;
  try { s = JSON.parse(text); } catch { return null; }
  if (!s || s.v !== 3 || !Number.isFinite(s.wave) || !Array.isArray(s.pieces) || !Array.isArray(s.players) || !s.players.length) return null;
  const b = new Build(), left = s.pieces.slice(0, 900).filter(Array.isArray).map((a) => Object.fromEntries(F.map((k, i) => [k, a[i]]))), pieces = [];
  // storey by storey, floors before what stands on them, so that every piece finds its support
  const order = (p) => (p.L | 0) * 3 + (R.PIECES[p.t]?.slot === 'F' ? 0 : R.PIECES[p.t]?.slot === 'E' ? 1 : 2);
  left.filter((p) => own(R.PIECES, p.t)).sort((p, q) => order(p) - order(q)).forEach((p) => {
    const P = R.PIECES[p.t], n = { t: p.t, m: P.fixed || !own(R.MATERIALS, p.m) ? 'wood' : p.m, L: int(p.L, 0, 3), x: int(p.x, -12, 12), z: int(p.z, -12, 12), d: p.d ? 1 : 0, r: int(p.r, 0, 3), f: p.f ? 1 : 0, by: int(p.by, 0, 9999) };
    if (R.isTower(n.t)) { n.lv = int(p.lv, 1, R.TOWER_LEVELS); n.aim = int(p.aim, 0, R.AIMS.length - 1); }
    if (b.why(n.t, n.L, n.x, n.z, n.d)) return;
    n.max = int(p.max, 1, R.pieceHp(n.t, n.m, n.lv) * 2);
    n.hp = int(p.hp, 1, n.max);
    pieces.push(n);
    b.add({ ...n });
  });
  return {
    code: /^[A-HJ-NP-Z]{4}$/.test(s.code) ? s.code : '', open: false, clean: signed(text, sig) && s.clean !== false, crew: int(s.crew, 1, R.MAX_PLAYERS),
    wave: int(s.wave, 1, 9999), omen: own(R.OMENS, s.omen) ? s.omen : null, stock: { wood: 0, stone: 0, metal: 0, ...each(R.MATERIALS, s.stock, (v) => int(v, 0, 1e5)) },
    pieces, players: s.players.slice(0, 12).map(readPlayer).filter(Boolean),
  };
}
