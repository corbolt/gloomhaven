import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./sync', () => ({
  getSyncStatus: () => ({ mode: 'local', online: true, pending: 0 }),
  onServerEvent: () => () => {},
}));

import { LOCAL_KEY, LOCAL_LOCK_KEY, SecretsError, _resetLockouts, getStatus, reset, save, setPin, unlock } from './secrets';

beforeAll(async () => {
  if (!globalThis.crypto?.subtle) {
    // Node 18 ohne globales Web Crypto: aus node:crypto nachrüsten (ohne @types/node).
    const mod = 'node:crypto';
    const { webcrypto } = (await import(/* @vite-ignore */ mod)) as { webcrypto: Crypto };
    Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });
  }
  if (typeof globalThis.localStorage === 'undefined') {
    const mem = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => mem.get(k) ?? null,
        setItem: (k: string, v: string) => { mem.set(k, String(v)); },
        removeItem: (k: string) => { mem.delete(k); },
        clear: () => mem.clear(),
      },
    });
  }
});

beforeEach(() => {
  localStorage.clear();
  _resetLockouts();
});

const sample = { personalQuest: 'Rache am Kult', battleGoal: 'Pazifist', notes: 'geheim' };

describe('secrets (lokal)', () => {
  it('verschlüsselt, entsperrt und speichert', async () => {
    expect(await getStatus()).toEqual({});
    await setPin('c1', '1234');
    expect(await getStatus()).toEqual({ c1: { hasPin: true, locked: false } });

    const { session, secrets } = await unlock('c1', '1234');
    expect(secrets).toEqual({ personalQuest: '', battleGoal: '', notes: '' });
    await save('c1', session, sample);

    const raw = localStorage.getItem(LOCAL_KEY)!;
    expect(raw).not.toContain('Rache');
    expect(raw).not.toContain('1234');

    expect((await unlock('c1', '1234')).secrets).toEqual(sample);
  });

  it('PIN ändern behält die Geheimnisse und verlangt die alte PIN', async () => {
    await setPin('c1', '1234');
    const { session } = await unlock('c1', '1234');
    await save('c1', session, sample);

    await expect(setPin('c1', '5678')).rejects.toBeInstanceOf(SecretsError);
    await expect(setPin('c1', '5678', '0000')).rejects.toThrow('Falsche PIN');
    await setPin('c1', '5678', '1234');

    await expect(unlock('c1', '1234')).rejects.toThrow('Falsche PIN');
    expect((await unlock('c1', '5678')).secrets).toEqual(sample);
    // alte Sitzung ist nach PIN-Wechsel ungültig
    await expect(save('c1', session, sample)).rejects.toMatchObject({ code: 'expired' });
  });

  it('sperrt nach 5 Fehlversuchen für 60 s', async () => {
    await setPin('c1', '1234');
    for (let i = 0; i < 4; i++) {
      await expect(unlock('c1', '9999')).rejects.toMatchObject({ code: 'pin' });
    }
    const err = await unlock('c1', '9999').catch((e) => e);
    expect(err).toBeInstanceOf(SecretsError);
    expect(err.code).toBe('locked');
    expect(err.retryAfter).toBe(60);

    // Sperre liegt im localStorage und übersteht damit ein Neuladen
    expect(localStorage.getItem(LOCAL_LOCK_KEY)).toContain('c1');

    // auch die richtige PIN wird während der Sperre abgelehnt
    await expect(unlock('c1', '1234')).rejects.toMatchObject({ code: 'locked' });
    expect((await getStatus()).c1.locked).toBe(true);

    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 61_000);
    try {
      expect((await unlock('c1', '1234')).secrets.notes).toBe('');
    } finally {
      vi.useRealTimers();
    }
  }, 30_000);

  it('parallele Versuche umgehen die lokale Sperre nicht', async () => {
    await setPin('c1', '1234');
    const errs = await Promise.all(Array.from({ length: 12 }, (_, i) => unlock('c1', String(5000 + i)).catch((e) => e)));
    expect(errs.filter((e) => e.code === 'pin').length).toBeLessThanOrEqual(4);
    await expect(unlock('c1', '1234')).rejects.toMatchObject({ code: 'locked' });
  }, 30_000);

  it('reset löscht PIN und Geheimnisse; ungültige PINs werden abgelehnt', async () => {
    await expect(setPin('c1', '12')).rejects.toMatchObject({ code: 'invalid' });
    await expect(setPin('c1', '12345a')).rejects.toMatchObject({ code: 'invalid' });
    await setPin('c1', '12345678');
    await reset('c1');
    expect(await getStatus()).toEqual({});
    await expect(unlock('c1', '12345678')).rejects.toBeInstanceOf(SecretsError);
  });
});
