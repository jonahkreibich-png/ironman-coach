import { localDate } from './tz';
/* Ziel-Prognose (Auftrag 12): immer eine Prognose, als Bereich mit wahrscheinlichstem Wert, zweimal:
   „Wenn du heute starten würdest“ und „Erwartet am [Renntag]“ (persönlicher Fortschritt der letzten 8-12 Wochen und geplantes Training,
   vorsichtig abgeflacht). Ohne Test breiterer Bereich und Hinweis, welcher Test sie genauer macht.
   Laufen: VDOT aus der Schwellen-Pace; längere Strecken mit Riegel-Exponent je nach Ausdauer (1,06 gut trainiert … 1,15 kaum lange Läufe).
   Rad: Physik-Modell (Leistung → Geschwindigkeit mit Gewicht, Rad und Position, Rollwiderstand, Höhenmetern); ohne Watt wird die
   Schwellen-Geschwindigkeit des eigenen Rads in Leistung umgerechnet. Intensität je Distanz aus Erfahrung und Ausdauer.
   Lauf nach dem Rad: Abschlag nach Rad-Intensität, Distanz und Koppeltraining. Schwimmen: CSS, sonst 25-m-Zeit, Strecke am Stück und Brust.
   Strecke: Höhenmeter, Freiwasser/Becken, Neopren, Temperatur. Persönlicher Korrekturfaktor aus eingetragenen Rennergebnissen.
   Sicherheit des Bereichs: Datenmenge, Aktualität, Uhr oder Hand, Streuung, Abstand zum Wettkampf. */
import type { Goal, GoalType } from './goals';
import { GOALS, legsOf, missingSports } from './goals';
import type { Estimates } from './scores';
import type { Profile } from './profile';
import { cssFor } from './profile';
import { vdot, timeForVdot, riegel, vdotFromThreshold } from './vdot';
import { GRAVEL_F } from './bikespeed';
import { wkgFromKmh } from './sports';
/* Auftrag 40: gemeinsame Faktoren für Prognose (Wettkampfzeit aus den Schwellen) und Zonen aus dem Wettkampf (umgekehrt, shared/fields.ts) */
/** Laufen nach dem Rad: so viel langsamer als frisch (ohne Koppeltraining) */
export const OFF_BIKE_BASE: Record<string, number> = { tri_supersprint: 0.03, tri_sprint: 0.04, tri_olympic: 0.06, tri_middle: 0.09, tri_long: 0.13, duathlon: 0.05 };
/** typische Rad-Intensität im Triathlon (Anteil der FTP) */
export const TRI_BIKE_IF: Record<string, number> = { tri_supersprint: 0.92, tri_sprint: 0.9, tri_olympic: 0.85, tri_middle: 0.77, tri_long: 0.7, duathlon: 0.87 };
/** Schwimmen im Wettkampf: Sekunden pro 100 m langsamer als die CSS, je Strecke */
export const swimRaceAdd = (km: number) => km <= 0.75 ? 3 : km <= 1.5 ? 5 : km <= 2 ? 7 : 10;
/** Freiwasser (ohne Wenden, mit Orientieren) und Neopren */
export const OPEN_WATER_F = 1.03;
export const wetsuitF = (css: number | null | undefined) => css && css < 110 ? 0.96 : 0.94;

export { vdot, timeForVdot, riegel };

export interface Prediction { label: string; sport?: 'swim' | 'bike' | 'run' | 'trans'; low: number; high: number; best: number; note?: string }
export interface RaceDay {
  date: string; total: Prediction; parts: Prediction[];
  /** Auftrag 23: Abstand in Wochen, kurz (bis 4 Monate) / mittel (bis 1 Jahr) / lang, Sicherheit am Renntag, gerundeter Bereich für weite Ziele */
  weeks?: number; horizon?: 'kurz' | 'mittel' | 'lang'; confidence?: 'niedrig' | 'mittel' | 'hoch'; approx?: string | null;
  /** erwartete Entwicklung je Sportart bis zum Rennen */
  growth?: Growth[];
  /** Laufziele: andere Distanzen am Renntag */
  runDistances?: Prediction[];
  /** fürs Pacing am Renntag */
  bike?: Prognosis['bike'];
  /** Annahmen nur für den Renntag (z. B. Kraul gelernt) */
  notes?: string[];
}
export interface Prognosis {
  ok: boolean;
  /** Auftrag 24: Ziel braucht Sportarten, die der Nutzer nicht gewählt hat (dann keine Prognose) */
  mismatch?: string[];
  /** Tests, die die Prognose genauer machen */
  missing?: string[];
  confidence: 'niedrig' | 'mittel' | 'hoch';
  confReasons?: string[];
  /** heute */
  total?: Prediction;
  parts?: Prediction[];
  /** erwartet am Wettkampftag */
  race?: RaceDay | null;
  runDistances?: Prediction[];
  improve?: string;
  /** Annahmen in Worten (Riegel-Exponent, Rad-Modell, Abschläge) */
  assumptions?: string[];
  /** fürs Pacing */
  bike?: { watts: number | null; kmh: number; intensity: number } | null;
  /** Auftrag 56 (3): Grundlage der Lauf-Schwelle (Test, harte Läufe, hochgerechnet) – Basis-Zeile und Sicherheit */
  sources?: SourceCheck;
  /** Auftrag 56 (4): Basis je Sportart („Rad: FTP 220 W, aus 8 Ausfahrten der letzten 6 Wochen.“) und die zwei größten Hebel */
  basis?: string[]; gains?: string[];
}
export interface PlanFacts {
  /** längster geplanter Lauf / längste geplante Fahrt bis zum Rennen (min) */
  longRunPlanned?: number | null; longRidePlanned?: number | null;
  /** Koppeleinheiten: erledigt (letzte 12 Wochen) und geplant bis zum Rennen */
  bricksDone?: number; bricksPlanned?: number;
}
export interface ProgOpts {
  profile?: Partial<Profile> | null;
  today?: string;
  /** Schätzungen vor etwa 8-12 Wochen (Fortschritt) */
  history?: { date: string; est: Estimates }[];
  plan?: PlanFacts | null;
  /** persönlicher Korrekturfaktor je Disziplin (Ist / Prognose aus früheren Rennen) */
  correction?: Partial<Record<'swim' | 'bike' | 'run', number>> | null;
  /** Auftrag 24: gerade krank (Pause läuft), Beginn der Krankheit */
  ill?: string | boolean | null;
}
/* ---------- Auftrag 56 (3): Grundlage der Lauf-Schwelle ----------
   Bis Auftrag 55 wurde die VO2max der Uhr mit VDOT gleichgesetzt (Nutzer 1: 55,6 → „Schwelle 3:52/km“) und die Lauf-Prognose bei mehr als
   15 % Abstand „unsicher“ genannt. Fachlich falsch: Die Uhr misst die Sauerstoffaufnahme, nicht die Laufleistung; bei Freizeitläufern
   liegt VDOT wegen der Laufökonomie oft deutlich darunter. Jetzt zählt nur, woraus die Schwelle wirklich kommt:
   Test bzw. Wettkampf (und wie alt), harte Läufe mit Tempo und Puls in den letzten 6 Wochen, sonst nur lockere Läufe (hochgerechnet)
   oder die Angaben aus dem Fragebogen. Die VO2max steht für sich unter Trends („Cardiofitness“). */
export type RunBasisKind = 'test' | 'hard' | 'easy' | 'profile';
export interface SourceCheck { thrSec: number; basis: RunBasisKind; date: string | null; ageDays: number | null; hardN: number; extrapolated: boolean; uncertain: boolean; reason: string | null; text: string; test: string | null }
/** Schwellen-Geschwindigkeit (m/s), die zu einem VDOT passt (Umkehrung von vdotFromThreshold) */
export function thrSpeedForVdot(v: number): number {
  let lo = 1.5, hi = 7;
  for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; if (vdotFromThreshold(mid) < v) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
/** Test bzw. Wettkampf gilt bis 180 Tage; danach wie „kein Test“ */
export const RUN_TEST_MAX_DAYS = 180;
const KIND_WORD: Record<string, string> = { effort: 'Tempolauf', laps: 'Intervall-Lauf', test: 'Lauftest' };
const dmShort = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.`;
export function runSourceCheck(prof: Partial<Profile>, est: Partial<Pick<Estimates, 'runThrSpeed' | 'runBasis' | 'nRun'>>, today: string): SourceCheck | null {
  const th: any = prof.thresholds || {};
  // Auftrag 57: eine Schwelle – der Profil-Wert (Plan, Zonen, Coach); die Schätzung nur, wenn das Profil keinen hat
  const speed = th.thresholdPaceRunSec > 0 ? 1000 / th.thresholdPaceRunSec : est.runThrSpeed || null;
  if (!speed) return null;
  const thrSec = Math.round(1000 / speed);
  const rb = est.runBasis || null;
  const estimated = (th.estimated || []).includes('thresholdPaceRunSec');
  // Test aus dem Profil (Herkunft je Wert, Auftrag 35) oder als Test erkannte Einheit – der neuere zählt
  const og = (th.origin || {}).thresholdPaceRunSec;
  const profTest = !estimated && og && og.at && /test|wettkampf|rennen|race|lauf/i.test(String(og.src || '')) && !/^Trend/i.test(String(og.src || '')) ? { date: String(og.at), title: String(og.src) } : null;
  const srcTest = !estimated && !profTest && /^(Lauftest|Wettkampf|Test|Rennen)/i.test(String(th.source || '')) ? { date: null as string | null, title: String(th.source) } : null;
  const t = [profTest, rb && rb.testLast].filter(Boolean).sort((a: any, b: any) => String(b.date).localeCompare(String(a.date)))[0] as { date: string; title: string } | undefined;
  const testAge = t && t.date ? daysBetween(t.date, today) : null;
  const hardN = rb ? rb.hardN : 0;
  let basis: RunBasisKind, date: string | null = null, text: string;
  if (t && testAge != null && testAge <= RUN_TEST_MAX_DAYS) { basis = 'test'; date = t.date; text = `Schwelle ${mmss(thrSec)}/km aus deinem ${/wettkampf|rennen|race/i.test(t.title) ? 'Wettkampf' : 'Lauftest'} vom ${dmShort(t.date)}${testAge > 90 ? ` (vor ${Math.round(testAge / 30)} Monaten)` : ''}.`; }
  else if (srcTest && !rb) { basis = 'test'; text = `Schwelle ${mmss(thrSec)}/km aus „${srcTest.title}“.`; }
  else if (rb && rb.hardLast) { basis = 'hard'; date = rb.hardLast.date; text = `Schwelle ${mmss(thrSec)}/km, geschätzt aus deinem ${KIND_WORD[rb.hardLast.kind] || 'harten Lauf'} vom ${dmShort(rb.hardLast.date)}${hardN > 1 ? ` und ${hardN - 1} weiteren harten ${hardN > 2 ? 'Läufen' : 'Lauf'}` : ''}.`; }
  // „hochgerechnet“ nur, wenn die Grundlage bekannt ist (Schätzung aus den Einheiten) oder die Schwelle aus einem Trend stammt
  else if ((est.runBasis !== undefined && (est.nRun || 0) > 0 && est.runThrSpeed) || /^Trend/i.test(String(th.source || ''))) { basis = 'easy'; text = `Schwelle ${mmss(thrSec)}/km, aus lockeren Läufen hochgerechnet (nicht gemessen).`; }
  else { basis = 'profile'; text = `Schwelle ${mmss(thrSec)}/km, aus deinen Angaben geschätzt.`; }
  // Auftrag 57 (Punkt 3): eine Schwelle – gilt der Profil-Wert und zeigen die Einheiten etwas anderes, steht die Herkunft des Profil-Werts da
  // (nicht „geschätzt aus dem Lauf vom …“, das wäre ein anderer Wert); die Anpassung kommt Woche für Woche (refresh.trendThresholds)
  const estSec = est.runThrSpeed ? 1000 / est.runThrSpeed : null;
  if (basis !== 'test' && th.thresholdPaceRunSec > 0 && estSec && Math.abs(estSec - th.thresholdPaceRunSec) / th.thresholdPaceRunSec > 0.01) {
    const src = String((og && og.src) || th.source || 'aus deinem Profil').replace(/\s*\(\d{1,2}\.\d{1,2}\.?\)$/, ''); const at = og && og.at ? String(og.at) : null;
    text = `Schwelle ${mmss(thrSec)}/km (${src}${at ? ', Stand ' + dmShort(at) : ''}). Deine harten Läufe zeigen eine ${estSec < th.thresholdPaceRunSec ? 'schnellere' : 'langsamere'} Schwelle, sie wird Woche für Woche angepasst.`;
  }
  text = text.replace(/\.\.$/, '.'); // Datum „15.12.“ am Satzende: kein zweiter Punkt
  const testOld = t && testAge != null && testAge > RUN_TEST_MAX_DAYS;
  const reason = basis === 'easy' ? 'Laufen: kein Test und keine harten Läufe, nur hochgerechnet' : basis === 'hard' && hardN < 2 ? 'Laufen: kein Test, nur ein harter Lauf' : testOld ? `Laufen: letzter Test vor ${Math.round(testAge! / 30)} Monaten` : null;
  const test = basis === 'test' && (testAge ?? 0) <= 90 ? null : 'Ein 30-min-Test macht die Prognose genauer.';
  return { thrSec, basis, date, ageDays: basis === 'test' ? testAge : date ? daysBetween(date, today) : null, hardN, extrapolated: basis === 'easy' || basis === 'profile', uncertain: basis === 'easy', reason, text, test };
}

const TRANSITIONS: Partial<Record<GoalType, [number, number]>> = {
  tri_supersprint: [90, 60], tri_sprint: [120, 75], tri_olympic: [150, 90], tri_middle: [240, 150], tri_long: [360, 240], duathlon: [90, 60], aquathlon: [90, 0]
};
const RUN_DIST = [{ l: '5 km', m: 5000 }, { l: '10 km', m: 10000 }, { l: 'Halbmarathon', m: 21097.5 }, { l: 'Marathon', m: 42195 }];
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const de = (v: number, d = 1) => (Math.round(v * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d).replace('.', ',');
const mmss = (s: number) => { s = Math.round(s); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000);

/* ---------- Rad-Physik ---------- */
const G = 9.81, RHO = 1.2, DRIVE = 0.97;
export interface BikeSetup { cda: number; crr: number; bikeKg: number; label: string }
const SETUPS: Record<string, BikeSetup> = {
  tt: { cda: 0.26, crr: 0.0045, bikeKg: 9, label: 'Zeitfahrrad' },
  road: { cda: 0.31, crr: 0.0045, bikeKg: 8.5, label: 'Rennrad (Unterlenker/Aufsatz)' },
  gravel: { cda: 0.37, crr: 0.0055, bikeKg: 10, label: 'Gravelbike' },
  mtb: { cda: 0.45, crr: 0.008, bikeKg: 12.5, label: 'Mountainbike' },
  trekking: { cda: 0.5, crr: 0.007, bikeKg: 15, label: 'Trekkingrad' }
};
export function raceSetup(bikes: string[] | undefined): BikeSetup {
  const b = bikes || [];
  return SETUPS[['tt', 'road', 'gravel', 'trekking', 'mtb'].find(k => b.includes(k)) || 'road'];
}
/* Leistung (W) für Geschwindigkeit v (m/s) auf flacher Strecke */
export function powerAt(v: number, massKg: number, s: BikeSetup): number { return (s.crr * massKg * G * v + 0.5 * RHO * s.cda * v * v * v) / DRIVE; }
/* Geschwindigkeit (m/s) für Leistung P auf flacher Strecke (Bisektion) */
export function speedAt(P: number, massKg: number, s: BikeSetup): number {
  let lo = 0.5, hi = 25;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (powerAt(m, massKg, s) > P) hi = m; else lo = m; }
  return (lo + hi) / 2;
}
/* Fahrzeit (s) für Strecke (km) mit Leistung P und Höhenmetern: Steigungs-Energie wird bergab nur zum Teil zurückgewonnen (45 % gehen verloren) */
export function bikeTime(km: number, P: number, massKg: number, s: BikeSetup, ascentM = 0): number {
  const v = speedAt(P, massKg, s);
  return km * 1000 / v + (ascentM > 0 ? massKg * G * ascentM * 0.45 / P : 0);
}
/* Ohne Watt: Renntempo direkt aus der Schwellen-Geschwindigkeit (Alltagsfahrten enthalten Wind, Ampeln, Untergrund, deshalb
   nicht über eine ideale Physik umrechnen). Rennrad-Äquivalent → Rad im Rennen, Intensität mit der dritten Wurzel, Rennbedingungen +2 %.
   Höhenmeter über die Leistung, die dieses Tempo auf dem Rad braucht. */
function bikeTimeBySpeed(km: number, roadKmh: number, ifac: number, massKg: number, s: BikeSetup, ascentM = 0): { t: number; kmh: number } {
  const kindF = s === SETUPS.tt ? 1.04 : s === SETUPS.gravel ? GRAVEL_F : s === SETUPS.mtb || s === SETUPS.trekking ? 0.85 : 1;
  const kmh = roadKmh * kindF * Math.cbrt(ifac) * 1.02;
  const P = powerAt(kmh / 3.6, massKg, s);
  return { t: km / kmh * 3600 + (ascentM > 0 ? massKg * G * ascentM * 0.45 / P : 0), kmh };
}

/* Intensität (Anteil FTP) je Distanz, angepasst an Ausdauer (längste Fahrt im Verhältnis zur Renndauer) und Erfahrung */
function bikeIntensity(type: GoalType, raceMin: number, longestMin: number | null, years: number | null): number {
  let f = ({ tri_supersprint: 0.92, tri_sprint: 0.9, tri_olympic: 0.85, tri_middle: 0.77, tri_long: 0.7, duathlon: 0.87 } as any)[type];
  if (f == null) f = raceMin <= 120 ? 0.82 : raceMin <= 240 ? 0.75 : 0.68;
  const r = longestMin ? longestMin / raceMin : 0.3;
  f -= clamp((0.8 - r) * 0.1, 0, 0.07);
  if (years != null && years >= 3) f += 0.01;
  if (years != null && years < 1) f -= 0.03;
  return Math.round(f * 1000) / 1000;
}
/* Riegel-Exponent aus der Ausdauer: längster Lauf im Verhältnis zu dem, was die Distanz braucht, und Entkopplung */
function runExponent(km: number, longestMin: number | null, dec: number | null): number {
  const need = km >= 40 ? 150 : km >= 20 ? 100 : km >= 10 ? 70 : 45;
  const r = longestMin ? longestMin / need : 0.3;
  // Auftrag 23: Marathon und länger mindestens 1,07 (Hobbyläufer verlieren auf den letzten 10 km mehr als auf kürzeren Strecken)
  const b = km >= 40 ? 1.07 : 1.06;
  let k = b + (1.15 - b) * clamp((1 - r) / 0.7, 0, 1);
  if (dec != null && dec > 5) k += Math.min(0.02, (dec - 5) * 0.004);
  return Math.round(k * 1000) / 1000;
}
export function runTimeSec(km: number, thrSpeed: number, longestMin: number | null, dec: number | null): { sec: number; k: number } {
  const V = vdotFromThreshold(thrSpeed);
  if (km <= 10) return { sec: timeForVdot(km * 1000, V) * 60, k: 1.06 };
  const k = runExponent(km, longestMin, dec);
  return { sec: riegel(timeForVdot(10000, V) * 60, 10, km, k), k };
}

interface Side { years?: number | null; thrSpeed: number; ftp: number | null; bikeKmh: number; bikeKind: 'road' | 'gravel'; css: number | null; breast: number; canCrawl: boolean; contM: number; longRun: number | null; runDec: number | null; longRide: number | null; bricks: number }
interface Model { parts: Prediction[]; total: Prediction; bike: Prognosis['bike']; assumptions: string[]; runK: number | null; ifac: number | null; swimMix: number }

function model(goal: Goal, sd: Side, prof: Partial<Profile>, spreads: Record<string, number>, corr: ProgOpts['correction']): Model {
  const type: GoalType = goal.type;
  const def = GOALS[type];
  const legs = legsOf(goal);
  const course = goal.course || {};
  const years = sd.years !== undefined ? sd.years : prof.experienceYears ?? null;
  const weight = prof.weightKg || 72;
  const tri = def.group === 'tri';
  const assumptions: string[] = [];
  const parts: Prediction[] = [];
  const heat = course.tempC != null && course.tempC > 20 ? course.tempC - 20 : 0;
  let bikeOut: Prognosis['bike'] = null; let runK: number | null = null; let ifac: number | null = null; let swimMix = 1;
  // Rad zuerst (Intensität bestimmt den Abschlag beim Laufen)
  const setup = raceSetup(prof.bikes as string[]);
  const mass = weight + setup.bikeKg;
  const bikeKm = legs.filter(l => l.sport === 'bike').reduce((a, l) => a + l.km, 0);
  const legTime = (km: number, ascent: number, f: number) => sd.ftp ? bikeTime(km, sd.ftp * f, mass, setup, ascent) : bikeTimeBySpeed(km, sd.bikeKmh, f, mass, setup, ascent).t;
  if (bikeKm) {
    let t = legTime(bikeKm, course.bikeAscentM || 0, 0.8);
    for (let i = 0; i < 2; i++) { ifac = bikeIntensity(type, t / 60, sd.longRide, years); t = legTime(bikeKm, course.bikeAscentM || 0, ifac); }
    if (heat) t *= 1 + 0.001 * heat;
    t *= (corr && corr.bike) || 1;
    bikeOut = { watts: sd.ftp ? Math.round(sd.ftp * ifac!) : null, kmh: Math.round(bikeKm / (t / 3600) * 10) / 10, intensity: ifac! };
    assumptions.push(sd.ftp ? `Rad: FTP ${Math.round(sd.ftp)} W, im Rennen ${Math.round(ifac! * 100)} % davon (${Math.round(sd.ftp * ifac!)} W) auf dem ${setup.label}, ${Math.round(mass)} kg mit Rad${course.bikeAscentM ? `, ${course.bikeAscentM} Höhenmeter` : ', flach gerechnet'}.`
      : `Rad ohne Watt: Schwellen-Tempo ${de(sd.bikeKind === 'gravel' ? sd.bikeKmh * GRAVEL_F : sd.bikeKmh)} km/h (${sd.bikeKind === 'gravel' ? 'Gravel' : 'Rennrad'}, flach), im Rennen ${Math.round(ifac! * 100)} % der Schwellen-Leistung auf dem ${setup.label}${course.bikeAscentM ? `, ${course.bikeAscentM} Höhenmeter` : ', flach gerechnet'}.`);
  }
  for (const l of legs) {
    let t = 0; let note = '';
    if (l.sport === 'swim') {
      const raceM = l.km * 1000;
      const add = swimRaceAdd(l.km);
      const breastP = sd.breast + 5;
      let p100: number;
      if (sd.canCrawl && sd.css) {
        const crawlP = sd.css + add;
        swimMix = sd.contM >= raceM ? 1 : clamp(sd.contM * 3 / raceM, 0.2, 1);
        p100 = swimMix * crawlP + (1 - swimMix) * Math.max(breastP, crawlP);
        if (swimMix < 1) note = `etwa ${Math.round(swimMix * 100)} % Kraul, Rest Brust`;
      } else { p100 = breastP; swimMix = 0; note = 'Brust'; }
      const open = course.swimVenue ? course.swimVenue === 'open' : tri;
      if (open) p100 *= OPEN_WATER_F;
      if (course.wetsuit && swimMix > 0) p100 *= wetsuitF(sd.css);
      t = p100 * l.km * 10 * ((corr && corr.swim) || 1);
      assumptions.push(`Schwimmen: ${note || 'Kraul'} mit ${mmss(p100)}/100 m${open ? ' im Freiwasser (ohne Wenden, mit Orientieren)' : ' im Becken'}${course.wetsuit ? ', mit Neopren' : ''}.`);
    }
    if (l.sport === 'bike') t = legTime(l.km, (course.bikeAscentM || 0) * (l.km / bikeKm), ifac!) * (heat ? 1 + 0.001 * heat : 1) * ((corr && corr.bike) || 1);
    if (l.sport === 'run') {
      const r = runTimeSec(l.km, sd.thrSpeed, sd.longRun, sd.runDec);
      runK = r.k; let rt = r.sec;
      const offBike = tri && legs.findIndex(x => x.sport === 'bike') >= 0 && legs.findIndex(x => x.sport === 'bike') < legs.indexOf(l);
      if (offBike) {
        const base = OFF_BIKE_BASE[type] ?? 0.05;
        const typical = TRI_BIKE_IF[type] ?? 0.85;
        // Koppeltraining verkleinert den Abschlag um bis zu ein Viertel (Auftrag 23: vorher ein Drittel, Ironman-Marathon war zu schnell)
        const brickF = 1 - 0.25 * Math.min(1, sd.bricks / 8);
        const pen = base * ((ifac || typical) / typical) * brickF;
        rt *= 1 + pen;
        note = `Abschlag nach dem Rad ${de(pen * 100, 0)}\u00a0%`;
        assumptions.push(`Laufen nach dem Rad: ${de(pen * 100, 0)} % langsamer (${sd.bricks} Koppeleinheiten${sd.bricks >= 8 ? ', gut vorbereitet' : ', mehr Koppeltraining verkleinert den Abschlag'}).`);
      }
      if (course.runAscentM) rt += course.runAscentM * 5 / (l.km * 1000 / rt);
      if (heat) rt *= 1 + 0.004 * heat * (def.hours[1] >= 4 ? 1.5 : 1);
      t = rt * ((corr && corr.run) || 1);
      if (l.km > 10) assumptions.push(`Laufen ${de(l.km)} km: Riegel-Exponent ${de(r.k, 2)} (${r.k <= 1.07 ? 'gute Ausdauer' : sd.longRun ? `längster Lauf ${sd.longRun} min` : 'noch keine langen Läufe'}).`);
    }
    const sp = spreads[l.sport] || 0.06;
    const n = legs.filter(x => x.sport === l.sport).length;
    parts.push({ label: ({ swim: 'Schwimmen', bike: 'Rad', run: 'Laufen' } as any)[l.sport] + (n > 1 ? ` (${String(l.km).replace('.', ',')} km)` : ''), sport: l.sport as any, best: t, low: t * (1 - sp * 0.8), high: t * (1 + sp * 1.2), note: note || undefined });
  }
  const tr = TRANSITIONS[type];
  if (tr) {
    // Auftrag 24: stufenlos nach Erfahrung (1,3 ohne, 0,85 ab 3 Jahren) und geübt durch Koppeltraining (bis 10 % schneller)
    const f = (years == null ? 1 : 1.3 - 0.15 * clamp(years, 0, 3)) * (1 - 0.1 * Math.min(1, sd.bricks / 8));
    const b = (tr[0] + tr[1]) * f; parts.push({ label: 'Wechsel', sport: 'trans', best: b, low: b * 0.8, high: b * 1.35 });
  }
  if (heat) assumptions.push(`Hitze: ${course.tempC} °C macht vor allem beim Laufen langsamer.`);
  const sum = (k: 'best' | 'low' | 'high') => parts.reduce((a, p) => a + p[k], 0);
  return { parts, total: { label: goal.name, best: sum('best'), low: sum('low'), high: sum('high') }, bike: bikeOut, assumptions, runK, ifac, swimMix };
}

/* ---------- Entwicklung bis zum Wettkampf (Auftrag 23) ----------
   Vorher: Trend der letzten 10 Wochen, nach 16 Wochen abgeflacht, danach +2-4 % pro Jahr. Für Ziele in 2-3 Jahren war das viel zu wenig
   (Ironman 2029 bei Jonah: Schwimmen 2:41 → 2:21/100 m in 3 Jahren, obwohl er gerade Kraulen lernt).
   Jetzt: jede Sportart nähert sich einer persönlichen Leistungsgrenze, die vom geplanten Umfang in dieser Sportart, Alter und Geschlecht
   abhängt. Pro Jahr wird ein fester Anteil des Abstands geschlossen (Laufen 25 %, Rad 28 %, Schwimmen 40 % wegen der Technik);
   Jugendliche schneller, Ältere langsamer. Wer weit weg ist (Einsteiger), macht große Sprünge; wer nah dran ist, kleine.
   „Wenn du den Plan durchziehst“: Pausen, Krankheit und Verletzungen stecken im breiteren Bereich (nach oben mehr als nach unten). */
export type DevSport = 'run' | 'bike' | 'swim';
export interface DevCtx { age: number | null; sex: 'f' | 'm' | 'd' | null | undefined; weeklyHours: number; shares: Record<DevSport, number> }
export interface Growth { sport: DevSport; level: 'Einsteiger' | 'Fortgeschritten' | 'Erfahren'; gain: number; from: number; to: number; ceiling: number; years: number;
  /** Auftrag 24: woraus die Hochrechnung stammt – typische Entwicklung, eigener Trend (Wochen, Anteil) oder Pause */
  basis?: 'typisch' | 'trend' | 'pause'; trendWeeks?: number; trendShare?: number; pauseWeeks?: number; breast?: boolean }
const CLOSE_PER_YEAR: Record<DevSport, number> = { run: 0.25, bike: 0.28, swim: 0.4 };
/* Alter: Jugendliche entwickeln sich schneller, ab 30 langsamer (Faktor auf den Anteil, der pro Jahr geschlossen wird) */
export function ageFactor(age: number | null): number {
  if (age == null) return 1;
  return age < 20 ? 1.25 : age < 30 ? 1 : age < 40 ? 0.9 : age < 50 ? 0.75 : age < 60 ? 0.6 : 0.45;
}
/* Leistungsgrenze in der Einheit der Sportart: Laufen Schwellen-Tempo (m/s), Rad W/kg, Schwimmen Tempo (m/s an der CSS). Mit Umfang je Sportart (h/Woche). */
export function ceilingOf(sport: DevSport, ctx: DevCtx): number {
  const hs = Math.max(0, ctx.weeklyHours * (ctx.shares[sport] || 0));
  const u = (a: number, b: number) => clamp((hs - a) / (b - a), 0, 1);
  let c = sport === 'run' ? 3.51 + (4.1 - 3.51) * u(1, 7)       // 4:45/km … 4:04/km
    : sport === 'bike' ? 2.6 + (4.0 - 2.6) * u(1.5, 8)            // W/kg
      : 100 / (125 - 30 * u(0.5, 4));                                // 2:05 … 1:35/100 m
  if (ctx.sex === 'f') c *= sport === 'run' ? 0.9 : sport === 'bike' ? 0.87 : 0.95;
  if (ctx.age != null && ctx.age > 35) c /= 1 + 0.007 * (ctx.age - 35);
  if (ctx.age != null && ctx.age < 16) c *= 0.92 + 0.02 * Math.max(0, ctx.age - 12);
  return c;
}
/* Erwartete Verbesserung (Anteil, 0,1 = 10 % schneller bzw. stärker) nach `years` Jahren bei aktuellem Wert `cur` */
export function growthOf(sport: DevSport, cur: number, ctx: DevCtx, years: number): Growth {
  const C = ceilingOf(sport, ctx);
  const f = clamp(CLOSE_PER_YEAR[sport] * ageFactor(ctx.age), 0.05, 0.6);
  const gap = (C - cur) / C;
  const level: Growth['level'] = gap > 0.2 ? 'Einsteiger' : gap > 0.07 ? 'Fortgeschritten' : 'Erfahren';
  let to: number;
  if (cur < C * 0.98) to = C - (C - cur) * Math.pow(1 - f, years);
  else {
    // an oder über der eigenen Grenze: Jugendliche legen noch etwas zu, ab 45 geht es leicht zurück
    const a = ctx.age ?? 30;
    const rate = a < 20 ? 0.015 : a < 35 ? 0.006 : a < 45 ? 0 : -0.006;
    to = cur * (1 + rate * years);
  }
  return { sport, level, gain: to / cur - 1, from: cur, to, ceiling: C, years };
}
/* Anteile der Sportarten am Umfang (für die Grenze je Sportart) */
export function sportShares(sports: string[]): Record<DevSport, number> {
  const has = (s: DevSport) => sports.includes(s);
  const n = (['swim', 'bike', 'run'] as DevSport[]).filter(has);
  if (n.length <= 1) return { run: has('run') || !n.length ? 1 : 0, bike: has('bike') ? 1 : 0, swim: has('swim') ? 1 : 0 };
  const w: Record<DevSport, number> = { swim: has('swim') ? 0.2 : 0, bike: has('bike') ? 0.45 : 0, run: has('run') ? 0.35 : 0 };
  const s = w.swim + w.bike + w.run;
  return { swim: w.swim / s, bike: w.bike / s, run: w.run / s };
}
/* Unsicherheit nach Abstand: wächst mit der Wurzel der Zeit und mit der Größe des erwarteten Sprungs */
/* Unabhängige Quellen addieren sich quadratisch: Datenlage heute, Zeit bis zum Rennen und wie stark man auf Training anspricht
   (±30 % des erwarteten Sprungs). Ergibt bei 3 Jahren etwa ±8-10 % auf die Gesamtzeit. */
export function horizonSpread(base: number, weeks: number, gain: number, k = 0.3): number {
  const t = 0.015 * Math.sqrt(Math.max(0, weeks) / 13), r = k * Math.max(0, gain);
  return Math.sqrt(base * base + t * t + r * r);
}
export function horizonOf(weeks: number): 'kurz' | 'mittel' | 'lang' { return weeks <= 16 ? 'kurz' : weeks <= 52 ? 'mittel' : 'lang'; }
/* Gerundeter Bereich für weite Ziele: über 4 h auf halbe Stunden, über 1,5 h auf 5 min, sonst auf Minuten */
export function approxRange(low: number, high: number): string {
  const step = high > 4 * 3600 ? 1800 : high > 5400 ? 300 : 60;
  const lo = Math.round(low / step) * step, hi = Math.max(lo + step, Math.round(high / step) * step);
  const f = (s: number) => { const h = Math.floor(s / 3600), m = Math.round(s % 3600 / 60); return h ? (m ? `${h}:${String(m).padStart(2, '0')}` : String(h)) : String(m); };
  // Auftrag 24: unter und über einer Stunde gemischt nicht als „49–1:04 h“
  if (lo < 3600 && hi >= 3600) return `${f(lo)} min – ${f(hi)} h`;
  return high > 3600 ? `${f(lo)}–${f(hi)} h` : `${f(lo)}–${f(hi)} min`;
}

function runPred(d: { l: string; m: number }, thr: number, longRun: number | null, dec: number | null, sp: number, corr: ProgOpts['correction']): Prediction {
  const t = runTimeSec(d.m / 1000, thr, longRun, dec).sec * ((corr && corr.run) || 1);
  return { label: d.l, sport: 'run', best: t, low: t * (1 - sp * 0.8), high: t * (1 + sp * 1.2) };
}
function trendRate(now: number | null, then: number | null, weeks: number, lowerBetter = false): number | null {
  if (!now || !then || weeks < 4) return null;
  const r = lowerBetter ? then / now - 1 : now / then - 1;
  return clamp(r / weeks, -0.01, 0.012);
}

/* ---------- Entwicklung je Sportart bis zum Rennen (Auftrag 24) ----------
   Vorher: Trend = Stand heute gegen Stand vor 70 Tagen, auch wenn es damals noch keine eigenen Einheiten gab. Dann verglich die Rechnung
   echte Werte mit Standardwerten; bei Papa sah das wie eine Verschlechterung aus und drückte die Hochrechnung fast auf null (Rad und
   Wechsel am Renntag praktisch wie heute). Wer rechnerisch schon an seiner Grenze ist, bekam ab 45 sogar eine Verschlechterung ohne Grund.
   Jetzt: Trend nur aus eigenen Daten (je mindestens 3 Einheiten damals und heute, mindestens 4 Wochen Abstand). Sein Anteil wächst mit
   der Datenmenge (voll ab etwa 12 Wochen und 10 Einheiten, höchstens 70 %) und sinkt mit dem Abstand zum Rennen; sonst typische
   Entwicklung. Wer den Plan durchzieht, wird mindestens etwas besser (Untergrenze je Sportart, nach Alter). Schlechter nur bei einer Pause
   (2 Wochen ohne Einheit oder krank): etwa 1,2 % Verlust je Woche ab der zweiten (höchstens 12 %), Wiederaufbau in etwa 1,5× der Pause. */
export interface Dev { gain: number; basis: 'typisch' | 'trend' | 'pause'; share: number; trendWeeks?: number; pauseWeeks: number }
const FLOOR: Record<DevSport, number> = { run: 0.025, bike: 0.03, swim: 0.035 };
export function minGain(sport: DevSport, weeks: number, age: number | null): number { return FLOOR[sport] * ageFactor(age) * (1 - Math.exp(-Math.max(0, weeks) / 26)); }
const nOf = (e: Estimates, s: DevSport) => (s === 'run' ? e.nRun : s === 'bike' ? e.nBike : e.nSwim) || 0;
/* Eigener Trend: ältester Vergleichsstand mit eigenen Daten (mindestens 4 Wochen her) */
export function ownTrend(sport: DevSport, est: Estimates, history: ProgOpts['history'], today: string): { rate: number; weeks: number; share: number } | null {
  const nNow = nOf(est, sport); if (nNow < 3) return null;
  const hist = (history || []).filter(x => x && x.est && x.date < today).sort((a, b) => a.date.localeCompare(b.date));
  for (const h of hist) {
    const wk = daysBetween(h.date, today) / 7; const nThen = nOf(h.est, sport);
    if (wk < 4 || nThen < 3) continue;
    let r: number | null;
    if (sport === 'run') r = trendRate(est.runThrSpeed, h.est.runThrSpeed, wk);
    else if (sport === 'swim') r = trendRate(est.swimCss, h.est.swimCss, wk, true);
    else if (est.ftp && h.est.ftp) r = trendRate(est.ftp, h.est.ftp, wk);
    // ohne Watt: Leistung wächst etwa mit der 3. Potenz des Tempos
    else { const v = trendRate(est.bikeThrKmh, h.est.bikeThrKmh, wk); r = v == null ? null : clamp(v * 3, -0.01, 0.012); }
    if (r == null) continue;
    return { rate: r, weeks: Math.round(wk), share: clamp((wk - 4) / 8, 0, 1) * clamp((Math.min(nNow, nThen) - 2) / 8, 0, 1) };
  }
  return null;
}
/* Wochen seit der letzten Einheit (Pause ab 2 Wochen); krank: seit Krankheitsbeginn bzw. letzter Einheit, plus etwa eine Woche, die noch kommt */
function pauseOf(sport: DevSport, est: Estimates, today: string, ill: string | boolean | null | undefined): number {
  const latest = sport === 'run' ? est.runLatest : sport === 'bike' ? est.bikeLatest : est.swimLatest;
  const wk = latest ? Math.max(0, daysBetween(latest, today) / 7) : 0;
  if (ill) { const since = typeof ill === 'string' ? Math.max(0, daysBetween(ill, today) / 7) : 0; return Math.min(wk, since || wk) + 1; }
  return latest && wk >= 2 ? wk : 0;
}
export function develop(sport: DevSport, est: Estimates, history: ProgOpts['history'], today: string, typical: number, weeks: number, age: number | null, ill: string | boolean | null | undefined, cap: number): Dev {
  const floor = minGain(sport, weeks, age);
  const base = Math.max(typical, floor);
  const tr = ownTrend(sport, est, history, today);
  let gain = base, share = 0;
  if (tr) {
    const tau = 16; const tg = tr.rate * tau * (1 - Math.exp(-weeks / tau));
    share = 0.7 * tr.share * Math.exp(-weeks / 26);
    gain = Math.max(floor, share * tg + (1 - share) * base);
  }
  const P = pauseOf(sport, est, today, ill);
  // Pause weit vor dem Rennen (mehr als 4× die Zeit zum Wiederaufbau): längst aufgeholt, zählt nicht
  if (P && weeks <= 6 * P) {
    const loss = clamp(0.012 * (P - 1), 0, 0.12), R = 1.5 * P;
    gain = weeks <= R ? -loss * (1 - weeks / R) : gain * (weeks - R) / weeks;
    return { gain: clamp(gain, -0.15, cap), basis: 'pause', share, trendWeeks: tr ? tr.weeks : undefined, pauseWeeks: P };
  }
  return { gain: clamp(gain, 0, cap), basis: tr && share >= 0.2 ? 'trend' : 'typisch', share, trendWeeks: tr ? tr.weeks : undefined, pauseWeeks: 0 };
}
/* Vergleichsstände für den eigenen Trend (12, 8 und 5 Wochen zurück) */
export const TREND_BACK = [84, 56, 35];
export function trendHistory(estAt: (d: string) => Estimates, today: string): { date: string; est: Estimates }[] {
  return TREND_BACK.map(n => { const date = addDaysP(today, -n); return { date, est: estAt(date) }; });
}

export function prognosis(goal: Goal | null, est: Estimates, opts: ProgOpts = {}): Prognosis {
  const type: GoalType = (goal && goal.type) || 'run_10k';
  const g: Goal = goal || { id: 'g', type: 'run_10k', name: '10 km', date: null, priority: 'A' };
  const legs = legsOf(g);
  if (!legs.length) return { ok: false, missing: [], confidence: 'niedrig' };
  const prof: Partial<Profile> = opts.profile || {};
  // Auftrag 24: nur Ziele, die zu den gewählten Sportarten passen (sonst tauchten fremde Sportarten in Zeit, Tipps und Tests auf)
  const mis = missingSports(g, prof.sports as string[]);
  if (mis.length) return { ok: false, missing: [], mismatch: mis, confidence: 'niedrig' };
  const th: any = prof.thresholds || {};
  const estd: string[] = th.estimated || [];
  const today = opts.today || localDate();
  const need = new Set(legs.map(l => l.sport));
  const sk: any = prof.skills || {};
  // Werte heute (fehlt etwas, Schätzung aus dem Profil oder vorsichtiger Standard)
  // Auftrag 57: eine Schwelle je Sportart – der Profil-Wert wie im Plan (shared/refresh trendThresholds führt ihn wöchentlich nach);
  // die Schätzungen aus den Einheiten nur, wo das Profil nichts hat.
  // Fehlerart E11 (Vergleichslauf 3.47.0): die Prognose nimmt genau den Wert, den der Plan nimmt. Schwimmen: der Plan nimmt eine nur
  // geschätzte CSS erst ab 400 m Kraul am Stück (cssFor) – vorher nahm die Prognose sie immer (Nutzer 5: 48:04 → 38:24, CSS 2:30 statt 2:59).
  const runOwn = th.thresholdPaceRunSec > 0 ? th.thresholdPaceRunSec : null, ftpOwn = th.ftp > 0 ? th.ftp : null;
  const thrSpeed = runOwn ? 1000 / runOwn : est.runThrSpeed || 1000 / 400;
  const bikeKind: 'road' | 'gravel' = est.bikeMainKind || 'road';
  const bikeProf = th.thresholdSpeedBikeKmh > 0 ? th.thresholdSpeedBikeKmh : null;
  const bikeKmh = bikeProf ? (bikeKind === 'gravel' ? bikeProf / GRAVEL_F : bikeProf) : est.bikeThrKmh || 27;
  const canCrawl = est.swimCanCrawl ?? (sk.swimCrawl === 'yes' || sk.swimCrawl === 'some' || !!est.swimCss);
  const breast = th.breast100Sec || 170;
  const cssOwn = prof.thresholds ? cssFor(prof as Profile) : null;
  const css = !canCrawl ? null : cssOwn ? cssOwn : est.swimCss ? est.swimCss : th.crawl25Sec ? th.crawl25Sec * 4 * 1.12 : th.cssSec > 0 ? th.cssSec : 150;
  const plan = opts.plan || {};
  const sideNow: Side = { thrSpeed, ftp: est.ftp != null && ftpOwn ? ftpOwn : est.ftp, bikeKmh, bikeKind, css, breast, canCrawl, contM: est.swimContM ?? sk.swimCrawlM ?? 0, longRun: est.runLongMin ?? sk.runContinuousMin ?? null, runDec: est.runDec ?? null, longRide: est.bikeLongMin ?? sk.bikeLongestMin ?? null, bricks: plan.bricksDone || 0 };

  // Sicherheit je Disziplin: Datenmenge, Schätzung statt Messung, Aktualität, Uhr oder Hand, Streuung
  const reasons: string[] = []; const missing: string[] = []; const guessedAny: string[] = [];
  const spreadOf = (sport: 'run' | 'bike' | 'swim'): number => {
    const n = sport === 'run' ? est.nRun : sport === 'bike' ? est.nBike : est.nSwim;
    const latest = sport === 'run' ? est.runLatest : sport === 'bike' ? est.bikeLatest : est.swimLatest;
    const man = sport === 'run' ? est.runManual : sport === 'bike' ? est.bikeManual : est.swimManual;
    const cv = sport === 'run' ? est.runSpread : sport === 'bike' ? est.bikeSpread : null;
    const key = sport === 'run' ? 'thresholdPaceRunSec' : sport === 'bike' ? 'thresholdSpeedBikeKmh' : 'cssSec';
    let s = 0.025;
    if (n < 3) s += 0.04; else if (n < 8) s += 0.02;
    const guessed = estd.includes(key) && (sport !== 'bike' || !est.ftp);
    if (guessed) { s += 0.05; guessedAny.push(sport); }
    if (sport === 'swim' && !canCrawl) s += 0.03;
    if (latest && daysBetween(latest, today) > 28) s += 0.02;
    s += 0.015 * (man ?? 1);
    // Auftrag 57 (Punkt 3): Streuung der einzelnen Einheiten zählt als Unsicherheit des Mittelwerts – mit mehr Einheiten kleiner (Standardfehler, ab 3)
    if (cv) s += Math.min(0.04, cv * Math.sqrt(3 / Math.max(3, n)));
    const name = { run: 'Laufen', bike: 'Rad', swim: 'Schwimmen' }[sport];
    if (guessed) missing.push(sport === 'run' ? 'Ein 30-min-Lauftest macht die Lauf-Prognose genauer.' : sport === 'bike' ? 'Ein 20-min-Radtest (mit Tempo auf flacher Strecke oder Watt) macht die Rad-Prognose genauer.' : canCrawl ? ((sk.swimCrawlM || 0) >= 400 ? 'Ein Schwimmtest (400 m und 200 m Kraul) macht die Schwimm-Prognose genauer.' : 'Der Kraul-Check (25 m auf Zeit, Strecke am Stück) macht die Schwimm-Prognose genauer.') : 'Ein Brust-Test (200 m auf Zeit) macht die Schwimm-Prognose genauer.');
    if (n < 3) reasons.push(`${name}: erst ${n} Einheit${n === 1 ? '' : 'en'} in 6 Wochen`);
    else if ((man ?? 1) > 0.7) reasons.push(`${name}: Werte von Hand eingetragen`);
    return s;
  };
  const spreads: Record<string, number> = {};
  (['swim', 'bike', 'run'] as const).forEach(s => { if (need.has(s)) spreads[s] = spreadOf(s); });
  // Auftrag 36: Schwelle gegen VO2max der Uhr – weit auseinander: ehrlich sagen, Bereich breiter, Test vorschlagen
  // Auftrag 56 (3): Sicherheit der Lauf-Prognose nach der Grundlage (Test und sein Alter, harte Läufe), nicht nach der VO2max der Uhr
  const srcCheck = need.has('run') ? runSourceCheck(prof, est, today) : null;
  if (srcCheck && need.has('run')) {
    const add = srcCheck.basis === 'easy' ? 0.03 : srcCheck.basis === 'hard' && srcCheck.hardN < 2 ? 0.01 : srcCheck.reason ? 0.01 : 0;
    if (add) spreads.run = (spreads.run || 0.06) + add;
    if (srcCheck.reason) reasons.unshift(srcCheck.reason);
    if (srcCheck.test && !missing.some(m => /Lauftest|Lauf-Prognose/.test(m))) missing.unshift(srcCheck.test);
  }
  const avgSpread = Object.values(spreads).reduce((a, x) => a + x, 0) / Math.max(1, Object.values(spreads).length);
  let confidence: Prognosis['confidence'] = avgSpread <= 0.05 ? 'hoch' : avgSpread <= 0.09 ? 'mittel' : 'niedrig';
  // Auftrag 56 (4): Durchschnitt über die Sportarten verdeckte eine nur geschätzte Sportart („hoch“ trotz „hochgerechnet“) – höchstens „mittel“
  if (confidence === 'hoch' && ((srcCheck && srcCheck.extrapolated) || guessedAny.length)) confidence = 'mittel';

  const nowM = model(g, sideNow, prof, spreads, opts.correction);

  // Erwartet am Renntag (Auftrag 23, überarbeitet in Auftrag 24): je Sportart typische Entwicklung (Abstand zur eigenen Grenze = Niveau,
  // Alter, Sportart, geplanter Umfang, Abstand zum Rennen), gemischt mit dem eigenen Trend – je mehr eigene Daten, desto mehr zählt er.
  // Wer den Plan durchzieht, wird mindestens etwas besser; schlechter nur bei einer Pause (mit Begründung). Gleich nur in der Woche vor dem Rennen.
  let race: RaceDay | null = null;
  const W = g.date ? Math.max(0, daysBetween(today, g.date) / 7) : 0;
  if (g.date && W >= 1) {
    const We = Math.max(0, W - 1);           // letzte Woche vor dem Rennen: Erholung, kein Zugewinn mehr
    const yrs = We / 52.18;
    const age = prof.birthYear ? (Date.parse(today + 'T12:00:00Z') - Date.parse(prof.birthYear + '-07-01T12:00:00Z')) / (365.25 * 86400000) + yrs / 2 : null;
    const dctx: DevCtx = { age, sex: prof.sex, weeklyHours: prof.weeklyHours || 6, shares: sportShares(((prof.sports as string[]) || []).length ? prof.sports as string[] : [...need]) };
    const weight = prof.weightKg || 72;
    const wkgNow = sideNow.ftp ? sideNow.ftp / weight : wkgFromKmh(sideNow.bikeKmh);
    // Wer noch nicht krault, lernt es mit dem Plan (Schwimm-Stufen): bei mindestens 6 Monaten bis zum Rennen gilt Kraul ab etwa einem halben
    // Jahr, zuerst etwa im Brust-Tempo; danach entwickelt es sich wie bei Einsteigern. Wer Brust bleibt, wird in Brust schneller.
    const learn = !canCrawl && need.has('swim') && W >= 26 && sk.swimCrawl !== 'never';
    const cssBase = sideNow.css || (learn ? breast + 5 : null);
    const grow: Record<DevSport, Growth> = {
      run: growthOf('run', sideNow.thrSpeed, dctx, yrs),
      bike: growthOf('bike', wkgNow, dctx, yrs),
      // Brust: wie Kraul gerechnet, mit dem Brust-Tempo in Kraul umgerechnet (Brust ist etwa 15 % langsamer)
      swim: cssBase ? growthOf('swim', 100 / cssBase, dctx, learn ? Math.max(0, yrs - 0.5) : yrs) : growthOf('swim', 115 / breast, dctx, yrs)
    };
    const ill = opts.ill || null;
    const dev: Record<DevSport, Dev> = {
      run: develop('run', est, opts.history, today, grow.run.gain, We, age, ill, 0.45),
      bike: develop('bike', est, opts.history, today, grow.bike.gain, We, age, ill, 0.6),
      swim: develop('swim', est, opts.history, today, grow.swim.gain, learn ? Math.max(0, We - 26) : We, age, ill, 0.8)
    };
    const iRun = dev.run.gain, iBike = dev.bike.gain, iSwim = dev.swim.gain;
    const runKm = legs.filter(l => l.sport === 'run').reduce((a, l) => Math.max(a, l.km), 0);
    const bikeKm0 = legs.filter(l => l.sport === 'bike').reduce((a, l) => a + l.km, 0);
    // Plan durchziehen: lange Einheiten wachsen Schritt für Schritt auf das, was die Distanz braucht (voll erst nach der idealen
    // Vorbereitungszeit), mindestens bis zum geplanten; Koppeleinheiten etwa jede 3. Woche
    const ramp = clamp(We / GOALS[type].prepWeeks[1], 0, 1);
    const grown = (cur: number | null, need: number) => (cur || 0) + Math.max(0, need - (cur || 0)) * ramp;
    const needRun = runKm >= 40 ? 150 : runKm >= 20 ? 100 : runKm >= 10 ? 70 : 45;
    const longRun = Math.max(sideNow.longRun || 0, plan.longRunPlanned || 0, runKm ? grown(sideNow.longRun, needRun) : 0) || null;
    const bikeMinRace = bikeKm0 ? bikeKm0 / (sideNow.bikeKmh * 0.9) * 60 : 0;
    const longRide = Math.max(sideNow.longRide || 0, plan.longRidePlanned || 0, bikeKm0 ? grown(sideNow.longRide, Math.min(330, bikeMinRace * 0.8)) : 0) || null;
    const raceM = legs.filter(l => l.sport === 'swim').reduce((a, l) => a + l.km * 1000, 0);
    const contRace = canCrawl ? Math.min(Math.max(raceM, 25), (sideNow.contM || 25) * Math.pow(2, We / 8)) : learn ? Math.min(Math.max(raceM, 25), 25 * Math.pow(2, (W - 26) / 8)) : 0;
    const bricks = Math.max((plan.bricksDone || 0) + (plan.bricksPlanned || 0), GOALS[type].group === 'tri' ? Math.min(8, Math.floor(Math.min(We, GOALS[type].prepWeeks[1]) / 3)) : 0);
    const years0 = prof.experienceYears ?? null;
    const sideRace: Side = { ...sideNow, years: years0 != null ? years0 + yrs : null, thrSpeed: sideNow.thrSpeed * (1 + iRun), ftp: sideNow.ftp ? sideNow.ftp * (1 + iBike) : null, bikeKmh: sideNow.bikeKmh * Math.cbrt(1 + iBike),
      css: cssBase ? cssBase / (1 + iSwim) : null, breast: cssBase ? breast : breast / (1 + iSwim), canCrawl: canCrawl || learn, contM: contRace, longRun, longRide, bricks };
    const gainOf: Record<string, number> = { run: iRun, bike: Math.cbrt(1 + iBike) - 1, swim: iSwim };
    // Bereich: ohne eigenen Trend (nur typische Entwicklung) breiter als mit; Pause macht ihn zusätzlich breiter
    const wider: Record<string, number> = {};
    Object.entries(spreads).forEach(([k, v]) => { const d = dev[k as DevSport]; wider[k] = horizonSpread(v + (d && d.basis === 'pause' ? 0.02 : 0), W, Math.abs(gainOf[k] || 0), d && d.basis === 'trend' ? 0.25 : 0.4); });
    const rm = model(g, sideRace, prof, wider, opts.correction);
    const horizon = horizonOf(W);
    const growth: Growth[] = (['run', 'bike', 'swim'] as DevSport[]).filter(sp => need.has(sp)).map(sp => {
      const x = grow[sp], d = dev[sp];
      return { ...x, gain: d.gain, basis: d.basis, trendWeeks: d.trendWeeks, trendShare: d.share, pauseWeeks: d.pauseWeeks || undefined, breast: sp === 'swim' && !cssBase ? true : undefined, from: sp === 'swim' && !cssBase ? 100 / breast : x.from };
    });
    const rconf: Prognosis['confidence'] = horizon === 'lang' ? 'niedrig' : horizon === 'mittel' && confidence === 'hoch' ? 'mittel' : confidence;
    const notes: string[] = learn ? ['Schwimmen: Kraulen lernst du mit dem Plan (Schwimm-Stufen). Gerechnet ab etwa einem halben Jahr, zuerst etwa im Brust-Tempo, danach wie bei Einsteigern.'] : [];
    // Pause: ein Hinweis je gleicher Dauer (z. B. „Rad, Laufen: …“)
    const byP = new Map<number, DevSport[]>();
    for (const sp of ['swim', 'bike', 'run'] as DevSport[]) { const d = dev[sp]; if (need.has(sp) && d.basis === 'pause') { const P = Math.max(1, Math.round(d.pauseWeeks)); byP.set(P, [...(byP.get(P) || []), sp]); } }
    for (const [P, sps] of byP) {
      const d = { gain: Math.min(...sps.map(sp => dev[sp].gain)) }, R = Math.max(1, Math.round(P * 1.5));
      const name = sps.map(sp => ({ run: 'Laufen', bike: 'Rad', swim: 'Schwimmen' }[sp])).join(', ');
      notes.push(`${name}: ${ill ? `gerade krank, gerechnet mit etwa ${P} Woche${P === 1 ? '' : 'n'} Pause` : `seit etwa ${P} Wochen keine Einheit`}. Die Form geht ${P <= 1 ? 'kaum' : 'etwas'} zurück, der Wiederaufbau dauert etwa ${R} Woche${R === 1 ? '' : 'n'}${d.gain < 0 ? ', deshalb am Wettkampftag langsamer als heute' : ''}.`);
    }
    race = { date: g.date, total: rm.total, parts: rm.parts, bike: rm.bike, notes, weeks: Math.round(W), horizon, confidence: rconf, approx: horizon === 'lang' ? approxRange(rm.total.low, rm.total.high) : null, growth,
      runDistances: need.has('run') && GOALS[type].group === 'run' ? RUN_DIST.map(d => runPred(d, sideRace.thrSpeed, sideRace.longRun, sideNow.runDec, wider.run || 0.06, opts.correction)) : undefined };
  }

  // Was bringt am meisten? Jede Stellschraube einzeln verbessern und die Ersparnis vergleichen
  const tests: { what: string; s: number }[] = [];
  const base = nowM.total.best;
  const tryWith = (o: Partial<Side>) => base - model(g, { ...sideNow, ...o }, prof, spreads, opts.correction).total.best;
  if (need.has('run')) {
    tests.push({ what: 'eine 5 % schnellere Lauf-Schwelle (1× pro Woche Schwellenlauf, z. B. 3×10 min)', s: tryWith({ thrSpeed: sideNow.thrSpeed * 1.05 }) });
    const km = legs.filter(l => l.sport === 'run').reduce((a, l) => Math.max(a, l.km), 0);
    if (km > 10 && (nowM.runK || 1.06) > 1.075) tests.push({ what: `längere lockere Läufe (langer Lauf Schritt für Schritt bis ${km >= 40 ? 150 : 100} min)`, s: tryWith({ longRun: km >= 40 ? 150 : 100 }) });
  }
  if (need.has('bike')) {
    tests.push({ what: 'eine 5 % höhere Radschwelle (1× pro Woche zügig knapp unter der Schwelle, z. B. 3×12 min)', s: tryWith({ ftp: sideNow.ftp ? sideNow.ftp * 1.05 : null, bikeKmh: sideNow.bikeKmh * Math.cbrt(1.05) }) });
    const bikeMin = (nowM.parts.find(p => p.sport === 'bike') || { best: 0 }).best / 60;
    if (bikeMin > 60 && (sideNow.longRide || 0) < bikeMin * 0.8) tests.push({ what: `längere Ausfahrten (lange Ausfahrt bis ${Math.round(bikeMin * 0.8 / 15) * 15} min)`, s: tryWith({ longRide: Math.round(bikeMin * 0.8) }) });
  }
  if (need.has('swim')) {
    const raceM = legs.filter(l => l.sport === 'swim').reduce((a, l) => a + l.km * 1000, 0);
    if (canCrawl && (sideNow.contM || 0) < raceM) tests.push({ what: `länger am Stück kraulen (Technik-Einheiten, Ziel ${Math.min(raceM, Math.max(100, (sideNow.contM || 25) * 2))} m am Stück)`, s: tryWith({ contM: Math.min(raceM, Math.max(100, (sideNow.contM || 25) * 2)) }) });
    // Auftrag 56 (4): auch wenn „länger am Stück“ ansteht – schneller schwimmen ist ein eigener Hebel (sonst blieb „Was bringt am meisten“ leer)
    if (canCrawl && sideNow.css) tests.push({ what: '5 % schnelleres Schwimmen (CSS-Intervalle, z. B. 8×100 m, und Technik)', s: tryWith({ css: sideNow.css / 1.05 }) });
    else if (!canCrawl) tests.push({ what: 'Kraulen lernen (der Plan baut es in Stufen auf)', s: tryWith({ canCrawl: true, css: breast - 10, contM: 100 }) });
  }
  if (need.has('bike') && need.has('run') && GOALS[type].group === 'tri' && sideNow.bricks < 8) tests.push({ what: 'mehr Koppeltraining (kurzer Lauf direkt nach der Ausfahrt)', s: tryWith({ bricks: 8 }) });
  tests.sort((a, b) => b.s - a.s);
  const best = tests[0];
  const saved = (s: number) => s >= 90 ? Math.round(s / 60) + ' min' : Math.round(s) + ' s';
  const improve = best && best.s > 20 ? `Am meisten bringt dir ${best.what}: etwa ${saved(best.s)} schneller.` : '';
  // Auftrag 56 (4): die zwei größten Hebel als eigene Punkte („Was bringt am meisten“)
  const gains = tests.filter(x => x.s > 20).slice(0, 2).map(x => `${x.what[0].toUpperCase()}${x.what.slice(1)}: etwa ${saved(x.s)} schneller.`);
  // Auftrag 56 (4): Basis-Zeile je Sportart – woraus die Werte stammen (Test mit Datum, Einheiten, geschätzt)
  const dm = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.`;
  const from = (key: string, n: number, word: string, testWord: RegExp): string => {
    if (n >= 3) return `aus ${n} ${word} der letzten 6 Wochen`;
    const o = (th.origin || {})[key];
    if (o && o.src && testWord.test(String(o.src)) && !/^Trend/i.test(String(o.src))) return `aus deinem ${/wettkampf|rennen/i.test(o.src) ? 'Wettkampf' : String(o.src).replace(/^(\S+).*$/, '$1')}${o.at ? ` vom ${dm(String(o.at))}` : ''}`;
    if (estd.includes(key)) return 'aus deinen Angaben geschätzt';
    if (o && o.src) return String(o.src).replace(/\s*\(\d{2}\.\d{2}\.\)$/, '') + (o.at ? ` (${dm(String(o.at))})` : '');
    return n ? `aus ${n === 1 ? 'einer Einheit' : `${n} ${word}`} der letzten 6 Wochen` : 'von dir eingetragen';
  };
  const basis: string[] = [];
  if (need.has('swim')) basis.push(canCrawl && css ? `Schwimmen: Kraul ${mmss(css)}/100 m, ${est.swimCss && !cssOwn ? from('cssSec', est.nSwim, 'Schwimmeinheiten', /test|check/i) : cssOwn ? from('cssSec', 0, 'Schwimmeinheiten', /test|check/i) : from(th.crawl25Sec ? 'crawl25Sec' : 'cssSec', 0, 'Schwimmeinheiten', /test|check/i)}.`
    : `Schwimmen: Brust ${mmss(breast)}/100 m, ${from('breast100Sec', 0, 'Schwimmeinheiten', /test|check/i)}.`);
  if (need.has('bike')) basis.push(sideNow.ftp ? `Rad: FTP ${Math.round(sideNow.ftp)} W, ${from('ftp', ftpOwn ? 0 : est.nBike, 'Ausfahrten', /test/i)}.`
    : `Rad: Schwellen-Tempo ${de(sideNow.bikeKind === 'gravel' ? bikeKmh * GRAVEL_F : bikeKmh)} km/h${sideNow.bikeKind === 'gravel' ? ' auf dem Gravelbike' : ''}, ${est.bikeThrKmh && !bikeProf ? from('thresholdSpeedBikeKmh', est.nBike, 'Ausfahrten', /test/i) : from('thresholdSpeedBikeKmh', 0, 'Ausfahrten', /test/i)}.`);
  if (need.has('run')) basis.push(`Laufen: ${srcCheck ? srcCheck.text : `Schwelle ${mmss(1000 / thrSpeed)}/km, ${from('thresholdPaceRunSec', est.nRun, 'Läufen', /test|lauf/i)}.`}`);

  // Laufziele: andere Distanzen mit demselben Ausdauer-Modell
  const runDistances = RUN_DIST.map(d => runPred(d, thrSpeed, sideNow.longRun, sideNow.runDec, spreads.run || 0.06, opts.correction));
  if (W > 0 && g.date) reasons.push(`Wettkampf in ${Math.round(W)} Wochen: bis dahin kann sich viel ändern`);
  return { ok: true, sources: srcCheck || undefined, missing: [...new Set(missing)], confidence, confReasons: reasons, total: nowM.total, parts: nowM.parts, race, runDistances: need.has('run') ? runDistances : undefined, improve, gains, basis, assumptions: nowM.assumptions, bike: nowM.bike };
}

/* Persönlicher Korrekturfaktor: Ist-Zeit / Prognose je Disziplin, gleitend über die Rennen (je Rennen halbes Gewicht), 0,85-1,15 */
export function updateCorrection(cur: Partial<Record<'swim' | 'bike' | 'run', number>> | null | undefined, predicted: Record<string, number>, actual: Record<string, number>): Partial<Record<'swim' | 'bike' | 'run', number>> {
  const out: Partial<Record<'swim' | 'bike' | 'run', number>> = { ...(cur || {}) };
  (['swim', 'bike', 'run'] as const).forEach(k => {
    if (!predicted[k] || !actual[k]) return;
    const ratio = clamp(actual[k] / predicted[k], 0.8, 1.25);
    const old = out[k] || 1;
    out[k] = Math.round(clamp(old * 0.5 + old * ratio * 0.5, 0.85, 1.15) * 1000) / 1000;
  });
  return out;
}
export function fmtDuration(sec: number): string {
  sec = Math.round(sec); const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}
/* Korrekturfaktor aus allen eingetragenen Rennen (nach Datum), je Disziplin. Ein Rennen zählt, wenn beim Eintragen die Prognose gespeichert wurde. */
export function correctionFromGoals(goals: Goal[]): Partial<Record<'swim' | 'bike' | 'run', number>> | null {
  let c: Partial<Record<'swim' | 'bike' | 'run', number>> = {};
  const done = (goals || []).filter(g => g && g.result && g.result.predicted && g.date).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  for (const g of done) {
    const r = g.result!; const pr = r.predicted!;
    const legs = legsOf(g); const single = new Set(legs.map(l => l.sport)).size === 1 ? legs[0].sport : null;
    const actual: Record<string, number> = { ...(r.splits || {}) };
    if (single && r.timeSec && !actual[single]) actual[single] = r.timeSec;
    c = updateCorrection(c, pr, actual);
  }
  return Object.keys(c).length ? c : null;
}

/* ---------- Auftrag 23: Prognose für jedes Ziel ---------- */
/* Geplantes Training bis zum Rennen (vorher nur in der App): längster Lauf und längste Fahrt, Koppeleinheiten erledigt (letzte 12 Wochen)
   und geplant. sessions: Einheiten des Plans mit Datum; done: erledigt?; extra: eigene Einheiten je Tag; skip: Tests und Wettkämpfe.
   Auftrag 23: vorher zählten nur „nicht harte“ Einheiten – „hart“ schließt in core.ts aber jeden langen Lauf ein (isKey = Intervalle oder lang),
   so wurde genau der lange Lauf übersehen (Jonah: 105 min am 28.2. → gerechnet mit 50 min). */
export function planFactsOf(sessions: any[], done: (s: any) => boolean, extra: Record<string, any[]>, goal: Goal | null, today: string, skip: (s: any) => boolean): PlanFacts {
  const out: PlanFacts = { longRunPlanned: null, longRidePlanned: null, bricksDone: 0, bricksPlanned: 0 };
  const brick = (s: any) => /koppel|brick/i.test(s.title || '') || (s.spec && s.spec.kind === 'brick');
  const end = goal && goal.date ? goal.date : today;
  const from = addDaysP(today, -84);
  for (const s of sessions || []) {
    if (!s || s.cancelled || s.sport === 'rest' || s.race) continue;
    if (s.date < today) { if (s.date >= from && brick(s) && done(s)) out.bricksDone!++; continue; }
    if (s.date >= end) continue;
    if (brick(s)) out.bricksPlanned!++;
    if (skip(s)) continue;
    if (s.sport === 'run') out.longRunPlanned = Math.max(out.longRunPlanned || 0, s.plannedMinutes || 0);
    if (s.sport === 'bike' && !s.indoor) out.longRidePlanned = Math.max(out.longRidePlanned || 0, s.plannedMinutes || 0);
  }
  Object.entries(extra || {}).forEach(([d, l]) => (l || []).forEach((w: any) => { if (d >= from && d < today && w && /koppel|brick/i.test(w.title || '')) out.bricksDone!++; }));
  return out;
}
function addDaysP(s: string, n: number): string { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

export interface GoalProg { goal: Goal; placeholder: boolean; p: Prognosis }
/* Alle künftigen Ziele mit Datum oder Platzhalter-Termin (aus dem Plan), nach Datum, das nächste zuerst. Fitness-Ziele haben keine Zeit. */
export function goalsWithDates(goals: Goal[], planMeta: any, today: string): { goal: Goal; placeholder: boolean }[] {
  const ph: { id: string; date: string }[] = (planMeta && planMeta.placeholders) || [];
  return (goals || []).filter(g => g && g.type !== 'fitness' && !g.result && legsOf(g).length).map(g => {
    if (g.date) return { goal: g, placeholder: false };
    const p = ph.find(x => x && x.id === g.id);
    const date = p ? p.date : planMeta && planMeta.goalId === g.id && planMeta.eventDate ? planMeta.eventDate : null;
    return date ? { goal: { ...g, date }, placeholder: true } : null;
  }).filter((x): x is { goal: Goal; placeholder: boolean } => !!x && x.goal.date! >= today)
    .sort((a, b) => a.goal.date!.localeCompare(b.goal.date!) || (a.goal.priority || 'C').localeCompare(b.goal.priority || 'C'));
}
/* Auftrag 24: Ziele mit Termin, die nicht zu den gewählten Sportarten passen (für den Hinweis statt einer Prognose) */
export function goalMismatches(goals: Goal[], planMeta: any, today: string, sports: readonly string[] | null | undefined): { goal: Goal; missing: string[] }[] {
  return goalsWithDates(goals, planMeta, today).map(x => ({ goal: x.goal, missing: missingSports(x.goal, sports) as string[] })).filter(x => x.missing.length);
}
export function goalPrognoses(goals: Goal[], planMeta: any, today: string, est: Estimates, opts: Omit<ProgOpts, 'plan' | 'today'> & { planFor?: (g: Goal) => PlanFacts }): GoalProg[] {
  return goalsWithDates(goals, planMeta, today).map(x => {
    try { return { ...x, p: prognosis(x.goal, est, { ...opts, today, plan: opts.planFor ? opts.planFor(x.goal) : null }) }; } catch (e) { return null; }
  }).filter((x): x is GoalProg => !!x && x.p.ok);
}

/* Was hat die Prognose zuletzt bewegt? Für jeden Tag mit neuen Daten (Einheit, Test, Wettkampf), vom neuesten rückwärts: Prognose mit
   den Werten bis zum Vortag gegen die mit den Werten bis zu diesem Tag (gleicher Abstand zum Rennen). Der erste Tag, der sie um mehr als
   0,2 % verschiebt, ist „zuletzt aktualisiert“. */
export interface Move { date: string; delta: number; why: string[] }
const paceTxt = (ms: number | null | undefined) => ms ? mmss(1000 / ms) + '/km' : '–';
export function moveReasons(a: Estimates, b: Estimates, ca?: ProgOpts['correction'], cb?: ProgOpts['correction']): string[] {
  const out: string[] = [];
  const rel = (x: number | null | undefined, y: number | null | undefined) => x && y ? Math.abs(y / x - 1) : x || y ? 1 : 0;
  if (rel(a.runThrSpeed, b.runThrSpeed) > 0.003) out.push(`Lauf-Schwelle ${paceTxt(a.runThrSpeed)} → ${paceTxt(b.runThrSpeed)}`);
  if ((b.runLongMin || 0) !== (a.runLongMin || 0)) out.push(`längster Lauf ${a.runLongMin || 0} → ${b.runLongMin || 0} min`);
  if (b.ftp && rel(a.ftp, b.ftp) > 0.005) out.push(`FTP ${Math.round(a.ftp || 0)} → ${Math.round(b.ftp)} W`);
  else if (rel(a.bikeThrKmh, b.bikeThrKmh) > 0.003) out.push(`Rad-Schwelle ${de(a.bikeThrKmh || 0)} → ${de(b.bikeThrKmh || 0)} km/h`);
  if ((b.bikeLongMin || 0) !== (a.bikeLongMin || 0)) out.push(`längste Fahrt ${a.bikeLongMin || 0} → ${b.bikeLongMin || 0} min`);
  if (rel(a.swimCss, b.swimCss) > 0.003) out.push(`Schwimm-Tempo (CSS) ${a.swimCss ? mmss(a.swimCss) : '–'} → ${b.swimCss ? mmss(b.swimCss) : '–'}/100 m`);
  if ((b.swimContM || 0) !== (a.swimContM || 0)) out.push(`Kraul am Stück ${a.swimContM || 0} → ${b.swimContM || 0} m`);
  if (JSON.stringify(ca || null) !== JSON.stringify(cb || null)) out.push('Wettkampf-Ergebnis eingetragen (persönlicher Korrekturfaktor)');
  if ((b.runDec ?? null) !== (a.runDec ?? null) && !out.length) out.push('Ausdauer beim Laufen (Puls-Drift)');
  return out;
}
export function lastMove(goal: Goal, estAt: (d: string) => Estimates, dates: string[], opts: Omit<ProgOpts, 'history'> & { corrAt?: (d: string) => ProgOpts['correction'] }): Move | null {
  const today = opts.today || localDate();
  const prev = (d: string) => addDaysP(d, -1);
  const total = (e: Estimates, c: ProgOpts['correction']) => { const p = prognosis(goal, e, { ...opts, correction: c }); return p.race ? p.race.total.best : p.total ? p.total.best : 0; };
  const list = [...new Set(dates)].filter(d => d && d <= today).sort().reverse().slice(0, 10);
  for (const d of list) {
    const ea = estAt(prev(d)), eb = estAt(d);
    const ca = opts.corrAt ? opts.corrAt(prev(d)) : opts.correction, cb = opts.corrAt ? opts.corrAt(d) : opts.correction;
    const ta = total(ea, ca), tb = total(eb, cb);
    if (!ta || !tb || Math.abs(tb / ta - 1) < 0.002) continue;
    return { date: d, delta: tb - ta, why: moveReasons(ea, eb, ca, cb) };
  }
  return null;
}
