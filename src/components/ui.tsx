// Gemeinsame UI-Bausteine. Styling über Klassen aus src/index.css.
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';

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

/** Klick außerhalb schließen, wo `closedby="any"` fehlt (Safari): Druck und Loslassen außerhalb prüfen. */
const supportsClosedBy = typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype;
function outside(e: PointerEvent | React.PointerEvent, d: HTMLDialogElement) {
  const r = d.getBoundingClientRect();
  return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
}

/**
 * Modaler Dialog auf Basis des nativen <dialog> (showModal): Der Browser übernimmt
 * Fokusführung, inaktive Seite, Esc/Zurück-Geste und Fokus-Rückgabe.
 */
export function Modal({ open, onClose, title, children, footer }: {
  open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  const pressedOutside = useRef(false);
  useEffect(() => { onCloseRef.current = onClose; });
  useEffect(() => {
    const d = ref.current;
    if (!open || !d) return;
    if (!d.open) {
      d.showModal();
      // Reacts autoFocus läuft vor showModal() und ginge verloren: Startfokus hier setzen.
      d.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    }
    const onDialogClose = () => onCloseRef.current();
    d.addEventListener('close', onDialogClose);
    return () => d.removeEventListener('close', onDialogClose);
  }, [open]);
  if (!open) return null;
  return (
    <dialog
      ref={ref}
      className="modal"
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
      onPointerDown={supportsClosedBy ? undefined : (e) => { pressedOutside.current = outside(e, e.currentTarget); }}
      onPointerUp={supportsClosedBy ? undefined : (e) => {
        if (pressedOutside.current && outside(e, e.currentTarget)) e.currentTarget.close();
      }}
    >
      <div className="modal-head">
        <h1 id={titleId} className="modal-title">{title}</h1>
        <button type="button" className="btn btn-ghost btn-icon" onClick={() => ref.current?.close()} aria-label="Schließen">✕</button>
      </div>
      <div className="modal-body">{children}</div>
      {footer && <div className="modal-foot">{footer}</div>}
    </dialog>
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
      onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) commit(); }} />
  );
}
