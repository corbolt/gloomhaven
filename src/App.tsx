import { useState } from 'react';
import CharactersPage from './features/characters/CharactersPage';
import CombatPage from './features/combat/CombatPage';
import SettingsPage from './features/settings/SettingsPage';
import { useStore } from './lib/store';

const TABS = ['characters', 'combat', 'settings'] as const;
type Tab = (typeof TABS)[number];

function initialTab(): Tab {
  const h = location.hash.slice(1);
  return (TABS as readonly string[]).includes(h) ? (h as Tab) : 'characters';
}

export default function App() {
  const [tab, setTab] = useState<Tab>(initialTab);
  const inCombat = useStore((s) => s.combat !== null);
  const go = (t: Tab) => { setTab(t); history.replaceState(null, '', `#${t}`); };

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">⚔️ Gloomhaven Companion</div>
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
    </div>
  );
}
