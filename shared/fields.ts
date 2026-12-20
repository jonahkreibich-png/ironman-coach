/* Felder statt Notizfeld (Auftrag 7, Punkt 3): jede Sportart hat die Werte, die bisher in Notizen standen.
   Gespeichert wird in der Einheit (session/custom) unter metrics, je Feld mit Quelle (metricsSrc: Uhr, intervals.icu, Notiz, von Hand).
   Werte aus verbundenen Apps füllen die Felder automatisch, von Hand geändert gilt die Hand (metricsManual).
   Dazu: alte Notizen in Felder übertragen, Pulszone („Zone 3 statt 2“) und CTL/ATL/TSB des Tages berechnen.
   Scores, Coach und Analyse lesen die Felder über fieldsOf(). */
import * as C from './core';
import { kindOf, mainKind, BIKE_KIND_LABEL } from './bikespeed';
import { mainPart } from './sections';
import { GOALS, legsOf } from './goals';
import { vdot, timeForVdot } from './vdot';
import { testGuide, testKeyOf } from './testguide';
import { OFF_BIKE_BASE, TRI_BIKE_IF, OPEN_WATER_F, wetsuitF, swimRaceAdd } from './prognosis';
import { wattsTrusted } from './scores';
import { mmss as mmssI } from './i18n';
import { STROKES, STROKE_PARTS, strokeKey, type StrokeKey } from './strokes'; // Auftrag 54: eine Stelle für Minuten:Sekunden (vorher „1:60“)

export type FieldKind = 'num' | 'pace' | 'text' | 'select' | 'splits' | 'exercises';
export interface FieldDef { key: string; label: string; unit?: string; kind: FieldKind; options?: [string, string][]; ph?: string; more?: boolean; /** nur bei Tests */ test?: boolean; /** Auftrag 56 (5): Block der Lage unter „Weitere Werte“ */ stroke?: StrokeKey }
export interface Split { km: number; pace: string; hr: number | null }
export interface ExerciseDone { name: string; sets: number | null; reps: string; kg: number | null }

export const SPORT_FIELDS: Record<string, FieldDef[]> = {
  run: [
    // Auftrag 48: Strecke → Pace bzw. Tempo → Dauer (zwei eintragen, das dritte rechnet die App: shared/triple tripleTotals)
    { key: 'km', label: 'Distanz', unit: 'km', kind: 'num' }, { key: 'pace', label: 'Ø Pace', unit: '/km', kind: 'pace', ph: '6:20' },
    { key: 'min', label: 'Dauer', unit: 'min', kind: 'num' }, { key: 'hr', label: 'Ø Puls', unit: 'bpm', kind: 'num' }, { key: 'maxHr', label: 'max. Puls', unit: 'bpm', kind: 'num' },
    { key: 'decoupling', label: 'Puls-Anstieg (Entkopplung)', unit: '%', kind: 'num' }, { key: 'efficiency', label: 'aerobe Effizienz', kind: 'num' },
    { key: 'cadence', label: 'Kadenz', unit: 'spm', kind: 'num' }, { key: 'vertRatio', label: 'vertikales Verhältnis', unit: '%', kind: 'num', more: true },
    { key: 'vo2max', label: 'VO2max', kind: 'num', more: true }, { key: 'cardioRecovery', label: 'Cardio-Erholung', unit: 'bpm', kind: 'num', more: true },
    { key: 'splits', label: 'Splits je km', kind: 'splits', more: true },
    // Auftrag 21: weitere Werte (aus Uhr bzw. Quelle, von Hand änderbar)
    { key: 'ascent', label: 'Höhenmeter', unit: 'm', kind: 'num', more: true }, { key: 'strideLen', label: 'Schrittlänge', unit: 'cm', kind: 'num', more: true },
    { key: 'gct', label: 'Bodenkontaktzeit', unit: 'ms', kind: 'num', more: true }, { key: 'power', label: 'Leistung', unit: 'W', kind: 'num', more: true },
    { key: 'temp', label: 'Temperatur', unit: '°C', kind: 'num', more: true },
    { key: 'surface', label: 'Untergrund', kind: 'select', more: true, options: [['', '–'], ['road', 'Straße/Asphalt'], ['trail', 'Wald/Trail'], ['track', 'Bahn'], ['treadmill', 'Laufband'], ['mixed', 'gemischt']] },
    { key: 'shoe', label: 'Schuh', kind: 'text', more: true, ph: 'z. B. Pegasus 40' },
    { key: 'testHr', label: 'Test: Ø Puls der letzten 20 min', unit: 'bpm', kind: 'num', test: true }, { key: 'testPace', label: 'Test: Ø Pace der 30 min', unit: '/km', kind: 'pace', ph: '4:40', test: true }
  ],
  bike: [
    { key: 'km', label: 'Distanz', unit: 'km', kind: 'num' }, { key: 'speed', label: 'Ø Tempo', unit: 'km/h', kind: 'num' }, { key: 'min', label: 'Dauer', unit: 'min', kind: 'num' },
    { key: 'power', label: 'Ø Watt', unit: 'W', kind: 'num' }, { key: 'maxPower', label: 'max. Watt', unit: 'W', kind: 'num' },
    { key: 'cadence', label: 'Ø Trittfrequenz', unit: 'rpm', kind: 'num' }, { key: 'maxCadence', label: 'max. Trittfrequenz', unit: 'rpm', kind: 'num', more: true },
    { key: 'hr', label: 'Ø Puls', unit: 'bpm', kind: 'num' }, { key: 'maxHr', label: 'max. Puls', unit: 'bpm', kind: 'num' },
    { key: 'indoor', label: 'Wo', kind: 'select', options: [['', '–'], ['in', 'drinnen (Smart Trainer)'], ['basic', 'drinnen (einfache Rolle)'], ['out', 'draußen']] },
    { key: 'bikeType', label: 'Rad', kind: 'select', options: [['', '–'], ['gravel', 'Gravelbike'], ['road', 'Rennrad'], ['mtb', 'Mountainbike'], ['other', 'anderes']] },
    { key: 'np', label: 'Normalized Power', unit: 'W', kind: 'num', more: true }, { key: 'ascent', label: 'Höhenmeter', unit: 'm', kind: 'num', more: true },
    { key: 'temp', label: 'Temperatur', unit: '°C', kind: 'num', more: true },
    { key: 'carbs', label: 'Verpflegung: Kohlenhydrate', unit: 'g', kind: 'num', more: true }, { key: 'fluid', label: 'Verpflegung: Trinken', unit: 'ml', kind: 'num', more: true },
    { key: 'testHr', label: 'Test: Ø Puls der 20 min', unit: 'bpm', kind: 'num', test: true }, { key: 'testPower', label: 'Test: Ø Watt der 20 min (falls gemessen)', unit: 'W', kind: 'num', test: true },
    { key: 'testSpeed', label: 'Test: Ø Tempo der 20 min (flach)', unit: 'km/h', kind: 'num', test: true }
  ],
  swim: [
    { key: 'meters', label: 'Distanz', unit: 'm', kind: 'num' }, { key: 'pace100', label: 'Ø Pace Kraul', unit: '/100 m', kind: 'pace', ph: '2:30' },
    { key: 'min', label: 'Dauer', unit: 'min', kind: 'num' },
    { key: 'longestCrawl', label: 'längste Strecke Kraul am Stück', unit: 'm', kind: 'num' }, { key: 'longestPull', label: 'längste Strecke mit Pull Buoy am Stück', unit: 'm', kind: 'num' }, { key: 'crawlShare', label: 'Anteil Kraul (Rest Brust)', unit: '%', kind: 'num' },
    { key: 'technique', label: 'Technik-Schwerpunkt oder -Problem', kind: 'text', ph: 'z. B. Atmung, Beine sinken ab' },
    { key: 'hr', label: 'Ø Puls', unit: 'bpm', kind: 'num', more: true }, { key: 'maxHr', label: 'max. Puls', unit: 'bpm', kind: 'num', more: true },

    { key: 'poolLen', label: 'Beckenlänge', kind: 'select', more: true, options: [['', '–'], ['25', '25 m'], ['50', '50 m']] },
    { key: 'aids', label: 'benutzte Hilfsmittel', kind: 'text', more: true, ph: 'z. B. Pull Buoy, Kickbrett' },
    { key: 'crawl25', label: 'Test: Ø Zeit für eine 25-m-Bahn Kraul', kind: 'pace', ph: '0:35', test: true }, { key: 'breast200', label: 'Test: Zeit für die ganzen 200 m Brust', unit: 'min', kind: 'pace', ph: '4:30', test: true },
    { key: 'css400', label: 'Test: Zeit für die ganzen 400 m Kraul', unit: 'min', kind: 'pace', ph: '8:30', test: true }, { key: 'css200', label: 'Test: Zeit für die ganzen 200 m Kraul', unit: 'min', kind: 'pace', ph: '4:05', test: true },
    { key: 't30m', label: 'Test T30: Meter in 30 min', unit: 'm', kind: 'num', ph: '1500', test: true },
    // Auftrag 56 (5): je Lage ein Block (Kraul: die bisherigen Felder Züge pro Bahn, Züge pro Minute, Meter pro Zug, SWOLF; Brust-Pace wie bisher)
    ...STROKES.flatMap(([sk]) => STROKE_PARTS.filter(p => !(sk === 'crawl' && p.part === 'P100')).map(p => ({ key: strokeKey(sk, p.part), label: p.label, unit: p.unit, kind: p.kind, more: true, stroke: sk, ...(p.kind === 'pace' ? { ph: '2:45' } : {}) } as FieldDef)))
  ],
  strength: [
    { key: 'area', label: 'Bereich', kind: 'select', options: [['', '–'], ['upper', 'Oberkörper'], ['lower', 'Unterkörper'], ['core', 'Rumpf'], ['full', 'Ganzkörper']] },
    { key: 'min', label: 'Dauer', unit: 'min', kind: 'num' },
    { key: 'exercises', label: 'Übungen (Sätze × Wdh × Gewicht)', kind: 'exercises' }
  ],
  football: [
    { key: 'kind', label: 'Art', kind: 'select', options: [['', '–'], ['training', 'Training'], ['game', 'Spiel']] },
    { key: 'min', label: 'Einsatzminuten', unit: 'min', kind: 'num' }, { key: 'hr', label: 'Ø Puls', unit: 'bpm', kind: 'num' }, { key: 'maxHr', label: 'max. Puls', unit: 'bpm', kind: 'num' },
    { key: 'km', label: 'Distanz', unit: 'km', kind: 'num', more: true }, { key: 'sprints', label: 'Sprints', kind: 'num', more: true }
  ]
};
/* Für alle Sportarten (oben in der Einheit, nicht in metrics) */
export const FEEL: [string, string][] = [['1', 'sehr frisch'], ['2', 'frisch'], ['3', 'normal'], ['4', 'müde'], ['5', 'sehr müde']];

const num = (v: any): number | null => { if (v == null || v === '') return null; const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : null; };
const paceSec = (v: any): number | null => { const m = /^(\d+)[:.,](\d{1,2})$/.exec(String(v == null ? '' : v).trim()); return m ? +m[1] * 60 + +m[2] : null; };
const mmss = (s: number) => mmssI(s);

/* ---------- Werte einer Einheit lesen (für Scores, Coach, Analyse) ---------- */
export interface Fields { min: number | null; km: number | null; meters: number | null; paceSec: number | null; pace100: number | null; hr: number | null; maxHr: number | null;
  decoupling: number | null; efficiency: number | null; cadence: number | null; vertRatio: number | null; vo2max: number | null; cardioRecovery: number | null;
  power: number | null; maxPower: number | null; maxCadence: number | null; speed: number | null; indoor: boolean | null; bikeType: string | null;
  spl: number | null; rate: number | null; dps: number | null; longestCrawl: number | null; longestPull: number | null; crawlShare: number | null; technique: string;
  area: string | null; exercises: ExerciseDone[]; kind: string | null; splits: Split[]; rpe: number | null; feel: number | null; deviation: string; notes: string;
  /** Auftrag 21: weitere Werte */
  ascent: number | null; strideLen: number | null; gct: number | null; temp: number | null; surface: string | null; shoe: string; np: number | null; carbs: number | null; fluid: number | null;
  /** Rolle: smart (Watt gemessen) oder basic (einfache Rolle, Watt/Tempo nur geschätzt) */ trainer: 'smart' | 'basic' | null;
  paceBreast: number | null; swolf: number | null; poolLen: number | null; aids: string; sprints: number | null;
  /** Schwimmen: Meter pro Herzschlag (Effizienz, nur mit Puls) */ swimEff: number | null }
export function fieldsOf(st: any, sport?: string): Fields {
  const m = (st && st.metrics) || {};
  const km = num(m.km), min = num(m.min), meters = num(m.meters);
  let pace = paceSec(m.pace); if (pace == null && km && min && sport === 'run') pace = Math.round(min * 60 / km);
  let p100 = paceSec(m.pace100); if (p100 == null && meters && min && sport === 'swim') p100 = Math.round(min * 60 / (meters / 100));
  let speed = num(m.speed); if (speed == null && km && min && sport === 'bike') speed = Math.round(km / (min / 60) * 10) / 10;
  return {
    min, km, meters, paceSec: pace, pace100: p100, hr: num(m.hr), maxHr: num(m.maxHr), decoupling: num(m.decoupling), efficiency: num(m.efficiency), cadence: num(m.cadence),
    vertRatio: num(m.vertRatio), vo2max: num(m.vo2max), cardioRecovery: num(m.cardioRecovery), power: num(m.power), maxPower: num(m.maxPower), maxCadence: num(m.maxCadence), speed,
    indoor: m.indoor === 'in' || m.indoor === 'basic' ? true : m.indoor === 'out' ? false : null, bikeType: m.bikeType || null,
    spl: num(m.spl), rate: num(m.rate), dps: num(m.dps), longestCrawl: num(m.longestCrawl), longestPull: num(m.longestPull), crawlShare: num(m.crawlShare), technique: String(m.technique || ''),
    area: m.area || null, exercises: Array.isArray(m.exercises) ? m.exercises : [], kind: m.kind || null, splits: Array.isArray(m.splits) ? m.splits : [],
    rpe: num(st && st.rpe), feel: num(st && st.feel), deviation: String((st && st.deviation) || ''), notes: String((st && (st.notes ?? st.description)) || ''),
    ascent: num(m.ascent), strideLen: num(m.strideLen) ?? (sport === 'run' && num(m.cadence) && km && min ? Math.round(km * 1000 / (min * num(m.cadence)!) * 100) / 100 : null),
    gct: num(m.gct), temp: num(m.temp), surface: m.surface || null, shoe: String(m.shoe || ''), np: num(m.np), carbs: num(m.carbs), fluid: num(m.fluid),
    trainer: m.indoor === 'basic' ? 'basic' : m.indoor === 'in' ? 'smart' : null,
    paceBreast: paceSec(m.paceBreast), swolf: num(m.swolf), poolLen: num(m.poolLen), aids: String(m.aids || ''), sprints: num(m.sprints),
    swimEff: sport === 'swim' && meters && min && num(m.hr) ? Math.round(meters / (min * num(m.hr)!) * 100) / 100 : null
  };
}

/* ---------- Automatisch berechnet ---------- */
/* Pulszone aus dem Ø-Puls (Anteil vom Schwellenpuls, wie in den Zonen der App) */
export function hrZone(hr: number, lthr: number): number { const f = hr / lthr; return f < 0.81 ? 1 : f < 0.9 ? 2 : f < 0.94 ? 3 : f <= 1.02 ? 4 : 5; }
export function plannedZone(s: any): number | null { const z = [...String((s && s.zone) || '').matchAll(/\d/g)].map(x => +x[0]); return z.length ? Math.max(...z) : null; }
/* „Zone 3 statt 2“ oder „Zone 2 wie geplant“; null ohne Puls */
export function zoneVerdict(s: any, st: any, thr: any, act?: any): { zone: number; planned: number | null; text: string; over: boolean; main?: boolean } | null {
  const sport = s && s.sport; if (sport !== 'run' && sport !== 'bike' && sport !== 'football') return null;
  // Auftrag 35: Zone des Hauptteils (ohne Aufwärmen/Ausklang), sonst der ganzen Einheit
  const mp = sport === 'football' ? null : mainPart(s, st, act || null, thr || {}, sport);
  const f = fieldsOf(st, sport); const hr = (mp && mp.hr) || f.hr; if (!hr) return null;
  const lthr = sport === 'bike' ? (thr && thr.lthrBike) || 0 : (thr && thr.lthrRun) || 0; if (!lthr) return null;
  const zone = hrZone(hr, lthr); const planned = sport === 'football' ? null : plannedZone(s);
  const over = planned != null && zone > planned;
  const where = mp && mp.hr ? ' (Hauptteil)' : '';
  return { zone, planned, over, main: !!where, text: (planned == null ? `Zone ${zone}` : zone === planned ? `Zone ${zone} wie geplant` : `Zone ${zone} statt ${planned}`) + where };
}
/* Fitness, Müdigkeit, Form an einem Tag: intervals.icu, sonst aus den eigenen Einheiten */
export function loadOn(state: any, weeks: any[], date: string): { ctl: number; atl: number; tsb: number; source: string } | null {
  const own = C.ownLoadSeries(state, weeks || [], date).find((x: any) => x.date === date);
  return own ? { ctl: Math.round(own.ctl), atl: Math.round(own.atl), tsb: Math.round(own.tsb), source: own.source } : null;
}

/* ---------- Werte aus Aufzeichnungen (Uhr, HealthFit, intervals.icu) ---------- */
export function splitsFromLaps(laps: any[]): Split[] {
  const km = (laps || []).filter(l => l && l.m && l.m >= 950 && l.m <= 1050 && l.sec);
  if (km.length < 2) return [];
  return km.slice(0, 50).map((l, i) => ({ km: i + 1, pace: mmss(l.sec * 1000 / l.m), hr: l.avgHr ?? null }));
}
/* Felder aus einer intervals.icu-Aktivität (nur, was die API wirklich liefert) */
export function fieldsFromIcu(a: any, sport: string): Record<string, any> {
  const m: Record<string, any> = {};
  const n = (k: string) => (typeof a[k] === 'number' && isFinite(a[k]) && a[k] > 0 ? a[k] : null);
  if (n('max_heartrate')) m.maxHr = String(Math.round(n('max_heartrate')!));
  const cad = n('average_cadence');
  if (cad && (sport === 'run' || sport === 'bike')) m.cadence = String(Math.round(sport === 'run' && cad < 120 ? cad * 2 : cad));
  const w = n('icu_average_watts') ?? n('average_watts');
  if (w && sport === 'bike') m.power = String(Math.round(w));
  if (typeof a.decoupling === 'number' && isFinite(a.decoupling) && (sport === 'run' || sport === 'bike')) m.decoupling = String(Math.round(a.decoupling * 10) / 10);
  if (n('icu_efficiency_factor') && (sport === 'run' || sport === 'bike')) m.efficiency = String(Math.round(n('icu_efficiency_factor')! * 100) / 100);
  if (sport === 'bike' && typeof a.trainer === 'boolean') m.indoor = a.trainer ? 'in' : 'out';
  // Auftrag 21: weitere Werte, nur was die API liefert
  if ((sport === 'run' || sport === 'bike') && n('total_elevation_gain')) m.ascent = String(Math.round(n('total_elevation_gain')!));
  if (typeof a.average_temp === 'number' && isFinite(a.average_temp) && (sport === 'run' || sport === 'bike')) m.temp = String(Math.round(a.average_temp));
  if (sport === 'bike' && n('icu_weighted_avg_watts')) m.np = String(Math.round(n('icu_weighted_avg_watts')!));
  if (sport === 'run' && w) m.power = String(Math.round(w));
  if (sport === 'run' && n('average_stride')) m.strideLen = String(Math.round(n('average_stride')! * 100) / 100);
  if (sport === 'swim' && n('pool_length')) m.poolLen = String(Math.round(n('pool_length')!));
  if (sport === 'football' && n('distance')) m.km = String(Math.round(n('distance')! / 10) / 100);
  return m;
}

/* ---------- Alte Notizen in Felder übertragen ---------- */
const D = '(\\d+(?:[.,]\\d+)?)';
const pick = (re: RegExp, t: string) => { const m = re.exec(t); return m ? m[1].replace(',', '.') : null; };
/* Liest typische Angaben aus einer Notiz, z. B. „5,07km, Ø6:21/km, ØHF153 (max165), aerobe Entkopplung 4,5%, Kadenz 163spm“ */
export function fieldsFromNote(text: string, sport: string): { metrics: Record<string, any>; rpe?: string; deviation?: string } {
  const t = String(text || '').toLowerCase();
  const m: Record<string, any> = {};
  const set = (k: string, v: string | null) => { if (v != null && v !== '') m[k] = v; };
  if (sport === 'swim') {
    const all = [...t.matchAll(/(\d{2,4})\s*m(?![a-zäöüß/])/g)].map(x => +x[1]).filter(x => x >= 200 && x <= 6000);
    if (all.length) set('meters', String(all[0]));
    const distances = swimDistancesFromText(t, true);
    if (distances.crawl) set('longestCrawl', String(distances.crawl));
    if (distances.pull) set('longestPull', String(distances.pull));
    set('spl', pick(new RegExp(D + '\\s*z(?:ue|ü)ge\\s*pro\\s*bahn'), t));
    const tech = /(problem[^.]*|atmung[^.]*|beine sinken[^.]*)/.exec(t); if (tech) set('technique', tech[1].trim().slice(0, 80));
  } else {
    set('km', pick(new RegExp(D + '\\s*km(?!\\s*/\\s*h)'), t));
  }
  // Dauer: „44min 31sek“, „33min“, „in 32:39“
  const ms = /(\d{1,3})\s*min(?:uten)?\s*(\d{1,2})\s*se[kc]/.exec(t);
  if (ms) set('min', String(Math.round((+ms[1] + +ms[2] / 60) * 10) / 10));
  else { const mm = /(\d{1,3})\s*min(?:uten)?\b(?!\s*\/)/.exec(t); const tt = /\bin\s*(\d{1,3}):(\d{2})\b/.exec(t);
    const many = (t.match(/\d+\s*min\b/g) || []).length > 2; // „5min warm up, dann 10min …“: Abschnitte, keine Gesamtdauer
    if (tt) set('min', String(Math.round((+tt[1] + +tt[2] / 60) * 10) / 10)); else if (mm && !many) set('min', mm[1]); }
  if (sport === 'run') {
    // Ø-Pace; ohne „Ø“ lieber aus Distanz und Zeit („letzter km auf 5:20/km“ ist keine Ø-Pace), Spannen („6:20-6:40“) nie
    const avgP = /ø\s*(\d{1,2}:\d{2})(?!\s*-)\s*(?:\/\s*km|pace|min\/km)/.exec(t);
    const anyP = /(?<![-\d:])(\d{1,2}:\d{2})\s*(?:\/\s*km|pace|min\/km)/.exec(t);
    const partial = anyP && /(auf|letzte[rn]?|schneller|ende|ausprobieren|steigerung)[^,.;]{0,25}$/.test(t.slice(0, anyP.index));
    if (avgP) set('pace', avgP[1]);
    else if (anyP && !partial) set('pace', anyP[1]);
    else if (m.km && m.min) set('pace', mmss(+m.min * 60 / +m.km));
    set('cadence', pick(/(?:kadenz|økadenz)\s*(\d{2,3})\s*(?:spm)?/, t));
    set('vertRatio', pick(new RegExp('vertikales?\\s*verh(?:ae|ä)ltnis\\s*' + D), t));
    set('vo2max', pick(new RegExp('vo2\\s*max\\s*' + D), t));
  }
  if (sport === 'run' || sport === 'bike') {
    set('decoupling', pick(new RegExp('entkopplung\\s*(-?\\d+(?:[.,]\\d+)?)\\s*%'), t));
    set('efficiency', pick(new RegExp('aerobe\\s*effizienz\\s*' + D), t));
  }
  if (sport === 'bike') {
    set('power', pick(/ø\s*(\d{2,4})\s*w(?:att)?\b/, t) || pick(/(\d{2,4})\s*watt\b/, t));
    set('maxPower', pick(/max\.?\s*(\d{2,4})\s*w\b/, t));
    set('cadence', pick(/ø\s*(\d{2,3})\s*rpm/, t) || pick(/(\d{2,3})\s*rpm/, t));
    set('maxCadence', pick(/max\.?\s*(\d{2,3})\s*rpm/, t));
    set('speed', pick(new RegExp(D + '\\s*km\\s*/\\s*h'), t));
    if (/home.?trainer|smart.?trainer|\brolle\b|indoor|kuipers/.test(t)) set('indoor', 'in'); else if (/outdoor|drau(?:ss|ß)en|gravel/.test(t)) set('indoor', 'out');
    if (/gravel/.test(t)) set('bikeType', 'gravel'); else if (/rennrad/.test(t)) set('bikeType', 'road');
  }
  if (sport === 'strength' && !(/oberk(?:oe|ö)rper/.test(t) && /unterk(?:oe|ö)rper/.test(t))) { if (/oberk(?:oe|ö)rper/.test(t)) set('area', 'upper'); else if (/unterk(?:oe|ö)rper|\bbeine\b/.test(t)) set('area', 'lower'); else if (/rumpf|core/.test(t)) set('area', 'core'); }
  if (sport === 'football') { if (/\bspiel\b|gespielt|match/.test(t)) set('kind', 'game'); else if (/training/.test(t)) set('kind', 'training'); }
  // Puls: „ØHF153“, „Ø153bpm“, „durchschnittlich 149 bpm“, „Øherzfrequenz 142bpm“; max: „(max165)“, „max 158bpm“
  const hr = /ø\s*(?:hf|herzfrequenz)?\s*(\d{2,3})\s*(?:bpm)?(?![\d:]|[.,]\d|\s*(?:rpm|w\b|watt|km|spm|m\b))/.exec(t) || /durchschnittlich\s*(\d{2,3})\s*bpm/.exec(t);
  if (hr && +hr[1] >= 60 && +hr[1] <= 220) set('hr', hr[1]);
  const mx = /max\.?\s*(?:hf\s*)?(\d{2,3})(?:\s*bpm|\))/.exec(t);
  if (mx && +mx[1] >= 80 && +mx[1] <= 230) set('maxHr', mx[1]);
  const rpe = /\brpe\s*(\d{1,2})\b/.exec(t);
  const dev = /((?:getauscht|verk(?:ue|ü)rzt|abgebrochen|ausgefallen|nur \d+\s*min wegen|leicht trainiert)[^.;:\n]{0,80})/i.exec(String(text || ''));
  return { metrics: m, ...(rpe && +rpe[1] >= 1 && +rpe[1] <= 10 ? { rpe: rpe[1] } : {}), ...(dev ? { deviation: dev[1].trim() } : {}) };
}
/* Einmalig: Notizen aller Einheiten in leere Felder übertragen. Die Notiz bleibt unverändert (nichts geht verloren).
   Liefert die Zahl der geänderten Einheiten. */
export function migrateNotes(state: any, weeks: any[]): number {
  let n = 0;
  const sportOf: Record<string, string> = {};
  C.planDays(weeks || []).forEach((d: any) => d.sessions.forEach((s: any) => { sportOf[s.id] = s.sport; }));
  const apply = (st: any, sport: string, text: string) => {
    if (!st || st.fieldsFromNotes || !text || !String(text).trim()) return false;
    const r = fieldsFromNote(text, sport);
    st.metrics = { ...(st.metrics || {}) }; st.metricsSrc = { ...(st.metricsSrc || {}) };
    let any = false;
    for (const [k, v] of Object.entries(r.metrics)) if (st.metrics[k] == null || st.metrics[k] === '') { st.metrics[k] = v; st.metricsSrc[k] = 'note'; any = true; }
    if (r.rpe && (st.rpe == null || st.rpe === '')) { st.rpe = r.rpe; any = true; }
    if (r.deviation && !st.deviation) { st.deviation = r.deviation; any = true; }
    st.fieldsFromNotes = 1;
    return any || true;
  };
  for (const [id, st] of Object.entries(state.sessions || {}) as [string, any][]) { if (sportOf[id] && sportOf[id] !== 'rest' && apply(st, sportOf[id], st.notes)) n++; }
  for (const list of Object.values(state.customWorkouts || {}) as any[][]) for (const w of list || []) if (apply(w, w.sport, w.description)) n++;
  return n;
}

/* ---------- Nach einem Test: Zonen, Pace und Watt automatisch aktualisieren (Auftrag 7 und 8) ----------
   Ein erledigter Test der letzten 21 Tage, der noch nicht übernommen wurde. Nur plausible Werte; jeder Test nur einmal.
   - Lauf: Belastungsrunde von 20-35 min von der Uhr (Ø-Puls × 1,01, der Puls der letzten 20 min liegt etwas höher), sonst die Testfelder
     (Ø-Puls der letzten 20 min, Ø-Pace), sonst Ø-Puls und Ø-Pace der Einheit. Puls 85-110 %, Pace 75-125 % der bisherigen Werte.
     Die aerobe Schwelle wächst im gleichen Verhältnis.
   - Rad: 20-min-Runde von der Uhr oder die Testfelder. Schwellenpuls Rad = Ø-Puls der 20 min, mit Wattmessung FTP = 95 % der Ø-Watt.
     Ohne Watt werden die Rad-Zonen nur über den Puls gesetzt.
   - Schwimmen (Kraul-Check): längste Strecke Kraul am Stück (Können und Lernstufe), Ø Zeit pro 25 m Kraul, Brust-Tempo aus 200 m Brust.
     CSS-Test: Schwimm-Schwelle = (Zeit 400 m − Zeit 200 m) / 2 pro 100 m. */
export type TestSportKey = 'run' | 'bike' | 'swim';
export interface TestUpdate { /** Auftrag 39: Herkunft (Name des Wettkampfs), sonst Lauftest/Radtest/Schwimmtest */ label?: string; sport: TestSportKey; sessionId: string; date: string; thresholds: Record<string, any>; skills?: Record<string, any>; settings?: Record<string, any>; text: string; title: string;
  /** Lauf (wie bisher) */ lthrRun?: number; thresholdPaceRunSec?: number | null; aetHr?: [number, number] | null }
const secOf = (v: any): number | null => { const m = /^(\d+)[:.,](\d{1,2})$/.exec(String(v == null ? '' : v).trim()); return m ? +m[1] * 60 + +m[2] : null; };
export function runTestUpdate(state: any, weeks: any[], profile: any, today: string): TestUpdate | null {
  const applied: string[] = profile.appliedTests || [];
  for (const d of C.planDays(weeks).filter((x: any) => x.date <= today && x.date >= C.addDays(today, -21)).reverse()) {
    for (const s of d.sessions) {
      if (!/test/i.test(s.title || '') || applied.includes(s.id) || !['run', 'bike', 'swim'].includes(s.sport)) continue;
      const u = testUpdateFor(state, profile, s, d.date); if (u) return u;
    }
  }
  return raceTestUpdate(state, weeks, profile, today);
}
/** Auftrag 49: Auswertung EINES Tests (für die Ergebnis-Karte auch mit force: ohne Plausibilitäts-Grenzen, nur nach Bestätigung) */
export function testUpdateFor(state: any, profile: any, s: any, date: string, o: { force?: boolean } = {}): TestUpdate | null {
  const th = profile.thresholds || {};
  const when = (d: string) => `${d.slice(8)}.${d.slice(5, 7)}.`;
  const st = (state.sessions || {})[s.id]; if (!st || !st.completed) return null;
  const act = st.activityId ? (state.activities || {})[st.activityId] : null;
  // Auftrag 52 (E1): Rückfrage offen (Einheit verwechselt, passt nicht zur Uhr, unmöglich) → nie still übernehmen; nach „Übernehmen“ ohne diese Werte
  const doubts = testValueDoubts(s, st, act, profile); if (doubts.length && !o.force) return null;
  const m = { ...(st.metrics || {}) }; doubts.forEach(d => { delete m[d.key]; });
  const far = (v: number | null | undefined, ref: number | null | undefined) => !o.force && v != null && ref != null && ref > 0 && Math.abs(v / ref - 1) > 0.2;
  const laps = ((act && act.laps) || []).filter((l: any) => l.kind !== 'rest');
  // Auftrag 43: Test-Art (5 km, 2 × 8 min, Rampe, T30); ohne Angabe der Standardtest
  const tk = (s.spec && s.spec.testKind) || '';
  if (s.sport === 'run') {
    let hr: number | null = null, pace: number | null = null;
    const lap = laps.filter((l: any) => (tk === '5k' ? l.sec >= 900 && l.sec <= 2700 : l.sec >= 1200 && l.sec <= 2100) && l.avgHr).sort((a: any, b: any) => (b.avgHr || 0) - (a.avgHr || 0))[0];
    if (lap) { hr = Math.round(lap.avgHr * 1.01); pace = lap.m ? Math.round(lap.sec * 1000 / lap.m) : null; }
    else if (num(m.testHr)) { hr = num(m.testHr); pace = secOf(m.testPace); }
    else { const f = fieldsOf(st, 'run'); hr = f.hr; pace = f.paceSec; }
    // 5 km sind schneller als die Schwelle: Pace wie bei einem 5-km-Wettkampf umrechnen, Puls liegt etwa 3 % über dem Schwellenpuls
    if (tk === '5k') { if (pace) pace = thresholdPaceFromRace(5, pace * 5); if (hr) hr = Math.round((lap ? lap.avgHr : hr) / RACE_HR.run_5k); }
    if (!hr) return null;
    const okHr = !th.lthrRun || (hr >= th.lthrRun * 0.85 && hr <= th.lthrRun * 1.1);
    // Auftrag 52: mehr als etwa 20 % neben dem bisherigen Wert → erst fragen (vorher 25 %)
    const okPace = pace == null || !th.thresholdPaceRunSec || (pace >= th.thresholdPaceRunSec * 0.8 && pace <= th.thresholdPaceRunSec * 1.2);
    if ((!okHr || !okPace) && !o.force) return null;
    const k = th.lthrRun ? hr / th.lthrRun : 1;
    const aet: [number, number] | null = th.aetHr ? [Math.round(th.aetHr[0] * k), Math.round(th.aetHr[1] * k)] : null;
    const parts = [`Schwellenpuls ${th.lthrRun || '–'} → ${hr}`, pace ? `Schwellen-Pace ${th.thresholdPaceRunSec ? mmss(th.thresholdPaceRunSec) : '–'} → ${mmss(pace)}/km` : '', aet ? `aerobe Schwelle ${th.aetHr[0]}-${th.aetHr[1]} → ${aet[0]}-${aet[1]}` : ''].filter(Boolean);
    return { sport: 'run', sessionId: s.id, date: date, lthrRun: hr, thresholdPaceRunSec: pace, aetHr: aet, title: 'Zonen aktualisiert',
      thresholds: { lthrRun: hr, ...(pace ? { thresholdPaceRunSec: pace } : {}), ...(aet ? { aetHr: aet } : {}) }, settings: { lthrRun: hr, ...(pace ? { thresholdPaceRunSec: pace } : {}) },
      text: `Aus deinem ${s.title} (${when(date)}): ${parts.join(', ')}. Alle Lauf-Zonen und Einheiten rechnen ab jetzt damit. Ändern kannst du die Werte unter Mehr → Zonen und Tests.` };
  }
  if (s.sport === 'bike') {
    let hr: number | null = null, watt: number | null = null, kmh: number | null = null;
    const lap = tk === 'ramp' ? null : laps.filter((l: any) => (tk === '2x8' ? l.sec >= 420 && l.sec <= 560 : l.sec >= 1080 && l.sec <= 1380) && l.avgHr).sort((a: any, b: any) => (b.avgHr || 0) - (a.avgHr || 0))[0];
    if (lap) { hr = Math.round(lap.avgHr); watt = lap.power || null; kmh = lap.speed ? lap.speed * 3.6 : null; }
    if (num(m.testHr)) hr = num(m.testHr);
    if (num(m.testPower)) watt = num(m.testPower);
    if (num(m.testSpeed)) kmh = num(m.testSpeed);
    // 2 × 8 min: Puls des zweiten Stücks liegt etwa 4 % über dem Schwellenpuls; Rampe: Puls am Ende ist kein Schwellenpuls (nur FTP)
    if (tk === '2x8' && hr) hr = Math.round(hr * 0.96);
    if (tk === 'ramp') { hr = null; kmh = null; }
    if (!hr && tk !== 'ramp') return null;
    if (hr && th.lthrBike && (hr < th.lthrBike * 0.85 || hr > th.lthrBike * 1.1) && !o.force) return null;
    // Auftrag 20: Watt nur von Wattmesser (draußen) oder Smart-Trainer (drinnen); die einfache Rolle schätzt sie nur
    const indoorT = !!((act && act.indoor) || m.indoor === 'in' || /rolle|trainer|indoor|zwift/i.test(`${(act && act.name) || ''} ${s.title || ''}`));
    // Auftrag 51: eine Regel (scores.ts wattsTrusted: Einstellung genau/ungenau/keine je Radart, Gerät in der Datei)
    const trusted = wattsTrusted({ indoor: indoorT, bikeType: m.bikeType || (act && act.bikeType) || null, name: `${(act && act.name) || ''} ${s.title || ''}`, date: (act && act.date) || null, powerDevice: (act && act.powerDevice) || null }, profile);
    const ftpF = tk === '2x8' ? 0.9 : tk === 'ramp' ? 0.75 : 0.95;
    const ftp = trusted && watt && watt > 50 && watt < (tk === 'ramp' ? 900 : 600) ? Math.round(watt * ftpF) : null;
    if (tk === 'ramp' && !ftp) return null;
    if (far(ftp, th.ftp)) return null;
    // Auftrag 12: Schwellen-Geschwindigkeit des benutzten Rads (20 min → 1 Stunde etwa 3 % langsamer); nur flach (unter 8 Höhenmeter pro km)
    const hilly = act && act.km && act.ascentM && act.ascentM / act.km > 8;
    const kind = kindOf({ indoor: (act && act.indoor) || m.indoor === 'in', bikeType: m.bikeType || (act && act.bikeType), name: act && act.name, title: s.title }, profile);
    const speed = kmh && kmh >= 15 && kmh <= 60 && !hilly ? Math.round(kmh * 0.97 * 10) / 10 : null;
    const speeds = speed ? { ...(th.bikeSpeeds || {}), [kind]: speed } : null;
    const parts = [hr ? `Schwellenpuls Rad ${th.lthrBike || '–'} → ${hr}` : '', ftp ? `FTP ${th.ftp || '–'} → ${ftp} W` : 'ohne Wattmessung: Rad-Zonen über den Puls', speed ? `Schwellen-Tempo ${BIKE_KIND_LABEL[kind]} ${String(speed).replace('.', ',')} km/h (flach)` : ''].filter(Boolean);
    return { sport: 'bike', sessionId: s.id, date: date, title: 'Rad-Zonen aktualisiert', thresholds: { ...(hr ? { lthrBike: hr } : {}), ...(ftp ? { ftp } : {}), ...(speeds ? { bikeSpeeds: speeds } : {}), ...(speed && kind === mainKind(profile) ? { thresholdSpeedBikeKmh: speed } : {}) }, settings: { lthrBike: hr },
      text: `Aus deinem ${s.title} (${when(date)}): ${parts.join(', ')}. Die Rad-Einheiten rechnen ab jetzt damit${ftp ? ', die Sweet-Spot-Intervalle auch mit Watt' : ''}.` };
  }
  // Schwimmen
  const longest = (act && act.swim && act.swim.longestContinuousM) || num(m.longestCrawl);
  // Auftrag 43: T30 – Meter in 30 min, Tempo pro 100 m ≈ Schwimm-Schwelle
  const t30 = num(m.t30m);
  if (tk === 't30' && t30 && t30 >= 500 && t30 <= 3500) {
    const css = Math.round(1800 / (t30 / 100));
    if (far(css, th.cssSec)) return null;
    if (css >= 60 && css <= 240) return { sport: 'swim', sessionId: s.id, date: date, title: 'Schwimm-Schwelle aktualisiert', thresholds: { cssSec: css }, skills: { swimCrawl: 'yes', swimCrawlM: Math.max(t30, profile.skills && profile.skills.swimCrawlM || 0) },
      text: `Aus deinem ${s.title} (${when(date)}): ${t30} m in 30 min, Schwimm-Schwelle (CSS) ${th.cssSec ? mmss(th.cssSec) : '–'} → ${mmss(css)}/100 m. Die Schwimm-Einheiten rechnen ab jetzt damit.` };
  }
  const t400 = secOf(m.css400), t200 = secOf(m.css200);
  if (t400 && t200 && t400 > t200) {
    const css = Math.round((t400 - t200) / 2);
    if (css < 60 || css > 240 || far(css, th.cssSec)) return null;
    return { sport: 'swim', sessionId: s.id, date: date, title: 'Schwimm-Schwelle aktualisiert', thresholds: { cssSec: css }, skills: { swimCrawl: 'yes', swimCrawlM: Math.max(400, profile.skills && profile.skills.swimCrawlM || 0) },
      text: `Aus deinem ${s.title} (${when(date)}): Schwimm-Schwelle (CSS) ${th.cssSec ? mmss(th.cssSec) : '–'} → ${mmss(css)}/100 m. Die Schwimm-Einheiten rechnen ab jetzt damit.` };
  }
  const c25 = secOf(m.crawl25), b200 = secOf(m.breast200);
  if (!longest && !c25 && !b200) return null;
  if ((c25 && far(c25, ownRef(s, profile, 'crawl25'))) || (b200 && far(b200, ownRef(s, profile, 'breast200')))) return null;
  const t: Record<string, any> = {}; const sk: Record<string, any> = {}; const parts: string[] = [];
  if (longest) { sk.swimCrawlM = Math.max(longest, (profile.skills && profile.skills.swimCrawlM) || 0); sk.swimCrawl = longest >= 400 ? 'yes' : 'some'; parts.push(`Kraul am Stück: ${longest} m${longest >= 400 ? ' (ab jetzt CSS-Test statt Kraul-Check)' : ''}`); }
  if (c25 && c25 >= 12 && c25 <= 90) { t.crawl25Sec = c25; parts.push(`25 m Kraul in Ø ${mmss(c25)}${num(m.spl) ? ` mit ${num(m.spl)} Zügen` : ''}`); }
  if (b200 && b200 >= 150 && b200 <= 600) { t.breast100Sec = Math.round(b200 / 2); parts.push(`Brust-Tempo ${mmss(Math.round(b200 / 2))}/100 m`); }
  return { sport: 'swim', sessionId: s.id, date: date, title: 'Schwimmtest ausgewertet', thresholds: t, skills: sk,
    text: `Aus deinem ${s.title} (${when(date)}): ${parts.join(', ')}. Schwimm-Score und Technik-Stufe richten sich danach.` };
}


/* Auftrag 52: Pace statt Zeit bzw. Einheit verwechselt (Fehlerart E1). Nutzer 1 trug beim Kraul-Check „200 m Brust“ = 2:31 ein – das war
   die Pace pro 100 m, die Uhr zeigte 5:02 für die 200 m; daraus wurde Brust-Tempo 1:16/100 m. Ein Prüfer für alle Zeit- und Pace-Felder
   aller Tests: (1) Abgleich mit der Einheit selbst (Intervalle bzw. Runden derselben Einheit), (2) sonst mit den eigenen bisherigen Werten.
   Liegt der Wert mehr als 20 % daneben, eine andere Lesart (pro 100 m statt für die ganze Strecke, Gesamtzeit statt Pace) aber passt,
   wird gefragt statt übernommen. Bestätigt („stimmt so“) steht der Schlüssel in st.testOk. */
export interface TestValueSpec { key: string; what: string; per: number; alt: { f: number; what: string } | null; kind: 'time' | 'pace' | 'num' }
export const TEST_TIME_FIELDS: Record<string, TestValueSpec> = {
  crawl25: { key: 'crawl25', what: 'eine 25-m-Bahn Kraul', per: 25, alt: { f: 1 / 4, what: 'pro 100 m' }, kind: 'time' },
  breast200: { key: 'breast200', what: '200 m Brust', per: 200, alt: { f: 2, what: 'pro 100 m' }, kind: 'time' },
  css200: { key: 'css200', what: '200 m Kraul', per: 200, alt: { f: 2, what: 'pro 100 m' }, kind: 'time' },
  css400: { key: 'css400', what: '400 m Kraul', per: 400, alt: { f: 4, what: 'pro 100 m' }, kind: 'time' },
  testPace: { key: 'testPace', what: '1 km (Ø Pace)', per: 1000, alt: null, kind: 'pace' },
  testPower: { key: 'testPower', what: 'Ø Watt', per: 0, alt: null, kind: 'num' },
  testHr: { key: 'testHr', what: 'Ø Puls', per: 0, alt: null, kind: 'num' },
  testSpeed: { key: 'testSpeed', what: 'Ø Tempo', per: 0, alt: null, kind: 'num' }
};
/** Physikalische Grenzen (schneller als Weltrekord bzw. unmöglich): nie übernehmen, auch nicht nach „Übernehmen“ */
export const TEST_LIMITS: Record<string, [number, number]> = { crawl25: [10, 150], breast200: [120, 900], css200: [100, 900], css400: [215, 1800], testPace: [150, 1200], testPower: [30, 900], testHr: [80, 230], testSpeed: [10, 60], t30m: [300, 3500] };
export interface TestDoubt { key: string; text: string; entered: string; ref: string; src: 'watch' | 'own'; fix: { value: string; label: string } | null; ok: { label: string } }
const tFmt = (sec: number) => mmss(Math.round(sec));
/** Runde der Uhr bzw. Intervall des Test-Teils (für Lauf/Rad dieselbe Wahl wie testUpdateFor) */
function testLap(s: any, act: any): any {
  const tk = (s.spec && s.spec.testKind) || ''; const laps = ((act && act.laps) || []).filter((l: any) => l.kind !== 'rest');
  if (s.sport === 'run') return laps.filter((l: any) => (tk === '5k' ? l.sec >= 900 && l.sec <= 2700 : l.sec >= 1200 && l.sec <= 2100) && l.avgHr).sort((a: any, b: any) => (b.avgHr || 0) - (a.avgHr || 0))[0] || null;
  if (s.sport === 'bike') return tk === 'ramp' ? null : laps.filter((l: any) => (tk === '2x8' ? l.sec >= 420 && l.sec <= 560 : l.sec >= 1080 && l.sec <= 1380) && l.avgHr).sort((a: any, b: any) => (b.avgHr || 0) - (a.avgHr || 0))[0] || null;
  return null;
}
/** Wert derselben Einheit zum Testfeld (Sekunden für die ganze Strecke bzw. Pace, Watt, Puls); null ohne Bezug */
function sessionRef(s: any, st: any, act: any, key: string): { v: number; watch: boolean } | null {
  const m = (st && st.metrics) || {};
  const r0 = (v: any, watch: boolean) => (typeof v === 'number' && v > 0 ? { v, watch } : null);
  if (s.sport === 'swim') {
    const g = testGuide(s); const part = g && g.parts.find(p => p.fields.some(f => f.key === key)); const spec = TEST_TIME_FIELDS[key]; if (!spec || !spec.per) return null;
    const stroke = key === 'breast200' ? 'breast' : 'crawl';
    const rows = (Array.isArray(m.intervals) ? m.intervals : []).filter((r: any) => r && +r.m === spec.per && +r.sec > 0 && (r.stroke || 'crawl') === stroke);
    const inPart = part ? rows.filter((r: any) => r.set === part.step) : [];
    let use = inPart.length ? inPart : rows;
    if (!use.length && act && act.laps) use = act.laps.filter((l: any) => l.kind !== 'rest' && +l.m === spec.per && +l.sec > 0).map((l: any) => ({ sec: l.sec }));
    if (!use.length) return null;
    // von Hand eingetragene Intervalle tragen „by“ (Quelle je Wert), Runden der Uhr nicht
    return r0(use.reduce((a: number, r: any) => a + +r.sec, 0) / use.length, use.every((r: any) => !r.by));
  }
  const lap = testLap(s, act); if (!lap) return null;
  if (key === 'testPace') return r0(lap.m ? lap.sec * 1000 / lap.m : null, true);
  if (key === 'testHr') return r0(lap.avgHr, true);
  if (key === 'testPower') return r0(lap.power, true);
  if (key === 'testSpeed') return r0(lap.speed ? lap.speed * 3.6 : null, true);
  return null;
}
/** eigene bisherige Werte (für dieselbe Strecke bzw. Größe) */
function ownRef(s: any, profile: any, key: string): number | null {
  const th = (profile && profile.thresholds) || {}; const sk = (profile && profile.skills) || {}; const p = (v: any) => (typeof v === 'number' && v > 0 ? v : null);
  const tk = (s.spec && s.spec.testKind) || '';
  // einzelne Bahnen bzw. „zügig“ sind schneller als das Tempo der Trainings-Einheiten (Nutzer 1: 25 m in 0:29 bei 2:39/100 m im Training)
  if (key === 'crawl25') return p(th.crawl25Sec) || (p(sk.swimPaceCrawl) ? sk.swimPaceCrawl / 4 * 0.8 : null);
  if (key === 'breast200') return p(sk.swimPaceBreast) ? sk.swimPaceBreast * 2 * 0.95 : p(th.breast100Sec) ? th.breast100Sec * 2 : null;
  if (key === 'css400') return p(th.cssSec) ? th.cssSec * 4 : null;
  if (key === 'css200') return p(th.cssSec) ? th.cssSec * 2 * 0.96 : null;
  if (key === 'testPace') return p(th.thresholdPaceRunSec) ? th.thresholdPaceRunSec * (tk === '5k' ? 0.95 : 1) : null;
  if (key === 'testPower') return p(th.ftp) ? th.ftp / (tk === '2x8' ? 0.9 : tk === 'ramp' ? 0.75 : 0.95) : null;
  if (key === 'testHr') return s.sport === 'bike' ? p(th.lthrBike) : p(th.lthrRun);
  return null;
}
const off = (v: number, ref: number) => Math.abs(v / ref - 1);
/** alle Rückfragen zu Testfeldern einer erledigten Einheit (leer: alles passt bzw. bestätigt) */
export function testValueDoubts(s: any, st: any, act: any, profile: any): TestDoubt[] {
  const g = testGuide(s); if (!g || !st) return [];
  const m = st.metrics || {}; const ok: string[] = Array.isArray(st.testOk) ? st.testOk : []; const out: TestDoubt[] = [];
  for (const f of g.parts.flatMap(p => p.fields)) {
    const spec = TEST_TIME_FIELDS[f.key]; if (!spec || ok.includes(f.key)) continue;
    const raw = m[f.key]; if (raw == null || raw === '') continue;
    const v = spec.kind === 'num' ? num(raw) : secOf(raw); if (v == null || !(v > 0)) continue;
    const fmt = (x: number) => (spec.kind === 'num' ? String(Math.round(x)) : tFmt(x));
    const lim = TEST_LIMITS[f.key];
    const sr = sessionRef(s, st, act, f.key); const oref = ownRef(s, profile, f.key);
    const ref = sr ? sr.v : oref; const src: 'watch' | 'own' = sr ? 'watch' : 'own';
    const okLabel = { label: `${fmt(v)} stimmt` };
    if (lim && (v < lim[0] || v > lim[1])) { out.push({ key: f.key, entered: fmt(v), ref: ref ? fmt(ref) : '', src, text: `${fmt(v)} für ${spec.what} ist nicht möglich. Bitte prüfen.`, fix: ref && ref >= lim[0] && ref <= lim[1] ? { value: fmt(ref), label: `${fmt(ref)} eintragen` } : null, ok: okLabel }); continue; }
    // gleiche Einheit (Uhr bzw. Ablauf): enger (10 %), eigene bisherige Werte: etwa 20 %
    const tol = sr ? 0.1 : 0.2;
    if (!ref || off(v, ref) <= tol) continue;
    const alt = spec.alt ? v * spec.alt.f : null;
    const where = sr ? (sr.watch ? `Deine Uhr zeigt ${fmt(ref)}` : `Im Ablauf steht ${fmt(ref)}`) : `Bisher lagst du bei etwa ${fmt(ref)}`;
    if (alt && off(alt, ref) <= tol && (!lim || (alt >= lim[0] && alt <= lim[1])))
      out.push({ key: f.key, entered: fmt(v), ref: fmt(ref), src, text: `${fmt(v)} für ${spec.what}? ${where}. Meinst du ${fmt(alt)} (Zeit für ${spec.what}) und ${fmt(v)} war ${spec.alt!.what}?`, fix: { value: fmt(alt), label: `${fmt(alt)} eintragen` }, ok: okLabel });
    else if (src === 'watch')
      out.push({ key: f.key, entered: fmt(v), ref: fmt(ref), src, text: `${fmt(v)} für ${spec.what}? ${where}.`, fix: { value: fmt(ref), label: `${fmt(ref)} eintragen` }, ok: okLabel });
    // nur eigene Werte weichen ab (ohne andere Lesart): kein Fehler im Feld, aber erst nach „Übernehmen“ (testUpdateFor streng → Rückfrage)
  }
  return out;
}

/* Auftrag 52: schon übernommener Test mit verwechselter Einheit (Nutzer 1, Kraul-Check 8.12.) – beim nächsten Öffnen zur Korrektur anbieten.
   Vorschau: was sich an Zonen und Werten ändert. „Korrigieren“ trägt die Werte in die Einheit ein (wie von Hand, geht über den normalen
   Abgleich), stellt die alten Werte aus testLog.before wieder her und wertet den Test neu aus. Nur Tests der letzten 60 Tage. */
export interface TestFixOffer { sid: string; date: string; name: string; doubts: TestDoubt[]; preview: string[]; fixed: Record<string, string> }
function fixedTest(state: any, profile: any, s: any, date: string, fixed: Record<string, string>): { st: any; profile: any } {
  const st0 = (state.sessions || {})[s.id] || {};
  const st = { ...st0, metrics: { ...(st0.metrics || {}), ...fixed }, metricsSrc: { ...(st0.metricsSrc || {}), ...Object.fromEntries(Object.keys(fixed).map(k => [k, 'manual'])) } };
  let p = undoTestUpdate(profile, s.id); p = { ...p, appliedTests: (p.appliedTests || []).filter((x: string) => x !== s.id) };
  const st2 = { ...state, sessions: { ...(state.sessions || {}), [s.id]: st } };
  const u = testUpdateFor(st2, p, s, date) || testUpdateFor(st2, p, s, date, { force: true });
  return { st, profile: u ? applyTestUpdate(p, u) : { ...p, appliedTests: [...(p.appliedTests || []), s.id] } };
}
export function testFixOffers(state: any, weeks: any[], profile: any, today: string): TestFixOffer[] {
  const out: TestFixOffer[] = []; const applied: string[] = profile.appliedTests || [];
  for (const d of C.planDays(weeks).filter((x: any) => x.date <= today && x.date >= C.addDays(today, -60))) for (const s of d.sessions || []) {
    const g = testGuide(s); if (!g || !applied.includes(s.id)) continue;
    const log = ((profile.testLog || []) as TestLogEntry[]).find(x => x && x.id === s.id); if (!log || log.undone) continue;
    const st = (state.sessions || {})[s.id]; if (!st || !st.completed) continue;
    const act = st.activityId ? (state.activities || {})[st.activityId] : null;
    const doubts = testValueDoubts(s, st, act, profile).filter(x => x.fix); if (!doubts.length) continue;
    const fixed = Object.fromEntries(doubts.map(x => [x.key, x.fix!.value]));
    const after = fixedTest(state, profile, s, d.date, fixed).profile;
    const th0 = profile.thresholds || {}, th1 = after.thresholds || {};
    const preview = Object.keys(CHANGE_LABEL).filter(k => JSON.stringify(th0[k] ?? null) !== JSON.stringify(th1[k] ?? null))
      .map(k => (th0[k] == null ? `${CHANGE_LABEL[k][0]} neu: ${CHANGE_LABEL[k][1](th1[k])}` : `${CHANGE_LABEL[k][0]} ${CHANGE_LABEL[k][1](th0[k])} → ${th1[k] != null ? CHANGE_LABEL[k][1](th1[k]) : 'wie vor dem Test'}`));
    out.push({ sid: s.id, date: d.date, name: g.name, doubts, preview, fixed });
  }
  return out;
}
/** „Korrigieren“: neue Werte der Einheit und neues Profil (alte Werte aus testLog.before, dann neu ausgewertet) */
export function applyTestFix(state: any, weeks: any[], profile: any, sid: string, today: string): { st: any; profile: any } | null {
  const o = testFixOffers(state, weeks, profile, today).find(x => x.sid === sid); if (!o) return null;
  const s = C.planDays(weeks).flatMap((d: any) => d.sessions || []).find((x: any) => x.id === sid); if (!s) return null;
  return fixedTest(state, profile, s, o.date, o.fixed);
}

/* Auftrag 39: Ein A/B-Wettkampf mit Ergebnis zählt als Test seiner Sportart und aktualisiert die Zonen (einmal je Wettkampf, Kennung race:<Ziel>).
   Laufen (reines Laufrennen): Schwellen-Pace über VDOT (Tempo, das man etwa 60 min hält), Schwellenpuls aus dem Ø Puls des Rennens
   (5 km ÷ 1,03, 10 km ÷ 1,01, Halbmarathon ÷ 0,98, Marathon ÷ 0,93). Schwimmen (Schwimm-Wettkampf bzw. Teilzeit im Becken, 400-1900 m):
   CSS ≈ Renn-Tempo je 100 m. Rad (Rad-Event mit Wattmessung): FTP aus Ø Watt nach Dauer. Freiwasser und Triathlon-Rad/-Lauf (ermüdet, Wind,
   Neopren) ändern keine Zonen – der Wettkampf zählt trotzdem als Test im Plan-Rhythmus. C-Wettkämpfe (nicht am Limit) zählen nicht. */
export function thresholdPaceFromRace(km: number, sec: number): number | null {
  if (!(km > 0) || !(sec > 0)) return null;
  const v = vdot(km * 1000, sec / 60); if (!Number.isFinite(v) || v < 20 || v > 90) return null;
  let lo = 3000, hi = 30000;
  for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; if (timeForVdot(mid, v) < 60) lo = mid; else hi = mid; }
  return Math.round(3600 / ((lo + hi) / 2) * 1000);
}
const RACE_HR: Record<string, number> = { run_5k: 1.03, run_10k: 1.01, run_half: 0.98, run_marathon: 0.93 };
const fmtH = (sec: number) => { sec = Math.round(sec); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60; /* Auftrag 54: erst runden (sonst „4:60 min“) */ return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')} h` : `${m}:${String(s).padStart(2, '0')} min`; };
export function raceTestUpdate(state: any, weeks: any[], profile: any, today: string): TestUpdate | null {
  const th = profile.thresholds || {}; const applied: string[] = profile.appliedTests || [];
  const when = (d: string) => `${d.slice(8)}.${d.slice(5, 7)}.`;
  const goals = (Object.values(state.goals || {}) as any[])
    .filter(g => g && g.date && g.date <= today && g.date >= C.addDays(today, -21) && g.priority !== 'C' && g.result && (GOALS as any)[g.type] && g.type !== 'fitness')
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  for (const g of goals) {
    const key = 'race:' + g.id;
    const def = (GOALS as any)[g.type]; const legs = legsOf(g); const res = g.result || {};
    // Triathlon: Merker je Sportart (ein alter Merker „race:<id>“ steht nur für das Schwimmen, Auftrag 40)
    if (applied.includes(key) && def.group !== 'tri') continue;
    // Einheit des Wettkampfs im Plan (Puls bzw. Watt von der Uhr)
    const rs = C.planDays(weeks).filter((d: any) => d.date === g.date).flatMap((d: any) => d.sessions).find((s: any) => s && s.race && (!s.goalId || s.goalId === g.id));
    const st = rs ? (state.sessions || {})[rs.id] : null; const act = st && st.activityId ? (state.activities || {})[st.activityId] : null;
    const avgHr = num(st && st.metrics && st.metrics.hr) || (act && act.avgHr) || null;
    const name = g.name || 'Wettkampf';
    if (def.group === 'run' && res.timeSec && legs.length === 1) {
      const pace = thresholdPaceFromRace(legs[0].km, res.timeSec);
      const okPace = pace != null && (!th.thresholdPaceRunSec || (pace >= th.thresholdPaceRunSec * 0.75 && pace <= th.thresholdPaceRunSec * 1.25));
      const hr0 = avgHr && RACE_HR[g.type] ? Math.round(avgHr / RACE_HR[g.type]) : null;
      const hr = hr0 && (!th.lthrRun || (hr0 >= th.lthrRun * 0.85 && hr0 <= th.lthrRun * 1.1)) ? hr0 : null;
      if (!okPace && !hr) continue;
      const t: Record<string, any> = { ...(okPace ? { thresholdPaceRunSec: pace } : {}), ...(hr ? { lthrRun: hr } : {}) };
      const parts = [okPace ? `Schwellen-Pace ${th.thresholdPaceRunSec ? mmss(th.thresholdPaceRunSec) : '–'} → ${mmss(pace!)}/km` : '', hr ? `Schwellenpuls ${th.lthrRun || '–'} → ${hr}` : ''].filter(Boolean);
      return { label: name, sport: 'run', sessionId: key, date: g.date, title: 'Zonen aus dem Wettkampf', thresholdPaceRunSec: okPace ? pace : null, ...(hr ? { lthrRun: hr } : {}), thresholds: t, settings: t,
        text: `Dein ${name} (${when(g.date)}, ${fmtH(res.timeSec)}) zählt als Lauftest: ${parts.join(', ')}. Alle Lauf-Zonen und Einheiten rechnen ab jetzt damit; der nächste Lauftest kommt im 8-Wochen-Rhythmus. Ändern kannst du die Werte unter Mehr → Zonen und Tests.` };
    }
    const venue = g.course && g.course.swimVenue;
    // Auftrag 40 (Vorschlag 9): Triathlon – jede Teilzeit zählt für ihre Sportart (eigener Merker je Sportart), mit denselben Faktoren wie
    // die Prognose, nur umgekehrt: Laufen nach dem Rad (langsamer als frisch), Rad im Triathlon (unter der FTP), Freiwasser und Neopren.
    // Vorher zählte nur ein Becken-Schwimmen; Rad- und Lauf-Teil und Freiwasser änderten keine Zonen.
    if (def.group === 'tri') {
      const sp: any = res.splits || {};
      for (const sport of ['swim', 'bike', 'run'] as const) {
        const k2 = `${key}:${sport}`; if (applied.includes(k2) || (sport === 'swim' && applied.includes(key))) continue;
        const leg = legs.filter(l => l.sport === sport); const sec = num(sp[sport]);
        if (leg.length !== 1 || !sec) continue; // Duathlon: zwei Lauf-Teile, eine Lauf-Teilzeit → nicht eindeutig
        const km = leg[0].km;
        if (sport === 'swim') {
          if (km < 0.3 || km > 4) continue;
          const open = venue ? venue === 'open' : true; const wet = open && g.course && g.course.wetsuit === true;
          const p100 = sec / (km * 10);
          const css = Math.round(open ? p100 / (OPEN_WATER_F * (wet ? wetsuitF(th.cssSec) : 1)) - swimRaceAdd(km) : p100);
          if (css < 60 || css > 240 || (th.cssSec && (css < th.cssSec * 0.8 || css > th.cssSec * 1.25))) continue;
          const how = open ? ` (Freiwasser${wet ? ' mit Neopren' : ''} umgerechnet aufs Becken)` : '';
          return { label: name, sport: 'swim', sessionId: k2, date: g.date, title: 'Schwimm-Schwelle aus dem Wettkampf', thresholds: { cssSec: css },
            text: `Dein ${name} (${when(g.date)}): der Schwimm-Teil (${fmtH(sec)}) zählt als Schwimmtest${how}: Schwimm-Schwelle (CSS) ${th.cssSec ? mmss(th.cssSec) : '–'} → ${mmss(css)}/100 m. Die Schwimm-Einheiten rechnen ab jetzt damit.` };
        }
        if (sport === 'bike') {
          if (!wattsTrusted({ indoor: !!(act && act.indoor), bikeType: (act && act.bikeType) || null, name: (act && act.name) || '', date: g.date, powerDevice: (act && act.powerDevice) || null }, profile)) continue;
          const w = num(st && st.metrics && (st.metrics.np || st.metrics.power)) || (act && (act.np || act.avgPower)) || null;
          const f = TRI_BIKE_IF[g.type]; if (!w || w <= 50 || !f) continue;
          const ftp = Math.round(w / f);
          if (ftp < 50 || ftp > 600 || (th.ftp && (ftp < th.ftp * 0.8 || ftp > th.ftp * 1.2))) continue;
          return { label: name, sport: 'bike', sessionId: k2, date: g.date, title: 'Rad-Zonen aus dem Wettkampf', thresholds: { ftp },
            text: `Dein ${name} (${when(g.date)}): der Rad-Teil (Ø ${Math.round(w)} W, ${fmtH(sec)}) zählt als Radtest – im Triathlon fährt man etwa ${Math.round(f * 100)} % der FTP: FTP ${th.ftp || '–'} → ${ftp} W. Die Rad-Einheiten rechnen ab jetzt damit.` };
        }
        if (sport === 'run') {
          const pen = OFF_BIKE_BASE[g.type] ?? 0;
          const pace = thresholdPaceFromRace(km, sec / (1 + pen));
          if (pace == null || (th.thresholdPaceRunSec && (pace < th.thresholdPaceRunSec * 0.75 || pace > th.thresholdPaceRunSec * 1.25))) continue;
          const t: Record<string, any> = { thresholdPaceRunSec: pace };
          return { label: name, sport: 'run', sessionId: k2, date: g.date, title: 'Zonen aus dem Wettkampf', thresholdPaceRunSec: pace, thresholds: t, settings: t,
            text: `Dein ${name} (${when(g.date)}): der Lauf-Teil (${fmtH(sec)}) zählt als Lauftest${pen ? ` – nach dem Rad läuft man etwa ${Math.round(pen * 100)} % langsamer, das ist herausgerechnet` : ''}: Schwellen-Pace ${th.thresholdPaceRunSec ? mmss(th.thresholdPaceRunSec) : '–'} → ${mmss(pace)}/km. Die Lauf-Einheiten rechnen ab jetzt damit.` };
        }
      }
      continue;
    }
    const swimLeg = legs.find(l => l.sport === 'swim');
    const swimSec = swimLeg && legs.length === 1 ? num(res.timeSec) : null;
    if (swimLeg && swimSec && swimLeg.km >= 0.4 && swimLeg.km <= 1.9 && venue !== 'open') {
      const css = Math.round(swimSec / (swimLeg.km * 10));
      if (css >= 60 && css <= 240 && (!th.cssSec || (css >= th.cssSec * 0.8 && css <= th.cssSec * 1.25)))
        return { label: name, sport: 'swim', sessionId: key, date: g.date, title: 'Schwimm-Schwelle aus dem Wettkampf', thresholds: { cssSec: css },
          text: `Dein ${name} (${when(g.date)}) zählt als Schwimmtest: Schwimm-Schwelle (CSS) ${th.cssSec ? mmss(th.cssSec) : '–'} → ${mmss(css)}/100 m. Die Schwimm-Einheiten rechnen ab jetzt damit.` };
    }
    if (g.type === 'bike_event' && res.timeSec && wattsTrusted({ indoor: !!(act && act.indoor), bikeType: (act && act.bikeType) || null, name: (act && act.name) || '', date: g.date, powerDevice: (act && act.powerDevice) || null }, profile)) {
      const w = num(st && st.metrics && (st.metrics.np || st.metrics.power)) || (act && (act.np || act.avgPower)) || null; const h = res.timeSec / 3600;
      const f = h <= 1.1 ? 0.95 : h <= 2.5 ? 0.88 : h <= 5 ? 0.8 : 0.72;
      const ftp = w && w > 50 ? Math.round(w / f) : null;
      if (ftp && ftp >= 50 && ftp <= 600 && (!th.ftp || (ftp >= th.ftp * 0.8 && ftp <= th.ftp * 1.2)))
        return { label: name, sport: 'bike', sessionId: key, date: g.date, title: 'Rad-Zonen aus dem Wettkampf', thresholds: { ftp },
          text: `Dein ${name} (${when(g.date)}) zählt als Radtest: FTP ${th.ftp || '–'} → ${ftp} W (Ø ${Math.round(w!)} W über ${fmtH(res.timeSec)}). Die Rad-Einheiten rechnen ab jetzt damit.` };
    }
  }
  return null;
}
export function applyTestUpdate(profile: any, u: TestUpdate): any {
  const label = u.label || { run: 'Lauftest', bike: 'Radtest', swim: 'Schwimmtest' }[u.sport || 'run'];
  const th = { ...profile.thresholds, ...(u.thresholds || {}), ...(u.sport === 'swim' ? {} : { source: `${label} ${u.date.slice(8)}.${u.date.slice(5, 7)}.` }) };
  const done = Object.keys(u.thresholds || {});
  th.estimated = (th.estimated || []).filter((k: string) => !done.includes(k));
  // Auftrag 35: Herkunft und Datum je Wert
  th.origin = { ...((profile.thresholds || {}).origin || {}) }; done.forEach(k => { th.origin[k] = { src: label, at: u.date }; });
  // Auftrag 49: alte Werte merken (Vergleich auf der Ergebnis-Karte und „Rückgängig“); nur die geänderten Werte, die letzten 12 Tests
  const pick = (o: any, keys: string[]) => Object.fromEntries(keys.map(k => [k, o && o[k] != null ? o[k] : null]));
  const entry: TestLogEntry = { id: u.sessionId, date: u.date, sport: u.sport, before: { thresholds: pick(profile.thresholds || {}, [...done, 'source']), skills: pick(profile.skills || {}, Object.keys(u.skills || {})) }, changes: testChanges(profile, u.thresholds || {}, u.skills) };
  const log = [...((profile.testLog || []) as TestLogEntry[]).filter(x => x && x.id !== u.sessionId), entry].slice(-12);
  return { ...profile, thresholds: th, ...(u.skills && Object.keys(u.skills).length ? { skills: { ...(profile.skills || {}), ...u.skills } } : {}), appliedTests: [...new Set([...(profile.appliedTests || []), u.sessionId])], testLog: log };
}
/* ---------- Auftrag 49: Ergebnis-Karte nach einem Test ----------
   Gemessene Werte (aus den Test-Feldern im Ablauf), Vergleich mit dem letzten Test derselben Art, was sich ändert (Zonen, Stufe).
   Übernommen wird wie bisher automatisch (auch auf dem Server, wenn die Uhr die Werte liefert); die Karte zeigt es mit „Rückgängig“.
   Liegt ein Wert weit neben den bisherigen (sonst nicht übernommen), bietet die Karte „Übernehmen“ an. */
export interface TestLogEntry { id: string; date: string; sport: string; before: { thresholds: Record<string, any>; skills: Record<string, any> }; changes: string[]; undone?: boolean }
const kmh1 = (v: number) => String(Math.round(v * 10) / 10).replace('.', ',');
const CHANGE_LABEL: Record<string, [string, (v: any) => string]> = {
  thresholdPaceRunSec: ['Schwellen-Pace', v => `${mmss(v)}/km`], lthrRun: ['Schwellenpuls Laufen', v => `${v}`], aetHr: ['Aerobe Schwelle', v => Array.isArray(v) ? `${v[0]}-${v[1]}` : `${v}`],
  lthrBike: ['Schwellenpuls Rad', v => `${v}`], ftp: ['FTP', v => `${v} W`], thresholdSpeedBikeKmh: ['Schwellen-Tempo Rad', v => `${kmh1(v)} km/h`],
  cssSec: ['Schwimm-Schwelle (CSS)', v => `${mmss(v)}/100 m`], crawl25Sec: ['25 m Kraul', v => mmss(v)], breast100Sec: ['Brust-Tempo', v => `${mmss(v)}/100 m`]
};
/** Auftrag 54 (4): Schwellen und Testwerte im Verlauf – aus dem Test-Protokoll (Stand vor jedem Test) und den heutigen Werten.
 *  Je Wert: Stand nach jedem nicht zurückgenommenen Test, dazu der Wert davor. */
export const LOWER_IS_BETTER_THR = new Set(['thresholdPaceRunSec', 'cssSec', 'crawl25Sec', 'breast100Sec']);
export function thresholdHistory(profile: any): { key: string; label: string; fmt: (v: any) => string; prev: number | null; pts: { date: string; v: number }[] }[] {
  const log = (((profile && profile.testLog) || []) as TestLogEntry[]).filter(e => e && !e.undone && e.date && e.before && e.before.thresholds).sort((a, b) => a.date.localeCompare(b.date));
  const th = (profile && profile.thresholds) || {}; const out: { key: string; label: string; fmt: (v: any) => string; prev: number | null; pts: { date: string; v: number }[] }[] = [];
  for (const [key, [label, fmt]] of Object.entries(CHANGE_LABEL)) {
    if (key === 'aetHr') continue;
    const es = log.filter(e => Object.prototype.hasOwnProperty.call(e.before.thresholds, key));
    if (!es.length) continue;
    const pts: { date: string; v: number }[] = [];
    es.forEach((e, i) => { const after = i + 1 < es.length ? es[i + 1].before.thresholds[key] : th[key]; if (typeof after === 'number' && Number.isFinite(after)) pts.push({ date: e.date, v: after }); });
    const prev = es[0].before.thresholds[key];
    if (pts.length) out.push({ key, label, fmt, prev: typeof prev === 'number' ? prev : null, pts });
  }
  return out;
}
export function testChanges(profile: any, thresholds: Record<string, any>, skills?: Record<string, any>): string[] {
  const th = profile.thresholds || {}; const out: string[] = [];
  for (const [k, v] of Object.entries(thresholds || {})) { const L = CHANGE_LABEL[k]; if (!L || v == null || JSON.stringify(th[k]) === JSON.stringify(v)) continue; out.push(`${L[0]} ${th[k] != null ? L[1](th[k]) + ' → ' : ''}${L[1](v)}`); }
  const sk = profile.skills || {};
  if (skills && skills.swimCrawlM != null && skills.swimCrawlM !== sk.swimCrawlM) out.push(`Kraul am Stück ${sk.swimCrawlM ? sk.swimCrawlM + ' → ' : ''}${skills.swimCrawlM} m`);
  return out;
}
/** Rückgängig: alte Werte zurück; der Test bleibt „übernommen“ (kommt nicht von selbst wieder) */
export function undoTestUpdate(profile: any, id: string): any {
  const log: TestLogEntry[] = profile.testLog || []; const e = log.find(x => x && x.id === id); if (!e || e.undone) return profile;
  const th = { ...(profile.thresholds || {}) }; const origin = { ...(th.origin || {}) };
  for (const [k, v] of Object.entries(e.before.thresholds || {})) { if (v == null) delete th[k]; else th[k] = v; if (k !== 'source') delete origin[k]; }
  th.origin = origin;
  const skills = { ...(profile.skills || {}) }; for (const [k, v] of Object.entries(e.before.skills || {})) { if (v == null) delete skills[k]; else skills[k] = v; }
  return { ...profile, thresholds: th, skills, testLog: log.map(x => (x.id === id ? { ...x, undone: true } : x)) };
}
export interface TestResultCard { key: string; measured: { label: string; value: string }[]; compare: string[]; lastDate: string | null; changes: string[]; status: 'applied' | 'undone' | 'offer' | 'none'; unusual: boolean; missing: string[]; note: string }
const LOWER_BETTER = new Set(['crawl25', 'breast200', 'css400', 'css200', 'testPace', 'spl']);
const NEUTRAL = new Set(['testHr']);
function fieldVal(f: { kind: string; unit?: string }, v: any): string { if (v == null || v === '') return ''; return f.kind === 'pace' ? `${v}${f.unit === '/km' ? '/km' : f.unit === 'min' ? ' min' : ''}` : `${String(v).replace('.', ',')}${f.unit ? (f.unit === 'bpm' ? '' : ' ' + f.unit) : ''}`; }
const valNum = (f: { kind: string }, v: any): number | null => (f.kind === 'pace' ? secOf(v) : num(v));
/* Auftrag 50, Vorschlag AB: Verlauf der Tests gleicher Art (Zonen und Tests) – dieselben Felder und dieselbe Schreibweise wie die Ergebnis-Karte.
   Je Art die erledigten Tests mit Werten, neueste zuerst; Unterschied zum vorigen Test derselben Art. */
/* Auftrag 50, Vorschlag AC: „Test fällig“ – der letzte erledigte Test einer Sportart liegt mehr als 8 Wochen zurück und keiner ist geplant.
   Nur für Sportarten, in denen schon einmal getestet wurde (ohne Test gibt es keinen Vergleich). Text: eine Kernaussage + ein Satz. */
export interface TestDue { sport: 'run' | 'bike' | 'swim'; last: string; weeks: number; title: string; text: string }
const SPORT_TEST: Record<string, string> = { run: 'Lauftest', bike: 'Radtest', swim: 'Schwimmtest' };
export function testDue(state: any, days: any[], today: string, sports: string[]): TestDue[] {
  const out: TestDue[] = [];
  for (const sp of ['run', 'bike', 'swim'] as const) {
    if (!(sports || []).includes(sp)) continue;
    const tests = (days || []).flatMap((d: any) => (d.sessions || []).filter((x: any) => !x.cancelled && x.sport === sp && testKeyOf(x)).map((x: any) => ({ d: d.date, x })));
    if (tests.some(t => t.d >= today && !((state.sessions || {})[t.x.id] || {}).completed)) continue;
    const done = tests.filter(t => t.d <= today && ((state.sessions || {})[t.x.id] || {}).completed).map(t => t.d).sort();
    const last = done[done.length - 1]; if (!last) continue;
    const days0 = Math.round((Date.parse(today + 'T12:00:00Z') - Date.parse(last + 'T12:00:00Z')) / 86400000);
    if (days0 <= 56) continue;
    const weeks = Math.floor(days0 / 7);
    out.push({ sport: sp, last, weeks, title: `${SPORT_TEST[sp]} fällig`, text: `Dein letzter ${SPORT_TEST[sp]} ist ${weeks} Wochen her. Ein neuer Test hält deine Zonen aktuell.` });
  }
  return out;
}
export interface TestHistoryRow { date: string; sid: string; values: { label: string; value: string }[]; vs: string[] }
export interface TestHistory { key: string; name: string; rows: TestHistoryRow[];
  /** Auftrag 51 (Vorschlag AG): Hauptwert aller Tests dieser Art, älteste zuerst; up = höher ist besser (Zeiten/Pace: umgedreht). Erst ab 4 Tests. */
  curve?: { label: string; up: (number | null)[]; /** Auftrag 53: echte Werte mit Datum (neues Design) */ pts: { date: string; v: number | null }[]; lower: boolean } }
export function testHistory(state: any, weeks: any[], today: string, max = 6): TestHistory[] {
  const by = new Map<string, { name: string; fields: any[]; list: { date: string; sid: string; m: any }[] }>();
  C.planDays(weeks).filter((d: any) => d.date <= today).forEach((d: any) => (d.sessions || []).forEach((x: any) => {
    const g = testGuide(x); if (!g || x.cancelled) return; const st = (state.sessions || {})[x.id]; if (!st || !st.completed) return;
    const fields = g.parts.flatMap(p => p.fields); const m = st.metrics || {};
    if (!fields.some(f => m[f.key] != null && m[f.key] !== '')) return;
    const e = by.get(g.key) || { name: g.name, fields, list: [] }; e.list.push({ date: d.date, sid: x.id, m }); by.set(g.key, e);
  }));
  const out: TestHistory[] = [];
  for (const [key, e] of by) {
    const rows = e.list.map((t, i) => {
      const prev = i > 0 ? e.list[i - 1].m : null; const vs: string[] = [];
      if (prev) for (const f of e.fields) {
        const a = valNum(f, prev[f.key]), b = valNum(f, t.m[f.key]); if (a == null || b == null || a === b || NEUTRAL.has(f.key)) continue;
        const better = LOWER_BETTER.has(f.key) ? b < a : b > a; const d = Math.abs(b - a);
        vs.push(`${f.kind === 'pace' ? Math.round(d) + ' s' : String(Math.round(d * 10) / 10).replace('.', ',') + (f.unit && f.unit !== 'bpm' ? ' ' + f.unit : '')} ${better ? 'besser' : 'schwächer'}`);
      }
      return { date: t.date, sid: t.sid, values: e.fields.filter(f => t.m[f.key] != null && t.m[f.key] !== '').map(f => ({ label: f.label.replace(/[?:]\s*$/, ''), value: fieldVal(f, t.m[f.key]) })), vs };
    });
    // Auftrag 51 (AG): Kurve des Hauptwerts (erstes Feld mit Wert in allen Tests, nicht der Puls), ab 4 Tests
    const main = e.fields.find(f => !NEUTRAL.has(f.key) && e.list.every(t => valNum(f, t.m[f.key]) != null));
    const curve = main && e.list.length >= 4 ? { label: main.label.replace(/[?:]\s*$/, ''), up: e.list.map(t => { const v = valNum(main, t.m[main.key]); return v == null ? null : (LOWER_BETTER.has(main.key) ? -v : v); }), pts: e.list.map(t => ({ date: t.date, v: valNum(main, t.m[main.key]) })), lower: LOWER_BETTER.has(main.key) } : undefined;
    out.push({ key, name: e.name, rows: rows.reverse().slice(0, max), ...(curve ? { curve } : {}) });
  }
  return out;
}
export function testResult(state: any, weeks: any[], profile: any, s: any, date: string): TestResultCard | null {
  const g = testGuide(s); if (!g) return null;
  const st = (state.sessions || {})[s.id]; if (!st || !st.completed) return null;
  const m = st.metrics || {};
  const fields = g.parts.flatMap(p => p.fields);
  const measured = fields.filter(f => m[f.key] != null && m[f.key] !== '').map(f => ({ label: f.label, value: fieldVal(f, m[f.key]) }));
  // letzter Test derselben Art mit Werten
  const prev = C.planDays(weeks).filter((d: any) => d.date < date).flatMap((d: any) => d.sessions.map((x: any) => ({ x, date: d.date })))
    .filter(({ x }: any) => testKeyOf(x) === g.key && (state.sessions || {})[x.id] && state.sessions[x.id].completed)
    .map(({ x, date: d }: any) => ({ d, m: state.sessions[x.id].metrics || {} })).filter((p: any) => fields.some(f => p.m[f.key] != null && p.m[f.key] !== '')).pop();
  const compare: string[] = [];
  if (prev) for (const f of fields) {
    const a = valNum(f, prev.m[f.key]), b = valNum(f, m[f.key]); if (a == null || b == null) continue;
    const diff = b - a; const better = NEUTRAL.has(f.key) || !diff ? null : (LOWER_BETTER.has(f.key) ? diff < 0 : diff > 0);
    const amount = f.kind === 'pace' ? `${Math.abs(Math.round(diff))} s` : `${String(Math.abs(Math.round(diff * 10) / 10)).replace('.', ',')}${f.unit && f.unit !== 'bpm' ? ' ' + f.unit : ''}`;
    compare.push(`${f.label.replace(/[?:]\s*$/, '')}: ${fieldVal(f, prev.m[f.key])} → ${fieldVal(f, m[f.key])}${better == null ? '' : better ? ` (${amount} besser)` : ` (${amount} schwächer)`}`);
  }
  const log = ((profile.testLog || []) as TestLogEntry[]).find(x => x && x.id === s.id);
  const applied = (profile.appliedTests || []).includes(s.id);
  let status: TestResultCard['status'] = 'none', changes: string[] = [], unusual = false;
  if (applied) { status = log && log.undone ? 'undone' : 'applied'; changes = log ? log.changes : []; }
  else {
    const strict = testUpdateFor(state, profile, s, date); const u = strict || testUpdateFor(state, profile, s, date, { force: true });
    if (u) { status = 'offer'; unusual = !strict; changes = testChanges(profile, u.thresholds || {}, u.skills); if (!changes.length) status = 'none'; }
  }
  const optional = new Set(['testPower', 'testSpeed', 'spl']);
  const missing = fields.filter(f => !optional.has(f.key) && (m[f.key] == null || m[f.key] === '')).map(f => f.label);
  const note = g.sport === 'swim' ? 'Schwimm-Zonen, Score und Technik-Stufe richten sich danach.' : `Alle ${g.sport === 'run' ? 'Lauf' : 'Rad'}-Zonen und kommenden Einheiten rechnen damit.`;
  return { key: g.key, measured, compare, lastDate: prev ? prev.d : null, changes, status, unusual, missing, note };
}

/** Only explicit distance clauses; totals and repeated intervals never establish a continuous record. */
export function swimDistancesFromText(text: string, continuousOnly = false): { crawl?: number; pull?: number } {
 const t=text.toLowerCase(); const out: {crawl?:number;pull?:number}={};
 if (/\d+\s*[x×]\s*\d|\b(?:insgesamt|gesamtstrecke|intervalle?n?|wiederholungen?|pausen?)\b/.test(t)) return out;
 for (const clause of t.split(/;|\bund\b|\baber\b/)) {
  const continuous=/am st(?:ü|ue)ck|durchgehend|durchgeschwommen|durchschwimmen/.test(clause);
  if (continuousOnly && !continuous) continue;
  // A continuous distance alone does not identify the stroke or absence of aids.
  if (/brust|breaststroke|rücken|ruecken|backstroke|butterfly|schmetterling/.test(clause)) continue;
  if (!/kraul|freistil|freestyle|front.crawl|pull/.test(clause)) continue;
  if (/kickbrett|board|flossen|fins?|paddles?|schnorchel|snorkel/.test(clause)) continue;
  const m=/(\d+(?:[.,]\d+)?)\s*(?:m|meter)\b/.exec(clause); if (!m) continue;
  const v=Number(m[1].replace(',','.')); if (!(v>0 && v<=5000)) continue;
  const key=/pull/.test(clause) && !/ohne\s+(?:den\s+)?pull/.test(clause)?'pull':'crawl';
  out[key]=Math.max(out[key]||0,v);
 }
 return out;
}
