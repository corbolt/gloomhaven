import type { Condition } from '../../lib/types';
import { CONDITIONS } from '../../lib/rules';

export default function ConditionToggles({ value, onToggle, onRefresh, compact }: {
  value: Condition[]; onToggle: (c: Condition) => void;
  /** Aktiven Zustand erneut anwenden (verlängert die Dauer). */
  onRefresh?: (c: Condition) => void;
  compact?: boolean;
}) {
  const refreshable = CONDITIONS.filter((c) => c.expires && value.includes(c.key));
  return (
    <div className={`cond-list ${compact ? 'compact' : ''}`}>
      {CONDITIONS.map((c) => {
        const on = value.includes(c.key);
        return (
          <button
            key={c.key}
            type="button"
            className={`cond-btn ${on ? 'on' : ''} ${c.positive ? 'positive' : 'negative'}`}
            title={`${c.label}: ${c.hint}`}
            aria-label={c.label}
            aria-pressed={on}
            onClick={() => onToggle(c.key)}
          >
            <span className="cond-icon">{c.icon}</span>
            <span className="cond-label">{compact ? c.short : c.label}</span>
          </button>
        );
      })}
      {onRefresh && refreshable.length > 0 && (
        <div className="cond-refresh">
          <span className="small muted">Erneut angewendet (Dauer verlängern):</span>
          {refreshable.map((c) => (
            <button key={c.key} type="button" className="btn btn-sm" onClick={() => onRefresh(c.key)}
              title={`${c.label} erneut anwenden – endet dann erst am Ende des nächsten Zuges`}>
              ↻ {c.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Kompakte Anzeige nur der aktiven Zustände. */
export function ActiveConditions({ value }: { value: Condition[] }) {
  if (!value.length) return null;
  return (
    <span className="cond-active">
      {CONDITIONS.filter((c) => value.includes(c.key)).map((c) => (
        <span key={c.key} title={`${c.label}: ${c.hint}`}>{c.icon}</span>
      ))}
    </span>
  );
}
