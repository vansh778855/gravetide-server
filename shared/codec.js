/**
 * What the camp looks like on the wire. Once a tick the whole scene is frozen into
 * whole numbers; every listener is then sent only what changed since the last picture
 * they were given. A walking corpse costs about three bytes.
 */
import { ST, FLAG, KI, STATE } from './states.js';
import { PHASES, GUNS, KINDS, BOSSES, TICK } from './rules.js';

/** Raised whenever phones and servers of different age could no longer understand each other. */
export const NET = 9;
const PST = ['alive', 'down', 'dead', 'aboard'];
/** What a survivor's hands are at; the number is what travels. */
export const BUSY = { heal: 1, self: 2, revive: 3, reload: 4, cure: 5, eat: 6, drink: 7, cook: 8, sleep: 9, fish: 10, work: 11, open: 12, mast: 13, call: 14, finish: 15 };
const TAU = 6.283185307, cm = (v) => Math.max(-32767, Math.min(32767, Math.round(v * 100))) || 0;
const ang = (a, n) => Math.round((((a / TAU) % 1) + 1) % 1 * n) % n;
// rot in a limb as four bits: 0 none, 15 dead
const pack4 = (rot) => rot.reduce((a, v, i) => a | ((v >= 100 ? 15 : v > 0 ? 1 + Math.floor(v * 0.1399) : 0) << (i * 4)), 0);
const open4 = (n) => [0, 4, 8, 12].map((b) => { const v = (n >> b) & 15; return v === 15 ? 100 : v ? (v - 0.5) * 7.1 : 0; });

// columns of a survivor and of a corpse, all whole numbers
// hp of a boss: how far it is out of balance (its health is in ex)
// do: state, held and what the hands are at, in one byte; age: how long ago the last step was taken, in steps of 4 ms
const P = { id: 0, x: 1, y: 2, z: 3, yaw: 4, pitch: 5, fl: 6, gun: 7, hp: 8, armor: 9, do: 10, rev: 11, bleed: 12, rot: 13, age: 14 };
const Z = { id: 0, x: 1, y: 2, z: 3, kind: 4, yaw: 5, st: 6, hp: 7, ex: 8 };

/** The scene as whole numbers. n counts ticks. */
export function freeze(sim) {
  const t = sim.t, ps = [], zs = [];
  for (const p of sim.players.values()) {
    if (p.gone) continue;
    ps.push([p.id, cm(p.x), cm(p.y), cm(p.z), ang(p.yaw, 65536), Math.max(-127, Math.min(127, Math.round(p.pitch * 80))) || 0, p.fl & 255, GUNS.indexOf(p.cur), Math.max(0, Math.ceil(p.hp)), Math.round(p.armor), PST.indexOf(p.state) | (p.held ? 4 : 0) | ((BUSY[p.busy?.k] ?? 0) << 3), Math.max(0, Math.min(255, Math.round(p.rev * 100))), Math.max(0, Math.min(255, Math.round(p.bleed * 5))), pack4(p.rot),
      p.stepAt && !p.still ? Math.max(0, Math.min(255, Math.round((t - p.stepAt) * 250))) : 0]);
  }
  for (const z of sim.zs.values()) {
    const share = z.hp / z.max;
    zs.push([z.id, cm(z.x), cm(z.y), cm(z.z), KI[z.kind], ang(z.yaw, 256), z.st | (z.hard > t ? FLAG.hard : 0) | (z.veil > t ? FLAG.veil : 0) | (z.burn > 0 ? FLAG.burn : 0) | (z.helm ? FLAG.helm : 0) | (z.shield > 0 ? FLAG.shield : 0) | (z.mask ? FLAG.mask : 0) | (z.sure > t || sim.known ? FLAG.sure : 0) | (z.sack ? FLAG.sack : 0) | (z.led > t ? FLAG.led : 0) | (z.guard && !z.awake ? 0 : FLAG.awake), Math.max(0, Math.min(255, z.lap !== undefined ? Math.round((z.bal ?? 0) * 255) : Math.ceil(share * 255))),
      z.lap !== undefined ? Math.max(0, Math.round(share * 65535)) : Math.min(4095, Math.round(z.scale * 1000)) | (z.lost << 12)]);
  }
  return { n: Math.round(t * TICK), h: [Math.max(0, PHASES.indexOf(sim.phase)), sim.wave, Math.min(65535, Math.max(0, Math.round(sim.left * 10))), Math.round((sim.hour % 48) * 100), sim.queue.length + sim.abroad], ps, zs, ts: sim.tshots.flat() };
}

/** The same scene in the terms the game draws with. */
export function view(f) {
  const s = { n: f.n, t: f.n / TICK, phase: PHASES[f.h[0]], wave: f.h[1], left: f.h[2] / 10, hour: f.h[3] / 100, remain: f.h[4], players: [], zs: [], turrets: [] };
  for (const p of f.ps) s.players.push({ id: p[P.id], x: p[P.x] / 100, y: p[P.y] / 100, z: p[P.z] / 100, yaw: (p[P.yaw] / 65536) * TAU, pitch: p[P.pitch] / 80, fl: p[P.fl], gun: GUNS[p[P.gun]], hp: p[P.hp], armor: p[P.armor], state: PST[p[P.do] & 3], rev: p[P.rev] / 100, bleed: p[P.bleed] / 5, busy: p[P.do] >> 3, held: (p[P.do] >> 2) & 1, rot: open4(p[P.rot]), age: p[P.age] / 250 });
  for (const z of f.zs) {
    const kind = KINDS[z[Z.kind]], boss = BOSSES[kind], ex = z[Z.ex];
    s.zs.push({ id: z[Z.id], x: z[Z.x] / 100, y: z[Z.y] / 100, z: z[Z.z] / 100, kind, yaw: (z[Z.yaw] / 256) * TAU, st: z[Z.st] & STATE, fl: z[Z.st] & ~STATE, hp: boss ? ex / 65535 : z[Z.hp] / 255, bal: boss ? z[Z.hp] / 255 : 0, ex: boss ? ex : ex & 4095, lost: boss ? 0 : ex >> 12 });
  }
  for (let i = 0; i < f.ts.length; i += 2) s.turrets.push([f.ts[i], f.ts[i + 1]]);
  return s;
}

// ------------------------------------------------------------------ writing --
const B = new Uint8Array(32768), V = new DataView(B.buffer);
let o = 0;
const w8 = (v) => { B[o++] = v; }, w16 = (v) => { V.setInt16(o, v > 32767 ? v - 65536 : v); o += 2; }, w32 = (v) => { V.setUint32(o, v); o += 4; };
const HEAD = [w8, w16, w16, w16, w16];
/** Survivor columns after the position, one mask bit each from bit 4 on. */
const PCOL = [['yaw', 2], ['pitch', 1], ['fl', 1], ['gun', 1], ['hp', 1], ['armor', 1], ['do', 1], ['rev', 1], ['bleed', 1], ['rot', 2], ['age', 1]].map(([k, n]) => [P[k], n]);
const FULL = 1, STEP = 2;

function whole(z) { w16(z[0]); w16(z[1]); w16(z[2]); w16(z[3]); w8(z[4]); w8(z[5]); w8(z[6]); w16(z[6] >> 8); w8(z[7]); w16(z[8]); }

/** Bytes that turn picture a into picture f. Without an a, the whole of f. Returns null when nothing happened, unless told to say so. */
export function pack(f, a = null, always = false) {
  o = 0;
  const step = a && f.n - a.n < 256 && f.n > a.n;
  w8(step ? STEP : FULL);
  if (step) w8(f.n - a.n); else w32(f.n);
  // clock, wave and phase
  const hm = o;
  let m = 0;
  w8(0);
  for (let i = 0; i < 5; i++) if (!step || f.h[i] !== a.h[i]) { m |= 1 << i; HEAD[i](f.h[i]); }
  // survivors
  w8(f.ps.length);
  let busy = m;
  for (const p of f.ps) {
    const q = step ? a.ps.find((r) => r[0] === p[0]) : null, at = o + 2;
    w16(p[0]);
    w16(0);
    let k = 0;
    const dx = q ? p[1] - q[1] : 1e6, dz = q ? p[3] - q[3] : 1e6, dy = q ? p[2] - q[2] : 1e6;
    if (dx || dz) { if (Math.abs(dx) < 128 && Math.abs(dz) < 128) { k |= 1; w8(dx); w8(dz); } else { k |= 2; w16(p[1]); w16(p[3]); } }
    if (dy) { if (Math.abs(dy) < 128) { k |= 4; w8(dy); } else { k |= 8; w16(p[2]); } }
    PCOL.forEach(([c, n], i) => { if (!q || p[c] !== q[c]) { k |= 1 << (i + 4); if (n > 1) w16(p[c]); else w8(p[c]); } });
    V.setUint16(at, k);
    busy |= k;
  }
  if (step && a.ps.length !== f.ps.length) busy = 1;
  // the dead: who is gone, what the rest did, who is new
  const now = new Map(f.zs.map((z) => [z[0], z])), old = step ? a.zs : [], had = new Set();
  const gone = o;
  let n = 0;
  w8(0);
  old.forEach((z, i) => { if (now.has(z[0])) had.add(z[0]); else { w8(i); n++; } });
  B[gone] = n;
  busy |= n;
  for (const q of old) {
    const z = now.get(q[0]);
    if (!z) continue;
    const at = o++, dx = z[1] - q[1], dy = z[2] - q[2], dz = z[3] - q[3];
    let k = 0;
    if (z[4] !== q[4] || Math.abs(dx) > 127 || Math.abs(dz) > 127 || Math.abs(dy) > 127) { k = 128; whole(z); } else {
      if (dx || dz) { if (dx >= -8 && dx < 8 && dz >= -8 && dz < 8) { k |= 1; w8(((dx + 8) << 4) | (dz + 8)); } else { k |= 2; w8(dx); w8(dz); } }
      if (dy) { k |= 4; w8(dy); }
      if (z[5] !== q[5]) { k |= 8; w8(z[5]); }
      if (z[6] !== q[6]) { k |= 16; w8(z[6]); w16(z[6] >> 8); }
      if (z[7] !== q[7]) { k |= 32; w8(z[7]); }
      if (z[8] !== q[8]) { k |= 64; w16(z[8]); }
    }
    B[at] = k;
    busy |= k;
  }
  const born = f.zs.filter((z) => !had.has(z[0]));
  w8(born.length);
  born.forEach(whole);
  busy |= born.length;
  // towers at work
  if (!step || f.ts.length !== a.ts.length || f.ts.some((v, i) => v !== a.ts[i])) { m |= 32; w8(f.ts.length); f.ts.forEach(w16); busy = 1; }
  B[hm] = m;
  return busy || !step || always ? B.slice(0, o) : null;
}

// ------------------------------------------------------------------ reading --
/** Puts the pictures of one connection back together. */
export class Album {
  constructor() { this.f = null; }

  /** Takes an ArrayBuffer (or bytes) and returns the scene, or null for something it cannot place. */
  read(buf) {
    const d = buf instanceof ArrayBuffer ? new DataView(buf) : new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    let i = 0;
    const u8 = () => d.getUint8(i++), i8 = () => d.getInt8(i++), u16 = () => { i += 2; return d.getUint16(i - 2); }, i16 = () => { i += 2; return d.getInt16(i - 2); };
    const kind = u8(), a = this.f;
    if ((kind !== FULL && kind !== STEP) || (kind === STEP && !a)) return null;
    let n;
    if (kind === STEP) n = a.n + u8(); else { n = d.getUint32(i); i += 4; }
    const m = u8(), h = a && kind === STEP ? a.h.slice() : [0, 1, 0, 0, 0], f = { n, h, ps: [], zs: [], ts: a?.ts ?? [] };
    for (let k = 0; k < 5; k++) if (m & (1 << k)) h[k] = k ? u16() : u8();
    for (let c = u8(); c > 0; c--) {
      const id = u16(), k = u16(), q = a?.ps.find((r) => r[0] === id), p = q ? q.slice() : new Array(15).fill(0);
      p[0] = id;
      if (k & 1) { p[1] += i8(); p[3] += i8(); } else if (k & 2) { p[1] = i16(); p[3] = i16(); }
      if (k & 4) p[2] += i8(); else if (k & 8) p[2] = i16();
      PCOL.forEach(([col, w], b) => { if (k & (1 << (b + 4))) p[col] = w > 1 ? u16() : col === P.pitch ? i8() : u8(); });
      f.ps.push(p);
    }
    const whole = () => [u16(), i16(), i16(), i16(), u8(), u8(), u8() | (u16() << 8), u8(), u16()];
    const out = new Set();
    for (let c = u8(); c > 0; c--) out.add(u8());
    if (kind === STEP) a.zs.forEach((q, j) => {
      if (out.has(j)) return;
      const k = u8();
      if (k & 128) { f.zs.push(whole()); return; }
      const z = k ? q.slice() : q;
      if (k & 1) { const v = u8(); z[1] += (v >> 4) - 8; z[3] += (v & 15) - 8; } else if (k & 2) { z[1] += i8(); z[3] += i8(); }
      if (k & 4) z[2] += i8();
      if (k & 8) z[5] = u8();
      if (k & 16) z[6] = u8() | (u16() << 8);
      if (k & 32) z[7] = u8();
      if (k & 64) z[8] = u16();
      f.zs.push(z);
    });
    for (let c = u8(); c > 0; c--) f.zs.push(whole());
    if (m & 32) { f.ts = []; for (let c = u8(); c > 0; c--) f.ts.push(u16()); }
    this.f = f;
    return view(f);
  }
}

// ---------------------------------------------------------- the way back up --
const M = new DataView(new ArrayBuffer(20));
/** Where a survivor stands, 20 times a second: the moment they are looking at and the last picture they got travel along. */
export function packMove(m) {
  M.setUint8(0, 1);
  M.setInt16(1, cm(m.x)); M.setInt16(3, cm(m.y)); M.setInt16(5, cm(m.z));
  M.setUint16(7, ang(m.yaw, 65536)); M.setInt16(9, Math.round(m.pitch * 10000));
  M.setUint8(11, m.f & 255);
  M.setUint32(12, Math.max(0, Math.round((m.v ?? 0) * 100)));
  M.setUint32(16, m.n ?? 0);
  return M.buffer.slice(0);
}
/** Nothing to report but which picture came last. */
export function packAck(n) { const d = new DataView(new ArrayBuffer(5)); d.setUint8(0, 2); d.setUint32(1, n); return d.buffer; }
export function readUp(b) {
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.byteLength === 5 && d.getUint8(0) === 2) return { t: 'ack', n: d.getUint32(1) };
  if (b.byteLength !== 20 || d.getUint8(0) !== 1) return null;
  return { t: 'move', x: d.getInt16(1) / 100, y: d.getInt16(3) / 100, z: d.getInt16(5) / 100, yaw: (d.getUint16(7) / 65536) * TAU, pitch: d.getInt16(9) / 10000, f: d.getUint8(11), v: d.getUint32(12) / 100, n: d.getUint32(16) };
}
export { ST, FLAG };
