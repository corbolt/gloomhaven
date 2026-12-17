import { useMemo, useState } from 'react';
import { useStore } from '../../lib/store';
import { Empty } from '../../components/ui';
import PartyHeader from './PartyHeader';
import CharacterCard from './CharacterCard';
import CreateCharacterModal from './CreateCharacterModal';
import CharacterDetail from './CharacterDetail';
import { findClass } from './characterUtils';
import { useMyCharacterId } from '../../lib/device';
import './characters.css';

export default function CharactersPage() {
  const characters = useStore((s) => s.characters);
  const classes = useStore((s) => s.classes);
  const combat = useStore((s) => s.combat);
  const myCharacterId = useMyCharacterId();
  const [showRetired, setShowRetired] = useState(false);
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);

  const retiredCount = useMemo(() => characters.filter((c) => c.retired).length, [characters]);
  const visible = useMemo(
    () => characters
      .filter((c) => showRetired || !c.retired)
      .sort((a, b) => Number(b.id === myCharacterId) - Number(a.id === myCharacterId)
        || Number(a.retired) - Number(b.retired) || a.createdAt - b.createdAt),
    [characters, showRetired, myCharacterId],
  );
  const combatIds = useMemo(() => new Set(combat?.characters.map((c) => c.characterId) ?? []), [combat]);

  return (
    <div>
      <PartyHeader />
      <div className="row section">
        <h2 style={{ margin: 0 }}>Charaktere</h2>
        <span className="badge">{characters.length - retiredCount} aktiv</span>
        <div className="spacer" />
        {retiredCount > 0 && (
          <label className="row" style={{ flexDirection: 'row', gap: '.4rem' }}>
            <input type="checkbox" checked={showRetired} onChange={(e) => setShowRetired(e.target.checked)} />
            Ruhestand anzeigen ({retiredCount})
          </label>
        )}
        <button className="btn btn-primary" onClick={() => setCreating(true)}>+ Neuer Charakter</button>
      </div>

      {visible.length === 0 ? (
        <Empty>
          {characters.length === 0
            ? 'Noch keine Charaktere. Lege deinen ersten Söldner an!'
            : 'Alle Charaktere sind im Ruhestand.'}
        </Empty>
      ) : (
        <div className="grid">
          {visible.map((c) => (
            <CharacterCard key={c.id} character={c} cls={findClass(classes, c.classId)}
              inCombat={combatIds.has(c.id)} isMine={c.id === myCharacterId} onOpen={() => setSelected(c.id)} />
          ))}
        </div>
      )}

      <CreateCharacterModal open={creating} onClose={() => setCreating(false)} onCreated={(id) => setSelected(id)} />
      <CharacterDetail characterId={selected} onClose={() => setSelected(null)} />
    </div>
  );
}
