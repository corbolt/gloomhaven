import { MAX_CHECKMARKS } from './characterUtils';

/** Kampfziel-Häkchen 0..18 in Dreiergruppen; jede volle Gruppe = 1 Vorteil. */
export default function CheckmarksTracker({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const groups = MAX_CHECKMARKS / 3;
  return (
    <div className="col" style={{ gap: '.4rem' }}>
      <div className="checkmarks">
        {Array.from({ length: groups }, (_, g) => (
          <div key={g} className={`checkmark-group ${value >= (g + 1) * 3 ? 'complete' : ''}`}>
            {[0, 1, 2].map((k) => {
              const i = g * 3 + k;
              const on = i < value;
              return (
                <button key={k} type="button" className={`tick ${on ? 'on' : ''}`} aria-label={`Häkchen ${i + 1}`}
                  onClick={() => onChange(on && i === value - 1 ? i : i + 1)}>
                  {on ? '✓' : ''}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <div className="small muted">
        {value} / {MAX_CHECKMARKS} Häkchen · {Math.floor(value / 3)} Vorteil{Math.floor(value / 3) === 1 ? '' : 'e'} durch Kampfziele
      </div>
    </div>
  );
}
