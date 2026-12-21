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
  // zweiter Release-Lauf 3.41.0: 73 Fehlschläge durch eine Lastspitze anderer Programme, alle allein grün, Lauf trotzdem rot (Grenze 60)
  it('Last wird mitgeschrieben, Fehlschläge bis 300 werden allein nachgeprüft', async () => {
    const { cpuBusy, loadSummary } = await import('../../scripts/lib/fremdlast.mjs');
    const t = (idle: number, user: number) => ({ times: { user, nice: 0, sys: 0, idle, irq: 0 } });
    expect(cpuBusy([t(100, 100), t(100, 100)], [t(110, 190), t(190, 110)])).toBe(50);
    expect(cpuBusy([t(0, 0)], [t(0, 0)])).toBe(0);
    const s = loadSummary([{ s: 30, cpu: 95, freiGB: 2.1 }, { s: 90, cpu: 40, freiGB: 5 }, { s: 130, cpu: 99, freiGB: 3 }, { s: 200, cpu: 10, freiGB: 6 }]);
    expect(s).toMatchObject({ cpuUeber90Prozent: 50, minFreiGB: 2.1, spitzenMinuten: [0, 2] });
    expect(s.text).toBe('Last: CPU über 90 % in 50 % der Zeit, freier Speicher mindestens 2.1 GB');
    const src = fs.readFileSync(path.resolve('scripts/pflichtlauf.mjs'), 'utf8');
    expect(src).toMatch(/failed\.length && failed\.length <= 300\)/);
    expect(src).toMatch(/summary\.last = LOAD\.stop\(\)/);
  });
  // Release-Lauf 3.42.0: ein Logik-Test über seiner Zeitgrenze (allein 25 s) und 3 Melde-Zeitüberschreitungen, Logik rot ohne Nachprüfung
  it('Logik: rote Dateien unter Last werden allein nachgeprüft, echte Fehler nicht', async () => {
    const { vitestFailures } = await import('../../scripts/lib/fremdlast.mjs');
    const E = '\x1b[31m', R = '\x1b[39m';
    const rpc = '⎯⎯⎯⎯⎯⎯ Unhandled Error ⎯⎯⎯⎯⎯⎯⎯\nError: [vitest-worker]: Timeout calling "onTaskUpdate"\n ❯ x.js:1:1\n';
    const sum = ' Test Files  1 failed | 188 passed (190)\n      Tests  1 failed | 3895 passed | 1 skipped (3897)\n';
    const last = `${E} FAIL ${R} tests/unit/storage-longitudinal24.test.ts > 4 Nutzer\nError: Test timed out in 60000ms.\n${rpc}${rpc}${sum}`;
    expect(vitestFailures(last)).toEqual({ files: ['tests/unit/storage-longitudinal24.test.ts'], unhandled: Array(2).fill('Error: [vitest-worker]: Timeout calling "onTaskUpdate"'), loadOnly: true, counted: true });
    // anderer unbehandelter Fehler: kein Last-Zeichen → bleibt rot
    const echt = last + '⎯⎯⎯⎯⎯⎯ Unhandled Rejection ⎯⎯⎯⎯⎯⎯⎯\nTypeError: x is not a function\n';
    expect(vitestFailures(echt).loadOnly).toBe(false);
    // abgebrochener Lauf ohne Zusammenfassung → bleibt rot
    expect(vitestFailures(` FAIL  tests/unit/a.test.ts > x\n`).counted).toBe(false);
    const src = fs.readFileSync(path.resolve('scripts/pflichtlauf.mjs'), 'utf8');
    expect(src).toMatch(/lf\.counted && lf\.loadOnly && lf\.files\.length <= 10\)/);
    expect(src).toMatch(/run\('logik-nachpruefung', NODE, \[bin\('vitest\/vitest\.mjs'\), 'run', \.\.\.lf\.files\]\)/);
  });
});

/* Fehlerart T9: mehrere Arbeiter an einem Test-Server. Browser-Tests mit Server-Zustand (Meldungen beim Betreiber, Abgleich, KI-Zähler)
   stören sich dann gegenseitig – Nachprüfung im Release-Lauf 3.41.0 mit --workers=3: 3 Tests rot, allein grün. Jeder Teil hat einen
   eigenen Server (PW_PORT) und einen Arbeiter; mehr Tempo nur über mehr Teile. */
describe('Pflichtlauf: ein Arbeiter je Test-Server (T9)', () => {
  it('kein Browser-Teil mit mehr als einem Arbeiter, jeder Teil mit eigenem Port', () => {
    for (const f of ['scripts/pflichtlauf.mjs', 'scripts/grosser-test.mjs']) {
      const src = fs.readFileSync(path.resolve(f), 'utf8');
      expect((src.match(/--workers[= ]["'`]?\s*(\d+)/g) || []).filter(x => !/[= ]["'`]?\s*1$/.test(x)), f).toEqual([]);
    }
    const src = fs.readFileSync(path.resolve('scripts/pflichtlauf.mjs'), 'utf8');
    const ports = [...src.matchAll(/PW_PORT: (?:String\((\d+) \+ i\)|'(\d+)')/g)].map(m => m[1] ? `${m[1]}+i` : m[2]);
    expect(ports).toEqual(['4300+i', '4320+i', '4330', '4299', '4294+i']);
  });
  it('Playwright läuft mit einem Arbeiter je Server', () => {
    expect(fs.readFileSync(path.resolve('playwright.config.ts'), 'utf8')).toMatch(/workers: 1,/);
  });
});

/* Fehlerart T11: Release-Lauf 3.42.0 – Coach-Kopfzeile geändert, auftrag7.spec.ts erwartete noch „Heute (“ und lief im Schnelllauf nicht mit
   (nennt explain.ts nicht). Coach- und Text-Code wählen im Schnelllauf alle Browser-Tests, die Coach-Nachrichten lesen. */
describe('Schnelllauf: Coach-Änderung nimmt alle Coach-Browser-Tests mit (T11)', () => {
  it('Regel steht in changedSpecs und trifft auftrag7.spec.ts', () => {
    const src = fs.readFileSync(path.resolve('scripts/pflichtlauf.mjs'), 'utf8');
    const fn = src.slice(src.indexOf('function changedSpecs'), src.indexOf('function readJson'));
    expect(fn).toContain("/^shared\\/(coach\\/|texttidy\\.ts)/.test(f)");
    const re = /\.msg\.coach|#coach-in|go=coach/;
    expect(fn).toContain(re.toString());
    expect(re.test(fs.readFileSync(path.resolve('tests/e2e/auftrag7.spec.ts'), 'utf8'))).toBe(true);
  });
});

/* Fehlerart T10: Befund beim Abbruch des Laufs – der Zufalls-Tester hält einen Ablauf nur fest, wenn der Test-Server noch antwortet */
describe('Zufalls-Tester: nichts festhalten, wenn der Lauf abgebrochen wurde (T10)', () => {
  it('Server-Prüfung steht vor dem Speichern', () => {
    const src = fs.readFileSync(path.resolve('tests/e2e/auftrag51-zufall.spec.ts'), 'utf8');
    const check = src.indexOf('serverDa'), save = src.indexOf('fs.writeFileSync(FALL_DATEI');
    expect(check).toBeGreaterThan(0); expect(check).toBeLessThan(save);
    expect(src).toMatch(/test\.skip\(found\.length > 0 && !serverDa/);
  });
});

describe('Abfangen mit Verzögerung: erst fertig weiterleiten, dann aufheben (T17)', () => {
  // auftrag33-abgleich (Pflichtlauf 3.44.0): page.unroute, während ein verzögerter Abgleich noch wartete → unter Last
  // „Route is already handled“. Wer im Abfangen wartet (setTimeout), hebt mit unrouteAll({ behavior: 'wait' }) auf.
  it('kein page.unroute in Dateien mit verzögertem Abfangen', () => {
    const bad = fs.readdirSync(DIR).filter(f => f.endsWith('.ts')).filter(f => {
      const src = fs.readFileSync(path.join(DIR, f), 'utf8');
      const delayed = [...src.matchAll(/page\.route\([^\n]*setTimeout[^\n]*/g)].length > 0;
      return delayed && /page\.unroute\(/.test(src);
    });
    expect(bad).toEqual([]);
  });
  it('Gegenprobe: erkennt das alte Muster', () => {
    const src = "await page.route('**/api/sync', async route => { await new Promise(r => setTimeout(r, 1500)); await route.continue(); });\nawait page.unroute('**/api/sync');";
    expect(/page\.route\([^\n]*setTimeout/.test(src) && /page\.unroute\(/.test(src)).toBe(true);
  });
});

describe('Pflichtlauf: ein Teil ohne Ergebnis ist nie grün (T19)', () => {
  // Veröffentlichung 3.44.0: chromium-2 brach beim Laden ab (EPERM im gemeinsamen Zwischenspeicher), 0 Tests, 1 Ladefehler – sonst still „grün“
  const src = fs.readFileSync(path.resolve('scripts/pflichtlauf.mjs'), 'utf8');
  it('jeder Browser-Teil hat einen eigenen Zwischenspeicher', () => {
    expect(src).toMatch(/PWTEST_CACHE_DIR: path\.join\(OUT, 'pw-cache', name\)/);
  });
  it('Ladefehler (errors in der Ergebnisdatei oder keine Datei) → einmal neu, bleibt er: rot', () => {
    expect(src).toMatch(/return \(j\.errors \|\| \[\]\)/);
    expect(src).toMatch(/if \(!j\) return \['keine Ergebnisdatei'\]/);
    expect(src).toMatch(/summary\.browser\.failed \|\| partErrors\.length/);
  });
});

describe('Browser-Auswahl über Markierung, nicht per test.skip im Test (T20)', () => {
  // Veröffentlichung 3.44.0: der Knopf-Test sollte in WebKit nicht laufen, übersprang sich aber erst im Test – vorher startete die Seite,
  // unter Last über 30 s → rot; in der Nachprüfung korrekt übersprungen und damit nie „bestanden“. Jetzt { tag: '@nur-chromium' } + grepInvert.
  it('kein test.skip(browserName …) in Browser-Tests', () => {
    const bad = fs.readdirSync(DIR).filter(f => f.endsWith('.ts')).filter(f => /test\.skip\(\s*browserName/.test(fs.readFileSync(path.join(DIR, f), 'utf8')));
    expect(bad).toEqual([]);
  });
  it('die Projekte filtern die Markierungen', () => {
    for (const c of ['playwright.config.ts', 'playwright.gross.config.ts']) {
      const src = fs.readFileSync(path.resolve(c), 'utf8');
      expect(src, c).toMatch(/name: 'chromium-iphone', grepInvert: \/@nur-webkit\//);
      expect(src, c).toMatch(/name: 'webkit-iphone', grepInvert: \/@nur-chromium\//);
    }
  });
  it('Gegenprobe: erkennt das alte Muster', () => {
    expect(/test\.skip\(\s*browserName/.test("    test.skip(browserName === 'webkit', 'Knopf-Roboter nur Chromium');")).toBe(true);
  });
});

describe('Pflichtlauf meldet fremde Läufe auch während des Laufs (T8, Release 3.45.0)', () => {
  it('eigene Kind-Prozesse zählen nicht, ein später dazugekommener fremder Lauf wird einmal gemeldet', async () => {
    const { descendants, othersWatch } = await import('../../scripts/lib/fremdlast.mjs');
    const me = process.pid;
    const list = [{ pid: me, ppid: 1, cmd: 'node scripts/pflichtlauf.mjs' }, { pid: 90001, ppid: me, cmd: 'node node_modules/vitest/vitest.mjs run' }, { pid: 90002, ppid: 90001, cmd: 'node worker.js' }];
    expect([...descendants(list, me)].sort()).toEqual([me, 90001, 90002].sort());
    const logs: string[] = [];
    let cur = list;
    const w = othersWatch(3600000, () => cur, (m: string) => logs.push(m));
    w.check(); expect(logs).toEqual([]);
    cur = [...list, { pid: 90010, ppid: 4242, cmd: 'node node_modules/@playwright/test/cli.js test -c playwright.par.config.ts' }];
    w.check(); w.check();
    expect(logs).toHaveLength(1); expect(logs[0]).toMatch(/T8.*90010/);
    expect(w.stop()).toEqual([expect.stringMatching(/^90010 .*playwright/)]);
  });
});

/* Fehlerart T23: Ein Test mit echten Daten nahm „die neueste Release-Sicherung“. Echte Daten ändern sich (Nutzer 1 trug am 19.12. die
   Fußball-Winterpause ein), der Test wurde rot, obwohl die App richtig rechnete – Veröffentlichung 3.45.0 hielt an. Prüft alle Tests:
   eine Sicherung aus data-export wird über die Version fest gewählt, nie über Sortieren + letzte Datei. */
describe('Tests mit echten Daten: feste Sicherung, nie die neueste (T23)', () => {
  const files = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(path.join(d, e.name)) : /\.(ts|mjs)$/.test(e.name) ? [path.join(d, e.name)] : []);
  const newest = /data-export[\s\S]{0,300}?\.sort\(\)\s*\.(pop\(\)|at\(-1\)|reverse\(\))/;
  it('kein Test wählt eine Sicherung über „sortieren und letzte nehmen“', () => {
    const bad = files(path.resolve('tests')).filter(f => !f.endsWith('auftrag51-pflicht.test.ts')).filter(f => newest.test(fs.readFileSync(f, 'utf8'))).map(f => path.relative(process.cwd(), f));
    expect(bad).toEqual([]);
  });
  it('Gegenprobe: der Prüfer erkennt das alte Muster', () => {
    expect(newest.test("fs.readdirSync('data-export').filter(f => /x/.test(f)).sort().pop()")).toBe(true);
    expect(newest.test("fs.readdirSync('data-export').filter(f => /^production-vor-3\\.44\\.0-/.test(f)).sort()[0]")).toBe(false);
  });
});

describe('Pflichtlauf läuft mit niedriger Priorität (PC bleibt bedienbar)', () => {
  it('setzt PRIORITY_BELOW_NORMAL vor dem Start der Teile', () => {
    const src = fs.readFileSync(path.resolve('scripts/pflichtlauf.mjs'), 'utf8');
    const at = src.indexOf('PRIORITY_BELOW_NORMAL');
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(src.indexOf('spawn('));
  });
});

/* Auftrag 56 (T28): Der Vergleichslauf verglich 3.46.0 gegen 3.42.0, weil er den alten Stand nur am Commit-Text „… veröffentlicht“
   suchte. Jetzt gilt die Marke „veroeffentlicht“, die jede Veröffentlichung setzt. */
describe('Vergleichslauf: alter Stand ist der zuletzt veröffentlichte (T28)', () => {
  it('ohne Versionsangabe die Marke „veroeffentlicht“, mit Versionsangabe der Commit-Text', async () => {
    const { spawnSync } = await import('node:child_process');
    const rev = (r: string) => spawnSync('git', ['rev-parse', r], { encoding: 'utf8' }).stdout.trim();
    const { releasedRef } = await import('../../scripts/vergleichslauf.mjs');
    const tag = rev('veroeffentlicht^{commit}');
    if (/^[0-9a-f]{40}$/.test(tag)) expect(releasedRef()).toBe(tag);
    expect(releasedRef('3.42.0')).toBe(rev('eb95dbd'));
    // Quelltext: die Marke kommt vor dem Commit-Text (Gegenprobe gegen das Zurückdrehen)
    const src = fs.readFileSync('scripts/vergleichslauf.mjs', 'utf8');
    expect(src.indexOf("'veroeffentlicht^{commit}'")).toBeGreaterThan(0);
    expect(src.indexOf("'veroeffentlicht^{commit}'")).toBeLessThan(src.indexOf("l.includes(`${version} veröffentlicht`)"));
  });
});
