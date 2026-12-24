import { localDate } from './tz';
import { ownHoliday } from './holidays';
/* Profil des Nutzers statt fester Werte im Code. Wird als Datensatz (kind "profile", key "main") synchronisiert.
   Fehlt das Profil (alte Daten), wird es aus den bisherigen Einstellungen abgeleitet.
   Im Code stehen keine Werte einer bestimmten Person: fehlende Schwellen werden aus dem Profil geschätzt
   (Alter, Bestzeiten, Können) und als „geschätzt“ markiert, bis ein Test oder eine Messung sie ersetzt. */

import type { Rule } from './constraints';

export type SportKey = 'swim' | 'bike' | 'run' | 'strength' | 'football';
export type Units = 'metric' | 'imperial';
export type Lang = 'de' | 'en';

export interface FixedEvent { id: string; dow: number; sport: SportKey; title: string; time?: string; minutes?: number; hard?: boolean }
export interface Routine { id: string; title: string; days: number[]; time: string }
export interface DayWindow { from: string; to: string }
export type ThresholdKey = 'lthrRun' | 'lthrBike' | 'maxHr' | 'thresholdPaceRunSec' | 'thresholdSpeedBikeKmh' | 'ftp' | 'cssSec';
export interface Thresholds {
  lthrRun: number; lthrBike: number; maxHr?: number | null;
  thresholdPaceRunSec: number; thresholdSpeedBikeKmh: number;
  ftp?: number | null; cssSec?: number | null;
  /** Brust: Sekunden pro 100 m (aus dem Schwimmtest, 200 m Brust auf Zeit) */
  breast100Sec?: number | null;
  /** Kraul: Ø Sekunden pro 25 m locker-zügig (Schwimmtest) */
  crawl25Sec?: number | null;
  /** aerobe Schwelle (Puls), Obergrenze für lockere Einheiten; [von, bis] */
  aetHr?: [number, number] | null;
  /** VO2max (ml/kg/min), z. B. von der Uhr */
  vo2max?: number | null;
  /** Werte, die nur aus dem Profil geschätzt sind (kein Test, keine Messung) */
  estimated?: ThresholdKey[];
  /** Herkunft der Schwellen (z. B. „Lauftest 24.10.“) */
  source?: string;
  /** zuletzt aus einem Trend der Uhrdaten aktualisiert (Datum) */
  trendAt?: string | null;
  /** Schwellen-Geschwindigkeit flach je Rad (km/h), aus Test, Trend oder von Hand (Auftrag 12); fehlende werden abgeleitet */
  bikeSpeeds?: Partial<Record<'road' | 'gravel' | 'indoor', number | null>> | null;
}
/** Aufbau: so viele Wochen steigern, dann eine Erholungswoche; Steigerung pro Woche in Prozent */
export interface Progression { buildWeeks: number; incPct: number }
/** Kraft nach Körperbereich an festen Tagen (0=So … 6=Sa) */
export interface StrengthPlan { lower: number[]; upper: number[]; core?: number[] }
/** Morgens vor Schule/Arbeit: an diesen Tagen nur kurze Einheiten am Morgen (ohne Schwimmbad), längere am Nachmittag */
export interface MorningSlot { days: number[]; maxMin: number; noPool: boolean; /** z. B. „vor der Schule“ */ label?: string }
/** Fester Wochenaufbau (Auftrag 8): an diesen Tagen diese Einheiten. role: long = lange Einheit, key = ab keyFrom Schlüsseleinheit
    (Sweet Spot), easy = locker, swim = Kraul-Technik + Brust-Ausdauer, lower/upper = Kraft, brick = Koppellauf nach der langen Ausfahrt. */
export interface PatternSlot { dow: number; sport: 'swim' | 'bike' | 'run' | 'strength'; role: 'long' | 'key' | 'easy' | 'swim' | 'lower' | 'upper' | 'brick' | 'full';
  /** Minuten von … bis */ min?: [number, number]; /** erst ab diesem Datum */ from?: string; /** Schlüsseleinheit ab */ keyFrom?: string; /** Steigerungsläufe ab */ stridesFrom?: string;
  /** Auftrag 19: ausdrücklicher Wunsch der Person (bleibt so; nur kontrolliert, nie drei harte Tage hintereinander) */ pin?: boolean;
  /** jede n-te Woche (im Block) frei: der Tag wird Ruhetag, die Qualität wandert an qualityTo (Wochentag) */ restEvery?: number; qualityTo?: number;
  /** Lauf unter der Woche: ab diesem Datum Qualität (Schwelle bzw. Wettkampftempo) */ qualityFrom?: string;
  /** langer Lauf: Tempo-Teil ab diesem Datum, jede n-te Woche */ tempoFrom?: string; tempoEvery?: number;
  /** nur jede n-te Woche (z. B. Koppellauf jede 3. Woche) */ every?: number;
  /** morgens (z. B. vor der Schule, auf der Rolle) */ am?: boolean }
/** Vorgabe für eine Woche (Montag): eigenes Training ohne Teamsport in Stunden, lange Einheiten und Schwimmen in Minuten */
export interface WeekTarget { start: string; hours: number; longRun?: [number, number]; longBike?: [number, number]; swim?: [number, number];
  recovery?: boolean; /** Wiedereinstieg (zählt nicht als Bezug für die Steigerung) */ entry?: boolean; tests?: ('run' | 'swim' | 'bike')[] }
export interface WeekPattern { slots: PatternSlot[]; targets?: WeekTarget[];
  /** langer Lauf: höchstens so lang und höchstens so viel länger pro Woche */ longRunMax?: number; longRunStep?: number;
  /** Tests nach der letzten Vorgabe alle so viele Wochen (in der Erholungswoche) */ testEveryWeeks?: number;
  /** Sweet-Spot-Leiter [Wiederholungen, Minuten] */ ssLadder?: [number, number][];
  /** Auftrag 19: eigenes Training je Phase in Stunden [von, bis] (gilt, wo keine Wochenvorgabe steht, auch für spätere Blöcke) */
  hoursByPhase?: Partial<Record<'base' | 'build' | 'specific', [number, number]>>;
  /** Auftrag 19: Ruhetage in Erholungswochen (Wochentage, 0 = So) */ recoveryRest?: number[];
  /** Auftrag 19: Datum des letzten Tests (Bezug für testEveryWeeks, wenn keine Wochenvorgabe Tests nennt) */ lastTest?: string }
/** Zeit pro Wochentag: 0 kein Training, 1 kurz (bis 45 min), 2 mittel (bis 90 min), 3 lang (mehr als 90 min) */
export type DayLoad = 0 | 1 | 2 | 3;
export const DAYLOAD_MIN: Record<DayLoad, number> = { 0: 0, 1: 45, 2: 90, 3: 180 };
/** Auftrag 44: wiederkehrender Zeitraum ohne Jahr (MM-TT), gilt jedes Jahr; darf über den Jahreswechsel gehen (z. B. 12-15 bis 01-31) */
export interface DayRange { from: string; to: string; label?: string }
export interface TeamSport {
  name: string;
  trainingDays: number[]; trainingMinutes: number;
  gameDays: number[]; gameMinutes: number;
  /** alt (bis Auftrag 43): Saison als fester Zeitraum mit Jahr. Wird beim Lesen in season übernommen (shared/teamseason.ts) */
  seasonFrom?: string | null; seasonTo?: string | null;
  /** Auftrag 44: Saison als wiederkehrende Zeiträume (leer = ganzjährig) */
  season?: DayRange[] | null;
  /** Auftrag 44: Pausen, jedes Jahr gültig (z. B. Winterpause 12-15 bis 01-31) */
  breaks?: DayRange[] | null;
  /** Auftrag 44: Teamsport endet am … (danach keine Termine mehr) */
  endsAt?: string | null;
  /** Auftrag 44: Termine auch an Feiertagen (sonst an Feiertagen, Heiligabend und Silvester frei) */
  onHolidays?: boolean;
  /** Auftrag 44: fester Gruppentermin einer Ausdauer-Sportart (z. B. Lauftreff = run); ohne Angabe Teamsport */
  sport?: 'football' | 'run' | 'bike' | 'swim' | 'strength';
  /** Auftrag 44: Jahr, in dem schon nach einer Winter- bzw. Sommerpause gefragt wurde */
  askedBreak?: Record<string, number> | null;
}
/** Auftrag 44: grober Ort (freiwillig) für Feiertage und Wetter. lat/lon auf 0,1° gerundet (etwa 10 km) */
export interface Region { country?: 'DE' | 'AT' | 'CH' | '' | null; state?: string | null; place?: string | null; lat?: number | null; lon?: number | null }
/** Auftrag 44: Kraft: Ort/Ausrüstung und Erfahrung */
export interface StrengthSetup { place?: 'gym' | 'home' | 'none' | null; exp?: 'new' | 'some' | 'experienced' | null }
/** Auftrag 44: Gesundheits-Check nach PAR-Q (true = ja) */
export type HealthKey = 'heart' | 'chest' | 'dizzy' | 'bp' | 'meds' | 'joints' | 'pregnant';
export type TrainTime = '' | 'morning' | 'noon' | 'evening';
export interface Skills {
  /** Kraul: ja / ein bisschen / nein */
  swimCrawl?: 'yes' | 'some' | 'no' | null;
  /** so viele Meter Kraul am Stück */
  swimCrawlM?: number | null;
  /** so viele Meter Kraul mit Pull Buoy am Stück */
  swimPullM?: number | null;
  /** Automatisch aus Ergebnissen abgeleitete Werte; eigene Angaben bleiben getrennt erhalten. */
  swimEvidence?: {
    crawl?: { value: number | null; baseline: number | null; manual?: boolean };
    pull?: { value: number | null; baseline: number | null; manual?: boolean };
    mode?: { value: 'some' | 'yes' | 'no' | null; baseline: 'some' | 'yes' | 'no' | null; manual?: boolean };
  } | null;
  swimBreast?: boolean;
  /** Auftrag 17: tatsächliche Meter pro Minute mit Pausen aus den eigenen Schwimmeinheiten (automatisch, für realistische Meter) */
  swimMPerMin?: number | null;
  /** Auftrag 20: eigenes Schwimm-Tempo ohne Pausen (s/100 m, Median der letzten 6 Wochen), solange es keine CSS gibt */
  swimPace100?: number | null;
  /** Auftrag 21: eigenes Tempo je Lage ohne Pausen (s/100 m) aus den tatsächlich geschwommenen Werten */
  swimPaceCrawl?: number | null; swimPaceBreast?: number | null; /** Auftrag 47: mit Pull Buoy, auf Zone 2 umgerechnet */ swimPacePull?: number | null;
  /** so lange am Stück locker laufen (min) */
  runContinuousMin?: number | null;
  /** längste Radfahrt in letzter Zeit (min) */
  bikeLongestMin?: number | null;
  /** Beckenlänge (Auftrag 11): 25 m, 50 m oder beides */
  poolM?: 25 | 50 | 'both' | null;
  /** schwimmt auch im Freiwasser, Saison von … bis (Monat 1-12) */
  openWater?: boolean | null; openWaterFrom?: number | null; openWaterTo?: number | null;
  /** Schwimm-Hilfsmittel (Auftrag 14): board Kickbrett, buoy Pull Buoy, fins Flossen, paddles, snorkel Frontschnorchel. Fehlt die Angabe: keine */
  swimGear?: SwimGear[] | null;
}
export type SwimGear = 'board' | 'buoy' | 'fins' | 'paddles' | 'snorkel';
/** Bestzeiten in Sekunden */
export interface Bests { run5k?: number | null; run10k?: number | null; runHalf?: number | null; runMarathon?: number | null; swim400?: number | null }
export const BIKE_TYPES = ['road', 'gravel', 'mtb', 'tt', 'trekking', 'ebike', 'trainer', 'spin'] as const;

export type WattMode = 'exact' | 'rough' | 'none';
export interface PowerEntry { mode: WattMode; from: string; auto?: boolean }
export interface Profile {
  name: string;
  /** Auftrag 25: Profilbild (kleines JPEG als data-URL) und freiwillige E-Mail; gehen nie an eine KI (server/src/ai.ts aiSafeCtx) */
  photo?: string;
  email?: string;
  birthYear: number | null;
  sex?: 'f' | 'm' | 'd' | null;
  heightCm: number | null;
  weightKg: number | null;
  pal: number;
  sports: SportKey[];
  teamSportName: string;
  thresholds: Thresholds;
  weeklyHours: number;
  /** Wochenlimit gilt inklusive Teamsport (sonst nur eigenes Training) */
  budgetInclTeam?: boolean;
  maxDayHours: number;
  /** alte Form: verfügbare Zeitfenster je Wochentag 0=So … 6=Sa (neu: dayLoad) */
  availability: Record<number, DayWindow[]>;
  /** Zeit je Wochentag (0=So … 6=Sa) */
  dayLoad: Record<number, DayLoad>;
  /** Auftrag 44: übliche Trainingszeit (vorher „Mitteilungen eher …“). Gelernte Zeiten aus Aufzeichnungen haben Vorrang. */
  timeOfDay: TrainTime;
  /** Auftrag 46: wann „Wann trainierst du meistens?“ ausdrücklich beantwortet wurde (ohne Datum: alte Antwort, zählt nicht) und einmalige Nachfragen */
  timeOfDayAt?: string | null; timeAsked?: { slot?: boolean; morning?: boolean };
  /** Auftrag 44: übliche Trainingszeit je Wochentag (0=So … 6=Sa), optional; sonst timeOfDay */
  trainTimes?: Partial<Record<number, TrainTime>> | null;
  /** gewünschte Häufigkeit pro Woche je Sportart [mindestens, höchstens] */
  freq: Partial<Record<SportKey, [number, number]>>;
  teamSport: TeamSport | null;
  /** Auftrag 44: weitere Teamsportarten bzw. feste Gruppentermine, jeweils mit eigener Saison und Pausen */
  moreTeams?: TeamSport[] | null;
  /** Auftrag 44: grober Ort für Feiertage und Wetter (freiwillig) */
  region?: Region | null;
  /** Auftrag 44: eigene Zeit an Feiertagen: off = frei, normal = wie immer, more = mehr Zeit (wie ein langer Tag) */
  holidayMode?: 'off' | 'normal' | 'more';
  /** Auftrag 44: Kraft-Ort und -Erfahrung */
  strengthSetup?: StrengthSetup | null;
  /** Auftrag 44: Gesundheits-Check (PAR-Q). Ein Ja → medicalCaution */
  health?: Partial<Record<HealthKey, boolean>> | null;
  /** Auftrag 42: Ernährungsziel. perform = genug für Training (Standard), maintain = Gewicht halten, lose = langsam abnehmen (nur ab 18), gain = Muskelaufbau */
  nutritionGoal?: 'perform' | 'maintain' | 'lose' | 'gain' | null;
  skills: Skills;
  bikes: string[];
  powerMeter: boolean;
  /** Auftrag 20: Rolle: smart = Smart-Trainer mit Watt, basic = einfache Rolle ohne Watt (Watt und Geschwindigkeit sind dann nur geschätzt) */
  trainerType?: 'smart' | 'basic' | null;
  /** Auftrag 51: Watt-Messung je Radart (road = Rennrad/Zeitfahrrad, gravel = Gravel/MTB/andere Räder, indoor = Rolle):
   *  exact = genau (Wattmesser/Smart-Trainer), rough = ungenau (geschätzt), none = keine Watt. Verlauf, älteste zuerst; jeder Eintrag gilt ab
   *  „from“ (YYYY-MM-DD, leer = schon immer). auto = beim ersten Umstellen aus powerMeter/trainerType übernommener Stand davor.
   *  Ersetzt powerMeter/trainerType (werden nur noch für ältere App-Stände mitgeschrieben). Lesen nur über wattSetting (scores.ts). */
  power?: Partial<Record<'road' | 'gravel' | 'indoor', PowerEntry[]>> | null;
  bests: Bests;
  /** freie Berücksichtigungen (eine pro Eintrag): Verletzungen, Vorlieben, Ausrüstung, Schwimmbad-Zeiten … */
  notes: string[];
  /** Regeln aus Wochenraster, Freitext und Chat (Auftrag 5): harte und weiche Einschränkungen */
  rules?: Rule[];
  fixed: FixedEvent[];
  routines: Routine[];
  units: Units;
  lang: Lang;
  /** Gesundheit: ärztliche Freigabe nötig (Herz, Asthma …) → vorsichtiger Plan */
  medicalCaution: boolean;
  injuries: string;
  vegetarian?: boolean;
  trackCalories?: boolean;
  planStyle: 'strict' | 'flexible';
  likesIntensity: 'intensity' | 'volume' | 'balanced';
  /** Ausdauersport-Erfahrung in Jahren */
  experienceYears: number | null;
  /** eigener Aufbau-Rhythmus (sonst: Erwachsene 3+1 mit +10 %, Jugendliche 2+1 mit +8 %) */
  progression?: Progression | null;
  strengthPlan?: StrengthPlan | null;
  /** fester Wochenaufbau mit Wochenvorgaben (statt freier Verteilung) */
  weekPattern?: WeekPattern | null;
  morning?: MorningSlot | null;
  /** langfristiges Lauf-Ziel für die Effizienz, z. B. 4:30/km bei Puls 120 */
  runGoal?: { paceSec: number; hr: number } | null;
  /** Uhr, Ring und Datenwege (nur zur Info für Plan und Coach) */
  devices?: string[];
  /** kurze Sätze für Plan und Coach (Schwächen, Schwerpunkte, Ausblick) */
  focus?: string[];
  /** Auftrag 52: beantwortete Rückfragen zu Widersprüchen in den eigenen Angaben (Frage → Stand bei der Antwort) */
  doubtsOk?: Record<string, string>;
  /** Auftrag 53: Frage zu wiederholt Ausgelassenem beantwortet (Kennung → Datum der Antwort); erst nach 3 neuen Auslassungen wieder */
  skipAsked?: Record<string, string>;
  /** Auftrag 57 (Punkt 4): Ersatz in Pausen des Teams (frei gewordener Tag, Teil der Belastung); 'off' = ausdrücklich nicht gewünscht */
  pauseFill?: 'on' | 'off' | null;
  /** Tests, deren Werte schon in die Schwellen übernommen wurden (Einheiten-IDs) */
  appliedTests?: string[];
  /** Auftrag 49: Werte vor der Übernahme eines Tests (Ergebnis-Karte, Rückgängig) */ testLog?: any[];
  /** Antworten aus dem Onboarding (frei) */
  answers?: Record<string, any>;
  /** Auftrag 19: Gelände in der Nähe (für Hügel- und Bahn-Einheiten; ohne Angabe gibt es Ersatz wie Laufband oder Rolle) */
  terrain?: { hills?: boolean | null; track?: boolean | null } | null;
  /** Auftrag 19: lockeres Rad am Spieltag morgens (30-40 min, Zone 1-2) erlaubt; zählt nicht als hart */
  gameDayBike?: boolean;
  /** Auftrag 43: Wechseljahre (freiwillig, wie Zyklus): Plan wie ab 50 (mehr Kraft, mehr Erholung), Hinweise */
  menopause?: boolean;
  /** Auftrag 43: gewählte Test-Art je Sportart (dieselbe jedes Mal, damit die Werte vergleichbar sind) */
  testVariants?: { run?: '30min' | '5k'; bike?: '20min' | '2x8' | 'ramp'; swim?: '400-200' | 't30' } | null;
  updatedAt?: number;
}

export function defaultProfile(): Profile {
  return {
    name: '', birthYear: null, sex: null, heightCm: null, weightKg: null, pal: 1.4,
    sports: ['run'], teamSportName: '',
    thresholds: { lthrRun: 0, lthrBike: 0, thresholdPaceRunSec: 0, thresholdSpeedBikeKmh: 0, maxHr: null, ftp: null, cssSec: null, estimated: [] },
    weeklyHours: 5, maxDayHours: 2.5,
    availability: {}, dayLoad: {}, timeOfDay: '', freq: {}, teamSport: null, skills: {}, bikes: [], powerMeter: false, bests: {}, notes: [],
    fixed: [], routines: [],
    units: 'metric', lang: 'de',
    medicalCaution: false, injuries: '', planStyle: 'flexible', likesIntensity: 'balanced', experienceYears: null
  };
}

export function ageOf(p: Pick<Profile, 'birthYear'>, today: string): number | null {
  return p.birthYear ? +today.slice(0, 4) - p.birthYear : null;
}
/* Auftrag 21: gleitendes Alter (nur Geburtsjahr bekannt: Mitte des Jahres angenommen). Für stetige Rechnungen wie den Altersausgleich der
   Scores, die sonst am 1. Januar für alle sprangen. */
export function ageExact(p: Pick<Profile, 'birthYear'>, today: string): number | null {
  return p.birthYear ? (Date.parse(today + 'T12:00:00Z') - Date.parse(p.birthYear + '-07-01T12:00:00Z')) / (365.25 * 86400000) : null;
}
export function isMinor(p: Pick<Profile, 'birthYear'>, today: string): boolean {
  const a = ageOf(p, today);
  return a != null && a < 18;
}

/* ---------- Schätzungen aus dem Profil ---------- */
/* Riegel: Zeit über eine andere Distanz. Daraus die Pace, die man etwa 60 min halten kann (≈ Schwellen-Pace). */
export function thresholdPaceFromBest(km: number, sec: number): number {
  const d60 = km * Math.pow(3600 / sec, 1 / 1.06);
  return Math.round(3600 / d60);
}
const BEST_KM: [keyof Bests, number][] = [['run10k', 10], ['runHalf', 21.0975], ['run5k', 5], ['runMarathon', 42.195]];

/* Geschätzte Schwellen. Jeder Wert sagt, woher er kommt. */
export function estimateThresholds(p: Partial<Profile>, today: string): { values: Required<Omit<Thresholds, 'estimated' | 'ftp' | 'cssSec' | 'aetHr' | 'vo2max' | 'source' | 'breast100Sec' | 'crawl25Sec' | 'trendAt' | 'bikeSpeeds'>> & { ftp: number | null; cssSec: number | null }; basis: Partial<Record<ThresholdKey, string>> } {
  const age = (p.birthYear ? +today.slice(0, 4) - p.birthYear : null);
  const basis: Partial<Record<ThresholdKey, string>> = {};
  const maxHr = Math.round(208 - 0.7 * (age ?? 35));
  basis.maxHr = age != null ? `aus deinem Alter, ${age} J.` : 'allgemeiner Wert (Alter fehlt)';
  const lthrRun = Math.round(maxHr * 0.89), lthrBike = Math.round(maxHr * 0.86);
  basis.lthrRun = 'etwa 89 % des Maximalpulses'; basis.lthrBike = 'etwa 86 % des Maximalpulses';
  // Laufen: aus einer Bestzeit, sonst aus Können und Erfahrung
  let pace: number | null = null;
  const bests = p.bests || {};
  for (const [k, km] of BEST_KM) { const s = bests[k]; if (s && s > 0) { pace = thresholdPaceFromBest(km, s); basis.thresholdPaceRunSec = `aus deiner Bestzeit (${k === 'run10k' ? '10 km' : k === 'runHalf' ? 'Halbmarathon' : k === 'run5k' ? '5 km' : 'Marathon'})`; break; } }
  const sk = p.skills || {};
  const exp = p.experienceYears ?? null;
  if (pace == null) {
    const cont = sk.runContinuousMin ?? null;
    pace = cont != null && cont < 30 ? 450 : exp != null && exp < 1 ? 410 : exp != null && exp >= 3 ? 330 : 370;
    if (age != null && age >= 50) pace += 25;
    if (p.sex === 'f') pace += 20;
    basis.thresholdPaceRunSec = 'grob aus Erfahrung und Alter';
  }
  // Rad
  const bikeLong = sk.bikeLongestMin ?? null;
  let speed = exp != null && exp >= 3 ? 28 : bikeLong != null && bikeLong < 60 ? 22 : 25;
  if (age != null && age >= 50) speed -= 1;
  basis.thresholdSpeedBikeKmh = 'grob aus Erfahrung';
  // Schwimmen: CSS nur, wenn gekrault wird
  let css: number | null = null;
  if (bests.swim400) { css = Math.round(bests.swim400 / 4 + 5); basis.cssSec = 'aus deiner 400-m-Zeit'; }
  else if (sk.swimCrawl === 'yes') { css = exp != null && exp >= 3 ? 125 : 150; basis.cssSec = 'grob aus deinem Können'; }
  else if (sk.swimCrawl === 'some') { css = 170; basis.cssSec = 'grob aus deinem Können'; }
  return { values: { maxHr, lthrRun, lthrBike, thresholdPaceRunSec: pace, thresholdSpeedBikeKmh: speed, ftp: null, cssSec: css }, basis };
}

/* Fehlende Schwellen auffüllen und markieren. Gemessene oder eingetragene Werte bleiben unverändert. */
export function withEstimates(p: Profile, today: string): Profile {
  const th: Thresholds = { ...p.thresholds };
  const est = new Set<ThresholdKey>(th.estimated || []);
  const e = estimateThresholds(p, today).values;
  /* Auftrag 46: Ein aus den Uhrdaten (Trend) übernommener Wert ist nicht mehr geschätzt. Vorher blieb er in „estimated“ und wurde beim nächsten
     Laden mit der groben Schätzung überschrieben (Nutzer 1: CSS 2:39 → wieder 2:50). Steht die Schätzung schon wieder drin, gilt sie als
     Schätzung und der Trend darf neu rechnen. */
  const origin: any = (th as any).origin;
  if (origin) for (const k of [...est]) {
    if (!origin[k] || !/^Trend/.test(String(origin[k].src || ''))) continue;
    if ((th as any)[k] && (th as any)[k] !== (e as any)[k]) est.delete(k);
    else { const { [k]: _weg, ...rest } = (th as any).origin; void _weg; (th as any).origin = rest; th.trendAt = null; }
  }
  const fill = (k: ThresholdKey, v: number | null) => {
    const cur = (th as any)[k];
    if (cur == null || cur === 0 || est.has(k)) { (th as any)[k] = v; if (v != null) est.add(k); else est.delete(k); }
  };
  fill('lthrRun', e.lthrRun); fill('lthrBike', e.lthrBike); fill('thresholdPaceRunSec', e.thresholdPaceRunSec); fill('thresholdSpeedBikeKmh', e.thresholdSpeedBikeKmh);
  if (th.cssSec == null || est.has('cssSec')) fill('cssSec', e.cssSec);
  if (!th.maxHr || est.has('maxHr')) fill('maxHr', e.maxHr);
  th.estimated = [...est];
  return { ...p, thresholds: th };
}
export function isEstimated(p: Profile, k: ThresholdKey): boolean { return !!(p.thresholds.estimated || []).includes(k); }
/* Wert von Hand oder aus einem Test gesetzt: nicht mehr geschätzt */
export function setThreshold(p: Profile, k: ThresholdKey, v: number | null, origin?: { src: string; at: string }): Profile {
  const th: any = { ...p.thresholds, [k]: v };
  // Auftrag 35: Herkunft und Datum je Wert (Zonen-Seite)
  if (origin) th.origin = { ...((p.thresholds as any).origin || {}), [k]: origin };
  th.estimated = (p.thresholds.estimated || []).filter(x => x !== k);
  return { ...p, thresholds: th };
}

/* Schwimm-Schwelle für Planung und Bewertung (Auftrag 14, seit Auftrag 46 hier): geschätzte CSS nur ab 400 m Kraul am Stück; sonst rechnet die App
   Kraul aus dem eigenen Tempo bzw. etwa wie Brust, damit Meter und Zeit für alle zusammenpassen, die erst kurze Strecken kraulen. */
export function cssFor(p: Profile): number | null {
  const th = p.thresholds; const v = typeof th.cssSec === 'number' && th.cssSec > 0 ? th.cssSec : null;
  if (!v) return null;
  const est = (th.estimated || []).includes('cssSec');
  return est && ((p.skills || {}).swimCrawlM || 0) < 400 ? null : v;
}
/** Auftrag 46: eine Quelle für Schwimm-Ziele (Plan, Anleitung, Ablauf, Bewertung): CSS, Kraul- und Brust-Tempo der Person */
export function swimBase(p: Profile, today: string): { css: number | null; breast100: number; crawl100: number | null; pull100?: number } {
  const th = p.thresholds; const sk: any = p.skills || {}; const age = ageOf(p, today) ?? 35;
  const pos = (v: any): number | null => (typeof v === 'number' && v > 0 ? v : null);
  const css = cssFor(p);
  return { css, ...(pos(sk.swimPacePull) ? { pull100: pos(sk.swimPacePull)! } : {}), breast100: pos(th.breast100Sec) || pos(sk.swimPaceBreast) || (pos(sk.swimPace100) ? Math.max(120, Math.round(pos(sk.swimPace100)! + 5)) : 165 + (age >= 50 ? 15 : 0) + (p.sex === 'f' ? 5 : 0)),
    // ohne CSS: Kraul-Tempo aus dem Kraul-Check (25 m auf Zeit, auf 100 m hochgerechnet mit Wenden und Ermüdung),
    // Auftrag 20: sonst das eigene gemessene Tempo (Uhr oder eingetragen), damit Meter und Zeit realistisch sind
    crawl100: css ? null : pos(th.crawl25Sec) ? Math.round(pos(th.crawl25Sec)! * 4 * 1.1) : pos(sk.swimPaceCrawl) ? Math.round(pos(sk.swimPaceCrawl)!) : pos(sk.swimPace100) ? Math.round(pos(sk.swimPace100)!) : null };
}

/* Aus alten Einstellungen (STATE.settings, nutritionProfile) ein Profil bauen. Werte kommen aus den eigenen Daten, nicht aus dem Code. */
export function profileFromLegacy(state: any, today: string): Profile {
  const p = defaultProfile();
  const s = (state && state.settings) || {};
  const np = (state && state.nutritionProfile) || {};
  if (np.age) p.birthYear = +today.slice(0, 4) - np.age;
  if (np.heightCm) p.heightCm = np.heightCm;
  if (np.weightKg) p.weightKg = np.weightKg;
  if (np.pal) p.pal = np.pal;
  for (const k of ['lthrRun', 'lthrBike', 'thresholdPaceRunSec', 'thresholdSpeedBikeKmh'] as const) if (s[k]) (p.thresholds as any)[k] = s[k];
  // Sportarten aus dem eigenen Plan erkennen
  const seen = new Set<string>();
  ((state && state.planWeeks) || []).forEach((w: any) => (w.days || []).forEach((d: any) => (d.sessions || []).forEach((x: any) => { if (x && x.sport && x.sport !== 'rest') seen.add(x.sport); })));
  if (seen.size) p.sports = (['swim', 'bike', 'run', 'strength', 'football'] as SportKey[]).filter(k => seen.has(k));
  if (seen.has('football')) {
    p.teamSportName = 'Fußball';
    // Termine aus dem bisherigen Plan übernehmen (Training/Spiel je Wochentag), damit sie beim Neuplanen nicht verschwinden
    const tr = new Map<number, number>(), gm = new Map<number, number>();
    ((state && state.planWeeks) || []).forEach((w: any) => (w.days || []).forEach((d: any) => (d.sessions || []).forEach((x: any) => {
      if (!x || x.sport !== 'football') return; const dow = new Date(d.date + 'T12:00:00Z').getUTCDay();
      const m = /spiel|match/i.test(x.title || '') ? gm : tr; m.set(dow, (m.get(dow) || 0) + 1);
    })));
    const often = (m: Map<number, number>) => [...m.entries()].filter(([, n]) => n >= 2).map(([d]) => d).sort();
    if (tr.size || gm.size) p.teamSport = { name: 'Fußball', trainingDays: often(tr), trainingMinutes: 90, gameDays: often(gm), gameMinutes: 90, seasonFrom: null, seasonTo: null };
  }
  return withEstimates(p, today);
}

export function mergeProfile(stored: any, fallback: Profile, today?: string): Profile {
  if (!stored || typeof stored !== 'object') return fallback;
  const d = defaultProfile();
  const p: Profile = { ...d, ...stored };
  p.thresholds = { ...d.thresholds, ...(stored.thresholds || {}) };
  p.availability = stored.availability || {};
  p.dayLoad = stored.dayLoad || {};
  p.freq = stored.freq || {};
  p.skills = stored.skills || {};
  p.bests = stored.bests || {};
  p.bikes = Array.isArray(stored.bikes) ? stored.bikes : [];
  p.notes = Array.isArray(stored.notes) ? stored.notes : (typeof stored.notes === 'string' && stored.notes ? [stored.notes] : []);
  p.fixed = Array.isArray(stored.fixed) ? stored.fixed : [];
  p.rules = Array.isArray(stored.rules) ? stored.rules.filter((r: any) => r && r.kind) : [];
  p.routines = Array.isArray(stored.routines) ? stored.routines : [];
  p.sports = Array.isArray(stored.sports) && stored.sports.length ? stored.sports : fallback.sports;
  return withEstimates(p, today || localDate());
}

/* Aufbau-Rhythmus: eigener Wunsch (höchstens +10 % pro Woche, 2-4 Aufbauwochen), sonst nach Alter und Vorsicht */
export function progressionOf(p: Profile, today: string, cautious = false): Progression {
  const own = p.progression;
  if (own && own.buildWeeks > 0) return { buildWeeks: Math.max(2, Math.min(4, Math.round(own.buildWeeks))), incPct: Math.max(3, Math.min(10, own.incPct || 10)) };
  return isMinor(p, today) || cautious ? { buildWeeks: 2, incPct: 8 } : { buildWeeks: 3, incPct: 10 };
}

/* Schlafbedarf nach Alter (Empfehlungen der Schlafmedizin): Jugendliche mehr, weil sie noch wachsen. */
export function sleepNeed(p: Pick<Profile, 'birthYear'>, today: string): [number, number] {
  const a = ageOf(p, today);
  if (a == null) return [7.5, 9];
  if (a < 13) return [9, 11];
  // Auftrag 18: Jugendliche etwa 8-10 h, Erwachsene 7-9 h
  if (a < 18) return [8, 10];
  return [7, 9];
}
/* Maximalpuls: gemessen, sonst aus dem Alter geschätzt */
export function estMaxHr(p: Profile, today: string): number {
  if (p.thresholds.maxHr) return p.thresholds.maxHr;
  return estimateThresholds(p, today).values.maxHr;
}
/* Puls-Schwellen ohne Profil (z. B. alte Datensätze): allgemeine Formel für ein mittleres Alter, keine Werte einer Person */
export const GENERIC_LTHR = { run: Math.round((208 - 0.7 * 35) * 0.89), bike: Math.round((208 - 0.7 * 35) * 0.86) };

/* Minuten pro Wochentag: neue Form (kurz/mittel/lang), alte Zeitfenster oder Standard */
export function dayCap(p: Profile, dow: number): number {
  const dl = p.dayLoad || {};
  if (Object.keys(dl).length) { const v = (dl as any)[dow] || 0; return v === 3 ? Math.max(120, (p.maxDayHours || 2.5) * 60) : DAYLOAD_MIN[v as 0 | 1 | 2 | 3] || 0; }
  const av = p.availability || {};
  if (Object.keys(av).length) return Math.min((av[dow] || []).reduce((a, w) => a + Math.max(0, toMin(w.to) - toMin(w.from)), 0), (p.maxDayHours || 2.5) * 60);
  return dow === 1 ? 0 : (dow === 0 || dow === 6 ? (p.maxDayHours || 2.5) * 60 : 75);
}
/* Auftrag 44: Minuten an einem Datum – wie dayCap, an Feiertagen nach Wunsch frei bzw. mit mehr Zeit (wie ein langer Tag) */
export function dayCapOn(p: Profile, date: string): number {
  const cap = dayCap(p, new Date(date + 'T12:00:00Z').getUTCDay());
  if (!p.holidayMode || p.holidayMode === 'normal' || !ownHoliday(date, p.region)) return cap;
  return p.holidayMode === 'off' ? 0 : Math.max(cap, (p.maxDayHours || 2.5) * 60);
}
export function toMin(hhmm: string) { const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm || ''); return m ? +m[1] * 60 + +m[2] : 0; }
