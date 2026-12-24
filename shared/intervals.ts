/* Auftrag 22: Intervalle je Einheit (Laufen, Rad, Schwimmen, Koppel).
   - Soll: aus der Bauanleitung der Einheit (spec.steps) – jede harte Wiederholung ist ein Intervall mit Ziel (Dauer bzw. Strecke, Pace/Watt/Puls).
     Viele sehr kurze Stücke (z. B. 13×30 s) sind ein Intervall-Block. Die Soll-Werte sind nur Platzhalter, nie Ergebnis.
   - Ist: von Hand (metrics.intervals, Quelle „von Hand“) oder automatisch aus der Aufzeichnung: Runden der Uhr (Belastung/Pause),
     selbst gedrückte Runden mit Wechsel schnell/langsam, sonst harte Abschnitte aus dem Verlauf (activity.segments).
     Automatische Runden (z. B. jeder Kilometer) sind keine Intervalle (Auftrag 16). Hand gewinnt immer.
   - Zuordnung Ist → Soll: Reihenfolge bleibt, passende Dauer bzw. Strecke (Ausrichtung wie beim Textvergleich), Ein-/Auslaufen fällt weg,
     zusätzliche harte Stücke werden als „mehr als geplant“ gezeigt, fehlende als nicht gemacht, deutlich kürzere als abgebrochen.
   - Auswertung: je Intervall im Ziel / zu hart / zu locker, Ø der Intervalle (nur harte Teile), Ø der Pausen, Abfall erstes → letztes,
     Pulsanstieg, Erholung in den Pausen. Gesamtwerte der Einheit bleiben unverändert (fieldsOf). */
import * as W from './workouts';
import { HR_ZONES } from './sports';
import { testPartOf, testGuide } from './testguide';
import type { LapOut, IntervalOut } from './activity/analyze';
import { isAutoLaps, lapKinds } from './activity/structure';
import { swimBase, type Profile } from './profile';
import { localDate } from './tz';
import { hasWattMeter } from './bikespeed';
import { mmss as mmssI } from './i18n'; // Auftrag 54: eine Stelle für Minuten:Sekunden (vorher „1:60“)

export type IvSport = 'run' | 'bike' | 'swim';
/** Ein eingetragenes bzw. gemessenes Intervall (mit der Pause danach). Alle Werte optional. */
export interface IvRow {
  sec?: number | null; m?: number | null; hr?: number | null; maxHr?: number | null;
  /** Laufen: Pace m:ss pro km */ pace?: string | null;
  /** Rad: Watt und km/h */ power?: number | null; speed?: number | null;
  /** Schwimmen: Pace m:ss pro 100 m, Züge pro Bahn */ pace100?: string | null; spl?: number | null;
  /** Laufen Schritte/min, Rad Umdrehungen/min */ cad?: number | null;
  rpe?: number | null; note?: string | null;
  /** Auftrag 48: weitere Werte (shared/partfields): Schrittlänge (m), Bodenkontakt (ms), Höhenmeter, NP, SWOLF */ strideLen?: number | null; gct?: number | null; ascent?: number | null; np?: number | null; swolf?: number | null;
  /** Pause nach dem Intervall: Dauer und Puls am Ende der Pause (Erholung) */
  restSec?: number | null; restHr?: number | null;
  /** von Hand: abgebrochen */ aborted?: boolean;
  /** Auftrag 50: aus mehreren Stücken der Uhr mit kurzer Pause (z. B. [50, 25, 25] m) und die Summe dieser kurzen Pausen (s) */ parts?: (number | null)[]; inPause?: number;
  /* Auftrag 36: was wirklich gemacht wurde (je Wiederholung; der Satz setzt sie für alle seine Wiederholungen).
     title: eigener Titel; stroke: Lage bzw. Art (Schwimmen); gear: Hilfsmittel ([] = ausdrücklich keine); zone: tatsächliche Zone;
     type: Art (Laufen/Rad: bergauf, Fahrtspiel, Steigerung …); terrain: Untergrund bzw. Gelände.
     set: Satz-Kennung (zusammengehörende Wiederholungen); ti: Index des Soll-Intervalls (null = zusätzlich). Fehlt ti, gilt die Reihenfolge. */
  title?: string | null; stroke?: IvStroke | null; gear?: string[] | null; zone?: number | null; type?: string | null; terrain?: string | null;
  /** Auftrag 50: Übung (Schwimmen): normal, Technik, Beine, Arme – getrennt von der Lage. Fehlt sie, gilt die alte Lage („drill“/„kick“) bzw. der Plan. */
  drill?: IvDrill | null;
  set?: number | null; ti?: number | null;
  /** Auftrag 46: Herkunft von Strecke, Zeit und Tempo (shared/triple) und „Widerspruch so lassen“ */ by?: Record<string, 'u' | 'c' | 'p'>; tok?: boolean;
  /** Auftrag 46: vom Nutzer als „ausgelassen“ markiert (leer ohne skip heißt „nicht eingetragen“) */ skip?: boolean;
  /** Auftrag 37: mit „Wie geplant gemacht“ aus dem Soll gefüllt (nicht gemessen) – zählt als gemacht, aber nie als Messwert für Tempo/Scores */
  plan?: boolean;
  /** Auftrag 38: lockerer Teil (aus einem lockeren Hauptteil-Schritt, kein Intervall); full = Liste enthält die ganze Einheit (ab 3.26, auch die lockeren Teile);
      sep = eigener Satz (Frage „Zu Satz X hinzufügen?“ mit Nein beantwortet) */
  steady?: boolean; full?: boolean; sep?: boolean;
}
export type IvStroke = 'crawl' | 'breast' | 'back' | 'fly' | 'im' | 'drill' | 'kick';
/** Alle gespeicherten Werte der Lage (bis 3.37 standen Technikübung und Beine mit in der Lage) – nur noch zum Lesen alter Einträge */
export const IV_STROKES: [IvStroke, string][] = [['crawl', 'Kraul'], ['breast', 'Brust'], ['back', 'Rücken'], ['fly', 'Delfin'], ['im', 'Lagen'], ['drill', 'Technikübung'], ['kick', 'Beine']];
/* Auftrag 50: Lage und Übung getrennt. Lage = wie geschwommen wird, Übung = was geübt wird. Alte Einträge werden beim Lesen umgedeutet
   („Technikübung“ → Kraul + Technik, „Beine“ → Kraul + Beine); gespeichert bleibt, was da ist. */
export type IvLage = 'crawl' | 'breast' | 'back' | 'fly' | 'im';
export type IvDrill = 'normal' | 'tech' | 'kick' | 'arms';
export const IV_LAGEN: [IvLage, string][] = [['crawl', 'Kraul'], ['breast', 'Brust'], ['back', 'Rücken'], ['fly', 'Delfin'], ['im', 'Lagen']];
export const IV_DRILLS: [IvDrill, string][] = [['normal', 'normal'], ['tech', 'Technik'], ['kick', 'Beine'], ['arms', 'Arme']];
export const IM_HINT = 'Lagen heißt: Delfin, Rücken, Brust und Kraul nacheinander.';
/** Lage eines gespeicherten Werts (alte Werte „drill“/„kick“ waren Kraul) */
export const lageOf = (s: string | null | undefined): IvLage | null => !s ? null : s === 'drill' || s === 'kick' ? 'crawl' : (IV_LAGEN.some(x => x[0] === s) ? s as IvLage : null);
/** Übung aus einem alten Lage-Wert (null = sagt nichts) */
export const legacyDrill = (s: string | null | undefined): IvDrill | null => s === 'drill' ? 'tech' : s === 'kick' ? 'kick' : null;
/** Übung aus der Art im Plan (Schritt-Modus) */
export const modeToDrill = (mode: string | null | undefined): IvDrill | null => mode === 'drill' ? 'tech' : mode === 'kick' ? 'kick' : null;
/** Übung, die tatsächlich gilt: eigene Angabe, sonst aus den Hilfsmitteln (Kickboard → Beine, Pull Buoy → Arme), sonst normal */
export function drillEff(drill: IvDrill | null | undefined, gear: string[] | null | undefined): IvDrill {
  if (drill && drill !== 'normal') return drill;
  const g = gear || [];
  if (!drill && g.includes('board')) return 'kick';
  if (!drill && g.includes('buoy')) return 'arms';
  return 'normal';
}
/** Schlüssel für Auswertung und Tempo (wie bisher): kick, drill (Technik), pull (Kraul Arme bzw. mit Pull Buoy) oder die Lage */
export function swimKey(lage: string | null | undefined, drill: IvDrill | null | undefined, gear: string[] | null | undefined): string {
  const g = gear || []; const l = lageOf(lage) || 'crawl'; const d = drill || legacyDrill(lage);
  if (d === 'kick' || g.includes('board')) return 'kick';
  if (d === 'tech') return 'drill';
  if (l === 'crawl' && (d === 'arms' || g.includes('buoy'))) return 'pull';
  return l;
}
const LAGE_NAME: Record<string, string> = { crawl: 'Kraul', breast: 'Brust', back: 'Rücken', fly: 'Delfin', im: 'Lagen' };
/** Name aus Lage und Übung: Kraul, Brust, „Technikübung“ bzw. „Beine“ (Kraul, wie bisher), „Brust-Beine“, „Rücken-Technik“, „Kraul Arme“.
    Arme mit Pull Buoy und Beine mit Kickboard sagt schon das Hilfsmittel. */
export function artLabel(lage: string | null | undefined, drill: IvDrill | null | undefined, gear?: string[] | null): string {
  const l = lageOf(lage); const d = drill || legacyDrill(lage) || 'normal'; const g = gear || [];
  if (!l) return d === 'tech' ? 'Technikübung' : d === 'kick' ? 'Beine' : '';
  const n = LAGE_NAME[l];
  if (d === 'tech') return l === 'crawl' ? 'Technikübung' : `${n}-Technik`;
  if (d === 'kick') return l === 'crawl' ? 'Beine' : `${n}-Beine`;
  if (d === 'arms') return g.includes('buoy') ? n : `${n} Arme`;
  return n;
}
/** Auftrag 50: wie viele Meter jemand je Lage selbst eingetragen hat (Wiederholungen und Abschnitte, nie aus dem Plan) */
export function lageUsage(recs: any[]): Record<string, number> {
  const out: Record<string, number> = {};
  const add = (st: any, m: any) => { const l = lageOf(st); const v = Number(m); if (l) out[l] = (out[l] || 0) + (v > 0 && v < 20000 ? v : 25); };
  (recs || []).forEach(rec => {
    const mt = rec && rec.metrics; if (!mt) return;
    (Array.isArray(mt.intervals) ? mt.intervals : []).forEach((r: any) => { if (r && !r.plan && r.stroke) add(r.stroke, r.m); });
    (Array.isArray(mt.sections) ? mt.sections : []).forEach((r: any) => { if (r && !r.plan && r.stroke) add(r.stroke, r.meters); });
  });
  return out;
}
/** Auftrag 50: Reihenfolge der Lagen in der Auswahl – die selbst genutzten zuerst (wer nur Brust schwimmt, sieht Brust oben), sonst wie immer */
export function lagenOrder(used: Record<string, number> | null | undefined): [IvLage, string][] {
  const u = used || {}; const pos = (k: string) => IV_LAGEN.findIndex(x => x[0] === k);
  return [...IV_LAGEN].sort((a, b) => (u[b[0]] || 0) - (u[a[0]] || 0) || pos(a[0]) - pos(b[0]));
}
export const IV_GEAR: [string, string][] = [['buoy', 'Pull Buoy'], ['board', 'Kickboard'], ['paddles', 'Paddles'], ['fins', 'Flossen']];
export const IV_TYPES: Record<'run' | 'bike', [string, string][]> = {
  run: [['flat', 'normal'], ['hill', 'bergauf'], ['fartlek', 'Fahrtspiel'], ['strides', 'Steigerung'], ['tempo', 'Tempo/Schwelle'], ['race', 'Wettkampftempo']],
  bike: [['flat', 'normal'], ['hill', 'bergauf'], ['sprint', 'Sprint'], ['lowcad', 'niedrige Trittfrequenz'], ['tempo', 'Schwelle/Sweet Spot']]
};
export const IV_TERRAIN: Record<'run' | 'bike', [string, string][]> = {
  run: [['road', 'Straße'], ['track', 'Bahn'], ['trail', 'Gelände/Trail'], ['treadmill', 'Laufband']],
  bike: [['flat', 'flach'], ['hilly', 'hügelig'], ['indoor', 'Rolle']]
};
export const strokeLabel = (k: string | null | undefined): string => (IV_STROKES.find(x => x[0] === k) || [null, ''])[1];
export const gearLabel = (k: string): string => (IV_GEAR.find(x => x[0] === k) || [null, k === 'snorkel' ? 'Schnorchel' : k])[1];
export const typeLabel = (sport: string, k: string | null | undefined): string => ((IV_TYPES as any)[sport] || []).find((x: any) => x[0] === k)?.[1] || '';
export const terrainLabel = (sport: string, k: string | null | undefined): string => ((IV_TERRAIN as any)[sport] || []).find((x: any) => x[0] === k)?.[1] || '';
export interface IvTarget {
  /** fortlaufend 0 … */ i: number;
  /** Satz (Schritt der Einheit) und Wiederholung darin */ set: number; rep: number; reps: number;
  sec: number | null; m: number | null; zone: number; restSec: number | null; mode?: string | null;
  label: string;
  /** Zielbereiche: Pace s/km [schnell, langsam], Watt [lo, hi], km/h [lo, hi], Pace s/100 m [schnell, langsam], Puls [lo, hi] */
  pace?: [number, number] | null; power?: [number, number] | null; speed?: [number, number] | null; pace100?: [number, number] | null; hr?: [number, number | null] | null;
  /** RPE-Ziel */ rpe: [number, number];
  /** Auftrag 36: geplante Lage und Hilfsmittel (Schwimmen); Auftrag 50: Übung getrennt (Technik, Beine) */ stroke?: IvStroke | null; gear?: string[]; drill?: IvDrill | null;
  /** Auftrag 38: lockerer Teil des Hauptteils (kein Intervall), Ausführung statt Zahlen (kurz/bergauf), bergauf, eigener Titel */
  steady?: boolean; cue?: string; hill?: boolean; title?: string;
  /** Auftrag 49: Test-Teil (Buchstabe), Soll ohne festen Wert („max. am Stück“), offen = so weit bzw. so lange wie möglich */ test?: string; testSize?: string; open?: boolean;
}
export type IvVerdict = 'ok' | 'hard' | 'easy' | 'short' | 'missing' | 'plan' | null;
export interface IvLine { target: IvTarget | null; row: IvRow | null; verdict: IvVerdict; why: string; extra: boolean; done: boolean;
  /** Auftrag 47: zusätzliche Wiederholung, die einem geplanten Satz gleicht (wird gegen dessen Ziel bewertet) */ like?: boolean;
  /** Tempo/Watt außerhalb des Ziels, Puls aber im Ziel: eher stimmen die Zonen nicht (faster = schneller als geplant) */ zone?: 'faster' | 'slower'; /** Auftrag 46: schneller als geplant und dabei locker (Puls unter der Zielzone bzw. leichtes Gefühl) */ easy?: boolean;
  /** Auftrag 36: tatsächlich gemacht (Lage, Hilfsmittel, Zone, Art, Titel) und was davon vom Plan abweicht */ attrs?: IvAttrs; diff?: string[] }
export type IvSource = 'manual' | 'plan' | 'watch' | 'laps' | 'stream' | 'icu' | 'none';
export interface IvEval {
  sport: IvSport; source: IvSource; planned: number; done: number; extra: number; missing: number; short: number;
  /** Auftrag 46: davon nur nicht eingetragen (weder gemacht noch ausgelassen) */ open: number;
  inTarget: number; tooHard: number; tooEasy: number; judged: number;
  /** Auftrag 37: „wie geplant“ eingetragen (ohne Messwerte) */ asPlanned: number;
  /** Intervalle mit Tempo/Watt neben dem Ziel bei passendem Puls */ zoneFaster: number; zoneSlower: number; /** davon locker */ fasterEasy: number;
  lines: IvLine[];
  /** Ø nur über die harten Teile */ work: { sec: number | null; hr: number | null; maxHr: number | null; paceSec: number | null; power: number | null; speed: number | null; pace100: number | null; cad: number | null; rpe: number | null };
  /** Ø der Pausen */ rest: { sec: number | null; hr: number | null };
  /** Leistung letztes gegen erstes Intervall in % (positiv = schwächer) */ fadePct: number | null;
  /** Puls letztes gegen erstes Intervall (Schläge) */ hrRise: number | null;
  /** Puls fällt in den Pausen um … Schläge (Ø) */ recovery: number | null;
}

const RPE_ZONE: Record<number, [number, number]> = { 1: [1, 3], 2: [2, 4], 3: [5, 6], 4: [7, 8], 5: [8, 10] };
const num = (v: any): number | null => { if (v == null || v === '') return null; const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };
export const paceToSec = (v: any): number | null => { const m = /^(\d{1,2})[:.,](\d{2})$/.exec(String(v == null ? '' : v).trim()); return m && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; };
export const secToPace = (s: number | null | undefined): string => s == null || !Number.isFinite(s) ? '' : mmssI(s);
const avg = (a: (number | null | undefined)[]): number | null => { const v = a.filter((x): x is number => x != null && Number.isFinite(x)); return v.length ? v.reduce((x, y) => x + y, 0) / v.length : null; };
const wavg = (a: { v: number | null | undefined; w: number }[]): number | null => { const v = a.filter(x => x.v != null && Number.isFinite(x.v) && x.w > 0) as { v: number; w: number }[]; const sw = v.reduce((s, x) => s + x.w, 0); return sw ? v.reduce((s, x) => s + x.v * x.w, 0) / sw : null; };
const r0 = (x: number | null) => (x == null ? null : Math.round(x));
const r1 = (x: number | null) => (x == null ? null : Math.round(x * 10) / 10);
const minTxt = (sec: number) => sec < 60 ? `${Math.round(sec)} s` : sec % 60 ? `${mmssI(sec)} min` : `${sec / 60} min`;

/* ---------- Soll aus dem Plan ---------- */
export interface IvThresholds { lthrRun?: number | null; lthrBike?: number | null; ftp?: number | null; runThrSec?: number | null; css?: number | null; powerMeter?: boolean;
  /** Auftrag 46: Schwimm-Tempo der Person, dieselbe Quelle wie Plan und Anleitung (shared/profile swimBase) */ swim?: { css: number | null; breast100: number; crawl100: number | null; pull100?: number } | null }
/** Auftrag 46: Schwellen für Ablauf, Bewertung, Scores und Coach an einer Stelle (vorher drei Kopien, die auch eine nur grob geschätzte CSS
    nahmen, während die Anleitung mit dem eigenen Kraul-Tempo rechnete: 2:54–3:02 statt 2:39). */
export function ivThresholds(p: Profile | any, today: string = localDate()): IvThresholds {
  const th: any = (p && p.thresholds) || {}; const swim = p && p.thresholds ? swimBase(p, today) : null;
  return { lthrRun: th.lthrRun, lthrBike: th.lthrBike, ftp: p && p.thresholds && hasWattMeter(p) ? th.ftp : null, runThrSec: th.thresholdPaceRunSec, css: swim ? swim.css : null, swim };
}
function liveCtx(spec: W.Spec, thr: IvThresholds): W.PaceCtx {
  const ctx: W.PaceCtx = { ...(spec.ctx || {}) };
  if (thr.runThrSec) ctx.runThrSec = thr.runThrSec;
  if (thr.ftp) ctx.ftp = thr.ftp;
  if (thr.lthrRun) ctx.lthrRun = thr.lthrRun;
  if (thr.lthrBike) ctx.lthrBike = thr.lthrBike;
  if (thr.swim) Object.assign(ctx, thr.swim); else if (thr.css) ctx.css = thr.css;
  return ctx;
}
const SWIM_SET_MODES = new Set(['crawl', 'pull', 'breast', 'mixed']);
/** Ist ein Schritt ein Intervall? Laufen/Rad: Hauptteil ab Zone 3. Schwimmen: Hauptteil-Serien (Kraul, Pull, Brust) mit Wiederholungen oder ab Zone 3. */
function isIvStep(spec: W.Spec, s: W.Step): boolean {
  if (s.part !== 'main' || s.walkOnly) return false;
  if (spec.sport === 'swim') return !!s.m && SWIM_SET_MODES.has(s.mode || 'crawl') && ((s.reps || 1) >= 2 || (s.zone || 2) >= 3);
  if (spec.sport !== 'run' && spec.sport !== 'bike') return false;
  return !!s.min && (s.zone || 2) >= 3;
}
/* Auftrag 38: „Ablauf enthält die ganze Einheit“. Vorher fehlten lockere Hauptteile (z. B. „20 min locker Z2“ vor den Hügelsprints) im
   Ablauf, weil nur Schritte ab Zone 3 Intervalle wurden – die Summe stimmte nicht. Jetzt wird jeder Hauptteil-Schritt ein Ziel, sobald der
   Hauptteil aus mehr als einem Schritt besteht (gleichmäßige Einheiten mit genau einem Hauptteil bleiben der Abschnitt „Hauptteil“ mit der
   Erkennung aus der Uhr). Lockere Teile tragen steady: true – sie werden gegen ihre eigene Zone bewertet, zählen aber nicht als „Intervall“
   (Ø der Intervalle, Abfall, Anzahl im Ziel, Scores). Schwimm-Technik (Übungen, Beine) bleibt im Abschnitt „Technik“.
   Damit gespeicherte Zuordnungen (ti) gültig bleiben, stehen die neuen lockeren Ziele HINTER den bisherigen; die Reihenfolge der Einheit
   liefert stepOrder(). */
function isSteadyStep(spec: W.Spec, s: W.Step): boolean {
  if (s.part !== 'main' || s.walkOnly || s.walkMin || isIvStep(spec, s)) return false;
  if (spec.sport === 'swim') return !!s.m && (SWIM_SET_MODES.has(s.mode || 'crawl') || s.mode === 'easy');
  return (spec.sport === 'run' || spec.sport === 'bike') && !!s.min;
}
/** Ziele in der Reihenfolge der Einheit (Schritt, dann Wiederholung) */
export function stepOrder(targets: IvTarget[]): IvTarget[] { return [...targets].sort((a, b) => a.set - b.set || a.rep - b.rep); }
/** nur die harten Wiederholungen (Intervalle im engeren Sinn) */
export const hardTargets = (targets: IvTarget[]) => targets.filter(t => !t.steady);
/** Titel eines lockeren Teils aus der Notiz („Lauf-ABC“) */
function steadyTitle(s: W.Step): string | null {
  const n = String(s.note || '');
  if (/^lauf-abc/i.test(n)) return 'Lauf-ABC';
  return null;
}
export function plannedIntervals(session: any, thr: IvThresholds = {}): IvTarget[] {
  const spec: W.Spec | null = session && session.spec;
  if (!spec || !Array.isArray(spec.steps) || !(spec.sport === 'run' || spec.sport === 'bike' || spec.sport === 'swim')) return [];
  if (spec.kind === 'runwalk' || spec.kind === 'race') return [];
  const ctx = liveCtx(spec, thr);
  const lthr = spec.sport === 'bike' ? ctx.lthrBike : ctx.lthrRun;
  const out: IvTarget[] = [];
  // Hauptteil aus mehreren Schritten (ohne Schwimm-Technik): dann gehören auch die lockeren Schritte in den Ablauf
  const withSteady = spec.steps.filter(s => isIvStep(spec, s) || isSteadyStep(spec, s)).length >= 2;
  const mk = (s: W.Step, si: number, steady: boolean) => {
    const zone = Math.max(1, Math.min(5, s.zone || (steady ? 2 : 3)));
    const reps = Math.max(1, s.reps || 1);
    const hrZ = HR_ZONES[zone - 1];
    // Auftrag 38: kurze Wiederholungen ohne Puls-Ziel, bergauf ohne Tempo-Ziel, dafür Ausführung und Gefühl
    const short = W.isShortRep(spec, s), hill = W.isHillStep(spec, s);
    const cue = W.repCue(spec, s); const cueRpe = W.repCueRpe(spec, s); const ttl = steadyTitle(s);
    const hr: [number, number | null] | null = lthr && spec.sport !== 'swim' && !short ? [Math.round(lthr * hrZ.low / 100), hrZ.high >= 999 ? null : Math.round(lthr * hrZ.high / 100)] : null;
    let pace: [number, number] | null = null, power: [number, number] | null = null, speed: [number, number] | null = null, pace100: [number, number] | null = null;
    // Auftrag 52: Wettkampftempo aus der Zieldistanz (VDOT), sonst aus der Zone
    if (spec.sport === 'run' && ctx.runThrSec && !hill) pace = W.racePaceRange(spec, s) || W.runPaceRange(ctx, zone);
    if (spec.sport === 'bike') {
      power = W.powerRange({ kind: spec.kind, ctx }, zone);
      if (ctx.bikeKmh && !ctx.indoor && !hill) { const v = W.bikeKmh(ctx, zone); speed = [Math.round(v * 0.95 * 10) / 10, Math.round(v * 1.05 * 10) / 10]; }
    }
    if (spec.sport === 'swim') { const p = W.swimPace(ctx, zone, (s.mode === 'easy' ? 'crawl' : s.mode || 'crawl') as W.StrokeMode, s.gear || []); pace100 = [p - 4, p + 4]; }
    const gearP = spec.sport === 'swim' ? [...new Set([...(s.gear || []), ...(s.mode === 'pull' ? ['buoy'] : [])])] : [];
    // Auftrag 49: Test-Teil – kein festes Soll (Pace, Watt, Puls), offene Teile auch ohne feste Strecke bzw. Zeit; markiert mit Buchstabe
    const tp = spec.kind === 'test' ? testPartOf({ ...session, spec }, si) : null;
    if (tp) { pace = power = speed = pace100 = null; }
    const base = { set: si, zone, mode: s.mode || null, pace, power, speed, pace100, hr: tp ? null : hr, rpe: tp ? [1, 10] as [number, number] : cueRpe || RPE_ZONE[zone], ...(spec.sport === 'swim' ? { stroke: modeToStroke(s.mode), drill: modeToDrill(s.mode), gear: gearP } : {}),
      ...(steady && !tp ? { steady: true } : {}), ...(cue && !tp ? { cue } : {}), ...(hill ? { hill: true } : {}), ...(ttl ? { title: ttl } : {}), ...(tp ? { test: tp.letter, testSize: tp.size, open: tp.open } : {}) };
    if (tp) {
      const openM = tp.open && spec.sport === 'swim', openSec = tp.open && (/^run\.5k|^bike\.ramp/.test(String((testGuide({ ...session, spec }) || {}).key || '')));
      for (let k = 0; k < reps; k++) out.push({ ...base, i: out.length, rep: k, reps, sec: spec.sport === 'swim' || openSec ? null : Math.round((s.min || 0) * 60), m: openM ? null : spec.sport === 'swim' ? s.m || null : /5k/.test(String(spec.testKind || '')) ? 5000 : null,
        restSec: k === reps - 1 ? null : spec.sport === 'swim' ? s.restSec || null : Math.round((s.restMin || 0) * 60) || null, label: tp.size });
      return;
    }
    // viele sehr kurze Stücke (30/15, 20×25 m): ein Block statt vieler Zeilen
    const micro = spec.sport === 'swim' ? reps > 10 && (s.m || 0) <= 50 : reps > 8 && (s.min || 0) < 1;
    if (micro) {
      const sec = spec.sport === 'swim' ? null : Math.round(reps * (s.min || 0) * 60 + (reps - 1) * (s.restMin || 0) * 60);
      out.push({ ...base, i: out.length, rep: 0, reps: 1, sec, m: spec.sport === 'swim' ? reps * (s.m || 0) : null, restSec: null,
        label: spec.sport === 'swim' ? `${reps}×${s.m} m` : `${reps}×${minTxt((s.min || 0) * 60)}${s.restMin ? ` / ${minTxt(s.restMin * 60)}` : ''}` });
      return;
    }
    for (let k = 0; k < reps; k++) {
      const last = k === reps - 1;
      const restSec = spec.sport === 'swim' ? (last ? null : s.restSec || null) : last ? null : Math.round(((s.restMin || 0) + (s.walkMin || 0)) * 60) || null;
      out.push({ ...base, i: out.length, rep: k, reps, sec: spec.sport === 'swim' ? null : Math.round((s.min || 0) * 60), m: s.m || null, restSec,
        label: spec.sport === 'swim' ? `${s.m} m${s.mode === 'pull' ? ' Pull Buoy' : s.mode === 'breast' ? ' Brust' : ''}` : minTxt((s.min || 0) * 60) });
    }
  };
  spec.steps.forEach((s, si) => { if (isIvStep(spec, s)) mk(s, si, false); });
  if (out.length > 40) out.length = 40;
  if (withSteady) spec.steps.forEach((s, si) => { if (isSteadyStep(spec, s)) mk(s, si, true); });
  // Auftrag 49: Test-Teile in der Reihenfolge A, B, C (der offene Teil „max. am Stück“ ist ein Dauer-Stück und stand sonst am Ende)
  if (out.some(t => t.test)) { out.sort((a, b) => a.set - b.set || (a.rep || 0) - (b.rep || 0)); out.forEach((t, i) => { t.i = i; }); }
  return out;
}

/* ---------- Auftrag 36: tatsächlich gemachte Art, Lage, Hilfsmittel ---------- */
export function modeToStroke(mode: string | null | undefined): IvStroke {
  // Auftrag 50: Technik und Beine sind eine Übung, die Lage dazu ist Kraul (modeToDrill)
  return mode === 'breast' ? 'breast' : mode === 'mixed' ? 'im' : 'crawl';
}
/** Lage + Hilfsmittel → Schwimm-Art der Pace-Rechnung (W.swimPace) */
export function strokeToMode(stroke: IvStroke | null | undefined, gear: string[], drill?: IvDrill | null): W.StrokeMode {
  const d = drill || legacyDrill(stroke);
  if (d === 'kick') return 'kick'; if (d === 'tech') return 'drill';
  if (stroke === 'crawl' || !stroke) return gear.includes('buoy') || d === 'arms' ? 'pull' : 'crawl';
  return stroke === 'breast' ? 'breast' : stroke === 'kick' ? 'kick' : stroke === 'drill' ? 'drill' : 'mixed';
}
export interface IvAttrs { title: string; stroke: IvStroke | null; /** Auftrag 50: Übung, die gilt (drillEff), und ob sie ausdrücklich angegeben ist (eigene bzw. geplante) */ drill?: IvDrill; drillSet?: boolean; gear: string[]; zone: number | null; type: string | null; terrain: string | null; known: boolean; ownTitle: boolean }
const sizeTxt = (x: { sec?: number | null; m?: number | null } | null | undefined, swim: boolean) => !x ? '' : swim ? (x.m ? x.m + ' m' : '') : x.sec ? minTxt(x.sec) : x.m ? x.m + ' m' : '';
/* Auftrag 47: Laufen/Rad nach Strecke – „4 × 600 m“ statt „4 × 3:06 min“, die Zeit ist das Ergebnis. Nach Strecke heißt: selbst eingetragene
   oder gemessene Strecke (nie eine berechnete bzw. aus dem Plan). Gemessen zählt nur eine glatte Strecke, die gleichmäßiger ist als die Zeit;
   wer nach Zeit trainiert (3 min, Uhr misst 577 m), behält den Namen nach der Zeit. Schwimmen heißt immer nach der Strecke. */
export const distTxt = (m: number): string => (m >= 1000 ? `${String(Math.round(m / 10) / 100).replace('.', ',')} km` : `${Math.round(m)} m`);
export function byDistance(rows: (IvRow | null | undefined)[], t: IvTarget | null | undefined, sport: string): { m: number; txt: string } | null {
  if (sport === 'swim') return null;
  const l = rows.filter((r): r is IvRow => !!r && !r.plan && hasIst(r)); if (!l.length) return null;
  const ms = l.map(r => (r.by && (r.by.m === 'c' || r.by.m === 'p') ? null : num(r.m)));
  if (ms.some(m => m == null || m < 50)) return null;
  const secs = l.map(r => num(r.sec)); const typed = l.every(r => r.by && r.by.m === 'u'), noTime = secs.every(x => !x);
  const snap = (m: number) => { const s = m < 1000 ? 50 : 100; return Math.round(m / s) * s; };
  const val = ms.map(m => (typed || noTime ? m! : snap(m!)));
  if (!typed && !noTime) {
    if (ms.some((m, i) => Math.abs(m! - val[i]) > Math.min(10, m! * 0.012))) return null;
    const same = new Set(val).size === 1; const S = secs.filter((x): x is number => !!x);
    const spread = (a: number[]) => (Math.max(...a) - Math.min(...a)) / (a.reduce((x, y) => x + y, 0) / a.length);
    if (l.length >= 2 && same) { if (S.length >= 2 && spread(S) <= spread(ms as number[])) return null; }
    else if (S.every(x => (t && t.sec && Math.abs(x - t.sec) <= Math.max(3, t.sec * 0.02)) || x % 30 === 0)) return null;
  }
  const lo = Math.min(...val), hi = Math.max(...val); const cnt = new Map<number, number>(); val.forEach(v => cnt.set(v, (cnt.get(v) || 0) + 1));
  return { m: [...cnt.entries()].sort((a, b) => b[1] - a[1])[0][0], txt: lo === hi ? distTxt(lo) : `${distTxt(lo).replace(hi < 1000 || lo >= 1000 ? / k?m$/ : /$^/, '')}–${distTxt(hi)}` };
}
/** Dauer einer Lauf-/Rad-Wiederholung: eingetragen, sonst aus Strecke und Tempo (eigenes, sonst Ziel) */
export function rowSec(r: IvRow, t: IvTarget | null | undefined, sport: string): number | null {
  const s = num(r.sec); if (s) return s; const m = num(r.m); if (!m || sport === 'swim') return null;
  const mid = (a?: [number, number] | null) => (a ? (a[0] + a[1]) / 2 : null);
  if (sport === 'run') { const p = paceToSec(r.pace) ?? mid(t && t.pace); return p ? Math.round(m / 1000 * p) : null; }
  const v = num(r.speed) ?? mid(t && t.speed); return v ? Math.round(m / (v / 3.6)) : null;
}
/** Was wurde in dieser Wiederholung gemacht? Eigene Angaben zuerst, sonst der Plan. known = Lage ist bekannt (eingetragen oder geplant). */
export function ivAttrs(row: IvRow | null | undefined, t: IvTarget | null | undefined, sport: string): IvAttrs {
  const r: IvRow = row || {};
  const swim = sport === 'swim';
  const stroke = swim ? (lageOf(r.stroke) || lageOf(t && t.stroke) || null) : null;
  const gear = swim ? (Array.isArray(r.gear) ? r.gear.filter(Boolean) : (t && t.gear) || []) : [];
  // Auftrag 50: Übung – eigene Angabe; ein alter Eintrag mit eigener Lage sagt sie mit („Beine“ → Beine, „Kraul“ → normal); sonst der Plan
  const dRaw: IvDrill | null = !swim ? null : r.drill ? r.drill : r.stroke ? legacyDrill(r.stroke) : t ? (t.drill || legacyDrill(t.stroke)) : null;
  const zone = r.zone != null && r.zone >= 1 && r.zone <= 5 ? r.zone : t ? t.zone : null;
  const type = !swim ? (r.type || (t && t.hill ? "hill" : null)) : null, terrain = !swim ? (r.terrain || null) : null;
  const known = !swim || !!stroke;
  const bd = swim ? null : byDistance([r], t, sport);
  const size = bd ? bd.txt : sizeTxt(swim ? (r.m ? r : t) : (r.sec || r.m ? r : t), swim);
  const auto = swim ? [size, artLabel(stroke, dRaw, gear), gear.length ? 'mit ' + gear.map(gearLabel).join(' und ') : ''].filter(Boolean).join(' ')
    : [size, t && t.title && !r.type && (r.zone == null || r.zone === t.zone) ? t.title : '', type && type !== 'flat' ? typeLabel(sport, type) : '', zone ? 'Zone ' + zone : ''].filter(Boolean).join(' ');
  const own = !!(r.title && String(r.title).trim());
  return { title: own ? String(r.title).trim() : auto || (t ? t.label : ''), stroke, ...(swim ? { drill: drillEff(dRaw, gear), drillSet: !!dRaw } : {}), gear, zone, type, terrain, known, ownTitle: own };
}
/** Auftrag 50: Übung im Plan (ausdrücklich bzw. aus den Hilfsmitteln) */
export const tDrill = (t: IvTarget | null | undefined): { raw: IvDrill | null; eff: IvDrill } => { const raw = t ? (t.drill || legacyDrill(t.stroke)) : null; return { raw, eff: drillEff(raw, t ? t.gear : []) }; };
/** Was weicht vom Plan ab („mit Pull Buoy statt ohne Hilfsmittel“, „Brust statt Kraul“, „Zone 3 statt 4“, „bergauf“) */
export function ivDiff(a: IvAttrs, t: IvTarget | null, sport: string): string[] {
  if (!t) return [];
  const out: string[] = [];
  if (sport === 'swim') {
    // Auftrag 50: Lage und Übung zusammen benennen („Brust statt Kraul“, „Kraul statt Beine“, „Brust-Beine statt Beine“)
    const tw = tDrill(t); const la = artLabel(a.stroke, a.drillSet ? a.drill : null, a.gear), lt = artLabel(t.stroke, tw.raw, t.gear);
    const lageDiff = !!(a.stroke && t.stroke && a.stroke !== lageOf(t.stroke)), drillDiff = (!!a.drillSet || !!tw.raw) && (a.drill || 'normal') !== tw.eff;
    if ((lageDiff || drillDiff) && la && lt && la !== lt) out.push(`${la} statt ${lt}`);
    const g0 = [...(t.gear || [])].sort().join(','), g1 = [...a.gear].sort().join(',');
    if (g0 !== g1) out.push(a.gear.length ? `mit ${a.gear.map(gearLabel).join(' und ')}${t.gear && t.gear.length ? ` statt ${t.gear.map(gearLabel).join(' und ')}` : ' statt ohne Hilfsmittel'}` : `ohne Hilfsmittel statt mit ${(t.gear || []).map(gearLabel).join(' und ')}`);
  }
  if (a.zone && a.zone !== t.zone) out.push(`Zone ${a.zone} statt ${t.zone}`);
  if (a.type && a.type !== 'flat' && !(t.hill && a.type === 'hill')) out.push(typeLabel(sport, a.type) || a.type);
  if (a.terrain && sport !== 'swim') out.push(terrainLabel(sport, a.terrain) || a.terrain);
  return out;
}
/** Soll an das tatsächlich Gemachte anpassen (andere Lage, Hilfsmittel oder Zone → anderes Ziel; bergauf/Gelände → kein Tempo-Ziel). */
function retarget(t: IvTarget, a: IvAttrs, sport: string, ctx: W.PaceCtx | null): IvTarget {
  let out = t;
  const zoneChanged = a.zone != null && a.zone !== t.zone;
  if (sport === 'swim') {
    const gearChanged = [...(t.gear || [])].sort().join(',') !== [...a.gear].sort().join(',');
    const tw = tDrill(t);
    if (ctx && (zoneChanged || gearChanged || (a.stroke && a.stroke !== lageOf(t.stroke)) || (a.drill && a.drill !== tw.eff))) { const z = a.zone || t.zone; const p = W.swimPace(ctx, z, strokeToMode(a.stroke, a.gear, a.drill), a.gear); out = { ...out, zone: z, pace100: [p - 4, p + 4], rpe: RPE_ZONE[z] }; }
  } else if (zoneChanged) {
    const z = a.zone!; const hrZ = HR_ZONES[z - 1]; const lthr = ctx ? (sport === 'bike' ? ctx.lthrBike : ctx.lthrRun) : null;
    out = { ...out, zone: z, rpe: RPE_ZONE[z], hr: lthr ? [Math.round(lthr * hrZ.low / 100), hrZ.high >= 999 ? null : Math.round(lthr * hrZ.high / 100)] : out.hr,
      pace: sport === 'run' && ctx && ctx.runThrSec ? W.runPaceRange(ctx, z) : out.pace,
      power: (sport === 'bike' && ctx && W.powerRange({ kind: 'intervals', ctx }, z)) || out.power };
  }
  // bergauf, Gelände, Steigerungen: das Tempo sagt nichts (Hügel, Untergrund), bewertet werden Puls, Watt und Gefühl
  if ((sport === 'run' && (a.type === 'hill' || a.type === 'strides' || a.terrain === 'trail')) || (sport === 'bike' && (a.type === 'hill' || a.terrain === 'hilly'))) out = { ...out, pace: null, speed: null };
  return out;
}
/** Tempo-Rahmen der Einheit (wie plannedIntervals), für das Neu-Rechnen bei anderer Lage oder Zone */
export function ivPaceCtx(session: any, thr: IvThresholds = {}): W.PaceCtx | null {
  const spec: W.Spec | null = session && session.spec; if (!spec) return null;
  return liveCtx(spec, thr);
}
/** Soll-Intervall einer Zeile: über ti, sonst (ältere Listen ohne ti) über die Reihenfolge */
export function targetOfRow(rows: IvRow[], targets: IvTarget[], i: number): IvTarget | null {
  const r = rows[i] || {};
  if (r.ti != null) return targets[r.ti] || null;
  return rows.some(x => x && x.ti != null) ? null : targets[i] || null;
}
/* Sätze: zusammengehörende Wiederholungen (gleiche Satz-Kennung bzw. derselbe Schritt im Plan; ohne beides gleiche Länge und Art) */
export interface IvGroup { key: string; idx: number[]; label: string; attrs: IvAttrs; reps: number; target: IvTarget | null }
function groupLabel(n: number, a: IvAttrs, r: IvRow, t: IvTarget | null, sport: string, dist: string | null = null): string {
  const swim = sport === 'swim';
  const size = dist || sizeTxt(swim ? (r.m ? r : t) : (r.sec || r.m ? r : t), swim);
  const what = swim ? [artLabel(a.stroke, a.drillSet ? a.drill : null, a.gear), a.gear.length ? a.gear.map(gearLabel).join(' + ') : ''].filter(Boolean).join(' · ')
    : [t && t.title && !a.ownTitle && a.zone === t.zone ? t.title : '', a.type && a.type !== 'flat' ? typeLabel(sport, a.type) : '', a.zone && !(t && (t.hill || t.title) && a.zone === t.zone) ? 'Zone ' + a.zone : ''].filter(Boolean).join(' · ');
  const base = `${n > 1 ? n + ' × ' : ''}${size || 'Intervall'}`;
  if (a.ownTitle) return /\d\s*[×x]\s*\d/.test(a.title) || n < 2 ? a.title : `${a.title} (${base})`;
  return [base, what].filter(Boolean).join(' ');
}
export function ivGroups(rows: IvRow[], targets: IvTarget[], sport: string): IvGroup[] {
  const keyOf = (r: IvRow, i: number) => {
    if (r.set != null) return 's' + r.set;
    const t = targetOfRow(rows, targets, i); if (t) return 'p' + t.set;
    const a = ivAttrs(r, null, sport); return 'x' + [sizeOf(r, sport === 'swim'), a.stroke, a.gear.join('+'), a.type, r.zone, r.title || ''].join('|');
  };
  const out: IvGroup[] = [];
  rows.forEach((r0, i) => { const k = keyOf(r0 || {}, i); const last = out[out.length - 1]; const same = last && last.key === k ? last : /^[sp]\d+$/.test(k) && targets.some(t => t.set === +k.slice(1)) ? out.find(g => g.key === k) : null; /* Auftrag 46: ein geplanter Satz bleibt ein Satz */ if (same) same.idx.push(i); else out.push({ key: k, idx: [i], label: '', attrs: null as any, reps: 0, target: null }); });
  // Satz-Angaben: die häufigste Lage/Hilfsmittel/Zone im Satz (eine abweichende Wiederholung ändert den Satz-Namen nicht)
  out.forEach(g => {
    const sig = (i: number) => { const x = ivAttrs(rows[i], targetOfRow(rows, targets, i), sport); return [x.stroke, x.gear.slice().sort().join('+'), x.zone, x.type, x.terrain, x.ownTitle ? x.title : ''].join('|'); };
    const cnt = new Map<string, number>(); g.idx.forEach(i => cnt.set(sig(i), (cnt.get(sig(i)) || 0) + 1));
    const best = [...cnt.entries()].sort((p, q) => q[1] - p[1])[0][0];
    const i = g.idx.find(k => sig(k) === best) ?? g.idx[0];
    const r = rows[i] || {}; const t = targetOfRow(rows, targets, i);
    g.reps = g.idx.length; g.target = targetOfRow(rows, targets, g.idx[0]) || t; g.attrs = ivAttrs(r, t, sport); const bd = byDistance(g.idx.map(k => rows[k]), t, sport); g.label = groupLabel(g.reps, g.attrs, r, t, sport, bd && bd.txt);
  });
  return out;
}
/* Schwimmen: was die Wiederholungen über Kraul ohne Hilfsmittel, Pull Buoy und Beinarbeit sagen (Kraul am Stück, CSS, Coach).
   Nur Wiederholungen mit eigenen Werten und bekannter Lage. Kickboard bzw. „Beine“ ist Beinarbeit, nie Kraul; Flossen zählen nicht als Pull. */
export interface SwimIvFacts { crawlMaxM: number | null; pullMaxM: number | null; kickM: number; crawlPace: number | null; crawlPaceM: number; pullPace: number | null; byStroke: Record<string, number>; gear: string[]; aided: boolean; unknown: number }
export function swimIvFacts(rows: IvRow[] | null | undefined, targets: IvTarget[] = []): SwimIvFacts | null {
  const all = rows || [];
  const out: SwimIvFacts = { crawlMaxM: null, pullMaxM: null, kickM: 0, crawlPace: null, crawlPaceM: 0, pullPace: null, byStroke: {}, gear: [], aided: false, unknown: 0 };
  const cp: { v: number; w: number }[] = [], pp: { v: number; w: number }[] = [];
  let any = false;
  all.forEach((r, i) => {
    if (!r || !hasIst(r) || r.aborted) return;
    any = true;
    const t = targetOfRow(all, targets, i);
    const a = ivAttrs(r, t, 'swim');
    const m = num(r.m) ?? (t && t.m) ?? null;
    if (!a.known || !m) { out.unknown++; return; }
    // Auftrag 50: Schlüssel aus Lage, Übung und Hilfsmitteln (Kraul-Technik und Kraul-Beine zählen nie als Kraul)
    const key = swimKey(a.stroke, a.drill, a.gear); const kick = key === 'kick';
    out.byStroke[key] = (out.byStroke[key] || 0) + m;
    a.gear.forEach(g => { if (!out.gear.includes(g)) out.gear.push(g); });
    if (a.gear.length) out.aided = true;
    const p = r.plan ? null : paceToSec(r.pace100) ?? (num(r.sec) && m ? num(r.sec)! / (m / 100) : null);
    if (kick) { out.kickM += m; return; }
    if (a.stroke !== 'crawl' || key === 'drill' || (a.drill === 'arms' && !a.gear.includes('buoy'))) return;
    if (!a.gear.length) { out.crawlMaxM = Math.max(out.crawlMaxM || 0, m); if (p && m >= 100) cp.push({ v: p, w: m }); }
    else if (a.gear.includes('buoy') && !a.gear.includes('fins')) { out.pullMaxM = Math.max(out.pullMaxM || 0, m); if (p && m >= 100) pp.push({ v: p, w: m }); }
  });
  if (!any) return null;
  out.crawlPace = r0(wavg(cp)); out.crawlPaceM = cp.reduce((s, x) => s + x.w, 0); out.pullPace = r0(wavg(pp));
  return out;
}
/** Auftrag 36: Sätze, die anders gemacht wurden als geplant, in Worten für den Coach
    („Die 4 × 100 m Kraul hast du mit Pull Buoy statt ohne Hilfsmittel geschwommen – …“). Nie „ohne“ behaupten, wenn mit. */
export function ivDiffNotes(e: IvEval | null): string[] {
  if (!e) return [];
  const sport = e.sport; const out: string[] = [];
  const groups: { key: string; lines: IvLine[] }[] = [];
  e.lines.filter(l => l.done && l.diff && l.diff.length && l.target).forEach(l => {
    const key = `${l.target!.set}|${l.diff!.join('|')}`; const g = groups[groups.length - 1];
    if (g && g.key === key) g.lines.push(l); else groups.push({ key, lines: [l] });
  });
  const verb = sport === 'swim' ? 'geschwommen' : sport === 'run' ? 'gelaufen' : 'gefahren';
  for (const g of groups) {
    const t = g.lines[0].target!; const a = g.lines[0].attrs!; const n = g.lines.length;
    const size = sport === 'swim' ? (t.m ? `${t.m} m` : t.label) : t.sec ? minTxt(t.sec) : t.label;
    const what = `${n > 1 ? `${n} × ` : ''}${size}${sport === 'swim' && t.stroke ? ' ' + artLabel(t.stroke, tDrill(t).raw, t.gear) : ''}`;
    const conseq: string[] = [];
    if (sport === 'swim') {
      const key = swimKey(a.stroke, a.drill, a.gear); const tk = swimKey(t.stroke, tDrill(t).raw, t.gear);
      const tCrawl = lageOf(t.stroke) === 'crawl' && tk !== 'kick' && tk !== 'drill';
      if (key === 'kick') conseq.push('zählt als Beinarbeit, nicht als Kraul');
      else if (key === 'drill') { if (tCrawl) conseq.push('zählt nicht als Kraul'); }
      else if (a.stroke === 'crawl' && a.gear.includes('buoy')) conseq.push('zählt nicht als Kraul am Stück ohne Hilfsmittel und nur abgeschwächt fürs Kraul-Tempo');
      else if (a.stroke === 'crawl' && a.gear.includes('fins')) conseq.push('mit Flossen zählt es nicht fürs Kraul-Tempo');
      else if (a.stroke && a.stroke !== 'crawl' && tCrawl) conseq.push('zählt nicht als Kraul');
      else if (a.stroke === 'crawl' && !a.gear.length && (t.gear || []).length) conseq.push('das zählt als Kraul ohne Hilfsmittel');
    } else {
      if (a.type === 'hill' || a.terrain === 'trail' || a.terrain === 'hilly') conseq.push('das Tempo zählt dort nicht, bewertet werden Puls' + (sport === 'bike' ? ', Watt' : '') + ' und Gefühl');
      if (a.terrain === 'treadmill') conseq.push('auf dem Laufband zählt das Tempo etwas weniger');
    }
    if (a.zone && a.zone !== t.zone) conseq.push(`bewertet gegen Zone ${a.zone}`);
    out.push(`Die ${what} hast du ${g.lines[0].diff!.join(', ')} ${verb}${conseq.length ? ' – ' + conseq.join('; ') : ''}.`);
  }
  // eigene Titel (z. B. „Bergsprints“) nur erwähnen, wenn nichts anderes dazu gesagt wurde
  return out.slice(0, 4);
}
/** Beim Speichern: Wiederholungen mit Werten bekommen Lage/Hilfsmittel und Strecke bzw. Dauer aus dem Plan, falls nicht selbst angegeben –
    so wissen alle Stellen (auch ohne Plan), was gemacht wurde. */
export function stampRows(rows: IvRow[], targets: IvTarget[], sport: string): IvRow[] {
  return rows.map((r0, i) => {
    const r: IvRow = { ...(r0 || {}) }; const t = targetOfRow(rows, targets, i);
    if (r.ti === undefined) r.ti = rows.some(x => x && x.ti != null) ? null : (targets[i] ? i : null);
    if (r.set == null && t) r.set = t.set;
    // Auftrag 38: lockere Teile kennzeichnen (Scores/Trends zählen sie nicht als Intervall), Liste enthält ab jetzt die ganze Einheit
    if (t && t.steady) r.steady = true; else if (t) delete r.steady;
    r.full = true;
    if (hasIst(r) && t) {
      if (sport === 'swim') { if (r.m == null && t.m) { r.m = t.m; r.by = { ...(r.by || {}), m: 'p' }; } if (!r.stroke && t.stroke) { r.stroke = t.stroke; if (!r.drill && t.drill) r.drill = t.drill; } if (!Array.isArray(r.gear)) r.gear = [...(t.gear || [])]; }
      else if (r.sec == null && r.m == null && t.sec) { r.sec = t.sec; r.by = { ...(r.by || {}), sec: 'p' }; }
    }
    return r;
  });
}

/* ---------- Ist aus der Aufzeichnung ---------- */
/** Ein Abschnitt einer Aufzeichnung (Runde oder erkannter Abschnitt) mit optionalen Zusatzwerten. */
export type Seg = LapOut & { endHr?: number | null; cad?: number | null; spl?: number | null };
/** Harte Abschnitte mit den Pausen dazwischen: Runden der Uhr, sonst Abschnitte aus dem Verlauf. */
export function detectedSegments(a: any): { segs: Seg[]; from: IvSource } {
  if (!a) return { segs: [], from: 'none' };
  const laps: Seg[] = Array.isArray(a.laps) ? a.laps : [];
  const sport = a.sport;
  if (laps.length >= 2 && !isAutoLaps(laps as any)) {
    let k: Seg[] = laps;
    if (sport === 'swim') {
      // Schwimmen: jede geschwommene Runde ist eine Serie (die Uhr setzt pro Serie eine Runde), Pausen-Runden trennen
      k = laps.map(l => (l.m === 0 ? { ...l, kind: 'rest' as const } : l.kind === 'steady' || l.kind === 'warmup' || l.kind === 'cooldown' ? { ...l, kind: 'work' as const } : l)); // 0 m = Pause (Auftrag 37)
      if (k.some(l => l.kind === 'work')) return { segs: k, from: a.source === 'intervals' ? 'icu' : 'watch' };
    }
    if (!k.some(l => l.kind === 'work') && (sport === 'run' || sport === 'bike')) {
      const usePower = sport === 'bike' && laps.filter(l => l.power).length > laps.length * 0.5;
      k = lapKinds(laps, usePower) as Seg[];
    }
    if (k.some(l => l.kind === 'work')) {
      const pf = a.pattern && a.pattern.from;
      const watch = pf ? pf === 'watch' : laps.some(l => l.kind === 'rest' || l.kind === 'warmup' || l.kind === 'cooldown');
      return { segs: k, from: a.source === 'intervals' ? 'icu' : watch ? 'watch' : 'laps' };
    }
  }
  const segs: Seg[] = Array.isArray(a.segments) ? a.segments : [];
  if (segs.some(s => s.kind === 'work')) return { segs, from: 'stream' };
  return { segs: [], from: 'none' };
}
/** Abschnitte → Intervall-Zeilen (Pause = folgende lockere Abschnitte bis zum nächsten harten) */
export function rowsFromSegments(segs: Seg[], sport: string): IvRow[] {
  const rows: IvRow[] = [];
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i]; if (s.kind !== 'work') continue;
    const row: IvRow = { sec: s.sec ? Math.round(s.sec) : null, m: s.m != null ? Math.round(s.m) : null, hr: s.avgHr ?? null, maxHr: s.maxHr ?? null, cad: s.cad ?? null };
    if (sport === 'run' && s.speed) row.pace = secToPace(1000 / s.speed);
    // Auftrag 48: weitere Werte der Uhr je Wiederholung – Laufleistung und Schrittlänge (aus Tempo und Schrittfrequenz, in m wie das Gesamtfeld)
    if (sport === 'run' && s.power) row.power = Math.round(s.power);
    if (sport === 'run' && s.speed && s.cad) { const spm = s.cad < 120 ? s.cad * 2 : s.cad; row.strideLen = Math.round(s.speed / (spm / 60) * 100) / 100; }
    if (sport === 'bike') { if (s.power) row.power = Math.round(s.power); if (s.speed) row.speed = Math.round(s.speed * 36) / 10; }
    if (sport === 'swim') { if (s.speed) row.pace100 = secToPace(100 / s.speed); else if (s.m && s.sec) row.pace100 = secToPace(s.sec / (s.m / 100)); if (s.spl) row.spl = s.spl; }
    let rest = 0, restHr: number | null = null, j = i + 1;
    while (j < segs.length && segs[j].kind === 'rest') { rest += segs[j].sec || 0; const h = segs[j].endHr ?? segs[j].avgHr ?? null; if (h != null) restHr = restHr == null ? h : Math.min(restHr, h); j++; }
    // nach dem letzten harten Abschnitt ist es Ausfahren/Auslaufen, keine Pause
    if (!segs.slice(j).some(x => x.kind === 'work')) rest = 0;
    if (rest > 0) { row.restSec = Math.round(rest); row.restHr = restHr != null ? Math.round(restHr) : null; }
    rows.push(row);
  }
  return rows;
}

/* ---------- Zuordnung Ist → Soll ---------- */
const sizeOf = (x: { sec?: number | null; m?: number | null }, swim: boolean) => { const n = num(swim ? x.m : x.sec); return n && n > 0 ? n : null; };
/** Ausrichtung in Reihenfolge: jedes Soll höchstens ein Ist; Ist ohne Soll vorne/hinten = Ein-/Auslaufen, dazwischen = zusätzlich. */
export function alignRows(targets: IvTarget[], rows: IvRow[], sport: string): { pairs: (number | null)[]; extra: number[] } {
  const a = alignInOrder(targets, rows, sport);
  // Auftrag 46: passt der Inhalt in anderer Reihenfolge klar besser (z. B. Sätze getauscht), gilt die Zuordnung nach Inhalt
  if (targets.length < 2 || rows.length < targets.length || new Set(targets.map(t => sizeOf(t, sport === 'swim'))).size < 2) return a;
  const swim = sport === 'swim'; const c = (t: IvTarget, r: IvRow) => { const x = sizeOf(t, swim), y = sizeOf(r, swim); return x && y ? Math.min(1.5, Math.abs(Math.log(y / x))) : 0.3; };
  const cost = targets.map((t, i) => rows.map((r, j) => c(t, r) + Math.abs(i - j) * 0.002));
  const col = assign(cost);
  const sum = (p: (number | null)[]) => p.reduce<number>((s, j, i) => s + (j == null ? 0.75 : c(targets[i], rows[j])), 0);
  if (sum(col) > sum(a.pairs) - 0.8 || col.some((j, i) => c(targets[i], rows[j]) > 0.25)) return a;
  const used = new Set(col); const lo = Math.min(...col), hi = Math.max(...col);
  return { pairs: col, extra: a.extra.filter(j => !used.has(j) && j > lo && j < hi) };
}
function alignInOrder(targets: IvTarget[], rows: IvRow[], sport: string): { pairs: (number | null)[]; extra: number[] } {
  const swim = sport === 'swim';
  const n = targets.length, m = rows.length;
  if (!n) return { pairs: [], extra: rows.map((_, j) => j) };
  const cost = (i: number, j: number) => {
    const a = sizeOf(targets[i], swim), b = sizeOf(rows[j], swim) ?? (swim ? null : null);
    if (!a || !b) return 0.3;
    return Math.min(1.5, Math.abs(Math.log(b / a)));
  };
  const SKIP_T = 0.75, SKIP_R = 0.55;
  const D: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  const P: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = 1; i <= n; i++) { D[i][0] = i * SKIP_T; P[i][0] = 1; }
  for (let j = 1; j <= m; j++) { D[0][j] = j * SKIP_R; P[0][j] = 2; }
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    const a = D[i - 1][j - 1] + cost(i - 1, j - 1), b = D[i - 1][j] + SKIP_T, c = D[i][j - 1] + SKIP_R;
    if (a <= b && a <= c) { D[i][j] = a; P[i][j] = 0; } else if (b <= c) { D[i][j] = b; P[i][j] = 1; } else { D[i][j] = c; P[i][j] = 2; }
  }
  const pairs: (number | null)[] = new Array(n).fill(null);
  let i = n, j = m;
  while (i > 0 || j > 0) {
    const p = i === 0 ? 2 : j === 0 ? 1 : P[i][j];
    if (p === 0) { pairs[i - 1] = j - 1; i--; j--; } else if (p === 1) i--; else j--;
  }
  // nicht zugeordnete Ist-Abschnitte: zusätzlich, wenn sie wie ein Intervall aussehen (Größe wie die geplanten, ±50 %)
  const used = new Set(pairs.filter((x): x is number => x != null));
  const sizes = targets.map(t => sizeOf(t, swim)).filter((x): x is number => !!x).sort((a, b) => a - b);
  const med = sizes.length ? sizes[Math.floor(sizes.length / 2)] : null;
  const extra = rows.map((_, k) => k).filter(k => !used.has(k) && (() => { const b = sizeOf(rows[k], swim); return !med || !b ? false : b >= med * 0.5 && b <= med * 1.5; })());
  return { pairs, extra };
}

/* ---------- Auftrag 46: Zuordnung nach Inhalt ----------
   Vorher zählte die Position (ti beim Anlegen der Liste): getauschte Sätze wurden „zu hart“, „kürzer“ oder „zusätzlich“. Jetzt entscheidet, was
   gemacht wurde (Lage, Hilfsmittel, Strecke bzw. Dauer, Zone, Art): beste Gesamt-Zuordnung aller eingetragenen Zeilen, Reihenfolge egal.
   - Die eigene Zeile hat einen Vorsprung, damit eine nur etwas andere Wiederholung nicht springt.
   - „wie geplant“, „ausgelassen“ und „abgebrochen“ bleiben an ihrer Stelle; leere Zeilen bekommen die übrigen Ziele.
   - Selbst hinzugefügte Zeilen (ti null) füllen ein freies Ziel nur bei passendem Inhalt, sonst sind sie zusätzlich.
   Ergebnis ist stabil (zweiter Lauf ändert nichts); unveränderte Zeilen bleiben dieselben Objekte. */
function contentCost(r: IvRow, t: IvTarget, own: IvTarget | null, sport: string): number {
  const swim = sport === 'swim'; let c = 0;
  const a = sizeOf(t, swim), b = swim ? num(r.m) : rowSec(r, t, sport);
  c += a && b ? Math.min(1.5, Math.abs(Math.log(b / a))) : t === own ? 0.1 : 0.5;
  if (swim) {
    const st = r.stroke || (own && own.stroke) || null; const g = (Array.isArray(r.gear) ? r.gear : (own && own.gear) || []).slice().sort().join();
    // Auftrag 50: Lage und Übung (Technik/Beine) vergleichen; alte Werte „drill“/„kick“ zählen als Kraul + Übung
    const dw = (x: IvDrill | null | undefined) => (x === 'tech' || x === 'kick' ? x : 'normal');
    const dr = dw(r.drill || (r.stroke ? legacyDrill(r.stroke) : own ? (own.drill || legacyDrill(own.stroke)) : null));
    if (st && t.stroke && (lageOf(st) !== lageOf(t.stroke) || dr !== dw(t.drill || legacyDrill(t.stroke)))) c += 1;
    if (g !== [...(t.gear || [])].sort().join()) c += 0.5;
  } else if (r.type && (r.type === 'hill') !== !!t.hill) c += 0.5;
  if (r.zone != null) c += Math.min(0.8, Math.abs(r.zone - t.zone) * 0.3);
  return c;
}
/** Auftrag 47: zusätzliche Wiederholung, die einem geplanten Satz gleicht (gleiche Toleranz wie bei der Zuordnung) – dann „4 × statt 3 ×“
    statt „zusätzlich“ plus „ohne“. Eigener Titel oder lockerer Teil: kein Vergleich. */
export function likeTarget(r: IvRow | null | undefined, targets: IvTarget[], sport: string): IvTarget | null {
  if (!r || !hasIst(r) || (r.title && String(r.title).trim())) return null;
  let best: IvTarget | null = null, c0 = 0.45;
  for (const t of targets) { if (!!t.steady !== (sport === 'swim' ? !!r.steady : steadyRow(r)) || !sizeOf(t, sport === 'swim')) continue; const c = contentCost(r, t, null, sport); if (c <= c0 && (!best || c < c0)) { best = t; c0 = c; } }
  return best;
}
/** kleinste Gesamtkosten (Ungarische Methode), Zeilen ≤ Spalten; liefert je Zeile die Spalte */
function assign(cost0: number[][]): number[] {
  // ein ungültiger Wert (NaN) würde die Schleife unten nie enden lassen
  const cost = cost0.map(l => l.map(x => (Number.isFinite(x) ? x : FAR)));
  const n = cost.length, m = n ? cost[0].length : 0;
  const u = new Array(n + 1).fill(0), v = new Array(m + 1).fill(0), p = new Array(m + 1).fill(0), way = new Array(m + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i; let j0 = 0; const min = new Array(m + 1).fill(Infinity), used = new Array(m + 1).fill(false);
    do {
      used[j0] = true; const i0 = p[j0]; let d = Infinity, j1 = 0;
      for (let j = 1; j <= m; j++) if (!used[j]) { const c = cost[i0 - 1][j - 1] - u[i0] - v[j]; if (c < min[j]) { min[j] = c; way[j] = j0; } if (min[j] < d) { d = min[j]; j1 = j; } }
      for (let j = 0; j <= m; j++) if (used[j]) { u[p[j]] += d; v[j] -= d; } else min[j] -= d;
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const out = new Array(n).fill(-1); for (let j = 1; j <= m; j++) if (p[j]) out[p[j] - 1] = j - 1; return out;
}
const FAR = 99;
export function matchRows(rows0: IvRow[], targets: IvTarget[], sport: string): IvRow[] {
  if (!targets.length || !rows0.length) return rows0;
  // ältere Listen ohne Zuordnung: erst nach Reihenfolge (wie bisher), dann nach Inhalt
  const owned = rows0.some(r => r && r.ti != null);
  const tiOf = (r: IvRow, i: number) => { const k = r && r.ti != null ? r.ti : owned ? null : i; return k != null && targets[k] ? k : null; };
  const own = rows0.map((r, i) => tiOf(r || {}, i));
  const ti: (number | null)[] = rows0.map(() => null); const taken = new Set<number>();
  const take = (i: number, t: number) => { ti[i] = t; taken.add(t); };
  // feste Zeilen zuerst
  rows0.forEach((r, i) => { if (r && (r.plan || r.skip || r.aborted) && own[i] != null && !taken.has(own[i]!)) take(i, own[i]!); });
  const free = rows0.map((_, i) => i).filter(i => ti[i] == null && rows0[i] && hasIst(rows0[i]) && !rows0[i].plan);
  const cols = targets.map((_, k) => k).filter(k => !taken.has(k));
  const pos = new Map(stepOrder(targets).map((t, k) => [t.i, k]));
  if (free.length) {
    const cost = free.map((i, fi) => {
      const r = rows0[i]; const o = own[i] != null ? targets[own[i]!] : null;
      const line = cols.map(k => {
        const t = targets[k]; const raw = contentCost(r, t, o, sport); const tie = Math.abs(i - pos.get(k)!) * 0.001;
        if (own[i] === k) return Math.min(raw, 1.2) - 0.25 + tie;
        // lockerer Teil und Intervall tauschen nur, wenn die Zone selbst angegeben ist
        if (o && !!o.steady !== !!t.steady && r.zone == null) return o ? 4 + raw : FAR;
        if (raw <= 0.45) return raw + tie;
        return o ? 1.3 + Math.min(raw, 2) * 0.3 + tie : FAR;
      });
      // eigene Spalte „zusätzlich“ je Zeile
      return [...line, ...free.map((_, fj) => (fi === fj ? (o ? 3 : 0.6) : FAR))];
    });
    assign(cost).forEach((c, fi) => { if (c >= 0 && c < cols.length && cost[fi][c] < FAR) take(free[fi], cols[c]); });
  }
  // leere Zeilen: eigenes Ziel, sonst ein übriges (zuerst aus demselben Satz)
  const drop = new Set<number>(); const empty = rows0.map((_, i) => i).filter(i => ti[i] == null && own[i] != null && !free.includes(i));
  empty.forEach(i => { if (!taken.has(own[i]!)) take(i, own[i]!); });
  empty.forEach(i => {
    if (ti[i] != null) return;
    // nur Ziele, die durch den Tausch frei wurden (nicht vom Nutzer gelöschte)
    const left = stepOrder(targets).filter(t => !taken.has(t.i) && own.includes(t.i)); const o = targets[own[i]!];
    const t = left.find(x => x.set === o.set) || left[0];
    if (t) take(i, t.i); else drop.add(i);
  });
  // Auftrag 47: Rest eines selbst angelegten Satzes, dessen übrige Wiederholungen einem geplanten Satz zugeordnet wurden, gehört dazu
  const follow = (r: IvRow, i: number): number | null => {
    if (r.set == null || r.sep || ti[i] != null || own[i] != null || targets.some(t => t.set === r.set)) return null;
    const L = likeTarget(r, targets, sport); return L && rows0.some((x, j) => j !== i && x && x.set === r.set && ti[j] != null && targets[ti[j]!].set === L.set) ? L.set : null;
  };
  return rows0.map((r0, i) => {
    const r = r0 || {}; const fs = follow(r, i); if (fs != null) return { ...r, ti: null, set: fs };
    if (r.ti === undefined && !owned && ti[i] == null) return r0;
    if (ti[i] === (r.ti ?? null)) return r0;
    if (ti[i] == null) { const o = own[i] != null ? targets[own[i]!] : null; return { ...r, ti: null, ...(o && r.set === o.set ? { set: 1000 + i } : {}) }; }
    const t = targets[ti[i]!]; const next: IvRow = { ...r, ti: t.i, set: t.set };
    if (t.steady) next.steady = true; else delete next.steady;
    return next;
  }).filter((_, i) => !drop.has(i));
}

/* Auftrag 50: Schalter für die neue Uhr-Zuordnung (Server-Einstellung, ohne Update umschaltbar). Aus: gespeicherte Zuordnungen werden
   nicht gelesen, alles wie vorher (Runden der Uhr der Reihe nach). */
let WATCH_MAP = true;
export function setWatchMapOn(on: boolean): void { WATCH_MAP = !!on; }
export const watchMapOn = (): boolean => WATCH_MAP;
/* ---------- Welche Ist-Werte gelten? ---------- */
const hasIst = (r: IvRow | null | undefined) => !!r && ['sec', 'm', 'hr', 'maxHr', 'pace', 'power', 'speed', 'pace100', 'cad', 'spl', 'rpe', 'strideLen', 'gct', 'ascent', 'np', 'swolf'].some(k => (r as any)[k] != null && (r as any)[k] !== '');
/** Liste von Hand (metrics.intervals mit Quelle „von Hand“) oder automatisch aus der Aufzeichnung bzw. von intervals.icu. */
/** Auftrag 37 (Release-Fund): Zeile mit 0 m ist keine geschwommene Wiederholung. Die Uhr meldet Bahnen ohne Strecke (Abstoßen, Stehen am
   Rand) manchmal als aktiv; solche Zeilen zählen beim Schwimmen zur Pause der Wiederholung davor. Bei Laufen/Rad heißt 0 m „nicht gemessen“.
   Gilt beim Lesen, gespeicherte Daten bleiben unverändert (beim nächsten Speichern im Ablauf sind sie sauber). */
export function cleanIvRows(rows: IvRow[], sport?: string | null): IvRow[] {
  if (!Array.isArray(rows) || !rows.some(r => r && r.m === 0 && !(r as any).plan)) return rows;
  const out: IvRow[] = [];
  for (const r of rows) {
    if (!r || r.m !== 0 || (r as any).plan) { out.push(r); continue; }
    if (sport !== 'swim') { out.push({ ...r, m: null }); continue; }
    const prev = out[out.length - 1];
    const add = (num(r.sec) || 0) + (num(r.restSec) || 0);
    if (prev && add > 0) out[out.length - 1] = { ...prev, restSec: Math.round((num(prev.restSec) || 0) + add), restHr: prev.restHr ?? (r.restHr ?? r.hr ?? null) };
  }
  return out;
}
export function actualRows(st: any, act: any, sportIn?: string | null): { rows: IvRow[]; source: IvSource; aligned: boolean } {
  const sport = sportIn || (act && act.sport) || (st && st.sport) || null;
  const r = actualRowsRaw(st, act);
  return { ...r, rows: cleanIvRows(r.rows, sport) };
}
function actualRowsRaw(st: any, act: any): { rows: IvRow[]; source: IvSource; aligned: boolean } {
  const m = (st && st.metrics) || {};
  const manual = !!(st && ((st.metricsSrc || {}).intervals === 'manual' || (st.metricsManual || {}).intervals));
  if (manual) return { rows: Array.isArray(m.intervals) ? m.intervals : [], source: 'manual', aligned: true };
  // Auftrag 50: Uhrdaten auf den Ablauf gelegt (shared/watchmap) – Werte der Uhr, Zuordnung schon fest
  const wm = ((st && st.metricsSrc) || {}).intervals === 'watchmap';
  if (wm && WATCH_MAP && Array.isArray(m.intervals)) return { rows: m.intervals, source: 'watch', aligned: true };
  if (act) {
    const d = detectedSegments(act);
    if (d.segs.length) return { rows: rowsFromSegments(d.segs, act.sport), source: d.from, aligned: false };
  }
  // Auftrag 37: „wie geplant“ – nur solange die Uhr nichts gemessen hat (Uhrdaten haben Vorrang)
  if (((st && st.metricsSrc) || {}).intervals === 'plan' && Array.isArray(m.intervals)) return { rows: m.intervals, source: 'plan', aligned: true };
  if (!wm && Array.isArray(m.intervals) && m.intervals.length) return { rows: m.intervals, source: (st.metricsSrc || {}).intervals === 'intervals' ? 'icu' : 'watch', aligned: false };
  return { rows: [], source: 'none', aligned: true };
}

/* ---------- Bewertung je Intervall ---------- */
/** Auftrag 46: Anstrengung der ganzen Einheit (Ø Puls, Gefühl, Schwellenpuls), wenn die Wiederholung selbst nichts dazu sagt */
export interface IvEffort { hr?: number | null; rpe?: number | null; lthr?: number | null }
/** War es locker? Puls und Gefühl gegen die Zielzone; true nur mit mindestens einem Beleg und ohne Widerspruch */
function easyEffort(t: IvTarget, r: IvRow, sport: IvSport, ef: IvEffort | null): boolean {
  const size = sizeOf(r, sport === 'swim') || sizeOf(t, sport === 'swim') || 0;
  const long = sport === 'swim' ? size >= 50 : size >= 180;
  // Schwimmen: Schwellenpuls etwa 10 Schläge unter dem Lauf-Wert
  const hi = t.hr ? t.hr[1] ?? 999 : sport === 'swim' && ef && ef.lthr ? Math.round((ef.lthr - 10) * Math.min(120, HR_ZONES[t.zone - 1].high) / 100) : null;
  const hr = long && num(r.hr) != null ? num(r.hr) : sport === 'swim' ? (ef && num(ef.hr)) ?? null : null;
  const rpe = num(r.rpe) ?? (sport === 'swim' && ef ? num(ef.rpe) : null);
  const hrE = hi != null && hr != null ? hr <= hi + 3 : null, rpeE = rpe != null ? rpe <= (t.zone >= 4 ? t.rpe[0] : t.rpe[1]) : null;
  return (hrE === true || rpeE === true) && hrE !== false && rpeE !== false;
}
function judge(t: IvTarget | null, r: IvRow, sport: IvSport, ef: IvEffort | null = null): { v: IvVerdict; why: string; zone?: 'faster' | 'slower'; easy?: boolean } {
  const j = judge0(t, r, sport);
  // Leistung neben dem Ziel, aber Puls (ab 3 min aussagekräftig) im Zielbereich: nicht zu hart/zu locker, sondern Zonen-Hinweis
  if (t && t.hr && r.hr && (j.v === 'hard' || j.v === 'easy') && (sizeOf(r, sport === 'swim') || sizeOf(t, sport === 'swim') || 0) >= 180 && sport !== 'swim') {
    const hi = t.hr[1] ?? 999;
    if (r.hr >= t.hr[0] - 3 && r.hr <= hi + 3) return { v: 'ok', why: `${j.why}, Puls ${Math.round(r.hr)} im Ziel`, zone: j.v === 'hard' ? 'faster' : 'slower' };
  }
  // Auftrag 46: schneller als das Ziel, aber lockerer Puls bzw. leichte Anstrengung ist nicht „zu hart“ – eher stimmen die Zonen nicht mehr
  if (t && j.v === 'hard' && /[/]km|[/]100 m| W /.test(j.why) && easyEffort(t, r, sport, ef)) return { v: 'ok', why: `${j.why}, dabei locker`, zone: 'faster', easy: true };
  return j;
}
function judge0(t: IvTarget | null, r: IvRow, sport: IvSport): { v: IvVerdict; why: string } {
  if (!t) return { v: null, why: '' };
  const size = sizeOf(t, sport === 'swim'), got = sizeOf(r, sport === 'swim');
  if (r.aborted || (size && got && got < size * 0.8)) return { v: 'short', why: got ? `${sport === 'swim' ? got + ' m' : minTxt(got)} statt ${sport === 'swim' ? size + ' m' : minTxt(size!)}` : 'abgebrochen' };
  const between = (x: number, lo: number, hi: number, tol: number) => (x < lo * (1 - tol) ? -1 : x > hi * (1 + tol) ? 1 : 0);
  // Reihenfolge: Leistung (Pace/Watt), dann Puls (nicht bei sehr kurzen Stücken, der Puls kommt zu spät), dann RPE
  // Auftrag 36: ohne eingetragene Pace aus Dauer und Strecke (z. B. „ganzer Satz in 1:50“)
  const runP = paceToSec(r.pace) ?? (num(r.sec) && num(r.m) ? num(r.sec)! / (num(r.m)! / 1000) : null);
  const swimP = paceToSec(r.pace100) ?? (num(r.sec) && (num(r.m) || t.m) ? num(r.sec)! / ((num(r.m) || t.m)! / 100) : null);
  if (sport === 'run' && t.pace && runP != null) {
    const p = runP; const c = between(p, t.pace[0], t.pace[1], 0.02);
    return { v: c < 0 ? 'hard' : c > 0 ? 'easy' : 'ok', why: `${secToPace(p)}/km (Ziel ${secToPace(t.pace[0])}-${secToPace(t.pace[1])})` };
  }
  if (sport === 'bike' && t.power && r.power) {
    const c = between(r.power, t.power[0], t.power[1], 0.02);
    return { v: c > 0 ? 'hard' : c < 0 ? 'easy' : 'ok', why: `${Math.round(r.power)} W (Ziel ${t.power[0]}-${t.power[1]} W)` };
  }
  if (sport === 'swim' && t.pace100 && swimP != null) {
    const p = swimP; const c = p < t.pace100[0] - 2 ? -1 : p > t.pace100[1] + 2 ? 1 : 0;
    return { v: c < 0 ? 'hard' : c > 0 ? 'easy' : 'ok', why: `${secToPace(p)}/100 m (Ziel ${secToPace(t.pace100[0])}-${secToPace(t.pace100[1])})` };
  }
  const longEnough = (got || size || 0) >= (sport === 'swim' ? 200 : 180);
  if (t.hr && r.hr && longEnough) {
    const hi = t.hr[1] ?? 999; const c = r.hr < t.hr[0] - 3 ? -1 : r.hr > hi + 3 ? 1 : 0;
    return { v: c > 0 ? 'hard' : c < 0 ? 'easy' : 'ok', why: `Puls ${Math.round(r.hr)} (Ziel ${t.hr[0]}${t.hr[1] ? `-${t.hr[1]}` : '+'})` };
  }
  if (r.rpe != null) { const c = r.rpe < t.rpe[0] ? -1 : r.rpe > t.rpe[1] ? 1 : 0; return { v: c > 0 ? 'hard' : c < 0 ? 'easy' : 'ok', why: `Gefühl ${r.rpe}/10 (Ziel ${t.rpe[0]}-${t.rpe[1]})` }; }
  return { v: null, why: '' };
}
/** Leistungswert eines Intervalls für Vergleiche (höher = stärker): Laufen/Schwimmen Tempo (m/s), Rad Watt, sonst km/h */
function perf(r: IvRow, sport: IvSport): number | null {
  if (sport === 'run') { const p = paceToSec(r.pace) ?? (r.m && r.sec ? r.sec / (r.m / 1000) : null); return p ? 1000 / p : null; }
  if (sport === 'bike') return num(r.power) ?? num(r.speed);
  const p = paceToSec(r.pace100) ?? (r.m && r.sec ? r.sec / (r.m / 100) : null); return p ? 100 / p : null;
}

/** Auftrag 38: lockerer Teil statt Intervall (Ziel steady bzw. ohne Ziel in Zone 1-2) */
export const steadyRow = (r: IvRow | null | undefined) => !!r && (!!r.steady || (r.zone != null && r.zone <= 2));
const steadyLine = (l: IvLine) => (l.like ? false : l.target ? !!l.target.steady && !(l.row && l.row.zone != null && l.row.zone >= 3) : steadyRow(l.row));
/* ---------- Alles zusammen ---------- */
export function evaluateIntervals(session: any, st: any, act: any, thr: IvThresholds = {}, sportIn?: string): IvEval | null {
  const sport = (sportIn || (session && session.sport) || (act && act.sport)) as IvSport;
  if (sport !== 'run' && sport !== 'bike' && sport !== 'swim') return null;
  const targets = plannedIntervals(session, thr);
  const ar = actualRows(st, act, sport);
  if (!targets.length && !ar.rows.some(hasIst)) return null;
  // ohne Plan zählen Abschnitte aus dem Verlauf nur bei erkanntem Intervalltraining (sonst z. B. zwei Stopps an der Ampel)
  if (!targets.length && ar.source === 'stream' && !(act && act.pattern && ['intervals', 'fartlek', 'hills'].includes(act.pattern.type))) return null;
  const lines: IvLine[] = [];
  // Auftrag 36: bewertet wird, was wirklich gemacht wurde (andere Lage, Hilfsmittel, Zone, bergauf → passendes Ziel); die Abweichung bleibt sichtbar
  const pctx = ivPaceCtx(session, thr);
  const sm = (st && st.metrics) || {};
  const ef: IvEffort = { hr: num(sm.hr) ?? num(act && act.avgHr), rpe: num(st && st.rpe), lthr: sport === 'bike' ? thr.lthrBike : thr.lthrRun };
  // Auftrag 57: von Hand nach Strecke eingetragen, geplant nach Zeit (3 × 1 km statt 2 × 8 min) – eine andere Form, kein Abbruch; Tempo und Puls zählen
  const ownForm = (x: IvTarget, r: IvRow): IvTarget => sport !== 'swim' && x.sec && !x.m && r.m && r.m >= 200 && !r.aborted ? { ...x, sec: null } : x;
  const doneLine = (t: IvTarget | null, r: IvRow): IvLine => {
    const L = t ? null : likeTarget(r, targets, sport), jt = t || L;
    const a = ivAttrs(r, t, sport); const diff = ivDiff(a, t, sport);
    // Auftrag 37: „wie geplant“ eingetragen – kein Messwert, also kein Urteil über Tempo oder Puls
    const j: { v: IvVerdict; why: string; zone?: 'faster' | 'slower'; easy?: boolean } = r.plan ? { v: t ? 'plan' : null, why: 'wie geplant eingetragen (nicht gemessen)' } : judge(jt ? ownForm(retarget(jt, a, sport, pctx), r) : null, r, sport, ef);
    return { target: t, row: r, verdict: j.v, why: j.why, extra: !t, done: true, ...(L && !L.steady ? { like: true } : {}), ...(j.zone ? { zone: j.zone } : {}), ...(j.easy ? { easy: true } : {}), attrs: a, ...(diff.length ? { diff } : {}) };
  };
  // Auftrag 38: Reihenfolge der Einheit (lockere Teile stehen in targets hinten, im Ablauf an ihrer Stelle)
  const ord = stepOrder(targets); const posOf = new Map(ord.map((t, k) => [t.i, k]));
  // Auftrag 46: von Hand gilt der Inhalt, nicht die Position; leere Zeilen sind „nicht eingetragen“, nur fehlende bzw. ausgelassene nicht gemacht
  const MR = ar.aligned ? matchRows(ar.rows, targets, sport) : ar.rows;
  if (ar.aligned && MR.some(r => r && r.ti != null)) {
    // von Hand mit Zuordnung (ti): Reihenfolge der Liste, nicht eingetragene Soll-Intervalle an ihrer Stelle
    const used = new Set(MR.filter(r => r && hasIst(r) && r.ti != null).map(r => r.ti!));
    const left = (t: IvTarget) => { const r = MR.find(x => x && x.ti === t.i); return r ? (r.skip ? 'ausgelassen' : 'nicht eingetragen') : 'nicht gemacht'; };
    const put = new Set<number>();
    let next = 0;
    const flush = (upto: number) => { for (; next < upto; next++) { const t = ord[next]; if (!used.has(t.i) && !put.has(t.i)) { put.add(t.i); lines.push({ target: t, row: null, verdict: 'missing', why: left(t), extra: false, done: false }); } } };
    MR.forEach(r => {
      if (!r || !hasIst(r)) return;
      const t = r.ti != null ? targets[r.ti] || null : null;
      if (t) { const p = posOf.get(t.i)!; flush(p); if (next <= p) next = p + 1; }
      lines.push(doneLine(t, r));
    });
    flush(ord.length);
  } else if (ar.aligned) {
    // von Hand (ältere Listen ohne Zuordnung): Zeile i gehört zum i-ten Intervall, weitere Zeilen sind zusätzlich
    const hard = hardTargets(targets); const hIdx = new Map(hard.map((t, k) => [t.i, k]));
    ord.forEach(t => {
      const r = t.steady ? null : ar.rows[hIdx.get(t.i)!] || null;
      if (r && hasIst(r)) lines.push(doneLine(t, r));
      else lines.push({ target: t, row: r, verdict: 'missing', why: 'nicht eingetragen', extra: false, done: false });
    });
    for (let k = hard.length; k < ar.rows.length; k++) { const r = ar.rows[k]; if (r && hasIst(r)) lines.push(doneLine(null, r)); }
  } else {
    // aus der Uhr: nur die harten Wiederholungen werden den Runden zugeordnet; lockere Teile bleiben ohne eigenes Urteil
    const hard = hardTargets(targets);
    const { pairs, extra } = alignRows(hard, ar.rows, sport);
    const pairOf = new Map(hard.map((t, k) => [t.i, pairs[k]]));
    const items: { at: number; line: IvLine }[] = [];
    let lastAt = -1;
    ord.forEach(t => {
      if (t.steady) { lastAt += 0.001; items.push({ at: lastAt, line: { target: t, row: null, verdict: null, why: '', extra: false, done: false } }); return; }
      const j = pairOf.get(t.i); const r = j == null ? null : ar.rows[j];
      if (r && hasIst(r)) { const v = judge(t, r, sport, ef); lastAt = j!; items.push({ at: j!, line: { target: t, row: r, verdict: v.v, why: v.why, extra: false, done: true, ...(v.zone ? { zone: v.zone } : {}), ...(v.easy ? { easy: true } : {}) } }); }
      else { lastAt += 0.001; items.push({ at: lastAt, line: { target: t, row: null, verdict: 'missing', why: 'nicht gefunden', extra: false, done: false } }); }
    });
    extra.forEach(j => { const L = likeTarget(ar.rows[j], hard, sport); const v = judge(L, ar.rows[j], sport, ef); items.push({ at: j, line: { target: null, row: ar.rows[j], verdict: v.v, why: v.why, extra: true, done: true, ...(L && !L.steady ? { like: true } : {}), ...(v.zone ? { zone: v.zone } : {}), ...(v.easy ? { easy: true } : {}) } }); });
    items.sort((a, b) => a.at - b.at).forEach(x => lines.push(x.line));
  }
  // Auftrag 38: lockere Teile (aus lockeren Hauptteil-Schritten bzw. selbst eingetragen in Zone 1-2) zählen nicht als Intervall
  const IL = lines.filter(l => !steadyLine(l));
  const doneLines = IL.filter(l => l.done && l.row);
  // Auftrag 37: Durchschnitte und Verlauf nur aus echten Werten (nicht aus „wie geplant“)
  const measured = doneLines.filter(l => !l.row!.plan);
  const full = measured.filter(l => l.verdict !== 'short');
  const work = measured.map(l => l.row!);
  const w = (k: keyof IvRow) => r1(wavg(work.map(r => ({ v: num(r[k]), w: num(r.sec) || num(r.m) || 1 }))));
  const paces = work.map(r => ({ v: paceToSec(r.pace) ?? (r.m && r.sec && sport === 'run' ? r.sec / (r.m / 1000) : null), w: num(r.sec) || 1 }));
  const p100 = work.map(r => ({ v: paceToSec(r.pace100) ?? (r.m && r.sec && sport === 'swim' ? r.sec / (r.m / 100) : null), w: num(r.m) || 1 }));
  const perfs = full.map(l => perf(l.row!, sport));
  const p1 = perfs.find(x => x != null) ?? null, pN = [...perfs].reverse().find(x => x != null) ?? null;
  const hrs = full.map(l => num(l.row!.hr)).filter((x): x is number => x != null);
  const rec = measured.map(l => { const r = l.row!; const top = num(r.maxHr) ?? num(r.hr); return top != null && num(r.restHr) != null && r.restSec ? top - num(r.restHr)! : null; }).filter((x): x is number => x != null);
  const restRows = work.filter(r => num(r.restSec));
  return {
    sport, source: ar.source, planned: hardTargets(targets).length, done: doneLines.filter(l => !l.extra).length, extra: IL.filter(l => l.extra).length,
    missing: IL.filter(l => l.verdict === 'missing').length, open: IL.filter(l => l.verdict === 'missing' && l.why === 'nicht eingetragen').length, short: IL.filter(l => l.verdict === 'short').length,
    inTarget: IL.filter(l => l.verdict === 'ok').length, tooHard: IL.filter(l => l.verdict === 'hard').length, tooEasy: IL.filter(l => l.verdict === 'easy').length,
    judged: IL.filter(l => l.verdict === 'ok' || l.verdict === 'hard' || l.verdict === 'easy').length, asPlanned: IL.filter(l => l.verdict === 'plan').length,
    zoneFaster: IL.filter(l => l.zone === 'faster').length, zoneSlower: IL.filter(l => l.zone === 'slower').length, fasterEasy: IL.filter(l => l.easy).length,
    lines,
    work: { sec: r0(avg(work.map(r => num(r.sec)))), hr: r0(w('hr')), maxHr: r0(avg(work.map(r => num(r.maxHr)))), paceSec: r0(wavg(paces)), power: r0(w('power')), speed: w('speed'), pace100: r0(wavg(p100)), cad: r0(w('cad')), rpe: r1(avg(work.map(r => num(r.rpe)))) },
    rest: { sec: r0(avg(restRows.map(r => num(r.restSec)))), hr: r0(avg(restRows.map(r => num(r.restHr)))) },
    fadePct: full.length >= 2 && p1 && pN ? r1((1 - pN / p1) * 100) : null,
    hrRise: hrs.length >= 2 ? Math.round(hrs[hrs.length - 1] - hrs[0]) : null,
    recovery: rec.length ? Math.round(avg(rec)!) : null
  };
}

/* Zeilen als Runden (für Scores, Trends und die bestehende Intervall-Statistik): harte Teile „work“, Pausen „rest“ */
export function rowsToLaps(rows: IvRow[], sport: string): LapOut[] {
  const out: LapOut[] = []; let n = 1;
  for (const r of rows || []) {
    if (!hasIst(r) || r.plan) continue;
    const sec = num(r.sec), m = num(r.m);
    let speed: number | null = null;
    if (sport === 'run') { const p = paceToSec(r.pace); speed = p ? 1000 / p : m && sec ? m / sec : null; }
    else if (sport === 'bike') speed = num(r.speed) != null ? num(r.speed)! / 3.6 : m && sec ? m / sec : null;
    else { const p = paceToSec(r.pace100); speed = p ? 100 / p : m && sec ? m / sec : null; }
    const s = sec ?? (m && speed ? m / speed : null);
    out.push({ n: n++, sec: s != null ? Math.round(s) : 0, m: m ?? (s && speed ? Math.round(s * speed) : null), avgHr: num(r.hr), maxHr: num(r.maxHr), speed: speed != null ? Math.round(speed * 100) / 100 : null, power: num(r.power), kind: steadyRow(r) ? 'steady' : 'work' });
    if (num(r.restSec)) out.push({ n: n++, sec: Math.round(num(r.restSec)!), m: null, avgHr: num(r.restHr), maxHr: null, speed: null, power: null, kind: 'rest' });
  }
  return out;
}
/** Kurzform (wie IntervalOut aus der Aufzeichnung) für Stellen, die nur die Zusammenfassung brauchen */
export function evalToIntervalOut(e: IvEval | null): IntervalOut | null {
  if (!e || e.done + e.extra < 1) return null;
  const work = e.lines.filter(l => l.done && l.row && !l.row.plan && !steadyLine(l)); if (!work.length) return null;
  const hr1 = num(work[0]?.row?.hr), hrN = num(work[work.length - 1]?.row?.hr);
  return { count: work.length, workSec: Math.round(work.reduce((a, l) => a + (num(l.row!.sec) || 0), 0)), avgHrWork: e.work.hr, hrDriftPct: hr1 && hrN && work.length >= 2 ? r1((hrN / hr1 - 1) * 100) : null, dropPct: e.fadePct, recoveryHrDrop: e.recovery, lapsHr: work.map(l => num(l.row!.hr)) };
}
/** Hat diese Einheit von Hand eingetragene Intervalle? */
export const manualIntervals = (st: any): IvRow[] | null => (st && ((st.metricsSrc || {}).intervals === 'manual' || (st.metricsManual || {}).intervals) && Array.isArray((st.metrics || {}).intervals) ? st.metrics.intervals.filter(hasIst) : null);
export { hasIst as rowHasValues };

/* ---------- Eingabe prüfen (eine Zeile) ---------- */
export const IV_LIMITS: Record<string, [number, number]> = { sec: [5, 4 * 3600], m: [10, 100000], hr: [30, 230], maxHr: [30, 230], restHr: [30, 230], power: [20, 2000], speed: [3, 80], cad: [20, 230], spl: [4, 80], rpe: [1, 10], restSec: [0, 3600] };
/* Auftrag 34: Grenzen je Sportart. Schwimm-Zugfrequenz liegt oft bei 15–40 Zügen/min (Brust, ruhiges Kraul); die Lauf-/Rad-Grenze ab 20
   meldete echte Schwimm-Abschnitte (16 Züge/min) als „widersprüchlich“. */
export const ivLimit = (k: string, sport?: string | null): [number, number] | undefined => k === 'cad' && sport === 'swim' ? [5, 80] : IV_LIMITS[k];

/* ---------- intervals.icu: erkannte Abschnitte (icu_intervals) ----------
   Typ WORK = hart, RECOVERY/REST = Pause, sonst Ein-/Auslaufen. Gleich lange „harte“ Abschnitte ohne Pausen (automatische Runden) zählen nicht. */
export function segmentsFromIcu(list: any[], sport: string): Seg[] {
  const ok = (v: any) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);
  const segs: Seg[] = (Array.isArray(list) ? list : []).filter(x => x && (ok(x.moving_time) || ok(x.elapsed_time))).map((x: any, i: number) => {
    const ty = String(x.type || '').toUpperCase();
    const kind: LapOut['kind'] = ty === 'WORK' ? 'work' : ty === 'RECOVERY' || ty === 'REST' ? 'rest' : ty === 'WARMUP' ? 'warmup' : ty === 'COOLDOWN' ? 'cooldown' : 'steady';
    const sec = ok(x.moving_time) || ok(x.elapsed_time)!;
    const cad = ok(x.average_cadence);
    return { n: i + 1, sec: Math.round(sec), m: ok(x.distance) != null ? Math.round(x.distance) : null, avgHr: ok(x.average_heartrate) != null ? Math.round(x.average_heartrate) : null, maxHr: ok(x.max_heartrate) != null ? Math.round(x.max_heartrate) : null,
      speed: ok(x.average_speed), power: ok(x.average_watts) != null ? Math.round(x.average_watts) : null, kind,
      ...(cad ? { cad: Math.round(sport === 'run' && cad < 120 ? cad * 2 : cad) } : {}) };
  });
  const work = segs.filter(s => s.kind === 'work');
  if (!work.length || (!segs.some(s => s.kind === 'rest') && isAutoLaps(work as any))) return [];
  return segs;
}

/** Auftrag 48: vorgeschlagene Strecke einer Wiederholung – vom Plan (z. B. 100 m), sonst die selbst eingetragene bzw. gemessene Strecke der
    Wiederholung davor im selben Satz (z. B. 600 m). Damit reicht die Pace, die Dauer rechnet sich. */
export function suggestedM(rows: IvRow[], i: number, t: IvTarget | null): number | null {
  if (t && t.m) return t.m;
  const r = rows[i]; if (!r) return null;
  for (let j = i - 1; j >= 0; j--) {
    const x = rows[j]; if (!x) continue;
    if ((x.set ?? null) !== (r.set ?? null)) break;
    const m = num(x.m); if (m && !(x.by && (x.by.m === 'c'))) return m;
  }
  return null;
}
