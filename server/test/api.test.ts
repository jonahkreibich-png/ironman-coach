/* API-Tests gegen den echten Worker-Code (gebündelt mit esbuild) und SQLite statt D1.
   Jede Testdatei bekommt einen frischen Server mit leerer Datenbank. */
import { test, expect, beforeAll, afterAll } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { webcrypto } from 'node:crypto';
import path from 'node:path';
import net from 'node:net';

const ROOT = path.resolve(__dirname, '../..');
const procs: ChildProcess[] = [];
const startupLogs: string[] = [];
let vapid = '';

function start(file: string, args: string[] = [], env: Record<string, string> = {}): ChildProcess {
  const p = spawn(process.execPath, [file, ...args], { cwd: ROOT, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  procs.push(p);
  p.stdout?.on('data', d => startupLogs.push(String(d)));
  p.stderr?.on('data', d => startupLogs.push(String(d)));
  p.on('error', e => startupLogs.push(e.message));
  return p;
}
async function waitFor(url: string) {
  for (let i = 0; i < 100; i++) { try { const r = await fetch(url); if (r.status < 500) return; } catch (e) {} await new Promise(r => setTimeout(r, 100)); }
  throw new Error('Server startet nicht: ' + url + '\n' + startupLogs.join(''));
}
function run(file: string, env: Record<string, string>): Promise<{ code: number; out: string }> {
  return new Promise(resolve => {
    const p = spawn(process.execPath, [file], { cwd: path.join(ROOT, 'server'), env: { ...process.env, ...env } });
    let out = ''; p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { out += d; });
    p.on('close', code => resolve({ code: code ?? 1, out }));
  });
}
let port = 8810;
async function serverFor(): Promise<string> {
  const pt = port++;
  start('scripts/test-server.mjs', [String(pt)], {
    WORKER_ENV: JSON.stringify({
      ALLOWED_ORIGINS: 'http://localhost:8765', ALLOW_TEST_ROUTES: '1',
      INTERVALS_BASE: 'http://127.0.0.1:8799', INTERVALS_API_KEY: 'test-key', INTERVALS_ATHLETE_ID: 'i12345',
      VAPID_PRIVATE_JWK: vapid
    })
  });
  await waitFor(`http://localhost:${pt}/api/health`);
  return `http://localhost:${pt}`;
}

/* Auftrag 46: Die Testserver haben feste Ports. Lief zugleich ein zweiter Testlauf, teilten sich beide einen Server und der erste beendete ihn
   für beide („other side closed“, sporadisch rot). Jetzt warten, bis die Ports frei sind. */
const busy = (pt: number) => new Promise<boolean>(res => { const s = net.connect(pt, '127.0.0.1'); s.once('connect', () => { s.destroy(); res(true); }); s.once('error', () => res(false)); });
async function portsFree() {
  for (let i = 0; i < 180; i++) { if (!(await busy(8798)) && !(await busy(8799))) return; await new Promise(r => setTimeout(r, 500)); }
  throw new Error('Port 8798/8799 belegt: Es läuft noch ein anderer Testlauf (oder ein liegen gebliebener Testserver).');
}
beforeAll(async () => {
  await portsFree();
  const k = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
  vapid = JSON.stringify(await webcrypto.subtle.exportKey('jwk', k.privateKey));
  start('server/test/mock-intervals.mjs');
  start('server/test/mock-push.mjs');
  await waitFor('http://127.0.0.1:8799/');
  await waitFor('http://127.0.0.1:8798/sub');
}, 120000);
afterAll(() => { procs.forEach(p => p.kill()); });

for (const file of ['run.mjs', 'intervals.mjs', 'coach-server.mjs', 'push.mjs', 'push31.mjs', 'push33.mjs']) {
  test(file, async () => {
    const api = await serverFor();
    const r = await run('test/' + file, { API: api });
    if (r.code !== 0 || process.env.SHOW_OUT) console.log(r.out);
    expect(r.code, r.out.split('\n').filter(l => l.includes('✗')).join('\n')).toBe(0);
  }, 60000);
}
