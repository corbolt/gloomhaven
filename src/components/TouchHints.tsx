// Tooltips für Touchgeräte: iPhone und Tablet zeigen das title-Attribut nicht an.
// Lange drücken (oder bei reinen Anzeigen kurz tippen) blendet den Text als Hinweisblase ein.
import { useEffect, useRef, useState } from 'react';

const LONG_PRESS_MS = 450;
const MOVE_TOLERANCE = 10;
const AUTO_HIDE_MS = 5000;
const INTERACTIVE = 'button, a, input, select, textarea, label, summary, [role="button"]';

interface Hint { text: string; x: number; top: number; bottom: number }

function hintTarget(el: EventTarget | null): HTMLElement | null {
  if (!(el instanceof Element)) return null;
  const t = el.closest<HTMLElement>('[title]');
  return t && t.title.trim() ? t : null;
}

function hintFor(el: HTMLElement): Hint {
  const r = el.getBoundingClientRect();
  return { text: el.title, x: r.left + r.width / 2, top: r.top, bottom: r.bottom };
}

export default function TouchHints() {
  const [hint, setHint] = useState<Hint | null>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useEffect(() => {
    let timer: number | undefined;
    let hideTimer: number | undefined;
    let start: { x: number; y: number } | null = null;
    let suppressClick = false;
    let lastPointer = 'mouse';

    const show = (el: HTMLElement) => {
      setHint(hintFor(el));
      window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => setHint(null), AUTO_HIDE_MS);
    };
    const cancel = () => { window.clearTimeout(timer); timer = undefined; start = null; };

    const onDown = (e: PointerEvent) => {
      lastPointer = e.pointerType;
      suppressClick = false;
      if (e.pointerType === 'mouse') return;
      setHint(null);
      const el = hintTarget(e.target);
      if (!el) return;
      start = { x: e.clientX, y: e.clientY };
      timer = window.setTimeout(() => {
        timer = undefined;
        suppressClick = true;
        show(el);
      }, LONG_PRESS_MS);
    };
    const onMove = (e: PointerEvent) => {
      if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > MOVE_TOLERANCE) cancel();
    };
    const onClick = (e: MouseEvent) => {
      if (suppressClick) {
        // Langes Drücken soll nur informieren, nicht zusätzlich die Aktion auslösen.
        suppressClick = false;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      // Reine Anzeigen (Badges, Symbole, Balken) zeigen den Hinweis schon bei kurzem Tippen.
      const el = hintTarget(e.target);
      if (el && lastPointer !== 'mouse' && !el.closest(INTERACTIVE)) show(el);
    };
    const onContextMenu = (e: Event) => { if (suppressClick || timer !== undefined) e.preventDefault(); };
    // Nicht den Druck abbrechen: Layoutänderungen scrollen auch ohne Fingerbewegung
    // (echtes Wischen meldet iOS über pointercancel).
    const onScroll = () => setHint(null);

    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('pointermove', onMove, true);
    document.addEventListener('pointerup', cancel, true);
    document.addEventListener('pointercancel', cancel, true);
    document.addEventListener('click', onClick, true);
    document.addEventListener('contextmenu', onContextMenu, true);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      cancel();
      window.clearTimeout(hideTimer);
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('pointermove', onMove, true);
      document.removeEventListener('pointerup', cancel, true);
      document.removeEventListener('pointercancel', cancel, true);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('contextmenu', onContextMenu, true);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, []);

  // Blase über dem Element platzieren (passt sie nicht, darunter) und im Bildschirm halten.
  useEffect(() => {
    if (!hint || !bubble.current) { setPos(null); return; }
    const b = bubble.current.getBoundingClientRect();
    const margin = 8;
    const left = Math.min(window.innerWidth - b.width - margin, Math.max(margin, hint.x - b.width / 2));
    const above = hint.top - b.height - margin;
    setPos({ left, top: above >= margin ? above : hint.bottom + margin });
  }, [hint]);

  if (!hint) return null;
  return (
    <div ref={bubble} className="touch-hint" role="tooltip"
      style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: 'hidden' }}>
      {hint.text}
    </div>
  );
}
