import { useEffect, useState } from 'react';
import { fetchInfo, useSyncStatus, type ServerInfo } from '../../lib/sync';

// Über http://192.168… (kein „sicherer Kontext“) gibt es keine Zwischenablage-API.
const canCopy = () => typeof window !== 'undefined' && window.isSecureContext && !!navigator.clipboard;

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export default function SyncCard() {
  const { mode, online, pending, clients } = useSyncStatus();
  const [info, setInfo] = useState<ServerInfo | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    if (mode !== 'sync') return;
    let alive = true;
    const load = () => { void fetchInfo().then((i) => { if (alive && i) setInfo(i); }); };
    load();
    const t = setInterval(load, 15_000);
    return () => { alive = false; clearInterval(t); };
  }, [mode]);

  return (
    <section className="card">
      <h2>Mehrere Geräte (WLAN)</h2>
      {mode === 'connecting' && <p className="muted small">Suche Server…</p>}

      {mode === 'sync' && (
        <div className="col">
          <p className="small">
            {online ? '🟢 Mit dem Server verbunden' : '🔴 Verbindung unterbrochen – Änderungen werden nachgereicht'}
            {clients !== undefined && ` · ${clients} ${clients === 1 ? 'Gerät' : 'Geräte'} verbunden`}
            {pending > 0 && ` · ${pending} ausstehend`}
          </p>
          <p className="muted small">
            Alle Änderungen werden sofort mit allen Geräten geteilt. Öffne auf jedem Handy im selben WLAN eine dieser Adressen:
          </p>
          {info && info.urls.length > 0 ? (
            <div className="sync-urls">
              {info.urls.map((u) => (
                <div key={u} className="row">
                  <a className="sync-url" href={u}>{u}</a>
                  {canCopy() && (
                    <button type="button" className="btn btn-sm" onClick={async () => {
                      setCopied((await copy(u)) ? u : `fail:${u}`);
                    }}>{copied === u ? 'Kopiert ✓' : 'Kopieren'}</button>
                  )}
                  {copied === `fail:${u}` && <span className="small hint-warn">Kopieren nicht möglich – bitte abtippen.</span>}
                </div>
              ))}
            </div>
          ) : (
            <p className="small"><span className="sync-url">{location.origin}</span></p>
          )}
          <p className="muted small">
            Persönliche Ziele, Kampfziele und private Notizen bleiben geheim: Sie sind pro Charakter mit einer PIN geschützt
            und werden nur auf dem Gerät angezeigt, auf dem die PIN eingegeben wurde.
          </p>
        </div>
      )}

      {mode === 'local' && (
        <div className="col">
          <p className="muted small">
            Kein Server gefunden – die Daten liegen nur in diesem Browser.
            So spielt jeder auf seinem eigenen Handy mit demselben Spielstand:
          </p>
          <ol className="small">
            <li>Auf einem Laptop im selben WLAN im Projektordner <code>npm start</code> ausführen.</li>
            <li>Der Server zeigt Adressen wie <code>http://192.168.1.20:5180</code> an.</li>
            <li>Diese Adresse auf allen Handys im Browser öffnen (auch auf dem Laptop selbst).</li>
          </ol>
          <p className="muted small">
            Tipp: Den bisherigen Spielstand hier exportieren und nach dem Verbinden über die Server-Adresse importieren
            (unter einer neuen Adresse startet der Browser mit leerem Speicher).
            Geheime Inhalte (persönliche Ziele, Kampfziele, private Notizen) werden <strong>nicht</strong> mit
            exportiert – bitte vorher notieren und nach dem Verbinden neu eingeben.
          </p>
          <p className="muted small">Läuft der Server schon? Dann diese Seite neu laden, um zu verbinden.</p>
        </div>
      )}
    </section>
  );
}
