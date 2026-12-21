// Auftrag 50: Vergleichslauf vor jedem Release. Alle bisherigen Einheiten aller echten Nutzer (Kopie) mit dem alten (live laufenden)
// und dem neuen Stand durchrechnen: Soll, Ablauf, Bewertung, Scores, Prognose, Stufen. Jede Abweichung muss erklärt sein
// (docs/vergleich/<version>.json: [{ "muster": "<Teil des Schlüssels oder Regex>", "grund": "gewollt: …" }]), sonst Release-Stopp.
// Aufruf: node scripts/vergleichslauf.mjs <sicherung.sql|kopie.sqlite> [--ref <git-ref>] [--tag JJJJ-MM-TT] [--bericht <datei.md>]
//   Ohne --ref: der Commit „<Version der echten App> veröffentlicht“ (bzw. die Version aus --alt-version).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const git = (...a) => { const r = spawnSync('git', a, { cwd: ROOT, encoding: 'utf8' }); if (r.status !== 0) throw new Error('git ' + a.join(' ') + ': ' + r.stderr); return r.stdout.trim(); };
const localDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

/* Commit der zuletzt veröffentlichten Version (Commit-Text „…: X.Y.Z veröffentlicht“) */
export function releasedRef(version) {
  /* Auftrag 56 (Fehlerart T28): ohne Versionsangabe gilt die Marke „veroeffentlicht“ (setzt veroeffentlichen.mjs bei jedem Release).
     Vorher nur der Commit-Text „… veröffentlicht“ – 3.43–3.45 hatten keinen, so verglich 3.46.0 gegen 3.42.0 statt gegen die echte 3.45.0. */
  if (!version) { try { return git('rev-parse', 'veroeffentlicht^{commit}'); } catch { /* keine Marke: Commit-Text wie bisher */ } }
  const log = git('log', '--format=%H %s', '-n', '400').split('\n');
  const hit = log.find(l => version ? l.includes(`${version} veröffentlicht`) : / \d+\.\d+\.\d+ veröffentlicht/.test(l));
  if (!hit) throw new Error('Kein veröffentlichter Stand gefunden' + (version ? ' für ' + version : ''));
  return hit.split(' ')[0];
}
function copyOf(src, work, name) {
  const f = path.join(work, name);
  if (src.endsWith('.sqlite')) fs.copyFileSync(src, f); else { const d = new DatabaseSync(f); d.exec(fs.readFileSync(src, 'utf8')); d.close(); }
  return f;
}
function runOne(root, db, day, out) {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'node_modules', 'vite-node', 'vite-node.mjs'), path.join(ROOT, 'scripts', 'vergleichslauf-run.ts'), root, db, day, out], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, TZ: 'Europe/Berlin' }, maxBuffer: 64 << 20 });
  if (r.status !== 0) throw new Error('Vergleichslauf ' + root + ' fehlgeschlagen: ' + (r.stderr || r.stdout).slice(-1500));
  return JSON.parse(fs.readFileSync(out, 'utf8'));
}
export function diffRuns(a, b) {
  const out = [];
  for (const uid of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[uid] || {}, y = b[uid] || {};
    for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) if (JSON.stringify(x[k] ?? null) !== JSON.stringify(y[k] ?? null)) out.push({ user: uid, key: k, alt: x[k] ?? '–', neu: y[k] ?? '–' });
  }
  return out;
}
/* Auftrag 51: eine Erklärung kann „ersetze“ angeben ([[Regex, Ersatz], …]): dann gilt sie nur, wenn der alte Text nach genau diesen Ersetzungen
   dem neuen gleicht (ohne den Prüfwert vorn) – so ist eine Textänderung erklärt, aber keine andere Änderung im selben Wert. */
const textOf = (v) => String(v ?? '').replace(/^[0-9a-f]{12} /, '');
/* Auftrag 51 (3.42.0): Ersatz, der rechnet – „=> `${n[2] - n[1]} min kürzer`“ (n[1], n[2] … = Klammern des Musters als Zahl, wenn möglich).
   So ist „Nur 32 von 45 min“ → „13 min kürzer als geplant“ genau geprüft, nicht nur „irgendein Text an der Stelle“. */
const ersatz = (b) => { if (!String(b).startsWith('=> ')) return b; const fn = new Function('n', 'return ' + String(b).slice(3)); return (...m) => { const g = m.slice(0, -2).filter(x => typeof x === 'string' || x === undefined); return String(fn(g.map(x => (x != null && /^-?\d+(?:\.\d+)?$/.test(x) ? +x : x)))); }; };
export function explain(diffs, rules) {
  return diffs.map(d => { const r = (rules || []).find(x => { const s = `Nutzer ${d.user} ${d.key}`; let hit; try { hit = new RegExp(x.muster).test(s); } catch { hit = s.includes(x.muster); } if (!hit || !x.ersetze) return hit; return x.ersetze.reduce((t, [a, b]) => t.replace(new RegExp(a, 'g'), ersatz(b)), textOf(d.alt)) === textOf(d.neu); }); return { ...d, grund: r ? r.grund : null }; });
}
export async function vergleichslauf(src, { ref = null, day = localDay(), oldVersion = null, log = console.log } = {}) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'vergleich-'));
  const sha = ref ? git('rev-parse', ref) : releasedRef(oldVersion);
  const wt = path.join(ROOT, 'scratch', 'vergleich-alt');
  try { git('worktree', 'remove', '--force', wt); } catch { /* gab es nicht */ }
  if (fs.existsSync(wt)) fs.rmSync(wt, { recursive: true, force: true });
  git('worktree', 'add', '--detach', wt, sha);
  try {
    const alt = runOne(wt, copyOf(src, work, 'alt.sqlite'), day, path.join(work, 'alt.json'));
    const neu = runOne(ROOT, copyOf(src, work, 'neu.sqlite'), day, path.join(work, 'neu.json'));
    const n = Object.values(neu).reduce((s, u) => s + Object.keys(u).filter(k => / \| Soll$/.test(k)).length, 0);
    const rulesFile = path.join(ROOT, 'docs', 'vergleich', VERSION + '.json');
    const rules = fs.existsSync(rulesFile) ? JSON.parse(fs.readFileSync(rulesFile, 'utf8')) : [];
    const list = explain(diffRuns(alt, neu), rules);
    const open = list.filter(d => !d.grund);
    log(`Vergleichslauf ${sha.slice(0, 7)} → ${VERSION} (Stand ${day}): ${n} Einheiten bis heute, ${list.length} Abweichungen, davon ${open.length} ungeklärt.`);
    for (const d of list) log(`  ${d.grund ? 'erklärt' : 'UNGEKLÄRT'} · Nutzer ${d.user} · ${d.key}\n      alt: ${String(d.alt).slice(0, 200)}\n      neu: ${String(d.neu).slice(0, 200)}${d.grund ? '\n      Grund: ' + d.grund : ''}`);
    return { ok: open.length === 0, sessions: n, diffs: list, open, ref: sha };
  } finally {
    try { git('worktree', 'remove', '--force', wt); } catch { /* egal */ }
    try { fs.rmSync(work, { recursive: true, force: true }); } catch { /* egal */ }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const src = process.argv[2];
  if (!src || src.startsWith('--')) { console.error('Aufruf: node scripts/vergleichslauf.mjs <sicherung.sql|kopie.sqlite> [--ref <git-ref>] [--alt-version X.Y.Z] [--tag JJJJ-MM-TT] [--bericht <datei>] [--abweichungen <datei.json>]'); process.exit(2); }
  const lines = [];
  const r = await vergleichslauf(src, { ref: arg('ref', null), day: arg('tag', localDay()), oldVersion: arg('alt-version', null), log: s => { lines.push(s); console.log(s); } });
  if (arg('bericht')) fs.writeFileSync(arg('bericht'), lines.join('\n') + '\n');
  // Auftrag 51: alle Abweichungen ungekürzt (zum Erklären mit genauer Ersetzung, siehe „ersetze“)
  if (arg('abweichungen')) fs.writeFileSync(arg('abweichungen'), JSON.stringify(r.diffs, null, 1));
  console.log(r.ok ? 'OK: keine ungeklärte Abweichung.' : 'ACHTUNG: ungeklärte Abweichungen – Release anhalten.');
  process.exit(r.ok ? 0 : 1);
}
