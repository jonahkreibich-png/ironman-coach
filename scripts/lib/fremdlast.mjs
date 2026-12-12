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
