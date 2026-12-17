import type { scenarioDerived } from '../../lib/rules';

export default function DerivedValues({ derived, inline }: { derived: ReturnType<typeof scenarioDerived>; inline?: boolean }) {
  const items = [
    ['Monsterstufe', derived.monsterLevel],
    ['Gold/Münze', derived.goldPerCoin],
    ['Fallenschaden', derived.trapDamage],
    ['Bonus-EP', derived.bonusXp],
  ] as const;
  return (
    <div className={`derived ${inline ? 'inline' : ''}`}>
      {items.map(([label, v]) => (
        <span key={label} className="derived-item">
          <span className="derived-label">{label}</span>
          <span className="derived-value">{v}</span>
        </span>
      ))}
    </div>
  );
}
