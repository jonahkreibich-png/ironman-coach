/* Auftrag 46: Strecke, Zeit und Pace (Rad: Geschwindigkeit) – zwei eingeben, das dritte rechnet die App. Eine Regel für Wiederholungen
   (metrics.intervals) und Abschnitte (metrics.sections). Neu nötig, weil beide Listen verschiedene Feldnamen und Einheiten haben und es bisher
   keine Berechnung beim Eingeben gab. Die Pause ist ein eigenes Feld und zählt nie in die Zeit.
   by: woher ein Wert stammt – 'u' selbst getippt, 'c' berechnet, 'p' aus dem Plan übernommen; ohne Angabe: gemessen bzw. älter → geschützt.
   - Berechnet wird nur in leere, berechnete oder (nicht beim Schwimmen) aus dem Plan übernommene Felder. Getipptes und Uhrwerte nie.
   - Leeren geht immer: danach wird nichts neu gefüllt, Werte, die daraus berechnet waren, verschwinden mit.
   - Passen drei geschützte Werte nicht zusammen, wird gefragt (conflict), nicht überschrieben und nichts blockiert. */
export type TKey = 'd' | 't' | 'v';
export interface TVal { /** Strecke m */ d: number | null; /** Zeit s */ t: number | null; /** Tempo m/s */ v: number | null }
export interface TFields { d: string; t: string; v: string }
export const IV_T: Record<string, TFields> = { run: { d: 'm', t: 'sec', v: 'pace' }, bike: { d: 'm', t: 'sec', v: 'speed' }, swim: { d: 'm', t: 'sec', v: 'pace100' } };
export const SEC_T: Record<string, TFields> = { run: { d: 'km', t: 'min', v: 'pace' }, bike: { d: 'km', t: 'min', v: 'speed' }, swim: { d: 'meters', t: 'min', v: 'pace100' } };

const num = (v: any): number | null => { if (v == null || v === '') return null; const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : null; };
const paceSec = (v: any): number | null => { if (typeof v === 'number') return v > 0 ? v : null; const m = /^(\d+)[:.,](\d{2})$/.exec(String(v ?? '').trim()); return m ? +m[1] * 60 + +m[2] || null : null; };
const mmss = (s: number) => { const x = Math.round(s); return `${Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}`; };
const r = (x: number, d: number) => Math.round(x * 10 ** d) / 10 ** d;

export function tripleRead(row: any, f: TFields): TVal {
  const d = num(row[f.d]), t = num(row[f.t]);
  const p = f.v === 'speed' ? num(row[f.v]) : paceSec(row[f.v]);
  return { d: d == null ? null : f.d === 'km' ? d * 1000 : d, t: t == null ? null : f.t === 'min' ? t * 60 : t, v: p == null ? null : f.v === 'speed' ? p / 3.6 : (f.v === 'pace100' ? 100 : 1000) / p };
}
/** Wert in die Schreibweise des Feldes (Abschnitte als Text wie beim Eintippen, Wiederholungen als Zahl) */
function out(k: TKey, x: number, f: TFields, pool: number): any {
  const text = f.t === 'min'; const w = (n: number) => (text ? String(n) : n);
  if (k === 'd') return f.v === 'pace100' ? w(Math.max(pool, Math.round(x / pool) * pool)) : f.d === 'km' ? w(r(x / 1000, 2)) : w(Math.max(1, Math.round(x / 10) * 10));
  if (k === 't') return f.t === 'min' ? w(r(Math.round(x) / 60, 4)) : w(Math.round(x));
  return f.v === 'speed' ? w(r(x * 3.6, 1)) : mmss((f.v === 'pace100' ? 100 : 1000) / x);
}
const calc = (k: TKey, v: TVal): number | null => (k === 'd' ? (v.t && v.v ? v.t * v.v : null) : k === 't' ? (v.d && v.v ? v.d / v.v : null) : v.d && v.t ? v.d / v.t : null);
const plausible = (k: TKey, x: number, f: TFields) => (k === 'v' ? (f.v === 'speed' ? x * 3.6 >= 3 && x * 3.6 <= 80 : f.v === 'pace100' ? 100 / x >= 45 && 100 / x <= 600 : 1000 / x >= 150 && 1000 / x <= 1200) : k === 't' ? x >= 5 && x <= 4 * 3600 : x >= 10 && x <= 300000);

/** Nach dem Setzen bzw. Leeren eines Feldes (field) die übrigen nachziehen. Andere Felder als Strecke/Zeit/Tempo: unverändert. */
export function tripleSet(row0: any, f: TFields, field: string, pool = 25): any {
  const key = (['d', 't', 'v'] as TKey[]).find(k => f[k] === field); if (!key) return row0;
  const row = { ...row0, by: { ...(row0.by || {}) } }; delete row.tok;
  const finish = () => { if (!Object.keys(row.by).length) delete row.by; return row; };
  const keys: TKey[] = ['v', 't', 'd'];
  const empty = (k: TKey) => row[f[k]] == null || row[f[k]] === '';
  if (empty(key)) {
    const was = row.by[field]; delete row.by[field];
    if (was !== 'c') keys.forEach(k => { if (row.by[f[k]] === 'c') { delete row[f[k]]; delete row.by[f[k]]; } });
    return finish();
  }
  row.by[field] = 'u';
  const swim = f.v === 'pace100';
  const open = (k: TKey) => k !== key && (empty(k) || row.by[f[k]] === 'c' || (row.by[f[k]] === 'p' && !swim));
  // zuerst das leere bzw. berechnete Feld, erst dann ein aus dem Plan übernommenes
  const target = keys.find(k => open(k) && row.by[f[k]] !== 'p' && keys.every(o => o === k || !empty(o))) || keys.find(k => open(k) && keys.every(o => o === k || !empty(o)));
  if (!target) return finish();
  const x = calc(target, tripleRead(row, f));
  if (x != null && plausible(target, x, f)) { row[f[target]] = out(target, x, f, pool); row.by[f[target]] = 'c'; }
  else if (row.by[f[target]] === 'c') { delete row[f[target]]; delete row.by[f[target]]; }
  return finish();
}
/** Auftrag 48: dieselbe Regel für die Gesamtwerte der Einheit (metrics.km/meters, min, pace/pace100/speed – gleiche Namen wie die Abschnitte).
    Herkunft aus metricsSrc: 'manual' = getippt, 'calc' = berechnet; Werte der Uhr bzw. aus dem Ablauf ('sections') sind geschützt.
    Berechnetes zählt nicht als „von Hand“: kommen später Werte der Uhr, ersetzen sie es. */
export function tripleTotals(st: any, sport: string, field: string, pool = 25): any {
  const f = SEC_T[sport]; if (!f || ![f.d, f.t, f.v].includes(field)) return st;
  const m = st.metrics || {}, src = st.metricsSrc || {};
  const row: any = { by: {} };
  for (const k of [f.d, f.t, f.v]) { if (m[k] != null && m[k] !== '') row[k] = m[k]; if (src[k] === 'calc') row.by[k] = 'c'; else if (src[k] === 'manual') row.by[k] = 'u'; }
  const n = tripleSet(row, f, field, pool);
  const out = { ...st, metrics: { ...m }, metricsSrc: { ...src } };
  for (const k of [f.d, f.t, f.v]) {
    if (k === field) continue;
    if (n.by && n.by[k] === 'c') { out.metrics[k] = n[k]; out.metricsSrc[k] = 'calc'; }
    else if (src[k] === 'calc' && (n[k] == null || n[k] === '')) { delete out.metrics[k]; delete out.metricsSrc[k]; }
  }
  return out;
}
/** Widerspruch zwischen Strecke, Zeit und Tempo (mehr als 4 % und 3 s); tok = „So lassen“ gewählt */
export function tripleConflict(row: any, f: TFields): { sec: number; expected: number; longer: boolean } | null {
  if (!row || row.plan || row.tok) return null;
  const v = tripleRead(row, f); if (!v.d || !v.t || !v.v) return null;
  if ([f.d, f.t, f.v].some(k => row.by && row.by[k] === 'c')) return null;
  const e = v.d / v.v; const diff = Math.abs(v.t - e);
  return diff / e > 0.04 && diff > 3 ? { sec: Math.round(v.t), expected: Math.round(e), longer: v.t > e } : null;
}
/** Antwort auf die Rückfrage: rest = Zeit enthielt die Pause, time = Zeit stimmt, pace = Tempo stimmt, keep = so lassen */
export function tripleResolve(row0: any, f: TFields, how: 'rest' | 'time' | 'pace' | 'keep', pool = 25): any {
  const c = tripleConflict(row0, f); if (!c) return row0;
  const row = { ...row0, by: { ...(row0.by || {}) } };
  if (how === 'keep') { row.tok = true; return row; }
  const v = tripleRead(row, f);
  if (how === 'time') { row[f.v] = out('v', v.d! / v.t!, f, pool); row.by[f.v] = 'c'; return row; }
  row[f.t] = out('t', v.d! / v.v!, f, pool); row.by[f.t] = 'c';
  if (how === 'rest' && f.t === 'sec' && c.longer && !row.restSec) row.restSec = c.sec - c.expected;
  return row;
}
