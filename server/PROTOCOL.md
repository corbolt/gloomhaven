# Sync-Protokoll (WLAN-Modus)

Ein Rechner am Spieltisch startet `npm start`. Der Node-Server (ohne Abhängigkeiten, Node ≥ 18)
liefert die gebaute App aus `dist/` aus und hält den gemeinsamen Spielstand. Alle Geräte im selben
WLAN öffnen die angezeigte Adresse (z. B. `http://192.168.1.20:5180`).

Wird die App ohne Server geöffnet (z. B. `npm run dev` ohne laufenden Server oder als statische Seite),
arbeitet sie wie bisher nur lokal (localStorage).

## Grundsätze

- **Der Server ist die Quelle der Wahrheit** für `AppState` (siehe `src/lib/types.ts`).
- **Geheimnisse** (persönliches Ziel, Kampfziel, private Notizen) liegen **nie** im `AppState` und
  werden **nie** per Broadcast verschickt. Sie liegen getrennt auf dem Server und werden nur mit
  der PIN des Charakters herausgegeben.
- Änderungen werden als **Operationen** (Pfad + Wert) übertragen, nicht als ganzer Zustand. Array-Elemente
  mit eindeutiger `id` (Charaktere, Vorteile, Monstergruppen, Aufsteller, Karten, Log-Einträge) bzw.
  `characterId` (Charaktere im Kampf) werden **über diese ID** adressiert, nicht über ihre Position. So gehen
  gleichzeitige Änderungen an verschiedenen Stellen nicht verloren und treffen nie das falsche Element
  (z. B. Gerät A löscht Charakter 1, Gerät B ändert gleichzeitig die EP von Charakter 3).
  Bei derselben Stelle gewinnt die zuletzt beim Server eingetroffene Änderung.

## Operationen

```ts
type IdSeg = { key: 'id' | 'characterId'; id: string };   // Element eines Arrays über seine ID
type PathSeg = string | number | IdSeg;
type Op =
  | { op: 'set'; path: PathSeg[]; value: unknown }   // path [] = ganzen Zustand ersetzen
  | { op: 'del'; path: PathSeg[] }                   // Objekt-Schlüssel oder Array-Element (IdSeg) löschen
  | { op: 'ins'; path: PathSeg[]; key: 'id' | 'characterId'; after: string | null; value: object };
    // in das Array bei path einfügen, direkt nach dem Element mit ID `after` (null = an den Anfang;
    // Vorgänger nicht mehr vorhanden = ans Ende). Existiert die ID schon, passiert nichts (idempotent).
```

Erzeugt von `diff(before, after)` in `src/lib/patch.ts`, angewendet mit `applyOps(state, ops)`.
Der Server implementiert `applyOps` identisch (Kopie in `server/patch.mjs`, Gleichheit geprüft in
`server/patch.test.mjs`). Regeln von `diff` für Arrays:

- Alle Elemente haben eine eindeutige `id` (sonst `characterId`): Löschen/Einfügen/Ändern je Element über die ID.
  Wurde umsortiert (z. B. Deck gemischt) oder alles ausgetauscht, wird das Array als Ganzes ersetzt.
- Arrays ohne IDs (Zustände, Zahlenlisten, Gegenstände): immer als Ganzes ersetzen.
- `applyOps` überspringt Operationen, deren Ziel fehlt (Element inzwischen gelöscht, Zustand `null` …).
  Ein `set` mit Zahl-Index wirkt nur auf vorhandene Positionen (`index < length`), hängt also nie etwas an.

Grenzen (sonst `400`): Pfadsegmente `__proto__`, `constructor`, `prototype` verboten; Pfade höchstens 32
Segmente; Werte höchstens 64 Ebenen tief; höchstens 5000 Operationen und 200 Pakete pro Anfrage.

## HTTP-API (JSON, Präfix `/api`)

| Methode & Pfad | Body | Antwort |
|---|---|---|
| `GET /api/state` | – | `{ version: number, state: AppState, instance: string }` |
| `GET /api/events` | – | Server-Sent Events, siehe unten |
| `POST /api/patch` | `{ clientId, batches: [{ id, ops, init? }] }` | `{ version, instance, rejected?: string[], state? }` |
| `GET /api/info` | – | `{ urls: string[], version: number, clients: number }` – LAN-Adressen zum Teilen |
| `POST /api/initiative/:id` | `{ value: 1–99 \| null }` | `204`; Initiative des Charakters verdeckt wählen (siehe unten). `409` außerhalb der Initiativephase oder nach dem Aufdecken, `404` wenn nicht (mehr) im Kampf |
| `GET /api/secrets` | – | `{ [characterId]: { hasPin: boolean, locked: boolean } }` (`locked` = gerade wegen Fehlversuchen gesperrt) |
| `POST /api/secrets/:id/pin` | `{ pin: string, oldPin?: string }` | `204`; setzt die PIN. Ist schon eine gesetzt, ist `oldPin` Pflicht (sonst `403`). Ein PIN-Wechsel beendet alle bestehenden Sitzungen dieses Charakters |
| `POST /api/secrets/:id/unlock` | `{ pin: string }` | `{ token: string, secrets: Secrets }` oder `403 { error, retryAfter? }` |
| `PUT /api/secrets/:id` | `{ token: string, secrets: Secrets }` | `204` oder `401` bei ungültigem Token |
| `POST /api/secrets/:id/lock` | `{ token: string }` | `204`; beendet diese Sitzung („Sperren“) |
| `POST /api/secrets/:id/reset` | `{}` | `204`; löscht PIN **und** Geheimnisse („PIN vergessen“) – gibt nichts preis |

### `POST /api/patch` im Detail

- Jedes Paket hat eine vom Client erzeugte, eindeutige `id`. Der Server merkt sich die zuletzt angewendeten
  1000 Paket-IDs (auch über Neustarts, in `state.json`) und überspringt Wiederholungen. Erneutes Senden nach
  Zeitüberschreitung oder Verbindungsabbruch ist damit sicher.
- Ungültige Pakete werden einzeln abgelehnt (`rejected`), die übrigen angewendet.
- `init: true` (Erst-Upload eines Geräts auf einen leeren Server) wird nur angewendet, solange der Zustand
  `null` ist. Sonst steht die ID in `rejected` und die Antwort enthält den aktuellen `state`.
- Die einfache Form `{ clientId, ops }` (ein Paket ohne ID, ganz oder gar nicht) wird weiterhin angenommen.
- Ein Patch wird erst übernommen, wenn der neue Zustand serialisierbar ist – ein fehlerhafter Patch kann den
  Server nicht blockieren.

### Schutz vor fremden Webseiten

- Schreibende Anfragen (`POST`/`PUT`) müssen `Content-Type: application/json` haben (sonst `415`). Fremde
  Webseiten können das ohne CORS-Vorabprüfung nicht senden – und der Server erlaubt kein CORS.
- Ein mitgeschickter `Origin` muss zur aufgerufenen Adresse (`Host`) passen (sonst `403`).
- Gegen DNS-Rebinding akzeptiert `/api` nur Host-Namen, die IP-Adressen, `localhost`, `*.local`, `*.lan`,
  `*.home.arpa`, `*.internal` oder der Rechnername sind. Weitere per Umgebungsvariable
  `ALLOWED_HOSTS=name1,name2`.

```ts
interface Secrets { personalQuest: string; battleGoal: string; notes: string }
```

- PIN: 4–8 Ziffern (`/^\d{4,8}$/`), sonst `400`.
- PINs werden mit `crypto.scrypt` + zufälligem Salt gespeichert, Vergleich mit `timingSafeEqual`.
- Fehlversuche: nach 5 falschen PINs ist der Charakter 60 s gesperrt (`403`, `retryAfter` in Sekunden).
  Jeder Versuch wird **vor** dem Hash-Vergleich gezählt, parallele Anfragen umgehen die Sperre also nicht.
- Token: zufällig (32 Byte hex), gilt 12 h, nur im Speicher des Servers, gebunden an einen Charakter.
- Fehler immer als `{ error: string }` (deutsch) mit passendem Statuscode.
- Body-Limit 1 MB (`413`).

## Verdeckte Initiative

- In der Initiativephase wählt jeder Spieler seine Initiative über `POST /api/initiative/:id`. Der Server merkt
  sich den Wert getrennt vom `AppState` (in `state.json` unter `sealed`, Schlüssel `combatId|round|characterId`)
  und setzt im Zustand nur `combat.characters[].initiativeSealed = true` – `initiative` bleibt `null`.
- Sobald alle nicht erschöpften Charaktere gewählt haben (nach einer Wahl oder einem Patch, z. B. wenn der letzte
  Wartende erschöpft wird), schreibt der Server alle Werte **in derselben Version** in `initiative`.
- Werte einer anderen Runde bzw. eines anderen Kampfs werden verworfen; eine Markierung ohne Wert auf dem Server
  wird zurückgesetzt, damit der Spieler neu wählt.
- Die App gibt Monster-Initiativen erst nach dem Aufdecken frei und startet die Runde erst, wenn jede Monstergruppe
  mit Aufstellern eine Initiative hat. Im Lokal-Modus steht der Wert direkt im Zustand und wird bis zum Aufdecken
  nur nicht angezeigt.

## Server-Sent Events (`GET /api/events`)

- Beim Verbinden sofort: `event: state` mit `data: {"version":n,"state":{…},"origin":null,"instance":"…"}`.
- Nach jeder Änderung an alle: `event: state` mit `data: {"version":n,"state":{…},"origin":"<clientId>","instance":"…"}`.
- Nach Änderung an Geheimnis-Status (PIN gesetzt/zurückgesetzt): `event: secrets` mit dem Inhalt von `GET /api/secrets`.
- Alle 25 s ein Kommentar `: ping` gegen Verbindungsabbrüche.
- `instance` ist eine zufällige Kennung des Serverlaufs; ändert sie sich, wurde der Server neu gestartet.

## Client-Ablauf (`src/lib/sync.ts`)

1. Start: Änderungen werden sofort in eine Warteschlange gepuffert. `GET /api/state` (3 s Timeout):
   - JSON-Antwort → **Sync-Modus**.
   - Eindeutig kein Server (HTML-Antwort, `404`, Vite ohne Server) → **Lokal-Modus**.
   - Zeitüberschreitung/Netzwerkfehler → bleibt bei „verbinde…“ und versucht es mit Backoff erneut
     (z. B. Handy, dessen WLAN gerade aufwacht).
2. Leerer Server: eigener Stand wird als `init`-Paket hochgeladen. Sonst werden gepufferte Änderungen auf den
   Serverstand angewendet und gesendet.
3. Sync-Modus: `EventSource('/api/events')`. Eingehender Zustand ersetzt den lokalen – danach werden
   noch nicht bestätigte eigene Operationen erneut darauf angewendet (optimistische Anzeige bleibt stabil).
   Kommt ein leerer Zustand (Server-Daten gelöscht), lädt der Client seinen Stand wieder hoch (`init`).
   Schließt der Browser die Verbindung endgültig, öffnet der Client sie mit Backoff neu.
4. `update(mutator)`: lokal sofort anwenden, `diff(vorher, nachher)` als Paket in die Warteschlange,
   der Reihe nach per `POST /api/patch` senden (höchstens ca. 500 Operationen / 256 KB pro Anfrage, 8 s Timeout).
   Bestätigt mit Version `v` → aus der Warteschlange entfernen, sobald ein Zustand mit `version >= v`
   eingetroffen ist. Lehnt der Server eine Anfrage mit mehreren Paketen ab (4xx), werden sie einzeln gesendet,
   damit nur das fehlerhafte verworfen wird.
5. Die Warteschlange liegt im localStorage (`gloomhaven-sync-pending-v1`) und übersteht Neuladen und
   vom Betriebssystem beendete Tabs.
6. Server-Neustart (neue `instance`): bestätigte Pakete, die der neue Stand nicht enthält, werden erneut gesendet.
7. Netzwerkfehler: Warteschlange bleibt, erneuter Versuch mit Backoff (1 s … 10 s). Status sichtbar
   (`online` / `verbinde…` / `offline` / `lokal`).
8. Der Zustand wird zusätzlich als Cache im localStorage gehalten. Unveränderte Teile behalten ihre
   Objekt-Referenzen, damit nur betroffene Komponenten neu rendern.

## Geheimnisse im Lokal-Modus

Ohne Server liegen die Geheimnisse mit PBKDF2 (200 000 Runden) + AES-GCM verschlüsselt im localStorage
(`gloomhaven-secrets-v1`), Fehlversuche ebenfalls (`gloomhaven-secrets-lock-v1`), damit Neuladen die Sperre
nicht aufhebt. Das ist ein **Sichtschutz** am gemeinsamen Gerät, kein Schutz gegen jemanden, der die Daten aus
dem Browser ausliest (eine 4-stellige PIN ist offline schnell durchprobiert). Geheimnisse sind nicht Teil des
JSON-Exports.

## Speicherung

`server/data/state.json` und `server/data/secrets.json` (nicht im Git), atomar geschrieben
(temporäre Datei + `rename`), gebündelt höchstens alle 300 ms. Ist `state.json` beim Start beschädigt, wird sie
als `state.json.corrupt-<Zeitstempel>` beiseitegelegt (mit deutlicher Meldung) statt überschrieben; das erste
verbundene Gerät lädt dann seinen Stand hoch.
