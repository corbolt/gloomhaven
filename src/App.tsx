import { useState } from 'react';
import CharactersPage from './features/characters/CharactersPage';
import CombatPage from './features/combat/CombatPage';
import SettingsPage from './features/settings/SettingsPage';
import TouchHints from './components/TouchHints';
import { useStore } from './lib/store';
import { useSyncStatus } from './lib/sync';

const TABS = ['characters', 'combat', 'settings'] as const;
type Tab = (typeof TABS)[number];

function initialTab(): Tab {
  const h = location.hash.slice(1);
  return (TABS as readonly string[]).includes(h) ? (h as Tab) : 'characters';
}

function SyncBadge() {
  const { mode, online, pending, clients } = useSyncStatus();
  if (mode === 'local') return <span className="sync-badge muted small" title="Kein Server – Daten nur in diesem Browser">lokal – nur dieses Gerät</span>;
  if (mode === 'connecting') return <span className="sync-badge small" role="status">🟡 verbinde…</span>;
  if (!online) {
    return (
      <span className="sync-badge small" role="status">
        🔴 offline{pending > 0 && ` – Änderungen werden nachgereicht (${pending})`}
      </span>
    );
  }
  return (
    <span className="sync-badge small" role="status">
      🟢 verbunden{clients !== undefined && ` (${clients} ${clients === 1 ? 'Gerät' : 'Geräte'})`}
    </span>
  );
}

export default function App() {
  const [tab, setTab] = useState<Tab>(initialTab);
  const inCombat = useStore((s) => s.combat !== null);
  const go = (t: Tab) => { setTab(t); history.replaceState(null, '', `#${t}`); };

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">⚔️ Gloomhaven Companion</div>
        <SyncBadge />
        <nav className="tabs">
          <button className={`tab ${tab === 'characters' ? 'active' : ''}`} onClick={() => go('characters')}>Charaktere</button>
          <button className={`tab ${tab === 'combat' ? 'active' : ''}`} onClick={() => go('combat')}>
            Kampf{inCombat && ' •'}
          </button>
          <button className={`tab ${tab === 'settings' ? 'active' : ''}`} onClick={() => go('settings')}>Daten</button>
        </nav>
      </header>
      <main>
        {tab === 'characters' && <CharactersPage />}
        {tab === 'combat' && <CombatPage />}
        {tab === 'settings' && <SettingsPage />}
      </main>
      <TouchHints />
    </div>
  );
}
