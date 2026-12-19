/* Auftrag 47, Punkt 4: Zahl + kurze Bedeutung + Vergleich, an einer Stelle für Wochenrückblick, Coach, Fortschritt und Werte.
   Vergleich immer „vorher → jetzt (+x %)“, Rückgänge sachlich. Begriffe bleiben in Klammern stehen (Lexikon). */
const de = (v: number, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toString().replace('.', ',');
export const pctTxt = (a: number, b: number): string => { const p = a ? Math.round((b / a - 1) * 100) : 0; return p > 0 ? `+${p} %` : p < 0 ? `−${-p} %` : 'gleich'; };
/** „31,8 → 32,4 (+2 %)“; gleiche angezeigte Zahl → nur die Zahl */
export function change(a: number, b: number, unit = '', d = 1): string {
  const u = unit ? ' ' + unit : ''; const x = de(a, d), y = de(b, d);
  return x === y ? `${y}${u}` : `${x} → ${y}${u} (${pctTxt(a, b)})`;
}
/** Fitness gegen früher: „Fitness gestiegen: 31,8 → 32,4 (+2 %)“ */
export function fitnessLine(before: number | null | undefined, now: number, why = ''): string {
  if (before == null || !(before > 0)) return `Fitness: ${de(now)}`;
  const same = de(before) === de(now); if (same) return `Fitness gleich: ${de(now)}`;
  return `Fitness ${now > before ? 'gestiegen' : 'gesunken'}: ${de(before)} → ${de(now)} (${pctTxt(before, now)})${now < before && why ? `, ${why}` : ''}`;
}
/** Form (TSB) in einem Wort */
export const formWord = (tsb: number): string => tsb > 10 ? 'frisch und ausgeruht' : tsb >= -10 ? 'ausgeglichen' : tsb >= -25 ? 'etwas müde vom Training, das ist normal im Aufbau' : 'sehr müde, jetzt Erholung';
/** Belastung der letzten Tage gegen das Gewohnte (ATL/CTL bzw. ACWR) */
export const ratioWord = (r: number): string => r > 1.5 ? 'viel mehr als gewohnt, die nächsten Tage locker' : r > 1.3 ? 'etwas mehr als gewohnt, nicht weiter steigern' : r >= 0.8 ? 'passt zu dem, was du gewohnt bist' : 'weniger als gewohnt';
/** „35 % mehr als gewohnt“ aus dem Verhältnis */
export const ratioPct = (r: number): string => { const p = Math.round((r - 1) * 100); return p > 0 ? `${p} % mehr als gewohnt` : p < 0 ? `${-p} % weniger als gewohnt` : 'genau wie gewohnt'; };
export interface LoadVals { ctl?: number | null; atl?: number | null; tsb?: number | null; acwr?: number | null; before?: number | null; /** z. B. „in 4 Wochen“ */ span?: string }
/** Belastungswerte als kurze Zeilen: Zahl und was sie heißt */
export function loadLines(v: LoadVals): { k: 'ctl' | 'atl' | 'tsb' | 'ratio'; name: string; value: string; text: string }[] {
  const out: { k: 'ctl' | 'atl' | 'tsb' | 'ratio'; name: string; value: string; text: string }[] = [];
  if (v.ctl != null) {
    const b = v.before; const same = b != null && Math.round(b) === Math.round(v.ctl);
    out.push({ k: 'ctl', name: 'Fitness', value: de(v.ctl, 0), text: b != null && b > 0 ? (same ? `${v.span || 'zuletzt'} gleich geblieben` : `${v.span || 'zuletzt'} ${v.ctl > b ? 'gestiegen' : 'gesunken'} (vorher ${de(b, 0)}, ${pctTxt(b, v.ctl)})`) : 'dein Training der letzten 6 Wochen' });
  }
  if (v.atl != null) out.push({ k: 'atl', name: 'Müdigkeit', value: de(v.atl, 0), text: 'dein Training der letzten 7 Tage' });
  if (v.tsb != null) out.push({ k: 'tsb', name: 'Form', value: (v.tsb > 0 ? '+' : v.tsb < 0 ? '−' : '') + de(Math.abs(v.tsb), 0), text: formWord(v.tsb) });
  // Auftrag 54 (6): kein „Belastung 0,74“ – die letzten 7 Tage im Vergleich zum Gewohnten in Prozent
  if (v.acwr != null) { const p = Math.round((v.acwr - 1) * 100); out.push({ k: 'ratio', name: 'Letzte 7 Tage', value: (p > 0 ? '+' : p < 0 ? '−' : '±') + Math.abs(p) + ' %', text: ratioWord(v.acwr) }); }
  return out;
}
