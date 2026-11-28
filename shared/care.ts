import {effectiveCustomBuckets} from './custom-state26';
/* Auftrag 18, Punkt 6: freiwillige Hinweise – Zyklus (nur wenn eingetragen, Hinweise statt Regeln) und Laufschuh-Kilometer (ab 600 km). */
import * as C from './core';

export interface CycleSetting { on?: boolean; start?: string | null; length?: number | null }
export interface ShoeSetting { name?: string; since?: string | null; km0?: number | null }
const dayDiff = (a: string, b: string) => Math.round((+new Date(b + 'T12:00:00Z') - +new Date(a + 'T12:00:00Z')) / 86400000);

/* Tag im Zyklus (1 = erster Tag der Periode) oder null */
export function cycleDay(c: CycleSetting | null | undefined, today: string): number | null {
  if (!c || !c.on || !c.start || today < c.start) return null;
  const len = Math.max(20, Math.min(40, Math.round(c.length || 28)));
  return (dayDiff(c.start, today) % len) + 1;
}
export function cycleHint(c: CycleSetting | null | undefined, today: string): string | null {
  const n = cycleDay(c, today); if (n == null) return null;
  const len = Math.max(20, Math.min(40, Math.round((c && c.length) || 28)));
  if (n <= 3) return `Tag ${n} deines Zyklus: Fühlst du dich schlapp oder hast Beschwerden, mach lieber locker oder kürzer – kein Muss. Genug trinken und essen.`;
  if (n > len - 3) return 'Kurz vor der Periode fühlen sich manche schwerer oder schlafen schlechter. Hör auf dein Gefühl, das ist kein Rückschritt.';
  return null;
}

/* Laufkilometer seit dem Schuhkauf (eingetragen oder gemessen) plus Startwert */
export function shoeKm(state: any, weeks: any[], s: ShoeSetting | null | undefined, today: string): number | null {
  if (!s || !s.since) return null;
  let km = +(s.km0 || 0);
  const used = new Set<string>();
  C.planDays(weeks || []).forEach((d: any) => { if (d.date < s.since! || d.date > today) return; (d.sessions || []).forEach((x: any) => {
    const st = (state.sessions || {})[x.id]; if (!st || !st.completed || x.sport !== 'run') return;
    const a = st.activityId ? (state.activities || {})[st.activityId] : null; if (a) used.add(a.id);
    const v = parseFloat(String(((st.metrics || {}).km) ?? (a && a.km) ?? '').replace(',', '.')); if (v > 0) km += v; else if (x.plannedKm) km += x.plannedKm;
  }); });
  Object.entries(effectiveCustomBuckets(state) || {}).forEach(([d, l]: any) => { if (d >= s.since! && d <= today) (l || []).forEach((c: any) => { if (c && c.sport === 'run' && c.completed !== false) { const v = parseFloat(String((c.metrics || {}).km || '').replace(',', '.')); if (v > 0) km += v; } }); });
  C.recordedActivities(state).forEach((a: any) => { if (a && a.sport === 'run' && !a.sessionId && !used.has(a.id) && a.date >= s.since! && a.date <= today && a.km > 0) km += a.km; });
  return Math.round(km);
}
export function shoeHint(state: any, weeks: any[], s: ShoeSetting | null | undefined, today: string): string | null {
  const km = shoeKm(state, weeks, s, today);
  // Auftrag 43: ohne eingerichteten Schuh (oder unter 600 km) zählen die Einträge im Feld „Schuh“; nur Schuhe, die in den letzten 60 Tagen benutzt wurden
  if (km == null || km < 600) { const old = shoeTotals(state, weeks, today).find(x => x.km >= 600 && x.last >= C.addDays(today, -60) && (!s || !s.name || x.name.toLowerCase() !== String(s.name).toLowerCase())); return old ? `Dein Schuh „${old.name}“ hat laut deinen Einträgen etwa ${old.km} km. Ab 600-800 km dämpfen Laufschuhe spürbar weniger: Zeit, neue zu prüfen.` : null; }
  return `Deine Laufschuhe${s && s.name ? ` (${s.name})` : ''} haben etwa ${km} km. Ab 600-800 km dämpfen sie spürbar weniger: Zeit, neue zu prüfen.`;
}
/* Auftrag 43: Wechseljahre (freiwillig, wie Zyklus): einmal pro Woche (montags) ein Hinweis statt starrer Regeln; der Plan rechnet wie ab 50 */
export function menopauseHint(on: boolean | null | undefined, today: string): string | null {
  if (!on || new Date(today + 'T12:00:00Z').getUTCDay() !== 1) return null;
  return 'Wechseljahre: Krafttraining 2× pro Woche schützt Knochen und Muskeln, eiweißreich essen (etwa 1,6 g pro kg Körpergewicht), bei Hitzewallungen oder schlechtem Schlaf lieber locker. Die Erholung kann länger dauern – der Plan berücksichtigt das.';
}
/* Auftrag 43: Laufkilometer je Schuh aus dem Feld „Schuh“ der Einheiten (Plan und Extra); Name ohne Groß/Klein und Leerzeichen-Unterschiede */
export function shoeTotals(state: any, weeks: any[], today: string): { name: string; km: number; last: string }[] {
  const by = new Map<string, { name: string; km: number; last: string }>();
  const add = (date: string, st: any, act: any) => {
    const raw = String(((st && st.metrics) || {}).shoe || '').trim(); if (!raw || date > today) return;
    const key = raw.toLowerCase().replace(/\s+/g, ' ');
    const v = parseFloat(String(((st.metrics || {}).km) ?? (act && act.km) ?? '').replace(',', '.'));
    const cur = by.get(key) || { name: raw, km: 0, last: date };
    if (v > 0) cur.km += v; if (date > cur.last) cur.last = date; by.set(key, cur);
  };
  C.planDays(weeks || []).forEach((d: any) => (d.sessions || []).forEach((x: any) => { const st = (state.sessions || {})[x.id]; if (st && st.completed && x.sport === 'run') add(d.date, st, st.activityId ? (state.activities || {})[st.activityId] : null); }));
  Object.entries(effectiveCustomBuckets(state) || {}).forEach(([d, l]: any) => (l || []).forEach((w: any) => { if (w && w.sport === 'run' && w.completed !== false) add(d, w, w.activityId ? (state.activities || {})[w.activityId] : null); }));
  return [...by.values()].map(x => ({ ...x, km: Math.round(x.km) })).sort((a, b) => b.km - a.km);
}
void dayDiff;
