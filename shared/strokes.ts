/* Auftrag 56 (5): Schwimmen je Lage (Kraul, Brust, Rücken, Delfin, Lagen). Eine Stelle für Lagen, Feld-Schlüssel und Grenzen.
   Bestehende Felder werden weiterverwendet (keine Umwandlung, nichts geht verloren): Kraul = pace100, spl, rate, dps, swolf
   (bisher „gesamt“, jetzt der Kraul-Block, bei alten Einheiten ohne Lagen-Angabe „Kraul / gesamt“), Brust-Pace = paceBreast.
   Neue Werte stehen flach in metrics (z. B. breastSpl, backP100), damit Eingabe, Prüfung (validate.ts), Speichern, Abgleich und
   Rückgängig wie bei allen anderen Feldern laufen. Uhr-Daten (Lage je Bahn) füllen die Blöcke über swimStats → strokeMetrics. */
export type StrokeKey = 'crawl' | 'breast' | 'back' | 'fly' | 'im';
export const STROKES: [StrokeKey, string][] = [['crawl', 'Kraul'], ['breast', 'Brust'], ['back', 'Rücken'], ['fly', 'Delfin'], ['im', 'Lagen']];
export type StrokePart = 'M' | 'P100' | 'Dps' | 'Spl' | 'Rate' | 'Swolf' | 'Hr';
export const STROKE_PARTS: { part: StrokePart; label: string; unit?: string; kind: 'num' | 'pace' }[] = [
  { part: 'M', label: 'Meter', unit: 'm', kind: 'num' }, { part: 'P100', label: 'Ø Pace', unit: '/100 m', kind: 'pace' },
  { part: 'Dps', label: 'Meter pro Zug', unit: 'm', kind: 'num' }, { part: 'Spl', label: 'Züge pro Bahn', kind: 'num' },
  { part: 'Rate', label: 'Züge pro Minute', kind: 'num' }, { part: 'Swolf', label: 'SWOLF', kind: 'num' }, { part: 'Hr', label: 'Ø Puls', unit: 'bpm', kind: 'num' }
];
/** bestehende Felder, die zu einer Lage gehören (Kraul-Block, Brust-Pace) */
const LEGACY: Partial<Record<StrokeKey, Partial<Record<StrokePart, string>>>> = {
  crawl: { P100: 'pace100', Dps: 'dps', Spl: 'spl', Rate: 'rate', Swolf: 'swolf' },
  breast: { P100: 'paceBreast' }
};
export function strokeKey(s: StrokeKey, part: StrokePart): string { return (LEGACY[s] && LEGACY[s]![part]) || `${s}${part}`; }
export const STROKE_KEYS: string[] = STROKES.flatMap(([s]) => STROKE_PARTS.map(p => strokeKey(s, p.part)));
/** Feld-Schlüssel → Lage und Teil (auch die bestehenden Felder) */
export function strokeOfKey(key: string): { stroke: StrokeKey; part: StrokePart } | null {
  for (const [s] of STROKES) for (const p of STROKE_PARTS) if (strokeKey(s, p.part) === key) return { stroke: s, part: p.part };
  return null;
}
/** Plausible Grenzen je Lage (Weltrekord-nah bis sehr langsam; Delfin hat kürzere Züge und höhere Frequenz als Brust) */
export const STROKE_LIMITS: Record<StrokeKey, Record<'P100' | 'Dps' | 'Spl' | 'Rate', [number, number]>> = {
  crawl: { P100: [45, 600], Dps: [0.4, 4], Spl: [3, 80], Rate: [10, 120] },
  breast: { P100: [55, 600], Dps: [0.4, 4], Spl: [3, 80], Rate: [10, 100] },
  back: { P100: [50, 600], Dps: [0.4, 4], Spl: [3, 80], Rate: [10, 110] },
  fly: { P100: [48, 600], Dps: [0.4, 3.5], Spl: [3, 80], Rate: [10, 110] },
  im: { P100: [50, 600], Dps: [0.4, 4], Spl: [3, 80], Rate: [10, 120] }
};
/** Grenzen eines Lagen-Felds in validate.ts (Meter, Puls und SWOLF für alle Lagen gleich) */
export function strokeLimit(key: string): [number, number] | null {
  const o = strokeOfKey(key); if (!o) return null;
  if (o.part === 'M') return [10, 20000];
  if (o.part === 'Hr') return [30, 230];
  if (o.part === 'Swolf') return [10, 200];
  return STROKE_LIMITS[o.stroke][o.part];
}
const has = (v: any) => v != null && String(v).trim() !== '';
/** Lagen, die eine Einheit hat: mit einem Wert (eingetragen oder von der Uhr) oder aus dem Kraul-Anteil; ohne jede Angabe Kraul */
export function strokesPresent(m: Record<string, any> = {}, auto: Record<string, any> = {}): StrokeKey[] {
  const v = (k: string) => has(m[k]) || has(auto[k]);
  const out = STROKES.map(x => x[0]).filter(s => STROKE_PARTS.some(p => v(strokeKey(s, p.part))));
  const share = Number(String(m.crawlShare ?? auto.crawlShare ?? '').replace(',', '.'));
  if (Number.isFinite(share) && String(m.crawlShare ?? auto.crawlShare ?? '') !== '') {
    if (share > 0 && !out.includes('crawl')) out.unshift('crawl');
    if (share < 100 && !out.includes('breast')) out.push('breast');
  }
  if (!out.length) out.push('crawl');
  return STROKES.map(x => x[0]).filter(s => out.includes(s));
}
/** Alte Einheit: Kraul-Werte ohne Angabe, welche Strecke Kraul war – dann gelten sie für die ganze Einheit */
export function crawlIsTotal(m: Record<string, any> = {}, auto: Record<string, any> = {}): boolean {
  return !has(m.crawlM) && !has(auto.crawlM) && strokesPresent(m, auto).length === 1;
}

/* ---------- Uhr: Werte je Lage aus den Bahnen ---------- */
export interface StrokeStat { meters: number; pace100: number | null; dps: number | null; spl: number | null; rate: number | null; swolf: number | null; hr: number | null }
const LEN_STROKE: Record<string, StrokeKey> = { freestyle: 'crawl', crawl: 'crawl', front_crawl: 'crawl', breaststroke: 'breast', backstroke: 'back', butterfly: 'fly', im: 'im', mixed: 'im' };
/** Bahnen einer Aufzeichnung je Lage zusammenfassen (mindestens 4 Bahnen, wie die Pace je Lage aus Auftrag 21). Puls aus den Runden, deren Bahnen diese Lage haben. */
export function strokeStatsOf(lengths: { sec: number; strokes: number | null; stroke: string | null; active: boolean; hr?: number | null }[], pool: number | null): Partial<Record<StrokeKey, StrokeStat>> {
  const out: Partial<Record<StrokeKey, StrokeStat>> = {};
  if (!pool || !(pool > 0)) return out;
  const by = new Map<StrokeKey, typeof lengths>();
  for (const l of lengths || []) { if (!l || !l.active || !(l.sec > 0)) continue; const k = LEN_STROKE[String(l.stroke || '').toLowerCase()]; if (!k) continue; by.set(k, [...(by.get(k) || []), l]); }
  for (const [k, ls] of by) {
    if (ls.length < 4) continue;
    const sec = ls.reduce((a, l) => a + l.sec, 0); const meters = ls.length * pool;
    const st = ls.filter(l => l.strokes != null && l.strokes! > 0); const strokes = st.reduce((a, l) => a + (l.strokes || 0), 0);
    const spl = st.length ? Math.round(strokes / st.length * 10) / 10 : null;
    const hrL = ls.filter(l => l.hr != null && l.hr! > 0);
    out[k] = { meters, pace100: Math.round(sec / (meters / 100)),
      dps: spl ? Math.round(pool / spl * 100) / 100 : null, spl,
      rate: st.length ? Math.round(strokes / (st.reduce((a, l) => a + l.sec, 0) / 60)) : null,
      swolf: st.length ? Math.round(st.reduce((a, l) => a + l.sec + (l.strokes || 0), 0) / st.length) : null,
      hr: hrL.length ? Math.round(hrL.reduce((a, l) => a + l.hr! * l.sec, 0) / hrL.reduce((a, l) => a + l.sec, 0)) : null };
  }
  return out;
}
const mmss = (s: number) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;
/** Werte je Lage als Felder (wie getippt): Kraul in die bestehenden Felder nur, wenn es mehrere Lagen gab (sonst sind sie schon „gesamt“) */
export function strokeMetrics(stats: Partial<Record<StrokeKey, StrokeStat>>): Record<string, string> {
  const m: Record<string, string> = {}; const keys = Object.keys(stats) as StrokeKey[];
  for (const k of keys) {
    const s = stats[k]!; const put = (part: StrokePart, v: number | null, f: (x: number) => string = String) => { if (v != null && Number.isFinite(v)) m[strokeKey(k, part)] = f(v); };
    if (keys.length > 1 || k !== 'crawl') put('M', s.meters);
    put('P100', s.pace100, mmss); put('Dps', s.dps); put('Spl', s.spl); put('Rate', s.rate); put('Swolf', s.swolf);
    if (keys.length > 1 || k !== 'crawl') put('Hr', s.hr); // nur Kraul: Puls steht schon als Ø Puls der Einheit (nichts doppelt)
  }
  return m;
}

/* ---------- Pace je Lage einer Einheit (für Trends, Coach, Schwellen) ---------- */
const secOf = (v: any): number | null => { const x = /^(\d+)[:.,](\d{1,2})$/.exec(String(v == null ? '' : v).trim()); return x ? +x[1] * 60 + +x[2] : null; };
/** s/100 m je Lage: Eingetragenes vor Uhr. Alte gemischte Einheit (Kraul-Anteil unter 70 %, ohne Kraul-Meter) hat nur eine Gesamt-Pace: die zählt nicht als Kraul. */
export function strokePaces(m: Record<string, any> = {}, act?: any): Partial<Record<StrokeKey, number>> {
  const out: Partial<Record<StrokeKey, number>> = {}; const st = (act && act.swim && act.swim.strokes) || {};
  for (const [k] of STROKES) {
    const v = secOf(m[strokeKey(k, 'P100')]) ?? (st[k] && st[k].pace100) ?? null;
    if (v != null && v >= STROKE_LIMITS[k].P100[0] && v <= STROKE_LIMITS[k].P100[1]) out[k] = v;
  }
  const share = has(m.crawlShare) ? Number(String(m.crawlShare).replace(',', '.')) : null;
  if (out.crawl != null && !has(m.crawlM) && !st.crawl && share != null && Number.isFinite(share) && share < 70) delete out.crawl;
  return out;
}
/** Werte je Lage für den Coach (nur bei mindestens zwei Lagen; sonst stehen sie schon als Werte der Einheit da) */
export function strokeFacts(m: Record<string, any> = {}, act?: any): Record<string, Record<string, string | number>> | null {
  const st = (act && act.swim && act.swim.strokes) || {}; const out: Record<string, Record<string, string | number>> = {};
  const pace = strokePaces(m, act);
  for (const [k, name] of STROKES) {
    const o: Record<string, string | number> = {};
    if (pace[k] != null) o.pace100 = mmss(pace[k]!);
    for (const [part, key] of [['M', 'meters'], ['Dps', 'mProZug'], ['Spl', 'zuegeProBahn'], ['Rate', 'zuegeProMin'], ['Swolf', 'swolf'], ['Hr', 'hr']] as [StrokePart, string][]) {
      const raw = m[strokeKey(k, part)]; const fromWatch = st[k] && ({ M: st[k].meters, Dps: st[k].dps, Spl: st[k].spl, Rate: st[k].rate, Swolf: st[k].swolf, Hr: st[k].hr } as any)[part];
      const v = has(raw) ? Number(String(raw).replace(',', '.')) : fromWatch; if (v != null && Number.isFinite(v)) o[key] = v;
    }
    if (Object.keys(o).length) out[name] = o;
  }
  return Object.keys(out).length >= 2 ? out : null;
}
