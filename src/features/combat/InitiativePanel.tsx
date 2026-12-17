import type { Character, Combat } from '../../lib/types';
import InitiativeInput from './InitiativeInput';
import { updateCombat, startActingPhase } from './combatActions';

export default function InitiativePanel({ combat, characters }: { combat: Combat; characters: Character[] }) {
  const chars = combat.characters.filter((c) => !c.exhausted);
  const groups = combat.monsters.filter((g) => g.standees.length > 0);
  const missing = chars.filter((c) => c.initiative === null).length + groups.filter((g) => g.initiative === null).length;

  return (
    <div className="card">
      <div className="card-head">
        <h3 style={{ margin: 0 }}>Initiative – Runde {combat.round}</h3>
        <span className="spacer" />
        {missing > 0 && <span className="small muted">{missing} fehlen noch</span>}
        <button className="btn btn-primary" onClick={startActingPhase}>▶ Runde starten</button>
      </div>
      <div className="init-grid">
        {chars.map((ch) => (
          <label key={ch.characterId} className="init-row">
            <span>🧙 {characters.find((c) => c.id === ch.characterId)?.name ?? 'Unbekannt'}</span>
            <InitiativeInput value={ch.initiative} onChange={(v) => updateCombat((c) => {
              const t = c.characters.find((x) => x.characterId === ch.characterId);
              if (t) t.initiative = v;
            })} />
          </label>
        ))}
        {groups.map((g) => (
          <label key={g.id} className="init-row monster">
            <span>👹 {g.name}</span>
            <InitiativeInput value={g.initiative} onChange={(v) => updateCombat((c) => {
              const t = c.monsters.find((x) => x.id === g.id);
              if (t) t.initiative = v;
            })} />
          </label>
        ))}
        {chars.length + groups.length === 0 && <p className="muted small">Niemand mehr am Zug.</p>}
      </div>
    </div>
  );
}
