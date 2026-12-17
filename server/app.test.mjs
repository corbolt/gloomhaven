// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { createApp } from './app.mjs';
import { applyOps, validPath } from './patch.mjs';

let tmp, dataDir, distDir, app, base;

async function start() {
  app = createApp({ dataDir, distDir });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.address().port}`;
}

function api(method, p, body) {
  const payload = body ?? (method === 'GET' ? undefined : {});
  return fetch(base + p, {
    method,
    headers: payload !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: payload !== undefined ? JSON.stringify(payload) : undefined,
  });
}

/** Rohe Anfrage mit frei wählbaren Headern (z. B. Host). */
function rawRequest(method, p, headers, body) {
  return new Promise((resolve, reject) => {
    const { port } = app.server.address();
    const req = http.request({ host: '127.0.0.1', port, path: p, method, headers }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => resolve({ status: res.statusCode, body: data }));
    });
    req.on('error', reject);
    req.end(body);
  });
}

/** Rohes GET ohne URL-Normalisierung des Clients. */
function rawGet(p) {
  return new Promise((resolve, reject) => {
    const { port } = app.server.address();
    http.get({ host: '127.0.0.1', port, path: p }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
    }).on('error', reject);
  });
}

/** Öffnet SSE und liefert eine Funktion, die auf das nächste Ereignis eines Typs wartet. */
function openEvents() {
  return new Promise((resolve, reject) => {
    const { port } = app.server.address();
    const events = [];
    const waiters = [];
    let buf = '';
    const req = http.get({ host: '127.0.0.1', port, path: '/api/events' }, (res) => {
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        buf += chunk;
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, i);
          buf = buf.slice(i + 2);
          let name = 'message';
          let data = '';
          for (const line of block.split('\n')) {
            if (line.startsWith('event: ')) name = line.slice(7);
            else if (line.startsWith('data: ')) data += line.slice(6);
          }
          if (!data) continue;
          events.push({ name, data: JSON.parse(data) });
          for (const w of waiters.splice(0)) w();
        }
      });
      resolve({
        res,
        raw: () => events,
        async next(name) {
          for (;;) {
            const idx = events.findIndex((e) => e.name === name);
            if (idx >= 0) return events.splice(idx, 1)[0].data;
            await new Promise((r) => waiters.push(r));
          }
        },
        close: () => req.destroy(),
      });
    });
    req.on('error', (e) => { if (e.code !== 'ECONNRESET') reject(e); });
  });
}

beforeEach(async () => {
  tmp = mkdtempSync(path.join(os.tmpdir(), 'gh-server-'));
  dataDir = path.join(tmp, 'data');
  distDir = path.join(tmp, 'dist');
  mkdirSync(path.join(distDir, 'assets'), { recursive: true });
  writeFileSync(path.join(distDir, 'index.html'), '<!doctype html><title>App</title>');
  writeFileSync(path.join(distDir, 'assets', 'app.js'), 'console.log(1)');
  writeFileSync(path.join(tmp, 'package.json'), '{"secret":"leak"}');
  await start();
});

afterEach(async () => {
  await app.close();
  rmSync(tmp, { recursive: true, force: true });
});

describe('patch.mjs', () => {
  it('validPath und applyOps', () => {
    expect(validPath(['a', 0])).toBe(true);
    expect(validPath(['__proto__'])).toBe(false);
    expect(validPath([-1])).toBe(false);
    const s = { a: { b: 1 }, list: [1, 2] };
    const out = applyOps(s, [
      { op: 'set', path: ['a', 'b'], value: 2 },
      { op: 'set', path: ['list', 2], value: 3 },
      { op: 'del', path: ['a', 'b'] },
      { op: 'set', path: ['missing', 'x'], value: 1 },
    ]);
    expect(out).toEqual({ a: {}, list: [1, 2] }); // set hinter dem Ende hängt nichts an
    expect(s).toEqual({ a: { b: 1 }, list: [1, 2] });
    expect(applyOps(null, [{ op: 'set', path: ['x'], value: 1 }])).toBe(null);
  });
});

describe('Zustand', () => {
  it('startet leer, nimmt Patches an und erhöht die Version', async () => {
    let r = await api('GET', '/api/state');
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(await r.json()).toMatchObject({ version: 0, state: null });

    r = await api('POST', '/api/patch', { clientId: 'c1', ops: [{ op: 'set', path: [], value: { hp: 5, list: [] } }] });
    expect(await r.json()).toMatchObject({ version: 1 });
    r = await api('POST', '/api/patch', { clientId: 'c1', ops: [{ op: 'set', path: ['hp'], value: 7 }, { op: 'set', path: ['x'], value: 1 }] });
    expect(await r.json()).toMatchObject({ version: 2 });
    r = await api('GET', '/api/state');
    expect(await r.json()).toMatchObject({ version: 2, state: { hp: 7, list: [], x: 1 } });
  });

  it('sendet initialen Zustand und Broadcasts per SSE', async () => {
    await api('POST', '/api/patch', { clientId: 'a', ops: [{ op: 'set', path: [], value: { n: 1 } }] });
    const ev = await openEvents();
    expect(await ev.next('state')).toMatchObject({ version: 1, state: { n: 1 }, origin: null });
    const info = await (await api('GET', '/api/info')).json();
    expect(info.clients).toBe(1);
    expect(info.version).toBe(1);
    expect(Array.isArray(info.urls)).toBe(true);

    await api('POST', '/api/patch', { clientId: 'b', ops: [{ op: 'set', path: ['n'], value: 2 }] });
    expect(await ev.next('state')).toMatchObject({ version: 2, state: { n: 2 }, origin: 'b' });
    ev.close();
  });

  it('verarbeitet parallele Patches nacheinander', async () => {
    await api('POST', '/api/patch', { clientId: 'a', ops: [{ op: 'set', path: [], value: { a: 0, b: 0 } }] });
    const rs = await Promise.all([
      api('POST', '/api/patch', { clientId: 'a', ops: [{ op: 'set', path: ['a'], value: 1 }] }),
      api('POST', '/api/patch', { clientId: 'b', ops: [{ op: 'set', path: ['b'], value: 1 }] }),
    ]);
    const versions = (await Promise.all(rs.map((r) => r.json()))).map((j) => j.version).sort();
    expect(versions).toEqual([2, 3]);
    expect(await (await api('GET', '/api/state')).json()).toMatchObject({ version: 3, state: { a: 1, b: 1 } });
  });

  it('lehnt ungültige Patches mit 400 ab', async () => {
    const bad = [
      { clientId: 'a', ops: [{ op: 'set', path: ['__proto__', 'x'], value: 1 }] },
      { clientId: 'a', ops: [{ op: 'set', path: ['constructor'], value: 1 }] },
      { clientId: 'a', ops: [{ op: 'del', path: ['prototype'] }] },
      { clientId: 'a', ops: [{ op: 'move', path: ['a'] }] },
      { clientId: 'a', ops: [{ op: 'set', path: ['a'] }] },
      { clientId: 'a', ops: 'nope' },
      { clientId: 'a', ops: Array.from({ length: 5001 }, () => ({ op: 'set', path: ['a'], value: 1 })) },
      { clientId: 'a', ops: [{ op: 'set', path: Array.from({ length: 33 }, () => 'a'), value: 1 }] },
      { clientId: 'a', ops: [{ op: 'set', path: ['a'], value: JSON.parse('['.repeat(70) + ']'.repeat(70)) }] },
      { clientId: 'a', ops: [{ op: 'ins', path: ['l'], key: 'id', after: null, value: { x: 1 } }] },
      { clientId: 'a', ops: [{ op: 'set', path: [{ key: 'evil', id: 'x' }], value: 1 }] },
    ];
    for (const b of bad) {
      const r = await api('POST', '/api/patch', b);
      expect(r.status).toBe(400);
      expect(typeof (await r.json()).error).toBe('string');
    }
    let r = await fetch(base + '/api/patch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{kaputt' });
    expect(r.status).toBe(400);
    r = await fetch(base + '/api/patch', { method: 'POST', body: '{"ops":[]}' }); // text/plain
    expect(r.status).toBe(415);
    expect((await (await api('GET', '/api/state')).json()).version).toBe(0);
  });

  it('lehnt zu große Anfragen mit 413 ab', async () => {
    // Der Server antwortet sofort und schließt die Verbindung; je nach Timing sieht der Client dann EPIPE.
    const r = await api('POST', '/api/patch', { clientId: 'a', ops: [{ op: 'set', path: ['x'], value: 'x'.repeat(1024 * 1024 + 10) }] })
      .catch((e) => ({ status: e.cause?.code === 'EPIPE' || e.cause?.code === 'ECONNRESET' ? 413 : e }));
    expect(r.status).toBe(413);
    expect((await (await api('GET', '/api/state')).json()).version).toBe(0);
  });

  it('speichert den Zustand dauerhaft', async () => {
    await api('POST', '/api/patch', { clientId: 'a', ops: [{ op: 'set', path: [], value: { keep: true } }] });
    await api('POST', '/api/secrets/c1/pin', { pin: '1234' });
    await app.close();
    expect(existsSync(path.join(dataDir, 'state.json'))).toBe(true);
    const raw = readFileSync(path.join(dataDir, 'secrets.json'), 'utf8');
    expect(raw).not.toContain('1234');
    await start();
    expect(await (await api('GET', '/api/state')).json()).toMatchObject({ version: 1, state: { keep: true } });
    expect(await (await api('GET', '/api/secrets')).json()).toEqual({ c1: { hasPin: true, locked: false } });
    const u = await api('POST', '/api/secrets/c1/unlock', { pin: '1234' });
    expect(u.status).toBe(200);
  });
});

describe('Pakete, Idempotenz, Erst-Upload', () => {
  const post = (body) => api('POST', '/api/patch', { clientId: 'c', ...body });

  it('wendet ein wiederholt gesendetes Paket nur einmal an', async () => {
    await post({ batches: [{ id: 'b0', ops: [{ op: 'set', path: [], value: { log: [] } }] }] });
    const ins = { op: 'ins', path: ['log'], key: 'id', after: null, value: { id: 'e1', text: 'x' } };
    const counter = { op: 'set', path: ['n'], value: 1 };
    let r = await (await post({ batches: [{ id: 'b1', ops: [ins, counter] }] })).json();
    expect(r.version).toBe(2);
    r = await (await post({ batches: [{ id: 'b1', ops: [ins, counter] }, { id: 'b2', ops: [{ op: 'set', path: ['m'], value: 2 }] }] })).json();
    expect(r.version).toBe(3);
    const st = await (await api('GET', '/api/state')).json();
    expect(st).toMatchObject({ version: 3, state: { log: [{ id: 'e1', text: 'x' }], n: 1, m: 2 } });
  });

  it('lehnt einzelne ungültige Pakete ab und wendet die übrigen an', async () => {
    const r = await (await post({ batches: [
      { id: 'ok1', ops: [{ op: 'set', path: [], value: { a: 1 } }] },
      { id: 'bad', ops: [{ op: 'set', path: ['__proto__'], value: 1 }] },
      { id: 'ok2', ops: [{ op: 'set', path: ['b'], value: 2 }] },
    ] })).json();
    expect(r.rejected).toEqual(['bad']);
    expect((await (await api('GET', '/api/state')).json()).state).toEqual({ a: 1, b: 2 });
  });

  it('Erst-Upload nur auf leeren Server; sonst Ablehnung mit aktuellem Stand', async () => {
    let r = await (await post({ batches: [{ id: 'i1', init: true, ops: [{ op: 'set', path: [], value: { from: 'laptop' } }] }] })).json();
    expect(r.rejected).toBeUndefined();
    r = await (await post({ batches: [{ id: 'i2', init: true, ops: [{ op: 'set', path: [], value: { from: 'handy' } }] }] })).json();
    expect(r.rejected).toEqual(['i2']);
    expect(r.state).toEqual({ from: 'laptop' });
    expect(r.version).toBe(1);
  });

  it('merkt sich angewendete Pakete über einen Neustart und meldet eine neue Instanz', async () => {
    const before = (await (await api('GET', '/api/state')).json()).instance;
    await post({ batches: [{ id: 'p1', ops: [{ op: 'set', path: [], value: { k: 1 } }] }] });
    await app.close();
    await start();
    const st = await (await api('GET', '/api/state')).json();
    expect(st.instance).not.toBe(before);
    const r = await (await post({ batches: [{ id: 'p1', ops: [{ op: 'set', path: [], value: { k: 1 } }] }] })).json();
    expect(r.version).toBe(1);
  });

  it('legt eine beschädigte state.json beiseite', async () => {
    await app.close();
    writeFileSync(path.join(dataDir, 'state.json'), '{kaputt');
    const err = console.error;
    console.error = () => {};
    try { await start(); } finally { console.error = err; }
    expect((await (await api('GET', '/api/state')).json()).state).toBe(null);
    const { readdirSync } = await import('node:fs');
    expect(readdirSync(dataDir).some((f) => f.startsWith('state.json.corrupt-'))).toBe(true);
  });
});

describe('Verdeckte Initiative', () => {
  const combatState = (extra = {}) => ({
    version: 1, characters: [],
    combat: {
      id: 'k1', round: 1, phase: 'initiative', monsters: [],
      characters: [
        { characterId: 'a', initiative: null, exhausted: false },
        { characterId: 'b', initiative: null, exhausted: false },
        { characterId: 'z', initiative: null, exhausted: true },
      ],
      ...extra,
    },
  });
  const chars = async () => (await (await api('GET', '/api/state')).json()).state.combat.characters;

  it('hält Werte geheim und deckt erst auf, wenn alle gewählt haben', async () => {
    await api('POST', '/api/patch', { clientId: 'x', ops: [{ op: 'set', path: [], value: combatState() }] });
    const ev = await openEvents();
    await ev.next('state');

    expect((await api('POST', '/api/initiative/a', { value: 42 })).status).toBe(204);
    const msg = await ev.next('state');
    expect(JSON.stringify(msg.state)).not.toContain(':42');
    expect(msg.state.combat.characters[0]).toMatchObject({ initiative: null, initiativeSealed: true });
    await app.flush();
    const saved = JSON.parse(readFileSync(path.join(dataDir, 'state.json'), 'utf8'));
    expect(saved.state.combat.characters[0].initiative).toBe(null);
    expect(saved.sealed).toEqual([['k1|1|a', 42]]); // übersteht einen Neustart, liegt aber nicht im Zustand

    // Ändern vor dem Aufdecken ist erlaubt.
    expect((await api('POST', '/api/initiative/a', { value: 17 })).status).toBe(204);
    expect((await api('POST', '/api/initiative/z', { value: 5 })).status).toBe(404);  // erschöpft
    expect((await api('POST', '/api/initiative/a', { value: 100 })).status).toBe(400);

    expect((await api('POST', '/api/initiative/b', { value: 8 })).status).toBe(204);
    const [a, b] = await chars();
    expect(a).toMatchObject({ initiative: 17, initiativeSealed: true });
    expect(b).toMatchObject({ initiative: 8, initiativeSealed: true });

    // Nach dem Aufdecken nicht mehr verdeckt änderbar.
    expect((await api('POST', '/api/initiative/a', { value: 3 })).status).toBe(409);
    ev.close();
  });

  it('deckt auf, wenn der letzte Wartende erschöpft wird, und verwirft Werte alter Runden', async () => {
    await api('POST', '/api/patch', { clientId: 'x', ops: [{ op: 'set', path: [], value: combatState() }] });
    await api('POST', '/api/initiative/a', { value: 30 });
    await api('POST', '/api/patch', { clientId: 'x', ops: [
      { op: 'set', path: ['combat', 'characters', { key: 'characterId', id: 'b' }, 'exhausted'], value: true },
    ] });
    expect((await chars())[0].initiative).toBe(30);

    // Neue Runde: Markierung ohne Wert auf dem Server wird zurückgesetzt.
    await api('POST', '/api/patch', { clientId: 'x', ops: [{ op: 'set', path: [], value: combatState() }] });
    await api('POST', '/api/initiative/a', { value: 11 });
    await api('POST', '/api/patch', { clientId: 'x', ops: [{ op: 'set', path: ['combat', 'round'], value: 2 }] });
    await api('POST', '/api/patch', { clientId: 'x', ops: [
      { op: 'set', path: ['combat', 'characters', { key: 'characterId', id: 'b' }, 'initiativeSealed'], value: true },
    ] });
    const [a, b] = await chars();
    expect(a).toMatchObject({ initiative: null, initiativeSealed: false });
    expect(b).toMatchObject({ initiative: null, initiativeSealed: false });
  });

  it('außerhalb der Initiativephase abgelehnt', async () => {
    await api('POST', '/api/patch', { clientId: 'x', ops: [{ op: 'set', path: [], value: combatState({ phase: 'acting' }) }] });
    expect((await api('POST', '/api/initiative/a', { value: 5 })).status).toBe(409);
  });
});

describe('Schutz vor fremden Webseiten', () => {
  it('lehnt fremde Herkunft, fremde Hosts und Nicht-JSON ab', async () => {
    const body = JSON.stringify({ ops: [{ op: 'set', path: [], value: null }] });
    let r = await rawRequest('POST', '/api/patch', { 'Content-Type': 'application/json', Origin: 'http://evil.example' }, body);
    expect(r.status).toBe(403);
    r = await rawRequest('GET', '/api/state', { Host: 'evil.example:5180' });
    expect(r.status).toBe(403);
    r = await rawRequest('POST', '/api/secrets/c1/reset', { 'Content-Type': 'text/plain' }, '');
    expect(r.status).toBe(415);
    const port = app.server.address().port;
    r = await rawRequest('POST', '/api/patch', { 'Content-Type': 'application/json', Origin: `http://127.0.0.1:${port}` }, body);
    expect(r.status).toBe(200);
    r = await rawRequest('GET', '/api/state', { Host: `192.168.1.20:${port}` });
    expect(r.status).toBe(200);
  });
});

describe('Geheimnisse', () => {
  const secretValues = { personalQuest: 'Rache am Kult', battleGoal: 'Pazifist', notes: 'geheim!' };

  it('PIN setzen, Fehlversuche, Sperre, Entsperren, Speichern, Reset', async () => {
    expect(await (await api('GET', '/api/secrets')).json()).toEqual({});
    expect((await api('POST', '/api/secrets/c1/pin', { pin: '12' })).status).toBe(400);
    expect((await api('POST', '/api/secrets/c1/pin', { pin: 'abcd' })).status).toBe(400);
    expect((await api('POST', '/api/secrets/c1/unlock', { pin: '1234' })).status).toBe(403);

    const ev = await openEvents();
    await ev.next('state');
    expect((await api('POST', '/api/secrets/c1/pin', { pin: '1234' })).status).toBe(204);
    expect(await ev.next('secrets')).toEqual({ c1: { hasPin: true, locked: false } });

    // PIN ändern ohne alte PIN -> 403
    expect((await api('POST', '/api/secrets/c1/pin', { pin: '5678' })).status).toBe(403);

    // Entsperren und speichern
    let r = await api('POST', '/api/secrets/c1/unlock', { pin: '1234' });
    expect(r.status).toBe(200);
    const { token, secrets } = await r.json();
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(secrets).toEqual({ personalQuest: '', battleGoal: '', notes: '' });
    expect((await api('PUT', '/api/secrets/c1', { token, secrets: secretValues })).status).toBe(204);
    expect((await api('PUT', '/api/secrets/c1', { token: 'f'.repeat(64), secrets: secretValues })).status).toBe(401);
    expect((await api('PUT', '/api/secrets/c2', { token, secrets: secretValues })).status).toBe(401);

    r = await api('POST', '/api/secrets/c1/unlock', { pin: '1234' });
    expect((await r.json()).secrets).toEqual(secretValues);

    // Geheimnisse nie im Zustand oder SSE
    await api('POST', '/api/patch', { clientId: 'a', ops: [{ op: 'set', path: [], value: { characters: [] } }] });
    const stateText = await (await api('GET', '/api/state')).text();
    expect(stateText).not.toContain('Rache');
    const st = await ev.next('state');
    expect(JSON.stringify(st)).not.toContain('Rache');
    expect(JSON.stringify(ev.raw())).not.toContain('Rache');

    // PIN ändern mit alter PIN
    expect((await api('POST', '/api/secrets/c1/pin', { pin: '5678', oldPin: '0000' })).status).toBe(403);
    expect((await api('POST', '/api/secrets/c1/pin', { pin: '5678', oldPin: '1234' })).status).toBe(204);
    r = await api('POST', '/api/secrets/c1/unlock', { pin: '5678' });
    expect((await r.json()).secrets).toEqual(secretValues);

    // Reset löscht PIN und Geheimnisse, alte Tokens ungültig
    expect((await api('POST', '/api/secrets/c1/reset')).status).toBe(204);
    expect(await ev.next('secrets')).toEqual({});
    expect((await api('PUT', '/api/secrets/c1', { token, secrets: secretValues })).status).toBe(401);
    expect((await api('POST', '/api/secrets/c1/pin', { pin: '1111' })).status).toBe(204);
    r = await api('POST', '/api/secrets/c1/unlock', { pin: '1111' });
    expect((await r.json()).secrets).toEqual({ personalQuest: '', battleGoal: '', notes: '' });
    ev.close();
  });

  it('sperrt nach 5 Fehlversuchen', async () => {
    await api('POST', '/api/secrets/c1/pin', { pin: '1234' });
    for (let i = 0; i < 4; i++) {
      const r = await api('POST', '/api/secrets/c1/unlock', { pin: '9999' });
      expect(r.status).toBe(403);
      expect((await r.json()).retryAfter).toBeUndefined();
    }
    let r = await api('POST', '/api/secrets/c1/unlock', { pin: '9999' });
    expect(r.status).toBe(403);
    expect((await r.json()).retryAfter).toBeGreaterThan(0);
    // Auch die richtige PIN wird jetzt abgelehnt
    r = await api('POST', '/api/secrets/c1/unlock', { pin: '1234' });
    expect(r.status).toBe(403);
    const body = await r.json();
    expect(body.retryAfter).toBeGreaterThan(0);
    expect(body.retryAfter).toBeLessThanOrEqual(60);
    expect(await (await api('GET', '/api/secrets')).json()).toEqual({ c1: { hasPin: true, locked: true } });
  });

  it('parallele Versuche umgehen die Sperre nicht', async () => {
    await api('POST', '/api/secrets/c1/pin', { pin: '1234' });
    const guesses = Array.from({ length: 30 }, (_, i) => String(5000 + i));
    const rs = await Promise.all(guesses.map((pin) => api('POST', '/api/secrets/c1/unlock', { pin })));
    const bodies = await Promise.all(rs.map((r) => r.json()));
    expect(rs.every((r) => r.status === 403)).toBe(true);
    // höchstens 4 „normale“ Fehlversuche, der Rest läuft in die Sperre
    expect(bodies.filter((b) => b.retryAfter === undefined).length).toBeLessThanOrEqual(4);
    expect((await api('POST', '/api/secrets/c1/unlock', { pin: '1234' })).status).toBe(403);
  });

  it('PIN-Wechsel und Sperren beenden bestehende Sitzungen', async () => {
    await api('POST', '/api/secrets/c1/pin', { pin: '1234' });
    const t1 = (await (await api('POST', '/api/secrets/c1/unlock', { pin: '1234' })).json()).token;
    const t2 = (await (await api('POST', '/api/secrets/c1/unlock', { pin: '1234' })).json()).token;
    const s = { personalQuest: 'a', battleGoal: '', notes: '' };
    expect((await api('POST', '/api/secrets/c1/lock', { token: t1 })).status).toBe(204);
    expect((await api('PUT', '/api/secrets/c1', { token: t1, secrets: s })).status).toBe(401);
    expect((await api('PUT', '/api/secrets/c1', { token: t2, secrets: s })).status).toBe(204);
    expect((await api('POST', '/api/secrets/c1/pin', { pin: '5678', oldPin: '1234' })).status).toBe(204);
    expect((await api('PUT', '/api/secrets/c1', { token: t2, secrets: s })).status).toBe(401);
  });

  it('kürzt zu lange Texte', async () => {
    await api('POST', '/api/secrets/c1/pin', { pin: '1234' });
    const { token } = await (await api('POST', '/api/secrets/c1/unlock', { pin: '1234' })).json();
    await api('PUT', '/api/secrets/c1', { token, secrets: { personalQuest: 'x'.repeat(6000), battleGoal: '', notes: '' } });
    const { secrets } = await (await api('POST', '/api/secrets/c1/unlock', { pin: '1234' })).json();
    expect(secrets.personalQuest.length).toBe(5000);
    expect((await api('PUT', '/api/secrets/c1', { token, secrets: { notes: 5 } })).status).toBe(400);
  });
});

describe('Statische Dateien', () => {
  it('liefert Dateien, SPA-Fallback und schützt vor Path-Traversal', async () => {
    let r = await rawGet('/assets/app.js');
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toContain('text/javascript');
    expect(r.body).toBe('console.log(1)');

    r = await rawGet('/');
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toContain('text/html');
    expect(r.headers['cache-control']).toBe('no-store');

    r = await rawGet('/kampagne/irgendwas');
    expect(r.status).toBe(200);
    expect(r.body).toContain('<title>App</title>');

    for (const p of ['/../package.json', '/%2e%2e/package.json', '/assets/..%2f..%2fpackage.json', '/..%5cpackage.json', '/assets/']) {
      r = await rawGet(p);
      expect(r.body).not.toContain('leak');
    }

    r = await rawGet('/api/gibtsnicht');
    expect(r.status).toBe(404);
    expect(JSON.parse(r.body).error).toBeTruthy();
  });
});
