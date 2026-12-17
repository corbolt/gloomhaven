import { useState } from 'react';
import type { Character, Combat, CombatCharacter } from '../../lib/types';
import { useMyCharacterId } from '../../lib/device';
import InitiativeInput from './InitiativeInput';
import { canStartRound, clampInitiative, initiativesRevealed, sealInitiative, startActingPhase, updateCombat } from './combatActions';

/**
 * Initiativephase: Jeder Spieler wählt verdeckt. Erst wenn alle gewählt haben, werden die Werte
 * aufgedeckt und die Monster-Initiativen freigegeben; erst danach lässt sich die Runde starten.
 */
export default function InitiativePanel({ combat, characters }: { combat: Combat; characters: Character[] }) {
  const myId = useMyCharacterId();
  const chars = combat.characters
    .filter((c) => !c.exhausted)
    .toSorted((a, b) => Number(b.characterId === myId) - Number(a.characterId === myId));
  const groups = combat.monsters.filter((g) => g.standees.length > 0);
  const revealed = initiativesRevealed(combat);
  const playersMissing = chars.filter((c) => c.initiativeSealed !== true).length;
  const monstersMissing = groups.filter((g) => g.initiative === null).length;
  const nameOf = (id: string) => characters.find((c) => c.id === id)?.name ?? 'Unbekannt';

  const status = !revealed
    ? `Warte auf ${playersMissing} Spieler`
    : monstersMissing > 0
      ? (monstersMissing === 1 ? '1 Monster-Initiative fehlt' : `${monstersMissing} Monster-Initiativen fehlen`)
      : 'Bereit';

  return (
    <div className="card">
      <div className="card-head">
        <h3 style={{ margin: 0 }}>Initiative – Runde {combat.round}</h3>
        <span className="spacer" />
        <span className="small muted" role="status">{status}</span>
        <button className="btn btn-primary" onClick={startActingPhase} disabled={!canStartRound(combat)}>▶ Runde starten</button>
      </div>

      <p className="small muted init-step">
        {revealed ? '1. Spieler – aufgedeckt' : '1. Spieler wählen verdeckt – aufgedeckt wird, sobald alle gewählt haben.'}
      </p>
      <div className="init-grid">
        {chars.map((ch) => revealed ? (
          <label key={ch.characterId} className="init-row">
            <span>🧙 {nameOf(ch.characterId)}</span>
            <InitiativeInput value={ch.initiative} onChange={(v) => updateCombat((c) => {
              const t = c.characters.find((x) => x.characterId === ch.characterId);
              if (t) t.initiative = v;
            })} />
          </label>
        ) : (
          <SealedRow key={`${combat.round}:${ch.characterId}`} cc={ch} name={nameOf(ch.characterId)} mine={ch.characterId === myId} />
        ))}
        {chars.length === 0 && <p className="muted small">Kein Charakter mehr im Spiel.</p>}
      </div>

      {groups.length > 0 && (
        <>
          <p className="small muted init-step">
            2. Monster {revealed ? '' : '– erst nach dem Aufdecken der Spieler'}
          </p>
          <div className="init-grid">
            {groups.map((g) => (
              <label key={g.id} className={`init-row monster ${revealed ? '' : 'locked'}`}>
                <span>👹 {g.name}</span>
                <InitiativeInput value={g.initiative} disabled={!revealed} onChange={(v) => updateCombat((c) => {
                  const t = c.monsters.find((x) => x.id === g.id);
                  if (t) t.initiative = v;
                })} />
              </label>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** Verdeckte Eingabe für einen Charakter. Der Wert wird nach dem Eintragen nirgends mehr angezeigt. */
function SealedRow({ cc, name, mine }: { cc: CombatCharacter; name: string; mine: boolean }) {
  const sealed = cc.initiativeSealed === true;
  const [editing, setEditing] = useState(mine && !sealed);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (value: number | null) => {
    setBusy(true);
    setError(null);
    try {
      await sealInitiative(cc.characterId, value);
      setText('');
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fehler beim Speichern.');
    } finally {
      setBusy(false);
    }
  };

  const parsed = text === '' ? null : clampInitiative(Number(text));
  const valid = parsed !== null && /^\d{1,2}$/.test(text) && Number(text) >= 1;

  return (
    <div className={`init-row init-sealed ${mine ? 'mine' : ''} ${sealed ? 'done' : ''}`}>
      <span>🧙 {name}{mine && <span className="small muted"> (du)</span>}</span>
      {editing ? (
        <form className="row init-seal-form" onSubmit={(e) => { e.preventDefault(); if (valid) void submit(parsed); }}>
          <input
            className="init-input init-secret"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={2}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="Ini"
            aria-label={`Initiative für ${name} (verdeckt)`}
            value={text}
            disabled={busy}
            autoFocus={mine}
            onChange={(e) => setText(e.target.value.replace(/\D/g, ''))}
          />
          <button type="submit" className="btn btn-sm btn-primary" disabled={!valid || busy}>Verdeckt eintragen</button>
          {(sealed || !mine) && (
            <button type="button" className="btn btn-sm btn-ghost" disabled={busy}
              onClick={() => { setEditing(false); setText(''); setError(null); }}>Abbrechen</button>
          )}
        </form>
      ) : sealed ? (
        <span className="row" style={{ gap: '.4rem' }}>
          <span className="badge init-ok">✓ gewählt</span>
          <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => setEditing(true)}>ändern</button>
        </span>
      ) : (
        <span className="row" style={{ gap: '.4rem' }}>
          <span className="small muted">wählt …</span>
          <button type="button" className="btn btn-sm" onClick={() => setEditing(true)}>eintragen</button>
        </span>
      )}
      {error && <span className="small init-error" role="alert">{error}</span>}
    </div>
  );
}
