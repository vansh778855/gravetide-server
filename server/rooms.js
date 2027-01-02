import { randomBytes, randomInt } from 'node:crypto';
import { Sim } from '../shared/sim.js';
import { NET, freeze, pack } from '../shared/codec.js';
import { TICK, MAX_PLAYERS } from '../shared/rules.js';
import { goodLook, goodCoat } from '../shared/looks.js';
import { COPY, MOST_SEATS, cleanName, face, flat, goodUid, readKeep, sign, torn } from './keep.js';

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I or O, they read as 1 and 0
const HOLD_SEAT = 600; // seconds a dropped player keeps their place
const KEEP_EMPTY = 900; // seconds an abandoned camp waits for someone to return, before it is put away as a copy
const PUT_AWAY = 400; // camps kept as copies
const STUCK = 45; // seconds the living wait in a lost camp before it goes back to the morning
const HAND_OUT = 60; // seconds between two copies for the phones, by day
const HUSHED = 3000; // ms of silence after which a line counts as cut when the same phone knocks again
const MAX_LAG = 24 * 1024; // bytes waiting in a socket before pictures are held back
const BEHIND = 24; // ticks a phone may be behind before it gets fewer pictures

export { cleanName };

/** One camp: a simulation and the sockets that watch it. */
export class Room {
  constructor(code, open, { onScore = () => {}, idle = KEEP_EMPTY, mode = 'endless' } = {}) {
    Object.assign(this, { code, open, onScore, idle, copyT: 0, idleT: 0 }); // open: quick match may send strangers here
    this.members = new Map();
    this.seats = new Map(); // belongings of people who were here once, by face
    this.nid = 1;
    this.host = 0;
    this.empty = 0;
    this.clean = true; // no copy of doubtful origin was ever loaded
    this.crew = 1; // most people who held a night together
    this.sim = new Sim({ mode, emit: (e, to) => this.#hear(e, to) });
  }

  get online() { let n = 0; for (const m of this.members.values()) if (m.ws) n++; return n; }
  get full() { return this.members.size >= MAX_PLAYERS; }

  #hear(e, to) {
    if (to !== null) { this.members.get(to)?.out.push(e); return; }
    for (const m of this.members.values()) m.out.push(e);
    if (e.e === 'phase' && e.p === 'night') this.crew = Math.max(this.crew, this.sim.active().length);
    else if (e.e === 'clear') this.#score(e.wave);
    else if (e.e === 'saved') this.#handOut();
  }

  /** Everyone who stood here tonight has one more night to their name. */
  #score() {
    if (!this.clean || this.sim.mode === 'story') return; // the nights of the story are gentler ones
    for (const p of this.sim.active()) {
      const m = this.members.get(p.id);
      if (m?.h) this.onScore({ h: m.h, name: p.name, look: p.look, m: this.crew > 1 ? 'crew' : 'solo', w: p.nights, k: p.kills, p: p.heads });
    }
  }

  // --------------------------------------------------------------- copies --
  /** The camp as it should be found again, as text, with the people who are away still in it. */
  copy() {
    const s = this.sim.keepsake();
    if (!s) return null;
    const here = s.players.filter((p) => this.members.has(p.id)).map(({ id, slot, ...q }) => ({ h: this.members.get(id).h, ...q })), faces = new Set(here.map((p) => p.h));
    const all = [...here, ...[...this.seats].filter(([h]) => !faces.has(h)).map(([h, q]) => ({ ...q, h }))].slice(0, MOST_SEATS), names = [...new Set([...this.sim.active(), ...all].map((p) => p.name))].slice(0, MAX_PLAYERS);
    const text = JSON.stringify({ v: COPY, code: this.code, clean: this.clean, crew: this.crew, mode: s.mode, story: s.story, wave: s.wave, age: s.age, omen: s.omen, stock: s.stock, lore: s.lore, haunt: s.haunt, box: s.box, chart: s.chart, felled: s.felled, gone: (s.gone ?? []).map(torn), pieces: s.pieces.map(flat), players: all });
    return { names, mode: s.mode, wave: s.wave, age: s.age, text, sig: sign(text) };
  }

  /** Every phone gets the camp to keep; the server itself may forget it any time. */
  #handOut(only = null) {
    const c = this.copy();
    this.copyT = 0;
    if (c) for (const m of only ? [only] : this.members.values()) if (m.ws) m.out.push({ e: 'keep', code: this.code, ...c });
  }

  has(h) { return !!h && (this.seats.has(h) || [...this.members.values()].some((m) => m.h === h)); }

  /** A friend has brought a later day of the same camp, and nobody has begun yet. */
  renew(s) {
    this.seats.clear();
    this.load(s);
    for (const m of this.members.values()) {
      this.sim.endow(this.sim.players.get(m.id), m.h ? this.seats.get(m.h) : null);
      this.seats.delete(m.h);
      if (m.ws) this.#welcome(m);
    }
  }

  /** Open again from a copy that readKeep() has checked. */
  load(s, now = false) {
    this.clean = s.clean;
    this.crew = s.crew;
    for (const q of s.players) if (q.h) this.seats.set(q.h, q);
    this.sim.load(s);
    this.again = now; // the server forgot them in the middle of it: no waiting in the lobby
  }

  // -------------------------------------------------------------- members --
  #welcome(m) {
    const p = this.sim.players.get(m.id);
    m.base = null;
    m.ack = 0;
    m.out = [this.#card(m), this.sim.full(m.id), { e: 'warp', id: m.id, x: p.x, y: p.y, z: p.z, yaw: p.yaw }];
    if (this.sim.lost) m.out.push(this.sim.verdict()); // the window in which one begins again
    p.tele = true;
  }

  #card(m) { return { e: 'room', v: NET, id: m.id, code: this.code, token: m.token, host: this.host === m.id, open: this.open }; }

  #crown() {
    const now = this.members.get(this.host);
    if (now?.ws) return;
    const next = [...this.members.values()].find((m) => m.ws);
    if (!next || next.id === this.host) return;
    this.host = next.id;
    next.out.push(this.#card(next));
  }

  /** The chair of this phone, if it is empty or its old line has gone quiet. A twin restored from the same backup talks on. */
  chair(h) {
    const m = h && [...this.members.values()].find((q) => q.h === h);
    return m && (!m.ws || performance.now() - (m.ws.heard ?? Infinity) > HUSHED) ? m : null;
  }

  join(ws, who) {
    let h = goodUid(who.uid) ? face(who.uid) : '';
    const mine = this.chair(h); // the same phone without its token
    if (mine) { this.#cut(mine, ws); return this.#sit(mine, ws, who); }
    if (h && [...this.members.values()].some((q) => q.h === h)) h = '';
    const id = this.nid++, m = { id, ws, h, token: randomBytes(12).toString('base64url'), out: [], away: 0, base: null, ack: 0 };
    const was = m.h ? this.seats.get(m.h) : null;
    if (was) this.seats.delete(m.h);
    this.members.set(id, m);
    this.sim.addPlayer(id, cleanName(who.name), goodLook(who.look), was, goodCoat(who.coat)); // the others hear about it
    if (!this.host) this.host = id;
    this.#welcome(m);
    this.empty = 0;
    if (this.open || this.again) this.sim.start();
    return m;
  }

  /** Take back a held seat after a dropped connection. */
  rejoin(ws, token, who = {}) {
    const m = [...this.members.values()].find((q) => q.token === token);
    if (!m) return null;
    this.#cut(m, ws);
    return this.#sit(m, ws, who);
  }

  /** One chair, one line: the newer one counts. */
  #cut(m, ws) {
    const old = m.ws;
    if (!old || old === ws) return;
    m.ws = null;
    old.member = null;
    old.close(4001, 'opened elsewhere');
  }

  #sit(m, ws, who) {
    m.ws = ws;
    m.away = 0;
    this.empty = 0;
    const p = this.sim.players.get(m.id);
    if (who.look !== undefined) this.sim.dress(p, goodLook(who.look), goodCoat(who.coat));
    if (p.gone) { p.gone = false; this.sim.emit({ e: 'gone', id: m.id, v: 0 }, null); }
    this.#crown();
    this.#welcome(m);
    return m;
  }

  drop(m) {
    m.ws = null;
    m.out = [];
    m.away = 0;
    const p = this.sim.players.get(m.id);
    if (p) { p.gone = true; p.ready = false; p.busy = null; this.sim.emit({ e: 'gone', id: m.id, v: 1 }, null); }
    this.#crown();
  }

  /** Somebody goes on purpose and takes the camp home as it is now. */
  goodbye(m) {
    this.#handOut(m);
    if (m.ws?.readyState === 1 && m.out.length) m.ws.send(JSON.stringify(m.out.filter((e) => e.e === 'keep')));
    m.ws = null;
    this.leave(m);
  }

  leave(m) {
    const p = this.sim.players.get(m.id);
    if (p && m.h && this.seats.size < MOST_SEATS) this.seats.set(m.h, this.sim.pocket(p)); // should they ever come back
    this.members.delete(m.id);
    this.sim.removePlayer(m.id);
    this.#crown();
  }

  input(m, msg) {
    if (msg.t === 'start') { if (m.id === this.host) this.sim.start(); return; }
    if (msg.n > 0 && (msg.t === 'move' || msg.t === 'ack')) m.ack = Math.max(m.ack, Math.min(msg.n, m.base?.n ?? 0));
    if (msg.t === 'ack') return;
    this.sim.input(m.id, msg);
  }

  // ----------------------------------------------------------------- time --
  /** Returns false once the camp should be forgotten. */
  tick(dt) {
    if (!this.online) {
      // nobody is watching: the night waits
      this.empty += dt;
      return this.empty < this.idle;
    }
    for (const m of [...this.members.values()]) if (!m.ws && (m.away += dt) > HOLD_SEAT) this.leave(m);
    this.sim.tick(dt);
    // somebody walks about after the end and nobody has chosen: the morning comes back by itself
    this.idleT = this.sim.phase === 'over' && this.sim.living().length ? this.idleT + dt : 0;
    if (this.idleT > STUCK) { this.idleT = 0; this.sim.restore(this.sim.saved); }
    if (this.sim.phase === 'day' && (this.copyT += dt) > HAND_OUT) this.#handOut(); // a phone may be put away without a word
    const f = freeze(this.sim), memo = new Map(), calm = !f.zs.length;
    for (const m of this.members.values()) {
      if (m.ws?.readyState !== 1) continue;
      if (m.out.length) { m.ws.send(JSON.stringify(m.out)); m.out = []; }
      const since = m.base ? f.n - m.base.n : 99;
      if (calm && since < 2) continue; // by day half as many pictures will do
      if (m.ws.bufferedAmount > MAX_LAG || (since < 10 && m.ack && m.base.n - m.ack > BEHIND)) continue; // a slow line: let it catch up first
      let b = memo.get(m.base);
      if (b === undefined) memo.set(m.base, (b = pack(f, m.base)));
      if (!b) { if (since < 6) continue; b = pack(f, m.base, true); } // nothing moved; say so now and then
      m.ws.send(b);
      m.base = f;
    }
    return true;
  }

  /** The server is about to stop: what is safe to keep goes home with everyone. */
  farewell() {
    this.#handOut();
    for (const m of this.members.values()) if (m.ws?.readyState === 1) { m.out.push({ e: 'moving' }); m.ws.send(JSON.stringify(m.out)); m.out = []; }
  }
}

export class Lobby {
  constructor({ maxRooms = 60, log = () => {}, onScore = () => {}, idle } = {}) { Object.assign(this, { rooms: new Map(), away: new Map(), maxRooms, log, onScore, idle, load: 0 }); } // away: camps nobody is in, as copies

  /** No room for more: too many camps with people in them, or the machine is out of breath. */
  get full() { let n = 0; for (const r of this.rooms.values()) if (r.online) n++; return n >= this.maxRooms || this.load > 0.75; }

  create(open = false, want = '', mode = 'endless') {
    if (this.full) return null;
    if (this.rooms.size >= this.maxRooms) { const [c, r] = [...this.rooms].filter(([, q]) => !q.online).sort((a, b) => b[1].empty - a[1].empty)[0]; this.#close(c, r); }
    let code = want && !this.rooms.has(want) ? want : '';
    while (!code || this.rooms.has(code) || (code !== want && this.away.has(code))) code = Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
    const r = new Room(code, open, { onScore: this.onScore, idle: this.idle, mode });
    this.rooms.set(code, r);
    this.log(`camp ${code} opened${open ? ' to everyone' : ''}`);
    return r;
  }

  /** Open a camp from somebody's copy, unless a friend was quicker. */
  reopen(s, uid, now = false) {
    const h = goodUid(uid) ? face(uid) : '', ours = (q) => q && q.players.some((p) => p.h && p.h === h), put = this.#stored(s.code);
    let live = s.code && this.rooms.get(s.code);
    if (!live && ours(put) && put.age >= s.age) live = this.#unpack(s.code);
    if (live?.has(h)) {
      if (live.sim.phase === 'lobby' && live.sim.saved && s.age > live.sim.age) live.renew(s);
      return live;
    }
    const r = this.create(false, put && !ours(put) ? '' : s.code);
    if (r) { this.away.delete(r.code); r.load(s, now); }
    return r;
  }

  #stored(code) { const c = this.away.get(code); return c ? readKeep(c.text, c.sig) : null; }

  /** Open a camp that was put away. */
  #unpack(code) {
    const s = this.#stored(code), r = s && this.create(false, code);
    if (!r) return null;
    this.away.delete(code);
    r.load(s);
    return r;
  }

  #close(code, r) {
    this.rooms.delete(code);
    this.log(`camp ${code} closed`);
    let c = null;
    try { c = r.copy(); } catch (e) { console.error(`camp ${code} could not be put away`, e); }
    if (!c) return;
    this.away.delete(code);
    this.away.set(code, c); // newest last
    if (this.away.size > PUT_AWAY) this.away.delete(this.away.keys().next().value);
  }

  /** Who is awake in the camps a phone has lived in. Nobody else is told. */
  news(codes, uid) {
    const h = goodUid(uid) ? face(uid) : '', out = {};
    for (const c of Array.isArray(codes) ? codes.slice(0, 8) : []) {
      const r = this.rooms.get(c);
      if (r?.has(h) && r.online) out[c] = { wave: r.sim.wave, on: [...r.members.values()].filter((m) => m.ws && m.h !== h).map((m) => r.sim.players.get(m.id).name) };
    }
    return out;
  }

  /** Answers a hello: { room, member } or { why, k }. */
  enter(ws, m) {
    if ((m.v ?? 0) !== NET) return { k: 'old', why: (m.v ?? 0) < NET ? 'Your game is older than the server. Install the newest Gravetide to play online.' : 'This server is older than your game. It has to be updated first.' };
    const join = String(m.join ?? '').toUpperCase();
    let r;
    if (join === 'NEW') r = this.create(false, '', m.mode === 'story' ? 'story' : 'endless');
    else if (join === 'QUICK') r = [...this.rooms.values()].filter((q) => q.open && !q.full && q.online && q.sim.phase !== 'over').sort((a, b) => a.sim.wave - b.sim.wave)[0] ?? this.create(true);
    else {
      r = this.rooms.get(join) ?? this.#unpack(join);
      if (!r) return { k: 'lost', why: `No camp answers to ${/^[A-Z]{4}$/.test(join) ? join : 'that code'}. If a friend has played in it, they can open it again from their phone.` };
      const back = m.token ? r.rejoin(ws, String(m.token), m) : null;
      if (back) return { room: r, member: back };
    }
    if (!r) return { k: 'full', why: 'The server is full. Try again in a few minutes.' };
    const h = goodUid(m.uid) ? face(m.uid) : '';
    if (r.full && !r.chair(h)) return { k: 'full', why: `Camp ${r.code} already has ${MAX_PLAYERS} survivors.` };
    return { room: r, member: r.join(ws, m) };
  }

  tick(dt) {
    for (const [code, r] of this.rooms) {
      let keep = false;
      // one broken camp must not take the others down
      try { keep = r.tick(dt); } catch (e) { console.error(`camp ${code} failed`, e); for (const m of r.members.values()) { try { m.ws?.send(JSON.stringify([{ e: 'deny', k: 'lost', s: 'This camp hit an error on the server.' }])); m.ws?.close(); } catch { /* gone */ } } }
      if (!keep) this.#close(code, r);
    }
  }
}
export { TICK };
