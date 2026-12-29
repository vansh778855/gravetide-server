/** Gravetide server: runs the co-op camps and the world list, and hands out the browser game when it has one. */
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Lobby, TICK } from './rooms.js';
import { Board } from './board.js';
import { face, goodUid, readKeep, reseed } from './keep.js';
import { invite } from './invite.js';
import { plausible } from './judge.js';
import { NET, readUp } from '../shared/codec.js';
import { buildWorld } from '../shared/island.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const zip = promisify(gzip);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.bin': 'application/octet-stream', '.webmanifest': 'application/manifest+json' };
const SQUEEZE = new Set(['.html', '.js', '.css', '.json', '.svg', '.bin', '.webmanifest']);

function files(root) {
  const cache = new Map();
  return async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
    let p;
    try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
    if (p.endsWith('/')) p += 'index.html';
    const file = path.resolve(root, `.${p}`);
    if (file !== root && !file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
    try {
      const s = await stat(file);
      if (!s.isFile()) throw new Error('not a file');
      const ext = path.extname(file), tag = `"${s.size.toString(36)}-${Math.round(s.mtimeMs).toString(36)}"`;
      const head = { 'content-type': MIME[ext] ?? 'application/octet-stream', etag: tag, 'x-content-type-options': 'nosniff', 'cache-control': /-[\w-]{8}\.(js|css|woff2?)$/.test(file) ? 'public, max-age=31536000, immutable' : 'no-cache' };
      if (req.headers['if-none-match'] === tag) { res.writeHead(304, head).end(); return; }
      let body;
      if (SQUEEZE.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '')) {
        const key = file + tag;
        if (!cache.has(key)) cache.set(key, await zip(await readFile(file), { level: 6 }));
        body = cache.get(key);
        head['content-encoding'] = 'gzip';
        head.vary = 'accept-encoding';
      } else body = await readFile(file);
      head['content-length'] = body.length;
      res.writeHead(200, head);
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch {
      if (p === '/index.html') { res.writeHead(200, { 'content-type': MIME['.html'] }); res.end(invite('')); return; }
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('Not found');
    }
  };
}

/** A purse of requests per address that refills with time. */
class Purse {
  constructor(size, perSec) { Object.assign(this, { size, perSec, m: new Map() }); }
  take(who, n = 1) {
    const t = performance.now(), p = this.m.get(who) ?? { n: this.size, t };
    p.n = Math.min(this.size, p.n + ((t - p.t) / 1000) * this.perSec);
    p.t = t;
    this.m.set(who, p);
    if (this.m.size > 5000) for (const [k, q] of this.m) if (t - q.t > 60000) this.m.delete(k);
    if (p.n < n) return false;
    p.n -= n;
    return true;
  }
}

/** proxied: the address of a caller stands in a header because a front door passes everyone on. */
export async function startServer({ port = 8080, host = '0.0.0.0', dist = path.join(here, '..', 'dist'), data = '', log = () => {}, perIp = 16, proxied = false, maxRooms = 60, idle } = {}) {
  const began = Date.now(), ips = new Map(), asks = new Purse(60, 1.5), doors = new Purse(24, 0.4);
  const board = await new Board({ file: data ? path.join(data, 'list.json') : '', log }).load();
  const lobby = new Lobby({ log, maxRooms, idle, onScore: (r) => board.add(r) }), give = files(path.resolve(dist));
  const whose = (req) => (proxied && String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim()) || req.socket.remoteAddress || '?';
  buildWorld(); // now, not when the first player knocks

  const CORS = { 'access-control-allow-origin': '*', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
  const say = (res, code, o) => { res.writeHead(code, { ...CORS, 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  const body = (req, max) => new Promise((ok, no) => {
    let s = '', n = 0;
    req.setEncoding('utf8');
    req.on('data', (d) => { if ((n += d.length) > max) { no(new Error('too big')); req.destroy(); } else s += d; });
    req.on('end', () => ok(s));
    req.on('error', no);
  });

  const api = {
    'GET /health': (q, res) => { const r = [...lobby.rooms.values()]; say(res, 200, { ok: true, v: NET, camps: r.length, players: r.reduce((n, a) => n + a.online, 0), full: lobby.full, load: +lobby.load.toFixed(2), uptime: Math.round((Date.now() - began) / 1000), now: Date.now() }); },
    /** A POST, so that no phone's private number ends up in a log of addresses. */
    'POST /board': async (q, res, req) => { const m = JSON.parse(await body(req, 1024)); say(res, 200, board.top(m?.m, m?.s, goodUid(m?.uid) ? face(m.uid) : '')); },
    /** A lone night on somebody's phone. Nobody else saw it, so it only has to be possible. */
    'POST /score': async (q, res, req) => {
      const m = JSON.parse(await body(req, 4096));
      if (!goodUid(m?.uid) || !plausible(m.run)) return say(res, 422, { ok: false });
      const r = board.add({ h: face(m.uid), name: m.name, look: m.look, m: 'solo', w: m.run.w, k: m.run.k, p: m.run.p });
      return say(res, 200, { ok: !!r, row: r });
    },
    'POST /heal': async (q, res, req) => say(res, 200, { ok: true, n: board.heal(JSON.parse(await body(req, 65536)).rows) }),
    /** Is anybody in the camps this phone has lived in? */
    'POST /who': async (q, res, req) => { const m = JSON.parse(await body(req, 1024)); say(res, 200, { ok: true, camps: lobby.news(m?.codes, m?.uid) }); },
    /** Open a camp from the copy a phone has kept. */
    'POST /camp': async (q, res, req) => {
      const m = JSON.parse(await body(req, 600000)), s = readKeep(m?.text, m?.sig);
      if (!s) return say(res, 422, { ok: false, why: 'This saved camp cannot be read.' });
      const r = lobby.reopen(s, m.uid, !!m.now);
      return r ? say(res, 200, { ok: true, code: r.code }) : say(res, 503, { ok: false, why: 'The server is full. Try again in a few minutes.' });
    },
  };

  const web = http.createServer(async (req, res) => {
    let u;
    try { u = new URL(req.url, 'http://x'); } catch { res.writeHead(400).end(); return; }
    if (req.method === 'OPTIONS') { res.writeHead(204, { ...CORS, 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' }).end(); return; }
    const j = /^\/j\/([a-z]{4})\/?$/i.exec(u.pathname), f = api[`${req.method} ${u.pathname}`];
    if (j) { res.writeHead(200, { 'content-type': MIME['.html'], 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); res.end(invite(j[1].toUpperCase(), web.game)); return; }
    if (!f) { give(req, res); return; }
    if (!asks.take(whose(req), u.pathname === '/health' ? 0.5 : 2)) { say(res, 429, { ok: false, why: 'Too many requests.' }); return; }
    try { await f(u.searchParams, res, req); } catch { if (!res.headersSent) say(res, 400, { ok: false }); }
  });
  web.headersTimeout = 15000;
  web.requestTimeout = 30000;

  const wss = new WebSocketServer({ noServer: true, maxPayload: 8 * 1024, perMessageDeflate: false });
  web.on('upgrade', (req, sock, head) => {
    sock.on('error', () => {});
    if (new URL(req.url, 'http://x').pathname !== '/ws') { sock.destroy(); return; }
    const ip = whose(req), n = ips.get(ip) ?? 0;
    if (n >= perIp || !doors.take(ip)) { sock.end('HTTP/1.1 429 Too Many Requests\r\n\r\n'); return; }
    ips.set(ip, n + 1);
    wss.handleUpgrade(req, sock, head, (ws) => {
      req.socket.setNoDelay(true); // small and often beats large and late
      ws.on('close', () => { const k = (ips.get(ip) ?? 1) - 1; if (k > 0) ips.set(ip, k); else ips.delete(ip); });
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (ws) => {
    ws.member = null;
    ws.room = null;
    ws.alive = true;
    let tokens = 200, at = performance.now();
    const hello = setTimeout(() => { if (!ws.member) ws.close(4000, 'no hello'); }, 8000);
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => {});
    ws.on('message', (data, binary) => {
      // a steady budget per connection; bursts are fine, floods are not
      const now = performance.now();
      tokens = Math.min(200, tokens + (now - at) * 0.12);
      at = ws.heard = now;
      if (--tokens < 0) { ws.close(4008, 'too many messages'); return; }
      ws.alive = true;
      let m;
      if (binary) m = ws.member ? readUp(data) : null;
      else { try { m = JSON.parse(data); } catch { return; } }
      if (!m || typeof m !== 'object') return;
      if (m.t === 'ping' && m.p === undefined) { ws.send(JSON.stringify([{ e: 'pong', t: m.at }])); return; }
      if (!ws.member) {
        if (m.t !== 'hello') return;
        clearTimeout(hello);
        const r = lobby.enter(ws, m);
        if (r.why) { ws.send(JSON.stringify([{ e: 'deny', s: r.why, k: r.k }])); ws.close(); return; }
        ws.room = r.room;
        ws.member = r.member;
        return;
      }
      if (m.t === 'bye') { const q = ws.member; ws.member = null; ws.room.goodbye(q); ws.close(); return; }
      try { ws.room.input(ws.member, m); } catch (e) { console.error('bad input', m.t, e.message); }
    });
    ws.on('close', () => { clearTimeout(hello); if (ws.member) { ws.room.drop(ws.member); ws.member = null; } });
  });

  // fixed steps, however unevenly the timer fires
  const step = 1000 / TICK;
  let last = performance.now(), acc = 0;
  const loop = setInterval(() => {
    const now = performance.now();
    acc = Math.min(acc + now - last, step * 6);
    last = now;
    let n = 0;
    while (acc >= step) { acc -= step; n++; lobby.tick(1 / TICK); }
    if (n) lobby.load += ((performance.now() - now) / (n * step) - lobby.load) * 0.02;
  }, step / 5);
  const beat = setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.ping(); } }, 10000);

  // does this server hand out the browser game too? If not, a signpost may say who does
  web.game = await stat(path.join(path.resolve(dist), 'index.html')).then(() => '/', () => readFile(path.join(here, '..', 'where.json'), 'utf8').then((s) => String(JSON.parse(s).play ?? ''), () => ''));
  await new Promise((ok, no) => { web.once('error', no); web.listen(port, host, ok); });
  return {
    lobby, web, board, port: web.address().port,
    /** Everyone takes their camp home; their phones knock again by themselves. */
    async farewell() { for (const r of lobby.rooms.values()) { try { r.farewell(); } catch (e) { console.error('farewell', e); } } await new Promise((r) => setTimeout(r, 400)); },
    async close() { clearInterval(loop); clearInterval(beat); for (const ws of wss.clients) ws.terminate(); wss.close(); web.closeAllConnections?.(); await new Promise((r) => web.close(r)); },
  };
}

/** A server at home signs with a number it keeps in a file of its own. */
async function ownKey(file) {
  try { return await readFile(file, 'utf8'); } catch { /* first time */ }
  const k = randomBytes(32).toString('base64url');
  try { await mkdir(path.dirname(file), { recursive: true }); await writeFile(file, k, { mode: 0o600 }); } catch { /* read only: good until it stops */ }
  return k;
}

export const lan = () => Object.values(os.networkInterfaces()).flat().filter((a) => a && a.family === 'IPv4' && !a.internal).map((a) => a.address);

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const hosted = !!process.env.RENDER || process.env.PROXIED === '1', port = Number(process.env.PORT) || 8080;
  if (!hosted) reseed(await ownKey(path.join(here, '..', 'data', 'key')));
  const s = await startServer({ port, log: console.log, proxied: hosted, data: hosted ? process.env.DATA_DIR ?? '' : path.join(here, '..', 'data') });
  if (hosted) console.log(`Gravetide is open on port ${s.port}.`);
  else {
    console.log(`Gravetide is running.\n  This computer:  http://localhost:${s.port}`);
    for (const a of lan()) console.log(`  Same Wi-Fi:     http://${a}:${s.port}`);
  }
  let going = false;
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { if (going) return; going = true; await s.farewell(); await s.close(); process.exit(0); });
}
