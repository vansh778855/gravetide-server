/**
 * The world list: how many nights people have lasted. It lives in memory and, where the
 * server has a disk, in a file. A free server has neither disk nor memory for long, so
 * every line it hands out is signed: phones that have seen the list bring it back.
 */
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { cleanName, sign, signed } from './keep.js';
import { goodLook } from '../shared/looks.js';

const DAY = 864e5, KEEP = 1000;
export const dayOf = (t) => Math.floor(t / DAY);
/** Weeks begin on Monday. */
export const weekOf = (day) => Math.floor((day + 3) / 7);
const MODES = new Set(['solo', 'crew']);
const int = (v, a, b) => (Number.isFinite(v) ? Math.min(b, Math.max(a, Math.round(v))) : a);
const line = (r) => [r.h, r.n, r.s, r.m, r.w, r.k, r.p, r.d].join('|');
/** Is a the better of two? Nights first, then kills. */
export const beats = (a, b) => a.w > b.w || (a.w === b.w && a.k > b.k);

export class Board {
  constructor({ file = '', now = Date.now, log = () => {} } = {}) {
    Object.assign(this, { file, now, log });
    this.all = new Map(); // best ever, by mode and person
    this.week = new Map(); // best since Monday
    this.wk = weekOf(dayOf(now()));
    this.boot = `${now().toString(36)}`;
  }

  async load() {
    if (!this.file) return this;
    try { for (const r of JSON.parse(await readFile(this.file, 'utf8'))) this.#put(r); } catch (e) { if (e.code !== 'ENOENT') this.log(`the list could not be read: ${e.message}`); }
    return this;
  }

  #save() {
    if (!this.file || this.due) return;
    this.due = setTimeout(async () => {
      this.due = null;
      try {
        await mkdir(path.dirname(this.file), { recursive: true });
        await writeFile(`${this.file}.new`, JSON.stringify([...new Set([...this.all.values(), ...this.week.values()])]));
        await rename(`${this.file}.new`, this.file);
      } catch (e) { this.log(`the list could not be saved: ${e.message}`); }
    }, 1500);
    this.due.unref?.();
  }

  #turn() {
    const w = weekOf(dayOf(this.now()));
    if (w !== this.wk) { this.wk = w; this.week.clear(); }
  }

  #put(r) {
    this.#turn();
    const k = `${r.m}:${r.h}`;
    let news = false;
    for (const [M, ok] of [[this.all, true], [this.week, weekOf(r.d) === this.wk]]) {
      if (!ok) continue;
      const was = M.get(k);
      if (was && !beats(r, was)) { if (r.d >= was.d && (was.n !== r.n || was.s !== r.s)) { Object.assign(was, { n: r.n, s: r.s }); was.g = sign(line(was)); news = true; } continue; }
      M.set(k, { ...r });
      news = true;
      if (M.size > KEEP * 2.4) for (const m of MODES) for (const q of this.#rank(M, m).slice(KEEP)) M.delete(`${m}:${q.h}`);
    }
    return news;
  }

  #rank(M, m) { return [...M.values()].filter((r) => r.m === m).sort((a, b) => b.w - a.w || b.k - a.k || a.d - b.d); }

  /** A result the server vouches for. w: nights, k: kills, p: of those through the head. */
  add({ h, name, look, m, w, k, p }) {
    if (!h || !MODES.has(m) || !(w >= 1)) return null;
    const r = { h, n: cleanName(name), s: goodLook(look), m, w: int(w, 1, 9999), k: int(k, 0, 1e6), p: int(p, 0, 1e6), d: dayOf(this.now()) };
    r.g = sign(line(r));
    if (this.#put(r)) this.#save();
    return r;
  }

  /** Lines that a phone saw before the server forgot them. */
  heal(rows) {
    let n = 0;
    for (const r of Array.isArray(rows) ? rows.slice(0, 220) : []) {
      if (!r || typeof r !== 'object' || !MODES.has(r.m) || !Number.isInteger(r.w) || !Number.isInteger(r.d) || r.d > dayOf(this.now()) || !signed(line(r), r.g)) continue;
      if (this.#put({ h: r.h, n: r.n, s: r.s, m: r.m, w: r.w, k: r.k, p: r.p, d: r.d, g: r.g })) n++;
    }
    if (n) this.#save();
    return n;
  }

  top(m, span, h = '', count = 50) {
    this.#turn();
    const l = this.#rank(span === 'week' ? this.week : this.all, MODES.has(m) ? m : 'crew'), i = h ? l.findIndex((r) => r.h === h) : -1;
    return { rows: l.slice(0, count), me: i < 0 ? null : { rank: i + 1, ...l[i] }, of: l.length, boot: this.boot, now: this.now() };
  }
}
