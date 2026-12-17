import { useRef, useState } from 'react';
import { exportJson, importJson, resetAll, update, useStore } from '../../lib/store';
import { Stepper } from '../../components/ui';
import ClassesEditor from './ClassesEditor';
import MonsterTemplatesEditor from './MonsterTemplatesEditor';
import SyncCard from './SyncCard';
import { useSyncStatus } from '../../lib/sync';

const ALL_DEVICES = ' Achtung: Das betrifft ALLE verbundenen Geräte!';

export default function SettingsPage() {
  const party = useStore((s) => s.party);
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const shared = useSyncStatus().mode === 'sync';
  const warn = shared ? ALL_DEVICES : '';

  const download = () => {
    const blob = new Blob([exportJson()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gloomhaven-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Erst später freigeben: manche Browser starten den Download asynchron.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    if (!confirm(`Der Import überschreibt alle aktuellen Charaktere, den laufenden Kampf und die Einstellungen.${warn} Fortfahren?`)) {
      if (fileRef.current) fileRef.current.value = '';
      return;
    }
    try {
      importJson(await f.text());
      setMsg('Sicherung importiert.');
    } catch (e) {
      setMsg(`Import fehlgeschlagen: ${(e as Error).message}`);
    }
    if (fileRef.current) fileRef.current.value = '';
  };

  return (
    <div className="col" style={{ maxWidth: 640 }}>
      <section className="card">
        <h2>Gruppe</h2>
        <div className="col">
          <label>Name der Gruppe
            <input value={party.name} onChange={(e) => update((s) => { s.party.name = e.target.value; })} />
          </label>
          <div className="row">
            <Stepper label="Ruf" value={party.reputation} min={-20} max={20}
              onChange={(v) => update((s) => { s.party.reputation = v; })} />
            <Stepper label="Wohlstand" value={party.prosperity} min={1} max={9}
              onChange={(v) => update((s) => { s.party.prosperity = v; })} />
          </div>
        </div>
      </section>

      <SyncCard />

      <section className="card">
        <h2>Sicherung</h2>
        <p className="muted small">
          {shared
            ? 'Der Spielstand liegt auf dem Server (Laptop) und zusätzlich als Kopie in diesem Browser. Exportiere regelmäßig eine Sicherung.'
            : 'Alle Daten liegen nur lokal in diesem Browser. Exportiere regelmäßig eine Sicherung.'}
        </p>
        <div className="row">
          <button className="btn btn-primary" onClick={download}>Exportieren (JSON)</button>
          <button className="btn" onClick={() => fileRef.current?.click()}>Importieren…</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden
            onChange={(e) => onFile(e.target.files?.[0])} />
        </div>
        {msg && <p className="small">{msg}</p>}
      </section>

      <ClassesEditor />

      <MonsterTemplatesEditor />

      <section className="card">
        <h2>Zurücksetzen</h2>
        <button className="btn btn-danger" onClick={() => {
          if (confirm(`Wirklich alle Charaktere, Kämpfe und Einstellungen löschen?${warn}`)) resetAll();
        }}>Alle Daten löschen</button>
      </section>
    </div>
  );
}
