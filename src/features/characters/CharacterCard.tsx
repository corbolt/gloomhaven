import type { CSSProperties } from 'react';
import type { Character, CharacterClass } from '../../lib/types';
import { characterStats } from './characterUtils';

export default function CharacterCard({ character, cls, inCombat, isMine = false, onOpen }: {
  character: Character; cls: CharacterClass; inCombat: boolean; isMine?: boolean; onOpen: () => void;
}) {
  const st = characterStats(character, cls);
  const style = { '--class-color': cls.color } as CSSProperties;
  return (
    <button type="button" className={`card char-card ${character.retired ? 'retired' : ''}`} style={style} onClick={onOpen}>
      <div className="card-head">
        <span className="class-dot" />
        <div className="col" style={{ gap: 0, flex: 1, minWidth: 0 }}>
          <h3>{character.name || 'Ohne Namen'}</h3>
          <span className="muted small">{cls.name}</span>
        </div>
        {isMine && <span className="badge badge-me" title="Mein Charakter auf diesem Gerät">Ich</span>}
        {inCombat && <span className="badge" title="Im aktiven Kampf">⚔️ Kampf</span>}
        {character.retired && <span className="badge">Ruhestand</span>}
        <span className="badge" title="Stufe">Stufe {st.level}</span>
      </div>
      <div className="xpbar" title={st.nextXp === null ? 'Maximalstufe' : `${character.xp} / ${st.nextXp} EP`}>
        <div className="xpbar-fill" style={{ width: `${st.progress * 100}%` }} />
      </div>
      <div className="muted small" style={{ marginTop: '.25rem' }}>
        {st.nextXp === null ? `${character.xp} EP · Maximalstufe` : `${character.xp} / ${st.nextXp} EP (noch ${st.nextXp - character.xp})`}
      </div>
      <div className="char-stats">
        <div className="char-stat"><div className="k">Max. TP</div><div className="v">❤️ {st.maxHp}</div></div>
        <div className="char-stat"><div className="k">Gold</div><div className="v">🪙 {character.gold}</div></div>
        <div className="char-stat"><div className="k">Handkarten</div><div className="v">🂠 {cls.handSize}</div></div>
        <div className="char-stat">
          <div className="k">Vorteile</div>
          <div className={`v ${st.perksAvailable > st.perksTicked ? 'hint-warn' : ''}`}>
            ★ {st.perksTicked}/{st.perksAvailable}
          </div>
        </div>
      </div>
    </button>
  );
}
