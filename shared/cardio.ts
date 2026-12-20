/* Auftrag 54 (3): Cardiofitness (VO2max) und Cardio-Erholung.
   Eine Stelle für die Werte: Tageswerte (Kurzbefehl/Apple Health, intervals.icu, von Hand) und die Werte, die bei einer Einheit eingetragen
   wurden (Feld „VO2max“ / „Cardio-Erholung“ unter „Weitere Werte“). Vorher las Trends nichts davon und die Prognose nur die Tageswerte.
   Einstufung wie Apple: nach Alter und Geschlecht, vier Stufen. Apple veröffentlicht keine Grenzen; die App nutzt die FRIEND-Tabelle
   (Kaminsky u. a., Mayo Clin Proc 2015, Laufband-Messungen, 10./25./50./75./90. Perzentil) – Apple nennt „Niedrig“ das untere Fünftel.
   Grenzen: Niedrig < P20, Unter dem Durchschnitt bis P50, Über dem Durchschnitt bis P80, Hoch ab P80 (P20/P80 zwischen den Perzentilen gerechnet).
   Unter 20 Jahren stuft Apple nicht ein; die App vergleicht dann nur zur Orientierung mit 20- bis 29-Jährigen. */
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000);

export type CardioLevel = 'low' | 'below' | 'above' | 'high';
export const LEVEL_DE: Record<CardioLevel, string> = { low: 'Niedrig', below: 'Unter dem Durchschnitt', above: 'Über dem Durchschnitt', high: 'Hoch' };
type Row = [number, number, number, number, number]; // P10, P25, P50, P75, P90
const FRIEND: Record<'m' | 'f', [number, Row][]> = {
  m: [[20, [32.1, 40.1, 48.0, 55.2, 61.8]], [30, [30.2, 35.9, 42.4, 49.2, 56.5]], [40, [26.8, 31.9, 37.8, 45.0, 52.1]], [50, [22.8, 27.1, 32.6, 39.7, 45.6]], [60, [19.8, 23.7, 28.2, 34.5, 40.3]], [70, [17.1, 20.4, 24.4, 30.4, 36.6]]],
  f: [[20, [23.9, 30.5, 37.6, 44.7, 51.3]], [30, [20.9, 25.3, 30.2, 36.1, 41.4]], [40, [18.8, 22.1, 26.7, 32.4, 38.4]], [50, [17.3, 19.9, 23.4, 27.6, 32.0]], [60, [14.6, 17.2, 20.0, 23.8, 27.0]], [70, [13.6, 15.6, 18.3, 20.8, 23.1]]]
};
/** Grenzen P20, P50, P80 für Alter und Geschlecht (ab 80 wie 70–79) */
export function vo2Bounds(age: number, sex: 'm' | 'f'): { p20: number; p50: number; p80: number; band: string } {
  const rows = FRIEND[sex]; const a = Math.max(20, age);
  const [from, r] = rows.filter(([lo]) => lo <= a).at(-1)!;
  const r1 = (v: number) => Math.round(v * 10) / 10;
  return { p20: r1(r[0] + (r[1] - r[0]) * (20 - 10) / (25 - 10)), p50: r[2], p80: r1(r[3] + (r[4] - r[3]) * (80 - 75) / (90 - 75)), band: from >= 70 ? 'ab 70 Jahren' : `von ${from}–${from + 9} Jahren` };
}
export interface Vo2Class { level: CardioLevel; label: string; bounds: ReturnType<typeof vo2Bounds>; /** nur Orientierung (unter 20 Jahren) */ hint: boolean; text: string }
/** Einstufung; null ohne Alter, ohne Geschlecht m/w oder bei unplausiblem Wert */
export function vo2Class(v: number | null | undefined, age: number | null | undefined, sex: string | null | undefined): Vo2Class | null {
  if (v == null || !(v >= 10 && v <= 95) || age == null || (sex !== 'm' && sex !== 'f')) return null;
  const b = vo2Bounds(age, sex); const level: CardioLevel = v < b.p20 ? 'low' : v < b.p50 ? 'below' : v < b.p80 ? 'above' : 'high';
  const hint = age < 20;
  const dat = sex === 'f' ? 'Frauen' : 'Männern', acc = sex === 'f' ? 'Frauen' : 'Männer';
  const text = hint ? `Zum Vergleich: bei ${dat} von 20–29 Jahren wäre das „${LEVEL_DE[level]}“. Unter 20 gibt es keine eigene Einstufung.`
    : `${LEVEL_DE[level]} für ${acc} ${b.band}.`;
  return { level, label: LEVEL_DE[level], bounds: b, hint, text };
}

export interface CardioPoint { date: string; vo2max: number | null; cardioRecovery: number | null; from: 'day' | 'session'; /** Quelle des Tageswerts (_src), sonst null */ src?: string | null }
const num = (x: any, lo: number, hi: number) => { if (x == null || x === '') return null; const n = Number(String(x).replace(',', '.')); return Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
/** Alle Werte bis heute, je Tag einer: Tageswert vor dem Wert einer Einheit (bei mehreren Einheiten am Tag der letzte eingetragene) */
export function cardioPoints(state: any, weeks: any[], today: string): CardioPoint[] {
  const by = new Map<string, CardioPoint>();
  const put = (date: string, vo: any, cr: any, from: 'day' | 'session', src: string | null = null) => {
    if (!date || date > today) return;
    const v = num(vo, 10, 95), c = num(cr, 1, 120); if (v == null && c == null) return;
    const old = by.get(date);
    if (old && old.from === 'day' && from === 'session') { if (old.vo2max == null && v != null) old.vo2max = v; if (old.cardioRecovery == null && c != null) old.cardioRecovery = c; return; }
    by.set(date, { date, vo2max: v ?? (old ? old.vo2max : null), cardioRecovery: c ?? (old ? old.cardioRecovery : null), from, src });
  };
  const sess = (state && state.sessions) || {};
  for (const w of weeks || []) for (const d of (w && w.days) || []) for (const s of (d && d.sessions) || []) { const st = sess[s.id]; if (st && st.completed && st.metrics) put(d.date, st.metrics.vo2max, st.metrics.cardioRecovery, 'session'); }
  for (const [date, list] of Object.entries((state && state.customWorkouts) || {})) for (const w of (list as any[]) || []) if (w && w.completed !== false && w.metrics) put(date, w.metrics.vo2max, w.metrics.cardioRecovery, 'session');
  for (const p of (state && state.trend) || []) if (p && p.date) put(p.date, p.vo2max, p.cardioRecovery, 'day', (p._src && (p._src.vo2max || p._src.cardioRecovery)) || null);
  return [...by.values()].sort((a, b) => a.date.localeCompare(b.date));
}
/** Herkunft als kurzer Satz (eine Stelle für Karten und Fortschritt) */
export function cardioOrigin(p: CardioPoint): string {
  if (p.from === 'session') return 'Bei deinen Einheiten eingetragen';
  const s = p.src || '';
  return s === 'shortcut' || s === 'healthkit' ? 'Aus Apple Health (Kurzbefehl)' : s === 'intervals' ? 'Von intervals.icu übernommen' : s === 'manual' || !s ? 'Von dir eingetragen' : 'Von deiner Uhr übernommen';
}
/** Höchstes Alter eines aktuellen VO2max-Werts (Auftrag 54; seit Auftrag 56 nur noch für die Cardiofitness-Karte, nicht für die Prognose) */
export const VO2_MAX_AGE_DAYS = 28;
/** letzter VO2max-Wert mit Alter in Tagen */
export function lastVo2(state: any, weeks: any[], today: string): { v: number; date: string; ageDays: number; fresh: boolean } | null {
  const p = cardioPoints(state, weeks, today).filter(x => x.vo2max != null).at(-1);
  if (!p) return null;
  const ageDays = daysBetween(p.date, today);
  return { v: p.vo2max!, date: p.date, ageDays, fresh: ageDays <= VO2_MAX_AGE_DAYS };
}
/** Cardio-Erholung: unter 13 Schlägen in der ersten Minute gilt als auffällig niedrig (Cole u. a., NEJM 1999); höher ist besser */
export function recoveryText(v: number): { tone: 'good' | 'warn' | 'info'; text: string } {
  if (v <= 12) return { tone: 'warn', text: 'Der Puls fällt nach dem Training nur wenig. Einzelwerte schwanken; bleibt es so, mit einer Ärztin oder einem Arzt sprechen.' };
  if (v < 20) return { tone: 'info', text: 'Im normalen Bereich. Mit besserer Ausdauer fällt der Puls nach dem Training meist schneller.' };
  return { tone: 'good', text: 'Der Puls fällt nach dem Training schnell – ein Zeichen guter Ausdauer.' };
}
