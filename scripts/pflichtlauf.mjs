// Auftrag 51: Pflichtlauf schneller, ohne weniger zu prüfen.
//   node scripts/pflichtlauf.mjs          voll (Pflicht vor jeder Veröffentlichung der echten App): alles
//   node scripts/pflichtlauf.mjs --schnell während der Arbeit: alle Logik-Tests + Browser-Tests der geänderten Teile
// Ablauf voll:
//   1. gleichzeitig: Typprüfung, alle Logik-Tests (vitest, mehrere Arbeiter), Build
//   2. Browser-Tests in mehreren Teilen gleichzeitig (je Teil eigener Test-Server mit eigener Datenbank im Speicher, playwright.par.config.ts)
//   3. zeitkritische Tests (Bildrate, Gesten, Antwortzeit) danach allein – wie bisher ohne fremde Last
//   4. was in Schritt 2 unter Last scheiterte, läuft einmal allein nach (so wie früher alles lief); scheitert es auch allein = rot
// Ergebnis: scratch/pflichtlauf-<zeit>.json (Dauer je Schritt, Zahl der Prüfungen, die 20 langsamsten Dateien). Rot = Ausgang 1.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
// 19.12.: der Lauf belegt alle Kerne, der PC ruckelte. Niedrige Priorität (erben alle Browser, Server und Test-Arbeiter):
// eigene Programme gehen vor, die Tests nehmen, was übrig bleibt. Was dadurch unter Last scheitert, läuft wie immer allein nach.
if (!process.env.PFLICHT_NORMAL_PRIO) { try { os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* egal */ } }
const args = process.argv.slice(2);
const FAST = args.includes('--schnell');
const CORES = os.availableParallelism ? os.availableParallelism() : os.cpus().length;
// WebKit (iPhone-Browser) unter Windows: ab 4 gleichzeitigen WebKit-Prozessen hängen Seitenaufrufe bis zu 110 s
// („page.goto: Timeout was reached“), mit 2 nicht (gemessen Auftrag 51) → WebKit eigene, kleinere Teilung.
const WK_SHARDS = Number(process.env.PW_WK_SHARDS || 2);
// Browser-Teile gesamt nach Speicher (Fehlerart T5): je Teil laufen Browser, Test-Server und Playwright. Gemessen Auftrag 51 auf 16 GB:
// 8+2 Teile → Seiten laden nicht mehr (Hunderte Zeitüberschreitungen), 4+2 → grün in 52 min. Also etwa 2,6 GB je Teil, höchstens Kerne/2.
const MEM_GB = os.totalmem() / 2 ** 30;
const PARTS = Math.max(3, Math.min(10, Math.floor(MEM_GB / 2.6)));
const SHARDS = Number(process.env.PW_SHARDS || Math.max(1, Math.min(Math.floor(CORES / 2), PARTS - WK_SHARDS)));
const VITEST_WORKERS = String(process.env.VITEST_WORKERS || Math.max(2, Math.min(8, Math.floor(CORES / 2))));
/** zeitkritische Browser-Tests (messen Bildabstände bzw. Antwortzeiten): laufen allein */
export const QUIET = ['auftrag33-tabbar.spec.ts', 'tabbar.spec.ts', 'auftrag35-tabtipp.spec.ts', 'auftrag30-rueckkehr.spec.ts', 'auftrag31-coach.spec.ts'];
// Auftrag 51: lange WebKit-Prüfer (zusammen etwa 17 min) als eigener Teil, der startet, sobald der erste Chromium-Teil fertig ist –
// sonst landen sie im selben WebKit-Teil (Teilung nach Zahl der Tests, nicht nach Dauer) und verlängern den Lauf um 15 bis 20 min
export const LONG_WK = ['auftrag51-zufall.spec.ts', 'auftrag51-feldpruefer.spec.ts'];
const STAMP = new Date().toISOString().replace(/[:.]/g, '-');
const OUT = path.join(ROOT, 'scratch', `pflichtlauf-${STAMP}`);
fs.mkdirSync(OUT, { recursive: true });
const NODE = process.execPath;
const bin = rel => path.join(ROOT, 'node_modules', ...rel.split('/'));
const env = extra => ({ ...process.env, VITE_APP_ENV: process.env.VITE_APP_ENV || 'test', FORCE_COLOR: '0', ...extra });

function run(name, cmd, argv, extra = {}) {
  const t0 = Date.now(); const log = path.join(OUT, name + '.log');
  return new Promise(resolve => {
    const out = fs.createWriteStream(log);
    const p = spawn(cmd, argv, { cwd: ROOT, env: env(extra), stdio: ['ignore', 'pipe', 'pipe'] });
    p.stdout.pipe(out, { end: false }); p.stderr.pipe(out, { end: false });
    p.on('close', code => { out.end(); const s = Math.round((Date.now() - t0) / 1000); console.log(`${code === 0 ? 'ok  ' : 'ROT '} ${name} (${s} s)`); resolve({ name, code, s, log }); });
  });
}
// Fehlerart T19 (Veröffentlichung 3.44.0): Teil chromium-2 brach nach 5 s ab (EPERM im gemeinsamen Zwischenspeicher von Playwright, alle
// Teile starteten gleichzeitig) und lieferte 0 Tests mit einem Ladefehler – die Auswertung hätte das als „nichts gescheitert“ gezählt.
// Jetzt: eigener Zwischenspeicher je Teil (PWTEST_CACHE_DIR), und ein Teil mit Ladefehler läuft einmal neu; bleibt der Fehler, ist der Lauf rot.
const pwOnce = (name, files, extra, more = []) => run(name, NODE, [bin('@playwright/test/cli.js'), 'test', '--config', 'playwright.par.config.ts', ...more, ...files], { PW_JSON: path.join(OUT, name + '.json'), PWTEST_CACHE_DIR: path.join(OUT, 'pw-cache', name), ...extra });
const partErrors = [];
/** Ladefehler eines Teils (Datei fehlt, nicht lesbar oder „errors“ außerhalb der Tests) */
function loadErrors(name) { const j = readJson(path.join(OUT, name + '.json')); if (!j) return ['keine Ergebnisdatei']; return (j.errors || []).map(e => String(e.message || e).split('\n')[0].slice(0, 200)); }
async function pw(name, files, extra, more = []) {
  let r = await pwOnce(name, files, extra, more);
  if (loadErrors(name).length) { console.log(`Teil ${name} mit Ladefehler (${loadErrors(name)[0]}) – läuft einmal neu`); r = await pwOnce(name + '-neu', files, extra, more); }
  const e = loadErrors(r.name); if (e.length) partErrors.push(`${r.name}: ${e[0]}`);
  return r;
}

/** geänderte Dateien gegenüber main (und noch nicht gespeichert) → Browser-Tests, die sie betreffen */
function changedSpecs() {
  const g = (...a) => spawnSync('git', a, { cwd: ROOT, encoding: 'utf8' }).stdout.split(/\r?\n/).filter(Boolean);
  // Vergleich mit dem zuletzt veröffentlichten Stand (Marke aus veroeffentlichen.mjs), sonst mit main
  const since = g('tag', '-l', 'veroeffentlicht').length ? 'veroeffentlicht' : 'main';
  const files = [...new Set([...g('diff', '--name-only', since + '...HEAD'), ...g('diff', '--name-only'), ...g('diff', '--name-only', '--cached'), ...g('ls-files', '--others', '--exclude-standard')])];
  const specs = fs.readdirSync(path.join(ROOT, 'tests', 'e2e')).filter(f => f.endsWith('.spec.ts'));
  const pick = new Set(['app.spec.ts']);
  for (const f of files) {
    if (f.startsWith('tests/e2e/') && f.endsWith('.spec.ts')) pick.add(path.basename(f));
    const base = path.basename(f).replace(/\.(ts|mjs|css)$/, '');
    if (!/^(web|shared)\//.test(f) || base.length < 3) continue;
    for (const s of specs) { const src = fs.readFileSync(path.join(ROOT, 'tests', 'e2e', s), 'utf8'); if (src.includes(base)) pick.add(s); }
    if (f.startsWith('web/src/') && /\.css$|kit\.ts$|main\.ts$/.test(f)) ['layout.spec.ts', 'auftrag29-ueberlauf.spec.ts', 'auftrag35-kontrast.spec.ts'].forEach(x => pick.add(x));
    // Fehlerart T11 (Release-Lauf 3.42.0): Coach-Text geändert (shared/coach/explain.ts), der Browser-Test mit dem alten Wortlaut nennt die
    // Datei nicht und lief im Schnelllauf nicht mit – erst der volle Lauf fand ihn. Coach- und Text-Code → alle Tests, die Coach-Nachrichten lesen.
    if (/^shared\/(coach\/|texttidy\.ts)/.test(f)) for (const s of specs) { if (/\.msg\.coach|#coach-in|go=coach/.test(fs.readFileSync(path.join(ROOT, 'tests', 'e2e', s), 'utf8'))) pick.add(s); }
  }
  return [...pick].filter(s => specs.includes(s));
}
function readJson(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } }
function pwResults(file) {
  const j = readJson(file); const res = []; if (!j) return res;
  const walk = (suite, fileName) => {
    for (const s of suite.suites || []) walk(s, s.file || fileName);
    for (const sp of suite.specs || []) for (const t of sp.tests || []) {
      const last = (t.results || [])[t.results.length - 1] || {};
      res.push({ file: sp.file || fileName, title: sp.title, line: sp.line, project: t.projectName, status: t.status === 'skipped' ? 'skipped' : last.status === 'passed' ? 'passed' : last.status || t.status, ms: (t.results || []).reduce((a, r) => a + (r.duration || 0), 0) });
    }
  };
  for (const s of j.suites || []) walk(s, s.file);
  return res;
}
function vitestCounts(log) {
  const txt = fs.readFileSync(log, 'utf8').replace(/\x1b\[[0-9;]*m/g, '');
  const m = /Tests\s+(?:(\d+) failed \| )?(\d+) passed(?: \| (\d+) skipped)?/.exec(txt);
  const per = [...txt.matchAll(/^\s*[✓×❯]\s+(\S+\.test\.ts)\s+\((\d+) tests?[^)]*\)\s+(\d+)ms/gm)].map(x => ({ file: x[1], ms: +x[3] }));
  return { failed: m && m[1] ? +m[1] : 0, passed: m ? +m[2] : 0, skipped: m && m[3] ? +m[3] : 0, per };
}

// Fehlerart T8: kein Pflichtlauf neben einem anderen Test-Lauf (sonst rote Browser-Tests durch Last statt durch Fehler)
const { otherRuns, processList, loadWatch, vitestFailures, othersWatch } = await import('./lib/fremdlast.mjs');
{
  const others = process.env.PFLICHT_TROTZ_LAST ? [] : otherRuns(processList());
  if (others.length) { console.error(`Abbruch: es läuft schon ein anderer Test-Lauf (Fehlerart T8), Ergebnisse wären durch die Last verfälscht:\n${others.map(p => `  ${p.pid} ${p.cmd.slice(0, 160)}`).join('\n')}\nErst beenden (oder PFLICHT_TROTZ_LAST=1).`); process.exit(2); } }
const T0 = Date.now();
// Last mitschreiben (Fehlerart T8): zeigt bei roten Browser-Tests, ob der Rechner gerade überlastet war
const LOAD = loadWatch(15000, T0);
// Auftrag 55 (T8): auch fremde Läufe, die erst während des Laufs dazukommen, sofort melden und im Ergebnis nennen
const OTHERS = process.env.PFLICHT_TROTZ_LAST ? null : othersWatch(60000);
console.log(`Pflichtlauf ${FAST ? 'schnell' : 'voll'}: ${CORES} Kerne, ${Math.round(MEM_GB)} GB, ${SHARDS}+${WK_SHARDS} Browser-Teile (Chromium+WebKit), ${VITEST_WORKERS} Logik-Arbeiter. Protokolle: ${path.relative(ROOT, OUT)}`);
// 1. Typprüfung, Logik-Tests und Build gleichzeitig
const step1 = await Promise.all([
  run('typpruefung', NODE, [bin('typescript/bin/tsc'), '--noEmit', '-p', 'tsconfig.json']),
  run('logik', NODE, [bin('vitest/vitest.mjs'), 'run'], { VITEST_WORKERS, ...(process.env.STAMIO_LONG === '1' ? { LT_LONG: '1', FUZZ_N: '5000' } : {}) }),
  run('build', NODE, [bin('vite/bin/vite.js'), 'build']),
  // Auftrag 56 (R1): Bericht nennt nur vorhandene Dateien, jedes „ja“ mit Beleg
  run('bericht', NODE, [path.join(ROOT, 'scripts', 'bericht-pruefen.mjs')])
]);
const summary = { art: FAST ? 'schnell' : 'voll', kerne: CORES, teile: `${SHARDS} Chromium + ${WK_SHARDS} WebKit`, schritte: {}, logik: null, browser: { passed: 0, failed: 0, skipped: 0, flaky: [] } };
for (const r of step1) summary.schritte[r.name] = r.s;
summary.logik = vitestCounts(path.join(OUT, 'logik.log'));
let red = step1.filter(r => r.code !== 0).map(r => r.name);
// Logik unter Last gescheitert (Fehlerart T8, Release-Lauf 3.42.0) → rote Dateien einmal allein nachprüfen. Nur wenn höchstens 10 Dateien
// rot sind und alle sonstigen Fehler reine Zeitüberschreitungen von Vitest beim Melden sind; ein echter Fehler scheitert allein wieder.
if (red.includes('logik')) {
  const lf = vitestFailures(fs.readFileSync(path.join(OUT, 'logik.log'), 'utf8'));
  if (lf.counted && lf.loadOnly && lf.files.length <= 10) {
    const t1 = Date.now();
    const again = lf.files.length ? await run('logik-nachpruefung', NODE, [bin('vitest/vitest.mjs'), 'run', ...lf.files]) : { code: 0 };
    summary.schritte.logik_nachpruefung = Math.round((Date.now() - t1) / 1000);
    if (again.code === 0) {
      const c = lf.files.length ? vitestCounts(path.join(OUT, 'logik-nachpruefung.log')) : { passed: 0 };
      summary.logik.passed += summary.logik.failed; summary.logik.failed = 0;
      summary.logik.nachgeprueft = { dateien: lf.files, bestanden: c.passed, lastfehler: lf.unhandled.length };
      red = red.filter(n => n !== 'logik');
    }
  }
}
if (step1.find(r => r.name === 'build').code !== 0) { console.error('Build rot – Browser-Tests nicht möglich.'); finish(); }

// 2. Browser-Tests in Teilen
const specs = FAST ? changedSpecs() : [];
if (FAST) console.log('Browser-Tests der geänderten Teile: ' + specs.join(', '));
const quietHere = FAST ? QUIET.filter(q => specs.includes(q)) : QUIET;
const t2 = Date.now();
const shardFiles = FAST ? specs.filter(s => !QUIET.includes(s)).map(s => 'tests/e2e/' + s) : [];
const parts = [];
const longHere = FAST ? LONG_WK.filter(f => shardFiles.includes('tests/e2e/' + f)) : LONG_WK;
if (!FAST || shardFiles.length) {
  const chromium = [];
  for (let i = 1; i <= SHARDS; i++) chromium.push(pw(`chromium-${i}`, shardFiles, { PW_PORT: String(4300 + i), PW_IGNORE: QUIET.join(',') }, ['--project=chromium-iphone', `--shard=${i}/${SHARDS}`]));
  parts.push(...chromium);
  const wkFiles = FAST ? shardFiles.filter(f => !longHere.includes(path.basename(f))) : shardFiles;
  if (!FAST || wkFiles.length) for (let i = 1; i <= WK_SHARDS; i++) parts.push(pw(`webkit-${i}`, wkFiles, { PW_PORT: String(4320 + i), PW_IGNORE: [...QUIET, ...longHere].join(',') }, ['--project=webkit-iphone', `--shard=${i}/${WK_SHARDS}`]));
  if (longHere.length) parts.push((chromium.length ? Promise.race(chromium) : Promise.resolve()).then(() => pw('webkit-lang', longHere.map(f => 'tests/e2e/' + f), { PW_PORT: '4330', PW_IGNORE: QUIET.join(',') }, ['--project=webkit-iphone'])));
}
const shardRes = await Promise.all(parts);
summary.schritte.browser_parallel = Math.round((Date.now() - t2) / 1000);
let results = shardRes.flatMap(r => pwResults(path.join(OUT, r.name + '.json')));
// 3. zeitkritische Tests allein
const t3 = Date.now();
if (quietHere.length) { const q = await pw('browser-ruhig', quietHere.map(f => 'tests/e2e/' + f), { PW_PORT: '4299' }); results = results.concat(pwResults(path.join(OUT, q.name + '.json'))); }
summary.schritte.browser_ruhig = Math.round((Date.now() - t3) / 1000);
// 4. unter Last gescheitert → einmal allein nachprüfen
const failed = results.filter(r => r.status !== 'passed' && r.status !== 'skipped');
// Nachprüfung allein für alle Fehlschläge bis 300: ein echter Fehler scheitert dort wieder und bleibt rot. Früher nur bis 60 – der zweite
// Release-Lauf 3.41.0 hatte 73 Fehlschläge durch eine Lastspitze (Fehlerart T8), alle allein grün, und blieb trotzdem rot.
// Über 300 (mehr als ein Viertel) ist der Lauf kaputt; dann gleich rot.
if (failed.length && failed.length <= 300) {
  const t4 = Date.now();
  // 3 Teile mit je eigenem Test-Server und einem Arbeiter (ein Arbeiter allein brauchte 25 min). Nicht 3 Arbeiter an einem Server
  // (Fehlerart T9): Tests mit Server-Zustand (Meldungen beim Betreiber, Abgleich, KI-Zähler) stören sich dort gegenseitig – Release-Lauf
  // 3.41.0: 3 Tests in der Nachprüfung rot, allein und je Teil grün.
  const targets = [...new Set(failed.map(f => `tests/e2e/${path.basename(f.file)}:${f.line}`))];
  const again = await Promise.all([1, 2, 3].map(i => pw(`browser-nachpruefung-${i}`, targets, { PW_PORT: String(4294 + i) }, [`--shard=${i}/3`])));
  const ok = new Set(again.flatMap(r => pwResults(path.join(OUT, r.name + '.json'))).filter(r => r.status === 'passed').map(r => `${r.file}|${r.line}|${r.project}`));
  for (const f of failed) if (ok.has(`${f.file}|${f.line}|${f.project}`)) { f.status = 'passed'; summary.browser.flaky.push(`${path.basename(f.file)}:${f.line} [${f.project}] ${f.title}`); }
  summary.schritte.browser_nachpruefung = Math.round((Date.now() - t4) / 1000);
}
for (const r of results) summary.browser[r.status === 'passed' ? 'passed' : r.status === 'skipped' ? 'skipped' : 'failed']++;
summary.browser.rot = results.filter(r => r.status !== 'passed' && r.status !== 'skipped').map(r => `${path.basename(r.file)}:${r.line} [${r.project}] ${r.title}`);
summary.browser.ladefehler = partErrors;
if (partErrors.length) console.log('ROT: Teil ohne vollständiges Ergebnis (T19): ' + partErrors.join(' | '));
if (summary.browser.failed || partErrors.length || (!results.length && (!FAST || specs.length))) red.push('browser');
// langsamste Dateien
const perFile = new Map();
for (const r of results) { const k = `e2e ${r.project.replace('-iphone', '')} ${path.basename(r.file)}`; perFile.set(k, (perFile.get(k) || 0) + r.ms); }
for (const u of summary.logik.per) perFile.set('unit ' + u.file, u.ms);
summary.langsamste = [...perFile].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([k, ms]) => `${Math.round(ms / 1000)} s  ${k}`);
finish();

function finish() {
  summary.dauer_s = Math.round((Date.now() - T0) / 1000);
  summary.pruefungen = (summary.logik ? summary.logik.passed : 0) + summary.browser.passed;
  summary.rot = red;
  summary.last = LOAD.stop();
  summary.fremdeLaeufe = OTHERS ? OTHERS.stop() : [];
  if (summary.fremdeLaeufe.length) console.log(`Achtung (T8): fremde Test-Läufe während des Pflichtlaufs – rote Browser-Tests können daher kommen:\n  ${summary.fremdeLaeufe.join('\n  ')}`);
  fs.writeFileSync(OUT + '.json', JSON.stringify(summary, null, 2));
  const mm = s => `${Math.floor(s / 60)} min ${s % 60} s`;
  console.log(`\nPflichtlauf ${summary.art}: ${mm(summary.dauer_s)} · Logik ${summary.logik ? summary.logik.passed : 0} bestanden${summary.logik && summary.logik.failed ? `, ${summary.logik.failed} ROT` : ''} · Browser ${summary.browser.passed} bestanden${summary.browser.failed ? `, ${summary.browser.failed} ROT` : ''}, ${summary.browser.skipped} übersprungen`);
  if (summary.logik && summary.logik.nachgeprueft) console.log(`Logik unter Last gescheitert, allein bestanden: ${summary.logik.nachgeprueft.dateien.join(', ') || '–'} (${summary.logik.nachgeprueft.lastfehler} Zeitüberschreitungen beim Melden)`);
  if (summary.browser.flaky.length) console.log(`Unter Last gescheitert, allein bestanden (${summary.browser.flaky.length}): ` + summary.browser.flaky.join(' | '));
  console.log(summary.last.text + (summary.last.spitzenMinuten && summary.last.spitzenMinuten.length ? ` (Spitzen in Minute ${summary.last.spitzenMinuten.slice(0, 12).join(', ')}${summary.last.spitzenMinuten.length > 12 ? ' …' : ''})` : ''));
  if (summary.browser.rot && summary.browser.rot.length) console.log('ROT: ' + summary.browser.rot.join('\n     '));
  console.log(red.length ? `ROT: ${red.join(', ')}` : 'GRÜN');
  process.exit(red.length ? 1 : 0);
}
