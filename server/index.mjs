// Startet den Sync-Server für den WLAN-Modus: `node server/index.mjs`
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createApp, lanUrls } from './app.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const PORT = Number(process.env.PORT) || 5180;
const HOST = process.env.HOST || '0.0.0.0';
const dataDir = path.join(here, 'data');
const distDir = path.join(root, 'dist');

const app = createApp({ dataDir, distDir });

app.server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') console.error(`Port ${PORT} ist bereits belegt. Anderen Port wählen, z. B. PORT=5181 npm start`);
  else console.error('Serverfehler:', err.message);
  process.exit(1);
});

app.server.listen(PORT, HOST, () => {
  const port = app.server.address().port;
  console.log('\nGloomhaven-Begleiter – Sync-Server läuft.\n');
  console.log(`  Auf diesem Rechner:  http://localhost:${port}`);
  const urls = lanUrls(port);
  if (urls.length) {
    console.log('  Im WLAN (auf den Handys öffnen):');
    for (const u of urls) console.log(`    ${u}`);
  } else {
    console.log('  Keine WLAN-Adresse gefunden – ist der Rechner mit einem Netzwerk verbunden?');
  }
  if (!existsSync(path.join(distDir, 'index.html'))) {
    console.log('\n  Hinweis: dist/ fehlt. Bitte zuerst npm run build ausführen.');
  }
  console.log(`\n  Daten werden gespeichert in: ${dataDir}`);
  console.log('  Beenden mit Strg+C.\n');
});

let stopping = false;
async function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  console.log(`\n${signal} empfangen – speichere und beende …`);
  const force = setTimeout(() => process.exit(1), 5000);
  force.unref();
  try {
    await app.close();
  } catch (err) {
    console.error('Fehler beim Beenden:', err.message);
  }
  process.exit(0);
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
