/* Auftrag 47, Punkt 4: Zahl + kurze Bedeutung + Vergleich, an einer Stelle für Wochenrückblick, Coach, Fortschritt und Werte.
   Vergleich immer „vorher → jetzt (+x %)“, Rückgänge sachlich. Begriffe bleiben in Klammern stehen (Lexikon). */
import { mmss } from './i18n';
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

/* ---------- Auftrag 55: Diagramm-Zeile und -Formate (vorher web/src/charts.ts bzw. views/trends.ts) ---------- */
const daysBetweenD = (a: string, b: string): number => Math.round((+new Date(b + 'T12:00:00') - +new Date(a + 'T12:00:00')) / 86400000);
/** Werte-Format der Trend-Diagramme (Achse, Endwert) */
export const VALUE_FMT: Record<string, (v: number) => string> = {
  pace: v => mmss(v),
  pace100: v => mmss(v),
  pct: v => `${String(Math.round(v * 10) / 10).replace('.', ',')} %`,
  h: v => `${String(Math.round(v * 10) / 10).replace('.', ',')} h`,
  time: v => { v = Math.round(v); const h = Math.floor(v / 3600), m = Math.floor(v % 3600 / 60), s = v % 60; return h ? `${h}:${String(m).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`; }
};
/** Auftrag 55: Änderung über dem Diagramm im selben Format wie die Werte („Gesunken um 7 min“, vorher „um 446“ – rohe Sekunden) */
export const DELTA_FMT: Record<string, (v: number) => string> = {
  pace: v => (v < 60 ? `${Math.round(v)} s/km` : `${mmss(v)} /km`),
  pace100: v => (v < 60 ? `${Math.round(v)} s/100 m` : `${mmss(v)} /100 m`),
  pct: v => VALUE_FMT.pct(v),
  h: v => VALUE_FMT.h(v),
  time: v => { v = Math.round(v); if (v < 60) return `${v} s`; if (v < 3600) return `${Math.round(v / 60)} min`; const h = Math.floor(v / 3600), m = Math.round(v % 3600 / 60); return m ? `${h} h ${m} min` : `${h} h`; }
};

/* Auftrag 53 (neues Design): eine Zeile Bedeutung über jedem Diagramm, z. B. „Gestiegen um 3 in 4 Wochen“. Gleiche Regel für alle Diagramme. */
export function meaningLine(pts: any[], ser: any, o: any = {}): string {
  if (!ser) return '';
  const l = (pts || []).filter(p => p && typeof p[ser.key] === 'number' && Number.isFinite(p[ser.key]));
  if (l.length < 2) return '';
  const a = l[0][ser.key], b = l[l.length - 1][ser.key]; const days = Math.max(1, daysBetweenD(l[0].date, l[l.length - 1].date));
  const when = days >= 14 ? `${Math.round(days / 7)} Wochen` : days === 1 ? '1 Tag' : `${days} Tagen`;
  const d = b - a; const tiny = Math.max(Math.abs(a) * 0.01, o.tiny != null ? o.tiny : 0.05);
  const unit = o.unit ? ' ' + o.unit : '';
  const dec = Math.abs(d) < 10 && Math.round(d) !== d ? 1 : 0;
  const amt = o.fmtDelta ? o.fmtDelta(Math.abs(d)) : o.fmt ? '' : de(Math.abs(d), dec) + unit; /* Auftrag 55: Werte mit eigenem Format (Zeit, Tempo) nie als rohe Zahl */
  if (Math.abs(d) <= tiny) return `Etwa gleich geblieben in ${when}`;
  return `${d > 0 ? 'Gestiegen' : 'Gesunken'}${amt ? ` um ${amt}` : ''} in ${when}${o.better ? (o.better === (d > 0 ? 'up' : 'down') ? ' (gut)' : '') : ''}`;
}
