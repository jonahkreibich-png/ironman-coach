/* Auftrag 47, Punkt 4: Wochenrückblick für Coach-Nachricht und Mitteilung aus einer Rechnung. Jede Zahl bekommt eine kurze Bedeutung und den
   Vergleich (vorher → jetzt, Prozent). Fortschritte zuerst und motivierend (Bestwerte der Woche, Zuwachs über mehrere Wochen), Rückgänge
   sachlich mit Grund. Umfang der nächsten Woche auf einer Grundlage: alle Einheiten, vorher und nachher (vorher standen 6,1 h ohne
   Teamsport neben 10,3 h mit). */
import * as C from '../core';
import type { EngineCtx } from './engine';
import { doneItems, valsOf } from './review';
import { storySeries } from './analysis';
import { valueStory, STORY_METRICS, shownNewBest } from '../valuestory';
import { change, fitnessLine, pctTxt } from '../meaning';
import { sleepNeed } from '../profile';
import { de } from './texts';

const MONTH = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
/** Vergleichstag „Seit Oktober“: erster Tag eines Monats, mindestens 6 Wochen her */
export function sinceMonth(date: string): { date: string; name: string } { const d = C.addDays(date, -42).slice(0, 8) + '01'; return { date: d, name: MONTH[+d.slice(5, 7) - 1] }; }
/** wirklich trainierte Minuten (alle Sportarten; „wie geplant“ ohne Werte zählt mit der geplanten Dauer) */
export function doneMinutes(ctx: EngineCtx, from: string, to: string): number { return Math.round(doneItems(ctx, from, to).reduce((a, d) => a + (valsOf(d).min ?? (d.planned && d.planned.plannedMinutes) ?? 0), 0)); }
/** „ca. 8“, „10,5“: ab 10 h auf halbe Stunden, darunter auf Zehntel */
const hTxt = (min: number) => de(min >= 600 ? Math.round(min / 30) / 2 : min / 60);

/** Bestwerte der Woche und Zuwachs seit einem Monatsanfang – nur echte Verbesserungen in der angezeigten Zahl */
export function progressLines(ctx: EngineCtx, date: string, from?: string): { week: string[]; long: string[] } {
  const week: string[] = [], long: string[] = []; const mon = from || C.weekRange(date)[0]; const since = sinceMonth(date);
  let S: Record<string, { date: string; v: number }[]>; try { S = storySeries(ctx, date); } catch (e) { return { week, long }; }
  for (const k of ['crawl', 'pull', 'run5k', 'bike20', 'swim400', 'runLong']) {
    const M = STORY_METRICS[k], pts = S[k] || []; const st = valueStory(pts, M.higher); if (!st.best) continue;
    const before = valueStory(pts.filter(p => p.date < mon), M.higher).best; const name = M.label.replace(/^Laufen: schnellster Lauf ab 5 km$/, 'Schnellster Lauf ab 5 km').replace(/^Schwimmen: beste Pace ab 400 m$/, 'Schwimm-Tempo').replace(/^Rad: beste Ø-Leistung ab 20 min$/, 'Rad-Leistung ab 20 min');
    const unit = k === 'run5k' ? '/km' : k === 'swim400' ? '/100 m' : ''; const f = (v: number) => unit ? M.fmt(v).replace(/ min$/, unit) : M.fmt(v);
    const better = (a: number, b: number) => M.higher ? b > a : b < a;
    const numTxt = (a: number, b: number) => M.fmt(a) === M.fmt(b) ? f(b) : `${unit ? f(a).slice(0, -unit.length) : f(a).replace(/ [^ ]+$/, '')} → ${f(b)}`;
    if (before && better(before.v, st.best.v) && (k !== 'runLong' || st.best.v >= before.v * 1.05) && M.fmt(before.v) !== M.fmt(st.best.v) && shownNewBest({ ...st, day: st.best, prevBest: before, isNewBest: true }, M.fmt)) { week.push(`${name}: ${numTxt(before.v, st.best.v)}`); continue; }
    // über mehrere Wochen: Stand am Monatsanfang gegen heute (mindestens 2 Werte davor, Strecken ab 5 %, Tempo ab 2 %)
    const old = valueStory(pts.filter(p => p.date < since.date), M.higher); if (!old.best || old.n < 2) continue;
    const gain = M.higher ? st.best.v / old.best.v - 1 : old.best.v / st.best.v - 1; if (gain < (M.higher ? 0.05 : 0.02)) continue;
    long.push(`${name} seit ${since.name}: ${numTxt(old.best.v, st.best.v)}`);
  }
  return { week, long };
}
/** Warum gibt es weniger? (aus der Wochen-Notiz, sonst aus der Woche) */
function lessWhy(note: any, trained: number): string {
  const s = (note && note.stats) || {};
  if (s.cause === 'sick') return 'weil du krank warst';
  if (s.cause === 'red') return `weil ${s.red} Tage rot waren`;
  if (s.cause === 'recovery') return 'Erholungswoche, so geplant';
  if (s.cause === 'real' || s.cause === 'cap10') return trained >= 30 ? `weil du zuletzt ca. ${de(Math.round(trained / 30) / 2)} h pro Woche trainiert hast` : 'damit es nicht zu viel auf einmal wird';
  if (s.ratio != null && s.ratio < 0.7) return 'weil diese Woche viel ausgefallen ist';
  return '';
}
export interface WeekReport { lead: string; lines: string[]; next: string; nextMore: string[]; push: string; /** beste Nachricht der Woche, für die Überschrift */ top: string | null }
export function weekReport(ctx: EngineCtx, date: string, adjustments: any[], summary: any): WeekReport {
  const S = summary || C.weekSummary(ctx.state, ctx.baseWeeks, date);
  const weeks = C.applyAdjustments(ctx.baseWeeks, { ...(ctx.state.adjustments || {}), ...Object.fromEntries((adjustments || []).map((a: any) => [a.id, a])) });
  const mon = C.weekRange(date)[0]; const note = (adjustments || []).find((a: any) => a && a.type === 'note' && !a.retired);
  const w0 = doneMinutes(ctx, mon, date), w1 = doneMinutes(ctx, C.addDays(mon, -7), C.addDays(mon, -1));
  const avg4 = Math.round([0, 1, 2, 3].reduce((a, k) => a + doneMinutes(ctx, C.addDays(mon, -7 * k), k ? C.addDays(mon, -7 * k + 6) : date), 0) / 4);
  // Fitness: eigene Reihe (wie Fortschritt und Werte)
  const own = C.ownLoadSeries(ctx.state, weeks, date) as any[]; const at = (d: string) => own.find(x => x.date === d);
  const now = own.length ? own[own.length - 1].ctl : null, before = at(C.addDays(date, -7))?.ctl ?? null;
  const entry = C.planDays(weeks).length ? (weeks.find((w: any) => (w.days || []).some((d: any) => d.date === date)) || {}) : {};
  const downWhy = S.sick ? 'weil du krank warst' : entry.isRecoveryWeek ? 'das gehört zur Erholungswoche' : w0 < w1 ? `weil du weniger trainiert hast (${hTxt(w0)} statt ${hTxt(w1)} h)` : w0 < avg4 * 0.9 ? 'weil du weniger trainiert hast als in den Wochen davor' : !w0 ? 'weil du nicht trainiert hast' : 'weil die Einheiten leichter waren als in den Wochen davor';
  const fit = now != null && now >= 1 ? fitnessLine(before, now, downWhy) : '';
  // „Seit Oktober +15 % Fitness“: nur mit genug Verlauf davor; Rückgang nur nach 10 % und ohne Wertung
  const since = sinceMonth(date); const old = at(since.date)?.ctl ?? null; const enough = old != null && old >= 8 && own.length && own[0].date <= C.addDays(since.date, -21);
  const longFit = enough && now != null ? (now >= old! * 1.05 ? `Seit ${since.name} ${pctTxt(old!, now)} Fitness` : now <= old! * 0.9 ? `Seit ${since.name} ${pctTxt(old!, now)} Fitness (${(ctx.state.illnessPeriods || []).some((p: any) => p && p.start >= since.date) ? 'Krankheit eingerechnet' : 'weniger trainiert als davor'})` : '') : '';
  const P = progressLines(ctx, date);
  // Kernaussage: erledigt, dann die beste Nachricht
  const done = `${S.nDone} von ${S.nCount} Einheiten geschafft${S.nExtra ? ` und ${S.nExtra} extra` : ''}${S.nSkipped ? `, ${S.nSkipped} ausgelassen` : ''}.`; // Auftrag 53: gleicher Zähler wie Heute und Mitteilung
  const top = P.week[0] ? `Neuer Bestwert – ${P.week[0]}` : longFit && /\+/.test(longFit) ? longFit : P.long[0] || null;
  const dot = (t: string) => t ? t.trim().replace(/[.\s]*$/, '.') : '';
  const lead = [done, dot(fit), top ? dot(top) : ''].filter(Boolean).join(' ');
  const lines = [
    ...P.week.slice(1).map(x => `Neuer Bestwert – ${x}`), longFit && longFit !== top ? longFit : '', ...P.long.filter(x => x !== top).slice(0, 2),
    w0 || w1 ? `Trainiert: ${w1 ? change(w1 / 60, w0 / 60, 'h') : `${hTxt(w0)} h`}${w1 ? ' gegenüber der Vorwoche' : ''}` : '',
    S.ratio != null ? `Belastung: ${Math.round(S.ratio * 100)} % vom Plan – ${S.ratio > 1.15 ? 'mehr als geplant' : S.ratio >= 0.85 ? 'passt' : 'weniger als geplant'}` : '',
    S.withValues ? `Ampel: ${S.green}× grün, ${S.yellow}× gelb, ${S.red}× rot${S.green >= S.withValues * 0.7 ? ' – gut erholt' : S.red >= 2 ? ' – wenig erholt' : ''}` : '',
    (() => { if (S.sleepAvg == null) return ''; const need = sleepNeed(ctx.profile, ctx.today)[0]; const pv = (ctx.state.trend || []).filter((p: any) => p && p.date >= C.addDays(mon, -7) && p.date < mon && typeof p.sleepHours === 'number').map((p: any) => p.sleepHours); const a = pv.length >= 3 ? pv.reduce((x: number, y: number) => x + y, 0) / pv.length : null;
      return `Schlaf: ${a != null ? change(a, S.sleepAvg, 'h') : de(S.sleepAvg) + ' h'} im Schnitt${S.sleepAvg < need ? `, dein Ziel sind mindestens ${de(need)} h` : ' – genug'}`; })()
  ].filter(Boolean).map(dot);
  // nächste Woche: eine Grundlage (alle Einheiten)
  const next = C.planDays(weeks).filter((d: any) => d.date > date && d.date <= C.addDays(date, 7)).flatMap((d: any) => C.plannedSessions(ctx.state, d).map((s: any) => ({ ...s, date: d.date })));
  const nowMin = next.reduce((a: number, s: any) => a + (s.plannedMinutes || 0), 0); const b4 = note && note.stats && note.stats.before ? note.stats.before : null;
  const p = b4 ? Math.round((nowMin / b4 - 1) * 100) : 0;
  const why = p <= -4 || (note && note.stats && note.stats.cause === 'recovery') ? lessWhy(note, avg4) : '';
  const nextTxt = !next.length ? 'Für nächste Woche steht noch kein Plan.' : p <= -4 ? `Nächste Woche ${-p} % weniger (ca. ${hTxt(nowMin)} statt ${hTxt(b4)} h)${why ? ', ' + why : ''}.` : `Nächste Woche: ${next.length} Einheiten, ${hTxt(nowMin)} h${why ? ` (${why})` : ''}.`;
  const parts = (note && note.parts) || null;
  const nextMore = [p <= -4 && note?.stats?.cause === 'real' ? 'Sobald du mehr trainierst, steigt der Plan wieder.' : '', ...(parts ? [parts.long, parts.ladder, ...(parts.stage || [])] : note && note.reason ? [note.reason] : []).map((x: any) => dot(String(x || '')))].filter(Boolean);
  const push = [done, dot(fit), dot(P.week[0] ? `Bestwert – ${P.week[0]}` : longFit && /\+/.test(longFit) ? longFit : ''), nextTxt].filter(Boolean).join(' ');
  return { lead, lines, next: nextTxt, nextMore, push, top };
}

/* Auftrag 48 (Vorschlag V): Monatsrückblick, gebaut wie der Wochenrückblick – jede Zahl mit Bedeutung und Vergleich zum Vormonat.
   Kernaussage: Einheiten und Stunden gegen den Vormonat, Fitness am Monatsanfang → Monatsende, bester Fortschritt; Rest beim Antippen. */
export interface MonthReport { title: string; lead: string; lines: string[] }
export function monthReport(ctx: EngineCtx, last: string): MonthReport {
  const first = last.slice(0, 8) + '01'; const pLast = C.addDays(first, -1); const pFirst = pLast.slice(0, 8) + '01';
  const name = MONTH[+first.slice(5, 7) - 1];
  const items = doneItems(ctx, first, last), prev = doneItems(ctx, pFirst, pLast);
  const m0 = doneMinutes(ctx, first, last), m1 = doneMinutes(ctx, pFirst, pLast);
  const weeks = C.applyAdjustments(ctx.baseWeeks, ctx.state.adjustments || {});
  const own = C.ownLoadSeries(ctx.state, weeks, last) as any[]; const at = (d: string) => own.filter(x => x.date <= d).pop();
  const now = at(last)?.ctl ?? null, before = at(pLast)?.ctl ?? null;
  const sick = (ctx.state.illnessPeriods || []).some((p: any) => p && p.start <= last && (!p.end || p.end >= first));
  const fit = now != null && now >= 1 && before != null && before >= 1 ? fitnessLine(before, now, sick ? 'weil du krank warst' : m0 < m1 ? 'weil du weniger trainiert hast' : '') : '';
  const P = progressLines(ctx, last, first);
  const hours = m1 ? change(m1 / 60, m0 / 60, 'h') : `${hTxt(m0)} h`;
  const dot = (t: string) => t ? t.trim().replace(/[.\s]*$/, '.') : '';
  const lead = [`Im ${name}: ${items.length} Einheiten, ${hours}${m1 ? ' gegenüber dem Vormonat' : ''}.`, dot(fit), P.week[0] ? dot(`Neuer Bestwert – ${P.week[0]}`) : ''].filter(Boolean).join(' ');
  // je Sportart: Strecke bzw. Zeit, mit Vormonat
  const SP: [string, string, string][] = [['run', 'Laufen', 'km'], ['bike', 'Rad', 'km'], ['swim', 'Schwimmen', 'km'], ['strength', 'Kraft', 'h']];
  const amount = (L: any[], sp: string, u: string) => L.filter(d => d.sport === sp).reduce((a, d) => { const v = valsOf(d); return a + (u === 'h' ? (v.min ?? 0) / 60 : sp === 'swim' ? (v.meters ?? 0) / 1000 : (v.km ?? 0)); }, 0);
  const sportLines = SP.map(([sp, label, u]) => { const a = amount(items, sp, u), b = amount(prev, sp, u); if (!(a > 0)) return ''; const n = items.filter(d => d.sport === sp).length;
    return `${label}: ${n}×, ${b > 0 ? change(b, a, u) : `${de(Math.round(a * 10) / 10)} ${u}`}`; }).filter(Boolean);
  const planned = C.planDays(weeks).filter((d: any) => d.date >= first && d.date <= last).flatMap((d: any) => d.sessions.filter((s: any) => s.sport !== 'rest' && !s.cancelled)).reduce((a: number, s: any) => a + (s.plannedMinutes || 0), 0);
  const ratio = planned ? m0 / planned : null;
  const lines = [...P.week.slice(1).map(x => `Neuer Bestwert – ${x}`), ...sportLines,
    ratio != null ? `Trainiert: ${Math.round(ratio * 100)} % der geplanten Zeit – ${ratio > 1.15 ? 'mehr als geplant' : ratio >= 0.85 ? 'passt' : 'weniger als geplant'}` : '',
    sick ? 'Krank gewesen: die Pause zählt nicht gegen dich.' : ''].filter(Boolean).map(dot);
  return { title: `Dein ${name}`, lead, lines };
}
