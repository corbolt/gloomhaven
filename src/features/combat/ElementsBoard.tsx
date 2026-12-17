import type { Combat } from '../../lib/types';
import { ELEMENTS } from '../../lib/rules';
import { nextElementState, updateCombat } from './combatActions';

const STATE_LABEL = { inert: 'inaktiv', strong: 'stark', waning: 'schwindend' } as const;

export default function ElementsBoard({ elements, compact }: { elements: Combat['elements']; compact?: boolean }) {
  return (
    <div className={`elements-board${compact ? ' compact' : ''}`} role="group" aria-label="Elemente">
      {ELEMENTS.map((el) => {
        const st = elements[el.key];
        return (
          <button
            key={el.key}
            type="button"
            className={`element el-${st}`}
            style={{ ['--el-color' as string]: el.color }}
            title={`${el.label}: ${STATE_LABEL[st]} (tippen zum Wechseln)`}
            aria-label={`${el.label}: ${STATE_LABEL[st]}`}
            onClick={() => updateCombat((c) => { c.elements[el.key] = nextElementState(c.elements[el.key]); })}
          >
            <span className="element-icon">{el.icon}</span>
            {!compact && <span className="element-label">{el.label}</span>}
            {!compact && <span className="element-state">{STATE_LABEL[st]}</span>}
          </button>
        );
      })}
    </div>
  );
}
