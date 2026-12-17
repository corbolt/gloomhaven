import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { ModifierCard } from '../../lib/types';
import { useStore, update } from '../../lib/store';
import { Modal, Stepper } from '../../components/ui';
import DeckEditor from '../decks/DeckEditor';
import PerksEditor from './PerksEditor';
import ItemsEditor from './ItemsEditor';
import CheckmarksTracker from './CheckmarksTracker';
import SecretsPanel from './SecretsPanel';
import { reset as resetSecrets } from '../../lib/secrets';
import { setMyCharacterId, useMyCharacterId } from '../../lib/device';
import { MAX_CHECKMARKS, characterStats, findClass, updateCharacter } from './characterUtils';

export default function CharacterDetail({ characterId, onClose }: { characterId: string | null; onClose: () => void }) {
  const character = useStore((s) => (characterId ? s.characters.find((c) => c.id === characterId) : undefined));
  const classes = useStore((s) => s.classes);
  const combat = useStore((s) => s.combat);
  const myCharacterId = useMyCharacterId();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteBlocked, setDeleteBlocked] = useState(false);
  const [showDeck, setShowDeck] = useState(false);
  const openLevel = useRef<number | null>(null);

  const cls = character ? findClass(classes, character.classId) : null;
  const st = character && cls ? characterStats(character, cls) : null;

  // Stufe beim Öffnen merken, um einen Stufenaufstieg anzuzeigen.
  useEffect(() => {
    openLevel.current = st ? st.level : null;
    setConfirmDelete(false);
    setDeleteBlocked(false);
    setShowDeck(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [characterId]);

  if (!characterId || !character || !cls || !st) return null;

  const id = character.id;
  const inCombat = !!combat?.characters.some((c) => c.characterId === id);
  const leveledUp = openLevel.current !== null && st.level > openLevel.current;
  const perkDiff = st.perksAvailable - st.perksTicked;

  const addXp = (n: number) => updateCharacter(id, (c) => { c.xp = Math.max(0, c.xp + n); });
  const addGold = (n: number) => updateCharacter(id, (c) => { c.gold = Math.max(0, c.gold + n); });

  const doDelete = () => {
    if (inCombat) { setDeleteBlocked(true); return; }
    if (!confirmDelete) { setConfirmDelete(true); return; }
    update((s) => { s.characters = s.characters.filter((c) => c.id !== id); });
    // Geheimnisse mitlöschen (best effort) und Gerätezuordnung lösen.
    resetSecrets(id).catch(() => {});
    if (myCharacterId === id) setMyCharacterId(null);
    onClose();
  };

  return (
    <Modal open onClose={onClose}
      title={<span className="row" style={{ gap: '.5rem' }}>
        <span className="class-dot" style={{ '--class-color': cls.color } as CSSProperties} />
        {character.name || 'Ohne Namen'}
        <span className="badge">{cls.name} · Stufe {st.level}</span>
      </span>}
      footer={<>
        <button className="btn btn-danger" onClick={doDelete}>
          {confirmDelete ? 'Wirklich löschen?' : 'Löschen'}
        </button>
        {confirmDelete && <button className="btn btn-ghost" onClick={() => setConfirmDelete(false)}>Abbrechen</button>}
        <div className="spacer" />
        <button className="btn btn-primary" onClick={onClose}>Fertig</button>
      </>}>
      {deleteBlocked && (
        <div className="levelup" style={{ borderColor: 'var(--danger)', color: '#f2a196' }}>
          Dieser Charakter nimmt am laufenden Kampf teil und kann nicht gelöscht werden. Beende zuerst den Kampf.
        </div>
      )}
      {character.retired && <div className="retired-banner">Dieser Charakter ist im Ruhestand.</div>}

      <label>
        Name
        <input value={character.name}
          onChange={(e) => { const v = e.target.value; updateCharacter(id, (c) => { c.name = v; }); }} />
      </label>
      <label>
        Klasse
        <select value={classes.some((c) => c.id === character.classId) ? character.classId : ''}
          onChange={(e) => { const v = e.target.value; if (v) updateCharacter(id, (c) => { c.classId = v; }); }}>
          {!classes.some((c) => c.id === character.classId) && <option value="">– Klasse wählen –</option>}
          {classes.map((c) => <option key={c.id} value={c.id}>{c.name}{c.custom ? ' (eigene)' : ''}</option>)}
        </select>
      </label>
      {inCombat && (
        <div className="small muted">Im laufenden Kampf bleiben die Max. TP unverändert; die neue Klasse gilt ab dem nächsten Kampf.</div>
      )}
      <div className="row small muted">
        <span>❤️ Max. TP {st.maxHp}</span>
        <span>🂠 Handkarten {cls.handSize}</span>
        {inCombat && <span className="badge">⚔️ Im Kampf</span>}
      </div>
      <label className="row" style={{ flexDirection: 'row', color: 'var(--text)', fontSize: '1rem' }}>
        <input type="checkbox" checked={myCharacterId === id}
          onChange={(e) => setMyCharacterId(e.target.checked ? id : null)} />
        Das ist mein Charakter (auf diesem Gerät)
      </label>

      <div className="detail-section">
        <h3>Erfahrung</h3>
        {leveledUp && (
          <div className="levelup">⬆ Stufenaufstieg auf Stufe {st.level}! Max. TP jetzt {st.maxHp} – neuen Vorteil wählen.</div>
        )}
        <div className="row">
          <Stepper value={character.xp} min={0} size="lg" label="EP"
            onChange={(v) => updateCharacter(id, (c) => { c.xp = v; })} />
          <div className="row" style={{ gap: '.35rem' }}>
            {[1, 5, 10].map((n) => <button key={n} className="btn btn-sm" onClick={() => addXp(n)}>+{n}</button>)}
          </div>
        </div>
        <div className="xpbar"><div className="xpbar-fill" style={{ width: `${st.progress * 100}%` }} /></div>
        <div className="small muted">
          {st.nextXp === null
            ? 'Maximalstufe erreicht.'
            : `Stufe ${st.level} · noch ${st.nextXp - character.xp} EP bis Stufe ${st.level + 1} (${st.nextXp} EP)`}
        </div>
      </div>

      <div className="detail-section">
        <h3>Gold</h3>
        <div className="row">
          <Stepper value={character.gold} min={0} size="lg" label="🪙"
            onChange={(v) => updateCharacter(id, (c) => { c.gold = v; })} />
          <div className="row" style={{ gap: '.35rem' }}>
            {[-10, -5, 5, 10].map((n) => (
              <button key={n} className="btn btn-sm" onClick={() => addGold(n)}>{n > 0 ? `+${n}` : `−${-n}`}</button>
            ))}
          </div>
        </div>
      </div>

      <div className="detail-section">
        <h3>Kampfziele</h3>
        <CheckmarksTracker value={Math.min(MAX_CHECKMARKS, character.checkmarks)}
          onChange={(v) => updateCharacter(id, (c) => { c.checkmarks = Math.min(MAX_CHECKMARKS, Math.max(0, v)); })} />
      </div>

      <div className="detail-section">
        <div className="row">
          <h3>Vorteile</h3>
          <div className="spacer" />
          <span className={`small ${perkDiff > 0 ? 'hint-warn' : perkDiff < 0 ? 'hint-warn' : 'hint-ok'}`}>
            {st.perksTicked} von {st.perksAvailable} verfügbaren angekreuzt
            {perkDiff > 0 && ` · ${perkDiff} offen`}
            {perkDiff < 0 && ` · ${-perkDiff} zu viel`}
          </span>
        </div>
        <div className="small muted">Verfügbar = (Stufe − 1) + Häkchen ÷ 3 = {st.level - 1} + {Math.floor(Math.min(MAX_CHECKMARKS, character.checkmarks) / 3)}</div>
        <PerksEditor perks={character.perks}
          onChange={(perks) => updateCharacter(id, (c) => { c.perks = perks; })} />
      </div>

      <div className="detail-section">
        <h3>Gegenstände</h3>
        <ItemsEditor items={character.items}
          onChange={(items) => updateCharacter(id, (c) => { c.items = items; })} />
      </div>

      <div className="detail-section">
        <div className="row">
          <h3>Modifikatordeck</h3>
          <span className="badge">{character.deckCards.length} Karten</span>
          <div className="spacer" />
          <button className="btn btn-sm" onClick={() => setShowDeck((v) => !v)}>{showDeck ? 'Ausblenden' : 'Bearbeiten'}</button>
        </div>
        {showDeck && (
          <DeckEditor cards={character.deckCards}
            onChange={(cards: ModifierCard[]) => updateCharacter(id, (c) => { c.deckCards = cards; })} />
        )}
      </div>

      <div className="detail-section">
        <h3>Notizen</h3>
        <textarea value={character.notes} placeholder="Ereignisse, Erinnerungen … (für alle sichtbar)"
          onChange={(e) => { const v = e.target.value; updateCharacter(id, (c) => { c.notes = v; }); }} />
      </div>

      <SecretsPanel key={id} characterId={id} />

      <div className="detail-section">
        <label className="row" style={{ flexDirection: 'row', color: 'var(--text)', fontSize: '1rem' }}>
          <input type="checkbox" checked={character.retired}
            onChange={(e) => { const v = e.target.checked; updateCharacter(id, (c) => { c.retired = v; }); }} />
          Im Ruhestand
        </label>
      </div>
    </Modal>
  );
}
