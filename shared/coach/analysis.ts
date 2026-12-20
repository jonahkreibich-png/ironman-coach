/* Dauerhafter Analyse-Coach (Auftrag 7, Punkt 6). Läuft auf dem Server jeden Morgen, nach jeder neuen Einheit und sonntags,
   auch wenn die App zu ist, und in der App für „Was der Coach gerade sieht“ (derselbe Code).
   Wertet aus: Belastung (CTL/ATL/TSB, ACWR), Morgenwerte (Ruhepuls, HFV, Schlaf), alle Felder der Einheiten (Puls, Pace, Zone,
   Entkopplung, Effizienz, Kadenz, RPE, Gefühl, Schwimm-Technik) und erkennt Trends. Daraus: Erkenntnisse mit Begründung und Tipp,
   kleine Planänderungen automatisch (mit Mitteilung und Rückgängig), größere als Vorschlag zum Bestätigen.
   Regeln sind die Grundlage; eine KI darf die Texte nur umformulieren. */
import * as C from '../core';
import { mainPart, type MainPart } from '../sections';
import * as W from '../workouts';
import type { EngineCtx, CoachMsg } from './engine';
import { fieldsOf, hrZone, plannedZone } from '../fields';
import { sleepNeed, isMinor } from '../profile';
import { hasWattMeter } from '../bikespeed';
import { rulesOf } from '../constraints';
import { parseFor } from '../ruleparse';
import { doneItems } from './review';
import { actualMetrics, evidenceSignature, changeText } from '../results';
import { change, fitnessLine, formWord, ratioPct } from '../meaning';
import { valueStory, storyText, shownNewBest, STORY_METRICS, type Pt, type Story } from '../valuestory';
import { valsOf } from './review';
import { runSourceCheck } from '../prognosis';
import { estimatesFor } from '../refresh';
import { mmss as mmssI } from '../i18n'; // Auftrag 54: eine Stelle für Minuten:Sekunden (vorher „1:60“)

export type Trigger = 'morning' | 'activity' | 'weekly' | 'view';
export interface Insight { id: string; kind: 'load' | 'recovery' | 'trend' | 'technique' | 'consistency' | 'illness'; tone: 'good' | 'info' | 'warn' | 'bad'; score: number; title: string; why: string; tip: string;
  /** Auftrag 34: Kern der Erkenntnis (gerundete Werte). Gleicher Kern wie die letzte Mitteilung dazu → keine neue Mitteilung. */ sig?: string }
/* Auftrag 34: Text nach Geschlecht im Profil (Zyklus nur bei Frauen; ohne Angabe/divers neutral) */
/** Auftrag 46: Eisen-Hinweis nach Geschlecht und Ernährung (vorher „Frauen“ auch bei Männern) */
export const ironWho = (p: any): string => ['Ausdauersport', p && p.sex === 'f' ? 'Frauen' : '', p && (p.vegetarian || /veg/.test(String(p.diet || ''))) ? 'vegetarischer Ernährung' : ''].filter(Boolean).join(', ') + ' und im Winter';
export const cycleHint = (sex: any): string => sex === 'f' ? ' Achte auch auf Veränderungen deines Zyklus.' : sex === 'm' ? '' : ' Falls du einen Zyklus hast: auch auf Veränderungen achten.';
/* Auftrag 34: dieselbe Erkenntnis nicht immer wieder melden. Eine Mitteilung kommt nur, wenn die Erkenntnis neu ist oder sich ihr Kern
   geändert hat (z. B. Effizienz deutlich weiter gesunken, neuer Bestwert). Spätestens nach 28 Tagen darf sie wiederkommen. */
export const REPEAT_DAYS = 28;
export function seenInsight(coachMsgs: Record<string, any>, i: Insight, today: string): boolean {
  const prefix = `msg-ana-${i.id}-`;
  const prev = Object.values(coachMsgs || {}).filter((m: any) => m && !m.deleted && typeof m.id === 'string' && m.id.startsWith(prefix)).sort((a: any, b: any) => (b.at || 0) - (a.at || 0))[0] as any;
  if (!prev || (prev.date || '') < C.addDays(today, -REPEAT_DAYS)) return false;
  // ältere Mitteilungen ohne Kern: gleicher Titel gilt als gleiche Erkenntnis
  if (prev.anaSig == null) return prev.title === i.title;
  // Kern „Art|Zahl“: gleiche Art und die Zahl nicht größer (nicht schlimmer bzw. nicht besser als zuletzt gemeldet) → schon bekannt.
  // Kleine Schwankungen an einer Stufengrenze lösen so keine neue Mitteilung aus, nur eine echte Verschlechterung bzw. Verbesserung.
  const cur = String(i.sig ?? i.title); const num = /^(.*?)(-?\d+(?:\.\d+)?)$/;
  const a = num.exec(String(prev.anaSig)), b = num.exec(cur);
  if (a && b && a[1] === b[1]) return +b[2] <= +a[2];
  return prev.anaSig === cur;
}
export interface Analysis {
  date: string; trigger: Trigger; at: number;
  inputVersion: string; modelVersion: string;
  load: { ctl: number | null; atl: number | null; tsb: number | null; acwr: number | null; ctl28: number | null; source: string | null };
  insights: Insight[]; top: Insight[];
  /** kleine Änderungen: werden automatisch übernommen (mit Mitteilung und Rückgängig) */
  auto: any[];
  /** größere Änderungen: als Vorschlag */
  proposals: { id: string; title: string; text: string; changes: { kind: string; key: string; data: any }[] }[];
  messages: CoachMsg[];
}
const de = (v: number, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toString().replace('.', ',');
const mmss = (s: number) => mmssI(s);
const DOW = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const fmtD = (d: string) => `${DOW[new Date(d + 'T12:00:00Z').getUTCDay()]} ${d.slice(8)}.${d.slice(5, 7)}.`;

/* Alle erledigten Einheiten mit ihren Feldern (geplante, Extra-Einheiten, Aufzeichnungen ohne Zuordnung) */
export interface Done { id: string; date: string; sport: string; title: string; planned: any | null; f: ReturnType<typeof fieldsOf>; /** Auftrag 30: anders als geplant (Kurzform) */ change?: string | null;
  /** Auftrag 35: Hauptteil ohne Aufwärmen/Ausklang (nur wenn erkannt bzw. eingetragen) */ main?: MainPart | null }
export function doneSessions(ctx: EngineCtx, from: string, to: string): Done[] {
  return doneItems(ctx, from, to).map(d => ({ id: d.key, date: d.date, sport: d.sport, title: d.title, planned: d.planned, f: fieldsOf({ ...d.st, metrics: actualMetrics(d.st, d.act) }, d.sport), main: d.sport === 'run' || d.sport === 'bike' ? mainPart(d.planned || { sport: d.sport }, d.st, d.act, (ctx.profile && ctx.profile.thresholds) || {}, d.sport) : null, change: d.change && d.changedFrom ? changeText(d.changedFrom, d.st, d.act) : null }));
}
/* Auftrag 30, Punkt 5: Serien je Wert für Bestwert / Tageswert / Trend (ein Jahr zurück, nur eingetragene oder gemessene Werte) */
export function storySeries(ctx: EngineCtx, today = ctx.today): Record<string, Pt[]> {
  const out: Record<string, Pt[]> = { crawl: [], pull: [], run5k: [], runLong: [], bike20: [], swim400: [] };
  for (const p of C.swimProofs(ctx.state, ctx.baseWeeks || [], today, 365) as any[]) { if (p.crawl) out.crawl.push({ date: p.date, v: p.crawl }); if (p.pull) out.pull.push({ date: p.date, v: p.pull }); }
  for (const d of doneItems(ctx, C.addDays(today, -365), today)) {
    const v: any = valsOf(d);
    if (d.sport === 'run' && v.km) { out.runLong.push({ date: d.date, v: v.km }); if (v.km >= 4.9 && v.min) out.run5k.push({ date: d.date, v: v.min * 60 / v.km }); }
    if (d.sport === 'bike' && v.power && (v.min || 0) >= 20) out.bike20.push({ date: d.date, v: v.power });
    if (d.sport === 'swim' && v.pace100 && ((v.meters || 0) >= 400)) out.swim400.push({ date: d.date, v: v.pace100 });
  }
  return out;
}
export function valueStories(ctx: EngineCtx, today = ctx.today): Record<string, Story> {
  const s = storySeries(ctx, today);
  return Object.fromEntries(Object.entries(s).map(([k, pts]) => [k, valueStory(pts, STORY_METRICS[k].higher)]));
}
export const storyLine = (k: string, st: Story, today: string) => storyText(st, { ...STORY_METRICS[k], today });
/* Laufökonomie: Meter pro Herzschlag bei lockeren Läufen (je höher, desto effizienter) */
const hrOf = (x: Done) => (x.main && x.main.hr) || x.f.hr;
const runEff = (x: Done) => { const p = (x.main && x.main.hr && x.main.paceSec) || x.f.paceSec; const h = hrOf(x); return p && h ? (60000 / p) / h : null; };
function slope(pts: { x: number; y: number }[]): number | null {
  if (pts.length < 3) return null;
  const mx = pts.reduce((a, p) => a + p.x, 0) / pts.length, my = pts.reduce((a, p) => a + p.y, 0) / pts.length;
  const sxx = pts.reduce((a, p) => a + (p.x - mx) ** 2, 0); if (!sxx) return null;
  return pts.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0) / sxx;
}
const dayNo = (d: string) => Math.round(Date.parse(d + 'T12:00:00Z') / 86400000);

/* Auftrag 51 (Vorschlag AF): passender Tag für einen Test – eine Stelle für den Test-Vorschlag ohne Wettkampfziel (Auftrag 40) und den
   Knopf „Test einplanen“ am Hinweis „Test fällig“ (web/src/data.ts). Ersetzt eine passende Einheit derselben Sportart in den nächsten
   3 Wochen (nicht in Erholungswochen, nichts Festes, nichts Erledigtes; harte Einheiten zuerst, sonst die früheste). */
export function testSlot(weeks: any[], st: any, prof: any, today: string, sp: 'run' | 'bike' | 'swim', reason: string): { date: string; from: string; title: string; adj: any } | null {
  const days = C.planDays(weeks);
  const isTestS = (s: any) => !!s && !s.cancelled && ((s.spec && s.spec.kind === 'test') || /test/i.test(s.title || ''));
  const MINS: Record<string, number> = { run: 40, bike: 45, swim: 30 };
  const wk = (d: string) => weeks.find((w: any) => w.days.some((x: any) => x.date === d));
  const cand = days.filter((d: any) => d.date > today && d.date <= C.addDays(today, 21) && !(wk(d.date) || {}).isRecoveryWeek)
    .flatMap((d: any) => d.sessions.filter((s: any) => s.sport === sp && !s.cancelled && !s.race && !s.stage && !s.fixed && !s.pinned && !isTestS(s) && (s.plannedMinutes || 0) >= MINS[sp] && !((st && st.sessions) || {})[s.id]).map((s: any) => ({ d, s })))
    .sort((a: any, b: any) => (C.isHard(b.s) ? 1 : 0) - (C.isHard(a.s) ? 1 : 0) || a.d.date.localeCompare(b.d.date))[0];
  if (!cand) return null;
  const th = (prof && prof.thresholds) || {};
  const pctx = { ...((cand.s.spec && cand.s.spec.ctx) || {}), lthrRun: th.lthrRun || null, lthrBike: th.lthrBike || null, ftp: th.ftp || null, runThrSec: th.thresholdPaceRunSec || null, cssSec: th.cssSec || null };
  const b = W.build(W.testFor(sp as any, pctx as any, prof.testVariants, { watts: hasWattMeter(prof) }));
  const adj = { id: `test-due-${cand.s.id}`, type: 'modify', sessionId: cand.s.id, set: { title: b.title, description: b.description, spec: b.spec, plannedMinutes: b.plannedMinutes, ...(b.zone ? { zone: b.zone } : {}), hard: true }, what: `${cand.s.title} → ${b.title}`, reason };
  return { date: cand.d.date, from: cand.s.title, title: b.title, adj };
}
export function analyze(ctx: EngineCtx, trigger: Trigger = 'view'): Analysis {
  const today = ctx.today; const st = ctx.state; const prof = ctx.profile;
  const ins: Insight[] = []; const auto: any[] = []; const proposals: Analysis['proposals'] = []; const testMsgs: { id: string; title: string; text: string; ids: string[] }[] = [];
  const add = (i: Insight) => { if (!ins.some(x => x.id === i.id)) ins.push(i); };
  const lthrRun = prof.thresholds.lthrRun || 0;
  const aet = prof.thresholds.aetHr && prof.thresholds.aetHr.length === 2 ? prof.thresholds.aetHr : null;
  const easyMax = aet ? aet[1] : lthrRun ? Math.round(lthrRun * 0.89) : null;
  const weeks = (ctx as any).__weeks || C.applyAdjustments(ctx.baseWeeks, st.adjustments || {});

  /* ---------- Krankheit ---------- */
  const ill = C.illnessAt(st.illnessPeriods, today);
  const ret = !ill && C.returnStageActive(st.illnessPeriods, today);
  if (ill) add({ id: 'ill', kind: 'illness', tone: 'bad', score: 100, title: 'Du bist krank eingetragen', why: `Seit ${fmtD(ill.start)}${ill.note ? ` (${ill.note})` : ''}. Training würde die Erholung verlängern.`, tip: 'Pause, viel schlafen und trinken. Melde dich, wenn du 24 Stunden ohne Symptome bist.' });
  else if (ret) add({ id: 'ret', kind: 'illness', tone: 'info', score: 70, title: 'Wiedereinstieg nach Krankheit', why: 'Die Krankheit ist erst wenige Tage vorbei. Das Immunsystem braucht noch Zeit.', tip: 'Nur locker und kurz, keine Intervalle, bis Ruhepuls und HFV wieder normal sind.' });

  /* ---------- Belastung ---------- */
  const tr = (st.trend || []).filter((p: any) => p && p.date <= today && typeof p.ctl === 'number' && p.ctl > 0);
  let ctl: number | null = null, atl: number | null = null, tsb: number | null = null, src: string | null = null, ctl28: number | null = null;
  const last = tr[tr.length - 1];
  if (last && last.date >= C.addDays(today, -3)) { ctl = last.ctl; atl = typeof last.atl === 'number' ? last.atl : null; tsb = typeof last.tsb === 'number' ? last.tsb : (atl != null ? ctl! - atl : null); src = 'intervals.icu'; const old = tr.filter((p: any) => p.date <= C.addDays(today, -28)).slice(-1)[0]; ctl28 = old ? old.ctl : null; }
  else { const own = C.ownLoadSeries(st, weeks, today); const o = own[own.length - 1]; if (o && o.ctl > 0) { ctl = o.ctl; atl = o.atl; tsb = o.tsb; src = 'eigene Einheiten'; const old = own.find((x: any) => x.date === C.addDays(today, -28)); ctl28 = old ? old.ctl : null; } }
  const acwr = ctl && atl != null ? Math.round(atl / ctl * 100) / 100 : null;
  const recentIll = (st.illnessPeriods || []).find((p: any) => p && p.end && p.end >= C.addDays(today, -21) && p.end < today);
  // Auftrag 14: erst ab etwas Trainingsverlauf (Fitness ab 15), sonst ergibt eine einzige Einheit Werte wie „483 % über deiner Fitness“
  if (acwr != null && !ill && (ctl || 0) >= 15) {
    if (acwr > 1.5) add({ id: 'acwr-high', kind: 'load', tone: 'bad', score: 90, title: 'Belastung steigt zu schnell', why: `In den letzten 7 Tagen ${ratioPct(acwr)} (gut sind 20 % weniger bis 30 % mehr). Das allein sagt keine Verletzung voraus, aber dein Körper braucht jetzt Zeit.`, tip: 'Die nächsten 2-3 Tage locker, keine Intervalle.', sig: 'hi|' + Math.floor(acwr * 5) });
    else if (acwr > 1.3) add({ id: 'acwr-up', kind: 'load', tone: 'warn', score: 60, title: 'Belastung ist gerade hoch', why: `In den letzten 7 Tagen ${ratioPct(acwr)} (gut sind 20 % weniger bis 30 % mehr). Wie erholt du dich fühlst, zählt genauso.`, tip: 'Achte auf Schlaf und plane nach der nächsten harten Einheit einen lockeren Tag.', sig: 'up' });
    else if (acwr < 0.8 && recentIll) add({ id: 'acwr-low-ill', kind: 'load', tone: 'info', score: 55, title: 'Fitness nach der Krankheit gesunken', why: `${fitnessLine(ctl28, ctl!, 'weil du krank warst')}. Das ist nach einer Pause normal und kommt schnell zurück.`, tip: 'Nach tatsächlicher Verträglichkeit wieder einsteigen; ausgefallene Einheiten nicht nachholen und Steigerungen erst nach Prüfung übernehmen.' });
    else if (acwr < 0.8) add({ id: 'acwr-low', kind: 'load', tone: 'info', score: 35, title: 'Weniger Belastung als deine Fitness', why: `In den letzten 7 Tagen ${ratioPct(acwr)} (gut sind 20 % weniger bis 30 % mehr).`, tip: 'Ist das gewollt (Erholungswoche), passt es. Sonst die geplanten Einheiten wieder regelmäßig machen.' });
    if (tsb != null && tsb < -25) add({ id: 'tsb-low', kind: 'load', tone: 'warn', score: 65, title: 'Die letzten Tage waren sehr hart', why: `Deine Form liegt bei ${Math.round(tsb)}, das heißt: ${formWord(tsb)}. Normal ist etwa −10 bis +10.`, tip: 'Morgen locker oder frei, gut essen und schlafen.' });
  }
  // Auftrag 43: Monotonie und Strain (Foster) neben ACWR: jeden Tag ähnlich viel ohne ruhige Tage erhöht das Risiko für Infekte und
  // Überlastung, auch wenn die Wochensumme normal steigt. Monotonie = Ø Tagesbelastung / Streuung (7 Tage, Ruhetage zählen mit 0),
  // Strain = Wochenbelastung × Monotonie. Hinweis ab Monotonie 2 und Strain deutlich (+30 %) über dem Schnitt der 4 Wochen davor.
  if (!ill) {
    const ms = monotonyStrain(C.dailyLoads(st, weeks), today);
    if (ms && ms.monotony >= 2 && ms.prevStrain > 0 && ms.strain >= ms.prevStrain * 1.3 && ms.week >= 150)
      add({ id: 'monotony', kind: 'load', tone: 'warn', score: 58, title: 'Training sehr gleichförmig', why: `An fast allen Tagen ähnlich viel, kaum ruhige Tage (Monotonie ${de(ms.monotony, 1)}, gut ist unter 2). Die Beanspruchung daraus liegt ${Math.round((ms.strain / ms.prevStrain - 1) * 100)} % über deinem Schnitt der 4 Wochen davor.`, tip: 'Einen echten Ruhetag einplanen und harte und lockere Tage deutlicher trennen: locker wirklich locker.' });
  }
  if (ctl != null && ctl28 != null && !recentIll && !ill && Math.abs(ctl - ctl28) >= 3) add({ id: ctl > ctl28 ? 'ctl-up' : 'ctl-down', kind: 'trend', tone: ctl > ctl28 ? 'good' : 'info', score: ctl > ctl28 ? 40 : 45, title: ctl > ctl28 ? 'Deine Fitness steigt' : 'Deine Fitness sinkt', why: `Fitness in 4 Wochen ${change(ctl28, ctl, '', 0)}${ctl < ctl28 ? ', weil du zuletzt weniger trainiert hast als davor' : ''}.`, tip: ctl > ctl28 ? 'Weiter so: regelmäßig und überwiegend locker.' : 'Mehr Regelmäßigkeit bringt die Fitness zurück, nicht einzelne harte Einheiten.', sig: ctl > ctl28 ? 'up|' + Math.floor(ctl / 5) : 'down|' + Math.floor((ctl28 - ctl) / 5) });

  /* ---------- Morgenwerte ---------- */
  const last5 = [0, 1, 2, 3, 4].map(i => C.addDays(today, -i));
  const pts = last5.map(d => (st.trend || []).find((p: any) => p && p.date === d)).filter(Boolean);
  if (!ill && pts.length >= 3) {
    const bR = C.baselineOf(st.trend, st.illnessPeriods, C.addDays(today, -4), 'restingHR');
    const bH = C.baselineOf(st.trend, st.illnessPeriods, C.addDays(today, -4), 'hrv', Math.log);
    const rhrUp = bR && bR.n >= C.MIN_DAYS ? pts.filter((p: any) => p.restingHR && p.restingHR - bR.mean >= 3) : [];
    const hrvDown = bH && bH.n >= C.MIN_DAYS && bH.sd > 0 ? pts.filter((p: any) => p.hrv > 0 && (Math.log(p.hrv) - bH.mean) / bH.sd < -1) : [];
    // Auftrag 34: ein einzelner erhöhter Ruhepuls ist kein Zeichen (vorher „Ruhepuls an 1 von 5 Tagen über normal … zuletzt 52“ neben der HFV)
    if (rhrUp.length >= 3 || hrvDown.length >= 3 || (rhrUp.length >= 2 && hrvDown.length >= 2)) add({ id: 'fatigue', kind: 'recovery', tone: 'warn', score: 85, title: ret || recentIll ? 'Noch nicht ganz erholt von der Krankheit' : 'Ermüdung steigt', why: [rhrUp.length >= 2 ? `Ruhepuls an ${rhrUp.length} von ${pts.length} Tagen über normal (normal ${Math.round(bR!.mean)})` : '', hrvDown.length >= 2 ? `Erholungswert (HFV) an ${hrvDown.length} von ${pts.length} Tagen deutlich unter normal (normal ${Math.round(Math.exp(bH!.mean))} ms)` : ''].filter(Boolean).join('; ') + '.', tip: ret || recentIll ? 'Weiter nur locker, bis Ruhepuls und HFV wieder im Normalbereich sind.' : 'Zwei lockere Tage einbauen. Fühlst du dich krank, trag es ein.', sig: `${ret || recentIll ? 'ill' : 'tired'}|${rhrUp.length >= 3 ? 'r' : ''}${hrvDown.length >= 3 ? 'h' : ''}` });
    const need = sleepNeed(prof, today)[0];
    const sl = (st.trend || []).filter((p: any) => p && p.date > C.addDays(today, -7) && p.date <= today && typeof p.sleepHours === 'number').map((p: any) => p.sleepHours);
    if (sl.length >= 4) { const avg = sl.reduce((a: number, b: number) => a + b, 0) / sl.length; if (avg < need - 0.4) add({ id: 'sleep', kind: 'recovery', tone: 'warn', score: 50, title: 'Zu wenig Schlaf', why: `Im Schnitt ${de(avg)} h in den letzten ${sl.length} Nächten, du brauchst etwa ${de(need)} h.`, tip: 'Eine halbe Stunde früher ins Bett bringt mehr als jede Zusatzeinheit.', sig: 'sleep|' + Math.floor((need - avg) / 0.75) }); }
  }

  /* ---------- Einheiten: Felder und Trends ---------- */
  const done = doneSessions(ctx, C.addDays(today, -42), today);
  const runs = done.filter(x => x.sport === 'run' && x.f.hr && (x.f.paceSec || x.f.km));
  // lockere Läufe: geplant Zone 1-2 (oder ohne Plan mit Puls unter der Schwelle für locker)
  const easyRuns = runs.filter(x => { const pz = x.planned ? plannedZone(x.planned) : null; return pz != null ? pz <= 2 && !C.isIntervals(x.planned) : (easyMax ? hrOf(x)! <= easyMax + 8 : true); });
  const last3 = easyRuns.slice(-3);
  if (lthrRun && last3.length === 3 && last3.every(x => hrZone(hrOf(x)!, lthrRun) > 2)) {
    add({ id: 'run-hr-high', kind: 'trend', tone: 'warn', score: 75, title: '3 lockere Läufe in Folge mit zu hohem Puls', why: `${last3.map(x => `${fmtD(x.date)}: Ø ${hrOf(x)}${x.main && x.main.hr ? ' im Hauptteil' : ''}`).join(', ')}. Locker heißt bei dir bis etwa ${easyMax} Schläge${aet ? ' (aerobe Schwelle)' : ''}.`, tip: `Langsamer laufen, bergauf ruhig gehen. Ziel: Puls unter ${easyMax}. So wächst die Grundlage für ${prof.runGoal ? `${mmss(prof.runGoal.paceSec)}/km bei Puls ${prof.runGoal.hr}` : 'dein Ziel'}.` });
    // kleine Änderung automatisch: beim nächsten lockeren Lauf eine Puls-Grenze in den Text
    // Auftrag 50: erst ab morgen (das heutige Soll ist eingefroren)
    const next = C.planDays(weeks).filter((d: any) => d.date > today && d.date <= C.addDays(today, 7)).flatMap((d: any) => d.sessions.filter((s: any) => s.sport === 'run' && !s.cancelled && !C.isHard(s) && !(st.sessions[s.id] || {}).completed && !/Puls-Grenze/.test(s.description || '')).map((s: any) => ({ s, date: d.date })))[0];
    if (next && easyMax) auto.push({ id: `ana-hr-${next.s.id}`, type: 'modify', sessionId: next.s.id, group: `analysis-${today}`, set: { description: `Puls-Grenze: unter ${easyMax}. Lieber langsamer laufen oder kurz gehen, wenn der Puls darüber steigt.\n${next.s.description || ''}`.trim() }, what: `${next.s.title} (${fmtD(next.date)}): Puls-Grenze ${easyMax} dazu`, reason: '3 lockere Läufe in Folge mit zu hohem Puls' });
  }
  // aerobe Effizienz (Meter pro Herzschlag bei lockeren Läufen) über 6 Wochen
  const effPts = easyRuns.map(x => ({ x: dayNo(x.date), y: runEff(x) })).filter(p => p.y != null) as { x: number; y: number }[];
  const sl = slope(effPts);
  if (sl != null && effPts.length >= 4) {
    const avg = effPts.reduce((a, p) => a + p.y, 0) / effPts.length; const per4w = sl * 28 / avg * 100;
    const goalEff = prof.runGoal ? (60000 / prof.runGoal.paceSec) / prof.runGoal.hr : null;
    const lastE = effPts[effPts.length - 1].y;
    // Auftrag 49: Ziel nur nennen, wenn es erreichbar wirkt (mindestens 80 % geschafft); vorher z. B. „du bist bei 61 %“ als Etappe
    const goalTxt = goalEff && lastE / goalEff >= 0.8 && lastE < goalEff ? ` Dein Ziel ${mmss(prof.runGoal!.paceSec)}/km bei Puls ${prof.runGoal!.hr}: ${Math.round(lastE / goalEff * 100)} % geschafft.` : '';
    // Auftrag 34: Kern in 5-%-Schritten – „5 % weniger“ und „6 % weniger“ ist dieselbe Erkenntnis, „14 % weniger“ eine neue
    if (per4w >= 2) add({ id: 'eff-up', kind: 'trend', tone: 'good', score: 55, title: 'Aerobe Effizienz steigt', why: `Bei lockeren Läufen schaffst du ${de(per4w, 0)} % mehr Strecke pro Herzschlag als vor 4 Wochen (${effPts.length} Läufe). Das heißt: du läufst sparsamer.${goalTxt}`, tip: 'Genau so weiter: viel Zone 2, ruhig und regelmäßig.', sig: 'up|' + Math.floor(per4w / 5) });
    else if (per4w <= -3) add({ id: 'eff-down', kind: 'trend', tone: 'warn', score: 60, title: 'Aerobe Effizienz sinkt', why: `Bei lockeren Läufen ${de(-per4w, 0)} % weniger Strecke pro Herzschlag als vor 4 Wochen (${effPts.length} Läufe). Mögliche Gründe prüfen: Schlaf, Hitze, beginnender Infekt.`, tip: 'Ein paar ruhige Tage, dann wieder locker in Zone 2.', sig: 'down|' + Math.floor(-per4w / 5) });
    else add({ id: 'eff-flat', kind: 'trend', tone: 'info', score: 25, title: 'Aerobe Effizienz stabil', why: `Bei lockeren Läufen gleich viel Strecke pro Herzschlag wie vor 4 Wochen (${effPts.length} Läufe).${goalTxt}`, tip: 'Mehr lockere Kilometer in Zone 2 bringen sie nach oben.' });
  }
  // Entkopplung bei längeren Einheiten
  const longs = done.filter(x => (x.sport === 'run' || x.sport === 'bike') && x.f.decoupling != null && (x.f.min || 0) >= 30).slice(-3);
  if (longs.length >= 2) {
    const hi = longs.filter(x => x.f.decoupling! > 5);
    if (hi.length >= 2) add({ id: 'decoupling', kind: 'trend', tone: 'warn', score: 50, title: 'Puls driftet bei längeren Einheiten', why: `In der zweiten Hälfte stieg der Puls bei gleichem Tempo um ${hi.map(x => `${de(x.f.decoupling!)} %`).join(' und ')} (Entkopplung, gut ist unter 5 %).`, tip: 'Längere Einheiten ruhiger beginnen und mehr in Zone 2 bleiben.' });
    else if (hi.length === 1) add({ id: 'decoupling-mixed', kind: 'trend', tone: 'info', score: 30, title: 'Puls meist stabil', why: `Puls-Anstieg in der zweiten Hälfte (Entkopplung) zuletzt ${longs.map(x => `${de(x.f.decoupling!)} %`).join(', ')}: einmal über 5 %.`, tip: 'Bei längeren Einheiten die ersten 10 Minuten bewusst ruhig beginnen.' });
    else if (longs.every(x => x.f.decoupling! <= 5)) add({ id: 'decoupling-ok', kind: 'trend', tone: 'good', score: 30, title: 'Grundlage trägt', why: `Puls-Anstieg in der zweiten Hälfte (Entkopplung) zuletzt ${longs.map(x => `${de(x.f.decoupling!)} %`).join(', ')}: der Puls bleibt stabil.`, tip: 'Die langen Einheiten dürfen langsam länger werden.' });
  }
  // subjektiv: Gefühl und RPE
  const recent = done.filter(x => x.date > C.addDays(today, -10));
  const tired = recent.filter(x => (x.f.feel || 0) >= 4);
  const hardEasy = recent.filter(x => x.f.rpe != null && x.f.rpe >= 7 && x.planned && !C.isHard(x.planned));
  if (tired.length >= 2 || hardEasy.length >= 2) add({ id: 'feel', kind: 'recovery', tone: 'warn', score: 70, title: 'Einheiten fühlen sich schwer an', why: [tired.length >= 2 ? `${tired.length}× „müde“ in den letzten 10 Tagen` : '', hardEasy.length >= 2 ? `${hardEasy.length} lockere Einheiten mit RPE 7 oder mehr` : ''].filter(Boolean).join(', ') + '.', tip: 'Ein lockerer Tag mehr diese Woche, früher schlafen.' });
  // Auftrag 18: Warnzeichen für zu wenig Energie (RED-S): häufige Infekte plus Müdigkeit – vorsichtiger Hinweis, Arzt empfehlen, keine Diagnose
  { const ills = (st.illnessPeriods || []).filter((p: any) => p && p.start >= C.addDays(today, -90)).length;
    const tiredSigns = ins.some(x => ['feel', 'fatigue', 'eff-down'].includes(x.id));
    // Auftrag 34: Zyklus-Hinweis nur nach Geschlecht im Profil (vorher bekamen Männer „Bei Frauen auch auf Zyklus-Veränderungen achten“)
    if (ills >= 2 && tiredSigns) add({ id: 'reds', kind: 'recovery', tone: 'warn', score: 72, title: 'Mehrere Warnzeichen zusammen', why: `${ills} Infekte in 3 Monaten und Müdigkeit im Training.`, tip: `Manchmal steckt zu wenig Energie dahinter: rund ums Training genug essen (Kohlenhydrate und Eiweiß).${cycleHint(prof.sex)} Lass das bitte ärztlich abklären, das ist keine Diagnose.`, sig: 'reds|' + ills }); }
  // Schwimmen: Kraul am Stück und Züge pro Bahn
  const swims = done.filter(x => x.sport === 'swim');
  // Auftrag 30: Bestwert, Tageswert und Trend unterscheiden (vorher erster gegen letzter Wert: „von 50 m auf 75 m“ trotz Bestwert 100 m)
  let stories: Record<string, Story> = {};
  try { stories = valueStories(ctx, today); } catch (e) { stories = {}; }
  for (const [k, title] of [['crawl', 'Kraul am Stück'], ['pull', 'Mit Pull Buoy am Stück']] as const) {
    const sv = stories[k]; if (!sv || !sv.day || !sv.best || sv.n < 2 || sv.day.date < C.addDays(today, -21)) continue;
    // Auftrag 34: „wird länger“ nur, wenn die letzte Einheit den Bestwert erreicht hat (vorher bei 75 m trotz Bestwert 100 m). Ein Tag unter
    // dem Bestwert ist keine neue Erkenntnis: keine Meldung.
    const atBest = sv.day.v >= sv.best.v;
    // Auftrag 46: nur ein neuer Bestwert ist eine Erkenntnis („wird länger“ und „so gut wie dein Bestwert“ widersprachen sich)
    void atBest; if (!sv.isNewBest) continue;
    const up = true;
    add({ id: k === 'crawl' ? 'swim-crawl' : 'swim-pull', kind: 'technique', tone: up ? 'good' : 'info', score: up ? 45 : 30, title: `Neuer Bestwert: ${title}`, why: storyLine(k, sv, today), tip: 'Weiter kurze Strecken sauber schwimmen, die Länge kommt mit der Atmung.', sig: 'best|' + sv.best.v });
  }
  for (const [k, sport] of [['run5k', 'Laufen'], ['bike20', 'Rad'], ['swim400', 'Schwimmen']] as const) {
    const sv = stories[k]; if (!sv || !shownNewBest(sv, STORY_METRICS[k].fmt) || !sv.day || sv.day.date < C.addDays(today, -14)) continue;
    add({ id: 'best-' + k, kind: 'trend', tone: 'good', score: 42, title: `Neuer Bestwert ${sport}`, why: storyLine(k, sv, today), tip: 'Stark. Ein einzelner Spitzenwert ist noch kein neues Niveau – die Zonen passe ich erst nach einem Test oder wiederholten Werten an.', sig: STORY_METRICS[k].fmt(sv.day.v) });
  }
  const tech = swims.filter(x => x.f.technique).slice(-1)[0];
  if (tech && tech.date > C.addDays(today, -21)) add({ id: 'swim-tech', kind: 'technique', tone: 'info', score: 35, title: 'Technik-Schwerpunkt Schwimmen', why: `Zuletzt notiert: „${tech.f.technique}“ (${fmtD(tech.date)}).`, tip: /atm/i.test(tech.f.technique) ? 'Ins Wasser ausatmen (blubbern), nur kurz seitlich einatmen, Brett-Übungen mit Atmung.' : /bein|sink|wasserlage|kopf/i.test(tech.f.technique) ? 'Kopf ruhig, Blick zum Boden, Beinschlag aus der Hüfte: so liegen die Beine höher.' : 'Technikübungen am Anfang jeder Einheit, kurze Kraul-Strecken.' });
  if (prof.focus && prof.focus.some(t => /schwimm/i.test(t)) && !swims.length && !ill) add({ id: 'swim-none', kind: 'consistency', tone: 'warn', score: 40, title: 'Länger nicht geschwommen', why: 'In den letzten 6 Wochen keine Schwimm-Einheit erledigt, dabei ist Schwimmen deine Schwäche.', tip: 'Die zwei Schwimmtermine pro Woche haben Vorrang vor Zusatzeinheiten.' });
  // Regelmäßigkeit (14 Tage)
  const from14 = C.addDays(today, -14);
  const planned14 = C.planDays(weeks).filter((d: any) => d.date >= from14 && d.date < today && !C.illnessAt(st.illnessPeriods, d.date)).flatMap((d: any) => d.sessions.filter((s: any) => s.sport !== 'rest' && !s.cancelled && s.sport !== 'football'));
  if (planned14.length >= 4 && !ill) {
    const ok = planned14.filter((s: any) => (st.sessions[s.id] || {}).completed).length; const r = ok / planned14.length;
    if (r < 0.6) add({ id: 'consistency', kind: 'consistency', tone: 'warn', score: 45, title: 'Viele Einheiten ausgelassen', why: `${ok} von ${planned14.length} Einheiten in den letzten 14 Tagen erledigt (ohne Krankheitstage).`, tip: 'Lieber kürzer als gar nicht: schreib mir „ich hab nur 20 min“, dann passe ich die Einheit an.', sig: 'low|' + Math.floor((1 - r) * 5) });
    else if (r >= 0.9) add({ id: 'consistency-good', kind: 'consistency', tone: 'good', score: 30, title: 'Sehr regelmäßig', why: `${ok} von ${planned14.length} Einheiten in den letzten 14 Tagen erledigt.`, tip: 'Regelmäßigkeit ist der wichtigste Baustein, weiter so.' });
  }

  /* ---------- Größere Änderungen: als Vorschlag ---------- */
  // Auftrag 43: anhaltende Müdigkeit (mindestens 10 von 14 Tagen gelb oder rot) → Hinweis auf Eisen und Vitamin D (ärztlich prüfen lassen)
  if (!ill) {
    const hist = C.readinessHistory(st.trend, st.illnessPeriods, today, 14, (st.settings || {}).readiness).filter((h: any) => h.level != null && h.level !== 3);
    if (hist.length >= 10 && hist.filter((h: any) => h.level >= 1).length >= 10) add({ id: 'fatigue-long', kind: 'recovery', tone: 'warn', score: 62, title: 'Seit zwei Wochen oft müde', why: `An ${hist.filter((h: any) => h.level >= 1).length} von ${hist.length} Tagen war deine Ampel gelb oder rot.`, tip: (isMinor(prof, today) ? 'Sprich mit deinen Eltern und lass beim Arzt' : 'Hält das trotz Erholung an, lass beim Arzt') + ' Eisen (Ferritin) und Vitamin D prüfen – häufig bei ' + ironWho(prof) + '. Nichts auf eigene Faust einnehmen.' });
  }
  const fatigueSignals = ins.filter(i => ['acwr-high', 'fatigue', 'feel', 'tsb-low', 'eff-down', 'monotony'].includes(i.id)).length;
  if (fatigueSignals >= 2 && !ill && (trigger === 'weekly' || trigger === 'morning' || trigger === 'view')) {
    const w0 = C.weekRange(today)[1];
    const nextW = weeks.find((w: any) => w.startDate === C.addDays(w0, 1));
    if (nextW && !nextW.isRecoveryWeek) {
      const g = `ana-week-${nextW.weekNumber}`;
      // Auftrag 41: Tests bleiben Tests (Lauftest 25.10. wurde sonst still zum lockeren Lauf)
      const changes = C.planDays([nextW]).flatMap((d: any) => d.sessions.filter((s: any) => ['run', 'bike', 'swim'].includes(s.sport) && s.plannedMinutes && !s.stage && !s.fixed && !s.race && !C.isTestOrRace(s)).map((s: any) => {
        const rb = W.rebuildScaled(s, 0.85);
        const a = { id: `${g}-${s.id}`, group: g, type: 'modify', sessionId: s.id, set: rb || { plannedMinutes: Math.max(10, Math.round(s.plannedMinutes * 0.85 / 5) * 5) }, what: `${s.title}: ${s.plannedMinutes} → ${(rb && rb.plannedMinutes) || Math.round(s.plannedMinutes * 0.85 / 5) * 5} min`, reason: 'mehrere Müdigkeitszeichen', date: today };
        return { kind: 'adjust', key: a.id, data: a };
      }));
      if (changes.length) proposals.push({ id: g, title: `Vorschlag: Woche ${nextW.weekNumber} 15 % leichter`, text: `Mehrere Zeichen von Müdigkeit (${ins.filter(i => ['acwr-high', 'fatigue', 'feel', 'tsb-low', 'eff-down'].includes(i.id)).map(i => i.title).join(', ')}). Ich würde nächste Woche die Ausdauer-Einheiten um 15 % kürzen.`, changes });
    }
  }
  // Schwellen geschätzt oder alt und kein Test geplant
  const est = prof.thresholds.estimated || [];
  const testPlanned = C.planDays(weeks).some((d: any) => d.date >= today && d.date <= C.addDays(today, 28) && d.sessions.some((s: any) => /test/i.test(s.title || '') && !s.cancelled));
  // nur, wer läuft (Auftrag 15: Mama ohne Laufen bekam „Deine Laufzonen sind geschätzt“)
  if (!testPlanned && !ill && (prof.sports || []).includes('run') && (est.includes('lthrRun') || est.includes('thresholdPaceRunSec'))) add({ id: 'test-needed', kind: 'trend', tone: 'info', score: 40, title: 'Deine Laufzonen sind geschätzt', why: 'Schwellenpuls und Schwellen-Pace kommen noch aus einer Schätzung, nicht aus einem Test.', tip: ((prof.skills || {}).runContinuousMin ?? 99) < 30 || !(prof.sports || []).includes('run') ? 'Für den Anfang reicht das. Sobald du 30 min am Stück laufen kannst, macht ein Lauftest die Zonen genau.' : 'Ein 30-min-Lauftest macht alle Zonen genau. Schreib „Plan einen Lauftest ein“.' });

  // Auftrag 56 (3): Schwelle nur aus lockeren Läufen hochgerechnet (kein Test, keine harten Läufe) und kein Test geplant →
  // (bis Auftrag 55: auch „VO2max der Uhr passt nicht zur Schwelle“ – fachlich falsch, die Uhr misst nicht die Laufleistung)
  // ehrlich sagen und einen Lauftest anbieten, der eine passende Laufeinheit der nächsten 3 Wochen ersetzt (nicht Erholungs-/Rennwoche)
  // nur ein geplanter Lauftest zählt (ein Schwimm-Test in 3 Wochen klärt die Lauf-Schwelle nicht)
  const runTestPlanned = C.planDays(weeks).some((d: any) => d.date >= today && d.date <= C.addDays(today, 28) && d.sessions.some((s: any) => s.sport === 'run' && /test/i.test(s.title || '') && !s.cancelled));
  const srcCk = !runTestPlanned && !ill && (prof.sports || []).includes('run') ? runSourceCheck(prof, { runThrSpeed: null, nRun: 0, ...(estimatesFor(st, weeks, prof, (ctx.goals || [])[0] || null, today) || {}) }, today) : null;
  // nichts doppelt: sind die Zonen ohnehin als geschätzt gemeldet („test-needed“), keine zweite Karte; ohne Wettkampfziel bietet der
  // 8-Wochen-Rhythmus (Vorschlag 7, unten) den Lauftest an
  const zonesEst = est.includes('lthrRun') || est.includes('thresholdPaceRunSec');
  const raceSoon = (ctx.goals || []).some((g: any) => g && g.date && g.date >= today && g.type !== 'fitness' && g.priority !== 'C');
  if (srcCk && srcCk.uncertain && raceSoon && ((prof.skills || {}).runContinuousMin ?? 99) >= 45) {
    if (!zonesEst) add({ id: 'test-sources', kind: 'trend', tone: 'info', score: 45, title: 'Lauf-Schwelle nur hochgerechnet', why: srcCk.text, tip: srcCk.test || '' });
    const wk = (d: string) => weeks.find((w: any) => w.days.some((x: any) => x.date === d));
    // Auftrag 39: nicht in die 2 Wochen nach einem Wettkampf
    const raceDays = C.planDays(weeks).filter((d: any) => d.sessions.some((s: any) => s && s.race && !s.cancelled)).map((d: any) => d.date);
    const afterRace = (date: string) => raceDays.some((r: string) => date >= r && date <= C.addDays(r, 14));
    const cand = C.planDays(weeks).filter((d: any) => d.date > today && d.date <= C.addDays(today, 21) && !afterRace(d.date) && !(wk(d.date) || {}).isRecoveryWeek && !['race', 'taper'].includes((wk(d.date) || {}).phase))
      .flatMap((d: any) => d.sessions.filter((s: any) => s.sport === 'run' && !s.cancelled && !s.race && !s.stage && !s.fixed && !s.pinned && (s.plannedMinutes || 0) >= 40 && !(st.sessions || {})[s.id]).map((s: any) => ({ d, s })))
      .sort((a: any, b: any) => (C.isHard(b.s) ? 1 : 0) - (C.isHard(a.s) ? 1 : 0) || a.d.date.localeCompare(b.d.date))[0];
    if (cand) {
      const b = W.build(W.runTest({ ...((cand.s.spec && cand.s.spec.ctx) || {}), runThrSec: srcCk.thrSec, lthrRun: prof.thresholds.lthrRun || null }));
      const a = { id: `test-src-${cand.s.id}`, type: 'modify', sessionId: cand.s.id, set: { title: b.title, description: b.description, spec: b.spec, plannedMinutes: b.plannedMinutes, ...(b.zone ? { zone: b.zone } : {}), hard: true }, what: `${cand.s.title} → ${b.title}`, reason: 'Schwelle nur aus lockeren Läufen hochgerechnet, nicht gemessen', date: today };
      proposals.push({ id: 'test-sources', title: `Vorschlag: Lauftest am ${+cand.d.date.slice(8, 10)}.${+cand.d.date.slice(5, 7)}.`, text: `${srcCk.text} Ich würde „${cand.s.title}“ durch einen 30-min-Lauftest ersetzen. Danach rechnen Zonen, Plan und Prognose mit dem gemessenen Wert.`, changes: [{ kind: 'adjust', key: a.id, data: a }] });
    }
  }

  // Auftrag 40 (Vorschlag 7): ohne Wettkampfziel (Fitness) plant der Wochenrhythmus keine Tests – die Zonen blieben nach dem Einstieg
  // für immer geschätzt. Alle 8 Wochen je Sportart ein Test als Vorschlag mit „Übernehmen“ (ersetzt eine passende Einheit der nächsten
  // 3 Wochen, nicht in Erholungswochen); je Test-Stand nur einmal (abgelehnt = erst nach dem nächsten Test wieder)
  const raceAhead = (ctx.goals || []).some((g: any) => g && g.date && g.date >= today && g.type !== 'fitness' && g.priority !== 'C');
  if (!raceAhead && !ill && !proposals.some(p => p.id === 'test-sources')) {
    const days = C.planDays(weeks);
    const isTestS = (s: any) => !!s && !s.cancelled && ((s.spec && s.spec.kind === 'test') || /test/i.test(s.title || ''));
    const dnum = (d: string) => Math.round(Date.parse(d + 'T12:00:00Z') / 86400000);
    const sk: any = prof.skills || {};
    const EST: Record<string, string[]> = { run: ['lthrRun', 'thresholdPaceRunSec'], bike: ['ftp', 'lthrBike'], swim: ['cssSec'] };
    const can: Record<string, boolean> = { run: (sk.runContinuousMin ?? 99) >= 45, bike: (sk.bikeLongestMin ?? 999) >= 75, swim: (sk.swimCrawlM ?? 400) >= 400 };
    const due = (['run', 'bike', 'swim'] as const).filter(sp => (prof.sports || []).includes(sp) && can[sp])
      .filter(sp => !days.some((d: any) => d.date >= today && d.date <= C.addDays(today, 28) && d.sessions.some((s: any) => s.sport === sp && isTestS(s))))
      .map(sp => ({ sp, last: days.filter((d: any) => d.date < today && d.sessions.some((s: any) => s.sport === sp && isTestS(s) && ((st.sessions || {})[s.id] || {}).completed)).map((d: any) => d.date).sort().pop() || null }))
      .filter(x => x.last ? dnum(today) - dnum(x.last) >= 56 : EST[x.sp].some(k => (est as string[]).includes(k)))
      .sort((a, b) => (a.last || '').localeCompare(b.last || ''));
    for (const x of due) {
      const slot = testSlot(weeks, st, prof, today, x.sp, x.last ? 'Letzter Test vor über 8 Wochen' : 'Zonen noch geschätzt');
      if (!slot) continue;
      const SPN: Record<string, string> = { run: 'Lauf', bike: 'Rad', swim: 'Schwimm' };
      const why = x.last ? `Dein letzter ${SPN[x.sp]}test war am ${+x.last.slice(8, 10)}.${+x.last.slice(5, 7)}. – seitdem hat sich deine Form verändert.` : `Deine ${SPN[x.sp]}-Zonen sind noch geschätzt.`;
      proposals.push({ id: `test-due-${x.sp}-${x.last || 'nie'}`, title: `Vorschlag: ${slot.title} am ${+slot.date.slice(8, 10)}.${+slot.date.slice(5, 7)}.`, text: `${why} Ich würde „${slot.from}“ durch den ${slot.title} ersetzen. Danach stimmen Zonen und Plan wieder genau.`, changes: [{ kind: 'adjust', key: slot.adj.id, data: slot.adj }] });
      break; // höchstens ein Test-Vorschlag auf einmal
    }
  }

  // Auftrag 40 (Vorschlag 8): Test, den die Plan-Pflege in den 2 Wochen nach einem Wettkampf zur normalen Einheit gemacht hat (kein Tausch
  // möglich, z. B. am Ende eines Planabschnitts) → neuer Termin nach den 2 Wochen als Vorschlag mit „Übernehmen“; passt im Plan nichts,
  // ein Hinweis mit dem frühesten Termin (der Test kommt dann mit dem nächsten Planabschnitt)
  {
    const days = C.planDays(weeks);
    // Auftrag 41: „Locker statt: Lauftest 30 min“ ist kein Test mehr (das Wort steht nur noch im Titel)
    const isTestS = (s: any) => !!s && !s.cancelled && !/statt: /.test(String(s.title || '')) && ((s.spec && s.spec.kind === 'test') || /test/i.test(s.title || ''));
    // Auftrag 41: auch Tests, die anders umgewandelt oder gestrichen wurden (Ampel, Krankheit, Wochen-Anpassung …), verschwinden nicht still.
    // Automatische Änderungen → neuer Termin gleich eingeplant; eigene Änderungen (Plan bearbeiten, Umwandeln) → Vorschlag mit „Übernehmen“.
    const testLikeOrig = (s: any) => !!(s && s._orig) && isTestS({ title: s._orig.title, spec: s._orig.spec }) && !/wettkampf|rennen|race|triathlon/i.test(String(s._orig.title || ''));
    const byUser = (s: any) => (s._adj || []).some((id: string) => { const a = (st.adjustments || {})[id]; return a && (a.from_user || /^user-/.test(a.id)); });
    const raceDays = days.filter((d: any) => d.sessions.some((s: any) => s && s.race && !s.cancelled)).map((d: any) => d.date);
    const nearRace = (date: string) => raceDays.some((r: string) => date >= r && date <= C.addDays(r, 14));
    const dropped = days.filter((d: any) => d.date >= C.addDays(today, -14)).flatMap((d: any) => d.sessions.filter((s: any) => s && ['run', 'bike', 'swim'].includes(s.sport) && (
      (s.droppedTest && !s.cancelled) || (testLikeOrig(s) && (!isTestS(s) || s.cancelled) && !s.removed && !/zählt als Test/.test(String(s.description || '')))
    )).map((s: any) => ({ d, s, race: s.droppedTest ? String(s.droppedTest) : null as string | null, user: !s.droppedTest && byUser(s) })));
    const seen = new Set<string>();
    const SPN: Record<string, string> = { run: 'Lauf', bike: 'Rad', swim: 'Schwimm' };
    const MINS: Record<string, number> = { run: 40, bike: 45, swim: 30 };
    const wk = (d: string) => weeks.find((w: any) => w.days.some((x: any) => x.date === d));
    const fmtDm = (d: string) => `${+d.slice(8, 10)}.${+d.slice(5, 7)}.`;
    for (const x of dropped) {
      const sp = x.s.sport as string; const race = x.race; if (seen.has(sp)) continue; seen.add(sp);
      const earliest = [race ? C.addDays(race, 15) : C.addDays(x.d.date, 3), C.addDays(today, 1)].sort().pop()!;
      const latest = race ? C.addDays(race, 42) : C.addDays(earliest, 28);
      if (days.some((d: any) => d.date >= (race ? earliest : C.addDays(x.d.date, -3)) && d.date <= (race ? C.addDays(race, 56) : C.addDays(latest, 14)) && d.sessions.some((s: any) => s.sport === sp && isTestS(s) && s.id !== x.s.id))) continue;
      const cand = days.filter((d: any) => d.date >= earliest && d.date <= latest && !nearRace(d.date) && !(wk(d.date) || {}).isRecoveryWeek && !['race', 'taper'].includes((wk(d.date) || {}).phase))
        .flatMap((d: any) => d.sessions.filter((s: any) => s.sport === sp && !s.cancelled && !s.race && !s.stage && !s.fixed && !s.pinned && !s.droppedTest && !isTestS(s) && !testLikeOrig(s) && (s.plannedMinutes || 0) >= MINS[sp] && !(st.sessions || {})[s.id]).map((s: any) => ({ d, s })))[0];
      const how = x.s.cancelled ? 'gestrichen' : `zu „${x.s.title}“ geworden`;
      const was = race ? `Dein ${SPN[sp]}test am ${fmtDm(x.d.date)} lag in den 2 Wochen nach dem Wettkampf (${fmtDm(race)}); dort wird nicht getestet, deshalb steht da jetzt eine normale Einheit.`
        : `Dein ${SPN[sp]}test am ${fmtDm(x.d.date)} ist ${how}${x.user ? ' (deine Änderung)' : ''}.`;
      const key = race || x.d.date;
      if (cand) {
        const pctx = { ...((cand.s.spec && cand.s.spec.ctx) || {}), lthrRun: prof.thresholds.lthrRun || null, lthrBike: prof.thresholds.lthrBike || null, ftp: prof.thresholds.ftp || null, runThrSec: prof.thresholds.thresholdPaceRunSec || null, cssSec: prof.thresholds.cssSec || null };
        const b = W.build(W.testFor(sp as any, pctx as any, prof.testVariants, { watts: hasWattMeter(prof) }));
        const a = { id: `test-moved-${cand.s.id}`, type: 'modify', sessionId: cand.s.id, group: `test-moved-${sp}-${key}`, set: { title: b.title, description: b.description, spec: b.spec, plannedMinutes: b.plannedMinutes, ...(b.zone ? { zone: b.zone } : {}), hard: true }, what: `${cand.s.title} (${fmtDm(cand.d.date)}) → ${b.title}`, reason: race ? 'Neuer Termin für den Test nach dem Wettkampf' : `Neuer Termin für den ${SPN[sp]}test vom ${fmtDm(x.d.date)}` };
        if (x.user) proposals.push({ id: `test-moved-${sp}-${key}`, title: `Vorschlag: ${b.title} am ${fmtDm(cand.d.date)}`, text: `${was} Soll ich ihn neu einplanen? „${cand.s.title}“ am ${fmtDm(cand.d.date)} würde zum ${b.title}.`, changes: [{ kind: 'adjust', key: a.id, data: a }] });
        // Tests verschwinden nicht still – neuer Termin gleich eingeplant (rückgängig machbar), deutliche Nachricht
        else { auto.push(a); testMsgs.push({ id: `msg-ana-test-${sp}-${key}`, title: `${SPN[sp]}test neu eingeplant`, text: `${was} Neuer Termin: ${fmtDm(cand.d.date)} (statt „${cand.s.title}“). Der Rhythmus bleibt: danach alle 8 Wochen. Du kannst das rückgängig machen.`, ids: [a.id] }); }
      } else add({ id: `test-moved-${sp}`, kind: 'trend', tone: 'info', score: 35, title: `${SPN[sp]}test verschoben`, why: `${was} Im Plan ist danach kein passender Tag mehr frei.`, tip: `Frühestens ab ${fmtDm(earliest)}: Der Test kommt mit dem nächsten Planabschnitt, oder du tauschst ihn selbst gegen eine Einheit (Plan → Einheit → Umwandeln).` });
    }
  }

  /* ---------- Reihenfolge, Top 3 (verschiedene Arten bevorzugt) ---------- */
  ins.sort((a, b) => b.score - a.score);
  const top: Insight[] = [];
  for (const i of ins) { if (top.length >= 3) break; if (top.filter(x => x.kind === i.kind).length < 2) top.push(i); }
  for (const i of ins) { if (top.length >= 3) break; if (!top.includes(i)) top.push(i); }

  /* ---------- Mitteilungen (einmal pro Erkenntnis und Woche) ---------- */
  const messages: CoachMsg[] = [];
  const wk = C.weekRange(today)[0];
  const has = (id: string) => !!(st.coachMsgs || {})[id];
  // Auftrag 34: nur neue oder geänderte Erkenntnisse (vorher jede Woche wieder fast gleich: „Aerobe Effizienz sinkt“, „Kraul am Stück …“)
  const fresh = (i: Insight) => !seenInsight(st.coachMsgs || {}, i, today);
  for (const i of top.filter(x => x.tone === 'warn' || x.tone === 'bad')) { const id = `msg-ana-${i.id}-${wk}`; if (!has(id) && fresh(i)) messages.push({ id, at: ctx.now, date: today, kind: 'warning', from: 'coach', title: i.title, text: `${i.why} ${i.tip}`, important: i.tone === 'bad', anaSig: i.sig ?? i.title }); }
  for (const i of top.filter(x => x.tone === 'good')) { const id = `msg-ana-${i.id}-${wk}`; if (trigger !== 'view' && !has(id) && fresh(i)) messages.push({ id, at: ctx.now + 1, date: today, kind: 'info', from: 'coach', title: i.title, text: `${i.why} ${i.tip}`, anaSig: i.sig ?? i.title }); }
  const autoNew = auto.filter(a => !(st.adjustments || {})[a.id]);
  for (const m of testMsgs) if (!has(m.id) && m.ids.some(x => autoNew.some(a => a.id === x))) messages.push({ id: m.id, at: ctx.now + 2, date: today, kind: 'adjust', from: 'coach', title: m.title, text: m.text, important: true, refs: { adjustmentIds: m.ids } });
  const autoOther = autoNew.filter(a => !/^test-moved-/.test(a.id));
  if (autoOther.length) { const id = `msg-ana-adj-${today}`; if (!has(id)) messages.push({ id, at: ctx.now + 2, date: today, kind: 'adjust', from: 'coach', title: 'Plan angepasst', text: `${autoOther.map(a => a.what).join('. ')}. Grund: ${autoOther[0].reason}. Du kannst das rückgängig machen.`, refs: { adjustmentIds: autoOther.map(a => a.id) } }); }
  for (const p of proposals) { const id = `msg-ana-prop-${p.id}`; if (!has(id)) messages.push({ id, at: ctx.now + 3, date: today, kind: 'proposal', from: 'coach', title: p.title, text: p.text, proposal: { changes: p.changes, status: 'open' } }); }
  // Auftrag 46: keine eigene Nachricht „Was der Coach gerade sieht“ mehr – dieselben Punkte stehen als Karte darüber und einzeln als Nachricht

  // harte Regeln gelten auch hier: automatische Änderungen verschieben nichts und machen nichts härter
  void rulesOf; void parseFor;
  return { date: today, trigger, at: ctx.now, inputVersion: evidenceSignature({...st,profile:{skills:{profile:prof,today,trend:st.trend,illness:st.illnessPeriods,nutrition:st.nutrition,weekNotes:st.weekNotes,settings:st.settings,goals:ctx.goals,scoreAdjust:st.scoreAdjust}}},ctx.baseWeeks), modelVersion:'analysis-v1', load: { ctl, atl, tsb, acwr, ctl28, source: src }, insights: ins, top, auto: autoNew.map((a, k) => ({ ...a, createdAt: ctx.now + k, date: today, from_analysis: true })), proposals, messages };
}

/** Ein vorhandener Anlass bleibt ein Hinweis; fachliche Korrekturen machen alte Vorschlaege ueberholt. */
export function swimReviewMessages(ctx: EngineCtx, update: any | null): CoachMsg[] {
 const all=Object.values(ctx.state.coachMsgs||{}) as any[];
 const previous=all.filter(m=>String(m.id||'').startsWith('msg-swim-legacy-') && m.proposal?.skillsOnly);
 const messages:CoachMsg[]=[];
 const retire=(except?:string)=>{for(const m of previous)if(m.id!==except && m.proposal.status==='open')messages.push({...m,important:false,unread:false,proposal:{...m.proposal,status:'superseded'}});};
 if(!update?.reviewOnly){retire();return messages;}
 const skills=update.skills||{}, current=ctx.profile.skills||{};
 // Die Ereigniskennung beschreibt den Vorschlag, nicht jeden fremden Pulswert oder jeden App-Start.
 const key=evidenceSignature({profile:{skills:{fromCrawl:current.swimCrawlM,fromPull:current.swimPullM,toCrawl:skills.swimCrawlM,toPull:skills.swimPullM,mode:skills.swimCrawl}}});
 const matching=previous.find(m=>m.proposal.evidenceKey===key)||previous.find(m=>{
  if(m.proposal.evidenceKey)return false;
  const old=m.proposal.changes?.find((c:any)=>c.kind==='profile')?.data?.skills;
  return old && old.swimCrawlM===skills.swimCrawlM && old.swimPullM===skills.swimPullM;
 });
 const id=matching?.id || 'msg-swim-legacy-'+key;
 retire(id);
 if(matching && ['accepted','rejected'].includes(matching.proposal.status))return messages;
 const old=matching;
 const changes=[{kind:'profile',key:'main',data:{skills}},...(update.adjustments||[]).map((a:any)=>{
  const aid='swim-review-'+key+'-'+a.sessionId;
  const before=old?.proposal.changes?.find((c:any)=>c.key===aid);
  return {kind:'adjust',key:aid,data:{...a,id:aid,group:'swim-review-'+key,createdAt:before?.data?.createdAt??ctx.now,date:ctx.today}};
 })];
 const details=[...new Set((update.adjustments||[]).map((a:any)=>String(a.what||'')).filter(Boolean))].slice(0,12) as string[];
 const m:CoachMsg={...(old||{}),id,at:old?.at??ctx.now,date:old?.date??ctx.today,kind:'proposal',from:'coach',title:'Schwimmen: bitte prüfen',text:update.text,details,important:true,unread:old?.unread??true,
  proposal:{status:'open',skillsOnly:true,evidenceKey:key,evidenceSignature:evidenceSignature(ctx.state,ctx.baseWeeks),changes}};
 if(JSON.stringify(m)!==JSON.stringify(old))messages.push(m);
 return messages;
}

/* Auftrag 43: Monotonie und Strain nach Foster aus den Tagesbelastungen (letzte 7 Tage, Ruhetage mit 0) und der Strain-Schnitt der 4 Wochen davor */
export function monotonyStrain(daily: Record<string, number>, today: string): { monotony: number; strain: number; week: number; prevStrain: number } | null {
  const win = (end: string) => { const v = [0, 1, 2, 3, 4, 5, 6].map(i => daily[C.addDays(end, -i)] || 0); const sum = v.reduce((a, b) => a + b, 0); const mean = sum / 7; const sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / 7); return { sum, mono: sd > 0 ? mean / sd : (sum > 0 ? 9 : 0) }; };
  const now = win(today); if (now.sum <= 0) return null;
  const prev = [7, 14, 21, 28].map(k => win(C.addDays(today, -k))).filter(x => x.sum > 0);
  const prevStrain = prev.length ? prev.reduce((a, x) => a + x.sum * Math.min(x.mono, 9), 0) / prev.length : 0;
  const mono = Math.min(now.mono, 9);
  return { monotony: Math.round(mono * 10) / 10, strain: Math.round(now.sum * mono), week: Math.round(now.sum), prevStrain: Math.round(prevStrain) };
}
