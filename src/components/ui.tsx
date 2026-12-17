// Gemeinsame UI-Bausteine. Styling über Klassen aus src/index.css.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

export function Stepper({
  value, onChange, min = -Infinity, max = Infinity, step = 1, label, size = 'md',
}: {
  value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number;
  label?: ReactNode; size?: 'sm' | 'md' | 'lg';
}) {
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  return (
    <div className={`stepper stepper-${size}`}>
      {label && <span className="stepper-label">{label}</span>}
      <button type="button" className="btn btn-icon" aria-label="verringern"
        disabled={value <= min} onClick={() => onChange(clamp(value - step))}>−</button>
      <span className="stepper-value">{value}</span>
      <button type="button" className="btn btn-icon" aria-label="erhöhen"
        disabled={value >= max} onClick={() => onChange(clamp(value + step))}>+</button>
    </div>
  );
}

/** Stapel der offenen Modals: nur das oberste reagiert auf Escape. */
const modalStack: object[] = [];

export function Modal({ open, onClose, title, children, footer }: {
  open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode;
}) {
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });
  useEffect(() => {
    if (!open) return;
    const token = {};
    modalStack.push(token);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && modalStack[modalStack.length - 1] === token) onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      const i = modalStack.indexOf(token);
      if (i >= 0) modalStack.splice(i, 1);
    };
  }, [open]);
  if (!open) return null;
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal" role="dialog" aria-modal="true" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Schließen">✕</button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function HpBar({ hp, max }: { hp: number; max: number }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (hp / max) * 100)) : 0;
  const cls = pct <= 25 ? 'low' : pct <= 50 ? 'mid' : 'ok';
  return (
    <div className="hpbar" title={`${hp} / ${max}`}>
      <div className={`hpbar-fill ${cls}`} style={{ width: `${pct}%` }} />
      <span className="hpbar-text">{hp} / {max}</span>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

/** Zahlenfeld, das während der Eingabe leer sein darf; übernimmt den Wert beim Verlassen oder mit Enter. */
export function NumberField({ value, onChange, min = 0, max = 999, className, style, ariaLabel }: {
  value: number; onChange: (v: number) => void; min?: number; max?: number;
  className?: string; style?: CSSProperties; ariaLabel?: string;
}) {
  const [text, setText] = useState(String(value));
  const [prev, setPrev] = useState(value);
  if (prev !== value) { setPrev(value); setText(String(value)); }
  const commit = () => {
    const n = parseInt(text, 10);
    if (Number.isNaN(n)) { setText(String(value)); return; }
    const v = Math.min(max, Math.max(min, n));
    setText(String(v));
    if (v !== value) onChange(v);
  };
  return (
    <input type="number" inputMode="numeric" min={min} max={max} value={text} className={className} style={style}
      aria-label={ariaLabel}
      onChange={(e) => setText(e.target.value)} onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') commit(); }} />
  );
}
