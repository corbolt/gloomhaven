import type { Condition } from '../../lib/types';
import { CONDITIONS } from '../../lib/rules';

export default function ConditionToggles({ value, onToggle, compact }: {
  value: Condition[]; onToggle: (c: Condition) => void; compact?: boolean;
}) {
  return (
    <div className={`cond-list ${compact ? 'compact' : ''}`}>
      {CONDITIONS.map((c) => {
        const on = value.includes(c.key);
        return (
          <button
            key={c.key}
            type="button"
            className={`cond-btn ${on ? 'on' : ''} ${c.positive ? 'positive' : 'negative'}`}
            title={c.label}
            aria-pressed={on}
            onClick={() => onToggle(c.key)}
          >
            <span className="cond-icon">{c.icon}</span>
            {!compact && <span className="cond-label">{c.label}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Kompakte Anzeige nur der aktiven Zustände. */
export function ActiveConditions({ value }: { value: Condition[] }) {
  if (!value.length) return null;
  return (
    <span className="cond-active">
      {CONDITIONS.filter((c) => value.includes(c.key)).map((c) => (
        <span key={c.key} title={c.label}>{c.icon}</span>
      ))}
    </span>
  );
}
