#!/usr/bin/env bash
# Baut die App und startet den Sync-Server im Hintergrund.
# Nutzung: ./start.sh            (Port 5180)
#          PORT=5181 ./start.sh  (anderer Port)
set -euo pipefail
cd "$(dirname "$0")"

PID_FILE="server/server.pid"
LOG_FILE="server/server.log"

if [[ -f "$PID_FILE" ]] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
  echo "Server läuft bereits (PID $(cat "$PID_FILE")). Beenden mit ./stop.sh"
  exit 1
fi

if [[ ! -d node_modules ]]; then
  echo "Installiere Abhängigkeiten …"
  npm install
fi

echo "Baue die App …"
npm run build >/dev/null

echo "Starte Server im Hintergrund …"
nohup node server/index.mjs >"$LOG_FILE" 2>&1 &
echo $! >"$PID_FILE"

# Kurz warten, bis der Server seine Adressen ausgegeben hat (oder abgestürzt ist).
for _ in {1..20}; do
  sleep 0.25
  if ! kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
    echo "Server konnte nicht starten:"
    cat "$LOG_FILE"
    rm -f "$PID_FILE"
    exit 1
  fi
  grep -q "Sync-Server läuft" "$LOG_FILE" && break
done

grep -v "Beenden mit Strg+C" "$LOG_FILE"
echo "  PID $(cat "$PID_FILE") · Log: $LOG_FILE · Beenden mit ./stop.sh"
