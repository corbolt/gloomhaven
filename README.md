# Gloomhaven-Begleiter

Web-App für Gloomhaven (1. Edition) am Spieltisch:

- **Charaktere**: Klasse, EP, Gold, Häkchen, Vorteile, Gegenstände, Notizen, Angriffsmodifikator-Deck.
- **Kampf**: Initiative und Zugreihenfolge, Lebenspunkte, Zustände (mit automatischem Ablauf laut Regel),
  Elemente, Monstergruppen und Aufsteller, Modifikatordecks mit Segen/Fluch, Kampf-Log.
- **Geheimes** pro Charakter (persönliches Ziel, aktuelles Kampfziel, private Notizen), mit einer PIN geschützt.
- **Mehrere Geräte**: Jeder spielt auf dem eigenen Handy mit demselben Spielstand – über einen kleinen
  Server auf einem Laptop im selben WLAN.

Voraussetzung: [Node.js](https://nodejs.org) ab Version 18.

## Mit mehreren Handys spielen

1. Auf dem Laptop im Projektordner einmalig `npm install` ausführen.
2. `npm start` – baut die App und startet den Server. Im Terminal stehen dann Adressen wie

   ```
   Im WLAN (auf den Handys öffnen):
     http://192.168.1.20:5180
   ```

3. Diese Adresse auf jedem Handy (und gern auch auf dem Laptop) im Browser öffnen. Alle Geräte müssen im
   **selben WLAN** sein. Fragt die Firewall des Laptops, ob eingehende Verbindungen für Node erlaubt werden
   sollen: **zulassen**.
4. Oben rechts zeigt die App den Status: 🟢 verbunden, 🔴 offline (Änderungen werden nachgereicht),
   „lokal – nur dieses Gerät“ (kein Server gefunden).
5. Geheime Inhalte: Im Charakter unter „🔒 Geheim“ eine PIN (4–8 Ziffern) festlegen. Persönliches Ziel,
   Kampfziel und private Notizen werden nur nach Eingabe der PIN angezeigt und nie an die anderen Geräte
   verschickt. Im Charakter-Dialog lässt sich außerdem „Das ist mein Charakter (auf diesem Gerät)“ ankreuzen.

### Server im Hintergrund laufen lassen

Statt `npm start` (blockiert das Terminal, endet mit Strg+C oder beim Schließen des Fensters):

```bash
./start.sh   # baut die App, startet den Server im Hintergrund und zeigt die Adressen
./stop.sh    # beendet ihn sauber (Daten werden vorher gespeichert)
```

Ausgaben landen in `server/server.log`, die Prozess-ID in `server/server.pid`. Der Server läuft weiter, wenn
das Terminal geschlossen wird – aber nicht, wenn der Laptop in den Ruhezustand geht oder neu startet.
Damit der Mac während des Spielabends wach bleibt, z. B. in einem Terminal `caffeinate -i` laufen lassen.
Anderer Port: `PORT=5181 ./start.sh`.

Weitere Hinweise:

- Port belegt? Anderen Port wählen: `PORT=5181 npm start`.
- Den Spielstand speichert der Server in `server/data/` (`state.json`, `secrets.json`). Beenden mit Strg+C
  speichert sicher.
- Die App über einen Rechnernamen statt über die IP öffnen (z. B. `http://spiel-laptop:5180`)? Namen auf
  `.local`/`.lan` und der eigene Rechnername funktionieren; weitere mit `ALLOWED_HOSTS=name1,name2 npm start`.
- Technische Details: [server/PROTOCOL.md](server/PROTOCOL.md).

## Sicherung

- **Daten → Exportieren** lädt den Spielstand als JSON-Datei herunter, **Importieren** stellt ihn wieder her
  (im WLAN-Modus für alle Geräte).
- Geheime Inhalte sind **nicht** Teil des Exports. Für eine vollständige Sicherung den Ordner `server/data/`
  kopieren (bei gestopptem Server).
- Wer bisher ohne Server gespielt hat: Spielstand unter der alten Adresse exportieren und nach dem Verbinden
  unter der Server-Adresse importieren. Geheime Inhalte vorher notieren und neu eingeben.

## Entwicklung

```sh
npm install
npm run dev      # Vite-Entwicklungsserver (http://localhost:5173), ohne Sync nur lokal
npm run serve    # zusätzlich, in einem zweiten Terminal: Sync-Server auf Port 5180 (Vite leitet /api weiter)
npm test         # Tests (Vitest)
npm run lint     # ESLint
npm run build    # Typprüfung und Produktions-Build nach dist/
```

Ohne erreichbaren Server arbeitet die App rein lokal (localStorage) – z. B. als statische Seite.
