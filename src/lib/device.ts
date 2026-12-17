// Geräte-lokale Einstellungen (nicht synchronisiert): z. B. „Mein Charakter“ auf diesem Gerät.
import { useSyncExternalStore } from 'react';

const KEY = 'gloomhaven-device-v1';

interface DevicePrefs { myCharacterId: string | null }

function read(): DevicePrefs {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
    const v = raw ? JSON.parse(raw) : null;
    return { myCharacterId: v && typeof v.myCharacterId === 'string' ? v.myCharacterId : null };
  } catch {
    return { myCharacterId: null };
  }
}

let prefs = read();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function subscribe(l: () => void) {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) { prefs = read(); l(); }
  };
  if (typeof window !== 'undefined') window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(l);
    if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage);
  };
}

export function getMyCharacterId(): string | null {
  return prefs.myCharacterId;
}

export function setMyCharacterId(id: string | null): void {
  prefs = { ...prefs, myCharacterId: id };
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* ignorieren */ }
  emit();
}

/** React-Hook: ID des eigenen Charakters auf diesem Gerät (oder null). */
export function useMyCharacterId(): string | null {
  return useSyncExternalStore(subscribe, getMyCharacterId, getMyCharacterId);
}
