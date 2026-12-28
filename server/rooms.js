import { randomBytes, randomInt } from 'node:crypto';
import { Sim } from '../shared/sim.js';
import { NET, freeze, pack } from '../shared/codec.js';
import { TICK, MAX_PLAYERS } from '../shared/rules.js';
import { goodLook, goodCoat } from '../shared/looks.js';
import { cleanName, face, flat, goodUid, sign } from './keep.js';

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I or O, they read as 1 and 0
const HOLD_SEAT = 600; // seconds a dropped player keeps their place
const KEEP_EMPTY = 900; // seconds an abandoned camp waits for someone to return
const MAX_LAG = 24 * 1024; // bytes waiting in a socket before pictures are held back
const BEHIND = 24; // ticks a phone may be behind before it gets fewer pictures

export { cleanName };

/** One camp: a simulation and the sockets that watch it. */
export class Room {
  constructor(code, open, { onScore = () => {} } = {}) {
    Object.assign(this, { code, open, onScore }); // open: quick match may send strangers here
    this.members = new Map();
    this.seats = new Map(); // belongings of people who were here once, by face
    this.nid = 1;
    this.host = 0;
    this.empty = 0;
    this.clean = true; // no copy of doubtful origin was ever loaded
    this.crew = 1; // most people who held a night together
    this.sim = new Sim({ emit: (e, to) => this.#hear(e, to) });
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
    if (!this.clean) return;
    for (const p of this.sim.active()) {
      const m = this.members.get(p.id);
      if (m?.h) this.onScore({ h: m.h, name: p.name, look: p.look, m: this.crew > 1 ? 'crew' : 'solo', w: p.nights, k: p.kills, p: p.heads });
    }
  }

  // --------------------------------------------------------------- copies --
  /** The last morning as text, with the people who are away still in it. */
  copy() {
    const s = this.sim.saved;
    if (!s) return null;
    const here = s.players.filter((p) => this.members.has(p.id)).map(({ id, slot, ...q }) => ({ h: this.members.get(id).h, ...q })), faces = new Set(here.map((p) => p.h));
    const text = JSON.stringify({ v: 4, code: this.code, clean: this.clean, crew: this.crew, wave: s.wave, age: s.age, omen: s.omen, stock: s.stock, lore: s.lore, chart: s.chart, felled: s.felled, pieces: s.pieces.map(flat), players: [...here, ...[...this.seats].filter(([h]) => !faces.has(h)).map(([h, q]) => ({ ...q, h }))].slice(0, 12) });
    return { text, sig: sign(text) };
  }

  /** Every phone gets the new morning to keep. */
  #handOut() {
    const c = this.copy(), names = this.sim.active().map((p) => p.name);
    if (c) for (const m of this.members.values()) if (m.ws) m.out.push({ e: 'keep', code: this.code, wave: this.sim.saved.wave, names, ...c });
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

  join(ws, who) {
    const h = goodUid(who.uid) ? face(who.uid) : '';
    // the same phone without its token: give the empty chair back
    const mine = h && [...this.members.values()].find((q) => q.h === h);
    if (mine && !mine.ws) return this.#sit(mine, ws, who);
    const id = this.nid++, m = { id, ws, h: mine ? '' : h, token: randomBytes(12).toString('base64url'), out: [], away: 0, base: null, ack: 0 };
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
    if (m.ws && m.ws !== ws) { const old = m.ws; m.ws = null; old.member = null; old.close(4001, 'opened elsewhere'); }
    return this.#sit(m, ws, who);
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

  leave(m) {
    const p = this.sim.players.get(m.id);
    if (p && m.h && this.seats.size < 12) this.seats.set(m.h, this.sim.pocket(p)); // should they ever come back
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
      return this.members.size > 0 && this.empty < KEEP_EMPTY;
    }
    for (const m of [...this.members.values()]) if (!m.ws && (m.away += dt) > HOLD_SEAT) this.leave(m);
    this.sim.tick(dt);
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
    if (this.sim.phase === 'day' || this.sim.phase === 'dusk') this.sim.saved = this.sim.save();
    this.#handOut();
    for (const m of this.members.values()) if (m.ws?.readyState === 1) { m.out.push({ e: 'moving' }); m.ws.send(JSON.stringify(m.out)); m.out = []; }
  }
}

export class Lobby {
  constructor({ maxRooms = 60, log = () => {}, onScore = () => {} } = {}) { Object.assign(this, { rooms: new Map(), maxRooms, log, onScore, load: 0 }); }

  /** No room for more: too many camps, or the machine is out of breath. */
  get full() { return this.rooms.size >= this.maxRooms || this.load > 0.75; }

  create(open = false, want = '') {
    if (this.full) return null;
    let code = want && !this.rooms.has(want) ? want : '';
    while (!code || this.rooms.has(code)) code = Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
    const r = new Room(code, open, { onScore: this.onScore });
    this.rooms.set(code, r);
    this.log(`camp ${code} opened${open ? ' to everyone' : ''}`);
    return r;
  }

  /** Open a camp from somebody's copy, unless a friend was quicker. */
  reopen(s, uid, now = false) {
    const live = s.code && this.rooms.get(s.code), h = goodUid(uid) ? face(uid) : '';
    if (live && (live.seats.has(h) || [...live.members.values()].some((m) => m.h === h))) return live;
    const r = this.create(false, s.code);
    r?.load(s, now);
    return r;
  }

  /** Answers a hello: { room, member } or { why, k }. */
  enter(ws, m) {
    if ((m.v ?? 0) !== NET) return { k: 'old', why: (m.v ?? 0) < NET ? 'Your game is older than the server. Install the newest Gravetide to play online.' : 'This server is older than your game. It has to be updated first.' };
    const join = String(m.join ?? '').toUpperCase();
    let r;
    if (join === 'NEW') r = this.create(false);
    else if (join === 'QUICK') r = [...this.rooms.values()].filter((q) => q.open && !q.full && q.online && q.sim.phase !== 'over').sort((a, b) => a.sim.wave - b.sim.wave)[0] ?? this.create(true);
    else {
      r = this.rooms.get(join);
      if (!r) return { k: 'lost', why: `No camp answers to ${/^[A-Z]{4}$/.test(join) ? join : 'that code'}.` };
      const back = m.token ? r.rejoin(ws, String(m.token), m) : null;
      if (back) return { room: r, member: back };
    }
    if (!r) return { k: 'full', why: 'The server is full. Try again in a few minutes.' };
    const h = goodUid(m.uid) ? face(m.uid) : '';
    if (r.full && ![...r.members.values()].some((q) => q.h && q.h === h && !q.ws)) return { k: 'full', why: `Camp ${r.code} already has ${MAX_PLAYERS} survivors.` };
    return { room: r, member: r.join(ws, m) };
  }

  tick(dt) {
    for (const [code, r] of this.rooms) {
      let keep = false;
      // one broken camp must not take the others down
      try { keep = r.tick(dt); } catch (e) { console.error(`camp ${code} failed`, e); for (const m of r.members.values()) { try { m.ws?.send(JSON.stringify([{ e: 'deny', k: 'lost', s: 'This camp hit an error on the server.' }])); m.ws?.close(); } catch { /* gone */ } } }
      if (!keep) { this.rooms.delete(code); this.log(`camp ${code} closed`); }
    }
  }
}
export { TICK };
