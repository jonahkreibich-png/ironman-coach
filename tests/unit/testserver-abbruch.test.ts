/* Fehlerart T13 (Release-Lauf 3.43.0, 14.12.): ein vom Browser abgebrochener Upload (ECONNRESET „aborted“) beendete den ganzen Test-Server;
   danach scheiterten alle Browser-Tests mit „Could not connect to server“. Prüfer für die ganze Art: an jedem Weg, der den Inhalt
   der Anfrage liest (Sync-API, Push, Schalter), wird mitten im Senden abgebrochen – der Server antwortet danach weiter. */
import { test, expect, beforeAll, afterAll } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import net from 'node:net';
import http from 'node:http';
import path from 'node:path';

const port = 4390 + Math.floor(Math.random() * 50);
let srv: ChildProcess;
const ask = (p: string) => new Promise<number>((ok, bad) => { http.get({ host: '127.0.0.1', port, path: p }, r => { r.resume(); ok(r.statusCode || 0); }).on('error', bad); });

beforeAll(async () => {
  srv = spawn(process.execPath, [path.resolve('scripts/test-server.mjs'), String(port)], { stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise<void>((ok, bad) => {
    const t = setTimeout(() => bad(new Error('Testserver startet nicht')), 60000);
    srv.stdout!.on('data', d => { if (/Testserver auf/.test(String(d))) { clearTimeout(t); ok(); } });
    srv.on('exit', c => { clearTimeout(t); bad(new Error('Testserver beendet: ' + c)); });
  });
}, 70000);
afterAll(() => { srv?.kill(); });

/* Kopfzeilen und halben Inhalt senden, dann die Verbindung hart trennen */
function abortUpload(p: string) {
  return new Promise<void>(ok => {
    const s = net.connect(port, '127.0.0.1', () => {
      s.write(`POST ${p} HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nContent-Length: 100000\r\n\r\n{"changes":[`);
      setTimeout(() => { s.resetAndDestroy(); ok(); }, 150);
    });
    s.on('error', () => ok());
  });
}

test('abgebrochene Uploads an allen lesenden Wegen: Server bleibt erreichbar', async () => {
  for (const p of ['/api/sync', '/api/setup', '/__push/x1', '/__dist', '/__break-main', '/__fake-ai', '/api/feedback']) {
    await abortUpload(p);
    await new Promise(r => setTimeout(r, 100));
    expect(srv.exitCode, `Server nach Abbruch bei ${p} beendet`).toBeNull();
    expect(await ask('/'), `Startseite nach Abbruch bei ${p}`).toBe(200);
  }
}, 60000);
