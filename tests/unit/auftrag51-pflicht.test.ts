/* Auftrag 51, Fehlerart T4 (docs/fehlerarten.md): im Pflichtlauf hat jeder Browser-Teil einen eigenen Test-Server-Port (PW_PORT).
   Ein Browser-Test, der „localhost:4180“ fest einträgt, scheitert dort mit „Verbindung abgelehnt“ (gefunden: Push, Speicher, Oura).
   Prüft alle Browser-Test-Dateien: Adresse nur über baseURL bzw. BASE (push-helpers.ts). */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const DIR = path.resolve('tests/e2e');
// erlaubt: Rückfallwert in push-helpers.ts und der Prozess-interne Speicher-Test (kein echter Server)
const ALLOWED = new Set(['push-helpers.ts', 'storage-harness.ts']);

describe('Auftrag 51: Browser-Tests ohne festen Test-Server-Port', () => {
  it('keine Browser-Test-Datei nennt localhost:4180', () => {
    const bad = fs.readdirSync(DIR).filter(f => f.endsWith('.ts') && !ALLOWED.has(f))
      .filter(f => /localhost:4180/.test(fs.readFileSync(path.join(DIR, f), 'utf8')));
    expect(bad).toEqual([]);
  });
  it('BASE in push-helpers.ts folgt dem Port des Testteils', () => {
    expect(fs.readFileSync(path.join(DIR, 'push-helpers.ts'), 'utf8')).toMatch(/BASE = `http:\/\/localhost:\$\{process\.env\.PW_PORT \|\| 4180\}`/);
  });
});

/* Fehlerart T7: Ein Logik-Test ruft publishRelease mit ersetzten Schritten auf. Was die Funktion selbst (nicht über run) ausführt,
   passiert dabei echt – gefunden: Git-Marke „veroeffentlicht“ verschoben, Sicherungen in data-export komprimiert. Alles mit Wirkung nach
   außen gehört in execute (Schritt), publishRelease ruft nur run(...) auf. */
describe('Auftrag 51: Veröffentlichung ohne echte Nebenwirkung im Test', () => {
  it('publishRelease führt nichts selbst aus', () => {
    const src = fs.readFileSync(path.resolve('scripts/veroeffentlichen.mjs'), 'utf8');
    const body = src.slice(src.indexOf('export async function publishRelease'));
    const fn = body.slice(0, body.indexOf('\n}\n') + 2);
    expect(fn.length).toBeGreaterThan(200);
    expect(fn.match(/spawnSync|execSync|spawn\(|writeFileSync|rmSync|unlinkSync|renameSync|import\(|runNode\(/g) || []).toEqual([]);
  });
});

// Fehlerart T8: Release-Lauf 3.41.0 mit 81 roten Browser-Tests, weil nebenher alle Logik-Tests in einem zweiten Arbeitsordner liefen
describe('Pflichtlauf startet nicht neben einem anderen Test-Lauf (T8)', () => {
  it('erkennt Vitest, Playwright und einen zweiten Pflichtlauf, nicht sich selbst und keine anderen Programme', async () => {
    const { otherRuns } = await import('../../scripts/lib/fremdlast.mjs');
    const nm = 'C:\\x\\ironman-coach\\node_modules';
    const list = [
      { pid: 11, cmd: `"C:\\Program Files\\nodejs\\node.exe" ${nm}\\vitest\\vitest.mjs run` },
      { pid: 12, cmd: `node ${nm}/@playwright/test/cli.js test --config playwright.par.config.ts --shard=1/4` },
      { pid: 13, cmd: 'node scripts/pflichtlauf.mjs' },
      { pid: 14, cmd: `node ${nm}\\vite\\bin\\vite.js preview --port 4300` },
      { pid: 15, cmd: 'node scripts/veroeffentlichen.mjs' },
      { pid: 16, cmd: `"node.exe" "${nm}\\vitest\\vitest.mjs" run tests/unit/auftrag29.test.ts` },
      { pid: 99, cmd: 'node scripts/pflichtlauf.mjs --schnell' }
    ];
    expect(otherRuns(list, [99, 98]).map(p => p.pid)).toEqual([11, 12, 13, 16]);
    expect(otherRuns([{ pid: 1, cmd: 'node server.js' }, { pid: 2, cmd: 'code --type=renderer' }], [99])).toEqual([]);
  });
  it('der Pflichtlauf prüft das vor dem ersten Testschritt', () => {
    const src = fs.readFileSync(path.resolve('scripts/pflichtlauf.mjs'), 'utf8');
    const check = src.indexOf('otherRuns(processList())'), first = src.indexOf('const step1');
    expect(check).toBeGreaterThan(0); expect(check).toBeLessThan(first);
  });
});
