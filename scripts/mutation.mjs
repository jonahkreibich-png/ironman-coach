// Auftrag 51, Test-Prüfer (Mutationstests): baut in die wichtigsten Rechen-Teile absichtlich kleine Fehler ein (je einen) und prüft,
// ob die Tests sie finden. Läuft in einer eigenen Arbeitskopie (git worktree unter scratch/), der echte Ordner bleibt unberührt.
//   node scripts/mutation.mjs [--n 24] [--nur Plan,Felder] [--ref HEAD]
// Ergebnis: scratch/mutation-<zeit>.json und eine Tabelle (gefunden / eingebaut je Teil, überlebende Fehler mit Stelle).
// Einmal pro Auftrag bzw. nachts (nicht im Pflichtlauf: dauert je nach Zahl 20–60 min).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const N = Number(arg('--n', 24));
const ONLY = arg('--nur', '');
const REF = arg('--ref', 'HEAD');
/** wichtigste Teile: Datei und Tests, die sie prüfen (direkte Importe, ohne lange Simulationen) */
export const TARGETS = [
  { name: 'Plan', file: 'shared/plangen.ts' },
  { name: 'Ablauf', file: 'shared/ablauf.ts' },
  { name: 'Zuordnung', file: 'shared/watchmap.ts' },
  { name: 'Scores', file: 'shared/scores.ts' },
  { name: 'Prognose', file: 'shared/prognosis.ts' },
  { name: 'Zwei-von-drei', file: 'shared/triple.ts' },
  { name: 'Felder', file: 'shared/validate.ts' },
  // Auftrag 53: Mitteilungen (Morgen, Erinnerung, Rückfragen) – Tests, die server/src/notify importieren
  { name: 'Mitteilungen', file: 'server/src/notify.ts' }
];
const SLOW = /longterm|longitudinal|gross|many|sim36|push43|fuzz|chat\.test|coach-quality21|auftrag15-many|auftrag17-many/;
export function testsFor(file, root = ROOT) {
  const mod = path.basename(file, '.ts');
  const dir = path.join(root, 'tests', 'unit');
  return fs.readdirSync(dir).filter(f => f.endsWith('.test.ts') && !SLOW.test(f)).filter(f => new RegExp(`${path.posix.dirname(file.replace(/\\/g, '/'))}/${mod}['"]`).test(fs.readFileSync(path.join(dir, f), 'utf8'))).map(f => 'tests/unit/' + f);
}
/* Fehler-Arten (je eine kleine Änderung) */
const OPS = [
  [/ <= /, ' < '], [/ < /, ' <= '], [/ >= /, ' > '], [/ > /, ' >= '], [/ === /, ' !== '], [/ !== /, ' === '],
  [/ && /, ' || '], [/ \|\| /, ' && '], [/ \+ /, ' - '], [/ - /, ' + '], [/ \* /, ' / '], [/ \/ /, ' * '],
  [/Math\.max\(/, 'Math.min('], [/Math\.min\(/, 'Math.max('], [/\btrue\b/, 'false'], [/\bfalse\b/, 'true'],
  [/(?<![\w.])(\d+)(?![\w.])/, m => String(+m + 1)], [/return !/, 'return ']
];
/** alle möglichen Fehler einer Datei (ohne Kommentare und Import-Zeilen) */
export function candidates(src) {
  const out = []; const lines = src.split('\n'); let inBlock = false;
  lines.forEach((line, i) => {
    const t = line.trim();
    if (inBlock) { if (t.includes('*/')) inBlock = false; return; }
    if (t.startsWith('/*') && !t.includes('*/')) { inBlock = true; return; }
    // Auftrag 51: Kommentare in derselben Zeile (/** … */) ausblenden – Änderungen dort sind keine Fehler und verfälschten die Quote
    const t2 = t.replace(/\/\*.*?\*\//g, '').trim();
    if (!t2 || t2.startsWith('//') || t.startsWith('*') || t2.startsWith('import ') || t2.startsWith('export type') || t2.startsWith('export interface') || /^\w+\??:\s/.test(t2)) return;
    const code = line.replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`/g, s => ' '.repeat(s.length)).replace(/\/\*.*?\*\//g, s => ' '.repeat(s.length)).replace(/\/\/.*$/, '');
    OPS.forEach(([re, rep], k) => {
      const g = new RegExp(re.source, 'g'); let m;
      while ((m = g.exec(code))) { out.push({ line: i, col: m.index, len: m[0].length, op: k, from: m[0], to: typeof rep === 'function' ? m[0].replace(re, rep) : m[0].replace(re, rep) }); if (!m[0].length) g.lastIndex++; }
    });
  });
  return out;
}
export function apply(src, c) { const lines = src.split('\n'); const l = lines[c.line]; lines[c.line] = l.slice(0, c.col) + c.to + l.slice(c.col + c.len); return lines.join('\n'); }
/** Auftrag 53: Änderungen, die nachweislich nichts ändern (gleiches Ergebnis für jede Eingabe). Sie zählen nicht mit und stehen
 *  im Bericht als „gleichwertig“ mit Grund. Nur mit Begründung ergänzen. */
export const EQUIV = [
  { why: 'num(): „v == null && v === \'\'“ ist nie wahr, dann liefert parseFloat für null/undefined/\'\' ohnehin NaN → null',
    test: (c, line) => c.from.trim() === '||' && line.slice(c.col - 9).startsWith("v == null || v === ''") && line.includes('parseFloat(String(v)') && /isFinite\((\w+)\)( && \1 > 0)? \? \1 : null/.test(line) },
  { why: 'twoPart() bei „min“: nur eine Lesart, „ask“ wirkt erst ab zwei Lesarten (pick: ask && ok.length > 1)',
    test: (c, line) => c.from === 'false' && /kind === 'min'\) return \{ c: \[[^,\]]*\], ask: false \}/.test(line) },
  { why: 'Rundungs-Toleranz 1e-9 → 1e-10: Eingaben haben höchstens 2–3 Nachkommastellen, beide Grenzen trennen gleich',
    test: (c, line) => c.from === '9' && line.slice(c.col - 3, c.col + 1) === '1e-9' },
  // Auftrag 53: stetige Übergänge – an der Grenze liefern beide Zweige denselben Wert
  { why: 'longDecay: bei a = WINDOW ist exp(0) = 1, gleich dem anderen Zweig',
    test: (c, line) => c.from.trim() === '<=' && line.includes('a <= WINDOW ? 1 : Math.exp(-Math.LN2 * (a - WINDOW)') },
  { why: 'Alters-Faktor: bei 35 bzw. 60 Jahren ist der Abzug (age − 35) bzw. (age − 60) genau 0',
    test: (c, line) => c.from.trim() === '>' && /age > 35\) f \/= Math\.max\(0\.45, 1 - 0\.0075 \* \(age - 35\) - \(age > 60 \? 0\.006 \* \(age - 60\)/.test(line) },
  { why: 'Prognose-Rückgang: bei weeks = R sind beide Zweige 0',
    test: (c, line) => c.from.trim() === '<=' && line.includes('gain = weeks <= R ? -loss * (1 - weeks / R) : gain * (weeks - R) / weeks') },
  { why: 'inWindow: a = b ist vorher schon ausgeschlossen, „a > b“ und „a >= b“ sind gleich',
    test: (c, line) => c.from.trim() === '>' && line.includes('a === b) return false; return a > b ?') && line.slice(c.col - 1, c.col + 4) === 'a > b' },
  // Auftrag 54
  { why: 'dayRanking: Startgrenze −1 → −2; alle Zeitpunkte sind Minuten ≥ 0 (Erinnerung ab 9 Uhr minus Vorlauf, sonst feste Uhrzeiten), „> −1“ und „> −2“ trennen gleich',
    test: (c, line) => c.from === '1' && line.includes('buildJobs(L, { ...b, hour: 23, minute: 59 }, prefs, -1, hist)') && line.slice(c.col - 1, c.col + 1) === '-1' },
  { why: 'withSteady: cur = p hieße, eine Zeile gehört schon zu diesem Teil – solche Teile sind vorher übersprungen (used.has), „>“ und „>=“ trennen gleich',
    test: (c, line) => c.from.trim() === '>' && line.includes('if (cur > p) { at = k; break; }') && line.slice(c.col - 3, c.col + 3) === 'cur > ' },
  { why: 'withSteady: „steady“ setzt danach stampRows aus dem Soll neu (einziger Aufruf: ivRowsFor → stampRows)',
    test: (c, line) => c.from === 'true' && line.includes('out.splice(at, 0, { ti: t.i, set: t.set, steady: true });') },
  { why: 'Prognose, Kraul-Lernende: Am Stück zählt nur als „reicht für die Strecke“ (contM ≥ raceM); min(max(raceM, 25), x) und min(max(raceM, 26), x) liegen für jedes x auf derselben Seite von raceM',
    test: (c, line) => c.from === '25' && line.includes(': learn ? Math.min(Math.max(raceM, 25), 25 * Math.pow(2, (W - 26) / 8)) : 0;') && c.col > line.indexOf(': learn ?') && line.slice(c.col - 16, c.col) === 'Math.max(raceM, ' },
  { why: 'markText: cur ist immer p.raw und nie leer (Aufrufer überspringen p.raw == null) – die Zeile wird nie erreicht',
    test: (c, line) => c.from === 'false' && line.includes('if (cur == null) return { text: `${label}: ${fmt(raw)}`, done: false };') }
];
export const equivOf = (c, src) => { const line = src.split('\n')[c.line]; const e = EQUIV.find(x => x.test(c, line)); return e ? e.why : null; };
/** Auftrag 53 (Fehlerart T16): nicht exportierte Funktionen, die in der Datei nie aufgerufen werden (toter Code – ihre Fehler kann kein Test finden) */
export function deadFunctions(src) {
  const names = [...src.matchAll(/^(?:async )?function (\w+)\(|^const (\w+) = (?:\([^)]*\)|\w+) =>/gm)].map(m => m[1] || m[2]);
  return names.filter(n => (src.match(new RegExp('\\b' + n + '\\b', 'g')) || []).length === 1);
}
/** gleichmäßig verteilt, reproduzierbar (je Fehler-Art reihum, damit nicht nur Zahlen geändert werden) */
export function sample(list, n) {
  const byOp = new Map(); for (const c of list) { if (!byOp.has(c.op)) byOp.set(c.op, []); byOp.get(c.op).push(c); }
  const groups = [...byOp.values()]; const pick = []; let r = 0;
  while (pick.length < n && groups.some(g => g.length)) { for (const g of groups) { if (!g.length || pick.length >= n) continue; const idx = Math.floor(((r * 7919) % 9973) / 9973 * g.length); pick.push(g.splice(idx, 1)[0]); } r++; }
  return pick.sort((a, b) => a.line - b.line || a.col - b.col);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const WT = path.join(ROOT, 'scratch', 'mutation-wt');
  if (fs.existsSync(WT)) { try { fs.unlinkSync(path.join(WT, 'node_modules')); } catch { /* keine Verknüpfung */ } spawnSync('git', ['worktree', 'remove', '--force', WT], { cwd: ROOT }); }
  const add = spawnSync('git', ['worktree', 'add', '--detach', WT, REF], { cwd: ROOT, encoding: 'utf8' });
  if (add.status !== 0) { console.error(add.stderr); process.exit(1); }
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(WT, 'node_modules'), 'junction');
  const vitest = path.join(ROOT, 'node_modules', 'vitest', 'vitest.mjs');
  const runTests = files => { const t0 = Date.now(); const r = spawnSync(process.execPath, [vitest, 'run', '--bail=1', ...files], { cwd: WT, encoding: 'utf8', env: { ...process.env, VITEST_WORKERS: '6', FORCE_COLOR: '0' }, timeout: 600000 }); return { ok: r.status === 0, s: (Date.now() - t0) / 1000, out: (r.stdout || '') + (r.stderr || '') }; };
  const report = { ref: REF, n: N, teile: [] };
  try {
    for (const t of TARGETS.filter(x => !ONLY || ONLY.split(',').includes(x.name))) {
      const tests = testsFor(t.file, WT); const abs = path.join(WT, t.file); const orig = fs.readFileSync(abs, 'utf8');
      const base = runTests(tests);
      if (!base.ok) { console.error(`${t.name}: Tests ohne eingebauten Fehler schon rot – übersprungen`); report.teile.push({ ...t, tests, fehler: 'Basis rot' }); continue; }
      const dead = deadFunctions(orig); if (dead.length) console.log(`${t.name}: nie aufgerufen (toter Code): ${dead.join(', ')}`);
      const picks = sample(candidates(orig), N); const res = [];
      for (const c of picks) {
        const eq = equivOf(c, orig);
        if (eq) { res.push({ line: c.line + 1, from: c.from.trim(), to: c.to.trim(), status: 'gleichwertig', why: eq }); continue; }
        const mutated = apply(orig, c);
        try { transformSync(mutated, { loader: 'ts' }); } catch { res.push({ ...c, status: 'ungültig' }); continue; }
        fs.writeFileSync(abs, mutated);
        const r = runTests(tests);
        res.push({ line: c.line + 1, from: c.from.trim(), to: c.to.trim(), code: orig.split('\n')[c.line].trim().slice(0, 140), status: r.ok ? 'überlebt' : 'gefunden', s: Math.round(r.s) });
        fs.writeFileSync(abs, orig);
        process.stdout.write(r.ok ? 'x' : '.');
      }
      const valid = res.filter(x => x.status !== 'ungültig' && x.status !== 'gleichwertig'); const killed = valid.filter(x => x.status === 'gefunden').length;
      console.log(`\n${t.name} (${t.file}): ${killed}/${valid.length} gefunden (${valid.length ? Math.round(killed / valid.length * 100) : 0} %), Tests: ${tests.length} Dateien, Basis ${Math.round(base.s)} s`);
      report.teile.push({ name: t.name, file: t.file, tests, toterCode: dead, gefunden: killed, eingebaut: valid.length, ueberlebt: valid.filter(x => x.status === 'überlebt'), gleichwertig: res.filter(x => x.status === 'gleichwertig') });
    }
  } finally {
    // erst die Verknüpfung auf node_modules lösen (sonst würde das Entfernen der Arbeitskopie hineinlaufen), dann die Kopie
    try { fs.unlinkSync(path.join(WT, 'node_modules')); } catch (e) { console.error('Verknüpfung node_modules nicht gelöst – Arbeitskopie bleibt stehen: ' + WT); process.exit(1); }
    spawnSync('git', ['worktree', 'remove', '--force', WT], { cwd: ROOT });
  }
  const all = report.teile.filter(x => x.eingebaut); report.gesamt = { gefunden: all.reduce((a, x) => a + x.gefunden, 0), eingebaut: all.reduce((a, x) => a + x.eingebaut, 0) };
  fs.writeFileSync(path.join(ROOT, 'scratch', `mutation-${stamp}.json`), JSON.stringify(report, null, 2));
  console.log(`\nGesamt: ${report.gesamt.gefunden}/${report.gesamt.eingebaut} gefunden (${Math.round(report.gesamt.gefunden / Math.max(1, report.gesamt.eingebaut) * 100)} %) → scratch/mutation-${stamp}.json`);
}
