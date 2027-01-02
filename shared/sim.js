/**
 * The authoritative game. Runs at 20 Hz on the server for co-op and inside the
 * page for solo play; clients only ever see its snapshots and events.
 */
import { mulberry, clamp, lerp } from './rng.js';
import { CAMP_Y, CAMP_R, FIRE, MARKET, STALL_GUNS, STALL_BUILD, HALF, groundY, slopeAt, pushStatic, treesNear, buildWorld, useFelled } from './island.js';
import { fly, home } from './ballistics.js';
import { Build, GAP, keyFor, keyOf, mid } from './build.js';
import { beaten, goodPaint, paintCost, twoFaced, variants } from './decor.js';
import { Nav } from './nav.js';
import * as R from './rules.js';
import { goodLook, goodCoat, SAY } from './looks.js';
import { work, worth } from './towers.js';
import { ST, FLAG, KI, wrap, turn, absent } from './states.js';
import { bossThink, bossHurt, spawnBoss } from './boss.js';
import { sister } from './deep.js';
import { won } from './arena.js';
import { ARMS, guard, dodge, finish, rested, ward, wear, brink, late } from './duel.js';
import { think, stun, letGo, cunning, go, gives, evade, nimble, unmask, crawlOut } from './brain.js';
import { flesh, soak, maim, shred, infect, fester } from './wounds.js';
import { spot, offer, pick, hire, tally, streak, portal, crate, unpack, chain, leap } from './extras.js';
import { needs, season, busy, use, gather, fell, regrow, boons, bagAdd } from './home.js';
import { NOTHING, DEATHS, count, learn, crowd, helmets, forecast, hideAway, wakeAll, loot } from './lore.js';
import { orders, dread, afraid, leaderless } from './pack.js';
import { fallen } from './teams.js';
import { struck, passed, dreadful, poke, sweep } from './newdead.js';
import { senses, noise, rumour } from './senses.js';
import { SITES, siteAt, siteNear, parted } from './ruins.js';
import { UNTOUCHED, DENS, CLING, haunt, moveIn, descend, shutters, goodHaunt } from './haunt.js';
import { LOST, STORY, begin, goodStory, inbound, lastNight, leave, mercy, numbered, tier } from './story.js';

const hyp = Math.hypot;
/** Under test a mistake must be heard; on the island it must not end the night. */
const STRICT = typeof process !== 'undefined' && !!process.env?.NODE_TEST_CONTEXT;
/** What a new survivor owns on a given morning. */
const kit = (wave) => ({
  money: R.START.money + 260 * (wave - 1), guns: { pistol: 0 }, mag: { pistol: R.WEAPONS.pistol.mag }, res: {}, cur: 'pistol', goods: { ...R.KIT }, armor: 0,
  kills: 0, heads: 0, dmg: 0, earned: 0, downs: 0, built: 0, nights: 0, rot: [0, 0, 0, 0], perks: {}, offer: null, mods: {}, parts: 0,
  food: R.NEED.start, water: R.NEED.start, bag: { ...R.BAG }, boon: {}, bed: 0, slept: 0,
});
/** State that never outlives a moment. */
const live = () => ({ hp: 100, state: 'alive', busy: null, bleed: 0, rev: 0, hurtAt: -99, fireAt: 0, meleeAt: 0, held: 0, fight: 0, aided: -9, zapAt: 0, winds: 0, streak: { n: 0, at: -99 }, due: [], in: 0, tower: 0, yard: 0, haven: 0, safe: 0, g: ARMS() });

export class Sim {
  /** emit(event, playerId|null) receives everything clients need to hear about. */
  constructor({ seed = (Math.random() * 1e9) | 0, emit = () => {}, mode = 'endless' } = {}) {
    buildWorld();
    this.mode = mode === 'story' ? 'story' : 'endless';
    this.rnd = mulberry(seed);
    this.emit = emit;
    this.t = 0;
    this.nid = 1;
    this.players = new Map();
    this.reset();
  }

  reset() {
    this.phase = 'lobby';
    this.left = 0;
    this.wave = 1;
    this.hour = 9;
    this.build = new Build();
    this.haunt = UNTOUCHED(); // the towers: what is cleared, and what stirs in there now
    this.den = DENS();
    this.box = {}; // what lies in the box of every safe room
    this.alone = 0; // seconds without anybody who could end the night
    this.lost = false;
    this.indoors = false; // are all the living inside a tower?
    this.hauntT = 0;
    this.keptAt = undefined;
    shutters(this.build, this.haunt);
    this.felled = new Map(); // trees cut down, and on which day
    this.hacked = new Map(); // blows already struck today, by tree and rock
    this.gone = new Map(); // what they tore down, by slot: one word puts it back
    this.habit = [0, 0, 0]; // where tonight's shots went
    this.known = false; // do they all know where everybody is?
    this.sniff = this.shutT = this.shutN = this.knockAt = this.ladderAt = this.dreadN = 0;
    this.snuffAt = undefined;
    this.big = false;
    this.nav = new Nav(this.build);
    this.navT = [0, 0, 0, 0];
    this.navN = 0;
    this.caches = new Map();
    this.chart = false; // somebody found a map with a cross on it
    this.lore = NOTHING();
    this.deaths = DEATHS();
    this.fronts = [Math.PI / 2];
    this.hot = false; // is anything awake?
    this.seasonT = 0;
    this.dreadN = 0;
    this.team = 1; // how many they reckon with: those who were there at nightfall
    this.zs = new Map();
    this.boss = null;
    this.ring = null; // where one of the five has it out with somebody
    this.queue = [];
    this.total = 0;
    this.spare = 0;
    this.slain = 0;
    this.projs = [];
    this.pools = [];
    this.snares = []; // iron in the grass
    this.graves = []; // where tonight's dead lie
    this.later = [];
    this.drops = new Map();
    this.stock = Object.fromEntries(R.MATS.map((k) => [k, R.START[k] ?? 0]));
    this.dirty = new Set();
    this.dirtyT = 0;
    this.saved = null;
    this.tshots = [];
    this.tool = null; // the machine at work this instant
    this.busyT = new Set(); // machines with new kills to report
    this.calm = 0;
    this.omen = null;
    this.bounty = null;
    this.hunted = new Map();
    this.huntT = 0;
    this.age = 0; // seconds this camp has been lived in
    this.eve = null; // the world as it stood when the light went
    this.flight = null; // help on its way, see story.js
    begin(this, this.mode === 'story' ? STORY() : null);
  }

  /** How strong the dead are by now, counted in nights. */
  get tier() { return tier(this); }
  get mercy() { return mercy(this); }

  // -------------------------------------------------------------- players --
  /** was: what they owned when they last sat at this fire. */
  addPlayer(id, name, look = 0, was = null, coat = 'plain') {
    const slot = [...Array(R.MAX_PLAYERS).keys()].find((s) => ![...this.players.values()].some((p) => p.slot === s)) ?? 0;
    const p = { id, name, look: goodLook(look), coat: goodCoat(coat), slot, ready: false, gone: false, x: 0, y: CAMP_Y, z: 0, yaw: Math.PI, pitch: 0, vx: 0, vz: 0, fl: 0, seen: this.t, view: 0, lag: 0, ...kit(this.wave), ...live() };
    if (was) { Object.assign(p, belongings(was)); this.#warm(p); }
    if (this.saved) this.saved.players.push({ id, slot, ...this.pocket(p) }); // so that another try finds them too
    this.place(p);
    this.players.set(id, p);
    this.emit({ e: 'join', p: this.pub(p) }, null);
    return p;
  }

  place(p) {
    const a = 0.9 + p.slot * 6.283 / R.MAX_PLAYERS;
    p.x = FIRE.x + Math.sin(a) * 3.4;
    p.z = FIRE.z + Math.cos(a) * 3.4;
    p.y = this.build.surface(p.x, p.z, CAMP_Y + 0.5);
    const bed = p.bed && this.build.byId.get(p.bed);
    if (bed?.t === 'bed') { // whoever has a bed wakes up beside it
      for (let i = 0; i < 8; i++) {
        const b = i * 0.785 + bed.r * 1.571, x = bed.cx + Math.sin(b) * 1.25, z = bed.cz + Math.cos(b) * 1.25, y = this.build.surface(x, z, bed.cy + 0.4);
        if (Math.abs(y - bed.cy) < 0.7 && !this.build.blocked(x, z, y)) { p.x = x; p.z = z; p.y = y; break; }
      }
    }
    p.yaw = a + Math.PI;
    p.tele = true;
    this.emit({ e: 'warp', id: p.id, x: p.x, y: p.y, z: p.z, yaw: p.yaw }, null);
  }

  removePlayer(id) {
    this.players.delete(id);
    this.emit({ e: 'leave', id }, null);
  }

  /** New clothes. */
  dress(p, look, coat) {
    if (p.look === look && p.coat === coat) return;
    Object.assign(p, { look: goodLook(look), coat: goodCoat(coat) });
    this.dressed(p);
  }

  /** Everybody sees what they wear and what is screwed to their guns. */
  dressed(p) { this.emit({ e: 'dress', id: p.id, look: p.look, coat: p.coat, mods: p.mods }, null); }

  pub(p) { return { id: p.id, name: p.name, look: p.look, coat: p.coat, nights: p.nights, slot: p.slot, kills: p.kills, heads: p.heads, money: p.money, downs: p.downs, mods: p.mods, ready: p.ready, state: p.state, gone: p.gone, dmg: Math.round(p.dmg), earned: p.earned, built: p.built }; }
  inv(p) { return { e: 'inv', money: p.money, guns: p.guns, mag: p.mag, res: p.res, cur: p.cur, goods: p.goods, armor: Math.round(p.armor), hp: Math.round(p.hp), rot: p.rot.map(Math.round), perks: p.perks, offer: p.offer, mods: p.mods, parts: p.parts, stock: this.stock, bag: p.bag, food: Math.ceil(p.food), water: Math.ceil(p.water), boon: boons(this, p), bed: p.bed, slept: p.slept === this.wave ? 1 : 0 }; }
  sendInv(p) { this.emit(this.inv(p), p.id); }
  shareStock() { this.emit({ e: 'stock', s: this.stock }, null); }
  active() { return [...this.players.values()].filter((p) => !p.gone); }
  living() { return [...this.players.values()].filter((p) => !p.gone && p.state === 'alive'); }

  /** Everything a client needs when it joins mid-game. */
  full(id) {
    return {
      e: 'init', duel: this.duel?.kind ?? null, you: id, mode: this.mode, story: this.story, flight: this.flight ? { s: this.flight.s, left: Math.max(0, (this.flight.s === 'coming' ? this.flight.at : this.flight.until) - this.t) } : null, phase: this.phase, left: this.left, wave: this.wave, hour: this.hour, stock: this.stock,
      players: [...this.players.values()].map((p) => this.pub(p)), pieces: [...this.build.all()].map(slim),
      drops: [...this.drops.values()].map((d) => (d.at ? { ...d, fall: Math.max(0, d.at - this.t) } : d)), omen: this.omen, felled: [...this.felled.keys()], caches: [...this.caches.values()], snares: this.snares, lore: this.lore, haunt: this.haunt, box: this.box, den: SITES.filter((s) => this.den[s.id]?.live >= 0).map((s) => ({ i: s.i, L: this.den[s.id].live, n: this.den[s.id].n, of: this.den[s.id].all })), bounty: this.phase === 'night' ? this.bounty : null, pools: this.pools.map((q) => ({ ...q, left: q.until - this.t })),
      boss: this.boss ? this.bossInfo() : null, masks: [...this.zs.values()].filter((z) => z.mask).map((z) => [z.id, z.mask]), inv: this.players.has(id) ? this.inv(this.players.get(id)) : null,
    };
  }

  bossInfo() {
    const b = R.BOSSES[this.boss.kind];
    return { id: this.boss.id, kind: this.boss.kind, name: b.name, title: b.title, hint: b.hint, lap: this.boss.lap, life: this.boss.life, lives: this.boss.lives, kneel: this.boss.st === ST.kneel ? 1 : 0, ...(this.boss.face ? { face: this.boss.face } : null) };
  }

  pay(p, n, why) {
    n = Math.round(n * (n > 0 && PAID.has(why) ? 1 + 0.25 * R.rank(p, 'greed') : 1));
    if (!n) return;
    p.money += n;
    p.earned += Math.max(0, n);
    this.emit({ e: 'money', n, total: p.money, why }, p.id);
  }

  // --------------------------------------------------------------- phases --
  start() {
    if (this.phase !== 'lobby') return;
    for (const p of this.players.values()) this.place(p);
    if (this.saved) this.saved = this.save(); // a kept camp: now with its people in it
    this.setPhase('day', this.saved ? R.DAY_LEN : R.FIRST_DAY);
    this.#morning();
  }

  /**
   * The world as somebody who leaves now should find it again: by day as it is, at night as
   * it was at nightfall, after a lost night as it was that morning. null before the first day.
   */
  keepsake() {
    if (this.phase === 'lobby' || this.phase === 'over') return this.saved;
    if (this.phase === 'night') return this.eve ?? this.saved;
    const s = this.save();
    return this.phase === 'dawn' && this.left > 0 ? { ...s, wave: s.wave + 1, omen: null } : s; // the night is won
  }

  /** Give somebody at the fire what they owned in a kept camp. */
  endow(p, was) {
    Object.assign(p, kit(this.wave), was ? belongings(was) : null, live());
    this.#warm(p);
  }

  /** Put a kept camp back on the island. Its people walk in afterwards. */
  load(s) {
    this.reset();
    this.#recall(s);
    this.hour = 8;
    this.saved = { ...this.save(), players: [] };
  }

  /** The part of a kept camp that is not its people. */
  #recall(s) {
    this.wave = s.wave;
    this.mode = s.mode === 'story' ? 'story' : 'endless';
    begin(this, this.mode === 'story' ? goodStory(s.story, s.wave) : null);
    this.age = s.age ?? s.wave * 120;
    this.omen = s.omen ?? null;
    this.chart = !!s.chart;
    Object.assign(this.lore, s.lore);
    Object.assign(this.stock, s.stock);
    for (const [i, w] of s.felled ?? []) if (buildWorld().trees[i]) this.felled.set(i, w);
    useFelled(this.felled);
    for (const i of this.felled.keys()) { const T = buildWorld().trees[i]; this.nav.felled(T.x, T.z, this.felled); }
    this.haunt = goodHaunt(s.haunt);
    for (const [k, n] of Object.entries(s.box ?? {})) if (n > 0 && (R.isItem(k) || own(R.GOODS, k))) this.box[k] = n;
    shutters(this.build, this.haunt);
    // what stood where the old buildings are now comes back as timber
    const back = (q) => { const c = R.pieceCost(q.t, q.m); for (const k of R.MATS) this.stock[k] += c[k] ?? 0; };
    for (const q of s.pieces) if (Object.hasOwn(R.PIECES, q.t)) { if (this.build.ruin(q)) back(q); else this.build.add({ ...q, ...(this.build.adrift(q) ? { b: this.build.base(q.t, q.L, q.x, q.z, q.d) } : null) }); }
    for (const q of this.build.fallen()) back(q);
    for (const q of s.gone ?? []) if (Object.hasOwn(R.PIECES, q.t) && !this.build.ruin(q)) this.gone.set(keyFor(q), { ...q });
  }

  /** A new morning: what the sea left behind, and where they will come from. */
  #morning() {
    const S = Math.PI / 2, w = this.wave;
    this.fronts = [S + (this.rnd() - 0.5) * 0.9];
    if (w >= 2) this.fronts.push(S + 1.4 + this.rnd() * 1.6);
    if (w >= 4) this.fronts.push(S - 1.4 - this.rnd() * 1.6);
    if (w >= 7) this.fronts.push(this.rnd() * 6.28);
    if (w >= 12) this.fronts.push(this.rnd() * 6.28);
    // whoever always looks the same way has them at their back tonight
    const [hx, hz, hn] = this.habit, one = hn > 12 && hyp(hx, hz) / hn > 0.55;
    if (one && w >= 3) this.fronts.unshift(Math.atan2(-hz, -hx), Math.atan2(-hz, -hx) + 0.3);
    this.back = one && w >= 3;
    this.habit = [0, 0, 0];
    regrow(this);
    moveIn(this);
    hideAway(this);
    leave(this);
    this.after(4, () => { if (this.phase === 'day' && [...this.build.all()].some((o) => o.t === 'radio')) this.emit({ e: 'radio', ...this.forecast(), auto: 1 }, null); });
  }

  forecast() { return forecast(this); }
  loot(p, c) { loot(this, p, c); }

  /** The middle of where the living are. */
  heart() {
    let x = 0, z = 0, n = 0;
    for (const p of this.players.values()) if (!absent(p)) { x += p.x; z += p.z; n++; }
    return n ? { x: x / n, z: z / n } : FIRE;
  }

  setPhase(ph, left) {
    this.phase = ph;
    this.lost = false; // did the night end with everybody dead?
    this.alone = 0;
    this.left = left;
    this.span = left;
    this.h0 = this.hour;
    for (const p of this.players.values()) p.ready = false;
    this.emit({ e: 'phase', p: ph, left, wave: this.wave, boss: R.isBossWave(this.wave) ? R.bossFor(this.wave) : null, omen: this.omen }, null);
  }

  /** One of the dead that loses the thread must not take the whole island with it: it starts over. */
  #dazed(z, e) {
    this.#slip(`${z.kind} in state ${z.st}`, e);
    z.st = ST.move; z.t = 0; z.dur = 0; z.did = false;
    z.doing = z.over = z.wall = z.mark = z.loot = null;
    if ((z.slips = (z.slips ?? 0) + 1) > 20 && z.lap === undefined) this.zs.delete(z.id);
  }

  #slip(what, e) {
    if (STRICT) throw e;
    if ((this.slips = (this.slips ?? 0) + 1) < 4) console.error(what, e);
  }

  tick(dt) {
    this.t += dt;
    this.age += dt;
    useFelled(this.felled);
    this.#phases(dt);
    this.#players(dt);
    this.#forsaken(dt);
    if ((this.seasonT += dt) >= 0.5) { season(this, this.seasonT); this.seasonT = 0; }
    if (this.phase !== 'lobby' && this.phase !== 'over') { haunt(this, dt); senses(this, dt); inbound(this); }
    this.hot = this.phase === 'night' || this.phase === 'dusk';
    if (!this.hot) for (const z of this.zs.values()) if (z.awake) { this.hot = true; break; }
    if (this.hot) this.#nav();
    if (this.phase === 'night') this.#spawner(dt);
    if ((this.huntT -= dt) <= 0) {
      this.huntT = 0.5;
      this.hunted.clear();
      for (const z of this.zs.values()) if (z.aim) this.hunted.set(z.aim, (this.hunted.get(z.aim) ?? 0) + 1);
      if (this.phase === 'night') orders(this);
    }
    for (const z of this.zs.values()) {
      try {
        if (z.twin) sister(this, z, dt);
        else if (z.lap !== undefined) bossThink(this, z, dt);
        else think(this, z, dt);
      } catch (e) { this.#dazed(z, e); }
    }
    dreadful(this, dt);
    this.#separate();
    this.#projectiles(dt);
    this.#pools(dt);
    this.#traps(dt);
    for (let i = this.later.length - 1; i >= 0; i--) {
      if (this.later[i].at <= this.t) { const l = this.later.splice(i, 1)[0]; try { l.fn(); } catch (e) { this.#slip('later', e); } }
    }
    this.dirtyT -= dt;
    if (this.dirty.size && this.dirtyT <= 0) {
      this.dirtyT = 0.25;
      this.emit({ e: 'php', l: [...this.dirty].map((p) => [p.id, Math.ceil(p.hp)]) }, null);
      this.dirty.clear();
    }
    if (this.busyT.size && (this.busyN = (this.busyN ?? 0) - dt) <= 0) {
      this.busyN = 1.5;
      this.emit({ e: 'tkill', l: [...this.busyT].map((p) => [p.id, p.kills, Math.round(p.am)]) }, null);
      this.busyT.clear();
    }
  }

  after(s, fn) { this.later.push({ at: this.t + s, fn }); }

  /** The dead that belong to the night, not to a tower. */
  get abroad() { let n = 0; for (const z of this.zs.values()) if (!z.den) n++; return n; }

  #phases(dt) {
    if (this.phase === 'lobby' || this.phase === 'over') return;
    const u = this.span ? 1 - this.left / this.span : 0;
    if (this.phase !== 'night' && !((this.hold || this.indoors) && this.phase === 'day')) this.left -= dt;
    if (this.phase === 'day') {
      this.hour = lerp(8, 17.6, clamp(u, 0, 1));
      const a = this.active();
      if (this.left > 0.6 && a.length && a.every((p) => p.ready)) this.left = 0.5;
      if (this.left <= 0) {
        for (const p of this.players.values()) if (p.offer?.length) pick(this, p, p.offer[0], 1);
        this.setPhase('dusk', R.DUSK_LEN);
      }
    } else if (this.phase === 'dusk') {
      this.hour = lerp(this.h0, 20.4, clamp(u, 0, 1));
      if (this.left <= 0) this.#night();
    } else if (this.phase === 'night') {
      const F = this.flight, want = 20.4 + 7.9 * (F ? lastNight(this) : this.total ? this.slain / this.total : 0);
      this.hour += clamp(want - this.hour, 0, dt * 0.22);
      const n = this.abroad;
      this.last = !this.queue.length && n <= 4 && !this.bossDue;
      if (!F && !this.queue.length && !n && this.t >= this.calm) this.#dawn();
    } else if (this.phase === 'dawn') {
      this.hour = lerp(this.h0, 32, clamp(u, 0, 1) ** 1.3);
      if (this.left <= 0) {
        this.wave++;
        this.hour = 8;
        this.omen = R.omenFor(this.wave, this.rnd());
        this.saved = this.save();
        this.emit({ e: 'saved' }, null);
        this.setPhase('day', R.DAY_LEN);
        this.#morning();
        this.crated = this.rnd() < 0.55;
        if (this.crated) this.after(10 + this.rnd() * 20, () => { if (this.phase === 'day') crate(this); });
      }
    }
  }

  #night() {
    const n = Math.max(1, this.active().length), w = this.wave;
    this.eve = this.duel ? null : this.save();
    this.team = n;
    for (let i = R.moreLeaders(n); i > 0; i--) this.fronts.push(this.rnd() * 6.28); // more of you: they land in more places
    const O = R.OMENS[this.omen], mix = crowd(this);
    const many = Math.round(R.waveCount(w, n, this.tier) * (O?.count ?? 1)), sum = mix.reduce((a, m) => a + m[1], 0);
    this.queue = [];
    if (this.duel) { // nobody else is asked
      Object.assign(this, { deaths: DEATHS(), last: false, known: false, nightAt: this.t, shutT: 0, total: 1, spare: 12, weak: 0, slain: 0, spawnT: 1e9, bossDue: true });
      for (const p of this.players.values()) { p.spot = p.caught = p.trail = p.sect = p.nest = p.toll = p.loop = null; p.crews = []; p.eyeT = -99; p.crewAt = p.pullAt = undefined; p.camp = p.sore = p.winds = 0; }
      this.setPhase('night', 0);
      this.duel.t0 = this.t + 1.5;
      this.after(1.5, () => spawnBoss(this, this.duel.kind, 0));
      return;
    }
    this.deaths = DEATHS();
    this.last = this.known = false;
    this.nightAt = this.t;
    this.snuffAt = undefined;
    this.shutT = 0;
    for (const p of this.players.values()) { p.spot = p.caught = p.trail = p.sect = p.nest = p.toll = p.loop = null; p.crews = []; p.eyeT = -99; p.crewAt = p.pullAt = undefined; p.camp = p.sore = 0; }
    for (let i = 0; i < many; i++) {
      let r = this.rnd() * sum;
      for (const [k, c] of mix) if ((r -= c) <= 0) { this.queue.push(k); break; }
    }
    // whoever is new tonight is sure to come, and early enough to be noticed
    (R.DEBUT[w] ?? []).forEach((k, j) => { if (k !== 'alpha') for (let i = 0; i < 2; i++) this.queue[Math.max(0, this.queue.length - 3 - j - i * 4)] = k; });
    for (let i = R.alphas(this.tier, n); i > 0; i--) this.queue.splice(Math.floor(this.queue.length * (0.55 - 0.18 * i)) + 4, 0, 'alpha');
    wakeAll(this);
    this.total = this.queue.length + this.abroad;
    this.spare = R.spare(this.queue.length);
    this.weak = 0;
    this.slain = 0;
    hire(this);
    for (const p of this.players.values()) p.winds = 0;
    if (w >= 5 && !R.isBossWave(w) && (w === 5 || this.rnd() < 0.4)) this.after(24 + this.rnd() * 34, () => this.impostor());
    if (!this.crated && w > 1) this.after(18 + this.rnd() * 22, () => { if (this.phase === 'night') crate(this); });
    this.spawnT = 1.2;
    this.gap = this.flight ? 1.9 / R.crowdScale(n) ** 0.8 / this.mercy : clamp(44 / many, 0.4, 2.2);
    this.setPhase('night', 0);
    if (R.isBossWave(w) && !this.flight) {
      this.total++;
      this.after(3.5, () => { if (this.phase === 'night') spawnBoss(this, R.bossFor(w), R.bossLap(w)); });
      this.bossDue = true;
    }
  }

  #dawn() {
    if (this.bossDue || this.duel) return;
    const bonus = R.clearBonus(this.wave);
    for (const p of this.active()) {
      if (p.state !== 'alive') { p.rot.fill(0); this.#raise(p, true); } // whoever dragged them home cleaned the wounds
      p.hp = R.maxHp(p);
      p.food = Math.max(p.food, R.NEED.dawn * 0.6); // nobody starts a day at death's door
      p.water = Math.max(p.water, R.NEED.dawn * 0.6);
      p.nights++;
      this.pay(p, bonus, 'clear');
      this.sendInv(p);
    }
    this.hour = Math.max(this.hour, 27.6);
    if (this.story) this.story.f = 0;
    this.setPhase('dawn', R.DAWN_LEN);
    this.emit({ e: 'clear', wave: this.wave, bonus, players: this.active().map((p) => this.pub(p)) }, null);
    this.bounty = null;
    sweep(this);
    offer(this);
    learn(this);
    for (const o of this.build.all()) { if (o.toll) o.toll = Math.floor(o.toll * 0.6); if (o.off) { o.off = 0; this.emit({ e: 'lamp', id: o.id, v: 1 }, null); } }
    afraid(this, 0.45);
  }

  #over() {
    if (this.phase === 'over') return;
    this.setPhase('over', 0);
    this.lost = true;
    this.emit(this.verdict(), null);
  }

  /** What is said when everybody is dead; also to those who come in afterwards, or they could never begin again. */
  verdict() { return { e: 'over', wave: this.wave, players: [...this.players.values()].map((p) => this.pub(p)), retry: !!this.saved }; }

  /** The last one standing was cut off, or left: nobody else can end this. A short cut loses nothing. */
  #forsaken(dt) {
    const l = this.active(), none = this.phase !== 'lobby' && this.phase !== 'over' && l.length > 0 && l.every((p) => p.state === 'dead');
    this.alone = none ? this.alone + dt : 0;
    if (this.alone > ([...this.players.values()].some((p) => p.gone && p.state === 'alive') ? 20 : 3)) this.#over();
  }

  // ------------------------------------------------------------- spawning --
  #spawner(dt) {
    this.spawnT -= dt;
    if (this.spawnT > 0 || !this.queue.length || this.zs.size >= R.MAX_ALIVE) return;
    const n = this.wave > 6 && this.rnd() < 0.35 ? 3 : 1;
    if (R.OMENS[this.omen]?.doors && this.rnd() < 0.45) {
      const at = spot(this, 11, 21, 8, this.heart());
      if (at) {
        const l = this.queue.splice(-Math.min(3, this.queue.length));
        this.total -= l.length; // counted again as they step out
        portal(this, at.x, at.z, l, 'crimson');
        this.spawnT = this.gap * 2.6;
        return;
      }
    }
    for (let i = 0; i < n && this.queue.length && this.zs.size < R.MAX_ALIVE; i++) {
      const kind = this.queue.pop(), K = R.ZOMBIES[kind];
      // whoever spends the night in a tower hears them in the ceiling
      const l = this.living(), up = l.filter((p) => p.tower);
      if (up.length && !K.heavy && !K.floats && !K.digs && !K.leads && !K.hurls && !K.steals && !K.out && this.rnd() < 0.45 * (up.length / l.length)) { if (descend(this, up[(this.rnd() * up.length) | 0], kind)) continue; }
      const inland = kind !== 'brute' && kind !== 'alpha' && this.wave > 1 && this.rnd() < 0.34;
      const at = inland ? this.#grave() : this.landing();
      this.spawn(kind, at.x, at.z, inland || !!at.rise);
      if (kind === 'alpha') for (let k = Math.min(6, this.queue.length, 3 + Math.floor(this.wave / 4)); k > 0; k--) { // it does not walk alone
        const a = this.rnd() * 6.283, r = 1.6 + this.rnd() * 2.6;
        this.spawn(this.queue.pop(), at.x + Math.cos(a) * r, at.z + Math.sin(a) * r, !!at.rise, { smart: true });
      }
    }
    this.spawnT = this.gap * (0.55 + this.rnd() * 0.9) * n;
  }

  /** Where the next one wades ashore: along one of tonight's fronts, seen from the living. a: a bearing to insist on. */
  /** Somebody comes out of the dark who looks like one of you. */
  impostor() {
    if (this.phase !== 'night' || this.last || this.zs.size >= R.MAX_ALIVE) return;
    const l = this.living().filter((q) => !q.tower);
    if (!l.length) return;
    const p = l[(this.rnd() * l.length) | 0], at = spot(this, 26, 36, 22, p);
    if (!at) return;
    // the friend who is furthest away is the one you would be glad to see
    const q = [...this.players.values()].filter((o) => o !== p && !o.gone).sort((a, b) => hyp(b.x - p.x, b.z - p.z) - hyp(a.x - p.x, a.z - p.z))[0];
    const mask = q ? { l: q.look, c: q.coat, n: q.name, s: q.slot } : { l: (this.rnd() * 2) | 0, c: 'plain', n: 'Survivor', s: 3 };
    this.total++;
    const z = this.spawn('mimic', at.x, at.z, false, { mask });
    z.aim = p.id;
    z.aimAt = this.t + 20;
    z.yaw = Math.atan2(p.x - at.x, p.z - at.z);
  }

  landing(a = null) {
    const c = this.heart();
    for (let i = 0; i < 7; i++) {
      const b = (a ?? this.fronts[(this.rnd() * this.fronts.length) | 0]) + (this.rnd() - 0.5) * (a === null ? 0.7 : 0.1) + (i ? (this.rnd() - 0.5) * i : 0), dx = Math.cos(b), dz = Math.sin(b);
      for (let r = 30; r < 105; r += 3) {
        const x = c.x + dx * r, z = c.z + dz * r;
        if (Math.abs(x) > HALF - 6 || Math.abs(z) > HALF - 6) break;
        const y = groundY(x, z);
        if (y < -1.1) { const q = r + 1 + this.rnd() * 4; return { x: c.x + dx * q, z: c.z + dz * q }; }
        if (r > 70 && y > 1 && slopeAt(x, z) < 0.6) { const n = this.nav.id(x, 0, z); if (n >= 0 && this.nav.cost[n]) return { x, z, rise: true }; } // too far from any beach: out of the ground
      }
    }
    return this.#grave();
  }

  /** Out of the ground, near enough to be a worry and far enough not to be unfair. */
  #grave() {
    const c = this.heart();
    for (let i = 0; i < 40; i++) {
      const a = this.rnd() * 6.283, r = 33 + this.rnd() * 17 + i * 0.4;
      const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r, y = groundY(x, z);
      if (Math.abs(x) > HALF - 6 || Math.abs(z) > HALF - 6 || y < 1 || slopeAt(x, z) > 0.6 || hyp(x - MARKET.x, z - MARKET.z) < 13 || this.build.close(x, z, 1)) continue;
      if ([...this.players.values()].some((p) => hyp(p.x - x, p.z - z) < 17)) continue;
      const p = { x, z };
      if (pushStatic(p, 0.6, y, y + 1.5)) continue;
      return p;
    }
    return { x: c.x + Math.cos(this.fronts[0]) * 40, z: c.z + Math.sin(this.fronts[0]) * 40 };
  }

  spawn(kind, x, z, rise = false, extra = {}) {
    const K = R.ZOMBIES[kind], w = this.wave, O = R.OMENS[this.omen];
    const sc = lerp(...K.scale, this.rnd());
    const hp = Math.round(K.hp * R.hpScale(this.tier) * R.toughScale(this.team) * (O?.hp ?? 1)), wits = (this.wits ?? this.rnd()) + cunning(w), smart = wits >= 1 && !K.blind, born = R.ZOMBIES[kind];
    this.wits = wits % 1; // dealt out evenly: no night is all fools
    const o = {
      id: this.#id(), kind, x, y: groundY(x, z), z, yaw: Math.atan2(-x, -z), hp, max: hp, spd: lerp(...K.spd, this.rnd()) * R.speedScale(this.tier) * (O?.speed ?? 1),
      st: rise ? ST.rise : ST.move, t: 0, dur: rise ? 2.1 : 0, r: K.r, h: K.h, scale: sc, cd: 0.4, think: this.rnd() * 0.3, tx: 0, tz: 0, by: new Map(),
      side: this.rnd() - 0.5, stuck: 0, slow: 0, burn: 0, look: (this.rnd() * 256) | 0, wall: null, vx: 0, vz: 0,
      smart, wit: this.rnd(), orbit: this.rnd() < 0.5 ? -1 : 1, aim: 0, aimAt: 0, held: 0, rage: 0, dodgeAt: this.t + 1 + this.rnd() * 2, eyed: 0, scare: 0, flee: 0,
      hookAt: this.t + 2 + this.rnd() * 3, blinkAt: 0, wardAt: this.t + 3 + this.rnd() * 5, raiseAt: this.t + 8 + this.rnd() * 8, raised: 0, rushAt: this.t + 5 + this.rnd() * 5, hard: 0, led: 0, awake: true, guard: null, sack: null, helm: 0, shield: (born.shield ?? 0) * R.hpScale(this.tier) ** 0.8, rounds: R.RIFLE.bursts, digAt: this.t + 2 + this.rnd() * 5, hurtAt: -99, ...extra,
    };
    if (!K.crawl && !K.heavy && !K.floats && !K.fours && !K.leads && !K.own && this.rnd() < helmets(this)) o.helm = 1;
    flesh(o, K);
    this.zs.set(o.id, o);
    this.emit({ e: 'spawn', id: o.id, k: KI[kind], x: +x.toFixed(2), z: +z.toFixed(2), rise: rise ? 1 : 0, look: o.look, s: +sc.toFixed(2), ...(extra.y !== undefined ? { y: +o.y.toFixed(2) } : null), ...(o.mask ? { as: o.mask } : null) }, null);
    return o;
  }

  #id() { this.nid = (this.nid % 65000) + 1; while (this.zs.has(this.nid)) this.nid = (this.nid % 65000) + 1; return this.nid; }

  // ------------------------------------------------------------ the dead --
  #nav() {
    const N = this.nav;
    if (N.busy) { N.step(4500); return; }
    if (!this.zs.size) return;
    // the short way, the careful way, the way to the pantry and the way through the wall take turns
    let k = -1;
    for (let i = 0; i < 4 && k < 0; i++) { const q = (this.navN + i) % 4; if (this.t >= this.navT[q] && (q === 0 || (q === 1 ? this.clever : q === 2 ? this.thieves : this.big))) k = q; }
    if (k < 0) return;
    this.navN = k + 1;
    this.navT[k] = this.t + [0.4, 0.6, 2, 0.6][k];
    const goals = [];
    if (k === 2) { for (const o of this.build.all()) if ((o.t === 'plot' && o.crop) || (o.store && Object.keys(o.store).length)) goals.push([N.id(o.cx, o.cy + 0.2, o.cz), o.t === 'plot' ? 0 : 30]); }
    for (const p of this.players.values()) {
      if (absent(p)) continue;
      const s = k === 3 || !p.spot ? p : p.spot; // where they believe you to be
      const n = N.id(s.x, s.y, s.z), pen = (p.state === 'down' ? 220 : 0) + (k === 2 ? 400 : 0);
      goals.push([n, pen]);
      if (!p.tower && s.y > groundY(s.x, s.z) + 1.9) goals.push([N.id(s.x, -9, s.z), 160 + pen]);
    }
    if (!goals.length) return;
    N.sync();
    N.start(goals, k);
    N.step(4500);
  }

  nearest(x, y, z, max = 1e9, downToo = true) {
    let b = null, bd = max;
    for (const p of this.players.values()) {
      if (absent(p) || (p.state === 'down' && !downToo)) continue;
      const d = hyp(p.x - x, (p.y - y) * 1.3, p.z - z) + (p.state === 'down' ? 5 : 0);
      if (d < bd) { bd = d; b = p; }
    }
    this.nd = bd;
    return b;
  }

  /** Steer along the flow field. Sets z.tx/tz and z.wall when a piece bars the way. */
  steer(z) {
    const N = this.nav, y = z.y, strong = z.lap !== undefined || R.ZOMBIES[z.kind].breaks;
    z.wall = null;
    let n = N.id(z.x, y, z.z), by = strong ? 3 : z.kind === 'thief' ? 2 : z.smart && z.wit < 0.85 ? 1 : 0;
    const q = Q;
    if (n < 0) return false;
    let m = N.next(n, by);
    if (m < 0 && by && !strong) m = N.next(n, (by = 0));
    if (m < 0) return false;
    // through a doorway one walks in the middle, and one is in front of it first
    const g = N.gap(n, m), inn = siteNear(z.x, z.z);
    if (g) {
      N.xz(m, q);
      const to = g.d ? Math.sign(q[0] - g.cx) : Math.sign(q[1] - g.cz), off = g.d ? z.z - g.cz : z.x - g.cx, along = (g.d ? z.x - g.cx : z.z - g.cz) * to, room = Math.max(0.06, GAP[g.as] - z.r - 0.05), k = Math.abs(off) > room && along < 0.1 ? -0.72 : 0.95;
      z.tx = g.d ? g.cx + to * k : g.cx;
      z.tz = g.d ? g.cz : g.cz + to * k;
      return true;
    }
    if (N.nw) {
      z.wall = this.between(n, m);
      N.xz(m, q);
      z.tx = q[0];
      z.tz = q[1];
      return true;
    }
    if (z.jam) { // wedged on a corner: one careful step at a time, then through whatever is in the way
      N.xz(m, q);
      z.tx = q[0];
      z.tz = q[1];
      if (z.jam > 1) z.wall = this.pieceNear(z, 0.8 + z.r, true);
      if (z.jam > 2) z.squeeze = this.t + 0.9; // between two stones that leave no room: for once they do not count
      return true;
    }
    for (let i = 0; i < 2; i++) {
      const k = N.next(m, by);
      if (k < 0 || N.nw || N.level(k) !== N.level(n) || N.gap(m, k) || (inn && !this.build.clear(z.x, z.y + 0.5, z.z, ...N.at(k, z.y + 0.5))) || (i > 0 && this.build.close(z.x, z.z, 4))) break;
      n = m;
      m = k;
    }
    N.xz(m, q);
    const j = inn ? 0.25 : 1; // no room for wandering about in a hall
    z.tx = q[0] + z.side * 0.9 * j;
    z.tz = q[1] + z.side * 0.7 * j;
    return true;
  }

  /** The piece standing between two neighbouring nav cells. */
  between(a, b) {
    const N = this.nav, p = N.xz(a, [0, 0]), q = N.xz(b, [0, 0]), L = N.level(a);
    const mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2;
    const e = Math.abs(p[0] - q[0]) > 0.1 ? this.build.get('E', L, Math.round(mx / 3), Math.floor(mz / 3), 1) : this.build.get('E', L, Math.floor(mx / 3), Math.round(mz / 3), 0);
    return e ?? this.build.get('F', L, Math.floor(q[0] / 3), Math.floor(q[1] / 3)) ?? this.build.get('F', L, Math.floor(p[0] / 3), Math.floor(p[1] / 3)); // or a foundation too high to step on
  }

  /** Move a body toward a point with collision. */
  walk(z, tx, tz, sp, dt, rate = 5) {
    const dx = tx - z.x, dz = tz - z.z, l = hyp(dx, dz);
    if (l > 0.05) z.yaw = turn(z.yaw, Math.atan2(dx, dz), dt * rate);
    const c = l > 0.05 ? Math.max(0.15, Math.cos(wrap(Math.atan2(dx, dz) - z.yaw))) : 0;
    const mv = Math.min(sp * c * dt * (this.build.nC && this.build.rung(z.x, z.z, z.y) ? 0.42 : 1), l + 0.02);
    const ox = z.x, oz = z.z;
    P2.x = z.x + Math.sin(z.yaw) * mv;
    P2.z = z.z + Math.cos(z.yaw) * mv;
    if (!(z.squeeze > this.t)) pushStatic(P2, z.r, z.y, z.y + 1.2);
    const touched = this.build.push(P2, z.r, z.y + 0.1, z.y + Math.min(z.h, 1.7), z.squeeze > this.t ? 2 : true);
    P2.x = clamp(P2.x, -HALF + 2, HALF - 2);
    P2.z = clamp(P2.z, -HALF + 2, HALF - 2);
    z.x = P2.x;
    z.z = P2.z;
    const went = hyp(z.x - ox, z.z - oz);
    z.vx = (z.x - ox) / dt;
    z.vz = (z.z - oz) / dt;
    if (sp > 0 && (z.lag = (z.lag ?? 0) + dt) > 1.3) {
      const far = hyp(z.x - (z.lx ?? 1e9), z.z - z.lz);
      z.jam = far < Math.min(0.45, sp * 0.35) ? (z.jam ?? 0) + 1 : 0;
      z.lx = z.x;
      z.lz = z.z;
      z.lag = 0;
    }
    if (sp > 0 && went < sp * dt * 0.25) {
      z.stuck += dt;
      if (z.stuck > 0.5) {
        if (touched && gives(z, touched)) z.wall = touched;
        else { if (touched) z.bump = touched; z.side = this.rnd() - 0.5; z.yaw += (this.rnd() - 0.5) * 2.4; }
        z.stuck = 0;
      }
    } else z.stuck = Math.max(0, z.stuck - dt);
    this.fall(z, dt);
  }

  /** Move a body by a step, walls permitting. */
  shove(z, dx, dz) {
    P2.x = z.x + dx;
    P2.z = z.z + dz;
    pushStatic(P2, z.r, z.y, z.y + 1.2);
    this.build.push(P2, z.r, z.y + 0.1, z.y + Math.min(z.h, 1.7), true);
    z.x = clamp(P2.x, -HALF + 2, HALF - 2);
    z.z = clamp(P2.z, -HALF + 2, HALF - 2);
  }

  fall(z, dt) {
    const g = this.build.surface(z.x, z.z, z.y, 0.75);
    if (g > z.y) z.y = Math.min(g, z.y + dt * 6);
    else z.y = Math.max(g, z.y - dt * 9);
  }

  strike(z, prey, yaw, dur) {
    z.st = ST.attack;
    z.t = 0;
    z.dur = dur;
    z.did = false;
    z.prey = prey;
    z.yaw = yaw;
  }

  /** soft: only what this one could get through. */
  pieceNear(z, r, soft = false) {
    let b = null, bd = r;
    this.build.around(z.x - r - 2, z.z - r - 2, z.x + r + 2, z.z + r + 2, (p) => {
      if (p.t === 'spikes' || p.t === 'plot' || 'DHR'.includes(R.PIECES[p.t].slot) || (soft && !gives(z, p))) return;
      const d = hyp(p.cx - z.x, p.cz - z.z) + Math.abs(p.cy - z.y) * 0.8;
      if (d < bd + 1.5 && d - 1.5 < bd) { bd = d - 1.5; b = p; }
    });
    return b;
  }

  /** Throw a projectile so that it lands on a point. */
  lob(kind, o, to, by, dmg) {
    const B = R.BLASTS[kind], dx = to[0] - o[0], dz = to[2] - o[2], d = Math.max(0.5, hyp(dx, dz)), T = clamp(d / B.v, 0.35, 3.2);
    const v = [dx / T, (to[1] - o[1]) / T + 0.5 * B.g * T, dz / T];
    this.launch(kind, o, v, by, dmg);
    return T;
  }

  /** Bodies do not overlap. */
  #separate() {
    const H = new Map(), wide = 0.92 + 0.3 * this.lore.blast;
    for (const z of this.zs.values()) {
      if (z.st === ST.gone || z.st === ST.under || z.st === ST.climb || HID.has(z.st)) continue;
      const k = (Math.floor(z.x / 1.6) + 200) * 512 + Math.floor(z.z / 1.6) + 200;
      (H.get(k) ?? H.set(k, []).get(k)).push(z);
    }
    for (const [k, a] of H) {
      for (const dk of [0, 1, 511, 512, 513]) {
        const b = dk ? H.get(k + dk) : a;
        if (!b) continue;
        for (let i = 0; i < a.length; i++) for (let j = dk ? 0 : i + 1; j < b.length; j++) {
          const p = a[i], q = b[j];
          if (Math.abs(p.y - q.y) > 1.6) continue;
          const dx = q.x - p.x, dz = q.z - p.z, m = (p.r + q.r) * (p.dirOk || q.dirOk ? 0.92 : wide), d2 = dx * dx + dz * dz;
          if (d2 >= m * m) continue;
          const d = Math.sqrt(d2) || 0.01, f = ((m - d) / d) * 0.5, wp = q.r ** 3 / (p.r ** 3 + q.r ** 3);
          p.x -= dx * f * wp * 1.2; p.z -= dz * f * wp * 1.2;
          q.x += dx * f * (1 - wp) * 1.2; q.z += dz * f * (1 - wp) * 1.2;
        }
      }
    }
    for (const p of this.players.values()) {
      if (p.state !== 'alive') continue;
      for (const z of this.zs.values()) {
        const dx = z.x - p.x, dz = z.z - p.z, m = z.r + 0.3, d2 = dx * dx + dz * dz;
        if (d2 >= m * m || Math.abs(z.y - p.y) > 1.5 || z.st === ST.gone || z.st === ST.under || HID.has(z.st)) continue;
        const d = Math.sqrt(d2) || 0.01;
        z.x = p.x + (dx / d) * m;
        z.z = p.z + (dz / d) * m;
      }
    }
  }

  // --------------------------------------------------------------- damage --
  /** Returns true when the blow kills. part says where it lands, rip how well the weapon takes limbs off. */
  damage(z, n, by, how, head = false, dir = null, part = head ? 1 : 0, rip = 1) {
    if (z.hp <= 0) return false;
    if (z.twin) { this.soaked = true; if (z.st !== ST.gone && z.twin.hp > 0) this.damage(z.twin, n * 0.6, by, how, false, dir); this.soaked = true; return false; } // what hurts one of them hurts both
    const boss = z.lap !== undefined, K = R.ZOMBIES[z.kind], p = by ? this.players.get(by) : null;
    this.soaked = false;
    if (z.st === ST.under) { // only a blast reaches what is under the ground
      if (how !== 'blast') return false;
      go(z, ST.stagger, 1.3);
    }
    if (!boss) {
      z.hurtAt = this.t;
      if (this.weak && this.phase === 'night') n *= 1 + this.weak;
      if (z.mask) unmask(this, z, p);
      if (z.guard && !z.awake) this.rouse(z, 9);
      if (z.st === ST.frozen && how !== 'blast' && how !== 'fire') n *= 0.4; // like shooting at stone
      if (p && how === 'gun' && !(z.sure > this.t)) { z.think = 0; if (!(this.t - p.eyeT < 2)) rumour(this, p, 5); } // it knows roughly where that came from
      if (K.own) {
        n = struck(this, z, n, by, how, head, dir, part);
        if (n < 0) { this.soaked = true; return false; }
      }
      if (p?.boon.strong && (how === 'gun' || how === 'melee')) n *= 1.15;
      if (z.shield > 0 && dir && part < 4 && how !== 'spikes' && how !== 'burst' && z.st !== ST.stagger && z.st !== ST.down) {
        const l = hyp(...dir) || 1;
        if (-(dir[0] * Math.sin(z.yaw) + dir[1] * Math.cos(z.yaw)) / l > 0.32) { // straight into the steel
          z.shield -= n * (how === 'blast' ? 1.5 : 1);
          this.soaked = true;
          if (z.shield <= 0) {
            z.shield = 0;
            this.emit({ e: 'fx', k: 'shield', id: z.id, x: +z.x.toFixed(2), y: +z.y.toFixed(2), z: +z.z.toFixed(2) }, null);
            stun(this, z, 1.3);
            return false;
          }
          if (how !== 'blast') return false;
          n *= 0.25;
        }
      }
      if (head && z.helm) { // the first one only rings the bell
        z.helm = 0;
        this.emit({ e: 'fx', k: 'helmet', id: z.id, x: +z.x.toFixed(2), y: +(z.y + z.h).toFixed(2), z: +z.z.toFixed(2), d: dir ? [+dir[0].toFixed(2), +dir[1].toFixed(2)] : [0, 1] }, null);
        if (n < z.max * 2.4) { n *= 0.3; head = false; part = 0; this.soaked = true; stun(this, z, 0.4); }
      }
    }
    if (boss) {
      n = bossHurt(this, z, n, head, how) * (part > 1 ? 0.8 : 1);
      if (p?.tower) { // nobody wins that fight from a roof
        n *= 0.2;
        if (!(this.t - (p.farAt ?? -99) < 12)) { p.farAt = this.t; this.no(p, 'From up here your shots hardly scratch it'); }
      }
      const life = z.life;
      n = wear(this, z, n, p ? by : 0, how, head);
      if (z.life !== life) return z.hp <= 0;
      if (n <= 0) return false;
    }
    else {
      const all = n;
      n = soak(this, z, n);
      this.soaked ||= n < all;
      if (n <= 0) return false;
      if (part) n = maim(this, z, n, part, p, dir, rip);
    }
    n = Math.min(n, z.hp);
    z.hp -= n;
    if (p) {
      p.dmg += n;
      z.by.set(by, (z.by.get(by) ?? 0) + n);
    }
    if (z.hp <= 0.01) {
      if (z.lives !== undefined) { brink(this, z); return false; } // it has to be finished
      // some of them only lie down
      if (!boss && how === 'gun' && !head && z.smart && !K.own && !z.sack && !K.rifle && !K.leads && !(z.shield > 0) && !z.feigned && !z.low && this.wave >= 5 && !K.heavy && !K.bursts && !K.hook && !K.magic && this.rnd() < 0.12) {
        z.feigned = true;
        z.hp = z.max * 0.3;
        go(z, ST.feign, 3.5 + this.rnd() * 4);
        return false;
      }
      z.hp = 0;
      this.#kill(z, by, how, head, dir);
      return true;
    }
    if (boss || how === 'spikes') return false;
    if (how !== 'fire') {
      if (z.st === ST.feign) go(z, ST.getup, 0.95);
      else if (z.st === ST.prowl || z.st === ST.doze) go(z, ST.move);
      if (z.job?.k === 'wait') { z.job = null; z.rage = this.t + 3; if (z.st === ST.sneak) go(z, ST.move); } // found
      z.held = -1;
      if (!K.heavy && n > z.max * 0.6 && !z.low && !K.floats && !K.fours) stun(this, z, 0.55, ST.down);
      else if (!K.heavy && n > z.max * 0.34) stun(this, z, 0.42);
      if (dir && n > z.max * 0.2) this.push(z, dir, K.heavy ? 1.2 : 3.2);
    }
    return false;
  }

  /** Send a body sliding. */
  push(z, dir, v) { const l = hyp(...dir) || 1; z.kick = [(dir[0] / l) * v, (dir[1] / l) * v]; }

  /** A swollen one goes off, killed or not. */
  burst(z, by = 0) {
    if (z.popped) return;
    z.popped = true;
    const { x, y, z: q } = z, B = R.BURST, f = (n) => +n.toFixed(2);
    if (z.hp > 0) this.damage(z, z.hp + (z.ward ?? 0) + 1, 0, 'burst');
    this.emit({ e: 'fx', k: 'burst', x: f(x), y: f(y), z: f(q), r: B.r }, null);
    for (const p of this.living()) this.fair(p, () => hyp(p.x - x, p.y - y, p.z - q) < B.r && this.build.clear(x, y + 1, q, p.x, p.y + 1.1, p.z), () => {
      const d = hyp(p.x - x, p.y - y, p.z - q);
      this.hurt(p, B.dmg * R.dmgScale(this.tier) * (1 - (d / B.r) * 0.6), { x, z: q, kind: 'bloater' }, 'burst');
      this.emit({ e: 'knock', v: [((p.x - x) / (d || 1)) * 6, 3, ((p.z - q) / (d || 1)) * 6] }, p.id);
    }, 0.1);
    for (const o of [...this.zs.values()]) {
      const d = hyp(o.x - x, o.y - y, o.z - q);
      if (d > B.r + o.r || o.st === ST.gone || parted(x, q, y + 1, o.y + 0.3)) continue;
      const n = B.dead * R.hpScale(this.tier) ** 0.8 * (1 - (d / (B.r + o.r)) * 0.6) * (R.ZOMBIES[o.kind]?.bursts ? 2 : 1), // one sets off the next
        dir = [o.x - x, o.z - q], who = this.players.get(by);
      if (!this.damage(o, n, by, 'blast', false, dir) && o.lap === undefined && !this.soaked) shred(this, o, n, dir, who);
    }
    this.smash(x, y + 1, q, B.r * 0.45, B.struct);
    this.pool('acid', x, q, 1.9, 4.5, 6, 0, y);
  }

  /** The end of somebody who does not die of a wound alone. */
  slay(z, by, how) { z.hp = 0; this.#kill(z, by, how, how === 'shot', null); }

  #kill(z, by, how, head, dir) {
    if (z.hold || z.fly) letGo(this, z);
    this.zs.delete(z.id);
    passed(this, z, by, how);
    const den = !!z.den;
    if (!den) this.slain++;
    if (this.phase === 'night' && z.lap === undefined && !den) { count(this, how, head); dread(this, z.x, z.z); }
    if (z.kind === 'alpha') { leaderless(this, z, stun); const k = by && this.players.get(by); if (k && this.salvage(k, 1)) this.sendInv(k); }
    if (how === 'tower' && this.tool) { this.tool.kills++; this.busyT.add(this.tool); }
    const boss = z.lap !== undefined, w = this.wave, killer = by && this.players.get(by);
    if (!boss && !den && killer) fallen(this, z, killer);
    if (this.phase === 'night' && !boss && !den) {
      if (killer) { const dx = z.x - killer.x, dz = z.z - killer.z, l = hyp(dx, dz) || 1, H = this.habit; H[0] += dx / l; H[1] += dz / l; H[2]++; }
      this.build.around(z.x - 4.5, z.z - 4.5, z.x + 4.5, z.z + 4.5, (o) => { if (R.SOFT.has(o.t) && hyp(o.cx - z.x, o.cz - z.z) < 4.2) o.toll = Math.min(40, (o.toll ?? 0) + 1); });
      if (z.kind === 'wailer' && !z.wailed && killer) this.pay(killer, 70 * R.payScale(w), 'silenced');
    }
    if (!den) this.calm = Math.max(this.calm, this.t + (boss ? 6.5 : 1.2)); // let the last body fall before the sun comes up
    this.emit({ e: 'kill', id: z.id, by: by ?? 0, how, head: head ? 1 : 0, d: dir ? [+dir[0].toFixed(2), +dir[1].toFixed(2)] : null, x: +z.x.toFixed(2), y: +z.y.toFixed(2), z: +z.z.toFixed(2) }, null);
    if (boss) {
      const B = R.BOSSES[z.kind], pay = B.pay * R.payScale(w) * (1 + z.lap * 0.5);
      this.boss = this.ring = null;
      this.bossDue = false;
      if (z.half && this.zs.delete(z.half.id)) this.emit({ e: 'kill', id: z.half.id, by: 0, how: 'fire', head: 0, d: null, x: +z.half.x.toFixed(2), y: +z.half.y.toFixed(2), z: +z.half.z.toFixed(2) }, null);
      const k = by && this.players.get(by);
      if (k) { k.kills++; if (head) k.heads++; streak(this, k); }
      for (const [i, q] of ['cash', 'med', 'cash', 'ammo'].entries()) this.#drop({ x: z.x + Math.cos(i * 1.6 + 0.4) * 1.9, y: z.y, z: z.z + Math.sin(i * 1.6 + 0.4) * 1.9 }, q);
      for (const p of this.active()) {
        this.pay(p, pay, 'boss');
        for (const g of Object.keys(p.guns)) if (R.WEAPONS[g].ammo) p.res[g] = Math.max(p.res[g] ?? 0, R.WEAPONS[g].start);
        if (p.state === 'down') this.#raise(p, false);
        this.salvage(p, 4);
        this.sendInv(p);
      }
      this.emit({ e: 'bossdead', kind: z.kind, pay: Math.round(pay) }, null);
      if (this.duel) won(this);
      numbered(this, z.kind);
      return;
    }
    const K = R.ZOMBIES[z.kind], pay = K.pay * R.payScale(w) * (z.thrall ? 0.3 : den ? 0.6 : R.OMENS[this.omen]?.pay ?? 1);
    const p = by && this.players.get(by);
    if (K.bursts && !head && !z.popped) this.after(0.1 + this.rnd() * 0.1, () => this.burst(z, by));
    if (p) {
      p.kills++;
      if (head) { p.heads++; tally(this, 'heads', p); } else if (how === 'melee') tally(this, 'blade', p);
      if (how === 'blast' || how === 'fire' || how === 'storm') tally(this, 'blast', p);
      if (how !== 'tower' && how !== 'spikes') streak(this, p);
      if (R.rank(p, 'leech') && p.state === 'alive') p.hp = Math.min(R.maxHp(p), p.hp + 3 * R.rank(p, 'leech'));
      this.pay(p, pay * (head ? 1.3 : 1) * (how === 'tower' ? 0.35 : 1), head ? 'head' : 'kill');
    }
    for (const [id, n] of z.by) {
      const q = this.players.get(id);
      if (q && id !== by && n > z.max * 0.2) this.pay(q, pay * 0.4, 'assist');
    }
    if (z.sack) this.#drop(z, 'sack', z.sack);
    else if (z.kind === 'gunner' && this.rnd() < 0.4) this.#drop(z, 'ammo');
    else if (how !== 'spikes' && this.rnd() < 0.055) this.#drop(z);
    if (z.kind === 'firebug' && !(z.lost & 2)) this.pool('blaze', z.x, z.z, 1.7, 3, 26, by, z.y);
  }

  /** Parts for a gun. */
  salvage(p, n) {
    const k = Math.min(R.PARTS_MAX, p.parts + n) - p.parts;
    if (!(k > 0)) return 0;
    p.parts += k;
    this.emit({ e: 'parts', n: k }, p.id);
    return k;
  }

  #drop(z, kind = null, s = null) {
    const r = this.rnd(), k = kind ?? (r < 0.6 ? 'ammo' : r < 0.85 ? 'cash' : 'med');
    const d = { id: 100000 + (this.dropId = (this.dropId ?? 0) + 1), k, x: +z.x.toFixed(2), y: +(z.in || z.den || z.base !== undefined ? this.build.surface(z.x, z.z, z.y + 0.1) : z.y).toFixed(2), z: +z.z.toFixed(2), until: this.t + (s ? 90 : 40), ...(s ? { s } : null) };
    if (d.y < -0.6) return;
    this.drops.set(d.id, d);
    this.emit({ e: 'drop', d }, null);
  }

  hurt(p, n, z = null, how = 'hit') {
    if (p.state !== 'alive' || p.gone || this.phase === 'dawn' || this.phase === 'over' || p.safe > this.t) return;
    if (z && p.g) {
      const k = ward(this, p, z, how);
      if (!k) { stun(this, z, z.kind === 'officer' ? 2.1 : 0.9); return; }
      if (k < 1) { n *= k; how = 'block'; }
    }
    n *= 0.8 ** R.rank(p, 'hide') * R.hitScale(this.team);
    const limb = infect(this, p, z, how), a = Math.min(p.armor, n * R.PLAYER.armorTake);
    p.armor -= a;
    p.hp -= n - a;
    p.hurtAt = this.t;
    if (z && z.lap === undefined) p.sore = (p.sore ?? 0) + n; // they notice what works
    if (p.busy && p.busy.k !== 'reload' && p.busy.k !== 'revive' && how !== 'acid') p.busy = null;
    this.emit({ e: 'hurt', id: p.id, n: Math.round(n), hp: Math.max(0, Math.round(p.hp)), ar: Math.round(p.armor), x: z ? +z.x.toFixed(1) : null, z: z ? +z.z.toFixed(1) : null, how, i: limb }, null);
    const th = R.rank(p, 'thorns');
    if (th && z?.id && z.hp > 0 && (how === 'hit' || how === 'maul' || how === 'choke')) {
      this.damage(z, 28 * th * R.hpScale(this.tier) ** 0.7, p.id, 'thorns', false, [z.x - p.x, z.z - p.z]);
      stun(this, z, 0.5);
      if (z.hp > 0 && z.lap === undefined) this.push(z, [z.x - p.x, z.z - p.z], 5);
      this.emit({ e: 'fx', k: 'thorns', x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2) }, null);
    }
    if (p.hp <= 0) this.#down(p);
  }

  #down(p) {
    if (p.winds < R.rank(p, 'wind')) { // not today
      p.winds++;
      p.hp = 50;
      p.hurtAt = this.t;
      for (const z of [...this.zs.values()]) if (z.lap === undefined && hyp(z.x - p.x, z.z - p.z) < 5 && Math.abs(z.y - p.y) < 2.6) { stun(this, z, 0.9, ST.down); this.push(z, [z.x - p.x, z.z - p.z], 7); }
      this.emit({ e: 'fx', k: 'wind', id: p.id, x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2) }, null);
      this.sendInv(p);
      return;
    }
    p.hp = 0;
    p.state = 'down';
    p.bleed = R.PLAYER.bleed;
    p.rev = 0;
    p.busy = null;
    p.downs++;
    this.emit({ e: 'down', id: p.id, bleed: p.bleed }, null);
    this.#check();
  }

  #check() {
    // over when nobody stands and nobody can get back up; whoever is on board is out of it
    if (this.living().length || this.active().some((p) => p.state === 'aboard')) return;
    if (this.active().some((p) => p.state === 'down' && p.goods.medkit > 0)) return;
    this.after(1.6, () => { if (!this.living().length && !this.active().some((p) => p.state === 'aboard' || (p.state === 'down' && p.goods.medkit > 0))) this.#over(); });
  }

  #raise(p, home) {
    p.state = 'alive';
    p.hp = Math.max(p.hp, R.PLAYER.reviveHp);
    p.bleed = 0;
    p.rev = 0;
    p.busy = null;
    if (home) this.place(p);
    this.emit({ e: 'up', id: p.id, hp: p.hp }, null);
  }

  /** Back on their feet beside a friend, wherever they fell. */
  revive(p, friend) {
    const gone = p.state === 'dead';
    this.#raise(p, false);
    if (!gone || !friend) return;
    p.x = friend.x; p.y = friend.y; p.z = friend.z;
    p.tele = true;
    this.emit({ e: 'warp', id: p.id, x: p.x, y: p.y, z: p.z, yaw: p.yaw }, null);
  }

  /** Damage every survivor for whom test(p) is true, with an optional shove. What rages outside does not reach into a tower. */
  area(test, n, z, knock = 0, up = 0, how = 'boss') {
    const at = { x: z.x, z: z.z };
    for (const p of this.living()) if (!p.tower || p.tower === z.den) this.fair(p, test, () => {
      this.hurt(p, n, z, how);
      if (knock || up) {
        const dx = p.x - at.x, dz = p.z - at.z, l = hyp(dx, dz) || 1;
        this.emit({ e: 'knock', v: [(dx / l) * knock, up, (dz / l) * knock] }, p.id);
      }
    });
  }

  /**
   * Whether a blow lands is judged at the moment its victim sees it land. Over the
   * internet that is a little later than here, so the question waits for their answer.
   * soon: seconds by which this kind of blow shows up ahead of the ordinary picture.
   */
  fair(p, test, hit, soon = 0) {
    if (p.lag < 0.06) { if (test(p)) hit(p); return; }
    p.due.push({ at: this.t - soon, by: this.t + late(p), test, hit });
  }

  /** Answers that have come in, and questions nobody answered in time. */
  #judge(p) {
    for (let i = 0; i < p.due.length;) {
      const q = p.due[i];
      if (p.view < q.at && this.t < q.by) { i++; continue; }
      p.due.splice(i, 1);
      if (p.state === 'alive' && !p.gone && q.test(p)) q.hit(p);
    }
  }

  tele(o) { this.emit({ e: 'tele', ...o }, null); }

  // ------------------------------------------------------------ structures --
  hitPiece(p, n, z) {
    if (p.hp <= 0 || p.old) return;
    p.hp -= n;
    if (p.hp > 0) { this.dirty.add(p); return; }
    this.breakPiece(p, z ? [p.cx - z.x, p.cz - z.z] : null);
  }

  /** sold: taken down by its owner, so nobody will want it back. */
  breakPiece(p, dir, sold = false) {
    this.build.remove(p);
    this.dirty.delete(p);
    const l = [p.id], miss = (o) => { this.gone.delete(o.k); this.gone.set(o.k, { t: o.t, m: o.m, L: o.L, x: o.x, z: o.z, d: o.d, r: o.r, f: o.f, ...madeOf(o) }); if (this.gone.size > 160) this.gone.delete(this.gone.keys().next().value); };
    if (!sold) miss(p);
    for (const f of this.build.fallen()) { l.push(f.id); this.dirty.delete(f); miss(f); }
    this.emit({ e: 'broke', l, d: dir ? [+dir[0].toFixed(1), +dir[1].toFixed(1)] : null }, null);
    this.navT.fill(0);
  }

  /** Hurt pieces near a point. */
  smash(x, y, z, r, n) {
    const l = [];
    n *= R.BREAK.smash;
    this.build.around(x - r - 2, z - r - 2, x + r + 2, z + r + 2, (p) => l.push(p));
    for (const p of l) {
      const d = hyp(p.cx - x, p.cz - z), v = Math.abs(p.cy + 1.2 - y);
      if (d < r + 1.2 && v < r + 1.5) this.hitPiece(p, n * (d < r * 0.6 + 0.8 ? 1 : 0.5), { x, z });
    }
  }

  #traps(dt) {
    this.tshots.length = 0;
    if (!this.build.size) return;
    for (const p of this.build.all()) {
      if (p.t === 'spikes') {
        for (const z of this.zs.values()) {
          if (Math.abs(z.x - p.cx) > 1.5 || Math.abs(z.z - p.cz) > 1.5 || Math.abs(z.y - p.cy) > 0.8 || z.st === ST.gone || z.st === ST.under) continue;
          z.slow = 0.25;
          p.hp -= dt * (z.lap !== undefined ? 70 : 13);
          this.dirty.add(p);
          this.damage(z, 17 * dt * R.hpScale(this.tier) ** 0.6, p.by, 'spikes');
        }
        if (p.hp <= 0) this.breakPiece(p, null);
      } else if (p.t === 'plot') { // feet in the beds
        if (p.crop && this.zs.size) for (const z of this.zs.values()) if (Math.abs(z.x - p.cx) < 1.3 && Math.abs(z.z - p.cz) < 1.3 && Math.abs(z.y - p.cy) < 1 && z.st !== ST.under) { this.hitPiece(p, 9 * dt, z); if (p.hp <= 0) break; }
      } else if (p.lv) work(this, p, dt);
      else if (p.t === 'aid') {
        for (const q of this.living()) {
          if (hyp(q.x - p.cx, q.z - p.cz) > 3.4 || Math.abs(q.y - p.cy) > 1.5) continue;
          q.aided = this.t + 0.3; // rot stands still here
          if (q.hp < R.maxHp(q) && this.t - q.hurtAt > 2) q.hp = Math.min(R.maxHp(q), q.hp + 6 * dt);
        }
      } else if (p.t === 'hearth') { // by the fire small wounds are forgotten
        for (const q of this.living()) if (hyp(q.x - p.cx, q.z - p.cz) < 3.6 && Math.abs(q.y - p.cy) < 1.5 && q.hp < 75 && this.t - q.hurtAt > 5) q.hp = Math.min(75, q.hp + 1.6 * dt);
      }
    }
  }

  // ----------------------------------------------------------- projectiles --
  launch(kind, o, v, by, dmg = null, prey = null) {
    const B = R.BLASTS[kind];
    const q = { id: (this.pid = (this.pid ?? 0) + 1), kind, x: o[0], y: o[1], z: o[2], vx: v[0], vy: v[1], vz: v[2], t: 0, by: B.foe ? 0 : by, src: B.foe ? by : null, dmg: dmg ?? B.dmg };
    this.projs.push(q);
    const f = (n) => +n.toFixed(2);
    this.emit({ e: 'proj', id: q.id, k: kind, o: o.map(f), v: v.map(f), by: B.foe ? 0 : by, ...(prey ? { p: prey.id } : null) }, null);
    q.prey = prey?.id ?? 0;
    return q;
  }

  /** Sorcery that follows its victim. */
  orb(kind, o, p, by, dmg) {
    const v = [p.x - o[0], p.y + 1.1 - o[1], p.z - o[2]], l = hyp(...v) || 1, V = R.BLASTS[kind].v;
    return this.launch(kind, o, v.map((n) => (n / l) * V), by, dmg, p);
  }

  #projectiles(dt) {
    for (let i = this.projs.length - 1; i >= 0; i--) {
      const q = this.projs[i], B = R.BLASTS[q.kind];
      q.t += dt;
      let done = q.t >= B.fuse, hit = null;
      const n = 2, h = dt / n, prey = q.prey && this.players.get(q.prey);
      for (let s = 0; s < n && !done; s++) {
        if (prey && prey.state === 'alive' && !prey.gone) home(q, B, h, prey.x, prey.y + 1.1, prey.z);
        const nrm = fly(q, B, h, this.build);
        if (q.y < -0.4 && q.kind !== 'grenade') done = true;
        if (B.contact) {
          if (nrm) done = true;
          else if (B.foe && !q.tame) { for (const p of this.living()) if (hyp(p.x - q.x, p.z - q.z) < 0.55 && q.y > p.y - 0.1 && q.y < p.y + 1.9) { done = true; hit = p; } }
          else for (const z of this.zs.values()) if (z.st !== ST.gone && hyp(z.x - q.x, z.z - q.z) < z.r + 0.22 && q.y > z.y && q.y < z.y + z.h) { done = true; hit = z; }
        }
      }
      if (done) {
        this.projs.splice(i, 1);
        this.#boom(q, hit);
      }
    }
  }

  #boom(q, hit) {
    const B = R.BLASTS[q.kind], f = (n) => +n.toFixed(2);
    this.emit({ e: 'boom', id: q.id, k: q.kind, x: f(q.x), y: f(q.y), z: f(q.z), r: B.r }, null);
    if (B.foe) {
      const src = q.src && q.src.hp > 0 ? q.src : { x: q.x, z: q.z };
      for (const p of q.shot ? [] : this.living()) {
        const d = () => (p === hit && p.lag < 0.06 ? 0 : hyp(p.x - q.x, p.y + 0.9 - q.y, p.z - q.z));
        this.fair(p, () => d() < B.r + 0.4, () => this.hurt(p, q.dmg * (d() < B.core + 0.4 ? 1 : 0.55), src, q.kind), 0.1);
      }
      if (B.struct) this.smash(q.x, q.y, q.z, B.r * 0.6, B.struct);
      if (B.pool) this.pool('acid', q.x, q.z, 1.5, B.pool, 7, 0, q.y);
      if (B.fire) this.pool('blaze', q.x, q.z, B.r * 0.85, B.fire, 11, 0, q.y);
      return;
    }
    if (!q.tool) noise(this, q.x, q.y, q.z, R.LOUD.boom, this.players.get(q.by));
    this.gun = q.gun ?? null;
    const who = this.players.get(q.by), bang = q.tool ? 0 : R.rank(who, 'bang'), Rb = B.r * (1 + 0.2 * bang);
    const lvl = q.kind === 'shell' ? who?.guns.launcher ?? 0 : 0, big = (1 + 0.25 * lvl) * (1 + 0.4 * bang), ws = R.hpScale(this.tier) ** (q.tool ? 0 : q.kind === 'shell' ? 0.25 : 0.7);
    this.tool = q.tool ?? null;
    for (const z of [...this.zs.values()]) {
      const d = Math.max(0, hyp(z.x - q.x, z.y + z.h * 0.45 - q.y, z.z - q.z) - z.r);
      if (d > Rb || z.st === ST.gone || parted(q.x, q.z, q.y, HANG.has(z.st) ? z.y - 0.6 : z.y + 0.3)) continue;
      const k = d < B.core ? 1 : 1 - ((d - B.core) / (Rb - B.core)) * 0.75, dir = [z.x - q.x, z.z - q.z];
      if (q.kind === 'molotov') { z.burn = Math.max(z.burn, 3.5); z.burnBy = q.by; }
      const n = q.dmg * big * ws * k * (z.lap !== undefined ? 0.75 : 1);
      if (!this.damage(z, n, q.by, q.tool ? 'tower' : 'blast', false, dir) && z.lap === undefined && !this.soaked) { shred(this, z, n, dir, who); if (n > z.max * 0.2) this.push(z, dir, 6 * k); }
    }
    this.tool = this.gun = null;
    if (B.burn) this.pool('fire', q.x, q.z, Rb, B.burn, B.dps * (1 + 0.4 * bang), q.by, q.y);
  }

  /** from: the height it falls from. In an old building that says on which floor it lies. */
  pool(kind, x, z, r, len, dps, by = 0, from = null) {
    const y = this.build.surface(x, z, from !== null && siteAt(x, z) ? from - 0.3 : groundY(x, z) + 0.6);
    const q = { id: (this.pid = (this.pid ?? 0) + 1), kind, x: +x.toFixed(2), y: +y.toFixed(2), z: +z.toFixed(2), r, until: this.t + len, dps, by, nx: 0 };
    this.pools.push(q);
    this.emit({ e: 'pool', id: q.id, k: kind, x: q.x, y: q.y, z: q.z, r, len }, null);
  }

  #pools(dt) {
    for (let i = this.pools.length - 1; i >= 0; i--) {
      const q = this.pools[i];
      if (this.t > q.until) { this.pools.splice(i, 1); continue; }
      q.nx -= dt;
      if (q.nx > 0) continue;
      q.nx = 0.25;
      if (q.kind === 'blaze') { // fire they brought themselves: it takes timber, crops and anybody in it
        for (const p of this.living()) if (hyp(p.x - q.x, p.z - q.z) < q.r + 0.2 && Math.abs(p.y - q.y) < 1.1) this.hurt(p, q.dps * 0.25 * R.dmgScale(this.tier), null, 'burn');
        const l = [];
        this.build.around(q.x - 3, q.z - 3, q.x + 3, q.z + 3, (p) => { if ((p.m === 'wood' || p.t === 'plot') && hyp(p.cx - q.x, p.cz - q.z) < q.r + 1.3 && Math.abs(p.cy - q.y) < 2) l.push(p); });
        for (const p of l) this.hitPiece(p, (p.t === 'plot' ? 9 : 16 * R.BREAK.fire) * (0.6 + 0.4 * R.dmgScale(this.tier)), null);
        if (q.by) for (const z of [...this.zs.values()]) if (hyp(z.x - q.x, z.z - q.z) < q.r + z.r && Math.abs(z.y - q.y) < 1.6 && z.kind !== 'firebug' && z.st !== ST.under) { z.burn = Math.max(z.burn, 1.2); z.burnBy = q.by; }
      } else if (q.kind === 'fire') {
        for (const z of [...this.zs.values()]) if (hyp(z.x - q.x, z.z - q.z) < q.r + z.r && Math.abs(z.y - q.y) < 1.4 && z.st !== ST.gone) {
          z.burn = Math.max(z.burn, 1.6);
          z.burnBy = q.by;
          this.damage(z, q.dps * 0.25 * R.hpScale(this.tier) ** 0.6, q.by, 'fire');
        }
      } else for (const p of this.living()) if (hyp(p.x - q.x, p.z - q.z) < q.r + 0.2 && Math.abs(p.y - q.y) < 0.9) this.hurt(p, q.dps * 0.25, null, 'acid');
    }
  }

  // ------------------------------------------------------------ survivors --
  #players(dt) {
    for (const p of this.players.values()) {
      if (p.gone) { p.due.length = 0; continue; }
      if (p.due.length) this.#judge(p);
      if (p.state === 'down') {
        let help = null;
        for (const q of this.living()) if (q.busy?.k === 'revive' && q.busy.id === p.id && hyp(q.x - p.x, q.z - p.z) < 2.6 && Math.abs(q.y - p.y) < 1.4) help = q;
        if (help) {
          p.rev += dt / R.PLAYER.revive;
          if (p.rev >= 1) {
            this.#raise(p, false);
            help.busy = null;
            this.pay(help, 60, 'revive');
          }
        } else if (p.busy?.k === 'self') {
          p.rev += dt / R.PLAYER.selfHeal;
          if (p.rev >= 1) { p.goods.medkit--; this.#raise(p, false); this.sendInv(p); }
        } else {
          p.rev = Math.max(0, p.rev - dt);
          p.bleed -= dt;
          if (p.bleed <= 0) {
            p.state = 'dead';
            this.emit({ e: 'died', id: p.id }, null);
            this.#check();
          }
        }
        continue;
      }
      if (p.state !== 'alive') continue;
      rested(p, dt);
      if (p.busy?.k === 'finish') { if (this.t < p.busy.at) continue; p.busy = null; }
      if (p.busy?.k === 'heal' && this.t >= p.busy.at) {
        p.busy = null;
        p.goods.medkit--;
        p.hp = Math.min(R.maxHp(p), p.hp + R.PLAYER.medHeal);
        this.sendInv(p);
      }
      if (p.busy?.k === 'cure' && this.t >= p.busy.at) {
        p.busy = null;
        p.goods.serum--;
        p.rot = p.rot.map((v) => (v >= 100 ? 100 : 0));
        this.emit({ e: 'cured', id: p.id }, null);
        this.sendInv(p);
      }
      fester(this, p, dt);
      needs(this, p, dt);
      busy(this, p);
      if (p.busy?.k === 'reload' && this.t >= p.busy.at) this.#loaded(p, p.busy.w);
      const calm = this.t - p.hurtAt;
      if (p.hp < 100 && p.food > 0 && p.water > 0) { // nothing heals on an empty stomach
        const fire = hyp(p.x - FIRE.x, p.z - FIRE.z) < 5.5 && p.y < CAMP_Y + 2;
        if (calm > 3 && fire) p.hp = Math.min(100, p.hp + 4 * dt);
        else if (calm > 6 && p.hp < 50) p.hp = Math.min(50, p.hp + 2.5 * dt);
      }
      for (const d of this.drops.values()) {
        const box = d.k === 'crate';
        if (d.at > this.t || hyp(d.x - p.x, d.z - p.z) > (box ? 2.2 : 1.5) || Math.abs(d.y - p.y) > 1.6) continue;
        this.drops.delete(d.id);
        this.emit({ e: 'pick', id: d.id, by: p.id, k: d.k }, null);
        if (box) unpack(this, p);
        else if (d.k === 'cash') this.pay(p, 60 * R.payScale(this.wave), 'found');
        else if (d.k === 'med') p.goods.medkit = Math.min(R.GOODS.medkit.max, p.goods.medkit + 1);
        else if (d.k === 'sack') { for (const [k, n] of Object.entries(d.s)) bagAdd(p, k, n); this.emit({ e: 'got', k: Object.keys(d.s)[0], n: Object.values(d.s)[0], why: 'back' }, p.id); }
        else {
          this.refill(p, 0.5);
          if (Object.keys(p.guns).length === 1) p.goods.grenade = Math.min(R.GOODS.grenade.max, p.goods.grenade + 1);
        }
        this.sendInv(p);
      }
    }
    for (const d of this.drops.values()) if (this.t > d.until) { this.drops.delete(d.id); this.emit({ e: 'pick', id: d.id, by: 0 }, null); }
  }

  /** Spare rounds for everything they carry. */
  refill(p, share) { for (const g of Object.keys(p.guns)) if (R.WEAPONS[g].ammo) p.res[g] = (p.res[g] ?? 0) + Math.ceil(R.WEAPONS[g].ammo * share); }

  /** Put a gun they can still hold into the working hand. */
  armed(p) {
    if (!R.lame(p.rot).arms || R.oneHanded(p.cur)) return;
    p.cur = p.guns.revolver !== undefined ? 'revolver' : 'pistol';
    if (p.busy?.k === 'reload') p.busy = null;
  }

  #loaded(p, w) {
    p.busy = null;
    const W = R.WEAPONS[w], full = R.magOf(p, w), need = Math.max(0, full - (p.mag[w] ?? 0));
    if (W.start === Infinity) p.mag[w] = full;
    else {
      const n = Math.min(need, p.res[w] ?? 0);
      p.mag[w] = (p.mag[w] ?? 0) + n;
      p.res[w] -= n;
    }
    this.sendInv(p);
  }

  /** One message from a client. */
  input(id, m) {
    const p = this.players.get(id);
    if (!p || !m) return;
    p.seen = this.t;
    useFelled(this.felled);
    // names from the network only ever mean things in our own tables
    if (m.w !== undefined && !own(R.WEAPONS, m.w)) return;
    if (m.t === 'buy' && m.id !== undefined && !own(R.WEAPONS, m.id) && !own(R.GOODS, m.id) && !own(R.MATERIALS, m.id) && !own(R.CROPS, m.id) && !own(R.LARDER, m.id)) return;
    if (m.t === 'build' && !(m.p && own(R.PIECES, m.p.t) && (m.p.m === undefined || own(R.MATERIALS, m.p.m)))) return;
    if (m.t === 'paint') return this.#paint(p, m);
    switch (m.t) {
      case 'move': return this.#move(p, m);
      case 'fire': return this.#fire(p, m);
      case 'melee': return this.#melee(p, m);
      case 'reload': {
        const W = R.WEAPONS[p.cur];
        if (p.state !== 'alive' || p.busy?.k === 'reload' || (p.mag[p.cur] ?? 0) >= R.magOf(p, p.cur) || (W.start !== Infinity && !(p.res[p.cur] > 0))) return;
        p.busy = { k: 'reload', w: p.cur, at: this.t + R.reloadTime(p.cur, p) - 0.12 };
        return;
      }
      case 'swap':
        if (p.guns[m.w] === undefined || (R.lame(p.rot).arms && !R.oneHanded(m.w))) return;
        p.cur = m.w;
        if (p.busy?.k === 'reload') p.busy = null;
        return;
      case 'throw': {
        if (p.state !== 'alive' || !(p.goods[m.k] > 0) || (m.k !== 'grenade' && m.k !== 'molotov') || !ok3(m.o) || !ok3(m.v)) return;
        if (hyp(m.o[0] - p.x, m.o[1] - p.y - 1.4, m.o[2] - p.z) > 3 || hyp(...m.v) > R.BLASTS[m.k].v * 1.5) return;
        p.goods[m.k]--;
        this.launch(m.k, m.o, m.v, p.id);
        this.sendInv(p);
        return;
      }
      case 'heal':
        if (p.state === 'alive' && p.goods.medkit > 0 && p.hp < R.maxHp(p) - 1 && !p.busy) p.busy = { k: 'heal', at: this.t + 1.5 };
        else if (p.state === 'down' && p.goods.medkit > 0 && !p.busy) p.busy = { k: 'self' };
        return;
      case 'cure':
        if (p.state === 'alive' && p.goods.serum > 0 && !p.busy && p.rot.some((v) => v > 0 && v < 100)) p.busy = { k: 'cure', at: this.t + R.ROT.cure };
        return;
      case 'guard': return guard(this, p, m);
      case 'dodge': return dodge(this, p, m);
      case 'finish': return finish(this, p);
      case 'use': return use(this, p, m);
      case 'perk': return pick(this, p, m.k);
      case 'fight': // struggle on the chain, at a human pace
        if (p.held && this.t - (p.tugAt ?? -9) > 0.09) { p.tugAt = this.t; p.fight++; }
        return;
      case 'help': // hold to revive
        if (p.state !== 'alive') return;
        if (m.id) p.busy = { k: 'revive', id: m.id };
        else if (p.busy?.k === 'revive') p.busy = null;
        return;
      case 'build': return this.#place(p, m.p);
      case 'fix': return this.#fix(p, m);
      case 'buy': return this.#buy(p, m);
      case 'ready':
        if (this.phase !== 'day' && this.phase !== 'lobby') return;
        p.ready = !!m.v;
        this.emit({ e: 'ready', id: p.id, v: p.ready, n: this.active().filter((q) => q.ready).length, of: this.active().length }, null);
        return;
      case 'ping':
        if (!ok3(m.p)) return;
        this.emit({ e: 'ping', id: p.id, p: m.p.map((n) => +n.toFixed(1)) }, null);
        return;
      case 'dress':
        if (!(p.dressed > this.t - 0.5)) { p.dressed = this.t; this.dress(p, goodLook(m.look), goodCoat(m.coat)); }
        return;
      case 'say':
        if (Number.isInteger(m.i) && SAY[m.i] && !(p.said > this.t - 1.2)) { p.said = this.t; this.emit({ e: 'say', id: p.id, i: m.i }, null); }
        return;
      case 'retry':
        if (this.phase !== 'over') return;
        this.restore(m.fresh ? null : this.saved);
        return;
      default:
    }
  }

  #move(p, m) {
    if (p.state === 'dead' || p.state === 'aboard' || !Number.isFinite(m.x + m.y + m.z + m.yaw + m.pitch)) return;
    // over a network steps arrive in bunches: the time their sender saw spaces them properly
    const now = this.t, seen = m.v > 0 && m.v <= now + 0.1 && m.v > now - 3 ? m.v : 0;
    const dt = seen && p.view ? clamp(seen - p.view, 0.03, 0.5) : Math.max(0.03, now - (p.moveAt ?? now - 0.1));
    p.moveAt = now;
    p.lag = seen ? p.lag + (now - seen - p.lag) * (p.lag ? 0.1 : 1) : 0;
    p.view = seen ? Math.max(p.view, seen) : 0;
    if (p.tele) {
      if (hyp(m.x - p.x, m.z - p.z) > 3) return; // still catching up with a warp
      p.tele = false;
    }
    const d = hyp(m.x - p.x, m.z - p.z);
    p.slack = Math.min(5, (p.slack ?? 3) + dt * 12);
    if (d > p.slack || Math.abs(m.x) > HALF || Math.abs(m.z) > HALF) {
      this.emit({ e: 'warp', id: p.id, x: p.x, y: p.y, z: p.z, yaw: p.yaw }, p.id);
      p.tele = true;
      return;
    }
    p.slack -= d;
    // the quickest way here in a few seconds is the line itself, the rest is its moods: without them the step would have come at stepAt
    p.still = d < 0.005;
    if (seen) {
      const W = (p.way ??= []);
      W.push(now - seen);
      if (W.length > 60) W.shift();
      const best = Math.min(...W);
      p.road = p.road === undefined ? best : p.road + (best - p.road) * (best < p.road ? 0.3 : 0.05);
      p.stepAt = Math.min(now, seen + p.road);
    } else p.stepAt = 0;
    p.vx = (m.x - p.x) / dt;
    p.vz = (m.z - p.z) / dt;
    const sp = hyp(p.vx, p.vz);
    if (sp > 7) { p.vx *= 7 / sp; p.vz *= 7 / sp; }
    p.x = m.x;
    p.z = m.z;
    p.y = clamp(m.y, groundY(m.x, m.z) - 0.3, siteNear(m.x, m.z) ? 60 : 24);
    p.yaw = wrap(m.yaw);
    p.pitch = clamp(m.pitch, -1.5, 1.5);
    p.fl = m.f | 0;
    if (p.due.length) this.#judge(p);
  }

  #fire(p, m) {
    const w = m.w, W = R.WEAPONS[w];
    if (!W || p.state !== 'alive' || p.guns[w] === undefined || this.phase === 'over' || (R.lame(p.rot).arms && !R.oneHanded(w))) return;
    if (p.cur !== w) p.cur = w;
    if (!(p.mag[w] > 0)) { // the client believes it has rounds: put it right
      if (this.t - (p.fixAt ?? -9) > 0.5) { p.fixAt = this.t; this.sendInv(p); }
      return;
    }
    const gap = 60 / W.rpm;
    if (p.fireAt - this.t > gap * 1.5 + 0.1) return; // faster than the weapon can cycle
    p.fireAt = Math.max(p.fireAt, this.t - gap) + gap * 0.92;
    p.mag[w]--;
    if (p.busy?.k === 'reload') p.busy = null;
    if (!ok3(m.o) || !ok3(m.d) || hyp(m.o[0] - p.x, m.o[1] - p.y - 1.4, m.o[2] - p.z) > 3.4) return;
    const l = hyp(...m.d) || 1, d = m.d.map((n) => n / l);
    const to = ok3(m.e) ? m.e : [m.o[0] + d[0] * 40, m.o[1] + d[1] * 40, m.o[2] + d[2] * 40];
    this.emit({ e: 'shot', id: p.id, w, to: to.map((n) => +n.toFixed(1)) }, null);
    const hush = R.fitted(p, w, 'hush');
    if (!hush) p.flash = this.t;
    noise(this, p.x, p.y, p.z, W.loud * (hush ? R.HUSHED : 1), p);
    if (W.projectile) {
      const B = R.BLASTS[W.projectile];
      this.launch(W.projectile, m.o, d.map((n) => n * B.v), p.id).gun = w;
      return;
    }
    if (m.s !== undefined) this.#swat(p, m.s | 0, m.o, d);
    // one that goes past somebody quick is a warning to him
    const struck = new Set(Array.isArray(m.h) ? m.h.slice(0, 8).map((h) => h[0]) : []);
    if (!W.flame && !W.bolt) for (const z of this.zs.values()) {
      if (z.lap !== undefined || struck.has(z.id) || this.t < (z.dashAt ?? 0)) continue;
      const ux = z.x - m.o[0], uz = z.z - m.o[2], a = ux * d[0] + uz * d[2];
      if (a < 2.5 || a > 32 || Math.abs(ux * d[2] - uz * d[0]) > 1.25 || !z.awake) continue;
      if (this.rnd() < nimble(this, z, R.ZOMBIES[z.kind]) * 0.6) evade(this, z, p); else z.dashAt = this.t + 0.4;
    }
    if (!Array.isArray(m.h)) return;
    this.gun = w;
    let left = W.pellets ?? (W.flame ? 7 : W.pierce ?? 1), i = 0;
    const lvl = p.guns[w], out = [];
    for (const h of m.h.slice(0, 8)) {
      const z = this.zs.get(h[0]);
      const n = W.pellets ? clamp(h[2] | 0, 1, Math.max(1, left)) : 1;
      if (!z || left <= 0 || z.st === ST.gone) continue;
      left -= n;
      const dist = hyp(z.x - m.o[0], z.y + z.h * 0.5 - m.o[1], z.z - m.o[2]);
      if (dist > W.range * 1.15) continue;
      const c = W.pellets || W.flame ? 0.28 : 0;
      const ux = z.x - m.o[0], uy = z.y + z.h * 0.5 - m.o[1], uz = z.z - m.o[2], a = ux * d[0] + uy * d[1] + uz * d[2];
      if (a < -0.6 || hyp(ux - d[0] * a, uy - d[1] * a, uz - d[2] * a) > z.r + z.h * 0.5 + 1.3 + dist * c) continue;
      const part = clamp(h[1] | 0, 0, 5), head = part === 1;
      let dmg = R.gunDamage(w, lvl) * R.falloff(w, dist) * (head ? W.head : 1) * n;
      if (!W.pellets && !W.flame) dmg *= 0.75 ** i++;
      const hp0 = z.hp, lost = z.lost, dir = [d[0], d[2]];
      const dead = this.damage(z, dmg, p.id, W.flame ? 'fire' : 'gun', head, dir, part, W.limb), soaked = this.soaked;
      if (W.flame && !dead) { z.burn = Math.max(z.burn, 2.4); z.burnBy = p.id; if (z.lap === undefined && !R.ZOMBIES[z.kind].heavy) z.slow = Math.max(z.slow, 0.4); }
      if (W.arc) leap(this, z, p, W.arc, dmg * 0.6, 7);
      if (!dead && !soaked && z.lap === undefined) {
        if (W.stagger && !R.ZOMBIES[z.kind].heavy && dmg > z.max * 0.12 && z.st !== ST.down) stun(this, z, 0.5);
        if (R.rank(p, 'frost')) z.slow = Math.max(z.slow, 0.6 * R.rank(p, 'frost'));
      }
      if (!dead && !soaked && this.rnd() < 0.1 * R.rank(p, 'ember')) { z.burn = Math.max(z.burn, 3); z.burnBy = p.id; }
      if (head && !soaked && R.rank(p, 'storm')) chain(this, z, p);
      out.push([h[0], Math.round(hp0 - z.hp), head ? 1 : 0, dead ? 1 : 0, soaked ? 1 : z.lost !== lost ? 2 : 0]);
    }
    this.gun = null;
    if (out.length) this.emit({ e: 'hits', l: out }, p.id);
  }

  /** Sorcery can be shot out of the air. */
  #swat(p, id, o, d) {
    const q = this.projs.find((b) => b.id === id);
    if (!q || !q.prey) return;
    const ux = q.x - o[0], uy = q.y - o[1], uz = q.z - o[2], a = ux * d[0] + uy * d[1] + uz * d[2];
    if (a < 0 || hyp(ux - d[0] * a, uy - d[1] * a, uz - d[2] * a) > 1.6) return;
    this.projs.splice(this.projs.indexOf(q), 1);
    q.shot = true;
    this.#boom(q, null);
    this.pay(p, 4 * R.payScale(this.wave), 'swat');
  }

  #melee(p, m) {
    if (p.state !== 'alive' || this.t < p.meleeAt) return;
    p.meleeAt = this.t + R.MELEE.time * 0.85;
    if (R.lame(p.rot).arms > 1) return;
    if (p.busy?.k !== 'revive') p.busy = null;
    if (p.held) p.fight += 2;
    if (p.clung) p.shake++;
    this.emit({ e: 'swing', id: p.id }, null);
    const out = [], axe = p.goods.axe ? 1.35 : 1;
    let quiet = false;
    const fx = Math.sin(m.yaw ?? p.yaw), fz = Math.cos(m.yaw ?? p.yaw);
    for (const z of [...this.zs.values()]) {
      const dx = z.x - p.x, dz = z.z - p.z, d = hyp(dx, dz);
      if (d > R.MELEE.range + z.r || Math.abs(z.y - p.y) > 1.6 || z.st === ST.gone || z.rideOn === p.id || (d > 0.7 && (dx * fx + dz * fz) / d < R.MELEE.arc)) continue;
      if (!this.build.clear(p.x, p.y + 1.2, p.z, z.x, z.y + 1.2, z.z)) continue;
      // a blade swung at the shoulders finds an arm now and then
      const arm = z.lap === undefined && !z.low && this.rnd() < 0.35 ? 2 + ((this.rnd() * 2) | 0) : 0, lost = z.lost, dir = [dx, dz];
      // whoever does not know that you are there does not find out any more
      const blind = z.lap === undefined && !R.ZOMBIES[z.kind].heavy && z.st !== ST.frozen && (z.guard && !z.awake ? true : !this.known && !(z.sure > this.t) && Math.abs(wrap(Math.atan2(-dx, -dz) - z.yaw)) > 1.4);
      const hp0 = z.hp, dead = this.damage(z, R.MELEE.dmg * axe * R.hpScale(this.tier) ** (blind ? 1 : 0.55) * (blind ? 5 : 1), p.id, 'melee', false, dir, blind ? 0 : arm, 2), soaked = this.soaked;
      if (blind && dead) { quiet = true; this.emit({ e: 'fx', k: 'stab', x: +z.x.toFixed(2), y: +(z.y + 1.2).toFixed(2), z: +z.z.toFixed(2), id: p.id }, null); }
      if (!dead && !soaked && z.lap === undefined && !R.ZOMBIES[z.kind].heavy) this.push(z, dir, 4);
      out.push([z.id, Math.round(hp0 - z.hp), 0, dead ? 1 : 0, soaked ? 1 : z.lost !== lost ? 2 : 0]);
      if (out.length >= 3) break;
    }
    if (out.length) { this.emit({ e: 'hits', l: out, m: 1 }, p.id); if (!quiet) noise(this, p.x, p.y, p.z, R.LOUD.blade, p); } else if (poke(this, p, fx, fz)) noise(this, p.x, p.y, p.z, R.LOUD.chop, p); else if (gather(this, p, fx, fz)) noise(this, p.x, p.y, p.z, R.LOUD.chop, p);
  }

  no(p, s) { this.emit({ e: 'no', s }, p.id); }

  #afford(p, c) {
    for (const k of R.MATS) if ((c[k] ?? 0) > this.stock[k]) return `Not enough ${R.MATERIALS[k].name.toLowerCase()}`;
    if ((c.cash ?? 0) > p.money) return 'Not enough money';
    return '';
  }

  #charge(p, c, sign = 1) {
    for (const k of R.MATS) if (c[k]) this.stock[k] = Math.max(0, Math.round(this.stock[k] - c[k] * sign));
    if (c.cash) p.money -= Math.round(c.cash * sign);
    this.shareStock();
    this.sendInv(p);
  }

  #place(p, q) {
    if (p.state !== 'alive' || !q || !R.PIECES[q.t] || this.phase === 'over' || this.phase === 'lobby') return;
    const P = R.PIECES[q.t], n = { t: q.t, m: P.fixed ? 'wood' : R.MATERIALS[q.m] ? q.m : 'wood', L: q.L | 0, x: q.x | 0, z: q.z | 0, d: q.d ? 1 : 0, r: (q.r | 0) & (P.slot === 'D' ? 7 : 3), f: q.f ? 1 : 0 };
    if (P.dye && q.c && goodPaint(n.t, q.c)) n.c = q.c; // cloth comes in the colour they asked for
    if (P.many) {
      n.v = Number.isInteger(q.v) && q.v >= 0 && q.v < variants(n.t) ? q.v : 0;
      if (n.t === 'trophy' && n.v >= beaten(this.wave)) return this.no(p, 'Beat this boss first');
    }
    const why = this.build.why(n.t, n.L, n.x, n.z, n.d, n.f, n.r), at = mid(n);
    if (why) return this.no(p, why);
    if (hyp(at[0] - p.x, at[1] - p.z) > 16) return this.no(p, 'Too far away');
    const c = R.pieceCost(n.t, n.m, this.build.count(P.tower ? null : n.t)), a = this.#afford(p, c);
    if (a) return this.no(p, a);
    this.#charge(p, c);
    this.#set(p, n);
    noise(this, p.x, p.y, p.z, R.LOUD.hammer, p);
  }

  /** Put a piece where nothing stands in its way. */
  #set(p, n, again = 0) {
    const P = R.PIECES[n.t];
    n.by = p.id;
    p.built++;
    n.max = n.hp = this.#tough(p, n.t, n.m);
    n.b = this.build.base(n.t, n.L, n.x, n.z, n.d);
    const o = this.build.add(fresh(n));
    this.gone.delete(o.k);
    // whatever grows there has to go
    if (n.L === 0 && P.slot !== 'H') for (const i of treesNear(o.cx, o.cz, P.slot === 'E' ? 0.9 : P.slot === 'D' || P.slot === 'V' ? 0.8 : 1.75)) if (P.slot !== 'E' || Math.abs(n.d ? buildWorld().trees[i].x - o.cx : buildWorld().trees[i].z - o.cz) < 0.75) fell(this, i, [this.rnd() - 0.5, this.rnd() - 0.5], p);
    this.navT.fill(0);
    this.emit({ e: 'built', p: slim(o), by: p.id, ...(again ? { re: again } : null) }, null);
  }

  /** What it takes to make a battered piece whole. */
  #mending(o) {
    const c = R.pieceCost(o.t, o.m), lost = 1 - o.hp / o.max;
    return Object.fromEntries(R.MATS.filter((k) => c[k]).map((k) => [k, Math.max(1, Math.round(c[k] * lost * 0.6))]));
  }

  /**
   * One word for everything the night has battered or torn down within reach, as far as the
   * timber goes. asking: only say what it would take.
   */
  #mendAll(p, asking) {
    if (p.state !== 'alive' || this.phase === 'over' || this.phase === 'lobby') return;
    const have = { ...this.stock, cash: p.money }, need = Object.fromEntries([...R.MATS, 'cash'].map((k) => [k, 0])), near = (x, z) => hyp(x - p.x, z - p.z) < 70;
    const can = (c) => Object.keys(need).every((k) => (c[k] ?? 0) <= have[k] - need[k]), take = (c) => { for (const k in need) need[k] += c[k] ?? 0; };
    const hurt = [...this.build.all()].filter((o) => o.hp < o.max * 0.995 && near(o.cx, o.cz)).sort((a, b) => a.hp / a.max - b.hp / b.max);
    const back = [...this.gone].filter(([, q]) => near(...mid(q))), slot = (q) => q.L * 8 + RANK[R.PIECES[q.t].slot];
    const price = (q) => Object.fromEntries(Object.entries(R.pieceCost(q.t, q.m, this.build.standing(q.t))).map(([k, n]) => [k, Math.ceil(n * 0.6)]));
    if (asking) {
      for (const o of hurt) take(this.#mending(o));
      for (const [, q] of back) take(price(q));
      return this.emit({ e: 'mend', q: 1, n: hurt.length, m: back.length, c: need }, p.id);
    }
    const l = [];
    let left = 0, m = 0;
    for (const o of hurt) {
      const c = this.#mending(o);
      if (!can(c)) { left++; continue; }
      take(c);
      o.hp = o.max;
      this.dirty.delete(o);
      l.push([o.id, o.hp]);
    }
    back.sort(([, a], [, b]) => slot(a) - slot(b));
    for (let pass = 0, again = true; pass < 4 && again; pass++) { // some need others to stand on
      again = false;
      for (const [k, q] of back) {
        if (!this.gone.has(k)) continue;
        const why = this.build.why(q.t, q.L, q.x, q.z, q.d, q.f, q.r), c = price(q);
        if (why === 'Something is already here') { this.gone.delete(k); continue; }
        if (why || !can(c)) continue;
        take(c);
        this.#set(p, { ...q }, 1 + m++);
        again = true;
      }
    }
    left += back.filter(([k]) => this.gone.has(k)).length;
    if (!l.length && !m) return this.no(p, left ? 'Not enough material' : 'Nothing needs repair');
    this.#charge(p, need);
    if (l.length) this.emit({ e: 'php', l, fix: 1 }, null);
    this.emit({ e: 'mend', n: l.length, m, left, c: need }, p.id);
    noise(this, p.x, p.y, p.z, R.LOUD.hammer, p);
  }

  #tough(p, t, m, lv = 1) { return Math.round(R.pieceHp(t, m, lv) * (1 + 0.4 * R.rank(p, 'mason'))); }

  #fix(p, m) {
    if (m.k === 'all') return this.#mendAll(p, !!m.v);
    const o = this.build.byId.get(m.id);
    if (!o || p.state !== 'alive' || hyp(o.cx - p.x, o.cz - p.z) > 16) return;
    const P = R.PIECES[o.t], c = R.pieceCost(o.t, o.m);
    if (m.k === 'feed') {
      // one word loads this machine, or with v every machine that is short
      const l = m.v ? [...this.build.all()].filter((q) => q.lv && q.am < 97) : o.lv && o.am < 97 ? [o] : [];
      if (!l.length) return this.no(p, 'Fully loaded');
      let n = 0;
      for (const q of l.sort((a, b) => a.am - b.am)) {
        const k = R.feedCost(q);
        if (this.#afford(p, k)) break;
        this.#charge(p, k);
        q.am = 100;
        n++;
        this.busyT.add(q);
      }
      if (!n) return this.no(p, 'Not enough scrap steel');
      this.busyN = 0;
    } else if (m.k === 'aim') {
      if (!o.lv) return;
      o.aim = Number.isInteger(m.v) && R.AIMS[m.v] ? m.v : (o.aim + 1) % R.AIMS.length;
      o.at = o.look = 0;
      this.emit({ e: 'taim', id: o.id, v: o.aim }, null);
    } else if (m.k === 'sell') {
      const f = 0.6 * (o.lv ? 0.5 + 0.5 * (o.hp / o.max) : o.hp / o.max), c = o.lv ? worth(o) : R.pieceCost(o.t, o.m), back = Object.fromEntries(Object.entries(c).map(([k, v]) => [k, Math.floor(v * f)]));
      if (o.store) for (const [k, n] of Object.entries(o.store)) { if (R.isItem(k)) bagAdd(p, k, n); else p.goods[k] = Math.min(R.GOODS[k].max, p.goods[k] + n); }
      this.#charge(p, back, -1);
      this.breakPiece(o, null, true);
    } else if (m.k === 'fix') {
      const lost = 1 - o.hp / o.max;
      if (lost < 0.01) return;
      const need = this.#mending(o), a = this.#afford(p, need);
      if (a) return this.no(p, a);
      this.#charge(p, need);
      o.hp = o.max;
      this.emit({ e: 'php', l: [[o.id, o.hp]], fix: 1 }, null);
    } else if (m.k === 'up' && o.lv) {
      if (o.lv >= R.TOWER_LEVELS) return this.no(p, 'As strong as it gets');
      const k = R.towerPrice(o.t, o.lv + 1), a = this.#afford(p, k);
      if (a) return this.no(p, a);
      this.#charge(p, k);
      o.lv++;
      o.max = o.hp = this.#tough(p, o.t, o.m, o.lv);
      o.look = 0;
      this.build.ver++;
      this.emit({ e: 'built', p: slim(o), by: p.id, up: 1 }, null);
    } else if (m.k === 'next') { // another picture in the frame, another head on the wall
      if (!P.many) return;
      const n = o.t === 'trophy' ? Math.max(1, beaten(this.wave)) : variants(o.t);
      o.v = ((o.v ?? 0) + 1) % n;
      this.emit({ e: 'paint', id: o.id, v: o.v, by: p.id }, null);
    } else if (m.k === 'up') {
      if (P.fixed) return;
      const to = R.MATS[R.MATS.indexOf(o.m) + 1];
      if (!to) return this.no(p, 'Already the strongest');
      const k = R.pieceCost(o.t, to), a = this.#afford(p, k);
      if (a) return this.no(p, a);
      this.#charge(p, k);
      o.m = to;
      o.max = o.hp = this.#tough(p, o.t, to);
      this.build.ver++;
      if (P.slot === 'E') this.build.dress(o);
      this.emit({ e: 'built', p: slim(o), by: p.id, up: 1 }, null);
    }
  }

  /** A brush for one side of one piece. s: 0 its front, 1 its back. */
  #paint(p, m) {
    const o = this.build.byId.get(m.id), c = m.c;
    if (!o || p.state !== 'alive' || this.phase === 'over' || hyp(o.cx - p.x, o.cz - p.z) > 16 || !goodPaint(o.t, c)) return;
    const k = twoFaced(o.t) && m.s ? 'c2' : 'c', cost = paintCost(c);
    if ((o[k] ?? 0) === c) return;
    if (p.money < cost) return this.no(p, 'Not enough money');
    o[k] = c;
    if (cost) { p.money -= cost; this.sendInv(p); }
    this.emit({ e: 'paint', id: o.id, c: o.c ?? 0, c2: o.c2 ?? 0, by: p.id }, null);
  }

  #buy(p, m) {
    if (p.state !== 'alive' || this.phase === 'over') return;
    const at = m.k === 'mat' || m.k === 'repair' ? STALL_BUILD : STALL_GUNS;
    if (hyp(p.x - at.x, p.z - at.z) > 8.5) return this.no(p, 'Go to the market');
    const spend = (n) => { if (p.money < n) { this.no(p, 'Not enough money'); return false; } p.money -= n; return true; };
    if (m.k === 'gun') {
      const W = R.WEAPONS[m.id];
      if (!W || p.guns[m.id] !== undefined || !spend(W.price)) return;
      p.guns[m.id] = 0;
      p.mag[m.id] = W.mag;
      p.res[m.id] = W.start;
      p.cur = m.id;
    } else if (m.k === 'ammo') {
      const W = R.WEAPONS[m.id];
      if (!W?.ammo || p.guns[m.id] === undefined) return;
      if ((p.res[m.id] ?? 0) >= W.start * 2.5) return this.no(p, 'You cannot carry more');
      if (!spend(W.ammoPrice)) return;
      p.res[m.id] = (p.res[m.id] ?? 0) + W.ammo;
    } else if (m.k === 'up') {
      const l = p.guns[m.id];
      if (l === undefined || l >= R.MAX_LEVEL || !spend(R.upgradePrice(m.id, l))) return;
      p.guns[m.id] = l + 1;
    } else if (m.k === 'good') {
      const G = R.GOODS[m.id];
      if (!G) return;
      if (m.id === 'surgery') {
        const i = p.rot.findIndex((v) => v >= 100);
        if (i < 0) return this.no(p, 'Nothing to operate on');
        if (!spend(G.price)) return;
        p.rot[i] = 0;
        this.emit({ e: 'healed', id: p.id, i }, null);
      } else if (m.id === 'armor') { if (p.armor >= 99) return this.no(p, 'Your vest is fine'); if (!spend(G.price)) return; p.armor = 100; }
      else { if (p.goods[m.id] >= (G.once ? 1 : G.max)) return this.no(p, G.once ? 'You have one' : 'You cannot carry more'); if (!spend(G.price)) return; p.goods[m.id] = (p.goods[m.id] ?? 0) + 1; }
    } else if (m.k === 'seed' || m.k === 'food') {
      const k = m.k === 'seed' ? `s_${m.id}` : m.id, price = m.k === 'seed' ? R.CROPS[m.id]?.seed : R.LARDER[m.id]?.price;
      if (!price) return;
      if ((p.bag[k] ?? 0) >= R.BAG_MAX) return this.no(p, 'You cannot carry more');
      if (!spend(price)) return;
      bagAdd(p, k, 1);
    } else if (m.k === 'mat') {
      const M = R.MATERIALS[m.id];
      if (!M || !spend(M.price)) return;
      this.stock[m.id] += M.n;
      this.shareStock();
    } else if (m.k === 'repair') {
      let lost = 0;
      for (const o of this.build.all()) lost += o.max - o.hp;
      const cost = Math.ceil(lost * R.REPAIR_ALL.rate / 10) * 10;
      if (lost < 1) return this.no(p, 'Nothing needs repair');
      if (!spend(cost)) return;
      const l = [];
      for (const o of this.build.all()) if (o.hp < o.max) { o.hp = o.max; l.push([o.id, o.hp]); }
      this.dirty.clear();
      this.emit({ e: 'php', l, fix: 1 }, null);
    } else return;
    this.emit({ e: 'bought', k: m.k, id: m.id }, p.id);
    this.sendInv(p);
  }

  // ------------------------------------------------------------ save games --
  save() {
    return {
      v: SAVE, mode: this.mode, story: this.story ? { ...this.story } : null, wave: this.wave, age: Math.round(this.age), omen: this.omen, stock: { ...this.stock }, lore: { ...this.lore }, haunt: structuredClone(this.haunt), box: { ...this.box }, chart: this.chart ? 1 : 0, felled: [...this.felled], gone: [...this.gone.values()],
      pieces: [...this.build.all()].map(slim),
      players: [...this.players.values()].map((p) => ({ id: p.id, slot: p.slot, ...this.pocket(p) })),
    };
  }

  /** Everything that belongs to a survivor, wherever they go. */
  pocket(p) {
    return { name: p.name, look: p.look, coat: p.coat, money: p.money, guns: { ...p.guns }, mag: { ...p.mag }, res: { ...p.res }, cur: p.cur, mods: structuredClone(p.mods), parts: p.parts, goods: { ...p.goods }, armor: p.armor, kills: p.kills, heads: p.heads, dmg: p.dmg, earned: p.earned, downs: p.downs, built: p.built, nights: p.nights, rot: [...p.rot], perks: { ...p.perks }, offer: p.offer ? [...p.offer] : null, food: Math.round(p.food), water: Math.round(p.water), bag: { ...p.bag }, boon: boons(this, p), bed: p.bed };
  }

  /** Go back to a saved morning, or to a new game when s is null. */
  restore(s) {
    const old = [...this.players.values()];
    // the same night once more: this time they are a little weaker
    if (s && this.story && this.phase === 'over' && s.wave === this.wave) s.story = { ...s.story, f: Math.min(LOST, (s.story?.f ?? 0) + 1) };
    const keep = s;
    this.reset();
    if (s) {
      this.#recall(s);
      this.saved = keep;
    }
    for (const p of old) {
      const q = s?.players.find((o) => o.id === p.id) ?? (s && s.players.length === 1 && old.length === 1 ? s.players[0] : null);
      Object.assign(p, kit(this.wave), q ? belongings(q) : null, live());
      this.#warm(p);
      this.place(p);
    }
    this.setPhase('day', s ? R.DAY_LEN : R.FIRST_DAY);
    this.hour = 8;
    for (const p of old) this.emit(this.full(p.id), p.id);
    this.#morning();
  }

  /** Good meals were kept as seconds left; the clock wants to know when they end. */
  #warm(p) { p.boon = Object.fromEntries(Object.entries(p.boon ?? {}).filter(([k, s]) => Object.hasOwn(R.BOONS, k) && s > 0).map(([k, s]) => [k, this.t + s])); }

  /** Out of the story without dying: it got away. */
  vanish(z) {
    this.zs.delete(z.id);
    if (!z.den) { this.slain++; this.calm = Math.max(this.calm, this.t + 1); }
    this.emit({ e: 'left', id: z.id }, null);
  }

  /** Somebody woke it. r: how far its cry carries to the others. */
  rouse(z, r = 0) {
    if (!z.guard || z.awake) return;
    z.awake = true;
    z.rage = this.t + 3;
    if (z.st === ST.feign) go(z, ST.getup, 0.95);
    else if (z.st === ST.doze) go(z, ST.move);
    else if (z.st === ST.cling) { z.base = z.y - CLING; go(z, ST.drop, 2); }
    else if (z.st === ST.nest) crawlOut(this, z);
    if (r) for (const q of this.zs.values()) if (q !== z && q.guard && !q.awake && Math.abs(q.y - z.y) < 3.2 && hyp(q.x - z.x, q.z - z.z) < (z.den ? r * 0.6 : r)) this.after(0.2 + this.rnd() * 0.8, () => this.rouse(q, 0));
  }
}

// ------------------------------------------------------------------ helpers --
const Q = [0, 0], P2 = { x: 0, z: 0 };
/** Not standing where bodies stand; and those of them that hang from above. */
const HID = new Set([ST.nest, ST.cling, ST.drop, ST.drag, ST.ride]), HANG = new Set([ST.cling, ST.drop]);
const PAID = new Set(['kill', 'head', 'assist']);
const own = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);
const ok3 = (a) => Array.isArray(a) && a.length === 3 && Number.isFinite(a[0] + a[1] + a[2]);
/** What a survivor carries from one evening to the next. */
const belongings = (q) => {
  const { id, name, look, coat, slot, h, goods, ...rest } = structuredClone(q);
  return { ...rest, mods: R.goodMods(q.mods), parts: clamp(q.parts | 0, 0, R.PARTS_MAX), goods: { ...R.KIT, ...goods } }; // camps saved before a thing existed still get one
};
/** What a new piece holds on the day it is made. */
const fresh = (n) => {
  if (n.t === 'plot') Object.assign(n, { crop: '', g: 0, wet: 0, weed: 0 });
  if (n.t === 'barrel') n.n = 2;
  if (R.PIECES[n.t].store) n.store = {};
  return n;
};
const slim = (p) => ({ id: p.id, t: p.t, m: p.m, L: p.L, x: p.x, z: p.z, d: p.d, r: p.r, f: p.f, hp: Math.ceil(p.hp), max: p.max, by: p.by, b: p.b ?? 60, ...(p.lv ? { lv: p.lv, aim: p.aim, kills: p.kills, am: Math.round(p.am) } : null),
  ...(p.t === 'plot' ? { crop: p.crop ?? '', g: +(p.g ?? 0).toFixed(3), wet: Math.round(p.wet ?? 0), weed: p.weed ? 1 : 0, wt: Math.round(p.wt ?? 60) } : null), ...(p.t === 'barrel' ? { n: p.n ?? 0 } : null), ...(p.off ? { off: 1 } : null), ...madeOf(p), ...(p.store ? { store: { ...p.store } } : null) });
/** Colours, which picture, curtains drawn: what somebody has made of a piece. */
const madeOf = (p) => ({ ...(p.c ? { c: p.c } : null), ...(p.c2 ? { c2: p.c2 } : null), ...(p.v ? { v: p.v } : null), ...(p.shut ? { shut: 1 } : null) });
/** What has to stand before what, on one storey. */
const RANK = { F: 0, V: 1, E: 1, R: 2, C: 3, D: 4, H: 4 };
const SAVE = 3;
/** Can this saved camp still be opened? The first version knew no wounds and no gifts; restore() fills them in. */
export const goodSave = (s) => (s?.v === 1 || s?.v === 2 || s?.v === SAVE) && s.wave > 0 && Array.isArray(s.pieces) && s.players?.length > 0;
export { ST, FLAG, KI, wrap, turn, keyOf, CAMP_R };
