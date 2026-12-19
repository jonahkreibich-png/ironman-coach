/* Auftrag 54 (2, Fehlerart L2): unabhängige Gegenprobe der Belastung – bewusst ohne App-Funktionen geschrieben.
   Einheit: Teile mit eigenem Puls → Σ Stunden × (Puls/Schwelle, höchstens 1,15)² × 100, Rest der Dauer wie Zone 1 (0,7);
   nur Gesamtwerte → Stunden × (Ø Puls / Schwelle)² × 100; Schwimmen/Kraft: Stunden × (Anstrengung/9)² × 100.
   Reihe: CTL/ATL als gleitender Mittelwert über 42 bzw. 7 Tage (EWMA), Start bei 0. */
import type { Truth, GenWay } from './einheiten-gen';

export function refLoad(sport: string, min: number, parts: { sec: number; hr: number }[] | null, avgHr: number | null, lthr: number, rpe: number | null = null): number {
  if (sport === 'swim' || sport === 'strength') return Math.round(min / 60 * Math.max(0, Math.min((rpe ?? 5) / 9, 1.05)) ** 2 * 100);
  const covered = (parts || []).reduce((a, p) => a + p.sec, 0);
  if (parts && parts.length >= 2 && covered >= 600 && covered >= min * 60 * 0.6) {
    const rest = Math.max(0, min * 60 - covered);
    return Math.round(parts.reduce((a, p) => a + p.sec / 3600 * Math.min(p.hr / lthr, 1.15) ** 2 * 100, 0) + rest / 3600 * 0.49 * 100);
  }
  return Math.round(min / 60 * ((avgHr || 0) / lthr) ** 2 * 100);
}
/** Teile mit Puls so, wie der Generator sie eingibt (aus der Wahrheit, nicht aus den gespeicherten Feldern) */
export function refParts(t: Truth, way: GenWay, planned = false): { sec: number; hr: number }[] | null {
  if (way === 'sections' || way === 'sectionsAfterTotal' || (way === 'file' && t.sport !== 'swim')) return t.parts.map(p => ({ sec: Math.round(p.min * 60), hr: p.hr }));
  if (way === 'intervals') {
    const main = t.parts.find(p => p.part === 'main')!; const work = Math.round((main.min * 60 - 3 * 60) / 4);
    const other = (p: Truth['parts'][number]) => ({ sec: planned ? p.min * 60 : Math.round(p.min * 60), hr: p.hr });
    return [...t.parts.filter(p => p.part !== 'main' && p.part !== 'cool').map(other), ...Array.from({ length: 4 }, () => ({ sec: work, hr: main.hr })), ...t.parts.filter(p => p.part === 'cool').map(other)];
  }
  return null;
}
/** erwartete Dauer (min) und Strecke (km bzw. m) nach der Eingabe */
export function refTotals(t: Truth, way: GenWay, planned = false): { min: number; dist: number } {
  // Tempo statt Dauer: der Mensch tippt das Tempo gerundet (Sekunde bzw. 0,1 km/h) – die Dauer folgt daraus, nicht aus der Wahrheit
  if (way === 'totalsPace') {
    const sec = (x: number) => { const m = Math.floor(x / 60), r = Math.round(x % 60); return m * 60 + Math.min(r, 59); };
    if (t.sport === 'run') return { min: sec(t.min * 60 / t.dist) * t.dist / 60, dist: t.dist };
    if (t.sport === 'bike') return { min: t.dist / (Math.round(t.dist / (t.min / 60) * 10) / 10) * 60, dist: t.dist };
    return { min: sec(t.min * 60 / (t.dist / 100)) * t.dist / 100 / 60, dist: t.dist };
  }
  if (way !== 'intervals') return { min: t.min, dist: t.dist };
  const p = refParts(t, way, planned)!; const sec = p.reduce((a, x) => a + x.sec, 0) + 180;
  const main = t.parts.find(x => x.part === 'main')!; const mPer = t.sport === 'swim' ? Math.round(main.dist / 4 / 25) * 25 : Math.round(main.dist * 1000 / 4);
  const otherM = t.parts.filter(x => x.part !== 'main').reduce((a, x) => a + (t.sport === 'swim' ? x.dist : planned ? x.dist * 1000 : Math.round(x.dist * 1000)), 0);
  const m = otherM + 4 * mPer;
  return { min: sec / 60, dist: t.sport === 'swim' ? m : Math.round(m) / 1000 };
}
export function refSeries(loads: Record<string, number>, from: string, upto: string): Record<string, { ctl: number; atl: number }> {
  let ctl = 0, atl = 0; const out: Record<string, { ctl: number; atl: number }> = {};
  for (let t = Date.parse(from + 'T12:00:00Z'); t <= Date.parse(upto + 'T12:00:00Z'); t += 86400000) {
    const d = new Date(t).toISOString().slice(0, 10); const l = loads[d] || 0;
    ctl = ctl + (l - ctl) / 42; atl = atl + (l - atl) / 7; out[d] = { ctl, atl };
  }
  return out;
}
