// „🔒 Geheim“: persönliches Ziel, Kampfziel und private Notizen hinter einer PIN.
// Die entsperrte Sitzung lebt nur in diesem Komponentenzustand – Dialog schließen sperrt wieder.
// Änderungen werden automatisch gespeichert (kurz nach dem Tippen und beim Schließen).
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { onServerEvent, useSyncStatus } from '../../lib/sync';
import {
  PIN_RE, SecretsError, getStatus, lockSession, reset, save, setPin, unlock,
  type Secrets, type SecretsSession, type SecretsStatus,
} from '../../lib/secrets';

const isEnter = (e: KeyboardEvent) => e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229;
const errText = (e: unknown) => (e instanceof Error ? e.message : 'Unbekannter Fehler');

function PinInput({ value, onChange, label, onEnter, autoFocus }: {
  value: string; onChange: (v: string) => void; label: string; onEnter?: () => void; autoFocus?: boolean;
}) {
  return (
    <label>
      {label}
      <input type="password" inputMode="numeric" pattern="[0-9]*" autoComplete="off" maxLength={8}
        value={value} autoFocus={autoFocus} style={{ maxWidth: '12rem', letterSpacing: '.3em' }}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 8))}
        onKeyDown={(e) => { if (onEnter && isEnter(e)) { e.preventDefault(); onEnter(); } }} />
    </label>
  );
}

/** Formular für neue PIN (zweimal), optional mit bisheriger PIN. */
function PinForm({ needOld, busy, onSubmit, onCancel, submitLabel }: {
  needOld: boolean; busy: boolean; submitLabel: string;
  onSubmit: (pin: string, oldPin?: string) => void; onCancel?: () => void;
}) {
  const [oldPin, setOldPin] = useState('');
  const [pin1, setPin1] = useState('');
  const [pin2, setPin2] = useState('');
  const problem = !PIN_RE.test(pin1) ? 'Die PIN muss aus 4 bis 8 Ziffern bestehen.'
    : pin1 !== pin2 ? 'Die beiden Eingaben stimmen nicht überein.'
      : needOld && !PIN_RE.test(oldPin) ? 'Bitte die bisherige PIN eingeben.' : null;
  const submit = () => { if (!problem && !busy) onSubmit(pin1, needOld ? oldPin : undefined); };
  return (
    <div className="col" style={{ gap: '.5rem' }}>
      {needOld && <PinInput label="Bisherige PIN" value={oldPin} onChange={setOldPin} onEnter={submit} />}
      <div className="row">
        <PinInput label="Neue PIN (4–8 Ziffern)" value={pin1} onChange={setPin1} onEnter={submit} />
        <PinInput label="PIN wiederholen" value={pin2} onChange={setPin2} onEnter={submit} />
      </div>
      {(pin1 || pin2) && problem && <div className="small hint-warn">{problem}</div>}
      <div className="row">
        <button type="button" className="btn btn-primary btn-sm" disabled={!!problem || busy} onClick={submit}>{submitLabel}</button>
        {onCancel && <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>Abbrechen</button>}
      </div>
    </div>
  );
}

export default function SecretsPanel({ characterId }: { characterId: string }) {
  const sync = useSyncStatus();
  const [status, setStatus] = useState<SecretsStatus | null>(null);
  const [session, setSession] = useState<SecretsSession | null>(null);
  const [draft, setDraft] = useState<Secrets | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const [pin, setPinText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [changing, setChanging] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const [loadError, setLoadError] = useState<string | null>(null);
  // Aktuelle Werte für Autospeichern und Aufräumen beim Schließen.
  const live = useRef({ session, draft, dirty });
  live.current = { session, draft, dirty };
  const rev = useRef(0);
  const saving = useRef(false);

  const refresh = useCallback(() => {
    getStatus().then((s) => { setStatus(s); setLoadError(null); }, (e) => setLoadError(errText(e)));
  }, []);

  useEffect(() => {
    refresh();
    return onServerEvent('secrets', (data) => {
      if (data && typeof data === 'object' && !Array.isArray(data)) { setStatus(data as SecretsStatus); setLoadError(null); }
      else refresh();
    });
  }, [refresh, sync.mode, sync.online]);

  // Dialog geschlossen: Ungespeichertes noch sichern, dann die Sitzung beenden.
  useEffect(() => () => {
    const { session: s, draft: d, dirty: dt } = live.current;
    if (!s) return;
    const done = () => void lockSession(s);
    if (dt && d) save(characterId, s, d).then(done, done);
    else done();
  }, [characterId]);

  // Countdown während der Sperre.
  useEffect(() => {
    if (lockedUntil <= Date.now()) return;
    const t = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= lockedUntil) { clearInterval(t); refresh(); }
    }, 500);
    return () => clearInterval(t);
  }, [lockedUntil, refresh]);

  const entry = status?.[characterId];
  const hasPin = !!entry?.hasPin;
  const remaining = Math.max(0, Math.ceil((lockedUntil - now) / 1000));

  /** Alles verwerfen (nach Zurücksetzen der PIN). */
  const discard = () => {
    setSession(null); setDraft(null); setDirty(false); setSaved(false);
    setChanging(false); setPinText(''); setConfirmReset(false);
  };

  /** „Sperren“: vorher Ungespeichertes sichern, Sitzung auch auf dem Server beenden. */
  const lock = async () => {
    const { session: s, draft: d, dirty: dt } = live.current;
    if (s && dt && d) {
      try { await save(characterId, s, d); } catch (e) { handle(e); return; }
    }
    if (s) void lockSession(s);
    discard();
  };

  // PIN wurde woanders zurückgesetzt -> eigene Sitzung und Entwurf verwerfen.
  useEffect(() => {
    if (status && !hasPin && (session || draft)) discard();
  }, [status, hasPin, session, draft]);

  const handle = (e: unknown) => {
    if (e instanceof SecretsError) {
      if (e.retryAfter) { setLockedUntil(Date.now() + e.retryAfter * 1000); setNow(Date.now()); }
      if (e.code === 'expired') {
        // Nur die Sitzung verwerfen – der Entwurf bleibt und wird nach erneutem Entsperren gespeichert.
        setSession(null); setChanging(false);
        setError(live.current.dirty
          ? 'Sitzung abgelaufen – bitte PIN erneut eingeben. Deine Änderungen bleiben erhalten.'
          : 'Sitzung abgelaufen – bitte PIN erneut eingeben.');
        return;
      }
    }
    setError(errText(e));
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { handle(e); } finally { setBusy(false); }
  };

  const doUnlock = () => {
    if (busy || remaining > 0) return;
    if (!PIN_RE.test(pin)) { setError('Die PIN besteht aus 4 bis 8 Ziffern.'); return; }
    void run(async () => {
      try {
        const r = await unlock(characterId, pin);
        setSession(r.session); setLockedUntil(0);
        // Ungespeicherter Entwurf (z. B. nach abgelaufener Sitzung) hat Vorrang und wird gleich gespeichert.
        if (!(live.current.dirty && live.current.draft)) { setDraft(r.secrets); setDirty(false); setSaved(false); }
      } finally {
        setPinText('');
        refresh();
      }
    });
  };

  const doSetPin = (newPin: string, oldPin?: string) => run(async () => {
    await setPin(characterId, newPin, oldPin);
    // Direkt mit der neuen PIN entsperren – auch beim ersten Festlegen muss man sie nicht erneut eingeben.
    const r = await unlock(characterId, newPin);
    setSession(r.session); setLockedUntil(0);
    // Ungespeicherte Änderungen (beim PIN-Wechsel) bleiben im Entwurf.
    if (!(session && draft && dirty)) { setDraft(r.secrets); setDirty(false); setSaved(false); }
    setChanging(false);
    refresh();
  });

  const doSave = useCallback(async () => {
    const { session: s, draft: d } = live.current;
    if (!s || !d || saving.current) return;
    saving.current = true;
    const at = rev.current;
    try {
      await save(characterId, s, d);
      if (rev.current === at) { setDirty(false); setSaved(true); }
      setError(null);
    } catch (e) {
      handle(e);
    } finally {
      saving.current = false;
    }
  }, [characterId]); // handle nutzt nur Setter und Refs

  // Automatisch speichern, kurz nachdem nicht mehr getippt wird.
  useEffect(() => {
    if (!dirty || !session || !draft) return;
    const t = setTimeout(() => void doSave(), 800);
    return () => clearTimeout(t);
  }, [dirty, session, draft, doSave]);

  const doReset = () => run(async () => {
    await reset(characterId);
    discard();
    refresh();
  });

  const edit = (k: keyof Secrets, v: string) => {
    rev.current += 1;
    setDraft((d) => (d ? { ...d, [k]: v } : d));
    setDirty(true); setSaved(false);
  };

  const hint = sync.mode === 'sync'
    ? 'Die PIN verbirgt diese Inhalte vor den anderen am Tisch. Im WLAN-Modus gibt der Server sie nur mit der PIN heraus.'
    : 'Die PIN verbirgt diese Inhalte vor neugierigen Blicken am Tisch. Sie liegen verschlüsselt nur in diesem Browser – das ist ein Sichtschutz, kein Schutz vor gezielten Angriffen auf das Gerät.';

  return (
    <div className="detail-section">
      <div className="row">
        <h3>🔒 Geheim</h3>
        <div className="spacer" />
        {session && <span className="badge">entsperrt</span>}
        {!session && hasPin && <span className="badge">gesperrt</span>}
      </div>
      <div className="small muted">{hint}</div>

      {status === null && !loadError && <div className="small muted">Lade …</div>}
      {loadError && (
        <div className="row small">
          <span className="hint-warn" role="alert">{loadError}</span>
          <button type="button" className="btn btn-sm" onClick={refresh}>Erneut versuchen</button>
        </div>
      )}

      {status !== null && !hasPin && (
        <>
          <div className="small">
            Lege eine PIN fest, um persönliches Ziel, aktuelles Kampfziel und private Notizen zu schützen.
          </div>
          <PinForm needOld={false} busy={busy} submitLabel="PIN festlegen" onSubmit={(p) => void doSetPin(p)} />
        </>
      )}

      {hasPin && !session && (
        <>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <PinInput label="PIN" value={pin} onChange={setPinText} onEnter={doUnlock} />
            <button type="button" className="btn btn-primary" disabled={busy || remaining > 0 || !pin} onClick={doUnlock}>
              Entsperren
            </button>
          </div>
          {remaining > 0 && <div className="small hint-warn">Zu viele Fehlversuche – erneut möglich in {remaining} s.</div>}
          {remaining === 0 && entry?.locked && <div className="small hint-warn">Vorübergehend gesperrt – bitte kurz warten.</div>}
          {dirty && draft && <div className="small hint-warn">Ungespeicherte Änderungen – nach dem Entsperren werden sie gespeichert.</div>}
        </>
      )}

      {session && draft && !changing && (
        <>
          <label>
            Persönliches Ziel
            <textarea value={draft.personalQuest} onChange={(e) => edit('personalQuest', e.target.value)} />
          </label>
          <label>
            Aktuelles Kampfziel
            <textarea value={draft.battleGoal} onChange={(e) => edit('battleGoal', e.target.value)} />
          </label>
          <label>
            Private Notizen
            <textarea value={draft.notes} onChange={(e) => edit('notes', e.target.value)} />
          </label>
          <div className="row">
            <button type="button" className="btn btn-primary btn-sm" disabled={busy || !dirty} onClick={() => void doSave()}>Speichern</button>
            {saved && !dirty && <span className="small hint-ok">✓ Gespeichert</span>}
            {dirty && <span className="small muted">Wird automatisch gespeichert …</span>}
            <div className="spacer" />
            <button type="button" className="btn btn-sm" onClick={() => setChanging(true)}>PIN ändern</button>
            <button type="button" className="btn btn-sm" onClick={() => void lock()}>Sperren</button>
          </div>
        </>
      )}

      {session && changing && (
        <PinForm needOld busy={busy} submitLabel="PIN ändern" onSubmit={(p, o) => void doSetPin(p, o)}
          onCancel={() => setChanging(false)} />
      )}

      {hasPin && (
        <div className="row small">
          {!confirmReset ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmReset(true)}>PIN vergessen?</button>
          ) : (
            <>
              <span className="hint-warn">PIN zurücksetzen löscht alle geheimen Inhalte dieses Charakters unwiderruflich.</span>
              <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={() => void doReset()}>Zurücksetzen & löschen</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmReset(false)}>Abbrechen</button>
            </>
          )}
        </div>
      )}

      {error && <div className="small hint-warn" role="alert">{error}</div>}
    </div>
  );
}
