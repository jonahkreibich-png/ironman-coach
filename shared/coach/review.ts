import {effectiveCustomBuckets} from '../custom-state26';
import { localParts } from '../tz';
/* Trainings-Bewertung des kostenlosen Coachs (Auftrag 12): „Wie war mein Training heute?“, „Wie war mein Lauf?“, „Wie war meine Woche?“,
   „Wie war das Schwimmen gestern?“, „Vergleich mit letzter Woche“ – auch umgangssprachlich und mit Tippfehlern.
   Wertet erledigte Einheiten mit allen Feldern und Uhrdaten aus: Vorgabe (Dauer, Zone, Pace/Watt/km/h, Wiederholungen), ähnliche frühere
   Einheiten (gleiche Pace bei weniger Puls …), Zeit in Zonen, Entkopplung, Splits, Kadenz, Schwimm-Züge und Kraul am Stück, RPE und Gefühl,
   Morgenwerte und Schlaf. Antwort in 3 Teilen wie ein Trainer: Was gut war (mit Zahlen), Was besser geht (mit Grund), Was das für die
   nächsten Tage heißt. Kurz, ehrlich, nie nur Lob. Fehlen Daten, sagt der Coach, was fehlt, und bietet das Eintragen an. */
import { claimFacts, stripUnsupported, hrVsBase, HR_DELTA, HEAT_C } from './claims';
import * as C from '../core';
import * as W from '../workouts';
import type { EngineCtx } from './engine';
import { readinessFacts } from './engine';
import { fieldsOf } from '../fields';
import { valueStory, storyText, STORY_METRICS, shownNewBest } from '../valuestory';
import { storySeries } from './analysis';
import { actualMetrics, effectiveActivity, crawlOf, actualStrength, STRENGTH_AREA_LABEL, type StrengthArea, changedOf, actualSport, actualTitle, plannedLoadDropped, intervalsMode, changeZone, changeParts, placeLabel, omitLabel } from '../results';
import { HR_ZONES } from '../sports';
import { wattsTrusted, wattsShown, runWalkParts, RUNWALK_RE } from '../scores';
import { paceCtx } from '../plangen';
import { speedRange, kindOf, bikeSpeedsOf } from '../bikespeed';
import { de, mmss, dowName, joinDe } from './texts';
import { patternOf, intervalsOf, type Pattern } from '../activity/structure';
import { evaluateIntervals, plannedIntervals, evalToIntervalOut, ivDiffNotes, ivThresholds, type IvEval, type IvThresholds } from '../intervals';
import { mainPart, type MainPart } from '../sections';
import { doneSummary, doneSentence, type DoneSummary } from '../ablauf';
import { shortTitle } from '../texttidy';
import { duration } from '../i18n';
import { STROKES, strokePaces, type StrokeKey } from '../strokes';
/** Auftrag 57: Schlüsseleinheit ohne Intervalle gemacht (Messwerte zeigen nur lockeres Tempo). */
export function easyLine(sport: string, today: boolean): string {
  return `${today ? 'Heute' : 'Diesmal'} ohne Intervalle ${sport === 'run' ? 'gelaufen' : sport === 'bike' ? 'gefahren' : 'geschwommen'}: zählt als lockere Einheit. Die Intervalle kommen bei der nächsten harten Einheit.`;
}
/** Fehlende Angaben in einem einfachen Satz (Auftrag 57: statt „Es fehlen: tatsächlich trainierter Kraftbereich“). */
export function missingLine(missing: string[]): string {
  const m = [...new Set(missing)].slice(0, 4);
  return m.length ? `Trag noch ein: ${joinDe(m)}. Dann wird die Bewertung genauer.` : '';
}

export interface ReviewOpt { label: string; say: string; go?: string }
export interface Review { intent: 'review'; text: string; options: ReviewOpt[]; good: string[]; better: string[]; next: string[]; missing: string[]; items: number }

const SPORT: Record<string, string> = { run: 'Lauf', bike: 'Radfahrt', swim: 'Schwimmen', strength: 'Kraft', football: 'Teamsport' };
const fmtD = (d: string) => `${dowName(d).slice(0, 2)} ${d.slice(8)}.${d.slice(5, 7)}.`;
/* Auftrag 31: withWeeks rechnet den Plan mit Anpassungen einmal vor (nur lesen!). doneItems wird je Prüfung oft aufgerufen
   (je Einheit für den Puls-Vergleich) und hat ihn sonst jedes Mal neu aufgebaut und kopiert. */
const weeksOf = (ctx: EngineCtx): any[] => (ctx as any).__weeks || C.applyAdjustments(ctx.baseWeeks, ctx.state.adjustments || {});
export function withWeeks<T extends EngineCtx>(ctx: T): T { return (ctx as any).__weeks ? ctx : { ...ctx, __weeks: weeksOf(ctx) }; }
const num = (v: any): number | null => { if (v == null || v === '') return null; const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : null; };

/* ---------- Erledigte Einheiten finden ---------- */
export interface Done { key: string; date: string; sport: string; title: string; planned: any | null; st: any; act: any | null; custom: boolean; /** Auftrag 34: false = Watt ohne Messgerät (geschätzt) */ powerOk?: boolean; /** Auftrag 51: false = Watt-Messung „keine“, Watt nicht zeigen */ powerShown?: boolean; /** Auftrag 29: anders gemacht – die geplante Einheit und die Art der Änderung */ changedFrom?: any; change?: any;
  /** Auftrag 38: was laut Ablauf wirklich gemacht wurde (Titel, Änderungen gegenüber dem Plan) */ done?: DoneSummary | null;
  /** Auftrag 43: Minute des Tages (Ortszeit) zum Sortieren */ minute?: number }
export function doneItems(ctx: EngineCtx, from: string, to: string): Done[] {
  const out: Done[] = []; const usedActs = new Set<string>();
  const acts: Record<string, any> = ctx.state.activities || {};
  C.planDays(weeksOf(ctx)).filter((d: any) => d.date >= from && d.date <= to).forEach((d: any) => d.sessions.forEach((s: any) => {
    if (s.sport === 'rest' || s.cancelled) return;
    const st = (ctx.state.sessions || {})[s.id];
    if (!st || !st.completed) return;
    const act = st.activityId ? acts[st.activityId] || null : Object.values(acts).find((a: any) => a && !a.mergedInto && a.sessionId === s.id) || null;
    if (act) usedActs.add(act.id);
    // Auftrag 29: anders gemacht → bewertet wird das Gemachte (Sportart, Titel); die geplante Härte zählt dann nicht als Vorgabe
    const ch = changedOf(st);
    if (ch) { const dropped = plannedLoadDropped(st); out.push({ key: s.id, date: d.date, sport: actualSport(s, st), title: actualTitle(s, st, act), planned: dropped ? null : intervalsMode(st) !== 'planned' ? { ...s, spec: null, ...(ch.kind === 'harder' ? { zone: 'Zone ' + changeZone(st, s), hard: true } : {}) } : s, st, act, custom: false, changedFrom: s, change: ch }); return; }
    // Auftrag 38: der Ablauf sagt, was gemacht wurde (z. B. 3 × 10 statt 2 × 8 min) – Titel und Bewertung nennen das Gemachte
    let ds: DoneSummary | null = null;
    try { ds = ['run', 'bike', 'swim'].includes(s.sport) ? doneSummary(s, st, act, ivThr(ctx.profile), s.sport) : null; } catch (e) { ds = null; }
    out.push({ key: s.id, date: d.date, sport: s.sport, title: s.sport === 'strength' ? actualStrength(st, act).title : ds && ds.changed ? ds.title : s.title, planned: s, st, act, custom: false, done: ds });
  }));
  Object.entries(effectiveCustomBuckets(ctx.state) || {}).forEach(([d, l]: any) => (l || []).forEach((w: any) => {
    if (d < from || d > to || w.completed === false) return;
    const act = w.activityId ? acts[w.activityId] || null : null; if (act) usedActs.add(act.id);
    out.push({ key: w.id, date: d, sport: w.sport, title: w.sport === 'strength' ? actualStrength(w, act).title : w.title || SPORT[w.sport] || 'Einheit', planned: null, st: w, act, custom: true });
  }));
  C.recordedActivities(ctx.state).forEach((a: any) => {
    if (!a || a.mergedInto || usedActs.has(a.id) || a.date < from || a.date > to || a.sessionId) return;
    out.push({ key: a.id, date: a.date, sport: a.sport, title: a.sport === 'strength' ? actualStrength({}, a).title : a.name || SPORT[a.sport] || 'Einheit', planned: null, st: {}, act: a, custom: true });
  });
  out.forEach(d => { if (d.sport === 'bike') { d.powerOk = powerOkOf(ctx.profile, d); d.powerShown = powerShownOf(ctx.profile, d); } });
  // Auftrag 43: innerhalb eines Tages nach Uhrzeit (Start der Aufzeichnung, eingetragene Uhrzeit, sonst Zeitpunkt des Abhakens)
  out.forEach(d => { d.minute = doneMinute(d); });
  return out.sort((a, b) => a.date.localeCompare(b.date) || (a.minute! - b.minute!));
}
/* Minute des Tages (Ortszeit) einer erledigten Einheit; ohne Angabe Mittag */
export function doneMinute(d: Pick<Done, 'date' | 'st' | 'act'>): number {
  const at = (ms: number | null | undefined) => { if (!ms) return null; const p = localParts(ms); return p.date === d.date ? p.hour * 60 + p.minute : null; };
  const a = at(d.act && d.act.startMs); if (a != null) return a;
  const t = /^(\d{1,2}):(\d{2})$/.exec((d.st && d.st.time) || ''); if (t) return +t[1] * 60 + +t[2];
  return at(d.st && d.st.completedAt) ?? 12 * 60;
}
/* Auftrag 43: „Zuletzt“ im Heute-Tab: zuletzt gemachte Einheit jeder Art (Plan, Extra, Aufzeichnung) und wie viele am selben Tag noch */
export function lastDoneItem(ctx: EngineCtx, today: string, days = 60): (Done & { more: number; timeKnown: boolean }) | null {
  const all = doneItems(withWeeks(ctx), C.addDays(today, -days), today);
  const last = all[all.length - 1]; if (!last) return null;
  const timeKnown = !!((last.act && last.act.startMs) || (last.st && last.st.time));
  return { ...last, more: all.filter(x => x.date === last.date).length - 1, timeKnown };
}
/* Auftrag 34: Stammen die Watt von einem Messgerät? Einfache Rolle oder Rad ohne Wattmesser: geschätzt (z. B. 224 W auf einer Rolle ohne
   Wattmessung). Gleiche Regel wie die Scores (wattsTrusted). */
export function powerOkOf(p: any, d: Pick<Done, 'sport' | 'st' | 'act' | 'title'> & { date?: string }): boolean {
  if (d.sport !== 'bike' || !p) return true;
  return wattsTrusted(rideOf(d), p);
}
/* Auftrag 51: Watt-Messung „keine“ → Watt gar nicht zeigen */
export function powerShownOf(p: any, d: Pick<Done, 'sport' | 'st' | 'act' | 'title'> & { date?: string }): boolean {
  if (d.sport !== 'bike' || !p) return true;
  return wattsShown(rideOf(d), p);
}
function rideOf(d: Pick<Done, 'st' | 'act' | 'title'> & { date?: string }) {
  const m: any = actualMetrics(d.st || {}, d.act) || {};
  const indoor = !!((d.act && d.act.indoor) || m.indoor === 'in' || m.indoor === true);
  return { indoor, bikeType: m.bikeType || (d.act && d.act.bikeType) || null, name: d.title || (d.act && d.act.name) || '', date: d.date || (d.act && d.act.date) || null, powerDevice: (d.act && d.act.powerDevice) || null } as any;
}

/* Werte einer Einheit: Uhr/Datei zuerst, sonst die Felder */
export interface Vals { area: StrengthArea | null; areaSource: 'area' | 'exercises' | 'unknown'; exercises: any[]; longestPull: number | null; conflicts: string[]; min: number | null; km: number | null; meters: number | null; hr: number | null; pace: number | null; speed: number | null; power: number | null; cadence: number | null; dec: number | null;
  splits: { km: number; pace: string; hr: number | null }[]; hrZones: number[] | null; intervals: any; pattern: Pattern | null; spl: number | null; dps: number | null; longest: number | null; pace100: number | null; crawlShare: number | null;
  rpe: number | null; feel: number | null; deviation: string; notes: string; technique: string; tempC: number | null; ascent: number | null; indoor: boolean; bikeType: string | null; fromWatch: boolean;
  /** Auftrag 34: Watt ohne Messgerät (einfache Rolle, Rad ohne Wattmesser) – nur zur Anzeige, nie für Vergleiche, Bestwerte, Trends */ powerEst: number | null }
export function valsOf(d: Done): Vals {
  const f = fieldsOf({ ...d.st, metrics: actualMetrics(d.st, d.act) }, d.sport); const a = d.act ? effectiveActivity(d.act, d.st) : {};
  const sw = a.swim || {};
  const strength = actualStrength(d.st, d.act);
  const sp = d.sport === 'bike' ? (a.speedKmh ?? f.speed ?? (f.km && f.min ? f.km / (f.min / 60) : null)) : null;
  return {
    area: strength.area, areaSource: strength.source, exercises: strength.exercises, longestPull: num(actualMetrics(d.st, d.act).longestPull),
    conflicts: actualMetrics(d.st, d.act)._issues || [],
    min: a.min ?? f.min, km: d.sport === 'swim' ? null : (a.km ?? f.km), meters: d.sport === 'swim' ? (a.km ? Math.round(a.km * 1000) : f.meters) : null,
    hr: a.avgHr ?? f.hr, pace: d.sport === 'run' ? (a.paceSecKm ?? f.paceSec) : null, speed: sp ? Math.round(sp * 10) / 10 : null, power: d.powerOk === false ? null : (a.avgPower ?? f.power), powerEst: d.powerOk === false && d.powerShown !== false ? (a.avgPower ?? f.power ?? null) : null, cadence: a.avgCadence ?? f.cadence, dec: a.decouplingPct ?? f.decoupling,
    splits: (a.splits && a.splits.length ? a.splits : f.splits) || [], hrZones: a.hrZones || null, intervals: d.act ? intervalsOf(a) : (['run', 'bike', 'swim'].includes(d.sport) ? evalToIntervalOut(evaluateIntervals(d.planned || { sport: d.sport }, d.st, null, {}, d.sport)) : null), pattern: d.act ? patternOf(a) : null,
    spl: sw.strokesPerLength ?? f.spl, dps: sw.metersPerStroke ?? f.dps, longest: d.act ? crawlOf(a) : f.longestCrawl, pace100: sw.pace100 ?? f.pace100, crawlShare: f.crawlShare,
    rpe: f.rpe ?? num(a.rpe), feel: f.feel, deviation: f.deviation, notes: f.notes, technique: f.technique, tempC: a.tempC ?? null, ascent: a.ascentM ?? f.ascent ?? null /* Auftrag 48: auch eingetippt bzw. aus dem Ablauf */,
    indoor: !!(a.indoor || f.indoor || /rolle|trainer|indoor|zwift/i.test(d.title)), bikeType: f.bikeType || a.bikeType || null, fromWatch: !!d.act && d.act.source !== 'manual'
  };
}
const hrZoneOf = (hr: number, lthr: number): number => { const p = hr / lthr * 100; return p < 81 ? 1 : p <= 89.5 ? 2 : p <= 93.5 ? 3 : p <= 102 ? 4 : 5; };
const zoneRange = (lthr: number, z: number) => { const zz = HR_ZONES[z - 1]; return { lo: Math.round(lthr * zz.low / 100), hi: zz.high >= 999 ? null : Math.round(lthr * zz.high / 100) }; };
function plannedZone(s: any): number | null {
  if (!s) return null;
  const m = /zone\s*(\d)/i.exec(s.zone || ''); if (m) return +m[1];
  const main = s.spec && (s.spec.steps || []).filter((x: any) => x.part === 'main');
  if (main && main.length) return Math.max(...main.map((x: any) => x.zone || 2));
  return C.isHard(s) ? 4 : 2;
}
const EASY_T = /(keine|ohne) (intervall|harte)|ganz locker|\blocker(e|er|es)?\b|grundlage|regeneration/i;
/* Auftrag 16: Die Art der Einheit kommt zuerst aus dem Plan. Ein langer lockerer Lauf ist eine Schlüsseleinheit, aber nicht hart. */
export const plannedHard = (s: any) => !!s && (C.isIntervals(s) || C.isGame(s) || C.isTestOrRace(s)) && !EASY_T.test(s.title || '');
const isHardDone = (d: Done, v: Vals) => d.sport === 'football' && /spiel|match/i.test(d.title || '') ? true : d.planned ? plannedHard(d.planned) : !!(v.intervals && v.intervals.count >= 2) || /intervall|schwelle|tempo|sweet|hart|vo2|test|spiel/i.test(d.title);

/* Ähnliche frühere Einheit: gleiche Sportart, ähnlich lang (±30 %), gleich hart, mit Puls, in den 8 Wochen davor */
function similarBefore(ctx: EngineCtx, d: Done, v: Vals): { d: Done; v: Vals } | null {
  if (!v.hr || !v.min) return null;
  const hard = isHardDone(d, v);
  const list = doneItems(ctx, C.addDays(d.date, -56), C.addDays(d.date, -1)).filter(x => x.sport === d.sport && x.key !== d.key)
    .map(x => ({ d: x, v: valsOf(x) })).filter(x => x.v.hr && x.v.min && Math.abs(x.v.min / v.min! - 1) <= 0.3 && isHardDone(x.d, x.v) === hard && (d.sport !== 'bike' || x.v.indoor === v.indoor));
  return list.length ? list[list.length - 1] : null;
}

/* ---------- Eine Einheit bewerten ---------- */
const stripTitle = (t: string) => String(t).replace(/^(Rad|Lauf)-Intervalles*/, '').replace(/s*((Gravelbike|Rennrad|Mountainbike|Rolle))/, '') || t;
export function reviewOne(ctx: EngineCtx, d: Done): { good: string[]; better: string[]; next: string[]; missing: string[]; head: string; fatigue: number; /** Auftrag 47: der eine Satz, der die Einheit beurteilt */ verdict: string | null } {
  const v = valsOf(d); const p = ctx.profile; const th = p.thresholds;
  const good: string[] = [], better: string[] = [...v.conflicts], missing: string[] = [];
  // Auftrag 51: Punkte, die nach hinten gehören (Dauer und Strecke unter Plan) – beim Erzeugen markiert, nicht am Wortlaut erkannt
  // (vorher /^(Strecke|Nur \d+ von)/: nach der neuen Formulierung „13 min kürzer als geplant“ rutschte die Dauer nach vorn)
  const late = new Set<string>(); const pushLate = (t: string) => { better.push(t); late.add(t); };
  let fatigue = 0;
  const s = d.planned;
  const hard = isHardDone(d, v);
  const lthr = d.sport === 'bike' ? th.lthrBike : th.lthrRun;
  const pc = paceCtx(p, v.indoor, null, d.date);
  const z = plannedZone(s) ?? (hard ? 4 : 2);
  // Auftrag 35: Zielzone nur am Hauptteil bewerten (Aufwärmen und Ausklang zählen nicht), mit Zeit in der Zielzone, wenn es einen Verlauf gibt
  const mp: MainPart | null = (d.sport === 'run' || d.sport === 'bike') ? mainPart(s || { sport: d.sport }, d.st, d.act ? effectiveActivity(d.act, d.st) : null, th, d.sport) : null;
  // Auftrag 40 (Vorschlag 1): Lauf-Geh-Wechsel – Laufteile getrennt (Tempo und Puls ohne Gehpausen)
  const rwOn = d.sport === 'run' && (RUNWALK_RE.test(d.title || '') || !!(s && ((s.spec && s.spec.kind === 'runwalk') || (s.stage && s.stage.ladder === 'runwalk'))));
  const rw = rwOn ? runWalkParts(((d.act ? effectiveActivity(d.act, d.st) : {}) as any).laps) : null;
  if (rw) good.push(`Laufteile Ø ${mmss(rw.paceSec)}/km${rw.hr ? ` bei Puls ${rw.hr}` : ''} (${rw.runs}× gelaufen, ${rw.walkMin} min Gehen herausgerechnet).`);
  else if (rwOn && v.pace) good.push(`Lauf-Geh-Wechsel: Der Schnitt mit Gehpausen (${mmss(v.pace)}/km) sagt wenig über dein Lauftempo. Mit einer Runde je Lauf- und Gehteil (Runden-Taste der Uhr) sehe ich die Laufteile.`);
  const hrJ = rw && rw.hr ? rw.hr : mp && mp.hr ? mp.hr : v.hr;
  const inMain = rw && rw.hr ? ' in den Laufteilen' : mp && mp.hr ? ' im Hauptteil' : '';
  const notCounted = mp && (mp.warmMin || mp.coolMin) ? ` (${[mp.warmMin ? `${Math.round(mp.warmMin)} min Aufwärmen` : '', mp.coolMin ? `${Math.round(mp.coolMin)} min Ausklang` : ''].filter(Boolean).join(' und ')} nicht mitgezählt)` : '';
  const zs = mp && mp.zoneSec; const ztot = zs ? zs.reduce((a, x) => a + x, 0) : 0;
  const shareAbove = zs && ztot ? zs.slice(z).reduce((a, x) => a + x, 0) / ztot : null;
  const shareIn = zs && ztot ? zs[Math.max(0, Math.min(4, z - 1))] / ztot : null;
  let hardSeen = false; // ohne Plan: am Puls als harte Einheit erkannt
  const facts: string[] = [];
  if (v.min) facts.push(`${Math.round(v.min)} min`);
  if (v.km) facts.push(`${de(v.km)} km`); if (v.meters) facts.push(`${v.meters} m`);
  if (v.pace) facts.push(`${mmss(v.pace)}/km`); if (v.speed && d.sport === 'bike') facts.push(`${de(v.speed)} km/h`); if (v.power) facts.push(`${Math.round(v.power)} W`); else if (v.powerEst) facts.push(`ca. ${Math.round(v.powerEst)} W (ungenau)`);
  if (v.hr && d.sport !== 'strength') facts.push(`Puls ${Math.round(v.hr)}`);
  const head = `${d.sport === 'strength' && !d.change ? actualStrength(d.st, d.act).title : d.title} (${fmtD(d.date)})${facts.length ? ': ' + facts.join(', ') : ''}.`;
  // Auftrag 38: anders gemacht laut Ablauf („3 × 10 min statt 2 × 8 min – mehr Sweet-Spot-Zeit, gut“)
  if (d.done && d.done.changed) good.push(doneSentence(d.done));
  // Auftrag 29: kurz einordnen, was die Änderung bedeutet (die geplante Einheit wird nicht gegen das Gemachte bewertet)
  if (d.change && d.changedFrom) {
    const was = String(d.changedFrom.title || 'die geplante Einheit'); const why = d.change.reason;
    const keyPlanned = C.isKey(d.changedFrom) || C.isIntervals(d.changedFrom);
    if (d.change.kind === 'easy') good.push(`${keyPlanned ? stripTitle(was) + ' ausgefallen' : 'Lockerer als geplant'} – kein Problem, Zone ${changeZone(d.st, d.changedFrom)} war ${why === 'tired' || why === 'ill' || why === 'pain' ? 'heute genau richtig' : 'sinnvoll'}.${keyPlanned ? ' Ob die Schlüsseleinheit nachgeholt wird, prüfe ich mit den Regeln (nie neben einer anderen harten Einheit).' : ''}`);
    else if (d.change.kind === 'otherSport') good.push(`Statt ${was} ${d.title.split(' · ')[0]} gemacht – zählt als ${d.title.split(' · ')[0]}-Einheit.${why === 'pain' ? ' Mit Schmerzen war das die richtige Wahl.' : ''}`);
    else if (d.change.kind === 'shorter') good.push(`Kürzer als geplant${why === 'time' ? ' (keine Zeit)' : why ? '' : ''} – besser kurz als gar nicht.`);
    else if (d.change.kind === 'otherIntervals') good.push('Andere Intervalle als geplant – bewertet werden die gemachten.');
    // Auftrag 30: weitere Arten
    else if (d.change.kind === 'longer') good.push(`Länger als geplant${v.min ? ` (${Math.round(v.min)} min)` : ''} – gezählt wird die tatsächliche Dauer.`);
    else if (d.change.kind === 'harder') better.push(`Härter als geplant (Zone ${changeZone(d.st, d.changedFrom)})${why === 'motivation' ? ', weil es sich gut angefühlt hat' : ''}. Das kostet mehr Erholung: die nächste harte Einheit erst nach einem lockeren Tag.`);
    else if (d.change.kind === 'aborted') better.push(`Nach ${v.min ? Math.round(v.min) + ' min' : 'kurzer Zeit'} abgebrochen${why === 'pain' ? ' wegen Schmerzen – richtig so. Bei anhaltenden Schmerzen bitte abklären lassen' : why === 'ill' ? ' – bei Krankheit richtig so' : why === 'tired' ? ' – bei Müdigkeit ist Aufhören klug' : ''}. Die Einheit zählt mit der tatsächlichen Dauer${keyPlanned ? '; ob die Schlüsseleinheit nachgeholt wird, prüfe ich mit den Regeln' : ''}.`);
    else if (d.change.kind === 'place') good.push(`${placeLabel(d.changedFrom.sport, d.change.place)} statt wie geplant – zählt ganz normal${d.change.place === 'in' && d.changedFrom.sport === 'bike' ? ' (Tempo drinnen sagt wenig, Puls und Dauer zählen)' : ''}.`);
    else if (d.change.kind === 'split') { const p = changeParts(d.st); good.push(`In ${p.length >= 2 ? p.length + ' Teilen' : 'Teilen'} gemacht${p.length >= 2 ? ` (${p.map(x => Math.round(x)).join(' + ')} min)` : ''} – zählt zusammen${p.length ? ` ${Math.round(p.reduce((a, b) => a + b, 0))} min` : ''}. Am Stück bringt es etwas mehr für die Ausdauer.`); }
    else if (d.change.kind === 'omit') good.push(d.change.omit === 'brick' ? 'Koppellauf weggelassen – die Radeinheit zählt normal, den Wechsel üben wir beim nächsten Mal.' : d.change.omit === 'breastOnly' ? 'Nur Brust geschwommen – zählt als Schwimmen, aber nicht für deine Kraul-Stufe.' : d.change.omit === 'aids' ? 'Ohne Hilfsmittel geschwommen – das ist sogar anspruchsvoller.' : `Einheit ${omitLabel(d.change.omit)} – zählt mit dem, was du gemacht hast.`);
  }

  // Dauer gegen Vorgabe
  if (s && s.plannedMinutes && v.min) {
    const r = v.min / s.plannedMinutes;
    // Auftrag 51: „Dauer passt: 55 von 60 min“ wiederholte die Dauer aus dem Kopf (55 min) und meist aus dem Titel („Lauf 60 min“);
    // jetzt wie bei „länger als geplant“ nur der Unterschied (jede Zahl nur einmal pro Karte)
    const diff = Math.round(v.min - s.plannedMinutes);
    if (r >= 0.9 && r <= 1.15) good.push(!diff ? 'Dauer genau wie geplant.' : `Dauer passt (${Math.abs(diff)} min ${diff < 0 ? 'kürzer' : 'länger'} als geplant).`);
    else if (r < 0.8) pushLate(`${-diff} min kürzer als geplant${v.deviation ? ` (${v.deviation})` : ''}. Wenn die Zeit fehlte, ist das okay; fehlt sie öfter, plane ich kürzer.`);
    else if (r > 1.25 && !hard) {
      // Auftrag 21: konkrete Aussage aus den eigenen Daten statt Textbaustein (vorher: „prüfe zusätzliche Dauer anhand …“)
      const extra = diff;
      const prev = C.recentLongest(ctx.state, ctx.baseWeeks || [], d.date, d.sport, 28);
      if (prev && v.min > prev * 1.1) better.push(`${extra} min länger als geplant – länger als alles in den 4 Wochen davor (bisher höchstens ${Math.round(prev)} min). Morgen ruhig angehen.`);
      else if (d.sport !== 'strength') good.push(`${extra} min länger als geplant, locker – das verträgst du (${prev ? `bis ${Math.round(prev)} min in den letzten 4 Wochen` : 'locker'}).`);
    }
  }
  // Puls und Zone
  if (hrJ && lthr && (d.sport === 'run' || d.sport === 'bike')) {
    const hz = hrZoneOf(hrJ, lthr); const zr = zoneRange(lthr, z);
    // mit Verlauf zählt die Zeit über der Zielzone (mehr als 30 %), sonst der Durchschnitt
    const over = shareAbove != null ? shareAbove > 0.3 : hz > z;
    if (!hard) {
      if (!over) good.push(`Puls${inMain} Ø ${Math.round(hrJ)} in Zone ${hz}${hz === z ? ` (geplant Zone ${z}, ${zr.lo ? `${zr.lo}-${zr.hi}` : `unter ${zr.hi}`})` : ''}${shareIn != null ? `, ${Math.round(shareIn * 100)} % der Zeit in Zone ${z}` : ''}${notCounted}: schön locker.`);
      else {
        let fix = '';
        if (d.sport === 'run' && v.pace) { const rg = W.runPaceRange(pc, z); fix = ` Nächstes Mal langsamer, etwa ${mmss(rg[0])}-${mmss(rg[1])}/km, auch wenn es sich zu ruhig anfühlt.`; }
        if (d.sport === 'bike') fix = ` Nächstes Mal ruhiger treten${pc.bikeKmh && !v.indoor ? `, auf flacher Strecke etwa ${speedRange(pc.bikeKmh, z)}` : ''}, bergauf kleinerer Gang.`;
        // Auftrag 14: selbst hinzugefügte Einheit: nichts war geplant – eine harte Einheit ist dann einfach hart
        if (!s && hz >= 4) hardSeen = true;
        if (!s && hz >= 4) better.push(`Puls${inMain} Ø ${Math.round(hrJ)} in Zone ${hz}: das war eine harte Einheit, keine lockere. Sie zählt als harter Tag, der Tag danach sollte locker sein.`);
        else better.push(`Puls${inMain} Ø ${Math.round(hrJ)} lag in Zone ${hz}${shareAbove != null ? ` (${Math.round(shareAbove * 100)} % der Zeit über Zone ${z})` : ''}, ${s ? 'geplant war' : 'für eine lockere Einheit passt'} Zone ${z} (bis ${zr.hi}). Locker trainiert die Grundlage, zu schnell macht nur müde.${fix}`);
        if (hz >= z + 1) fatigue += 0.5;
      }
    } else {
      if (hz >= 3) good.push(`Harte Einheit wirklich hart: Puls${inMain} Ø ${Math.round(hrJ)} (Zone ${hz})${notCounted}.`);
      else if (v.intervals && v.intervals.avgHrWork && hrZoneOf(v.intervals.avgHrWork, lthr) >= 3) good.push(`In den Belastungen Puls Ø ${v.intervals.avgHrWork} (Zone ${hrZoneOf(v.intervals.avgHrWork, lthr)}): hart genug. Der Schnitt mit Pausen (${Math.round(hrJ)}) ist natürlich niedriger.`);
      else if (v.intervals || !s || !(s.spec && (s.spec.steps || []).some((x: any) => x.part === 'main' && (x.reps || 1) > 1))) better.push(`Puls${inMain} Ø ${Math.round(hrJ)} nur Zone ${hz}. Für eine harte Einheit war das eher locker.`);
    }
    // Auftrag 35: Zeit in den Zonen nur im Hauptteil, wenn er erkannt ist (das Aufwärmen in Zone 1 ist nie „zu locker“)
    const zt = zs || v.hrZones;
    if (zt && !hard && !(zs && shareIn != null)) {
      const tot = zt.reduce((a, x) => a + x, 0) || 1; const hi = (zt[2] + zt[3] + zt[4]) / tot;
      if (hi > 0.25) better.push(`${Math.round(hi * 100)} % der Zeit in Zone 3 oder höher. Bei lockeren Einheiten sollten es unter 10 % sein.`);
      else if (tot > 600) good.push(`${Math.round((zt[0] + zt[1]) / tot * 100)} % der Zeit in Zone 1-2.`);
    }
  } else if ((d.sport === 'run' || d.sport === 'bike') && !hrJ) missing.push('Puls');
  // Tempo, Leistung, km/h gegen die Vorgabe
  const paceJ = rw ? rw.paceSec : rwOn ? null : mp && mp.paceSec ? mp.paceSec : v.pace;
  if (d.sport === 'run' && paceJ && !hard) {
    const rg = W.runPaceRange(pc, z);
    if (paceJ < rg[0] - 10 && !(hrJ && lthr && hrZoneOf(hrJ, lthr) <= z)) better.push(`Mit ${mmss(paceJ)}/km${inMain} schneller als die Vorgabe (${mmss(rg[0])}-${mmss(rg[1])}/km).`);
  }
  const powJ = mp && mp.power && v.power ? mp.power : v.power;
  if (d.sport === 'bike' && powJ && th.ftp && d.powerOk !== false) {
    const pz = [0, 0.55, 0.75, 0.9, 1.05, 1.2][z]; const lo = [0, 0, 0.56, 0.76, 0.91, 1.06][z];
    if (powJ >= th.ftp * lo && powJ <= th.ftp * pz) good.push(`${Math.round(powJ)} W${inMain}, genau im Zielbereich (${Math.round(th.ftp * lo)}-${Math.round(th.ftp * pz)} W).`);
    else if (powJ > th.ftp * pz && !hard) better.push(`${Math.round(powJ)} W${inMain} lagen über Zone ${z} (bis ${Math.round(th.ftp * pz)} W).`);
  }
  if (d.sport === 'bike' && v.speed && !v.indoor && !v.power && !hard) {
    const k = kindOf({ indoor: v.indoor, bikeType: v.bikeType, title: d.title }, p); const thr = bikeSpeedsOf(p)[k];
    good.push(`${de(v.speed)} km/h im Schnitt (Zone ${z} flach etwa ${speedRange(thr, z)}; Wind und Hügel zählen mit).`);
  }
  // Art der Einheit: Plan zuerst, die Messung bestätigt oder widerspricht (Auftrag 16)
  const sn = structureNote(d, v, s, hard);
  good.unshift(...sn.good); better.unshift(...sn.better); fatigue += sn.fatigue;
  // Auftrag 57 (Punkt 2): Hauptteil einer Schlüsseleinheit nicht gemacht (Runden/Abschnitte zeigen nur lockeres Tempo) – erledigt, aber locker
  const kc = s && d.planned ? C.keyCheckOf(ctx.state, d.planned, d.date) : null;
  // Auftrag 22: Intervalle Soll gegen Ist zuerst (wichtigster Teil einer Intervall-Einheit)
  const ivr = intervalReview(ctx, d); fatigue += ivr.fatigue;
  // Fehlerart E12 (Vergleichslauf 3.47.0): „ohne Intervalle“ nicht, wenn die Intervall-Bewertung Stücke im Zielbereich zählt (Watt der Rolle
  // oder eigener Eintrag) – sonst stand „Alle 2 Intervalle im Zielbereich“ neben „ohne Intervalle gefahren“. Der Puls-Hinweis nennt dann den Grund.
  if (kc && kc.easy && !(ivr.e && ivr.e.inTarget > 0) && (v.fromWatch || v.intervals || (v.pattern && (v.pattern.autoLaps || v.pattern.from === 'stream')))) {
    const kept = better.filter(x => !/^Geplant war .*keine Tempowechsel/.test(x)); better.length = 0; better.push(easyLine(d.sport, d.date === ctx.today), ...kept);
  }
  const ivDone = !!(ivr.e && ivr.e.planned && ivr.e.done + ivr.e.extra > 0);
  // Wiederholungen und Intervall-Qualität
  const main = s && s.spec ? (s.spec.steps || []).find((x: any) => x.part === 'main' && (x.reps || 1) > 1) : null;
  const repsAll = s && s.spec ? (s.spec.steps || []).filter((x: any) => x.part === 'main').reduce((a: number, x: any) => a + (x.reps || 1), 0) : 0;
  // Schwimmen: alle Stücke des Hauptteils zählen (Technik, Kraul, Brust), die Uhr setzt pro Stück eine Runde
  if (d.sport === 'swim' && main && v.intervals && repsAll) {
    if (v.intervals.count >= repsAll * 0.8) good.push(`${v.intervals.count} Stücke mit Pause geschwommen (geplant ${repsAll}).`);
  } else if (main && v.intervals && v.intervals.count <= main.reps * 1.5 && !sn.counted && !ivDone) {
    if (v.intervals.count >= main.reps) good.push(`${v.intervals.count} von ${main.reps} Intervallen geschafft.`);
    else better.push(`${v.intervals.count} von ${main.reps} Intervallen. Lieber alle etwas ruhiger als die letzten auslassen.`);
  }
  if (v.intervals && v.intervals.count >= 2 && d.sport !== 'swim' && (hard || !s) && !ivDone) {
    const drift = Math.max(v.intervals.hrDriftPct || 0, v.intervals.dropPct || 0);
    if (drift < 5) good.push(`Intervalle sehr gleichmäßig (Abfall nur ${de(drift)} %).`);
    else if (drift > 8) better.push(`Das letzte Intervall war ${de(drift)} % schwächer als das erste: zu schnell angefangen. Die ersten zwei bewusst etwas ruhiger.`);
  }
  if (main && !v.intervals && hard && !v.fromWatch && !ivDone) missing.push('Intervalle (kommen automatisch mit der Uhr, sonst unter „Intervalle“ eintragen)');
  good.unshift(...ivr.good); better.unshift(...ivr.better);
  if (ivr.lead) good.splice(Math.min(1, good.length), 0, ivr.lead);
  // Entkopplung und Splits
  if (v.dec != null && (v.min || 0) >= 30) {
    if (v.dec <= 5) good.push(`Entkopplung ${de(v.dec)} %: der Puls blieb stabil, deine Grundlage trägt.`);
    else { better.push(`Entkopplung ${de(v.dec)} %: in der zweiten Hälfte stieg der Puls. Ruhiger anfangen, unterwegs trinken; mehr lange lockere Einheiten helfen.`); fatigue += 0.3; }
  }
  if (v.splits.length >= 4 && !(v.pattern && (v.pattern.type === 'progression' || v.pattern.type === 'fade'))) {
    const sec = (x: string) => { const m = /^(\d+):(\d{2})$/.exec(x || ''); return m ? +m[1] * 60 + +m[2] : null; };
    const ps = v.splits.map(x => sec(x.pace)).filter((x): x is number => x != null);
    if (ps.length >= 4) {
      const h = Math.floor(ps.length / 2); const a = ps.slice(0, h).reduce((x, y) => x + y, 0) / h, b = ps.slice(-h).reduce((x, y) => x + y, 0) / h;
      if (b <= a - 3) good.push(`Zweite Hälfte schneller (${mmss(b)} statt ${mmss(a)}/km): gut eingeteilt.`);
      else if (b >= a * 1.04) better.push(`Zweite Hälfte ${Math.round(b - a)} s/km langsamer: zu schnell losgelaufen.`);
    }
  }
  // Kadenz
  if (d.sport === 'run' && v.cadence) { if (v.cadence < 160) better.push(`Schrittfrequenz ${Math.round(v.cadence)}: etwas kürzere, schnellere Schritte (Richtung 165-170) schonen Knie und Schienbein.`); else good.push(`Schrittfrequenz ${Math.round(v.cadence)}: gut.`); }
  if (d.sport === 'bike' && v.cadence) { if (v.cadence < 75) better.push(`Trittfrequenz ${Math.round(v.cadence)}: eher zu niedrig, ein leichterer Gang (85-95) schont die Beine.`); else if (v.cadence <= 100) good.push(`Trittfrequenz ${Math.round(v.cadence)}: rund.`); }
  // Schwimmen
  if (d.sport === 'swim') {
    // Auftrag 17: geplant gegen geschafft, nur eingetragene oder gemessene Strecke (nie das Soll)
    const target = Math.max(0, ...(s?.spec?.steps || []).filter((x: any) => x.mode === 'crawl').map((x: any) => Number(x.m) || 0));
    if (target && v.longest != null && v.longest < target) better.push(`Geplant: ${target} m Kraul am Stück. Geschafft: ${v.longest} m. Das ${target}-m-Ziel ist noch nicht erreicht; die nächste Stufe kommt erst, wenn es in 2 Einheiten klappt. Bis dahin Stücke, die du sauber schaffst.`);
    else if (target && v.longest != null && v.longest >= target) good.unshift(`Geplant ${target} m Kraul am Stück, geschafft ${v.longest} m.`);
    if (target && v.longest == null) missing.push(`längste Strecke Kraul am Stück (geplant waren ${target} m, das zählt nicht als Ergebnis)`);
    // Auftrag 56 (5): Pace je Lage, wenn mehrere Lagen geschwommen wurden; Züge pro Bahn gehören dann zum Kraul
    const sp = strokePaces(actualMetrics(d.st || {}, d.act) || {}, d.act); const sk = STROKES.filter(x => sp[x[0]] != null);
    if (sk.length >= 2) good.push(`Pace je Lage: ${sk.map(([k, n]) => `${n} ${mmss(sp[k as StrokeKey]!)}`).join(', ')} pro 100 m.`);
    if (v.spl) good.push(`${sk.length >= 2 ? 'Kraul: ' : ''}${de(v.spl)} Züge pro Bahn${v.dps ? ` (${de(v.dps, 2)} m pro Zug)` : ''}.`);
    if (v.longest && !(target && v.longest >= target)) {
      // Bestmarke nur gegen frühere echte Werte (Einheiten davor), nicht gegen das Profil oder den Plan
      // Auftrag 30: Tageswert gegen Bestwert (mit Datum), nicht „wie zuletzt“; ein schwächerer Tag ist kein Rückschritt
      const before = (C.swimProofs(ctx.state, ctx.baseWeeks, C.addDays(d.date, -1), 365) as any[]).filter(x => x.key !== d.key && x.crawl).map(x => ({ date: x.date, v: x.crawl }));
      const sv = valueStory([...before, { date: d.date, v: v.longest }], true); sv.trend = null;
      if (v.longest >= 25) good.unshift(storyText(sv, { ...STORY_METRICS.crawl, today: ctx.today }));
    }
    if (v.crawlShare != null && v.crawlShare < 70) better.push(`Kraul-Anteil ${Math.round(v.crawlShare)} %: Stück für Stück mehr Kraul, Brust nur zum Erholen.`);
    if (v.technique) better.push(`Technik-Thema „${v.technique}“: ${/bein|sinken|wasserlage|kopf/i.test(v.technique) ? 'Kopf ruhig und Blick nach unten, dann kommen die Beine hoch' : /atm/i.test(v.technique) ? 'unter Wasser lang ausatmen, beim Drehen nur einatmen' : 'eine Sache pro Bahn üben'}.`);
    if (v.longestPull != null && v.longestPull > 0) {
      // Auftrag 47: „Neu“ nur, wenn es wirklich neu ist (vorher stand es bei jeder Einheit mit Pull Buoy)
      const before = (C.swimProofs(ctx.state, ctx.baseWeeks, C.addDays(d.date, -1), 365) as any[]).filter(x => x.key !== d.key && x.pull).map(x => ({ date: x.date, v: x.pull }));
      const sv = valueStory([...before, { date: d.date, v: v.longestPull }], true); sv.trend = null;
      good.unshift(before.length ? storyText(sv, { ...STORY_METRICS.pull, today: ctx.today }) : `Neu: ${v.longestPull} m am Stück mit Pull Buoy.`);
    }
    if (!v.spl && !v.longest && !v.longestPull) missing.push('Züge pro Bahn oder Kraul am Stück');
    if (!v.min && !v.meters) missing.push('Dauer oder Meter');
  }
  if (d.sport === 'strength') {
    if (!v.min) missing.push('Dauer');
    if (!v.area) missing.push('was du trainiert hast (z. B. Beine oder Rumpf)');
    if (!v.exercises.length) missing.push('welche Übungen du gemacht hast');
    else good.unshift('Eingetragen: ' + v.exercises.map((e: any) => [e.name, e.sets != null ? e.sets + ' Sätze' : '', e.reps ? e.reps + ' Wdh/Dauer' : '', e.kg != null ? e.kg + ' kg' : ''].filter(Boolean).join(', ')).join('; ') + '.');
    const plannedArea = s?.area || s?.spec?.area;
    if (v.area && plannedArea && v.area !== plannedArea && STRENGTH_AREA_LABEL[plannedArea as StrengthArea]) better.unshift(`Geplant war ${STRENGTH_AREA_LABEL[plannedArea as StrengthArea]}, eingetragen ist ${STRENGTH_AREA_LABEL[v.area]}. Die ursprünglichen Übungen sind damit nicht als absolviert belegt.`);
    if (/schmerz|beschwerd|zieht|verletz/i.test(v.notes + ' ' + v.deviation)) better.unshift('Die gemeldeten Beschwerden bleiben relevant. Eine Belastbarkeit lässt sich daraus nicht ableiten; bei anhaltenden oder zunehmenden Beschwerden abklären lassen.');
  }
  if ((d.sport === 'run' || d.sport === 'bike') && !v.min && !v.km) missing.push('Dauer oder Strecke');
  if (d.sport === 'run' && !v.pace && v.hr) missing.push('Pace oder Strecke');
  // Auftrag 17: Strecke gegen Vorgabe (nach den wichtigeren Punkten, damit Technik-Hinweise nicht verdrängt werden) (nur mit eingetragener oder gemessener Strecke)
  if (s && s.plannedKm && (d.sport === 'run' || d.sport === 'bike') && v.km) {
    const r = v.km / s.plannedKm;
    if (r < 0.85) pushLate(`Strecke ${de(v.km)} von geplant ${de(s.plannedKm)} km.`);
    else if (r <= 1.15) good.push(`Strecke passt: ${de(v.km)} von ${de(s.plannedKm)} km.`);
  }
  if (s && s.plannedKm && d.sport === 'swim' && v.meters) {
    const plannedM = Math.round(s.plannedKm * 1000);
    if (v.meters < plannedM * 0.8) better.push(`${v.meters} m von geplant ${plannedM} m geschwommen.`);
    else good.push(`${v.meters} von ${plannedM} m geschwommen.`);
  }
  // Gefühl
  if (v.rpe != null) {
    // Auftrag 18: keine Ursache ohne Daten (vorher „spricht für Müdigkeit, Hitze …“ ohne Schlaf- oder Temperaturwert)
    if (!hard && !hardSeen && v.rpe >= 6 && d.sport !== 'football') { better.push(`Gefühl ${v.rpe}/10 für eine lockere Einheit ist hoch. Nächstes Mal ruhiger anfangen.`); fatigue += 1; }
    else if (hard && v.rpe <= 4) better.push(`Nur ${v.rpe}/10 für eine harte Einheit: da wäre mehr gegangen.`);
    else good.push(`Anstrengung ${v.rpe}/10 passt zur Vorgabe.`);
  } else missing.push('wie anstrengend es war (1–10)');
  if (v.feel != null && v.feel >= 4) { fatigue += v.feel === 5 ? 1.2 : 0.6; better.push(`Du hast dich ${v.feel === 5 ? 'sehr müde' : 'müde'} gefühlt. Das nehme ich ernst.`); }
  // Vergleich mit einer ähnlichen früheren Einheit
  const sim = similarBefore(ctx, d, v);
  if (sim && v.hr && sim.v.hr) {
    const dh = Math.round(v.hr - sim.v.hr);
    if (d.sport === 'run' && v.pace && sim.v.pace) {
      const dp = Math.round(v.pace - sim.v.pace);
      if (Math.abs(dp) <= 5 && dh <= -2) good.unshift(`Gleiche Pace wie am ${fmtD(sim.d.date)} (${mmss(v.pace)}/km), aber ${-dh} Schläge weniger Puls: ein gutes Zeichen (ein einzelner Vergleich ist noch kein Trend).`);
      else if (dp <= -5 && dh <= 2) good.unshift(`${-dp} s/km schneller als am ${fmtD(sim.d.date)} bei ${dh <= 0 ? 'weniger' : 'fast gleichem'} Puls.`);
      else if (dh >= 5 && dp >= -3) {
        // Hitze als Grund nur mit gemessener Temperatur UND Puls über dem 6-Wochen-Schnitt bei gleicher Pace (Auftrag 18)
        const hb = hrVsBase(ctx, d, v); const heat = !!v.tempC && v.tempC >= HEAT_C && !!hb && hb.delta >= HR_DELTA;
        better.push(`Puls ${dh} Schläge höher als am ${fmtD(sim.d.date)} bei ${dp > 3 ? 'langsamerer' : 'gleicher'} Pace${heat ? ` (bei ${de(v.tempC!, 0)} °C ist das normal)` : ''}.`); fatigue += heat ? 0 : 0.7; }
    } else if (d.sport === 'bike' && (v.power || v.speed) && (sim.v.power || sim.v.speed)) {
      const a = v.power && sim.v.power ? v.power / v.hr : v.speed && sim.v.speed ? v.speed / v.hr : null;
      const b = v.power && sim.v.power ? sim.v.power / sim.v.hr! : v.speed && sim.v.speed ? sim.v.speed / sim.v.hr! : null;
      if (a && b) { const pct = Math.round((a / b - 1) * 100); if (pct >= 3) good.unshift(`${pct} % mehr ${v.power ? 'Leistung' : 'Tempo'} pro Herzschlag als am ${fmtD(sim.d.date)}.`); else if (pct <= -5) { better.push(`${-pct} % weniger ${v.power ? 'Leistung' : 'Tempo'} pro Herzschlag als am ${fmtD(sim.d.date)}${v.power ? '' : ' (Wind und Strecke spielen mit)'}.`); fatigue += v.power ? 0.5 : 0.2; } }
    }
  } else if (sim === null && (d.sport === 'run' || d.sport === 'bike') && v.hr && v.min) { /* keine Vergleichseinheit */ }
  // Morgenwerte und Schlaf
  // Auftrag 18: Zusammenhang Morgenwerte → Puls nur, wenn der Puls dieser Einheit bei gleicher Pace wirklich über dem 6-Wochen-Schnitt lag;
  // sonst nur der Wert selbst (neutral) und heute ein Rat
  // Auftrag 34: höchstens einmal pro Tag und nur, wenn es für die Einheit wichtig ist (vorher hing „nur 6 h geschlafen. Mach heute lieber
  // locker.“ an jeder Bewertung, auch an lockeren, schon erledigten Einheiten; das Morgen-Briefing sagt es ohnehin). Wichtig = der Puls lag
  // bei gleichem Tempo über dem 6-Wochen-Schnitt (Zusammenhang) oder die Einheit war hart und keine frühere harte Einheit des Tages hat ihn.
  const mf = readinessFacts(ctx, d.date);
  if (mf.length) {
    const hb = hrVsBase(ctx, d, v);
    const link = hb && hb.delta >= HR_DELTA ? ` Dein Puls lag bei gleichem Tempo ${hb.delta} Schläge über deinem 6-Wochen-Schnitt, das passt zu den Morgenwerten.` : '';
    const firstHard = () => { const list = doneItems(ctx, d.date, d.date); const i = list.findIndex(x => x.key === d.key); return !list.slice(0, Math.max(0, i)).some(x => isHardDone(x, valsOf(x))); };
    if (link || ((hard || hardSeen) && firstHard())) {
      better.push(`Morgenwerte ${d.date === ctx.today ? 'heute' : 'an dem Tag'}: ${joinDe(mf)}.${link || ' Nach einer harten Einheit an so einem Tag besonders auf Schlaf und Essen achten.'}`); fatigue += 0.5 * mf.length;
    }
  }
  else { const tr = (ctx.state.trend || []).find((x: any) => x && x.date === d.date); if (tr && tr.sleepHours != null && tr.sleepHours >= 7.5) good.push(`Gut geschlafen (${de(tr.sleepHours)} h).`); }
  // Müdigkeit und Gefühl zuerst (die Antwort zeigt nur die ersten zwei Punkte), Strecke und Dauer danach
  const pri = (t: string) => /müde gefühlt|Gefühl \d+\/10/.test(t) ? 2 : late.has(t) ? -1 : 0;
  better.sort((a, b) => pri(b) - pri(a));
  return { good, better, next: ivr.next, missing, head, fatigue, verdict: ivr.lead || ivr.better[0] || null };
}

/* ---------- Plan gegen Messung (Auftrag 16) ----------
   Gleichmäßige automatische Runden sind ein Dauerlauf, keine Intervalle. Intervalle erkennt die Auswertung nur bei deutlichem Wechsel
   (structure.ts). Geplant locker, gemessen Wechsel → Hinweis; geplant Intervalle, gemessen gleichmäßig → sagen, warum nichts zu sehen ist. */
const PAT: Record<string, string> = { intervals: 'Tempowechsel', fartlek: 'Tempowechsel wie bei einem Fahrtspiel', hills: 'harte Abschnitte bergauf' };
function structureNote(d: Done, v: Vals, s: any, hard: boolean): { good: string[]; better: string[]; fatigue: number; counted: boolean } {
  const out = { good: [] as string[], better: [] as string[], fatigue: 0, counted: false };
  const p = v.pattern; if (!p || !(d.sport === 'run' || d.sport === 'bike')) return out;
  const unit = d.sport === 'run' ? '/km' : '';
  const long = s ? C.isLong(s) : false;
  const what = d.sport === 'run' ? (long ? 'ein lockerer langer Lauf' : 'ein lockerer Lauf') : (long ? 'eine lange lockere Ausfahrt' : 'eine lockere Ausfahrt');
  const whatAcc = d.sport === 'run' ? (long ? 'einen lockeren langen Lauf' : 'einen lockeren Lauf') : what;
  const main = s && s.spec ? (s.spec.steps || []).find((x: any) => x.part === 'main' && (x.reps || 1) > 1) : null;
  const changes = p.type === 'intervals' || p.type === 'fartlek' || p.type === 'hills';
  if (s && !hard) {
    if (changes) {
      out.better.push(`Geplant war ${what}. Deine Daten zeigen ${p.reps || 'mehrere'} ${PAT[p.type]} im Wechsel mit ruhigen Abschnitten. War das Absicht, zählt der Tag als harter Tag; sonst gleichmäßig locker bleiben.`);
      out.fatigue += 0.4;
    } else if (p.type === 'progression' && p.fromKm && p.before && p.after) {
      const late = (v.km || 0) - p.fromKm <= 2;
      (late ? out.good : out.better).push(`Du bist ab km ${p.fromKm} deutlich schneller geworden (${mmss(p.after)} statt ${mmss(p.before)}${unit}).${late ? ' Ein kurzer Endspurt ist in Ordnung.' : ` Für ${whatAcc} lieber gleichmäßig bleiben, schneller wird es in den Tempo-Einheiten.`}`);
    } else if (p.type === 'fade' && p.fromKm && p.before && p.after) {
      out.better.push(`Ab km ${p.fromKm} deutlich langsamer (${mmss(p.after)} statt ${mmss(p.before)}${unit}): am Anfang etwas ruhiger loslaufen, unterwegs trinken.`);
    } else if ((p.type === 'steady') && (v.min || 0) >= 20 && (p.autoLaps || p.from === 'stream')) {
      out.good.push(`Gleichmäßig ${d.sport === 'run' ? 'gelaufen' : 'gefahren'}${p.autoLaps ? ', die automatischen Runden der Uhr sind alle ähnlich (Dauer' + (d.sport === 'run' ? 'lauf' : 'fahrt') + ', keine Intervalle)' : ''}: genau richtig für ${whatAcc}.`);
    }
  } else if (s && hard && main) {
    if (changes && p.workSec && p.workSec.length && main.min) {
      const med = [...p.workSec].sort((a, b) => a - b)[Math.floor(p.workSec.length / 2)];
      const plan = main.min * 60;
      const n = v.intervals ? v.intervals.count : p.reps || 0; const len = duration(med / 60); // Auftrag 54 (1b): mm:ss statt „2,5 min“
      const cnt = n >= main.reps ? `${n} von ${main.reps} Intervallen geschafft` : `${n} von ${main.reps} Intervallen`;
      if (Math.abs(med / plan - 1) <= 0.25 && n >= main.reps) out.good.push(`${cnt}, je etwa ${len} wie geplant.`);
      else if (Math.abs(med / plan - 1) <= 0.25) out.better.push(`${cnt}, je etwa ${len}. Lieber alle etwas ruhiger als die letzten auslassen.`);
      else out.better.push(`${cnt}, im Schnitt ${len} statt ${duration(main.min)}.`);
      out.counted = true;
    } else if (!changes && !v.intervals && v.fromWatch) {
      out.better.push(`Geplant war ${s.title}. In deinen Daten sehe ich keine Tempowechsel${p.autoLaps ? ' (die Uhr hat nur automatisch Runden gesetzt, z. B. jeden Kilometer)' : ''}. Starte die Einheit beim nächsten Mal als Workout auf der Uhr oder drück bei jeder Belastung die Rundentaste, dann sehe ich die Intervalle.`);
    }
  } else if (!s && changes) {
    out.good.push(`Erkannt: ${p.reps || 'mehrere'} ${PAT[p.type]}. Das zählt als harte Einheit.`);
  }
  return out;
}

/* ---------- Nächste Tage ---------- */
function nextDays(ctx: EngineCtx, _after: string, fatigue: number, sport?: string): { text: string; opts: ReviewOpt[] } {
  const after = C.addDays(ctx.today, -1);
  const days = C.planDays(weeksOf(ctx)).filter((d: any) => d.date > after && d.date <= C.addDays(after, 4));
  const list = days.flatMap((d: any) => d.sessions.filter((s: any) => s.sport !== 'rest' && !s.cancelled && !((ctx.state.sessions || {})[s.id] || {}).completed).map((s: any) => ({ s, date: d.date })));
  const hardNext = list.find((x: any) => C.isHard(x.s));
  const first = list[0];
  if (fatigue >= 1.5) {
    return { text: `Dein Körper zeigt Müdigkeit. ${hardNext ? `${shortTitle(hardNext.s.title)} am ${fmtD(hardNext.date)} nur, wenn die Ampel morgens grün ist, sonst locker.` : 'Die nächsten Tage locker bleiben.'} Schlaf und Essen gehen jetzt vor.`,
      opts: hardNext ? [{ label: 'Nächste harte Einheit lockerer', say: `Mach ${hardNext.date === ctx.today ? 'heute' : hardNext.date === C.addDays(ctx.today, 1) ? 'morgen' : dowName(hardNext.date)} lieber locker` }] : [] };
  }
  if (!first) return { text: 'Die nächsten Tage ist nichts mehr geplant: Erholung nutzen.', opts: [] };
  const same = sport ? list.find((x: any) => x.s.sport === sport) : null;
  const when = (d: string) => d === ctx.today ? 'Heute noch' : d === C.addDays(ctx.today, 1) ? 'Morgen' : `Am ${fmtD(d)}`;
  return { text: `${when(first.date)}: ${shortTitle(first.s.title)}.${hardNext && hardNext !== first ? ` Wichtig ist ${shortTitle(hardNext.s.title)} am ${fmtD(hardNext.date)}.` : ''}${same && same !== first ? ` Nächste${sport === 'swim' ? 's Schwimmen' : sport === 'run' ? 'r Lauf' : sport === 'bike' ? ' Radeinheit' : ' Einheit'}: ${fmtD(same.date)}.` : ''}`, opts: [] };
}

/* ---------- Antwort bauen: 3 Teile, nie nur Lob ---------- */
function compose(head: string, good: string[], better: string[], next: string, missing: string[], fallbackBetter: string): string {
  // Auftrag 30: übersichtlich – doppelte Sätze raus, mehrere Punkte je Zeile mit „•“ statt eines langen Absatzes
  const uniq = (l: string[]) => { const seen = new Set<string>(); return l.filter(x => { const k = String(x || '').trim().toLowerCase(); if (!k || seen.has(k)) return false; seen.add(k); return true; }); };
  const b = better.length ? uniq(better).slice(0, 2) : [fallbackBetter];
  const g = good.length ? uniq(good).filter(x => !b.includes(x)).slice(0, 3) : ['Du hast die Einheit gemacht, das zählt am meisten.'];
  const block = (label: string, l: string[]) => l.length > 1 ? `${label}:\n${l.map(x => '• ' + x).join('\n')}` : `${label}: ${l[0] || ''}`;
  return [head, block('👍 Gut', g), block('🔧 Besser', b), `➡️ Nächste Tage: ${next}`, missing.length ? missingLine(missing) : ''].filter(Boolean).join('\n').replace(/\.\.(?=\s|$)/g, '.').replace(/ %/g, '\u00a0%').replace(/\(-(\d)/g, '(−$1');
}
const fmtReview = (t: string) => t.replace(/\.\.(?=\s|$)/g, '.').replace(/ %/g, '\u00a0%').replace(/\(-(\d)/g, '(−$1');
function fallback(sport: string, hard: boolean, indoor = false): string {
  if (sport === 'bike' && indoor) return 'Kleiner Punkt: auf der Rolle schwitzt man viel, Ventilator an und genug trinken; trag die Anstrengung (RPE) ein, dann vergleiche ich besser.';
  if (sport === 'run') return hard ? 'Kleiner Punkt: locker auslaufen und danach gleich etwas essen, dann bist du morgen frischer.' : 'Kleiner Punkt: Schultern locker, Blick nach vorne, kurze Schritte. Locker bleibt locker, auch wenn es sich zu leicht anfühlt.';
  if (sport === 'bike') return 'Kleiner Punkt: gleichmäßig treten statt Spitzen bergauf, und alle 20-30 min trinken.';
  if (sport === 'swim') return 'Kleiner Punkt: pro Bahn eine Technik-Sache bewusst machen (lang ausatmen, Kopf ruhig).';
  if (sport === 'strength') return 'Kleiner Punkt: trag Sätze, Wiederholungen und Gewicht ein, dann sehe ich die Steigerung.';
  return 'Kleiner Punkt: Werte eintragen, dann kann ich genauer bewerten.';
}

export function reviewItem(ctx: EngineCtx, d: Done): Review {
  const r = reviewOne(ctx, d);
  const n = nextDays(ctx, d.date >= ctx.today ? ctx.today : d.date, r.fatigue, d.sport);
  const text = compose(r.head, r.good, r.better, [...r.next, n.text].join(' '), r.missing, fallback(d.sport, isHardDone(d, valsOf(d)), valsOf(d).indoor));
  const opts: ReviewOpt[] = [...n.opts];
  if (r.missing.length) opts.unshift({ label: 'Werte eintragen', say: '', go: (d.custom && !(d.st && d.st.id === d.key) ? 'plan' : 'session:' + d.key) });
  return { intent: 'review', text, options: opts, good: r.good, better: r.better, next: [n.text], missing: r.missing, items: 1 };
}

/* ---------- Woche ---------- */
function weekStats(ctx: EngineCtx, from: string, to: string) {
  const items = doneItems(ctx, from, to);
  const planned = C.planDays(weeksOf(ctx)).filter((d: any) => d.date >= from && d.date <= to && !C.illnessAt(ctx.state.illnessPeriods, d.date)).flatMap((d: any) => d.sessions.filter((s: any) => s.sport !== 'rest' && !s.cancelled && !s.fixed).map((s: any) => ({ s, date: d.date })));
  const vals = items.map(d => ({ d, v: valsOf(d) }));
  // Auftrag 39: abgehakt ohne Dauer gilt „wie geplant“ (Auftrag 38) – wie bei Belastung und Scores zählt die geplante Dauer, als solche genannt.
  // Vorher 0 h („Umfang 0 h statt 0,5 h, −100 %“), obwohl die Einheit erledigt war. Ohne geplante Dauer (Extra ohne Minuten): nicht gezählt.
  const asPlannedMin = (x: { d: Done; v: Vals }) => (x.v.min == null && x.d.planned && x.d.planned.plannedMinutes ? x.d.planned.plannedMinutes : 0);
  const planMin = vals.reduce((a, x) => a + asPlannedMin(x), 0);
  const min = vals.reduce((a, x) => a + (x.v.min || 0), 0) + planMin;
  const noMin = vals.filter(x => x.v.min == null && !asPlannedMin(x) && x.d.sport !== 'rest').length;
  const plannedMin = planned.reduce((a: number, x: any) => a + (x.s.plannedMinutes || 0), 0);
  const missedKey = planned.filter((x: any) => C.isKey(x.s) && x.date < ctx.today && !((ctx.state.sessions || {})[x.s.id] || {}).completed && !C.illnessAt(ctx.state.illnessPeriods, x.date)).map((x: any) => x.s.title);
  const easyRuns = vals.filter(x => x.d.sport === 'run' && x.v.pace && x.v.hr && !isHardDone(x.d, x.v));
  const eff = easyRuns.length ? { pace: easyRuns.reduce((a, x) => a + x.v.pace!, 0) / easyRuns.length, hr: easyRuns.reduce((a, x) => a + x.v.hr!, 0) / easyRuns.length } : null;
  const rpes = vals.map(x => x.v.rpe).filter((x): x is number => x != null);
  const hardN = vals.filter(x => isHardDone(x.d, x.v)).length;
  const tr = (ctx.state.trend || []).filter((x: any) => x && x.date >= from && x.date <= to);
  const sleep = tr.filter((x: any) => x.sleepHours != null); const sleepAvg = sleep.length ? sleep.reduce((a: number, x: any) => a + x.sleepHours, 0) / sleep.length : null;
  const bySport: Record<string, number> = {}; vals.forEach(x => { bySport[x.d.sport] = (bySport[x.d.sport] || 0) + 1; });
  const fatigue = vals.reduce((a, x) => a + reviewOne(ctx, x.d).fatigue, 0);
  const illDays: string[] = []; for (let d = from; d <= to; d = C.addDays(d, 1)) if (C.illnessAt(ctx.state.illnessPeriods, d)) illDays.push(d);
  const ill = illDays.length ? illDays : null;
  return { items, planned, min, noMin, planMin, plannedMin, missedKey, eff, rpes, hardN, sleepAvg, bySport, fatigue, ill, vals };
}
const hh = (m: number) => de(m / 60, 1) + ' h';
export function reviewWeek(ctx: EngineCtx, compare: boolean, offset = 0): Review {
  const [mon] = C.weekRange(C.addDays(ctx.today, -7 * offset));
  const sun = C.addDays(mon, 6); const to = sun < ctx.today ? sun : ctx.today;
  const W0 = weekStats(ctx, mon, to);
  const W1 = weekStats(ctx, C.addDays(mon, -7), C.addDays(to, -7));
  const good: string[] = [], better: string[] = [], missing: string[] = [];
  const doneN = W0.items.length, planN = W0.planned.filter((x: any) => x.date <= to).length;
  const label = offset ? 'Letzte Woche' : 'Diese Woche';
  const plannedTo = W0.planned.filter((x: any) => x.date <= to).reduce((a: number, x: any) => a + (x.s.plannedMinutes || 0), 0);
  const head = `${label} (${fmtD(mon)} bis ${fmtD(to)}): ${doneN} Einheit${doneN === 1 ? '' : 'en'}${planN ? ` von ${planN} geplanten` : ''}, ${hh(W0.min)}${W0.planMin ? ` (davon ${hh(W0.planMin)} wie geplant, nicht gemessen)` : ''}${W0.noMin ? ` (dazu ${W0.noMin} ohne eingetragene Dauer)` : ''}${plannedTo ? ` (geplant ${offset || to >= sun ? '' : 'bis heute '}${hh(plannedTo)})` : ''}.`;
  if (!doneN) {
    return { intent: 'review', text: [head, `🔧 Besser: ${W0.ill ? 'Du warst krank, da ist Pause richtig.' : 'Noch keine erledigte Einheit eingetragen. Hak erledigte Einheiten im Plan ab oder verbinde deine Uhr, dann kann ich die Woche bewerten.'}`, `➡️ Nächste Tage: ${nextDays(ctx, ctx.today, 0).text}`].join('\n'), options: [{ label: 'Zum Plan', say: '', go: 'plan' }], good, better, next: [], missing: ['erledigte Einheiten'], items: 0 };
  }
  if (W0.ill) good.push(`Krank ${W0.ill.length === 1 ? 'am ' + fmtD(W0.ill[0]) : `von ${fmtD(W0.ill[0])} bis ${fmtD(W0.ill[W0.ill.length - 1])}`}: die Pause war richtig, diese Tage zählen nicht.`);
  if (planN && doneN >= planN) good.push(`Alles geschafft (${doneN} von ${planN}).`);
  else if (planN && doneN >= planN * 0.85) good.push(`Fast alles geschafft (${doneN} von ${planN}).`);
  else if (planN && doneN < planN * 0.6) better.push(`Nur ${doneN} von ${planN} Einheiten. Wenn es zeitlich nicht passt, sag mir, welche Tage schwierig sind, dann plane ich anders.`);
  if (W0.missedKey.length) better.push(`Verpasst: ${joinDe(W0.missedKey.slice(0, 2))}. Das sind die wichtigsten Einheiten der Woche.`);
  else if (planN) good.push('Keine wichtige Einheit verpasst.');
  const sports = Object.entries(W0.bySport).map(([k, n]) => `${n}× ${SPORT[k] || k}`); if (sports.length) good.push(`Mischung: ${joinDe(sports)}.`);
  if (doneN >= 3 && W0.hardN / doneN > 0.4) better.push(`${W0.hardN} von ${doneN} Einheiten waren hart. Gut sind etwa 20 %, der Rest locker.`);
  if (W0.rpes.length) { const avg = W0.rpes.reduce((a, x) => a + x, 0) / W0.rpes.length; if (avg >= 6.5) better.push(`Ø Anstrengung ${de(avg)}/10: eher hoch.`); } else missing.push('Anstrengung (RPE) bei den Einheiten');
  if (W0.sleepAvg != null) (W0.sleepAvg < 7 ? better : good).push(`Schlaf im Schnitt ${de(W0.sleepAvg)} h${W0.sleepAvg < 7 ? ', zu wenig für gute Erholung' : ''}.`);
  // Vergleich mit der Vorwoche
  const cmp: string[] = [];
  if (W1.items.length || compare) {
    const dm = W1.min ? Math.round((W0.min / W1.min - 1) * 100) : null;
    cmp.push(`Umfang ${hh(W0.min)} statt ${hh(W1.min)}${dm != null ? ` (${dm >= 0 ? '+' : ''}${dm} %)` : ''}, ${doneN} statt ${W1.items.length} Einheiten.`);
    if (dm != null && dm > 20 && !offset) better.push(`Der Umfang ist um ${dm} % gestiegen. Mehr als 10-15 % pro Woche ist viel auf einmal.`);
    if (W0.eff && W1.eff) {
      const dp = Math.round(W0.eff.pace - W1.eff.pace), dh = Math.round(W0.eff.hr - W1.eff.hr);
      const line = `Lockere Läufe: Ø ${mmss(W0.eff.pace)}/km bei Puls ${Math.round(W0.eff.hr)}, letzte Woche ${mmss(W1.eff.pace)}/km bei ${Math.round(W1.eff.hr)}.`;
      cmp.push(line);
      if (dh <= -2 && dp <= 3) good.push(`Lockere Läufe effizienter: ${-dh} Schläge weniger Puls bei ${dp <= -3 ? 'schnellerer' : 'gleicher'} Pace.`);
      else if (dh >= HR_DELTA && dp >= -3) better.push(`Lockere Läufe mit ${dh} Schlägen mehr Puls als letzte Woche. Mögliche Gründe prüfen: Schlaf, Hitze, beginnender Infekt.`);
    }
  }
  const n = nextDays(ctx, ctx.today, offset ? 0 : W0.fatigue / Math.max(1, doneN) * 2);
  const nextTxt = offset ? `Diese Woche: ${(() => { const [m] = C.weekRange(ctx.today); const pl = C.planDays(weeksOf(ctx)).filter((d: any) => d.date >= m && d.date <= C.addDays(m, 6)).flatMap((d: any) => C.plannedSessions(ctx.state, d)); return `${pl.length} Einheiten, ${hh(pl.reduce((a: number, s: any) => a + (s.plannedMinutes || 0), 0))}`; })()}. ${n.text}` : n.text;
  const text = compose(head + (cmp.length ? '\n📊 Vergleich: ' + cmp.join(' ') : ''), good, better, nextTxt, missing, 'Kleiner Punkt: trag bei jeder Einheit Puls und Anstrengung ein, dann sehe ich Trends früher.');
  return { intent: 'review', text, options: n.opts, good, better, next: [nextTxt], missing, items: doneN };
}

/* ---------- Frage erkennen ---------- */
export function norm2(s: string): string { return String(s || '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim(); }
const ASK = /\b(wie (war|wars|wa|wahr|waren|lief|liefs|ging|gings|fandest|findest|bewertest|siehst)|wi(e)? war|war (das|der|die|es|mein|meine|dein) .*\b(gut|ok|okay|in ordnung|zu (schnell|langsam|hart|viel))|bewert\w*|feedback|analys\w*|einschaetz\w*|auswert\w*|was sagst du (zu|zum|zur)|was haeltst du (von|vom)|wie bin ich (gelaufen|gefahren|geschwommen|geradelt)|zufrieden mit|rueckblick|bilanz|na wie|vergleich\w*|wie schlage ich mich|hab ich (das )?gut)\b/;
const WHAT = /\b(training|trainig|traning|trainings|einheit|lauf|laufen|gelaufen|joggen|run|rad|radfahrt|radtour|ausfahrt|fahrt|gefahren|rolle|bike|radeln|radl|geradelt|radfahren|radfahrt|fahrrad|schwimmen|geschwommen|schwimm|kraul|kraft|krafttraining|gym|workout|woche|wochen|woch\w*|heute|gestern|vorgestern|tag|letzte|letzten|letztes|es|session|intervalle|tempolauf|longrun)\b/;
export function isReviewQuestion(raw: string): boolean {
  const j = norm2(raw);
  if (/\b(was steht|was soll|was mache|was muss|wann|warum|wieso|plan fuer|morgen|naechste|naechsten|kommende)\b/.test(j) && !/\b(wie war|vergleich|gestern|letzte woche)\b/.test(j)) return false;
  if (/\b(krank|schmerz|verschieb|streich|tausch|keine zeit|urlaub)\b/.test(j)) return false;
  if (/\bvergleich\b.*\b(woche|vorwoche|letzte)\b|\b(woche|vorwoche)\b.*\bvergleich/.test(j)) return true;
  if (/\bgenug (gemacht|trainiert)\b/.test(j)) return true;
  return ASK.test(j) && WHAT.test(j);
}
const SPORT_RE: [RegExp, string][] = [[/\b(lauf|laufen|gelaufen|joggen|jogging|run|laeufe|tempolauf|longrun)\b/, 'run'], [/\b(rad|radfahrt|radtour|ausfahrt|fahrt|gefahren|rolle|bike|radeln|radl|geradelt|velo|radfahren|fahrrad)\b/, 'bike'], [/\b(schwimm\w*|geschwommen|kraul|becken)\b/, 'swim'], [/\b(kraft|gym|krafttraining)\b/, 'strength']];
const DOWS: [RegExp, number][] = [[/\bmontag\b/, 1], [/\bdienstag\b/, 2], [/\bmittwoch\b/, 3], [/\bdonnerstag\b/, 4], [/\bfreitag\b/, 5], [/\bsamstag\b/, 6], [/\bsonntag\b/, 0]];
/* Hauptfunktion: Frage → Bewertung (oder null, wenn es keine Bewertungsfrage ist) */
export function reviewAnswer(ctx: EngineCtx, raw: string): Review | null {
  if (!isReviewQuestion(raw)) return null;
  const j = norm2(raw);
  if (/\bwoch\w*|\bvorwoche\b/.test(j)) return reviewWeek(ctx, /vergleich|letzte woche|vorwoche/.test(j), /\b(letzte|vorige|vergangene) woche\b/.test(j) && !/vergleich/.test(j) ? 1 : 0);
  const sport = (SPORT_RE.find(([re]) => re.test(j)) || [null, null])[1];
  let date: string | null = /\bvorgestern\b/.test(j) ? C.addDays(ctx.today, -2) : /\bgestern\b/.test(j) ? C.addDays(ctx.today, -1) : /\bheute\b/.test(j) ? ctx.today : null;
  if (!date) { const dw = DOWS.find(([re]) => re.test(j)); if (dw) for (let i = 0; i < 7; i++) { const d = C.addDays(ctx.today, -i); if (new Date(d + 'T12:00:00Z').getUTCDay() === dw[1]) { date = d; break; } } }
  const from = date || C.addDays(ctx.today, sport ? -13 : -6), to = date || ctx.today;
  let items = doneItems(ctx, from, to).filter(d => !sport || d.sport === sport).filter(d => d.sport !== 'rest');
  if (/\bvergleich\b/.test(j) && !items.length) return reviewWeek(ctx, true);
  if (!items.length) {
    const what = sport ? ({ run: 'Lauf', bike: 'Radfahrt', swim: 'Schwimm-Einheit', strength: 'Krafteinheit' } as any)[sport] : 'erledigte Einheit';
    const when = date === ctx.today ? 'heute' : date === C.addDays(ctx.today, -1) ? 'gestern' : date ? `am ${fmtD(date)}` : 'in den letzten Tagen';
    const open = date ? C.planDays(weeksOf(ctx)).find((d: any) => d.date === date) : null;
    const pl = open ? open.sessions.filter((s: any) => s.sport !== 'rest' && !s.cancelled && (!sport || s.sport === sport)) : [];
    return { intent: 'review', text: `Ich finde ${when} keine${what === 'Lauf' ? 'n' : ''} ${what}${pl.length ? `. Geplant war ${joinDe(pl.map((s: any) => s.title))}` : ''}. Hak die Einheit im Plan ab und trag Dauer, Puls und Gefühl ein (oder lass sie von der Uhr kommen), dann bewerte ich sie.`,
      options: pl.length ? [{ label: 'Werte eintragen', say: '', go: 'session:' + pl[0].id }] : [{ label: 'Zum Plan', say: '', go: 'plan' }], good: [], better: [], next: [], missing: ['erledigte Einheit'], items: 0 };
  }
  // ohne Datum: die letzte passende Einheit; „heute“ mit mehreren Einheiten: alle des Tages kurz
  if (!date) items = [items[items.length - 1]];
  if (items.length === 1) return reviewItem(ctx, items[0]);
  const parts = items.map(d => ({ d, r: reviewOne(ctx, d) }));
  const fat = parts.reduce((a, x) => a + x.r.fatigue, 0);
  const good = parts.flatMap(x => x.r.good.slice(0, 1).map(g => `${x.d.title}: ${g}`));
  const better = parts.flatMap(x => x.r.better.slice(0, 1).map(b => `${x.d.title}: ${b}`));
  const missing = [...new Set(parts.flatMap(x => x.r.missing))];
  const n = nextDays(ctx, to >= ctx.today ? ctx.today : to, fat);
  const text = compose(`${date === ctx.today ? 'Heute' : fmtD(date!)}: ${joinDe(parts.map(x => x.r.head.replace(/\.$/, '')))}.`, good, better, n.text, missing, fallback(parts[0].d.sport, false));
  return { intent: 'review', text, options: [...(missing.length ? [{ label: 'Werte eintragen', say: '', go: parts[0].d.custom && !(parts[0].d.st && parts[0].d.st.id === parts[0].d.key) ? 'plan' : 'session:' + parts[0].d.key }] : []), ...n.opts], good, better, next: [n.text], missing, items: parts.length };
}

/* Auftrag 47: die wichtigste Neuigkeit einer Einheit (neuer Bestwert) in einem Satz. Immer aus den aktuellen Werten: wird ein Wert
   korrigiert, rechnet die Bewertung neu und ein überholter Bestwert verschwindet. Höchstens einer, der wichtigste zuerst. */
const NEWS_OF: Record<string, [string, (v: Vals) => number | null | undefined, (x: string) => string][]> = {
  swim: [['crawl', v => v.longest, x => `${x} Kraul am Stück`], ['pull', v => v.longestPull, x => `${x} am Stück mit Pull Buoy`], ['swim400', v => (v as any).pace100, x => `${x} pro 100 m`]],
  run: [['run5k', v => v.km && v.km >= 4.9 && v.min ? v.min * 60 / v.km : null, x => `${x} pro km`], ['runLong', v => v.km, x => `längster Lauf mit ${x}`]],
  bike: [['bike20', v => v.power, x => `${x} im Schnitt`]]
};
export function sessionNews(ctx: EngineCtx, d: Done): string | null {
  const list = NEWS_OF[d.sport]; if (!list) return null;
  let series: Record<string, { date: string; v: number }[]>; try { series = storySeries(ctx, d.date); } catch (e) { return null; }
  const v = valsOf(d);
  for (const [k, of, txt] of list) {
    const own = of(v); const M = STORY_METRICS[k]; if (own == null || !(own > 0)) continue;
    const st = valueStory(series[k] || [], M.higher);
    if (st.n < 2 || !st.day || !st.prevBest || st.day.date !== d.date || !shownNewBest(st, M.fmt) || M.fmt(st.day.v) !== M.fmt(own)) continue;
    // ein längster Lauf nur, wenn er spürbar länger ist (sonst fast jede Woche)
    if (k === 'runLong' && (st.n < 4 || st.day.v < st.prevBest.v * 1.05)) continue;
    return `Neuer Bestwert: ${txt(M.fmt(st.day.v))} (vorher ${M.fmt(st.prevBest.v)}).`;
  }
  return null;
}
/* Automatisch nach einer erledigten Einheit (Engine und App). Auftrag 47: eine Nachricht – erster Absatz = Werte, ein Satz Bewertung und die
   wichtigste Neuigkeit; nach der Leerzeile die Details (beim Antippen). Der Titel der Einheit steht nur in der Überschrift.
   Einstellung „kurz“: nur der erste Absatz und der wichtigste Punkt. */
export function autoReview(ctx: EngineCtx, d: Done, mode: 'full' | 'short'): string {
  const r = reviewOne(ctx, d);
  const tidy = (l: string[]) => [...new Set(l.map(x => String(x || '').trim()).filter(Boolean))];
  const news = sessionNews(ctx, d);
  // Bestwert-Zeilen nicht doppelt (stehen in der Kernaussage)
  // nur die Zeile zum selben Wert fällt weg (Kraul und Pull Buoy sind getrennte Bestwerte)
  const sameAsNews = (x: string) => !!news && /neuer Bestwert|^Neu: /i.test(x) && /pull buoy/i.test(x) === /pull buoy/i.test(news);
  const good = tidy(r.good).filter(x => !sameAsNews(x)), better = tidy(r.better);
  // Kernaussage über die Einheit selbst, nie nur über Schlaf oder Ampel (Abhaken ohne Werte)
  const aboutDay = (x: string) => /geschlafen|Schlaf|Ampel|erholt|Ruhepuls|HFV/i.test(x);
  const verdict = r.verdict || good.find(x => !aboutDay(x)) || better[0] || 'Einheit gemacht, das zählt am meisten.';
  const rest = (l: string[], n: number) => l.filter(x => x !== verdict).slice(0, n);
  const g = rest(good, 3), b = rest(better, 2);
  const head0 = r.head.replace(/^[\s\S]*?\(((?:Mo|Di|Mi|Do|Fr|Sa|So) \d\d\.\d\d\.)\)(?:: |\.$)/, '$1: ').trim();
  // Auftrag 51 (echte Daten: Titel „Langer Lauf 70 min“, Text „Mo 23.11.: 70 min, 10 km …“): Werte, die schon im Titel der Karte
  // stehen, nicht noch einmal (jede Zahl nur einmal pro Karte)
  const inTitle = (f: string) => new RegExp(`(?:^|[^\\d,.])${f.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}(?![\\p{L}\\d])`, 'u').test(shortTitle(d.title || ''));
  const head = head0.replace(/^((?:Mo|Di|Mi|Do|Fr|Sa|So) \d\d\.\d\d\.: )(.*)\.$/, (all, day: string, list: string) => { const keep = list.split(', ').filter(f => !inTitle(f)); return keep.length ? `${day}${keep.join(', ')}.` : `${day.replace(/: $/, '')}.`; });
  const lead = [head, verdict, news || ''].filter(Boolean).join(' ');
  const block = (label: string, l: string[]) => !l.length ? '' : l.length > 1 ? `${label}:\n${l.map(x => '• ' + x).join('\n')}` : `${label}: ${l[0]}`;
  const v = valsOf(d); const n = nextDays(ctx, d.date >= ctx.today ? ctx.today : d.date, r.fatigue, d.sport);
  const more = mode === 'short' ? (b[0] ? `🔧 ${b[0]}` : '') : [block('👍 Gut', g), block('🔧 Besser', b.length || better.length ? b : [fallback(d.sport, isHardDone(d, v), v.indoor)]), `➡️ Nächste Tage: ${[...r.next, n.text].join(' ')}`,
    r.missing.length ? missingLine(r.missing) : ''].filter(Boolean).join('\n');
  const text = fmtReview([lead, more].filter(Boolean).join('\n\n'));
  // Auftrag 17: behauptete Leistungen gegen die echten Daten prüfen (gilt auch für die Bewertung in der App)
  try { return stripUnsupported(text, claimFacts(ctx, d.date)) || text; } catch (e) { return text; }
}
void kindOf;

/* Auftrag 21: Fingerabdruck der Eingaben einer Bewertung (Werte, Gefühl, Abweichung, Aufzeichnung). „Korrigiert: … geänderten Werten“
   nur, wenn sich dieser ändert. Neue Formulierungen nach einem App-Update aktualisieren die Bewertung still (kein falsches „Korrigiert“). */
export function reviewInputSig(ctx: { state: any }, key: string): string {
  const st: any = ctx.state || {};
  const custom = Object.values(st.customWorkouts || {}).flat().find((c: any) => c && c.id === key) as any;
  const s: any = (st.sessions || {})[key] || custom || {};
  const act: any = (st.activities || {})[s.activityId || key] || null;
  const pick = (x: any) => x ? { metrics: x.metrics || null, manual: x.metricsManual || null, rpe: x.rpe ?? null, feel: x.feel ?? null, deviation: x.deviation || '', asPlanned: x.asPlanned ?? null, changed: x.changed || null, completed: x.completed ?? null, skipped: !!x.skipped } : null;
  return C.hashOf(JSON.stringify([pick(s), act ? [act.id, act.min, act.km, act.avgHr, act.avgPower, act.manual || null] : null]));
}
/* Was mit einer neu gerechneten Bewertung passiert: 'same' (nichts), 'quiet' (still aktualisieren), 'corrected' (mit Hinweis) */
export function reviewChange(old: any, text: string, sig: string): 'same' | 'quiet' | 'corrected' {
  if (!old) return 'corrected';
  if (old.inputSig === sig) return (old.resultText ?? old.text) === text ? 'same' : 'quiet';
  // alte Bewertung ohne Fingerabdruck: die erste Zeile nennt Einheit, Datum und Werte – gleich = nur neue Formulierung
  // (Auftrag 47: die neue Fassung beginnt ohne Titel, mit denselben Werten)
  const first = (t: any) => { const l = String(t || '').split('\n')[0].trim().replace(/^.*?\(((?:Mo|Di|Mi|Do|Fr|Sa|So) \d\d\.\d\d\.)\): /, '$1: '); return (/^(?:Mo|Di|Mi|Do|Fr|Sa|So) \d\d\.\d\d\.: .*?\.(?=\s|$)/.exec(l) || [l])[0]; };
  if (!old.inputSig) return (old.resultText ?? old.text) === text ? 'same' : first(old.resultText ?? old.text) === first(text) ? 'quiet' : 'corrected';
  return 'corrected';
}

/* ---------- Auftrag 22: Intervalle Soll gegen Ist ----------
   Im Zielbereich? Gleichmäßig oder abfallend? Pulsanstieg über die Intervalle (Ermüdung), Erholung in den Pausen,
   Vergleich mit derselben Einheit vor 2-4 Wochen. Daraus: nächste Stufe, wiederholen oder leichter, Zonen-Hinweis.
   Nur Ist-Werte (von Hand oder Uhr) zählen; geplante Werte nie. */
export const ivThr = (p: any): IvThresholds => ivThresholds(p);
export function ivEvalOf(ctx: EngineCtx, d: Done): IvEval | null {
  if (d.sport !== 'run' && d.sport !== 'bike' && d.sport !== 'swim') return null;
  return evaluateIntervals(d.planned || { sport: d.sport }, d.st, d.act, ivThr(ctx.profile), d.sport);
}
const ivSig = (s: any) => { const t = plannedIntervals(s); return t.length ? `${s.sport}|${t.length}|${t.map(x => `${x.sec || x.m}:${x.zone}`).join(',')}` : ''; };
const ivPerfTxt = (sport: string, e: IvEval) => sport === 'run' && e.work.paceSec ? { v: e.work.paceSec, txt: `${mmss(e.work.paceSec)}/km`, lowerBetter: true } : sport === 'bike' && e.work.power ? { v: e.work.power, txt: `${e.work.power} W`, lowerBetter: false } : sport === 'swim' && e.work.pace100 ? { v: e.work.pace100, txt: `${mmss(e.work.pace100)}/100 m`, lowerBetter: true } : null;
/* Dieselbe Einheit (gleiche Intervalle) 12-35 Tage vorher, mit Ist-Werten */
export function ivEarlier(ctx: EngineCtx, d: Done): { d: Done; e: IvEval } | null {
  if (!d.planned) return null; const sig = ivSig(d.planned); if (!sig) return null;
  const list = doneItems(ctx, C.addDays(d.date, -35), C.addDays(d.date, -12)).filter(x => x.key !== d.key && x.sport === d.sport && x.planned && ivSig(x.planned) === sig)
    .map(x => ({ d: x, e: ivEvalOf(ctx, x) })).filter((x): x is { d: Done; e: IvEval } => !!x.e && x.e.done >= 1 && !!x.e.work.hr);
  return list.length ? list[list.length - 1] : null;
}
/** Auftrag 48 (Vorschlag W): Zonen-Hinweis fällig? 'faster' = schneller bei passendem Puls, 'slower' = langsamer bei passendem Puls */
export function zoneHintKind(e: IvEval | null): 'faster' | 'slower' | null {
  if (!e || !e.judged) return null;
  return e.zoneFaster >= 2 && e.zoneFaster >= e.judged / 2 ? 'faster' : e.zoneSlower >= 2 && e.zoneSlower >= e.judged / 2 ? 'slower' : null;
}
/** gleiche Sportart in den 6 Tagen davor (bzw. früher am selben Tag) schon mit Zonen-Hinweis bewertet? */
export function zoneHintRecent(ctx: EngineCtx, d: Done): boolean {
  const before = doneItems(ctx, C.addDays(d.date, -6), d.date).filter(x => x.key !== d.key && x.sport === d.sport && (x.date < d.date || (x.minute ?? 0) < (d.minute ?? 0)));
  return before.some(x => { try { return !!zoneHintKind(ivEvalOf(ctx, x)); } catch (_) { return false; } });
}
export function intervalReview(ctx: EngineCtx, d: Done): { good: string[]; better: string[]; next: string[]; fatigue: number; e: IvEval | null; lead: string | null } {
  const out = { good: [] as string[], better: [] as string[], next: [] as string[], fatigue: 0, e: null as IvEval | null, lead: null as string | null };
  const e = ivEvalOf(ctx, d); out.e = e;
  // Auftrag 48: auch ohne Soll (Extra-Einheit, eigene Sätze) – dann ohne „im Ziel“, aber mit Verlauf, Erholung und Schrittfrequenz
  if (!e || e.done + e.extra < 1 || (!e.planned && e.extra < 2)) return out;
  const n = e.planned, sp = d.sport;
  const quality = e.source === 'manual' || e.source === 'plan' ? ' (eingetragen)' : '';
  // ein Satz für das Wichtigste: im Ziel, gleichmäßig, Erholung
  const parts: string[] = [];
  if (e.judged) {
    const firstWhy = (v: string) => (e.lines.find(l => l.verdict === v) || { why: '' }).why;
    if (e.fasterEasy >= e.judged / 2 && !e.tooHard) parts.push(`${e.fasterEasy} von ${e.judged} Intervallen schneller als geplant, dabei locker`);
    else if (e.inTarget === e.judged) parts.push(`${e.judged === 1 ? 'Intervall' : `alle ${e.judged} Intervalle`} im Zielbereich${e.zoneFaster >= 2 && e.zoneFaster >= e.judged / 2 ? ' (Puls), dabei schneller als geplant' : ''}`); // Auftrag 47: kein Widerspruch zum Zonen-Hinweis
    else if (e.tooHard > e.judged / 2) { out.better.push(`${e.tooHard} von ${e.judged} Intervallen zu hart, z. B. ${firstWhy('hard')}. Im Ziel bringt es genauso viel und macht weniger müde.`); out.fatigue += 0.4; }
    else if (e.tooEasy > e.judged / 2) out.better.push(`${e.tooEasy} von ${e.judged} Intervallen unter dem Ziel, z. B. ${firstWhy('easy')}.`);
    else parts.push(`${e.inTarget} von ${e.judged} Intervallen im Zielbereich`);
  }
  // Auftrag 47: Zusatz-Intervalle zählen mit (4 statt 3 gemacht → „von Intervall 1 bis 4“)
  const all = e.done + e.extra;
  if (all >= 2 && e.fadePct != null) {
    if (e.fadePct > 5) { out.better.push(`Intervall ${all} war ${de(e.fadePct)} % schwächer als das erste: zu schnell angefangen. Die ersten bewusst etwas ruhiger.`); out.fatigue += 0.3; }
    else if (e.hrRise != null && e.hrRise >= 8 && all >= 3) { out.better.push(`Leistung gleich, aber der Puls stieg von Intervall 1 bis ${all} um ${e.hrRise} Schläge: Ermüdung. Genug trinken und die Pausen ganz locker.`); out.fatigue += 0.3; }
    else parts.push(`gleichmäßig (${e.fadePct <= 0 ? 'das letzte sogar etwas stärker' : `Abfall ${de(e.fadePct)} %`}${e.hrRise != null ? `, Puls ${e.hrRise >= 0 ? '+' : ''}${e.hrRise}` : ''})`);
  }
  if (e.recovery != null) {
    if (e.recovery >= 25) parts.push(`gute Erholung in den Pausen (Puls −${e.recovery})`);
    else if (e.recovery < 12) out.better.push(`In den Pausen fiel der Puls nur um ${e.recovery} Schläge. Pause ganz locker (gehen bzw. rollen); bleibt das so, waren die Intervalle zu hart.`);
  }
  if (parts.length) { const t = parts.join(', '); out.lead = t.charAt(0).toUpperCase() + (quality && t.endsWith(')') ? t.slice(1, -1) + ', eingetragen)' : t.slice(1) + quality) + '.'; }
  // Auftrag 36: anders gemacht als geplant (Lage, Hilfsmittel, Zone, bergauf) – so sagen, wie es war
  out.good.unshift(...ivDiffNotes(e));
  // Auftrag 37: „wie geplant“ eingetragen – gemacht, aber ohne Messwerte (kein Urteil über Tempo oder Puls)
  if (e.asPlanned) out.good.push(`${e.asPlanned === e.done ? (e.done === 1 ? 'Das Intervall' : `Alle ${e.done} Intervalle`) : `${e.asPlanned} Intervall${e.asPlanned > 1 ? 'e' : ''}`} „wie geplant“ eingetragen – ohne Messwerte kann ich zu Tempo und Puls dort nichts sagen.`);
  if (n && e.extra && !(d.done && d.done.changed)) out.good.push(`${e.extra} Intervall${e.extra > 1 ? 'e' : ''} mehr als geplant – zählt mit, die nächste Stufe richtet sich nach den geplanten.`);
  // Auftrag 48: Schrittfrequenz bzw. Trittfrequenz in den Intervallen (eingetragen oder von der Uhr)
  const cad = e.work.cad;
  if (cad && sp === 'run') { if (cad < 160) out.better.push(`Schrittfrequenz in den Intervallen ${cad}: etwas kürzere, schnellere Schritte (Richtung 165-170) schonen die Beine.`); else out.good.push(`Schrittfrequenz in den Intervallen ${cad}, passt.`); }
  if (cad && sp === 'bike') { if (cad < 75) out.better.push(`Trittfrequenz in den Intervallen ${cad}: eher niedrig, ein leichterer Gang (85-95) schont die Beine.`); else if (cad > 105) out.better.push(`Trittfrequenz in den Intervallen ${cad}: sehr hoch, ein schwererer Gang spart Puls.`); }
  if (e.short) out.better.push(`${e.short} Intervall${e.short > 1 ? 'e' : ''} abgebrochen oder deutlich kürzer. Lieber alle etwas ruhiger als das letzte abbrechen.`);
  else if (n && e.done + e.open < n) out.better.push(`${e.done} von ${n} Intervallen gemacht${quality}.`);
  else if (e.open) out.next.push(`${e.open} von ${n} Intervallen noch nicht eingetragen: in der Einheit „gemacht“ oder „ausgelassen“ antippen.`);
  // Vergleich mit derselben Einheit vor 2-4 Wochen
  const prev = ivEarlier(ctx, d);
  const a = ivPerfTxt(sp, e), b = prev ? ivPerfTxt(sp, prev.e) : null;
  if (prev && a && b && e.work.hr && prev.e.work.hr) {
    const dh = e.work.hr - prev.e.work.hr; const rel = (a.v - b.v) / b.v * (a.lowerBetter ? -1 : 1) * 100;
    const label = d.planned.title || 'Einheit';
    if (Math.abs(rel) <= 2 && dh <= -3) out.good.unshift(`${label} wie am ${fmtD(prev.d.date)}: ${sp === 'bike' ? 'gleiche Watt' : 'gleiches Tempo'} (${a.txt}) bei ${-dh} Schlägen weniger (${e.work.hr} statt ${prev.e.work.hr}). Das ist Fortschritt.`);
    else if (rel >= 2 && dh <= 2) out.good.unshift(`${label} stärker als am ${fmtD(prev.d.date)}: ${a.txt} statt ${b.txt} bei ${dh <= 0 ? 'weniger' : 'fast gleichem'} Puls (${e.work.hr} statt ${prev.e.work.hr}).`);
    else if (dh >= 5 && rel <= 1) { out.better.push(`Puls in den Intervallen ${dh} Schläge höher als am ${fmtD(prev.d.date)} bei ${rel < -2 ? 'weniger' : 'gleicher'} Leistung (${a.txt} statt ${b.txt}).`); out.fatigue += 0.4; }
  }
  // Folgen: nächste Stufe nur, wenn die Ist-Werte passen (dieselbe Regel wie die Plan-Anpassung)
  // Auftrag 57: Formen mit Stand (Familie) – nächste Einheit aus Zeit im Zielbereich, Abfall und Anstrengung (shared/familystand.keyCheck)
  const kc = d.planned ? C.keyCheckOf(ctx.state, d.planned, d.date) : null;
  if (kc && kc.next) out.next.push(kc.next);
  const v = kc ? null : d.planned && (d.planned.spec?.lib || /sweet/i.test(d.planned.title || '')) ? C.ladderVerdictOf(d.planned, d.st, d.act, { ...(ctx.profile.thresholds || {}), swim: ivThr(ctx.profile).swim }) : null;
  if (v) {
    if (v.result === 'up') out.next.push(`Nächstes Mal eine Stufe weiter (${v.why}).`);
    else if (v.result === 'fail') out.next.push(`Nächstes Mal dieselbe Stufe, etwas ruhiger; klappt es zweimal nicht, wird sie leichter (${v.why}).`);
    else out.next.push(`Nächstes Mal dieselbe Stufe wiederholen (${v.why}).`);
  }
  // Zonen-Hinweis: Tempo/Watt deutlich neben dem Ziel, der Puls passt aber. Auftrag 48 (Vorschlag W): höchstens einmal pro Woche und Sportart
  const zk = zoneHintKind(e);
  if (zk && zoneHintRecent(ctx, d)) { /* schon in den 6 Tagen davor gesagt */ }
  else if (zk === 'faster') out.next.push(`Schneller als geplant ${e.fasterEasy ? 'und dabei locker' : 'bei passendem Puls'}: Deine Zonen sind wohl veraltet. Ein Test bringt sie auf den neuen Stand.`);
  else if (zk === 'slower') out.next.push(`Bei passendem Puls warst du in ${e.zoneSlower} Intervallen langsamer als das Ziel: entweder müde oder die Zonen sind zu hoch – ein Test zeigt es.`);
  return out;
}

/* Auftrag 32: Eine Bewertung je Aufzeichnung. Kam die Aufzeichnung zuerst ohne Einheit an, bewertete der Server sie unter ihrer eigenen
   Kennung (msg-review-<Aufzeichnung>). Wird sie danach in der App zur Extra-Einheit (z. B. Kraft-Bereich gewählt), hieß die Einheit
   „act-…“ und es entstand eine zweite Bewertung. Jetzt gilt immer die Kennung der Einheit; die alte Bewertung derselben Aufzeichnung
   wird ersetzt (gleiche Position im Chat, alte gelöscht). Liefert die Kennung und die zu ersetzende alte Nachricht. */
export function reviewMsgId(state: any, d: { key: string; act?: any | null }): { id: string; old: any | null } {
  const id = 'msg-review-' + d.key;
  const msgs = (state && state.coachMsgs) || {};
  const actId = d.act && d.act.id;
  if (!actId || actId === d.key) return { id, old: null };
  const old = Object.values(msgs).find((m: any) => m && !m.deleted && m.id !== id && (m.id === 'msg-review-' + actId || (m.refs && m.refs.activityId === actId && /^msg-review-/.test(m.id)))) as any;
  return { id, old: old || null };
}
