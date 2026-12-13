/* Auftrag 51, Fehlerart T8: fremde Last während des Pflichtlaufs. Beim Release-Lauf 3.41.0 (12.12.) liefen nebenher alle Logik-Tests in
   einem zweiten Arbeitsordner; 81 Browser-Tests wurden rot (Seiten luden nicht rechtzeitig), obwohl der Code in Ordnung war.
   Der Pflichtlauf prüft deshalb beim Start, ob schon ein anderer Test-Lauf arbeitet, und bricht dann mit einer klaren Meldung ab. */
import { spawnSync } from 'node:child_process';

const TEST_RUN = /vitest(?:\.mjs|[\\/]dist[\\/]\S*)?["']?\s+(?:run|--run)\b|[\\/]vitest\.mjs["']?(?:\s|$)|(?:playwright|@playwright[\\/]test)[\\/]\S*cli\.js["']?\s+test\b|playwright(?:\.cmd)?["']?\s+test\b|pflichtlauf\.mjs/i;

/** andere laufende Test-Läufe (ohne den eigenen Prozess und dessen Eltern) */
export function otherRuns(list, self = [process.pid, process.ppid]) {
  return (list || []).filter(p => p && p.cmd && !self.includes(p.pid) && TEST_RUN.test(p.cmd) && !/fremdlast/.test(p.cmd));
}

/** laufende Prozesse mit Befehlszeile (Windows über CIM, sonst ps) */
export function processList() {
  if (process.platform === 'win32') {
    const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', 'Get-CimInstance Win32_Process | Where-Object { $_.Name -eq "node.exe" } | Select-Object ProcessId,CommandLine | ConvertTo-Json -Compress'], { encoding: 'utf8', timeout: 30000 });
    try { const j = JSON.parse(r.stdout || '[]'); return (Array.isArray(j) ? j : [j]).map(x => ({ pid: x.ProcessId, cmd: String(x.CommandLine || '') })); } catch (e) { return []; }
  }
  const r = spawnSync('ps', ['-eo', 'pid=,args='], { encoding: 'utf8' });
  return String(r.stdout || '').split('\n').map(l => /^\s*(\d+)\s+(.*)$/.exec(l)).filter(Boolean).map(m => ({ pid: +m[1], cmd: m[2] }));
}

/* Zweiter Release-Lauf 3.41.0 (12.12.): wieder 73 rote Browser-Tests, diesmal ohne eigenen Nebenlauf. Alle roten Tests waren allein grün,
   die Fehler lagen in den ersten 35 min in allen Teilen gleichzeitig (Lastspitze des Rechners durch andere Programme). Deshalb misst der
   Pflichtlauf die Last (CPU, freier Speicher) mit, und Fehlschläge unter Last werden immer allein nachgeprüft. */
import os from 'node:os';

/** Anteil belegter Rechenzeit (0–100) zwischen zwei os.cpus()-Ständen */
export function cpuBusy(prev, cur) {
  let idle = 0, total = 0;
  cur.forEach((c, i) => { const p = (prev[i] || {}).times || {}, t = c.times; for (const k of Object.keys(t)) { const d = t[k] - (p[k] || 0); total += d; if (k === 'idle') idle += d; } });
  return total > 0 ? Math.round(100 * (1 - idle / total)) : 0;
}

/** Last mitschreiben: alle `ms` ein Messpunkt { s, cpu, freiGB }; stop() liefert die Messpunkte und eine kurze Zusammenfassung */
export function loadWatch(ms = 15000, t0 = Date.now()) {
  const samples = []; let prev = os.cpus();
  const iv = setInterval(() => { const cur = os.cpus(); samples.push({ s: Math.round((Date.now() - t0) / 1000), cpu: cpuBusy(prev, cur), freiGB: Math.round(os.freemem() / 2 ** 30 * 10) / 10 }); prev = cur; }, ms);
  iv.unref?.();
  return { samples, stop() { clearInterval(iv); return loadSummary(samples); } };
}

/** Zusammenfassung: tiefster freier Speicher, Anteil der Zeit mit CPU über 90 %, Minuten mit Spitzen */
export function loadSummary(samples) {
  if (!samples.length) return { messpunkte: 0, text: 'Last nicht gemessen' };
  const high = samples.filter(x => x.cpu >= 90);
  const minFree = Math.min(...samples.map(x => x.freiGB));
  const pct = Math.round(high.length / samples.length * 100);
  const minutes = [...new Set(high.map(x => Math.floor(x.s / 60)))];
  return { messpunkte: samples.length, cpuUeber90Prozent: pct, minFreiGB: minFree, spitzenMinuten: minutes, text: `Last: CPU über 90 % in ${pct} % der Zeit, freier Speicher mindestens ${minFree} GB` };
}

/* Release-Lauf 3.42.0 (13.12.): Logik-Stufe 3× langsamer als sonst (1186 s statt 380 s), ein langer Logik-Test über seiner Zeitgrenze
   (60 s; allein 25 s) und drei interne Zeitüberschreitungen von Vitest beim Melden („Timeout calling onTaskUpdate“). Für Logik-Tests gab es
   keine Nachprüfung wie für Browser-Tests, der Lauf war damit rot, obwohl der Code in Ordnung war (Fehlerart T8).
   Liefert die roten Test-Dateien und ob alle sonstigen Fehler reine Last-Zeichen sind. */
export function vitestFailures(log) {
  const txt = String(log).replace(/\x1b\[[0-9;]*m/g, '');
  const files = [...new Set([...txt.matchAll(/^\s*FAIL\s+(\S+\.test\.ts)\b/gm)].map(m => m[1].replace(/\\/g, '/')))];
  const unhandled = [...txt.matchAll(/Unhandled (?:Error|Rejection)\s*⎯*\s*\n\s*(.+)/g)].map(m => m[1].trim());
  const loadOnly = unhandled.every(u => /^Error: \[vitest-worker\]: Timeout calling "\w+"$/.test(u));
  const counted = /Tests\s+(?:\d+ failed \| )?\d+ passed/.test(txt);
  return { files, unhandled, loadOnly, counted };
}
