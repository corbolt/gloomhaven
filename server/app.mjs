// HTTP-Server für den WLAN-Modus (siehe PROTOCOL.md). Keine Abhängigkeiten, Node >= 18.
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { promises as fsp, createReadStream, readFileSync, renameSync, mkdirSync } from 'node:fs';
import { applyOps, validateOps } from './patch.mjs';
import { SecretStore, SecretError } from './secrets.mjs';

const BODY_LIMIT = 1024 * 1024;
const MAX_OPS = 5000;        // pro Anfrage
const MAX_DEPTH = 64;        // Verschachtelungstiefe eines Werts
const MAX_BATCHES = 200;     // pro Anfrage
const MAX_BATCH_ID = 100;
const APPLIED_KEEP = 1000;   // gemerkte Paket-IDs (Idempotenz bei Wiederholungen)
const SAVE_DELAY = 300;
const PING_MS = 25_000;

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
};

class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

/** Alle nicht-internen IPv4-Adressen als URLs. */
export function lanUrls(port) {
  const urls = [];
  const ifaces = os.networkInterfaces();
  for (const list of Object.values(ifaces)) {
    for (const a of list ?? []) {
      const v4 = a.family === 'IPv4' || a.family === 4;
      if (v4 && !a.internal) urls.push(`http://${a.address}:${port}`);
    }
  }
  return urls;
}

function readJsonFile(file) {
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch (err) {
    if (err && err.code === 'ENOENT') return undefined;
    throw err; // z. B. fehlende Rechte: lieber nicht starten als leer überschreiben
  }
  try {
    return JSON.parse(text);
  } catch (err) {
    // Beschädigte Datei beiseitelegen statt beim nächsten Speichern zu überschreiben.
    const backup = `${file}.corrupt-${Date.now()}`;
    try { renameSync(file, backup); } catch { /* ignorieren */ }
    console.error(`\n!!! ${file} ist beschädigt (${err.message}).\n!!! Gesichert als ${backup} – starte mit leerem Stand.\n`);
    return undefined;
  }
}

/** Erlaubte Host-Namen (Schutz vor DNS-Rebinding): IP-Adressen, localhost und lokale Namen. */
function hostAllowed(hostHeader, extra) {
  if (!hostHeader) return true; // kein Browser
  let hostname;
  try { hostname = new URL(`http://${hostHeader}`).hostname.toLowerCase(); } catch { return false; }
  if (hostname.startsWith('[') && hostname.endsWith(']')) return true; // IPv6-Literal
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) return true;
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) return true;
  if (/\.(local|lan|home\.arpa|internal)$/.test(hostname)) return true;
  const own = os.hostname().toLowerCase();
  if (hostname === own || hostname === own.split('.')[0]) return true;
  return extra.includes(hostname);
}

async function writeAtomic(file, data) {
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fsp.writeFile(tmp, data, 'utf8');
  await fsp.rename(tmp, file);
}

function sendJson(res, status, body, headers = {}) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(data),
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(data);
}

function sendEmpty(res, status = 204) {
  res.writeHead(status, { 'Cache-Control': 'no-store' });
  res.end();
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const len = Number(req.headers['content-length']);
    if (Number.isFinite(len) && len > BODY_LIMIT) {
      req.resume();
      reject(new HttpError(413, 'Anfrage zu groß (max. 1 MB).'));
      return;
    }
    const chunks = [];
    let size = 0;
    let failed = false;
    req.on('data', (c) => {
      if (failed) return;
      size += c.length;
      if (size > BODY_LIMIT) {
        failed = true;
        reject(new HttpError(413, 'Anfrage zu groß (max. 1 MB).'));
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (failed) return;
      const text = Buffer.concat(chunks).toString('utf8');
      if (!text.trim()) { resolve(undefined); return; }
      try { resolve(JSON.parse(text)); } catch { reject(new HttpError(400, 'Ungültiges JSON.')); }
    });
    req.on('error', (err) => { if (!failed) { failed = true; reject(err); } });
  });
}

const isPlainObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Erstellt den Server (noch nicht lauschend).
 * @param {{ dataDir: string, distDir: string }} opts
 */
export function createApp({ dataDir, distDir }) {
  mkdirSync(dataDir, { recursive: true });
  const stateFile = path.join(dataDir, 'state.json');
  const secretsFile = path.join(dataDir, 'secrets.json');
  const distRoot = path.resolve(distDir);

  const loaded = readJsonFile(stateFile);
  let version = isPlainObject(loaded) && Number.isInteger(loaded.version) ? loaded.version : 0;
  let state = isPlainObject(loaded) && 'state' in loaded ? loaded.state : null;
  /** Bereits angewendete Paket-IDs -> Version (für idempotente Wiederholungen). */
  const applied = new Map(
    isPlainObject(loaded) && Array.isArray(loaded.applied)
      ? loaded.applied.filter((e) => Array.isArray(e) && typeof e[0] === 'string' && Number.isInteger(e[1]))
      : [],
  );
  /**
   * Verdeckte Spieler-Initiativen der laufenden Initiativephase: `${combatId}|${round}|${characterId}` -> Wert.
   * Liegen nie im AppState und werden nie verschickt, bis alle aktiven Charaktere eine gewählt haben.
   */
  const sealed = new Map(
    isPlainObject(loaded) && Array.isArray(loaded.sealed)
      ? loaded.sealed.filter((e) => Array.isArray(e) && typeof e[0] === 'string' && Number.isInteger(e[1]))
      : [],
  );
  /** Zufällige Kennung dieses Serverlaufs – Clients erkennen daran einen Neustart. */
  const instance = randomBytes(8).toString('hex');
  const extraHosts = (process.env.ALLOWED_HOSTS ?? '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);

  const clients = new Set();
  let stateDirty = false;
  let secretsDirty = false;
  let saveTimer = null;
  let saving = Promise.resolve();

  const secrets = new SecretStore(readJsonFile(secretsFile), ({ statusChanged }) => {
    secretsDirty = true;
    scheduleSave();
    if (statusChanged) broadcast('secrets', secrets.status());
  });

  function scheduleSave() {
    if (saveTimer) return;
    saveTimer = setTimeout(() => { saveTimer = null; flush(); }, SAVE_DELAY);
  }

  function flush() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    saving = saving.then(async () => {
      try {
        if (stateDirty) {
          stateDirty = false;
          await writeAtomic(stateFile, JSON.stringify({ version, state, applied: [...applied], sealed: [...sealed] }));
        }
        if (secretsDirty) {
          secretsDirty = false;
          await writeAtomic(secretsFile, JSON.stringify(secrets.toJSON()));
        }
      } catch (err) {
        console.error('Speichern fehlgeschlagen:', err.message);
      }
    });
    return saving;
  }

  function sseWrite(res, event, data) {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }

  function broadcast(event, data) {
    broadcastRaw(event, JSON.stringify(data));
  }

  function broadcastRaw(event, json) {
    const msg = `event: ${event}\ndata: ${json}\n\n`;
    for (const res of clients) res.write(msg);
  }

  /** Normalisiert den Body von POST /api/patch zu Paketen; wirft bei grundsätzlich ungültigem Body. */
  function parsePatchBody(body) {
    if (!isPlainObject(body)) throw new HttpError(400, 'Ungültige Anfrage.');
    const { clientId } = body;
    if (clientId !== undefined && (typeof clientId !== 'string' || clientId.length > MAX_BATCH_ID)) {
      throw new HttpError(400, 'Ungültige clientId.');
    }
    if (body.batches === undefined) {
      // Einfache Form { ops }: ganz oder gar nicht.
      const problem = validateOps(body.ops, { maxOps: MAX_OPS, maxDepth: MAX_DEPTH });
      if (problem) throw new HttpError(400, problem);
      return { clientId, batches: [{ id: null, ops: body.ops, init: false }], invalid: [] };
    }
    if (!Array.isArray(body.batches) || body.batches.length > MAX_BATCHES) throw new HttpError(400, 'Ungültige Pakete.');
    let total = 0;
    const batches = [];
    const invalid = [];
    for (const b of body.batches) {
      if (!isPlainObject(b) || typeof b.id !== 'string' || !b.id || b.id.length > MAX_BATCH_ID) {
        throw new HttpError(400, 'Paket ohne gültige ID.');
      }
      total += Array.isArray(b.ops) ? b.ops.length : 0;
      if (total > MAX_OPS) throw new HttpError(400, `Zu viele Operationen (max. ${MAX_OPS}).`);
      const problem = validateOps(b.ops, { maxOps: MAX_OPS, maxDepth: MAX_DEPTH });
      if (problem) { invalid.push(b.id); continue; }
      batches.push({ id: b.id, ops: b.ops, init: b.init === true });
    }
    return { clientId, batches, invalid };
  }

  /**
   * Verdeckte Initiativen abgleichen: veraltete verwerfen, verlorene Markierungen zurücksetzen und –
   * sobald alle aktiven Charaktere gewählt haben – alle Werte gleichzeitig in den Zustand schreiben.
   */
  function settleInitiative(st) {
    const c = isPlainObject(st) && isPlainObject(st.combat) ? st.combat : null;
    const prefix = c && c.phase === 'initiative' && Array.isArray(c.characters) ? `${c.id}|${c.round}|` : null;
    for (const k of [...sealed.keys()]) {
      if (!prefix || !k.startsWith(prefix)) { sealed.delete(k); stateDirty = true; }
    }
    if (!prefix) return st;
    const active = c.characters.filter((ch) => isPlainObject(ch) && typeof ch.characterId === 'string' && !ch.exhausted);
    const at = (ch, field) => ['combat', 'characters', { key: 'characterId', id: ch.characterId }, field];
    const ops = [];
    let ready = active.length > 0;
    for (const ch of active) {
      const has = sealed.has(prefix + ch.characterId);
      if (ch.initiativeSealed === true && ch.initiative == null && !has) {
        ops.push({ op: 'set', path: at(ch, 'initiativeSealed'), value: false }); // Wert verloren: neu wählen
        ready = false;
      } else if (ch.initiativeSealed !== true) {
        ready = false;
      }
    }
    if (ready) {
      for (const ch of active) {
        const key = prefix + ch.characterId;
        if (!sealed.has(key)) continue;
        ops.push({ op: 'set', path: at(ch, 'initiative'), value: sealed.get(key) });
        sealed.delete(key);
        stateDirty = true;
      }
    }
    return ops.length ? applyOps(st, ops) : st;
  }

  /** Neuen Zustand übernehmen, speichern und an alle senden. */
  function commit(next, origin) {
    // Erst serialisieren, dann übernehmen: ein unbrauchbarer Zustand darf den Server nicht blockieren.
    let json;
    try {
      json = JSON.stringify({ version: version + 1, state: next, origin: origin ?? null, instance });
    } catch {
      throw new HttpError(400, 'Änderung ergibt keinen gültigen Zustand.');
    }
    state = next;
    version += 1;
    stateDirty = true;
    scheduleSave();
    broadcastRaw('state', json);
  }

  const pingTimer = setInterval(() => {
    for (const res of clients) res.write(': ping\n\n');
  }, PING_MS);
  pingTimer.unref?.();

  // Patches strikt nacheinander verarbeiten.
  let queue = Promise.resolve();
  const serial = (fn) => {
    const p = queue.then(fn, fn);
    queue = p.catch(() => {});
    return p;
  };

  async function handleApi(req, res, pathname) {
    const method = req.method;

    if (!hostAllowed(req.headers.host, extraHosts)) {
      throw new HttpError(403, 'Unbekannter Host. Bitte die App über die IP-Adresse öffnen (oder ALLOWED_HOSTS setzen).');
    }
    if (method !== 'GET' && method !== 'HEAD') {
      // Schutz vor CSRF: Fremde Webseiten können ohne CORS-Vorabprüfung kein JSON senden,
      // und eine gesendete Herkunft muss zur aufgerufenen Adresse passen.
      const origin = req.headers.origin;
      if (origin && origin !== `http://${req.headers.host}` && origin !== `https://${req.headers.host}`) {
        throw new HttpError(403, 'Anfrage von fremder Herkunft abgelehnt.');
      }
      const ct = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
      if (ct !== 'application/json') {
        req.resume();
        throw new HttpError(415, 'Bitte als JSON senden (Content-Type: application/json).');
      }
    }

    if (pathname === '/api/state' && method === 'GET') {
      return sendJson(res, 200, { version, state, instance });
    }

    if (pathname === '/api/info' && method === 'GET') {
      const port = server.address()?.port;
      return sendJson(res, 200, { urls: port ? lanUrls(port) : [], version, clients: clients.size });
    }

    if (pathname === '/api/events' && method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.write('retry: 2000\n\n');
      sseWrite(res, 'state', { version, state, origin: null, instance });
      clients.add(res);
      const drop = () => clients.delete(res);
      req.on('close', drop);
      res.on('close', drop);
      return;
    }

    if (pathname === '/api/patch' && method === 'POST') {
      const { clientId, batches, invalid } = parsePatchBody(await readBody(req));
      const result = await serial(() => {
        let next = state;
        const newIds = [];
        const initRejected = [];
        let changed = false;
        for (const b of batches) {
          if (b.id !== null && applied.has(b.id)) continue; // Wiederholung: schon angewendet
          if (b.init && next !== null) { initRejected.push(b.id); continue; } // Server ist nicht mehr leer
          next = applyOps(next, b.ops);
          changed = true;
          if (b.id !== null) newIds.push(b.id);
        }
        const rejected = [...invalid, ...initRejected];
        if (!changed) return { version, rejected, initRejected: initRejected.length > 0 };
        commit(settleInitiative(next), clientId);
        for (const id of newIds) applied.set(id, version);
        while (applied.size > APPLIED_KEEP) applied.delete(applied.keys().next().value);
        return { version, rejected, initRejected: initRejected.length > 0 };
      });
      const out = { version: result.version, instance };
      if (result.rejected.length) out.rejected = result.rejected;
      // Abgelehnter Erst-Upload: aktuellen Stand gleich mitliefern.
      if (result.initRejected) out.state = state;
      return sendJson(res, 200, out);
    }

    const ini = /^\/api\/initiative\/([^/]+)$/.exec(pathname);
    if (ini && method === 'POST') {
      let id;
      try { id = decodeURIComponent(ini[1]); } catch { throw new HttpError(400, 'Ungültige Charakter-ID.'); }
      const body = await readBody(req);
      const value = isPlainObject(body) ? body.value : undefined;
      if (value !== null && !(Number.isInteger(value) && value >= 1 && value <= 99)) {
        throw new HttpError(400, 'Initiative muss eine ganze Zahl von 1 bis 99 sein.');
      }
      await serial(() => {
        const c = isPlainObject(state) && isPlainObject(state.combat) ? state.combat : null;
        if (!c || c.phase !== 'initiative' || !Array.isArray(c.characters)) {
          throw new HttpError(409, 'Gerade wird keine Initiative gewählt.');
        }
        const ch = c.characters.find((x) => isPlainObject(x) && x.characterId === id);
        if (!ch || ch.exhausted) throw new HttpError(404, 'Charakter nicht im Kampf.');
        if (ch.initiative != null) throw new HttpError(409, 'Die Initiativen sind bereits aufgedeckt.');
        const key = `${c.id}|${c.round}|${id}`;
        if (value === null) sealed.delete(key); else sealed.set(key, value);
        stateDirty = true;
        const next = applyOps(state, [{
          op: 'set', path: ['combat', 'characters', { key: 'characterId', id }, 'initiativeSealed'], value: value !== null,
        }]);
        commit(settleInitiative(next), null);
      });
      return sendEmpty(res);
    }

    if (pathname === '/api/secrets' && method === 'GET') {
      return sendJson(res, 200, secrets.status());
    }

    const m = /^\/api\/secrets\/([^/]+)(?:\/(pin|unlock|reset|lock))?$/.exec(pathname);
    if (m) {
      let id;
      try { id = decodeURIComponent(m[1]); } catch { throw new HttpError(400, 'Ungültige Charakter-ID.'); }
      if (!id || id.length > 200 || id === '__proto__' || id === 'constructor' || id === 'prototype') {
        throw new HttpError(400, 'Ungültige Charakter-ID.');
      }
      const action = m[2];
      if (action === 'pin' && method === 'POST') {
        const body = await readBody(req);
        if (!isPlainObject(body)) throw new HttpError(400, 'Ungültige Anfrage.');
        await secrets.setPin(id, body.pin, body.oldPin);
        return sendEmpty(res);
      }
      if (action === 'unlock' && method === 'POST') {
        const body = await readBody(req);
        if (!isPlainObject(body)) throw new HttpError(400, 'Ungültige Anfrage.');
        return sendJson(res, 200, await secrets.unlock(id, body.pin));
      }
      if (action === 'reset' && method === 'POST') {
        await readBody(req);
        secrets.reset(id);
        return sendEmpty(res);
      }
      if (action === 'lock' && method === 'POST') {
        const body = await readBody(req);
        secrets.revoke(id, isPlainObject(body) ? body.token : undefined);
        return sendEmpty(res);
      }
      if (!action && method === 'PUT') {
        const body = await readBody(req);
        if (!isPlainObject(body)) throw new HttpError(400, 'Ungültige Anfrage.');
        secrets.save(id, body.token, body.secrets);
        return sendEmpty(res);
      }
      throw new HttpError(405, 'Methode nicht erlaubt.');
    }

    if (['/api/state', '/api/info', '/api/events', '/api/patch', '/api/secrets'].includes(pathname)) {
      throw new HttpError(405, 'Methode nicht erlaubt.');
    }
    throw new HttpError(404, 'Nicht gefunden.');
  }

  async function serveFile(res, file, method, isIndex) {
    const ext = path.extname(file).toLowerCase();
    const st = await fsp.stat(file);
    const headers = {
      'Content-Type': CONTENT_TYPES[ext] ?? 'application/octet-stream',
      'Content-Length': st.size,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': isIndex
        ? 'no-store'
        : (file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache'),
    };
    res.writeHead(200, headers);
    if (method === 'HEAD') { res.end(); return; }
    createReadStream(file).on('error', () => res.destroy()).pipe(res);
  }

  async function isFile(file) {
    try { return (await fsp.stat(file)).isFile(); } catch { return false; }
  }

  async function handleStatic(req, res, pathname) {
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Methode nicht erlaubt.');
    let rel;
    try { rel = decodeURIComponent(pathname); } catch { throw new HttpError(400, 'Ungültiger Pfad.'); }
    if (rel.includes('\0')) throw new HttpError(400, 'Ungültiger Pfad.');
    const file = path.resolve(distRoot, '.' + path.posix.normalize('/' + rel.replace(/\\/g, '/')));
    const inside = file === distRoot || file.startsWith(distRoot + path.sep);
    const indexFile = path.join(distRoot, 'index.html');
    if (inside && file !== distRoot && await isFile(file)) {
      return serveFile(res, file, req.method, file === indexFile);
    }
    // SPA-Fallback (keine Verzeichnisauflistung).
    if (await isFile(indexFile)) return serveFile(res, indexFile, req.method, true);
    res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end('Die App wurde noch nicht gebaut. Bitte zuerst "npm run build" ausführen.');
  }

  const server = http.createServer(async (req, res) => {
    let pathname;
    try {
      pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
    } catch {
      return sendJson(res, 400, { error: 'Ungültige Adresse.' });
    }
    try {
      if (pathname === '/api' || pathname.startsWith('/api/')) await handleApi(req, res, pathname);
      else await handleStatic(req, res, pathname);
    } catch (err) {
      if (res.headersSent) { res.destroy(); return; }
      if (err instanceof HttpError || err instanceof SecretError) {
        if (err.status === 413) res.setHeader('Connection', 'close');
        return sendJson(res, err.status, { error: err.message, ...(err.extra ?? {}) });
      }
      console.error('Serverfehler:', err);
      sendJson(res, 500, { error: 'Interner Serverfehler.' });
    }
  });

  async function close() {
    clearInterval(pingTimer);
    for (const res of clients) res.end();
    clients.clear();
    await queue;
    await flush();
    await new Promise((resolve) => {
      if (!server.listening) { resolve(); return; }
      server.close(() => resolve());
      server.closeAllConnections?.();
    });
  }

  return { server, close, flush };
}
