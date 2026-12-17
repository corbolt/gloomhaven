#!/usr/bin/env bash
# Beendet den mit ./start.sh gestarteten Sync-Server (speichert vorher alle Daten).
set -euo pipefail
cd "$(dirname "$0")"

PID_FILE="server/server.pid"

if [[ ! -f "$PID_FILE" ]]; then
  echo "Kein laufender Server gefunden (server/server.pid fehlt)."
  exit 0
fi

PID="$(cat "$PID_FILE")"
if ! kill -0 "$PID" 2>/dev/null; then
  echo "Server (PID $PID) läuft nicht mehr."
  rm -f "$PID_FILE"
  exit 0
fi

kill -TERM "$PID"
for _ in {1..40}; do
  kill -0 "$PID" 2>/dev/null || { rm -f "$PID_FILE"; echo "Server beendet."; exit 0; }
  sleep 0.25
done

echo "Server reagiert nicht – erzwinge Beenden."
kill -KILL "$PID" 2>/dev/null || true
rm -f "$PID_FILE"
