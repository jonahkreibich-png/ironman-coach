/* Auftrag 18, Punkt 2 und 5: Trainingswissen als feste Regeln für jeden Plan (Prüfen und Korrigieren).
   Der Generator ruft repairTrainingRules auf, bevor die Person einen neuen oder geänderten Plan sieht; checkTrainingRules prüft jeden
   Plan (Plan-Check, großer Test). Die Regeln mit Quelle und Begründung stehen in docs/TRAININGSREGELN.md (aus shared/trainingknowledge.ts).
   Feste Termine (Teamsport, Spiel, Wettkampf), Erledigtes, Lernstufen und Tage vor „from“ werden nie verändert. */
import type { Profile } from './profile';
import { ageOf, dayCapOn } from './profile';
import type { Goal, GoalType } from './goals';
import { GOALS } from './goals';
import * as W from './workouts';
import * as K from './keysessions';
import { famOf, workOfSpec, FAM_STEPS, stepForWork } from './familystand';
import { isHardSession, isGameOrRace, levelOf, ownHardBudget, easyOf, hardMinutes, qualityFor } from './intensity';
import { capsFor, easyAfterDays } from './periodize';
import { rulesOf, evaluate, dayLimit, allowedHard } from './constraints';
import { parseFor } from './ruleparse';
import { legsOf } from './goals';
import { markExcuse } from './planrules';
import { teamsOf, teamWeek as teamWeekOf, isTeamGame } from './teamseason';

export type TRuleId = 'restDay' | 'teenHours' | 'bigDayNext' | 'maxSports' | 'hardCount' | 'hardAdjacent' | 'hardBeforeEvent' | 'goalQuality' | 'afterRace' | 'raceWeek'
  | 'longCap' | 'longStep' | 'legsStrength' | 'strengthGameDay' | 'recoveryIntervals' | 'testLoad' | 'warmup' | 'raceSim' | 'minFreq' | 'longRunTempo' | 'recoveryDepth' | 'testAfterRace' | 'longShare' | 'yearVolume' | 'famStep' | 'thrShare';
export const TRULE_LABEL: Record<TRuleId, string> = {
  restDay: 'Ruhetage (mind. 1, unter 18/Einsteiger 2)', teenHours: 'Jugendliche: Wochenstunden ≤ Alter', bigDayNext: 'Nach langem Tag kein langer/harter Lauf',
  maxSports: 'Höchstens 2 Sportarten pro Tag', hardCount: 'Harte Einheiten pro Woche', hardAdjacent: 'Keine harten Tage hintereinander', hardBeforeEvent: 'Nichts Hartes vor Spiel/Wettkampf',
  goalQuality: 'Lauf-Qualität vor dem Laufziel', afterRace: 'Locker nach dem Wettkampf', raceWeek: 'Wettkampfwoche (keine Kraft, nichts Hartes)', longCap: 'Lange Einheit passend zum Ziel',
  longStep: 'Lange Einheit höchstens +10 min/Woche', legsStrength: 'Kraft Beine nicht vor/an Spiel, Wettkampf, langem Lauf', strengthGameDay: 'Kraft am Spieltag kurz (≤ 30 min)',
  recoveryIntervals: 'Erholungswoche ohne Intervalle (Tests erlaubt)', testLoad: 'Tests nicht neben Spiel/Wettkampf', warmup: 'Harte Einheit mit Ein- und Auslaufen', raceSim: 'Dreifach-Tag nur als Wettkampf-Simulation',
  minFreq: 'Mindest-Häufigkeit je Sportart (Laufziel ab 10 km 3×, wenig Zeit 2×; Triathlon je 2×)', longRunTempo: 'Tempo im langen Lauf nur jede 2. Woche, nie mit hartem Lauf', recoveryDepth: 'Erholungswoche etwa 60–70 % der Aufbauwoche',
  testAfterRace: 'Kein Test in den 2 Wochen nach einem Wettkampf; ein A/B-Wettkampf zählt als Test seiner Sportarten',
  longShare: 'Langer Lauf höchstens 40 % des Wochen-Laufumfangs (ab 3 Läufen)',
  famStep: 'Schlüsseleinheit je Form höchstens eine Stufe pro Einheit (etwa +10–25 % Zeit im Zielbereich)', thrShare: 'Schwelle Laufen höchstens etwa 10 % des Wochen-Laufumfangs (mind. 20, höchstens 30 min)',
  yearVolume: 'Jahresumfang höchstens etwa +10 % (Stunden pro Woche gegen das Vorjahr)'
};
/* Auftrag 52 (Nachtrag 1): Anteil des langen Laufs am Wochen-Laufumfang (Pfitzinger/Daniels: 25-30 %, bei wenigen Läufen bis 35-40 %) */
export const LONG_SHARE = 0.4;
export function longShareOf(w: any): { long: any; day: any; total: number; share: number } | null {
  const runs = (w.days || []).flatMap((d: any) => live(d).filter((s: any) => s.sport === 'run' && !s.race && !isBrick(s)).map((s: any) => ({ d, s })));
  // gilt nur, wenn: Ziel des Zyklus ist ein Lauf, mindestens 3 Läufe und mindestens 150 min Laufen in der Woche
  if (runs.length < 3 || !/^run_/.test(w.cycleGoalType || '')) return null;
  const total = runs.reduce((a: number, x: any) => a + minOf(x.s), 0);
  if (total < 150) return null;
  const lr = runs.filter((x: any) => isLongS(x.s)).sort((a: any, b: any) => minOf(b.s) - minOf(a.s))[0];
  return lr && total > 0 ? { long: lr.s, day: lr.d, total, share: minOf(lr.s) / total } : null;
}
/* Auftrag 53 (Vorschlag AM): eigene Stunden pro Woche im Plan (ab from, höchstens 52 Wochen, ohne Teamsport, feste Termine und
   Wettkämpfe) gegen den Wochenschnitt des Vorjahres. Erst ab 8 vollen Planwochen (kürzere Pläne sagen nichts über das Jahr). */
export const YEAR_INC = 0.1;
export function yearVolumeOf(weeks: any[], from: string | null, prevWeekHours: number | null): { plan: number; prev: number; inc: number; weeks: number } | null {
  if (prevWeekHours == null || !(prevWeekHours > 0)) return null;
  const ws = (weeks || []).filter((w: any) => !w.partial && (!from || w.startDate >= from)).slice(0, 52);
  if (ws.length < 8) return null;
  const own = (s: any) => s.sport !== 'football' && !s.race && !s.fixed && !(s.spec && /^(team|game|race)$/.test(s.spec.kind || ''));
  const min = ws.reduce((a: number, w: any) => a + (w.days || []).reduce((b: number, d: any) => b + live(d).filter(own).reduce((c: number, s: any) => c + ((s && s.plannedMinutes) || 0), 0), 0), 0);
  const plan = min / 60 / ws.length;
  return { plan, prev: prevWeekHours, inc: plan / prevWeekHours - 1, weeks: ws.length };
}
const fmtH = (h: number) => String(Math.round(h * 10) / 10).replace('.', ',');
/* Auftrag 39: Sportarten, für die ein Wettkampf als Test zählt (A/B; ein C-Wettkampf läuft „zügig, nicht am Limit“) */
export const raceTestSports = (r: { type: GoalType | null; priority: string }): string[] => (r.priority === 'C' || !r.type || !GOALS[r.type] ? [] : [...new Set(GOALS[r.type].legs.map(l => l.sport))]);
const RACE_TEST_DAYS = 14, RACE_TEST_COUNTS = 42;
const SPORT_DE: Record<string, string> = { run: 'Laufen', bike: 'Rad', swim: 'Schwimmen' };
export interface TIssue { rule: TRuleId; week?: number; date?: string; msg: string }
export interface TOpts {
  from?: string | null; today?: string;
  /** Ziele (Typ und Priorität der Wettkämpfe) */ goals?: Goal[];
  /** Hauptziel-Typ (Obergrenzen der langen Einheiten) */ goalType?: GoalType | null;
  /** Einheiten, die bleiben müssen (z. B. heute erledigt) */ keep?: (s: any) => boolean;
  /** darf die Einheit an diesem Tag liegen (Regeln der Person, Schwimmbad)? */ allowed?: (s: any, date: string) => boolean;
  /** Minuten an diesem Tag (0 = kein Training) */ dayCap?: (date: string) => number;
  /** Lauf-Qualität erlaubt (keine Beschwerden, Freigabe)? */ runQualityOk?: boolean;
  /** langer Lauf des letzten normalen Blocks vor dem Plan (Bezug für +10 min) */ prevLongRun?: number | null; prevLongBike?: number | null;
  /** Auftrag 53 (AM): eigene Trainingsstunden pro Woche im Vorjahr (Schnitt der letzten 52 Wochen, ohne Teamsport); ohne Wert keine Prüfung */ prevWeekHours?: number | null;
}

/* ---------- Grundbausteine ---------- */
const DAY = 86400000;
const addD = (d: string, n: number) => new Date(+new Date(d + 'T12:00:00Z') + n * DAY).toISOString().slice(0, 10);
const diffD = (a: string, b: string) => Math.round((+new Date(b + 'T12:00:00Z') - +new Date(a + 'T12:00:00Z')) / DAY);
const r5 = (x: number) => Math.max(5, Math.round(x / 5) * 5);
const DOW = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const DOW_LONG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const dowOf = (d: string) => new Date(d + 'T12:00:00Z').getUTCDay();
const fmt = (d: string) => `${DOW[dowOf(d)]} ${+d.slice(8)}.${+d.slice(5, 7)}.`;
export const live = (d: any): any[] => ((d && d.sessions) || []).filter((s: any) => s && s.sport !== 'rest' && !s.cancelled && !s.removed);
export const isBrick = (s: any) => !!s && /^(Koppellauf|Wechsel-Lauf)/.test(s.title || '');
// Auftrag 43: eine Erkennung für alle (shared/planrules.ts)
import { isTestS } from './planrules';
export { isTestS };
const isGame = (s: any) => !!s && isGameOrRace(s) && !s.race;
export const isLongS = (s: any) => !!s && !isBrick(s) && !s.race && s.sport !== 'strength' && s.sport !== 'football' && (!!s.long || (s.spec ? s.spec.kind === 'long' || s.spec.kind === 'longq' : /^Lang/.test(s.title || '')));
const fixedS = (s: any) => !!s && (!!s.fixed || !!s.race || !!s.frozen || s.sport === 'football' || !!s.locked);
/* Auftrag 19: ausdrücklicher Wunsch aus dem Wochenraster (z. B. Qualitätslauf Do vor dem Spiel, Sweet Spot Sa nach dem Spiel): bleibt so */
export const pinnedS = (s: any) => !!s && !!s.pinned;
const hardS = (s: any) => isHardSession(s) && !(s.spec && s.spec.kind === 'test' && /Kraul-Check/.test(s.title || ''));
const ownHard = (s: any) => hardS(s) && !fixedS(s) && !isTestS(s);
const legsS = (s: any) => !!s && s.sport === 'strength' && s.area !== 'upper' && s.area !== 'core';
const minOf = (s: any) => (s && s.plannedMinutes) || 0;
/* Auftrag 36: vom Coach gekürzte Woche (Umfang −x %, w.reduced): als Bezug zählt der ursprünglich geplante Umfang. Vorher fiel die Woche
   als Bezug ganz weg; dann galt eine viel ältere, kleinere Woche, und die Rückkehr zum Plan sah wie ein zu großer Sprung aus
   (Daten-Check nachts: „Lange Einheit höchstens +10 min/Woche“, „Erholungswoche zu niedrig/hoch“; die Pflege kürzte morgens wieder). */
/* nur bei Kürzungen (Coach „Umfang −x %“, Ampel/Tagesanpassung, Wochen-Vorschlag „leichter“), nicht bei Stufen- oder Formwechseln */
/* Auftrag 54 (P8): auch die Deckelung langer Einheiten nach dem echten Training (Auftrag 41, „-long-“) ist eine Kürzung. Vorher zählte der
   gekürzte Wert als Bezug, und die noch nicht angepasste Woche danach sah wie ein zu großer Sprung aus (Daten-Check nachts: longStep). */
/* Ebenso eine Umwandlung „von dir“ (Feld converted, z. B. „kürzer“): eine Entscheidung für diesen Tag, kein neuer Bezug für die Steigerung. */
export const CUT_ADJ = /-vol-|-long-|^daily-|^ana-week-|^pause-/;
export const cutAdj = (s: any) => !!s && (!!s.converted || (s._adj || []).some((id: string) => CUT_ADJ.test(String(id))));
const abRaceWeek = (w: any) => (w.days || []).some((d: any) => live(d).some((s: any) => s.race && (s.priority || 'A') !== 'C'));
const origMinOf = (s: any) => cutAdj(s) ? Math.max(minOf(s), (s && s._orig && Number(s._orig.plannedMinutes)) || 0) : minOf(s);
/* Bezug für Steigerung und Erholungswoche ist immer der Plan-Wert (vor Kürzungen durch Coach, Ampel oder Tagesanpassung), die geprüfte
   Woche selbst zählt mit den aktuellen Werten. Ein gekürzter langer Lauf bleibt als langer Lauf erkennbar (Titel vor der Änderung). */
const refMinOf = (_w: any) => origMinOf;
const longRef = (s: any) => isLongS(s) || (cutAdj(s) && !!s._orig && /^Lang/i.test(String(s._orig.title || '')));
/* geplante reduzierte Wochen (z. B. nach einem Wettkampf) bleiben wie bisher ohne Bezug; nur vom Coach gekürzte zählen (mit dem Plan-Wert) */
export const plannedReduced = (w: any) => !!(w && w.reduced && !w.reducedByCoach);
const refOfW = (w0: any, sp: string) => Math.max(0, ...(w0.days || []).flatMap((d: any) => live(d)).filter((s: any) => s.sport === sp && !s.race && !isTestS(s) && !isBrick(s)).map(refMinOf(w0)));
const dayMin = (d: any) => live(d).filter((s: any) => !s.race).reduce((a: number, s: any) => a + minOf(s), 0);
const sportsOf = (d: any) => new Set<string>(live(d).filter((s: any) => !s.race).map((s: any) => isBrick(s) ? 'run' : s.sport));
const hardDay = (d: any) => !!d && live(d).some(hardS);
const eventDay = (d: any) => !!d && live(d).some((s: any) => s.race || isGame(s));
const raceSimDay = (d: any) => { const l = live(d).filter((s: any) => !s.race); return l.length > 0 && l.every((s: any) => s.raceSim); };
const testIn = (w0: any, sp: string) => (w0.days || []).some((d: any) => live(d).some((s: any) => s.sport === sp && isTestS(s)));
/* Auftrag 57 (Simulation v02): Bezug für „lange Einheit höchstens +10 min“ (Prüfer). Woche mit langer Einheit: ihr Wert bzw.
   die längste Einheit der Woche (wie bisher). Woche ohne lange Einheit: der Bezug bleibt, steigt aber auf die längste Einheit der Woche, wenn
   sie länger war. Vorher galt nach „Lockerer Lauf 25 min“ weiter ein kurzer langer Lauf von 15 min davor, und 35 min sah wie ein Sprung um 20
   aus; die Fortsetzung des Plans nimmt ebenfalls die längste Einheit der letzten Woche. Die Reparatur bleibt bewusst strenger (ohne Anheben):
   sie plant nie schnellere Steigerungen als bisher, und strenger planen als prüfen erzeugt keinen Befund. */
const longRefNext = (w0: any, sp: string, longMin: number, last: number | null, raise = true): number | null => testIn(w0, sp) ? last : longMin ? Math.max(longMin, refOfW(w0, sp)) : raise && last != null ? Math.max(last, refOfW(w0, sp)) : last;
/* Bezug für „+10 min“: die längste Einheit der Sportart in der Woche (ohne Tests, Koppel, Wettkampf) */
const refOf = (w0: any, sp: string) => Math.max(0, ...(w0.days || []).flatMap((d: any) => live(d)).filter((s: any) => s.sport === sp && !s.race && !isTestS(s) && !isBrick(s)).map(minOf));
const RUN_Q = new Set(['threshold', 'tempo', 'racepace', 'intervals', 'longq', 'vo2', 'test']);

interface DayRef { w: any; d: any }
const daysOf = (weeks: any[]): DayRef[] => weeks.flatMap((w: any) => (w.days || []).map((d: any) => ({ w, d }))).sort((a, b) => a.d.date.localeCompare(b.d.date));
const at = (D: DayRef[], i: number, off: number): DayRef | null => { const x = D[i + off]; return x && diffD(D[i].d.date, x.d.date) === off ? x : null; };

/* Wettkämpfe im Plan (mit Typ: am Wettkampf gespeichert, sonst aus den Zielen) */
export interface RaceAt { date: string; goalId?: string; priority: string; type: GoalType | null; name: string }
export function racesOf(weeks: any[], goals: Goal[] = []): RaceAt[] {
  const out: RaceAt[] = [];
  for (const { d } of daysOf(weeks)) for (const s of live(d)) if (s.race) {
    const g = goals.find(x => x && x.id === s.goalId);
    out.push({ date: d.date, goalId: s.goalId, priority: s.priority || (g && g.priority) || 'A', type: (s.goalType || (g && g.type) || null) as GoalType | null, name: s.title || (g && g.name) || 'Wettkampf' });
  }
  for (const g of goals || []) if (g && g.date && !g.result && GOALS[g.type] && g.type !== 'fitness' && !out.some(r => r.date === g.date && (!r.goalId || r.goalId === g.id))) out.push({ date: g.date, goalId: g.id, priority: g.priority || 'A', type: g.type, name: g.name });
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
const isRunGoal = (t: GoalType | null) => !!t && /^run_/.test(t);
/* Großer Tag: lange Einheit plus Koppel, über ca. 2,5 h Training oder Wettkampf-Simulation. longRideOnly: nur lange Ausfahrt (ohne Koppel) */
export function bigDay(d: any): { big: boolean; longRideOnly: boolean; longSport: string | null } {
  const l = live(d).filter((s: any) => !s.race);
  const brick = l.some(isBrick); const longs = l.filter(isLongS);
  // Auftrag 20: lange Ausfahrt plus Koppellauf ist immer ein großer Tag: der Tag danach wird locker und kürzer (Koppellauf nur so)
  const big = (longs.length > 0 && brick) || dayMin(d) > 150 || l.some((s: any) => s.raceSim);
  // nur eine lange Einheit einer Sportart (ohne Koppel, ohne weitere harte Einheit außer Schwimmen): am Tag danach darf die lange Einheit
  // einer anderen Sportart locker folgen (z. B. lange Ausfahrt Sa, langer lockerer Lauf So)
  const sp = longs.length && longs.every((s: any) => s.sport === longs[0].sport) ? longs[0].sport : null;
  const longSport = big && !brick && !l.some((s: any) => s.raceSim) && sp && !l.some((s: any) => hardS(s) && s.sport !== sp && s.sport !== 'swim') ? sp : null;
  return { big, longRideOnly: longSport === 'bike', longSport };
}
/* Darf diese Einheit am Tag nach einem großen Tag liegen? Ruhe, Lockeres und Kurzes oder Schwimmen; nach einer einzelnen langen Einheit
   auch die lange lockere Einheit einer anderen Sportart */
function okAfterBig(s: any, b: { big: boolean; longSport: string | null }): boolean {
  if (!b.big || s.sport === 'swim' || s.sport === 'strength') return true;
  if (hardS(s)) return false;
  if (isLongS(s)) return !!b.longSport && b.longSport !== s.sport;
  return !(s.sport === 'run' && minOf(s) > 75) && !(s.sport === 'bike' && minOf(s) > 90);
}
/* Ruhetage, die eine Woche braucht: 1, unter 18 und Einsteiger 2 (wenn die festen Termine und Einheiten es zulassen) */
export function restNeed(w: any, p: Profile): number {
  const minor = (ageOf(p, w.startDate) ?? 30) < 18;
  const beginner = levelOf(p) === 'beginner';
  if (!minor && !beginner) return 1;
  const days = w.days || [];
  const fixedDays = days.filter((d: any) => live(d).some(fixedS)).length;
  const units = days.reduce((a: number, d: any) => a + live(d).filter((s: any) => !fixedS(s) && !isBrick(s)).length, 0);
  // 2 Ruhetage passen, wenn alle eigenen Einheiten in die übrigen 5 Tage passen (höchstens 2 pro Tag, an festen Tagen 1)
  return fixedDays <= 5 && units <= (5 - fixedDays) * 2 + fixedDays ? 2 : 1;
}
/* ---------- Auftrag 19: Mindest-Häufigkeit je Sportart nach dem Ziel des Zyklus ----------
   Laufziel ab 10 km: mindestens 3 Läufe pro Woche, bei wenig Zeit (unter 6 h eigenes Training oder Teamsport 2× pro Woche) mindestens 2;
   Triathlon: jede Sportart mindestens 2×. Ein Koppellauf zählt halb. Nur normale Wochen (keine Erholung, kein Tapering, keine Wettkampfwoche,
   keine lockeren Tage nach einem Wettkampf). Lassen die Regeln der Person weniger Tage zu, gilt die Zahl der erlaubten Tage. */
const RUN_GOAL10 = new Set(['run_10k', 'run_half', 'run_marathon']);
/* Auftrag 20: Teamsport mit viel Laufen (Fußball, Handball, Basketball, Hockey, Rugby …) zählt bei der Mindest-Häufigkeit Laufen halb mit:
   je Training oder Spiel 0,5 Läufe, höchstens 1 pro Woche. Vor einem Laufziel bleiben mindestens 2 eigene Läufe, sonst mindestens 1. */
export const RUN_TEAM_RE = /fu(ß|ss)ball|soccer|futsal|handball|basketball|hockey|rugby|lacrosse|ultimate|frisbee|floorball|unihockey|football/i;
export function teamRunCredit(w: any, p: Profile): number {
  const names = teamsOf(p).filter(isTeamGame).map(x => x.name || '').join(' ');
  let n = 0;
  if (w && Array.isArray(w.days) && w.days.length) n = w.days.flatMap((d: any) => live(d)).filter((s: any) => s.sport === 'football' && !s.race && RUN_TEAM_RE.test(`${s.title || ''} ${names}`)).length;
  // Auftrag 44: Saison und Pausen jedes Jahr (shared/teamseason.ts), alle Teams mit viel Laufen
  else if (w && w.startDate) n = teamsOf(p).filter(x => isTeamGame(x) && RUN_TEAM_RE.test(x.name || '')).reduce((a, x) => a + teamWeekOf({ teamSport: x, moreTeams: [] }, w.startDate).count, 0);
  return Math.min(1, 0.5 * n);
}
const fmtN = (n: number) => String(n).replace('.', ',');
export function lowTime(p: Profile, date: string): boolean {
  const mon = (() => { const t = new Date(date + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7)); return t.toISOString().slice(0, 10); })();
  const tw = teamWeekOf(p, mon, { teamGamesOnly: true }); const all = teamWeekOf(p, mon);
  const team = tw.count;
  const own = (p.weeklyHours || 5) * 60 - (p.budgetInclTeam ? all.minutes : 0);
  // Auftrag 20: Teamsport mit viel Laufen zählt stattdessen halb als Lauf (teamRunCredit)
  return own < 360 || (team >= 2 && !teamsOf(p).filter(isTeamGame).some(x => RUN_TEAM_RE.test(x.name || '')));
}
/* Auftrag 52: steht als nächstes ein A/B-Ziel dieses Typs mit Zielzeit an? */
export function timeGoalAhead(w: any, races: RaceAt[], o: TOpts, t: GoalType): boolean {
  const r = races.find(x => x.date >= w.startDate && x.priority !== 'C' && x.type === t);
  const g = (o.goals || []).find(x => x && (r ? x.id === r.goalId : x.type === t && !!x.date && x.date >= w.startDate && x.priority !== 'C'));
  return !!(g && g.targetTimeSec);
}
/* Gutschrift des Teamsports für Läufe in dieser Woche (0 vor einem Laufziel mit Zielzeit) */
export function runCreditOf(w: any, p: Profile, races: RaceAt[], o: TOpts): number { const t = cycleType(w, w.startDate, races, o); return RUN_GOAL10.has(t) && timeGoalAhead(w, races, o, t) ? 0 : teamRunCredit(w, p); }
export function minFreqOf(w: any, p: Profile, races: RaceAt[], o: TOpts, noCredit = false): Partial<Record<'run' | 'bike' | 'swim', number>> {
  const t = cycleType(w, w.startDate, races, o);
  const chosen = new Set<string>(p.sports || []);
  // Plätze in der Woche: je Tag mit Zeit höchstens 2 Einheiten (an Teamsport-Tagen 1); verteilt auf die Ausdauer-Sportarten
  const dl = p.dayLoad || {}; const tl = teamsOf(p); const ts = tl.length ? tl[0] : null;
  // kurze Tage (bis 45 min) tragen eine Einheit, an Teamsport-Tagen eine weniger; mit Teamsport bleibt ein Platz für den Ruhetag alle 2 Wochen
  const team = (d: number) => tl.some(x => (x.trainingDays || []).includes(d) || (x.gameDays || []).includes(d));
  const slots = Object.keys(dl).length ? [0, 1, 2, 3, 4, 5, 6].reduce((a, d) => { const v = (dl as any)[d] || 0; return a + Math.max(0, (v >= 2 ? 2 : v >= 1 ? 1 : 0) - (team(d) ? 1 : 0)); }, 0) - (ts ? 1 : 0) : 14;
  const cap = (n: number, k: number) => Math.max(1, Math.min(n, Math.floor(slots / Math.max(1, k))));
  // Auftrag 20: die Gutschrift erspart zusätzliche Läufe, nimmt aber keinen vorhandenen weg (Ruhetag: noCredit)
  // Auftrag 52 (Nachtrag 1): vor einem Laufziel mit Zielzeit ersetzt der Teamsport keinen Lauf (Laufökonomie und Tempo entstehen nur beim Laufen)
  const credit = chosen.has('run') && !noCredit ? runCreditOf(w, p, races, o) : 0;
  // vor einem Laufziel bleiben mindestens 2 eigene Läufe (der Teamsport ersetzt höchstens den dritten)
  if (RUN_GOAL10.has(t)) return chosen.has('run') ? { run: Math.min(cap(lowTime(p, w.startDate) ? 2 : 3, 1), Math.max(2, cap(lowTime(p, w.startDate) ? 2 : 3, 1) - credit)) } : {};
  if (GOALS[t] && GOALS[t].group === 'tri') {
    const legs = new Set(legsOf({ id: 'x', type: t, name: '', date: null, priority: 'A' } as any).map(l => l.sport));
    const out: Partial<Record<'run' | 'bike' | 'swim', number>> = {};
    const list = (['swim', 'bike', 'run'] as const).filter(sp => legs.has(sp) && chosen.has(sp));
    list.forEach(sp => { out[sp] = sp === 'run' ? Math.max(1, cap(2, list.length) - credit) : cap(2, list.length); });
    return out;
  }
  return {};
}
/* Tage dieser Woche, an denen die Sportart laut den Regeln der Person und der Zeit pro Tag möglich ist */
function feasibleDays(w: any, p: Profile, sport: string, o: TOpts): number {
  const rules = rulesOf(p, parseFor(o.today || w.startDate));
  // ausdrücklicher Wunsch „höchstens n× pro Woche“ zählt wie eine Grenze
  const f = ((p.freq || {}) as any)[sport]; const wishMax = Array.isArray(f) && f.length === 2 && f[1] > 0 ? f[1] : 99;
  return Math.min(wishMax, (w.days || []).filter((d: any) => {
    if (live(d).some((s: any) => s.race)) return false;
    if (o.allowed) return o.allowed({ sport, plannedMinutes: 30 }, d.date) && (!o.dayCap || o.dayCap(d.date) > 0);
    if (dayLimit(rules, d.date).cap <= 0) return false;
    if (evaluate(rules, { sport, plannedMinutes: 30 } as any, d.date).hard.length) return false;
    if (sport === 'swim' && !allowedHard(rules, { sport: 'swim', place: 'pool' }, d.date)) return false;
    return true;
  }).length);
}
// Wochen mit Test (Einstiegstests, Tests nach der Erholung) sind besondere Wochen: dort zählt die Mindest-Häufigkeit nicht
const normalFor = (w: any) => !w.isRecoveryWeek && !w.entry && !w.reduced && !w.partial && w.phase !== 'taper' && w.phase !== 'race' && !(w.races || []).length && !(w.days || []).some((d: any) => live(d).some(isTestS));
/* Auftrag 19: die Steigerungsregel (Umfang höchstens +10 %) geht vor: trägt der Umfang einer Sportart noch keine weitere Einheit von
   sinnvoller Länge (Laufen/Schwimmen 25 min, Rad 30 min), zählt die Mindest-Häufigkeit erst, wenn er gewachsen ist */
export const MIN_SESSION: Record<string, number> = { run: 25, swim: 25, bike: 30 };
export const sportMinutes = (w: any, sport: string) => (w.days || []).flatMap((d: any) => live(d)).filter((s: any) => !s.race && s.sport === sport).reduce((a: number, s: any) => a + minOf(s), 0);
/* Auftrag 22: kleiner Puffer (5 min), damit eine automatische Anpassung um 1-2 min die Regel nicht umkippt */
export function freqByVolume(w: any, sport: string, need: number): number { return Math.min(need, Math.max(1, Math.floor((sportMinutes(w, sport) - 3) / (MIN_SESSION[sport] || 25)))); }
export function countSport(w: any, sport: string): number {
  return (w.days || []).flatMap((d: any) => live(d)).filter((s: any) => !s.race && (isBrick(s) ? sport === 'run' : s.sport === sport)).reduce((a: number, s: any) => a + (isBrick(s) ? 0.5 : 1), 0);
}
const teamWeek = (w: any) => (w.days || []).some((d: any) => live(d).some((s: any) => s.sport === 'football'));
const fullWeek = (w: any, from?: string | null) => !w.partial && (w.days || []).length === 7 && (!from || w.startDate >= from);
const cycleType = (w: any, date: string, races: RaceAt[], o: TOpts): GoalType => (w && w.cycleGoalType) || ((races.find(r => r.date >= date && r.priority !== 'C') || {}).type as GoalType) || o.goalType || 'fitness';
const ctxOf = (s: any): W.PaceCtx | null => (s && s.spec && s.spec.ctx) || null;

/* ---------- Prüfen ---------- */
export function checkTrainingRules(weeks: any[], p: Profile, o: TOpts = {}): TIssue[] {
  const out: TIssue[] = [];
  const add = (rule: TRuleId, w: any, date: string | undefined, msg: string) => out.push({ rule, week: w && w.weekNumber, date, msg });
  const D = daysOf(weeks);
  const inR = (date: string) => !o.from || date >= o.from;
  const races = racesOf(weeks, o.goals || []);
  const ageAt = (d: string) => ageOf(p, d);
  // Tage
  D.forEach((x, i) => {
    const { w, d } = x; if (!inR(d.date)) return;
    const L = live(d); const nx = at(D, i, 1); const pv = at(D, i, -1);
    // höchstens 2 Sportarten (Koppellauf zählt als Laufen); Dreifach nur als Wettkampf-Simulation (spezifisch, ab 16)
    // Auftrag 19: ausdrücklich gewünschter Koppellauf (Wochenraster) nach Schwimmen + langer Ausfahrt ist eine bewusste Ausnahme
    if (sportsOf(d).size > 2 && !L.some((s: any) => isBrick(s) && pinnedS(s))) {
      if (!raceSimDay(d)) add('maxSports', w, d.date, `${fmt(d.date)}: ${sportsOf(d).size} Sportarten an einem Tag (${L.map((s: any) => s.title).join(', ')}).`);
      else if (w.phase !== 'specific' || (ageAt(d.date) ?? 30) < 16) add('raceSim', w, d.date, `${fmt(d.date)}: Wettkampf-Simulation nur in der spezifischen Phase und ab 16.`);
    }
    // nach einem großen Tag kein langer oder harter Lauf (Ausnahme: lange Ausfahrt Sa, langer lockerer Lauf So)
    const b = bigDay(d);
    if (b.big && nx && inR(nx.d.date)) {
      for (const s of live(nx.d).filter((y: any) => !fixedS(y))) {
        if (okAfterBig(s, b)) continue;
        add('bigDayNext', nx.w, nx.d.date, `${fmt(nx.d.date)}: ${s.title} am Tag nach einem langen Tag (${dayMin(d)} min${live(d).some(isBrick) ? ', mit Koppellauf' : ''}) – dort nur Ruhe, locker und kurz oder Schwimmen.`);
      }
    }
    // harte Tage nicht hintereinander (Tests zählen, zwei feste Termine kann der Plan nicht ändern)
    if (nx && hardDay(d) && hardDay(nx.d) && inR(nx.d.date)) {
      const flex = (y: any) => live(y).filter(hardS).some((s: any) => !fixedS(s) && !pinnedS(s));
      if (flex(d) || flex(nx.d)) add('hardAdjacent', nx.w, nx.d.date, `${fmt(d.date)} und ${fmt(nx.d.date)}: zwei harte Tage hintereinander (${live(d).filter(hardS).map((s: any) => s.title).join(', ')} / ${live(nx.d).filter(hardS).map((s: any) => s.title).join(', ')}).`);
    }
    // nichts Hartes am Tag vor einem Spiel oder Wettkampf
    if (nx && eventDay(nx.d) && L.some((s: any) => !fixedS(s) && !pinnedS(s) && hardS(s))) add('hardBeforeEvent', w, d.date, `${fmt(d.date)}: ${L.filter((s: any) => !fixedS(s) && hardS(s)).map((s: any) => s.title).join(', ')} am Tag vor ${live(nx.d).find((s: any) => s.race || isGame(s)).title}.`);
    // Tests nicht neben Spiel oder Wettkampf
    for (const s of L.filter(isTestS).filter(hardS)) if ((pv && eventDay(pv.d)) || (nx && eventDay(nx.d))) add('testLoad', w, d.date, `${fmt(d.date)}: ${s.title} direkt neben einem Spiel oder Wettkampf.`);
    // Kraft Beine nicht am oder vor Spiel, Wettkampf, langem Lauf
    const legsBad = (y: any) => !!y && live(y).some((s: any) => s.race || isGame(s) || (isLongS(s) && s.sport === 'run'));
    for (const s of L.filter(legsS)) if (!fixedS(s) && (legsBad(d) || (nx && legsBad(nx.d)))) add('legsStrength', w, d.date, `${fmt(d.date)}: ${s.title} (Beine) ${legsBad(d) ? 'am selben Tag wie' : 'am Tag vor'} Spiel, Wettkampf oder langem Lauf.`);
    // Kraft am Spieltag höchstens 30 min
    if (L.some(isGame)) for (const s of L.filter((y: any) => y.sport === 'strength' && !fixedS(y))) if (minOf(s) > 30) add('strengthGameDay', w, d.date, `${fmt(d.date)}: ${s.title} am Spieltag ${minOf(s)} min, höchstens 30 min.`);
    // harte Einheit mit Aufwärmen (≥ 10 min) und Auslaufen (≥ 5 min)
    for (const s of L.filter((y: any) => ownHard(y) && (y.sport === 'run' || y.sport === 'bike') && y.spec && y.spec.steps)) {
      const st: any[] = s.spec.steps; const warm = st.filter(x => x.part === 'warm').reduce((a, x) => a + (x.min || 0), 0);
      const last = st[st.length - 1]; const cool = st.filter(x => x.part === 'cool').reduce((a, x) => a + (x.min || 0), 0) || (last && last.part === 'main' && (last.zone || 2) <= 2 && !last.reps ? last.min || 0 : 0);
      if (warm < 10 || cool < 5) add('warmup', w, d.date, `${fmt(d.date)}: ${s.title} ohne ausreichendes Ein- (${warm} min) oder Auslaufen (${cool} min).`);
    }
  });
  // Wochen
  let lastLR: number | null = o.prevLongRun ?? null, lastLB: number | null = o.prevLongBike ?? null;
  const simCount: Record<string, number> = {};
  let afterAB = false;
  for (const w of weeks) {
    // Auftrag 36: nach einem A/B-Wettkampf beginnt der Aufbau neu – kein Vergleich mit den Wochen davor
    if (afterAB) { lastLR = null; lastLB = null; } afterAB = abRaceWeek(w);
    const days = w.days || [];
    const inW = !o.from || (w.endDate || addD(w.startDate, 6)) >= o.from;
    const own = days.flatMap((d: any) => live(d).filter((s: any) => !s.race));
    if (inW && fullWeek(w, o.from)) {
      const rest = days.filter((d: any) => !live(d).length).length; const need = 1; // der zweite Ruhetag (unter 18, Einsteiger) ist ein Ziel, keine Pflicht
      // Auftrag 19: mit Teamsport mindestens alle 2 Wochen ein Ruhetag und in jeder Erholungswoche zwei
      const wi = weeks.indexOf(w); const restOf = (x: any) => x ? (x.days || []).filter((d: any) => !live(d).length).length : 0;
      const nb = [weeks[wi - 1], weeks[wi + 1]].filter(x => x && (x.days || []).length === 7);
      if (teamWeek(w) && w.isRecoveryWeek) { if (rest < 2) add('restDay', w, undefined, `Woche ${w.weekNumber}: Erholungswoche mit Teamsport, ${rest} Ruhetag${rest === 1 ? '' : 'e'}, nötig 2.`); }
      else if (teamWeek(w)) { if (rest < 1 && !nb.some(x => restOf(x) >= 1) && nb.length) add('restDay', w, undefined, `Woche ${w.weekNumber}: kein Ruhetag, auch nicht in der Woche davor oder danach (mit Teamsport mindestens alle 2 Wochen einer).`); }
      else if (rest < need) add('restDay', w, undefined, `Woche ${w.weekNumber}: ${rest} Ruhetag${rest === 1 ? '' : 'e'}, nötig ${need}.`);
      if (normalFor(w)) { const mf = minFreqOf(w, p, races, o); for (const [sp, n] of Object.entries(mf) as [string, number][]) { if ((w.freqGap || []).includes(sp)) continue; const need2 = freqByVolume(w, sp, Math.min(n, feasibleDays(w, p, sp, o))); const have = countSport(w, sp); if (have + 0.01 < need2 && !(sp === 'run' && (w.days || []).some((d: any) => live(d).some((s: any) => s.stage && s.stage.ladder === 'runwalk')))) add('minFreq', w, undefined, `Woche ${w.weekNumber}: ${String(have).replace('.', ',')}× ${sp === 'run' ? 'Laufen' : sp === 'bike' ? 'Rad' : 'Schwimmen'}, mindestens ${fmtN(need2)}× (Ziel des Zyklus${sp === 'run' && runCreditOf(w, p, races, o) ? ', Teamsport zählt halb' : ''}).`); } }
      const age = ageOf(p, w.startDate);
      if (age != null && age < 18) { const tot = own.reduce((a: number, s: any) => a + minOf(s), 0); if (tot > age * 60 + 5) add('teenHours', w, undefined, `Woche ${w.weekNumber}: ${Math.round(tot / 6) / 10} h, unter 18 höchstens ${age} h (Alter).`); }
    }
    if (inW) {
      // harte Einheiten pro Woche (Spiele und C-Wettkämpfe kommen dazu, Tests nicht)
      const fixedHard = days.filter((d: any) => live(d).some((s: any) => isGame(s) || (s.race && s.priority === 'C'))).length;
      const ph = (w.phase || 'base') as any;
      // Auftrag 36: eine nachgeholte Einheit (abgebrochen bzw. locker statt hart) und ihr Original zählen zusammen einmal
      const n = own.filter(ownHard).filter((s: any) => !(s.nachVon && own.some((x: any) => x.id + '-nach' === s.id))).length;
      const max = w.isRecoveryWeek || ph === 'race' ? 0 : ownHardBudget(p, ph, w.startDate, 4, fixedHard);
      if (!w.partial && n > max && !w.isRecoveryWeek && ph !== 'race') add('hardCount', w, undefined, `Woche ${w.weekNumber}: ${n} eigene harte Einheiten, passend wären höchstens ${max}.`);
      // Erholungswoche: keine Intervalle (Tests erlaubt), höchstens ein harter Test
      if (w.isRecoveryWeek) {
        for (const d of days) for (const s of live(d).filter(ownHard)) if (inR(d.date)) add('recoveryIntervals', w, d.date, `${fmt(d.date)}: ${s.title} in der Erholungswoche.`);
        const tests = own.filter((s: any) => isTestS(s) && hardS(s));
        if (tests.length > 1) add('testLoad', w, undefined, `Woche ${w.weekNumber}: ${tests.length} harte Tests in der Erholungswoche.`);
      }
      // lange Einheiten: passend zum Ziel und höchstens +10 min (Rad +15 min) pro Woche
      const lr = Math.max(0, ...own.filter((s: any) => s.sport === 'run' && isLongS(s)).map(minOf));
      const lb = Math.max(0, ...own.filter((s: any) => s.sport === 'bike' && isLongS(s)).map(minOf));
      const ref = w.days.find((d: any) => live(d).some((s: any) => s.sport === 'run' && isLongS(s) && minOf(s) === lr));
      if (lr && ref && inR(ref.date)) {
        const cap = capsFor(cycleType(w, ref.date, races, o), ref.date, { aGoal: o.goalType || null, age: ageOf(p, ref.date) }).run;
        if (lr > cap + 2) add('longCap', w, ref.date, `${fmt(ref.date)}: langer Lauf ${lr} min, passend zum nächsten Ziel höchstens ${cap} min.`);
        if (lastLR != null && lr > lastLR + 11 && !w.partial) add('longStep', w, ref.date, `${fmt(ref.date)}: langer Lauf ${lr} min nach ${lastLR} min (höchstens +10 min).`);
      }
      if (lb && lastLB != null && lb > lastLB + 16 && !w.partial) add('longStep', w, undefined, `Woche ${w.weekNumber}: lange Ausfahrt ${lb} min nach ${lastLB} min (höchstens +15 min).`);
      if (!w.isRecoveryWeek && ph !== 'taper' && ph !== 'race' && !w.entry && !plannedReduced(w)) { const lrR = Math.max(0, ...own.filter((s: any) => s.sport === 'run' && longRef(s)).map(origMinOf)), lbR = Math.max(0, ...own.filter((s: any) => s.sport === 'bike' && longRef(s)).map(origMinOf));
        lastLR = longRefNext(w, 'run', lrR, lastLR); lastLB = longRefNext(w, 'bike', lbR, lastLB); }
      // Wettkampf-Simulationen: höchstens 3 pro Saison (Kalenderjahr)
      for (const d of days) if (raceSimDay(d) && sportsOf(d).size > 2) { const y = d.date.slice(0, 4); simCount[y] = (simCount[y] || 0) + 1; if (simCount[y] > 3) add('raceSim', w, d.date, `${fmt(d.date)}: mehr als 3 Wettkampf-Simulationen in ${y}.`); }
    } else {
      const lr = Math.max(0, ...own.filter((s: any) => s.sport === 'run' && isLongS(s)).map(minOf)); const lb = Math.max(0, ...own.filter((s: any) => s.sport === 'bike' && isLongS(s)).map(minOf));
      // Auftrag 36: vergangene Wochen genauso (gekürzt → ursprünglich geplanter Wert)
      if (!w.isRecoveryWeek && w.phase !== 'taper' && w.phase !== 'race' && !plannedReduced(w)) { const lrR = Math.max(0, ...own.filter((s: any) => s.sport === 'run' && longRef(s)).map(origMinOf)), lbR = Math.max(0, ...own.filter((s: any) => s.sport === 'bike' && longRef(s)).map(origMinOf));
        lastLR = longRefNext(w, 'run', lrR, lastLR); lastLB = longRefNext(w, 'bike', lbR, lastLB); }
    }
  }
  // Auftrag 19: Tempo im langen Lauf nur jede 2. Woche und nie in derselben Woche wie ein harter Qualitätslauf
  { let prevLQ = false;
    for (const w of weeks) {
      const runs = (w.days || []).flatMap((d: any) => live(d).filter((s: any) => s.sport === 'run' && !s.race && !isBrick(s)).map((s: any) => ({ d, s })));
      const lq = runs.filter(({ s }: any) => s.spec && s.spec.kind === 'longq' && (!!s.long || /^Lang/.test(s.title || '')));
      const inW = !o.from || (w.endDate || addD(w.startDate, 6)) >= o.from;
      if (inW && lq.length) {
        if (prevLQ && !w.partial) add('longRunTempo', w, lq[0].d.date, `${fmt(lq[0].d.date)}: Tempo im langen Lauf zwei Wochen hintereinander.`);
        if (runs.some(({ s }: any) => !lq.some((x: any) => x.s === s) && hardS(s) && !isTestS(s))) add('longRunTempo', w, lq[0].d.date, `${fmt(lq[0].d.date)}: Tempo im langen Lauf und dazu ein harter Lauf in derselben Woche.`);
      }
      prevLQ = lq.length > 0;
    } }
  // Auftrag 39: Tests nach einem Wettkampf – 2 Wochen gar keiner; ein A/B-Wettkampf zählt als Test seiner Sportarten (6 Wochen kein weiterer)
  for (const r of races) {
    const rs = raceTestSports(r);
    for (const x of D) {
      const k = diffD(r.date, x.d.date); if (k < 1 || k > RACE_TEST_COUNTS || !inR(x.d.date)) continue;
      for (const s of live(x.d).filter((y: any) => isTestS(y) && !fixedS(y) && !pinnedS(y))) {
        if (k <= RACE_TEST_DAYS) add('testAfterRace', x.w, x.d.date, `${fmt(x.d.date)}: ${s.title} ${k} Tag${k === 1 ? '' : 'e'} nach ${r.name} – in den 2 Wochen nach einem Wettkampf kein Test.`);
        else if (rs.includes(s.sport)) add('testAfterRace', x.w, x.d.date, `${fmt(x.d.date)}: ${s.title} ${k} Tage nach ${r.name} – der Wettkampf zählt als Test (${SPORT_DE[s.sport] || s.sport}), der nächste kommt im 8-Wochen-Rhythmus.`);
      }
    }
  }
  // Wettkämpfe: Woche davor, Tage danach, Lauf-Qualität vor Laufzielen
  for (const r of races) {
    const after = r.type ? easyAfterDays(r.type) : 3;
    for (const x of D) {
      const k = diffD(r.date, x.d.date); if (!inR(x.d.date)) continue;
      if (k > 0 && k <= after) for (const s of live(x.d).filter((y: any) => !fixedS(y))) {
        const cap = k <= 2 ? 45 : 60;
        if (hardS(s)) add('afterRace', x.w, x.d.date, `${fmt(x.d.date)}: ${s.title} ist hart, ${k} Tag${k === 1 ? '' : 'e'} nach ${r.name} nur locker.`);
        else if (isLongS(s) || (minOf(s) > cap && s.sport !== 'strength')) add('afterRace', x.w, x.d.date, `${fmt(x.d.date)}: ${s.title} (${minOf(s)} min), ${k} Tag${k === 1 ? '' : 'e'} nach ${r.name} höchstens ${cap} min locker.`);
      }
      if (r.priority !== 'C' && k < 0 && k >= -6) for (const s of live(x.d).filter((y: any) => !fixedS(y))) {
        if (s.sport === 'strength') add('raceWeek', x.w, x.d.date, `${fmt(x.d.date)}: ${s.title} in der Wettkampfwoche vor ${r.name}.`);
        else if (isTestS(s) && hardS(s)) add('raceWeek', x.w, x.d.date, `${fmt(x.d.date)}: ${s.title} in der Wettkampfwoche.`);
        else if (hardS(s) && !(hardMinutes(s) <= 12 && minOf(s) <= 50)) add('raceWeek', x.w, x.d.date, `${fmt(x.d.date)}: ${s.title} in der Wettkampfwoche, nur kurze Aktivierungen.`);
      }
      if (r.priority === 'C' && k === -1) for (const s of live(x.d).filter((y: any) => !fixedS(y) && y.sport === 'strength')) add('raceWeek', x.w, x.d.date, `${fmt(x.d.date)}: ${s.title} am Tag vor ${r.name}.`);
    }
    // festes Spiel 1-2 Tage vor einem A/B-Wettkampf: Woche leichter, Hinweis
    if (r.priority !== 'C') {
      const g = D.find(x => diffD(x.d.date, r.date) >= 1 && diffD(x.d.date, r.date) <= 2 && live(x.d).some(isGame));
      if (g && inR(g.d.date) && !g.w.gameLight) add('raceWeek', g.w, g.d.date, `${fmt(g.d.date)}: Spiel kurz vor ${r.name}, die Woche ist nicht leichter geplant.`);
    }
    // Laufziel: in den letzten 7 Wochen davor jede (normale) Woche ein Schwellen- bzw. Wettkampftempo-Lauf
    if (isRunGoal(r.type) && r.priority !== 'C' && o.runQualityOk !== false) for (const w of weeks) {
      const k = Math.floor(diffD(w.startDate, r.date) / 7);
      if (k < 1 || k > 7 || w.isRecoveryWeek || w.phase === 'race' || w.partial || (o.from && w.startDate < o.from) || w.entry || w.returnWeek || w.qualityGap) continue;
      const runs = (w.days || []).flatMap((d: any) => live(d).filter((s: any) => s.sport === 'run' && !s.race && !isBrick(s)));
      if (runs.some((s: any) => s.stage)) continue;
      if (!runs.some((s: any) => hardS(s) && RUN_Q.has((s.spec && s.spec.kind) || (isTestS(s) ? 'test' : '')))) add('goalQuality', w, undefined, `Woche ${w.weekNumber}: kein Schwellen- oder Wettkampftempo-Lauf, ${k} Woche${k === 1 ? '' : 'n'} vor ${r.name}.`);
    }
  }
  // Auftrag 52 (Nachtrag 1): langer Lauf höchstens 40 % des Wochen-Laufumfangs (ab 3 Läufen)
  for (const w of weeks) {
    if (!fullWeek(w, o.from) || w.phase === 'race' || w.phase === 'taper') continue;
    const ls = longShareOf(w);
    if (ls && ls.share > LONG_SHARE + 0.05 && !fixedS(ls.long) && !pinnedS(ls.long) && longShareEasy(w, ls.long, s => !fixedS(s), o.dayCap || (date => dayCapOn(p, date))).length) add('longShare', w, ls.day.date, `${fmt(ls.day.date)}: langer Lauf ${minOf(ls.long)} min von ${ls.total} min Laufen in der Woche (${Math.round(ls.share * 100)} %, höchstens 40 %).`);
  }
  // Auftrag 57: Schlüsseleinheiten einer Form steigen höchstens eine Stufe von Einheit zu Einheit (eine Größe auf einmal, Sylta/Seiler);
  // geprüft an Einheiten mit Stand (lib.fam), Erholungswochen dazwischen setzen den Vergleich zurück
  { const lastBy: Record<string, number> = {};
    for (const w of weeks) { if (w.isRecoveryWeek || w.phase === 'taper' || w.phase === 'race') { for (const k of Object.keys(lastBy)) delete lastBy[k]; continue; }
      for (const d of (w.days || [])) for (const s of live(d)) { const f = s.spec && s.spec.lib && s.spec.lib.fam; if (!f || !FAM_STEPS[f as keyof typeof FAM_STEPS] || (o.from && d.date < o.from)) continue;
        // A57 (Simulation v12): eine Kürzung bzw. Umwandlung „von dir“ oder vom Coach gilt nur für diesen Tag, kein neuer Bezug (wie bei den langen Einheiten)
        if (cutAdj(s)) continue;
        const st = stepForWork(f as any, workOfSpec(s.spec, f as any)); const prev = lastBy[f];
        if (prev != null && st > prev + 1 && !s.spec.lib.compare) add('famStep', w, d.date, `${fmt(d.date)}: ${s.title} springt zwei Stufen (Stufe ${prev + 1} → ${st + 1}).`);
        lastBy[f] = st; } } }
  // Auftrag 57: Zeit an der Schwelle (Laufen) höchstens etwa 10 % des Wochen-Laufumfangs (Daniels), mindestens 20, höchstens 30 min
  for (const w of weeks) {
    if (!fullWeek(w, o.from)) continue;
    const runs = (w.days || []).flatMap((d: any) => live(d).filter((s: any) => s.sport === 'run' && !s.race && !isTestS(s)).map((s: any) => ({ s, d })));
    const total = runs.reduce((a: number, x: any) => a + (x.s.plannedMinutes || 0), 0);
    for (const x of runs) { if (famOf(x.s.spec && x.s.spec.lib && x.s.spec.lib.key) !== 'run.thr') continue; const wk = workOfSpec(x.s.spec, 'run.thr');
      const cap = Math.max(20, Math.min(30, total * 0.1)); if (wk > cap * 1.15 + 2) add('thrShare', w, x.d.date, `${fmt(x.d.date)}: ${Math.round(wk)} min an der Schwelle bei ${total} min Laufen in der Woche (höchstens etwa ${Math.round(cap)} min).`); }
  }
  // Auftrag 53 (Vorschlag AM): Jahresumfang höchstens etwa +10 % gegen das Vorjahr (Friel). Der Plan reicht etwa ein halbes Jahr voraus,
  // deshalb der Vergleich je Woche: eigene Stunden im Plan (ab heute, bis 52 Wochen, ohne Teamsport und Wettkämpfe) gegen den Wochenschnitt
  // des Vorjahres. Prüfer ab +15 % (Spielraum wie beim langen Lauf); bei wenig Umfang (unter 5 h) ist +1 h pro Woche normal.
  const yv = yearVolumeOf(weeks, o.from || o.today || null, o.prevWeekHours ?? null);
  if (yv && yv.inc > YEAR_INC + 0.05 && yv.plan - yv.prev > 1) add('yearVolume', undefined, undefined, `Plan: ${fmtH(yv.plan)} h pro Woche, im Vorjahr ${fmtH(yv.prev)} h (+${Math.round(yv.inc * 100)} %, Ziel höchstens +10 % pro Jahr).`);
  // Auftrag 30: Tiefe der Erholungswoche – etwa 60–70 % des eigenen Umfangs der letzten Aufbauwoche (geprüft mit Spielraum 50–78 %, damit
  // feste Termine, Tests und Lernstufen nicht zu Fehlalarmen führen)
  const ownMin = (w: any, plan = true) => (w.days || []).reduce((a: number, d: any) => a + live(d).filter((s: any) => !fixedS(s) && s.sport !== 'football').reduce((b: number, s: any) => b + (plan ? refMinOf(w)(s) : minOf(s)), 0), 0);
  // Lernstufen (Lauf-Geh, Kraul lernen) bleiben jede Woche gleich und werden nicht gekürzt: besteht die Erholungswoche zu mindestens 30 %
  // daraus, ist „zu flach“ kein Fehler
  const stageMin = (w: any) => (w.days || []).reduce((a: number, d: any) => a + live(d).filter((s: any) => !fixedS(s) && s.stage).reduce((b: number, s: any) => b + minOf(s), 0), 0);
  for (let i = 1; i < weeks.length; i++) {
    // Woche mit Rennen oder direkt danach: dort gelten „Wettkampfwoche“ und „Locker nach dem Wettkampf“
    const w = weeks[i]; if (!w.isRecoveryWeek || w.partial || w.vorgabe || (o.from && w.startDate < o.from) || (races.some(r => r.date >= addD(w.startDate, -7) && r.date <= w.endDate))) continue;
    // Auftrag 44: Woche mit (C-)Wettkampf ist kein Bezug (kleiner geplant) – gleiche Regel wie enforceRecovery
    let j = i - 1; while (j >= 0 && (weeks[j].isRecoveryWeek || weeks[j].partial || weeks[j].entry || plannedReduced(weeks[j]) || weeks[j].phase === 'taper' || weeks[j].phase === 'race' || (weeks[j].days || []).some((d: any) => live(d).some((s: any) => s.race)))) j--;
    if (j < 0) continue;
    // Auftrag 36: liegt zwischen Bezugswoche und Erholungswoche ein A/B-Wettkampf (Tapering, Rennen, Neubeginn), gibt es keinen sinnvollen
    // Vergleich (vorher: erste Erholungswoche nach dem Rennen gegen eine Aufbauwoche davor → „32 %“)
    const jEnd = weeks[j].endDate || addD(weeks[j].startDate, 6);
    if (races.some(r => r.priority !== 'C' && r.date > jEnd && r.date <= (w.endDate || addD(w.startDate, 6)))) continue;
    // die Erholungswoche selbst zählt mit dem, was jetzt geplant ist (auch wenn der Coach sie zusätzlich gekürzt hat)
    const ref = ownMin(weeks[j]), cur = ownMin(w, false); if (ref < 120) continue;
    const pct = cur / ref;
    // unter 30 %: Urlaub/Sperrzeit (eigene Regel), kein Fehler; über 78 % mit Test in der Woche: der Test (erlaubt) bringt die Minuten
    const hasTest = (w.days || []).some((d: any) => live(d).some((s: any) => isTestS(s)));
    const stageHeavy = cur > 0 && stageMin(w) / cur >= 0.3;
    if ((pct < 0.5 && pct >= 0.3) || (pct > 0.78 && !hasTest && !stageHeavy)) add('recoveryDepth', w, undefined, `Woche ${w.weekNumber}: Erholungswoche ${Math.round(pct * 100)} % der Aufbauwoche (Ziel etwa 60–70 %).`);
  }
  return out;
}

/* ---------- Korrigieren ---------- */
const restOf = (s: any) => ({ id: `${s.id || 'x'}-rest`, sport: 'rest', title: 'Ruhetag' });
function setS(d: any, s: any, nx: any) { d.sessions = d.sessions.map((x: any) => x === s ? nx : x); }
function removeS(d: any, s: any) { d.sessions = d.sessions.filter((x: any) => x !== s); if (!live(d).length && !d.sessions.some((x: any) => x.sport === 'rest')) d.sessions.push(restOf(s)); }
function addS(d: any, s: any) { d.sessions = [...d.sessions.filter((x: any) => x.sport !== 'rest'), s]; }
const note = (s: any, why: string) => ({ ...s, ruleNote: why, description: `${String(s.description || '').replace(/\nRegel: .*$/s, '')}\nRegel: ${why}`.trim() });
/* lockere, kurze Form (gleiche Sportart); null ohne Bausteine */
function easyShortOf(s: any, min: number, why: string, phase = 'base'): any | null {
  const ctx = ctxOf(s); if (!ctx || !s.spec) return null;
  const m = r5(Math.max(20, min));
  const e = s.sport === 'run' ? W.runEasy(ctx, m) : s.sport === 'bike' ? W.bikeEasy(ctx, Math.max(30, m)) : s.sport === 'swim' ? W.swimNormal(ctx, 'endurance', Math.max(25, m), phase, Math.max(25, ...s.spec.steps.filter((x: any) => x.mode === 'crawl' || x.mode === 'pull').map((x: any) => x.m || 0))) : null;
  if (!e) return null;
  e.why = why; if (s.spec.tip) e.tip = s.spec.tip;
  const { hard, long, ...rest } = s; void hard; void long;
  return { ...rest, ...W.build(e), id: s.id, ruleNote: why };
}
const scaled = (s: any, f: number): any | null => { const rb = W.rebuildScaled(s, f); return rb ? { ...s, ...rb, plannedKm: rb.plannedKm ?? undefined } : null; };

/* Auftrag 52 (Nachtrag 1): langer Lauf höchstens 40 % des Wochen-Laufumfangs. Läuft am Ende des Plan-Checks und noch einmal nach der
   Umfangsbremse des Generators (die kürzt die lockeren Läufe, nicht den langen). */
/* lockere Läufe, die für den langen Lauf Minuten übernehmen können: ohne Lauf am Vor- oder Folgetag (sonst kürzt die Abstands-Regel sie
   wieder), nicht hart, nicht fest, unter 75 min. Gibt es keinen, ist die Regel mit dieser Woche nicht einzuhalten (z. B. nur 3 Läufe vor einem
   Marathon): dann meldet der Plan-Check nichts, die Ziel-Abdeckung zählt es, und die App schlägt einen weiteren Lauf vor. */
export function longShareEasy(w: any, long: any, movable: (s: any, date: string) => boolean, dayCap?: (date: string) => number): { d: any; x: any }[] {
  // Tagesgrenze wie im Generator (Profil, eigene Regeln) – sonst meldet die Prüfung, was die Korrektur nicht darf
  const room = (d: any) => (dayCap ? dayCap(d.date) : 75) - dayMin(d) >= 5;
  const runDay = (k: number) => k >= 0 && k < (w.days || []).length && live(w.days[k]).some((x: any) => x.sport === 'run' && !isBrick(x));
  return (w.days || []).flatMap((d: any, k: number) => runDay(k - 1) || runDay(k + 1) || !room(d) ? [] : live(d).filter((x: any) => x.sport === 'run' && x !== long && !x.race && !isBrick(x) && !hardS(x) && movable(x, d.date) && !pinnedS(x) && !x.stage && x.spec && !isLongS(x) && minOf(x) < 75).map((x: any) => ({ d, x })));
}
export function repairLongShare(weeks: any[], p: Profile, o: TOpts = {}): string[] {
  const fixes: string[] = [];
  const keep = (s: any) => !!(o.keep && o.keep(s));
  const movable = (s: any, date: string) => !!s && !fixedS(s) && !keep(s) && (!o.from || date >= o.from);
  void p;
  // Auftrag 52 (Nachtrag 1): langer Lauf höchstens 40 % des Wochen-Laufumfangs (ab 3 Läufen, nicht Tapering/Wettkampfwoche): die Minuten
  // darüber gehen an die lockeren Läufe der Woche (je höchstens +15 min, nur wenn der Tag Zeit hat), der Umfang bleibt gleich
  for (const w of weeks) {
    if (!fullWeek(w, o.from) || w.phase === 'race' || w.phase === 'taper') continue;
    const ls = longShareOf(w); if (!ls || ls.share <= LONG_SHARE + 0.02) continue;
    if (!movable(ls.long, ls.day.date) || pinnedS(ls.long) || ls.long.stage || !ls.long.spec) continue;
    const easy = longShareEasy(w, ls.long, movable, o.dayCap);
    if (!easy.length) continue;
    const want = Math.floor(ls.total * LONG_SHARE / 5) * 5; let move = minOf(ls.long) - want; if (move < 5) continue;
    const gains: { d: any; x: any; n: any }[] = [];
    for (const e of easy) {
      if (move <= 0) break;
      const cap = o.dayCap ? o.dayCap(e.d.date) : 999;
      const add = Math.min(15, Math.ceil(move / 5) * 5, Math.max(0, cap - dayMin(e.d)), Math.max(0, 75 - minOf(e.x)));
      if (add < 5) continue;
      const n = scaled(e.x, (minOf(e.x) + add) / Math.max(1, minOf(e.x))); if (!n) continue;
      gains.push({ d: e.d, x: e.x, n }); move -= n.plannedMinutes - minOf(e.x);
    }
    const got = gains.reduce((a, g) => a + g.n.plannedMinutes - minOf(g.x), 0); if (got < 5) continue;
    const nl = scaled(ls.long, (minOf(ls.long) - got) / minOf(ls.long)); if (!nl) continue;
    ls.day.sessions[ls.day.sessions.indexOf(ls.long)] = { ...nl, long: true };
    gains.forEach(g => { g.d.sessions[g.d.sessions.indexOf(g.x)] = g.n; });
    fixes.push(`Woche ${w.weekNumber}: langer Lauf ${minOf(ls.long)} → ${nl.plannedMinutes} min, die lockeren Läufe dafür länger (höchstens 40 % des Laufumfangs)`);
  }
  return fixes;
}
export function repairTrainingRules(weeks: any[], p: Profile, o: TOpts = {}): string[] {
  const fixes: string[] = [];
  const inR = (date: string) => !o.from || date >= o.from;
  const keep = (s: any) => !!(o.keep && o.keep(s));
  const movable = (s: any, date: string) => !!s && !fixedS(s) && !keep(s) && inR(date);
  const races = racesOf(weeks, o.goals || []);
  const ageAt = (d: string) => ageOf(p, d);
  const minor = (d: string) => (ageAt(d) ?? 30) < 18;
  const noZ5 = (d: string) => { const a = ageAt(d); return a != null && (a < 18 || a >= 60); };

  // 1) Wettkampfwoche (A/B): keine Kraft, nichts Hartes außer kurzen Aktivierungen; Spiel 1-2 Tage vorher → Woche leichter
  for (const r of races.filter(x => x.priority !== 'C')) {
    let D = daysOf(weeks);
    for (const x of D) {
      const k = diffD(r.date, x.d.date); if (k >= 0 || k < -6 || !inR(x.d.date)) continue;
      for (const s of [...live(x.d)]) {
        if (!movable(s, x.d.date)) continue;
        if (s.sport === 'strength') { removeS(x.d, s); fixes.push(`${x.d.date}: ${s.title} entfällt (Wettkampfwoche ${r.name})`); continue; }
        if (hardS(s) && (isTestS(s) || !(hardMinutes(s) <= 12 && minOf(s) <= 50))) {
          const why = `Wettkampfwoche vor ${r.name}: nur locker mit kurzen Steigerungen, damit du frisch bist.`;
          const ctx = ctxOf(s); let nx: any = null;
          if (ctx && s.sport === 'run') { const e = W.runEasy(ctx, Math.min(35, Math.max(25, minOf(s))), { strides: 4 }); e.why = why; nx = { ...W.build(e), id: s.id }; }
          else nx = easyShortOf(s, Math.min(45, minOf(s)), why, x.w.phase);
          if (nx) { setS(x.d, s, nx); fixes.push(`${x.d.date}: ${s.title} → ${nx.title} (Wettkampfwoche)`); }
        }
      }
    }
    D = daysOf(weeks);
    const g = D.find(x => diffD(x.d.date, r.date) >= 1 && diffD(x.d.date, r.date) <= 2 && live(x.d).some(isGame));
    if (g && !g.w.gameLight && inR(g.d.date)) {
      g.w.gameLight = true;
      for (const x of D.filter(y => y.w === g.w && inR(y.d.date) && y.d.date < r.date)) for (const s of [...live(x.d)]) {
        if (!movable(s, x.d.date) || !s.spec || s.stage || isTestS(s) || minOf(s) < 30) continue;
        const nx = scaled(s, 0.8); if (nx && nx.plannedMinutes < minOf(s)) setS(x.d, s, nx);
      }
      const hint = `${live(g.d).find(isGame).title} am ${fmt(g.d.date)} kurz vor ${r.name}: Die Woche ist leichter geplant. Im Spiel nur kurz spielen oder aussetzen, damit du frisch an den Start gehst.`;
      if (!String(g.w.important || '').includes(hint)) g.w.important = [g.w.important, hint].filter(Boolean).join(' ');
      fixes.push(`Woche ${g.w.weekNumber}: leichter (Spiel kurz vor ${r.name})`);
    }
  }
  // 1b) Auftrag 39: Tests nach einem Wettkampf. Zählt der Wettkampf als Test dieser Sportart → normale lockere Einheit statt Test;
  //     sonst den Test hinter die 2 Wochen schieben (Tausch mit einer lockeren Einheit derselben Sportart, Tag 15-35), geht das nicht → locker.
  for (const r of races) {
    const rs = raceTestSports(r);
    const D = daysOf(weeks);
    D.forEach((x, i) => {
      const k = diffD(r.date, x.d.date); if (k < 1 || k > RACE_TEST_COUNTS || !inR(x.d.date)) return;
      for (const s of [...live(x.d)].filter((y: any) => isTestS(y) && !pinnedS(y))) {
        if (!movable(s, x.d.date)) continue;
        const counted = rs.includes(s.sport);
        if (k > RACE_TEST_DAYS && !counted) continue;
        if (!counted) {
          // Zieltag: außer der getauschten Einheit nichts Hartes, Nachbartage nicht hart (der Test ersetzt dort z. B. die Schlüsseleinheit)
          const free = (j: number, z: any) => { const pv = at(D, j, -1), nx = at(D, j, 1); return !live(D[j].d).some((y: any) => y !== z && hardS(y)) && !(pv && hardDay(pv.d)) && !(nx && (hardDay(nx.d) || eventDay(nx.d))); };
          let done = false;
          for (let j = i + 1; j < D.length && !done; j++) {
            const kk = diffD(r.date, D[j].d.date); if (kk <= RACE_TEST_DAYS) continue; if (kk > 35) break;
            const z = live(D[j].d).find((y: any) => y.sport === s.sport && movable(y, D[j].d.date) && !isTestS(y) && !isLongS(y) && !pinnedS(y));
            if (!z || !free(j, z)) continue;
            // die getauschte Einheit kommt in die Tage nach dem Wettkampf: dort nur locker
            const back = hardS(z) ? easyShortOf(z, minOf(z), `Getauscht mit ${s.title} (2 Wochen nach ${r.name} kein Test): hier nur locker.`, x.w.phase) : z;
            if (!back) continue;
            removeS(x.d, s); removeS(D[j].d, z); addS(D[j].d, s); addS(x.d, back === z ? z : { ...back, id: z.id });
            fixes.push(`${x.d.date}: ${s.title} → ${D[j].d.date} (2 Wochen nach ${r.name} kein Test)`); done = true;
          }
          if (done) continue;
        }
        const why = counted ? `${r.name} zählt als Test (${SPORT_DE[s.sport] || s.sport}); der nächste Test kommt im 8-Wochen-Rhythmus.` : `In den 2 Wochen nach ${r.name} kein Test – der Körper erholt sich noch, das Ergebnis wäre zu schlecht.`;
        // Schwimmen: die nächste normale Schwimmeinheit als Vorlage (passt zur Kraul-Lernstufe; „Grundlage 1.500 m“ wäre für Lernende zu viel)
        const swimLike = s.sport === 'swim' ? D.map(y => ({ y, k: Math.abs(diffD(x.d.date, y.d.date)) })).filter(o => o.k > 0 && o.k <= 10)
          .flatMap(o => live(o.y.d).filter((z: any) => z.sport === 'swim' && !isTestS(z) && !hardS(z) && z.spec).map((z: any) => ({ z, k: o.k }))).sort((a, b) => a.k - b.k)[0] : null;
        const nx = swimLike ? { ...JSON.parse(JSON.stringify(swimLike.z)), ruleNote: why } : easyShortOf(s, minOf(s), why, x.w.phase);
        if (nx) { setS(x.d, s, { ...nx, id: s.id, ...(counted ? {} : { droppedTest: r.date }) }); /* Auftrag 40 (Vorschlag 8): Merker für den Coach-Hinweis mit neuem Termin */ fixes.push(`${x.d.date}: ${s.title} → ${nx.title} (${counted ? 'Wettkampf zählt als Test' : 'nach dem Wettkampf kein Test'})`); }
      }
    });
  }
  // 2) Tage nach einem Wettkampf: locker und kurz, nichts Langes, nichts Hartes
  for (const r of races) {
    const after = r.type ? easyAfterDays(r.type) : 3;
    for (const x of daysOf(weeks)) {
      const k = diffD(r.date, x.d.date); if (k <= 0 || k > after || !inR(x.d.date)) continue;
      const cap = k <= 2 ? 45 : 60;
      for (const s of [...live(x.d)]) {
        if (!movable(s, x.d.date)) continue;
        // Lernstufen (Kraul lernen) bleiben, werden aber kürzer (Ein-/Ausschwimmen, Brust)
        if (s.stage) { if (s.sport === 'swim' && minOf(s) > cap) { let nx = scaled(s, cap / minOf(s) * 0.95); for (let g = 0; g < 4 && nx && nx.plannedMinutes > cap; g++) nx = scaled(nx, cap / nx.plannedMinutes * (0.88 - 0.05 * g)) || nx; /* Auftrag 20: Pausen skalieren nicht ganz mit, bis unter die Grenze */ if (nx && nx.plannedMinutes < minOf(s)) { setS(x.d, s, { ...nx, ruleNote: `${k} Tag${k === 1 ? '' : 'e'} nach ${r.name}: kürzer.` }); fixes.push(`${x.d.date}: ${s.title} kürzer (nach ${r.name})`); } } continue; }
        if (hardS(s) || isLongS(s) || (minOf(s) > cap && s.sport !== 'strength')) {
          const nx = easyShortOf(s, Math.min(cap, minOf(s)), `${k} Tag${k === 1 ? '' : 'e'} nach ${r.name}: nur locker und kurz, der Körper erholt sich vom Wettkampf.`, x.w.phase);
          if (nx) { setS(x.d, s, nx); fixes.push(`${x.d.date}: ${s.title} → ${nx.title} (nach ${r.name})`); } else { removeS(x.d, s); fixes.push(`${x.d.date}: ${s.title} entfällt (nach ${r.name})`); }
        }
      }
    }
  }
  // 3) Erholungswoche: keine Intervalle (Tests bleiben)
  for (const w of weeks) if (w.isRecoveryWeek) for (const d of w.days || []) for (const s of [...live(d)]) {
    if (!movable(s, d.date) || !ownHard(s) || !s.spec || s.stage) continue;
    const nx = { ...easyOf(s, w.phase), ...(isLongS(s) ? { long: true } : {}), ruleNote: 'Erholungswoche: keine Intervalle.' }; setS(d, s, nx); fixes.push(`${d.date}: ${s.title} locker (Erholungswoche)`);
  }

  // Platzieren: darf s an Tag j liegen? (für Verschieben)
  const canPlace = (D: DayRef[], s: any, j: number, opt: { noRest?: boolean; allowNear?: boolean } = {}): boolean => {
    const x = D[j]; const d = x.d; if (!inR(d.date)) return false;
    const L = live(d);
    if (opt.noRest && !L.length) return false;
    if (L.some((y: any) => y.race)) return false;
    if (o.dayCap && dayMin(d) - L.filter((y: any) => y.sport === 'football').reduce((a: number, y: any) => a + minOf(y), 0) + minOf(s) > o.dayCap(d.date)) return false;
    if (o.allowed && !o.allowed(s, d.date)) return false;
    const sp = isBrick(s) ? 'run' : s.sport;
    if (L.some((y: any) => (isBrick(y) ? 'run' : y.sport) === sp)) return false;
    const ss = sportsOf(d); ss.add(sp); if (ss.size > 2) return false;
    if (L.filter((y: any) => !y.race).length >= 2) return false;
    const pv = at(D, j, -1), nx = at(D, j, 1);
    const sameNear = (y: DayRef | null) => !!y && live(y.d).some((z: any) => z !== s && !isBrick(z) && (z.sport === 'strength' && s.sport === 'strength' ? (!z.area || !s.area || z.area === s.area) : z.sport === s.sport && !z.race));
    if (s.sport !== 'football' && !opt.allowNear && (sameNear(pv) || sameNear(nx))) return false;
    if (opt.allowNear && [pv, nx].some(y => !!y && live(y.d).some((z: any) => z.sport === s.sport && (hardS(z) || isLongS(z))))) return false;
    const gameDay = L.some(isGame);
    if (gameDay && (hardS(s) || isLongS(s) || legsS(s) || (s.sport === 'strength' && minOf(s) > 30))) return false;
    if (hardS(s)) { if (hardDay(d) || (pv && hardDay(pv.d)) || (nx && (hardDay(nx.d) || eventDay(nx.d)))) return false; }
    if (pv && !okAfterBig(s, bigDay(pv.d))) return false;
    if (isLongS(s) && nx && eventDay(nx.d)) return false;
    // keine zwei langen Einheiten an einem Tag; wird der Tag dadurch groß, muss der Tag danach dazu passen
    if (isLongS(s) && L.some(isLongS)) return false;
    if (dayMin(d) + minOf(s) > 150 && nx && live(nx.d).some((y: any) => !fixedS(y) && !okAfterBig(y, { big: true, longSport: null }))) return false;
    if (s.sport === 'strength' && nx && (hardDay(nx.d) || eventDay(nx.d)) && !(s.spec && (s.spec.exercises || []).every((e: any) => /leicht/.test(e.note || '')))) return false;
    if (legsS(s)) { const bad = (y: DayRef | null) => !!y && live(y.d).some((z: any) => z.race || isGame(z) || (isLongS(z) && z.sport === 'run')); if (bad(x) || bad(nx)) return false; }

    return true;
  };
  const moveTo = (from: any, to: any, s: any) => { removeS(from, s); addS(to, s); };
  /* Großen Tag verkleinern (Koppellauf weg, lange Ausfahrt → lockere Ausfahrt bis 75 min), damit am Tag danach ein Test oder die
     Lauf-Qualität vor dem Laufziel stattfinden kann. true: der Tag ist danach kein großer Tag mehr. */
  const shrinkDay = (x: DayRef, why: string): boolean => {
    const pl = live(x.d);
    if (pl.some((y: any) => (isLongS(y) || isBrick(y) || minOf(y) > 75) && !movable(y, x.d.date))) return false;
    for (const y of [...pl]) {
      if (isBrick(y)) { removeS(x.d, y); fixes.push(`${x.d.date}: ${y.title} entfällt (${why})`); }
      else if ((isLongS(y) || minOf(y) > 75) && y.sport !== 'run') { const e = easyShortOf(y, Math.min(75, minOf(y)), `Lockerer und kürzer: ${why}.`, x.w.phase); if (e) { setS(x.d, y, e); fixes.push(`${x.d.date}: ${y.title} → ${e.title} (${why})`); } }
    }
    return !bigDay(x.d).big;
  };
  const goalWeek = (w: any) => o.runQualityOk !== false && races.some(r => isRunGoal(r.type) && r.priority !== 'C' && (() => { const k = Math.floor(diffD(w.startDate, r.date) / 7); return k >= 1 && k <= 7; })()) && !w.isRecoveryWeek && w.phase !== 'race';
  const protectedS = (s: any, w: any) => isTestS(s) && hardS(s) || pinnedS(s) || (s.sport === 'run' && hardS(s) && goalWeek(w) && RUN_Q.has((s.spec && s.spec.kind) || ''));

  // 5) Lauf-Qualität vor einem Laufziel (letzte 7 Wochen, jede normale Woche): lockerer Lauf ohne harten Nachbartag → Schwelle bzw.
  //    Wettkampftempo; geht das nicht, Qualität im langen Lauf (Tag davor dann ohne lange Ausfahrt und ohne Koppel). Das Budget harter
  //    Einheiten bleibt: notfalls wird eine harte Einheit einer anderen Sportart locker.
  // vor einem Laufziel (letzte 8 Wochen) kein Koppellauf: der lange Lauf am Tag danach hat Vorrang
  for (const r of races.filter(x => isRunGoal(x.type) && x.priority !== 'C')) for (const w of weeks) {
    const k = Math.floor(diffD(w.startDate, r.date) / 7); if (k < 0 || k > 8) continue;
    for (const d of w.days || []) for (const s of [...live(d)]) if (isBrick(s) && movable(s, d.date)) { removeS(d, s); fixes.push(`${d.date}: ${s.title} entfällt (vor ${r.name} hat der lange Lauf Vorrang)`); }
  }
  const clearGap = (w: any) => { if (!w.qualityGap) return; const g = w.qualityGap; w.important = (w.important || '').split(g)[0].trim() || undefined; delete w.qualityGap; void g; };
  if (o.runQualityOk !== false) for (const r of races.filter(x => isRunGoal(x.type) && x.priority !== 'C')) {
    let qn = 0;
    for (const w of weeks) {
      const k = Math.floor(diffD(w.startDate, r.date) / 7);
      if (k < 1 || k > 7 || w.isRecoveryWeek || w.phase === 'race' || w.partial || w.entry || w.returnWeek || (o.from && w.startDate < o.from)) continue;
      const D = daysOf(weeks); const idx = (d: any) => D.findIndex(y => y.d === d);
      const runs = (w.days || []).flatMap((d: any) => live(d).filter((s: any) => s.sport === 'run' && !s.race && !isBrick(s)).map((s: any) => ({ d, s })));
      if (runs.some(({ s }: any) => s.stage)) continue;
      const have = runs.find(({ s }: any) => hardS(s) && RUN_Q.has((s.spec && s.spec.kind) || (isTestS(s) ? 'test' : '')));
      if (have) {
        // die Qualität liegt nach einem großen Tag: den Tag davor verkleinern, sonst würde sie gleich wieder locker
        const i = idx(have.d); const pv = i >= 0 ? at(D, i, -1) : null;
        if (pv && bigDay(pv.d).big) shrinkDay(pv, `Tag vor ${isTestS(have.s) ? 'dem Test' : 'dem Qualitätslauf'} für ${r.name}`);
        clearGap(w); qn++; continue;
      }
      const ph = (w.phase === 'base' ? 'build' : w.phase) as any;
      const rq00 = K.runQualityStep(ph, r.type as GoalType, qn, minor(w.startDate), { noZ5: noZ5(w.startDate), level: levelOf(p), baseWeek: 4 });
      // Auftrag 19: vor dem Laufziel zählt nur Schwelle oder Wettkampftempo; eine lockere Form der Bibliothek (Tempowechsel, Progression) wird Schwelle
      const rq0 = rq00 && !RUN_Q.has(rq00.kind || '') ? K.thresholdQuality(r.type as GoalType, qn, { noZ5: noZ5(w.startDate) }) : rq00;
      if (!rq0) continue;
      const fitQ = (room: number) => { const q = { ...rq0 }; while (q.reps > 1 && q.reps * q.min + (q.reps - 1) * q.rest > room) q.reps--; if (q.reps * q.min > room) q.min = Math.max(5, Math.floor(room / 5) * 5); return q; };
      // Auftrag 19: auch kein längerer Lauf (über 46 min) am Nachbartag; kurze lockere Läufe daneben werden begründet (siehe unten)
      const runNear = (y: DayRef | null) => !!y && live(y.d).some((z: any) => z.sport === 'run' && !z.race && !isBrick(z) && !z.adjacentOk && minOf(z) > 46);
      // Auftrag 36: nie in die lockeren Tage direkt nach einem Wettkampf (vorher: 10-km-Rennen Sa, Plan ab Mo, Di Schwellen-Intervalle)
      // Auftrag 52: auch nie in die 6 Tage vor einem A/B-Wettkampf (Regel „Wettkampfwoche“; vorher machte diese Korrektur den Lauf wieder hart,
      // den die Wettkampfwoche gerade locker gemacht hatte – B-Ziele haben seit Auftrag 52 ein kürzeres Tapering)
      const afterRaceDay = (date: string) => races.some(rr => { const kk = diffD(rr.date, date); return (kk > 0 && kk <= (rr.type ? easyAfterDays(rr.type) : 3)) || (rr.priority !== 'C' && kk < 0 && kk >= -6); });
      const freeAround = (i: number) => { const pv = at(D, i, -1), nx = at(D, i, 1); return !afterRaceDay(D[i].d.date) && !hardDay(D[i].d) && !(pv && (hardDay(pv.d) || bigDay(pv.d).big)) && !(nx && (hardDay(nx.d) || eventDay(nx.d))) && !runNear(pv) && !runNear(nx); };
      let placed: { d: any; s: any; nx: any } | null = null;
      // a) lockerer Lauf unter der Woche
      for (const { d, s } of runs) {
        if (!movable(s, d.date) || isLongS(s) || hardS(s) || !s.spec || minOf(s) < 30) continue;
        const i = idx(d);
        if (i < 0 || !freeAround(i)) continue;
        const room = Math.max(minOf(s), 45) - 25; const q = fitQ(room);
        let spec = K.runQuality(s.spec.ctx, q); if (W.totals(spec).min > Math.max(minOf(s), 45) + 5) spec = K.runQuality(s.spec.ctx, q, { short: true });
        if (W.totals(spec).min > Math.max(minOf(s), 45) + 10) continue;
        placed = { d, s, nx: { ...W.build({ ...spec, why: `${spec.why} ${k} Woche${k === 1 ? '' : 'n'} vor ${r.name}: einmal pro Woche im Schwellen- bzw. Wettkampftempo.` }), id: s.id, ruleNote: 'Lauf-Qualität vor dem Laufziel' } };
        break;
      }
      // b) im langen Lauf: Tag davor ohne lange Ausfahrt und Koppel, Tag danach kein Spiel/Wettkampf
      let sameDayDem: any[] = [];
      // Auftrag 19: Tempo im langen Lauf nur jede 2. Woche (nicht, wenn die Woche davor oder danach schon Tempo im langen Lauf hat)
      const wi = weeks.indexOf(w); const lqIn = (x: any) => !!x && (x.days || []).some((d: any) => live(d).some((y: any) => y.sport === 'run' && y.spec && y.spec.kind === 'longq' && (!!y.long || /^Lang/.test(y.title || ''))));
      if (!placed && !lqIn(weeks[wi - 1]) && !lqIn(weeks[wi + 1])) for (const { d, s } of runs.filter(({ s }: any) => isLongS(s) && !hardS(s) && s.spec)) {
        if (!movable(s, d.date) || afterRaceDay(d.date)) continue;
        const i = idx(d); const pv = at(D, i, -1), nx = at(D, i, 1);
        // harte Einheit einer anderen Sportart am selben Tag (eigene, kein Test): wird locker, der Lauf geht vor
        const hd = live(d).filter((x: any) => x !== s && hardS(x));
        const demOk = hd.length > 0 && hd.every((x: any) => ownHard(x) && x.sport !== 'run' && movable(x, d.date) && x.spec);
        if ((hardDay(d) && !demOk) || (nx && (hardDay(nx.d) || eventDay(nx.d))) || (pv && hardDay(pv.d))) continue;
        sameDayDem = demOk ? hd : [];
        // lange Ausfahrt und Koppel am Tag davor verkleinern (nur eigene Einheiten)
        if (pv && bigDay(pv.d).big && !shrinkDay(pv, `morgen ist der Qualitätslauf für ${r.name}`)) continue;
        // im langen Lauf Wettkampftempo (kontrolliert), nie Schwelle oder VO2max
        const q = rq0.zone > 3 ? (() => { const c = K.calmQuality(r.type as GoalType, qn, { noZ5: noZ5(w.startDate) }); const x = { ...c }; while (x.reps > 1 && x.reps * x.min + (x.reps - 1) * x.rest > minOf(s) - 25) x.reps--; return x; })() : fitQ(minOf(s) - 25);
        const b = W.build({ ...K.longRunWithQuality(s.spec.ctx, minOf(s), q), why: `${q.why} ${k} Woche${k === 1 ? '' : 'n'} vor ${r.name}: Qualität im langen Lauf, weil unter der Woche kein Lauftag ohne harten Nachbartag frei ist.` });
        if (b.plannedMinutes > minOf(s) + 1) { const b2 = W.build({ ...K.longRunWithQuality(s.spec.ctx, minOf(s) - 5, q), why: b.spec.why }); if (b2.plannedMinutes > minOf(s) + 1) continue; Object.assign(b, b2); }
        placed = { d, s, nx: { ...s, ...b, id: s.id, long: true, hard: true, ruleNote: 'Lauf-Qualität vor dem Laufziel (im langen Lauf)' } };
        break;
      }
      // c) wenig Umfang (nur kurze Läufe): ein kurzer Lauf wird zur kurzen Qualität (etwa 30 min), ein anderer lockerer Lauf der Woche
      //    wird um die Differenz kürzer oder fällt weg (Umfang bleibt gleich)
      if (!placed) for (const { d, s } of runs) {
        if (!movable(s, d.date) || isLongS(s) || hardS(s) || !s.spec || minOf(s) < 15) continue;
        const i2 = idx(d); if (i2 < 0 || !freeAround(i2)) continue;
        const q15 = qn % 2 === 0 ? { ...rq0, reps: 3, min: 3, rest: 2 } : { ...rq0, reps: 2, min: 5, rest: 2 };
        const spec = K.runQuality(s.spec.ctx, rq0.reps * rq0.min <= 15 ? fitQ(15) : q15, { short: true }); const add = W.totals(spec).min - minOf(s);
        const other = runs.filter((x: any) => x.s !== s && movable(x.s, x.d.date) && !hardS(x.s) && !isLongS(x.s) && x.s.spec).sort((a: any, b: any) => minOf(b.s) - minOf(a.s))[0];
        if (add > 0 && !other) continue;
        placed = { d, s, nx: { ...W.build({ ...spec, why: `${spec.why} ${k} Woche${k === 1 ? '' : 'n'} vor ${r.name}: einmal pro Woche im Wettkampftempo, kurz gehalten.` }), id: s.id, ruleNote: 'Lauf-Qualität vor dem Laufziel' } };
        if (add > 0 && other) { if (minOf(other.s) - add >= 15) { const nx2 = scaled(other.s, (minOf(other.s) - add) / minOf(other.s)); if (nx2) setS(other.d, other.s, nx2); } else { removeS(other.d, other.s); fixes.push(`${other.d.date}: ${other.s.title} entfällt (Minuten für die Lauf-Qualität)`); } }
        break;
      }
      // d) Auftrag 19: kein Lauftag passt, aber ein anderer Tag ohne harten Nachbarn ist frei (oder hat nur Kraft): ein lockerer Lauf
      //    zieht dorthin und wird die Qualität; die Kraft von dem Tag tauscht mit dem alten Lauftag. Umfang bleibt gleich.
      if (!placed) for (const { d, s } of runs) {
        if (placed || !movable(s, d.date) || isLongS(s) || hardS(s) || !s.spec || minOf(s) < 15 || pinnedS(s)) continue;
        const q = fitQ(Math.max(minOf(s), 45) - 25);
        const spec = K.runQuality(s.spec.ctx, q, { short: minOf(s) < 40 });
        const qs = { ...W.build({ ...spec, why: `${spec.why} ${k} Woche${k === 1 ? '' : 'n'} vor ${r.name}: einmal pro Woche im Schwellen- bzw. Wettkampftempo.` }), id: s.id, ruleNote: 'Lauf-Qualität vor dem Laufziel' };
        if (qs.plannedMinutes > Math.max(minOf(s), 45) + 10) continue;
        const i0 = idx(d);
        for (let j = 0; j < D.length && !placed; j++) {
          const y = D[j]; if (y.w !== w || y.d === d || !inR(y.d.date) || live(y.d).some((z: any) => z.sport === 'run' || z.race) || !freeAround(j)) continue;
          const side = live(y.d).filter((z: any) => z.sport === 'strength' && movable(z, y.d.date) && !pinnedS(z));
          const saveY = y.d.sessions, saveD = d.sessions;
          removeS(d, s); side.forEach((z: any) => removeS(y.d, z));
          const ok = canPlace(D, qs, j);
          if (ok) {
            addS(y.d, qs); placed = { d: y.d, s: qs, nx: qs }; fixes.push(`${s.title}: ${d.date} → ${y.d.date} als Lauf-Qualität`);
            // Kraft von dem Tag: lieber auf den alten Lauftag, sonst einen anderen passenden Tag der Woche, sonst fällt sie diese Woche weg
            for (const z of side) {
              const js = [i0, ...D.map((_, k) => k).filter(k => D[k].w === w && k !== i0 && k !== j)];
              const t = js.find(k => canPlace(D, z, k));
              if (t != null) { addS(D[t].d, z); fixes.push(`${z.title}: ${y.d.date} → ${D[t].d.date} (Platz für die Lauf-Qualität)`); }
              else fixes.push(`${y.d.date}: ${z.title} entfällt (Lauf-Qualität vor ${r.name} geht vor)`);
            }
          }
          else { y.d.sessions = saveY; d.sessions = saveD; }
        }
      }
      // e) Auftrag 52: bei Konflikten gewinnt die Zielsportart – liegt neben einem lockeren Lauf nur eine eigene harte Einheit einer anderen
      //    Sportart (kein Spiel, kein Test, nicht fest), wird sie locker und der Lauf wird die Qualität (vorher fehlte sie, z. B. Schwimm-
      //    Intervalle am Mittwoch zwischen zwei Lauftagen, Laufziel Marathon)
      if (!placed) for (const { d, s } of runs) {
        if (placed || !movable(s, d.date) || isLongS(s) || hardS(s) || !s.spec || minOf(s) < 30 || afterRaceDay(d.date)) continue;
        const i = idx(d); if (i < 0) continue;
        const nb = [at(D, i, -1), at(D, i, 1)].filter(Boolean) as DayRef[];
        const dem = nb.flatMap(y => live(y.d).filter((z: any) => ownHard(z) && z.sport !== 'run' && movable(z, y.d.date) && z.spec && !pinnedS(z)).map((z: any) => ({ y, z })));
        if (!dem.length) continue;
        const saves = dem.map(({ y }) => ({ y, ss: y.d.sessions }));
        for (const { y, z } of dem) setS(y.d, z, { ...easyOf(z, w.phase), ...(isLongS(z) ? { long: true } : {}), ruleNote: `Locker, damit Platz für die Lauf-Qualität vor ${r.name} ist.` });
        const room = Math.max(minOf(s), 45) - 25; const q = fitQ(room);
        let spec = K.runQuality(s.spec.ctx, q); if (W.totals(spec).min > Math.max(minOf(s), 45) + 5) spec = K.runQuality(s.spec.ctx, q, { short: true });
        if (!freeAround(i) || W.totals(spec).min > Math.max(minOf(s), 45) + 10) { saves.forEach(({ y, ss }) => { y.d.sessions = ss; }); continue; }
        dem.forEach(({ y, z }) => fixes.push(`${y.d.date}: ${z.title} locker (Lauf-Qualität vor ${r.name} geht vor)`));
        placed = { d, s, nx: { ...W.build({ ...spec, why: `${spec.why} ${k} Woche${k === 1 ? '' : 'n'} vor ${r.name}: einmal pro Woche im Schwellen- bzw. Wettkampftempo.` }), id: s.id, ruleNote: 'Lauf-Qualität vor dem Laufziel' } };
      }
      if (!placed) {
        // kein Tag ohne harten Nachbartag frei (z. B. nur Wochenende, Spiel am Samstag): ehrlich sagen statt die Regel zu brechen
        const why = `Kein Tempolauf vor ${r.name} diese Woche: kein Lauftag ohne Spiel oder harten Tag daneben.`;
        w.qualityGap = why;
        if (!(w.important || '').includes(why)) w.important = [w.important, why].filter(Boolean).join(' ');
        continue;
      }
      for (const x of sameDayDem) { setS(placed.d, x, { ...easyOf(x, w.phase), ...(isLongS(x) ? { long: true } : {}), ruleNote: `Locker: am selben Tag ist der Qualitätslauf vor ${r.name}.` }); fixes.push(`${placed.d.date}: ${x.title} locker (Qualitätslauf am selben Tag)`); }
      // Budget harter Einheiten: notfalls eine harte Einheit einer anderen Sportart locker
      const fixedHard = (w.days || []).filter((d: any) => live(d).some((s: any) => isGame(s) || (s.race && s.priority === 'C'))).length;
      const max = ownHardBudget(p, w.phase as any, w.startDate, 4, fixedHard);
      const ownH = (w.days || []).flatMap((d: any) => live(d).filter(ownHard).map((s: any) => ({ d, s })));
      if (ownH.length + 1 > max) {
        const dem = ownH.filter(({ d, s }: any) => s.sport !== 'run' && movable(s, d.date) && s.spec).sort((a: any, b: any) => minOf(a.s) - minOf(b.s))[0];
        if (!dem) continue;
        setS(dem.d, dem.s, { ...easyOf(dem.s, w.phase), ...(isLongS(dem.s) ? { long: true } : {}), ruleNote: `Locker, damit Platz für die Lauf-Qualität vor ${r.name} ist.` }); fixes.push(`${dem.d.date}: ${dem.s.title} locker (Lauf-Qualität vor ${r.name} geht vor)`);
      }
      setS(placed.d, placed.s, placed.nx); clearGap(w); qn++;
      { const D2 = daysOf(weeks); const i2 = D2.findIndex(y => y.d === placed!.d); for (const y of [at(D2, i2, -1), at(D2, i2, 1)]) if (y) live(y.d).forEach((z: any) => { if (z.sport === 'run' && !z.race && !hardS(z) && minOf(z) <= 46 && !z.adjacentOk) markExcuse(z, 'kurz und locker, am Tag daneben ist die Lauf-Qualität.'); }); }
      fixes.push(`${placed.d.date}: ${placed.s.title} → ${placed.nx.title} (${k} Woche${k === 1 ? '' : 'n'} vor ${r.name})`);
      // die Woche hat jetzt einen Qualitätslauf: langer Lauf mit Tempo daneben wird locker
      for (const { d, s } of (w.days || []).flatMap((d: any) => live(d).filter((s: any) => s.sport === 'run' && s.spec && s.spec.kind === 'longq' && s !== placed!.nx).map((s: any) => ({ d, s }))))
        if (movable(s, d.date) && placed.nx.spec.kind !== 'longq') { setS(d, s, { ...easyOf(s, w.phase), long: true }); fixes.push(`${d.date}: ${s.title} locker (Qualität schon unter der Woche)`); }
    }
  }

  // 4) höchstens 2 Sportarten pro Tag (Koppellauf zählt als Laufen): eine Einheit verschieben, sonst den Koppellauf, sonst die kürzeste lockere weglassen
  for (let guard = 0; guard < 3; guard++) {
    const D = daysOf(weeks); let changed = false;
    for (let i = 0; i < D.length; i++) {
      const { w, d } = D[i]; if (!inR(d.date) || sportsOf(d).size <= 2 || raceSimDay(d) || live(d).some((s: any) => isBrick(s) && pinnedS(s))) continue;
      const cand = live(d).filter((s: any) => movable(s, d.date) && !pinnedS(s) && !isLongS(s) && !isBrick(s)).sort((a: any, b: any) => +hardS(a) - +hardS(b) || minOf(a) - minOf(b));
      let done = false;
      for (const s of cand) {
        const js = D.map((y, j) => ({ y, j })).filter(({ y, j }) => y.w === w && j !== i).sort((a, b) => Math.abs(a.j - i) - Math.abs(b.j - i));
        const t = js.find(({ j }) => canPlace(D, s, j, { noRest: true })) || js.find(({ j }) => canPlace(D, s, j));
        if (t) { moveTo(d, t.y.d, s); fixes.push(`${s.title}: ${d.date} → ${t.y.d.date} (höchstens 2 Sportarten pro Tag)`); done = true; break; }
      }
      if (!done) {
        const br = live(d).find((s: any) => isBrick(s) && movable(s, d.date));
        const drop = br || live(d).filter((s: any) => movable(s, d.date) && !hardS(s) && !isLongS(s) && !isTestS(s)).sort((a: any, b: any) => minOf(a) - minOf(b))[0];
        if (drop) { removeS(d, drop); fixes.push(`${d.date}: ${drop.title} entfällt (höchstens 2 Sportarten pro Tag)`); done = true; }
      }
      if (done) { changed = true; break; }
    }
    if (!changed) break;
  }

  // 6) Nach einem großen Tag: kein langer oder harter Lauf, sondern locker und kürzer (Koppel-Woche: Sonntag etwa 65 % des langen Laufs)
  { const D = daysOf(weeks);
    for (let i = 0; i < D.length - 1; i++) {
      const b0 = bigDay(D[i].d); const nx = at(D, i, 1); if (!b0.big || !nx || !inR(nx.d.date)) continue;
      // Test oder Lauf-Qualität vor dem Laufziel am Tag danach: lieber den großen Tag verkleinern
      // Auftrag 53 (Vorschlag AN): ein fest eingeplanter Koppellauf bleibt, wenn der Lauf am Tag danach nur „fest“ ist (kein Test, keine
      // Qualität vor einem Laufziel) – der Lauf wird dann wie in jeder Koppel-Woche locker und kürzer (unten). Vorher fiel der Koppellauf
      // vor dem Triathlon weg, der Grund hieß fälschlich „Qualitätslauf vor dem Laufziel“. Gleiches gilt für die Generalprobe (Wettkampf-Simulation).
      const runGoalQ = (s: any) => s.sport === 'run' && hardS(s) && goalWeek(nx.w) && RUN_Q.has((s.spec && s.spec.kind) || '');
      const brickPinned = live(D[i].d).some((s: any) => isBrick(s) && pinnedS(s)) || raceSimDay(D[i].d);
      const guards = live(nx.d).filter((s: any) => protectedS(s, nx.w) && movable(s, nx.d.date) && !(brickPinned && !(isTestS(s) && hardS(s)) && !runGoalQ(s)));
      if (guards.length && shrinkDay(D[i], `morgen ist ${guards.some(isTestS) ? 'ein Test' : guards.some(runGoalQ) ? 'der Qualitätslauf vor dem Laufziel' : 'ein fest eingeplanter Lauf'}`)) continue;
      const b = bigDay(D[i].d); if (!b.big) continue;
      for (const s of [...live(nx.d)]) {
        if (!movable(s, nx.d.date) || s.stage || okAfterBig(s, b)) continue;
        if (b.longSport && b.longSport !== s.sport && isLongS(s) && hardS(s) && s.spec) { const e = { ...easyOf(s, nx.w.phase), long: true, ruleNote: 'Lange Einheit nach einer langen Einheit am Vortag: locker, ohne Tempo.' }; setS(nx.d, s, e); fixes.push(`${nx.d.date}: ${s.title} locker (Tag nach der langen Einheit)`); continue; }
        const brick = live(D[i].d).some(isBrick);
        const why = brick ? 'Koppel-Woche: am Tag nach Rad und Koppellauf locker und kürzer (etwa 2/3 des langen Laufs).' : `Am Tag nach einem langen Tag (${dayMin(D[i].d)} min) nur locker und kurz.`;
        {
          const target = Math.min(minOf(s), s.sport === 'run' ? Math.max(30, r5(minOf(s) * (isLongS(s) ? 0.65 : 0.8))) : Math.min(60, minOf(s)));
          const e = easyShortOf(s, Math.min(target, s.sport === 'run' ? 75 : 60), why, nx.w.phase);
          if (e) { setS(nx.d, s, e); fixes.push(`${nx.d.date}: ${s.title} → ${e.title} (Tag nach langem Tag)`); }
        }
      }
    }
  }
  // 7) lange Einheiten: passend zum Ziel, höchstens +10 min (Rad +15 min) pro Woche
  fixes.push(...capLongSessions(weeks, p, o));
  // 8) Kraft: Beine nie am oder vor Spiel, Wettkampf, langem Lauf (verschieben, sonst Rumpf statt Beine); am Spieltag höchstens 30 min
  { const D = daysOf(weeks);
    for (let i = 0; i < D.length; i++) {
      const { w, d } = D[i]; if (!inR(d.date)) continue;
      const bad = (y: DayRef | null) => !!y && live(y.d).some((z: any) => z.race || isGame(z) || (isLongS(z) && z.sport === 'run'));
      for (const s of [...live(d).filter(legsS)]) {
        if (!movable(s, d.date) || !(bad(D[i]) || bad(at(D, i, 1)))) continue;
        const js = D.map((y, j) => ({ y, j })).filter(({ y, j }) => y.w === w && j !== i);
        const t = js.find(({ j }) => canPlace(D, s, j, { noRest: true }));
        if (t) { moveTo(d, t.y.d, s); fixes.push(`${s.title}: ${d.date} → ${t.y.d.date} (Kraft Beine nicht vor Spiel/Wettkampf/langem Lauf)`); continue; }
        const nx = { ...W.build({ ...W.strengthArea('core', { setup: p.strengthSetup, minutes: Math.min(30, minOf(s)), why: 'Rumpf statt Beine: am Tag davor oder danach ist ein Spiel, Wettkampf oder langer Lauf.' }) }), id: s.id, ...(s.adjacentOk ? { adjacentOk: s.adjacentOk } : {}) };
        setS(d, s, nx); fixes.push(`${d.date}: ${s.title} → ${nx.title} (keine Beine vor Spiel/Wettkampf/langem Lauf)`);
      }
      if (live(d).some(isGame)) for (const s of [...live(d).filter((y: any) => y.sport === 'strength')]) {
        if (!movable(s, d.date)) continue;
        let nx = minOf(s) > 30 ? scaled(s, 28 / minOf(s)) : { ...s };
        if (!nx) nx = { ...s };
        const tip = 'Am Spieltag kurz halten (höchstens 30 min) und nicht direkt vor dem Spiel: vormittags oder nach dem Spiel.';
        if (!String(nx.description || '').includes(tip)) nx = { ...nx, description: `${nx.description || ''}\n${tip}`.trim(), tip };
        setS(d, s, nx); if (minOf(s) > 30) fixes.push(`${d.date}: ${s.title} → ${nx.plannedMinutes} min (Spieltag)`);
      }
    }
  }
  // 9) harte Tage: nicht hintereinander, nicht vor Spiel oder Wettkampf, Tests nicht neben Spiel/Wettkampf
  for (let guard = 0; guard < 6; guard++) {
    const D = daysOf(weeks); let changed = false;
    const flex = (y: DayRef) => live(y.d).filter((s: any) => hardS(s) && movable(s, y.d.date) && !pinnedS(s) && s.spec && !s.stage);
    for (let i = 0; i < D.length && !changed; i++) {
      const x = D[i]; if (!inR(x.d.date) || !flex(x).length) continue;
      const nx = at(D, i, 1), pv = at(D, i, -1);
      // vor Spiel/Wettkampf: dieser Tag; zwei harte Tage: der spätere, wenn er sich ändern lässt; nach festem hartem Tag: dieser Tag
      let target: DayRef | null = null;
      if (nx && eventDay(nx.d)) target = x;
      else if (nx && hardDay(nx.d)) target = flex(nx).length ? nx : x;
      else if (pv && hardDay(pv.d) && !flex(pv).length) target = x;
      else if (pv && eventDay(pv.d) && flex(x).some(isTestS)) target = x;
      if (!target) continue;
      const s = flex(target).sort((a: any, b: any) => +isTestS(b) - +isTestS(a))[0];
      if (!s) continue;
      const ti = D.indexOf(target);
      if (isTestS(s)) {
        // Test an einen anderen Tag der Woche (gleiche Sportart, frei von harten Nachbarn), sonst locker
        const js = D.map((y, j) => ({ y, j })).filter(({ y, j }) => y.w === target.w && j !== ti);
        let moved = false;
        for (const { y, j } of js) {
          const same = live(y.d).find((z: any) => z.sport === s.sport && movable(z, y.d.date) && !hardS(z) && !isLongS(z));
          if (!same) continue;
          const pj = at(D, j, -1), nj = at(D, j, 1);
          if (hardDay(y.d) && !live(y.d).filter(hardS).every((z: any) => z === same)) continue;
          if ((pj && pj !== target && hardDay(pj.d)) || (nj && nj !== target && (hardDay(nj.d) || eventDay(nj.d))) || (pj && eventDay(pj.d)) || (pj && bigDay(pj.d).big)) continue;
          setS(y.d, same, s); setS(target.d, s, same); fixes.push(`${s.title}: ${target.d.date} → ${y.d.date} (nicht neben Spiel, Wettkampf oder harter Einheit)`); moved = true; break;
        }
        if (!moved) { const e = easyShortOf(s, minOf(s), 'Test verschoben: direkt neben einem Spiel, Wettkampf oder harten Tag liefert er keine guten Werte.', target.w.phase); if (e) { setS(target.d, s, e); fixes.push(`${target.d.date}: ${s.title} → ${e.title} (Test nicht neben Spiel/Wettkampf)`); } else continue; }
      } else { setS(target.d, s, { ...easyOf(s, target.w.phase), ...(isLongS(s) ? { long: true } : {}), ruleNote: 'Locker: der Tag daneben ist hart (Spiel, Wettkampf oder harte Einheit).' }); fixes.push(`${target.d.date}: ${s.title} locker (harter Tag daneben)`); }
      changed = true;
    }
    if (!changed) break;
  }
  // 10) unter 18: Wochenstunden höchstens so viele wie das Alter (Auftrag 22: am Ende noch einmal, weil spätere Schritte Minuten hinzufügen)
  const teenCap = () => { for (const w of weeks) {
    const age = ageOf(p, w.startDate); if (age == null || age >= 18 || !fullWeek(w, o.from)) continue;
    // Auftrag 22 (Zufallstest): Runden auf 5 min und Schwimmzeit aus Metern ließen die Woche nach einem Durchgang knapp über der Grenze –
    // deshalb bis zu 4 Durchgänge, jedes Mal mit dem neuen Stand
    let did = false;
    for (let pass = 0; pass < 4; pass++) {
      const all = (w.days || []).flatMap((d: any) => live(d).filter((s: any) => !s.race).map((s: any) => ({ d, s })));
      const tot = all.reduce((a: number, { s }: any) => a + minOf(s), 0); if (tot <= age * 60) break;
      const flex = all.filter(({ d, s }: any) => movable(s, d.date) && s.spec && !s.stage && !isTestS(s));
      const flexMin = flex.reduce((a: number, { s }: any) => a + minOf(s), 0); if (!flexMin) break;
      const f = Math.max(0.5, 1 - (tot - age * 60 + 5 + pass * 5) / flexMin);
      let any = false;
      for (const { d, s } of flex) { const nx = scaled(s, f); if (nx && nx.plannedMinutes < minOf(s)) { setS(d, s, nx); any = true; } }
      // kurze Einheiten lassen sich kaum kürzen (ganze Bahnen, Mindestdauer): dann die längste stärker kürzen, sonst die kürzeste lockere weglassen
      if (!any) { const big = [...flex].sort((x: any, y: any) => minOf(y.s) - minOf(x.s))[0]; for (let g = f - 0.1; g >= 0.5 && !any; g -= 0.1) { const nx = scaled(big.s, g); if (nx && nx.plannedMinutes < minOf(big.s)) { setS(big.d, big.s, nx); any = true; } } }
      // weglassen nur Kraft (Ausdauer-Einheiten zählen für die Mindest-Häufigkeit je Sportart)
      if (!any) { const small = flex.filter(({ s }: any) => s.sport === 'strength' && !hardS(s)).sort((x: any, y: any) => minOf(x.s) - minOf(y.s))[0]; if (small) { removeS(small.d, small.s); fixes.push(`${small.d.date}: ${small.s.title} entfällt (unter 18 höchstens ${age} h pro Woche)`); any = true; } }
      if (!any) break; did = true;
    }
    const msg = `Woche ${w.weekNumber}: kürzer (unter 18 höchstens ${age} h pro Woche)`;
    if (did && !fixes.includes(msg)) fixes.push(msg);
  } };
  teenCap();
  /* Minuten einer dazugekommenen Einheit bei den anderen Einheiten derselben Sportart der Woche abziehen (Umfang bleibt gleich): zuerst lockere,
     dann die lange (nie unter 2/3), zuletzt lockere Einheiten anderer Sportarten */
  const compensate = (w: any, add: any) => {
    let left = minOf(add);
    const pool = (w.days || []).flatMap((d: any) => live(d).map((x: any) => ({ d, x }))).filter(({ d, x }: any) => x !== add && x.id !== add.id && movable(x, d.date) && !pinnedS(x) && x.spec && !x.stage && !hardS(x) && !isTestS(x) && !isBrick(x) && !isLongS(x) && ['run', 'bike', 'swim'].includes(x.sport))
      .sort((a: any, b: any) => +(a.x.sport !== add.sport) - +(b.x.sport !== add.sport) || +isLongS(a.x) - +isLongS(b.x) || minOf(b.x) - minOf(a.x));
    for (const { d, x } of pool) {
      if (left < 5) break;
      const floor = isLongS(x) ? Math.ceil(minOf(x) * 0.67) : 25; const cut = Math.min(left, minOf(x) - floor); if (cut < 5) continue;
      const nx = scaled(x, (minOf(x) - cut) / minOf(x)); if (!nx || nx.plannedMinutes >= minOf(x)) continue;
      left -= minOf(x) - nx.plannedMinutes; setS(d, x, nx);
    }
  };
  // 10b) Auftrag 19: Mindest-Häufigkeit je Sportart nach dem Ziel des Zyklus (Laufziel ab 10 km 3×, wenig Zeit 2×; Triathlon je 2×).
  //      Fehlt eine Einheit: lockere, kurze Einheit an einem freien Tag; geht das nicht, ersetzt sie eine Nebeneinheit (2. Kraft, kurzes Rad).
  for (const w of weeks) {
    if (!fullWeek(w, o.from) || !normalFor(w)) continue;
    const mf = minFreqOf(w, p, races, o);
    const runwalk = (w.days || []).some((d: any) => live(d).some((s: any) => s.stage && s.stage.ladder === 'runwalk'));
    for (const [sp, n0] of Object.entries(mf) as [string, number][]) {
      // Gehen/Laufen-Stufen: die Zahl der Läufe richtet sich nach der Stufe (eine mehr wären +50 % Laufumfang)
      if (sp === 'run' && runwalk) continue;
      // schon als ehrliche Lücke markiert (z. B. Ruhetag mit Teamsport): nicht wieder auffüllen
      if ((w.freqGap || []).includes(sp)) continue;
      const need = freqByVolume(w, sp, Math.min(n0, feasibleDays(w, p, sp, o)));
      for (let guard = 0; guard < 3 && countSport(w, sp) + 0.01 < need; guard++) {
        const own = (w.days || []).flatMap((d: any) => live(d)).filter((x: any) => x.sport === sp && x.spec && !x.race && !isBrick(x));
        const near = own.length ? own : weeks.flatMap((x: any) => (x.days || []).flatMap((d: any) => live(d))).filter((x: any) => x.sport === sp && x.spec && !x.race && !isBrick(x));
        const proto = near.filter((x: any) => !hardS(x) && !isLongS(x))[0] || near[0];
        if (!proto) break;
        const why = `Mindestens ${Math.ceil(need)}× ${sp === 'run' ? 'Laufen' : sp === 'bike' ? 'Rad' : 'Schwimmen'} pro Woche für dein Ziel: kurz und locker.`;
        const mk = (min: number): any => {
          const ctx = proto.spec.ctx; let sp0: W.Spec;
          if (sp === 'run') sp0 = W.runEasy(ctx, min, { strides: 4 }); else if (sp === 'bike') sp0 = W.bikeEasy(ctx, min);
          else if (proto.stage || proto.spec.stage) sp0 = W.scaleSpec(JSON.parse(JSON.stringify(proto.spec)), Math.min(1, min / Math.max(1, minOf(proto))));
          else sp0 = W.swimNormal(ctx, 'endurance', min, w.phase, Math.max(25, ...proto.spec.steps.filter((x: any) => x.mode === 'crawl' || x.mode === 'pull').map((x: any) => x.m || 0)));
          sp0.why = why;
          const out = { ...W.build(sp0), id: `${proto.id || 'x'}-mf${w.weekNumber}-${guard}`, ruleNote: why }; return out;
        };
        const ns = mk(sp === 'bike' ? 45 : sp === 'swim' ? 40 : 35);
        const D = daysOf(weeks);
        const js = D.map((y, j) => ({ y, j })).filter(({ y }) => y.w === w && inR(y.d.date));
        let near0 = false;
        let t = js.find(({ j }) => canPlace(D, ns, j, { noRest: true })) || js.find(({ j }) => canPlace(D, ns, j)) || (() => { const x = js.find(({ j }) => canPlace(D, ns, j, { allowNear: true })); if (x) near0 = true; return x; })();
        if (t) { if (near0) markExcuse(ns, 'kurz und locker, damit die Woche genug ' + (sp === 'run' ? 'Läufe' : sp === 'bike' ? 'Radeinheiten' : 'Schwimmeinheiten') + ' für dein Ziel hat.'); addS(t.y.d, ns); compensate(w, ns); fixes.push(`${t.y.d.date}: ${ns.title} dazu (${why})`); continue; }
        // Nebeneinheit ersetzen: zweite Kraft, kurzes lockeres Rad (nicht die Sportart des Ziels), sonst eine dritte Einheit einer anderen Sportart
        const all = (w.days || []).flatMap((d: any) => live(d).map((x: any) => ({ d, x })));
        const cnt = (k: string) => all.filter(({ x }: any) => x.sport === k).length;
        const need2 = (k: string) => Math.max(1, Math.min((mf as any)[k] || 2, feasibleDays(w, p, k, o)));
        const side = all.filter(({ d, x }: any) => movable(x, d.date) && !pinnedS(x) && !hardS(x) && !isLongS(x) && !isTestS(x) && !isBrick(x) && (!x.stage || (cnt(x.sport) > need2(x.sport) && x.stage.ladder !== 'runwalk')) && x.sport !== sp
          && ((x.sport === 'strength' && cnt('strength') >= 2) || (x.sport === 'bike' && minOf(x) <= 60 && !(mf as any).bike) || (x.sport !== 'strength' && cnt(x.sport) > Math.max(1, Math.min((mf as any)[x.sport] || 2, feasibleDays(w, p, x.sport, o))))))
          .sort((a: any, b: any) => +(a.x.sport !== 'strength') - +(b.x.sport !== 'strength') || minOf(a.x) - minOf(b.x));
        let done = false;
        for (const { d, x } of side) {
          const keepS = [...d.sessions]; d.sessions = d.sessions.filter((y: any) => y !== x);
          const D2 = daysOf(weeks); const j = D2.findIndex(y => y.d === d);
          const ns2 = mk(Math.max(30, Math.min(sp === 'run' ? 45 : 60, minOf(x))));
          if (j >= 0 && (canPlace(D2, ns2, j) || (canPlace(D2, ns2, j, { allowNear: true }) && (markExcuse(ns2, 'kurz und locker, damit die Woche genug Einheiten für dein Ziel hat.'), true)))) { addS(d, ns2); if (minOf(ns2) > minOf(x)) compensate(w, { ...ns2, plannedMinutes: minOf(ns2) - minOf(x) }); fixes.push(`${d.date}: ${x.title} → ${ns2.title} (${why})`); done = true; break; }
          d.sessions = keepS;
        }
        if (!done) {
          // kein Platz (zu wenige Tage oder Zeit): ehrlich sagen statt die Woche zu überladen
          w.freqGap = [...new Set([...(w.freqGap || []), sp])];
          const t = `Diese Woche ${String(countSport(w, sp)).replace('.', ',')}× ${sp === 'run' ? 'Laufen' : sp === 'bike' ? 'Rad' : 'Schwimmen'} statt ${fmtN(need)}×${sp === 'run' && runCreditOf(w, p, races, o) ? ' (Teamsport zählt halb)' : ''}: an deinen Tagen ist kein Platz für eine weitere Einheit.`;
          if (!String(w.important || '').includes(t)) w.important = [w.important, t].filter(Boolean).join(' ');
          break;
        }
      }
    }
  }
  // 11) Ruhetage: mindestens 1 (unter 18 und Einsteiger 2) – einen Tag freimachen, Einheiten verschieben, sonst lockere weglassen.
  //     Was wegfällt, kostet: Minuten (Sportart des Zyklus-Ziels 1,5-fach, Lernstufen mehr), dazu ein Aufschlag, wenn die gewünschte Häufigkeit dann fehlt.
  const goalSport = (w: any) => { const t = cycleType(w, w.startDate, races, o); return isRunGoal(t) ? 'run' : t === 'bike_event' ? 'bike' : t === 'swim_goal' ? 'swim' : ''; };
  /* Minuten einer weggefallenen lockeren Einheit an eine andere lockere Einheit derselben Sportart in der Woche geben (Umfang bleibt) */
  const absorb = (w: any, from: any, s: any): string | null => {
    let left = minOf(s); if (!left || !s.spec || s.stage) return null;
    const got: string[] = [];
    // auf mehrere Einheiten derselben Sportart verteilen (je höchstens +60 %, Laufen höchstens 75 min, lange Einheiten bis +10 min)
    for (const d of (w.days || []).filter((x: any) => x !== from)) for (const y of [...live(d)]) {
      if (left < 5) break;
      if (y.sport !== s.sport || hardS(y) || isTestS(y) || y.stage || !y.spec || !movable(y, d.date) || isBrick(y) || y.adjacentOk || isLongS(y) || y.ruleNote) continue;
      { const D0 = daysOf(weeks); const k = D0.findIndex(x => x.d === d); const pv = k >= 0 ? at(D0, k, -1) : null; if (pv && bigDay(pv.d).big) continue; }
      const room0 = Math.min(minOf(y) * 0.6, y.sport === 'run' ? 75 - minOf(y) : Infinity);
      const cap = o.dayCap ? o.dayCap(d.date) - (dayMin(d) - live(d).filter((z: any) => z.sport === 'football').reduce((a: number, z: any) => a + minOf(z), 0)) : Infinity;
      const add = Math.floor(Math.min(left, room0, cap) / 5) * 5; if (add < 5) continue;
      const nx = scaled(y, (minOf(y) + add) / minOf(y)); if (!nx || nx.plannedMinutes <= minOf(y) || nx.plannedMinutes - minOf(y) > Math.min(left, cap) + 2 || (o.allowed && !o.allowed(nx, d.date))) continue;
      left -= nx.plannedMinutes - minOf(y); setS(d, y, nx); got.push(nx.title);
    }
    return got.length ? got.join(', ') : null;
  };
  const dropCost = (w: any, s: any, ignoreFreq = false) => { const n = (w.days || []).reduce((a: number, d: any) => a + live(d).filter((y: any) => y.sport === s.sport && !isBrick(y)).length, 0); const f = ((p.freq || {}) as any)[s.sport];
    // Auftrag 19: nie unter die Mindest-Häufigkeit der Sportart des Ziels (dann lieber eine Nebeneinheit oder Ruhetag nur alle 2 Wochen)
    if (!ignoreFreq && normalFor(w) && fullWeek(w, o.from)) { const mn = (minFreqOf(w, p, races, o, true) as any)[isBrick(s) ? 'run' : s.sport]; if (mn && countSport(w, isBrick(s) ? 'run' : s.sport) - (isBrick(s) ? 0.5 : 1) + 0.01 < freqByVolume(w, isBrick(s) ? 'run' : s.sport, Math.min(mn, feasibleDays(w, p, isBrick(s) ? 'run' : s.sport, o)))) return Infinity; }
    // Sportart des nächsten Ziels unter die Mindesthäufigkeit (z. B. nur noch 1 Lauf pro Woche vor dem Halbmarathon) wiegt am schwersten;
    const goal = goalSport(w) === s.sport;
    return minOf(s) * (goal ? 1.5 : 1) + (s.stage ? 200 : 0) + (f && n - 1 < f[0] ? (goal ? 250 : 60) : 0) + (n <= 1 ? 100 : 0) + (s.sport === 'run' && /Steigerung|Hügel|Fahrtspiel|Lauf-ABC/.test((s.title || '') + ' ' + (s.description || '')) ? 40 : 0); };
  type ROpt = { d: any; cost: number; pref: number; plan: () => void; label: string; drops: any[] };
  /* Nebeneinheit (Auftrag 19): zweite Kraft der Woche oder kurze lockere Einheit (bis 45 min) einer Sportart, die nicht die des nächsten Ziels ist */
  const sideS = (w: any, s: any) => { const n = (w.days || []).reduce((a: number, d: any) => a + live(d).filter((y: any) => y.sport === s.sport).length, 0);
    return (s.sport === 'strength' && n >= 2) || (s.sport !== 'strength' && !hardS(s) && !isLongS(s) && minOf(s) <= 45 && goalSport(w) !== s.sport && !(minFreqOf(w, p, races, o, true) as any)[s.sport]); };
  /* Auftrag 19 (letzter Ausweg mit Teamsport, relaxed): die harte Einheit einer Sportart, die nicht die des nächsten Ziels ist, fällt weg und ihre
     Qualität wandert als Block in die lange Einheit derselben Sportart (z. B. Rad-Intervalle Mi → Sweet-Spot-Block in der langen Ausfahrt Sa) */
  const moveQualityIntoLong = (w: any, s: any, apply: boolean): boolean => {
    if (!hardS(s) || isTestS(s) || !s.spec || s.sport === 'run' || s.sport === goalSport(w)) return false;
    for (const d of w.days || []) for (const y of live(d)) {
      if (y === s || y.sport !== s.sport || !isLongS(y) || hardS(y) || !y.spec || !movable(y, d.date) || minOf(y) < 75) continue;
      const D0 = daysOf(weeks); const k = D0.findIndex(x => x.d === d); const pv = at(D0, k, -1), nx = at(D0, k, 1);
      if ((pv && hardDay(pv.d) && !live(pv.d).every((z: any) => z === s || !hardS(z))) || (nx && (hardDay(nx.d) || eventDay(nx.d)))) continue;
      const q = qualityFor({ ...y, long: true }, (w.phase === 'base' ? 'build' : w.phase) as any, { goalType: (cycleType(w, w.startDate, races, o) || 'fitness') as GoalType, runAllowed: true }, p, 0, d.date);
      if (!q || !hardS(q)) continue;
      if (apply) setS(d, y, { ...q, long: true, ruleNote: `${s.title} wandert in die lange Einheit, damit ein Ruhetag frei wird.` });
      return true;
    }
    return false;
  };
  const optsFor = (w: any, relaxed = false, force = false): ROpt[] => {
      const D = daysOf(weeks);
      const opts: ROpt[] = [];
      for (const d of w.days || []) {
        const L = live(d); if (!L.length || L.some((s: any) => !movable(s, d.date) || pinnedS(s))) continue;
        // ausprobieren (mit Rückgängig): verschieben, was geht; was nicht geht, fällt weg (nur Lockeres)
        const snap = new Map<any, any[]>(); (w.days || []).forEach((x: any) => snap.set(x, [...x.sessions]));
        let cost = 0; const log: string[] = []; const drops: any[] = [];
        for (const s of [...L].sort((a: any, b: any) => +isLongS(b) - +isLongS(a) || +hardS(b) - +hardS(a) || minOf(b) - minOf(a))) {
          const i = D.findIndex(y => y.d === d);
          const t = D.map((y, j) => ({ y, j })).filter(({ y, j }) => y.w === w && j !== i).find(({ j }) => canPlace(D, s, j, { noRest: true }));
          if (t) { moveTo(d, t.y.d, s); log.push(`${s.title}: ${d.date} → ${t.y.d.date}`); if (isLongS(s) || hardS(s)) cost += 40; }
          // Erholungswoche mit Teamsport: auch die (kurze, lockere) lange Einheit darf für den zweiten Ruhetag wegfallen
          else if ((!isLongS(s) || (w.isRecoveryWeek && teamWeek(w))) && !hardS(s) && !isTestS(s) && !(relaxed && s.sport === 'bike' && dropCost(w, s, force) === Infinity)) { const c0 = dropCost(w, s, force) + (isLongS(s) ? 100 : 0) + (force ? 200 : 0); drops.push(s); removeS(d, s); const ab = isLongS(s) ? null : absorb(w, d, s); cost += ab ? c0 * 0.4 : c0; log.push(ab ? `${d.date}: ${s.title} entfällt, Minuten zu ${ab}` : `${d.date}: ${s.title} entfällt`); }
          else if (relaxed && moveQualityIntoLong(w, s, false)) { drops.push(s); removeS(d, s); cost += 150; log.push(`${d.date}: ${s.title} entfällt, die Qualität kommt in die lange Einheit`); }
          // sonst (z. B. lange Einheit direkt nach dem Spiel): die harte Rad-Einheit fällt diese Woche weg, ehrlich mit Hinweis
          else if (relaxed && !isLongS(s) && !isTestS(s) && s.sport === 'bike' && goalSport(w) !== 'bike') { drops.push(s); removeS(d, s); cost += 300; log.push(`${d.date}: ${s.title} entfällt (Ruhetag)`); }
          else { cost = Infinity; break; }
        }
        const i = D.findIndex(y => y.d === d); const pv = at(D, i, -1), nx = at(D, i, 1);
        const pref = (pv && (hardDay(pv.d) || bigDay(pv.d).big) ? 2 : 0) + (nx && eventDay(nx.d) ? 2 : 0) + (nx && hardDay(nx.d) ? 1 : 0);
        (w.days || []).forEach((x: any) => { x.sessions = snap.get(x); });
        if (cost < Infinity) opts.push({ d, cost, pref, drops, label: log.join('; '), plan: () => {
          for (const s of [...live(d)].sort((a: any, b: any) => +isLongS(b) - +isLongS(a) || +hardS(b) - +hardS(a) || minOf(b) - minOf(a))) {
            const D2 = daysOf(weeks); const i2 = D2.findIndex(y => y.d === d);
            const t = D2.map((y, j) => ({ y, j })).filter(({ y, j }) => y.w === w && j !== i2).find(({ j }) => canPlace(D2, s, j, { noRest: true }));
            if (t) moveTo(d, t.y.d, s); else if (relaxed && hardS(s) && moveQualityIntoLong(w, s, true)) { removeS(d, s); w.restDropped = [...new Set([...(w.restDropped || []), s.sport])]; }
            else if (relaxed && s.sport === 'bike' && !isLongS(s) && !isTestS(s)) { removeS(d, s); w.restDropped = [...new Set([...(w.restDropped || []), s.sport])]; w.freqGap = [...new Set([...(w.freqGap || []), s.sport])]; w.lightWeek = true; const t2 = `Diese Woche ist ${DOW_LONG[dowOf(d.date)]} Ruhetag statt ${s.title}: mit Teamsport gibt es mindestens alle 2 Wochen einen freien Tag.`; if (!String(w.important || '').includes(t2)) w.important = [w.important, t2].filter(Boolean).join(' '); }
            else { removeS(d, s); absorb(w, d, s); w.restDropped = [...new Set([...(w.restDropped || []), s.sport])]; if (force) w.freqGap = [...new Set([...(w.freqGap || []), s.sport])]; }
          } } });
      }
      return opts;
  };
  // derselbe Ruhetag für einen ganzen Block (gleiches nächstes Ziel): der Wochentag mit den geringsten Kosten über alle Wochen des Blocks
  const prefDow: Record<string, number> = {};
  { const sum: Record<string, number[]> = {};
    for (const w of weeks) {
      if (!fullWeek(w, o.from) || restNeed(w, p) < 1 || (w.days || []).some((d: any) => !live(d).length)) continue;
      const g = goalSport(w) || '-'; const c = sum[g] = sum[g] || [0, 0, 0, 0, 0, 0, 0];
      const op = optsFor(w);
      for (let k = 0; k < 7; k++) { const x = op.find(y => dowOf(y.d.date) === k); c[k] += x ? x.cost : 1000; }
    }
    for (const [g, c] of Object.entries(sum)) prefDow[g] = c.indexOf(Math.min(...c));
  }
  let restDow: number | null = null; // möglichst jede Woche derselbe Ruhetag
  // Auftrag 19: mit Teamsport mindestens alle 2 Wochen ein Ruhetag und in jeder Erholungswoche zwei, wenn ein Ruhetag pro Woche nur mit
  // Verlust von Schlüsseleinheiten ginge (der Coach erklärt das einmal)
  let prevRest: number | null = null; let teamNote = false;
  for (const w of weeks) {
    if (!fullWeek(w, o.from)) { prevRest = null; continue; }
    const team = teamWeek(w);
    for (let guard = 0; guard < 3; guard++) {
      const need = team && w.isRecoveryWeek ? 2 : restNeed(w, p);
      const rd = (w.days || []).filter((d: any) => !live(d).length);
      if (rd.length >= need) { if (rd.length && restDow == null) restDow = dowOf(rd[0].date); break; }
      const opts = optsFor(w);
      // der zweite Ruhetag nur, wenn dafür nichts wegfällt (nur verschieben) – außer in der Erholungswoche mit Teamsport
      if (rd.length >= 1 && !(team && w.isRecoveryWeek)) for (let k = opts.length - 1; k >= 0; k--) if (opts[k].cost > 0) opts.splice(k, 1);
      // mit Teamsport und ohne Ruhetag in der Woche davor: notfalls die harte Einheit einer Nebensportart in die lange Einheit verlegen
      if (!opts.length && team && !rd.length && !(prevRest != null && prevRest >= 1)) opts.push(...optsFor(w, true));
      // Auftrag 53: letzter Ausweg mit Teamsport nach einer Woche ohne Ruhetag – eine lockere Einheit fällt weg, auch unter die gewünschte
      // Häufigkeit (als ehrliche Lücke markiert). Der Ruhetag mindestens alle 2 Wochen ist Gesundheit, die Häufigkeit ein Trainingswunsch.
      // Vorher blieb die Woche ohne Ruhetag, sobald die Einheiten nicht mehr zu zweit an einen Tag passten (nach dem Fix P6 realistisch lang).
      if (!opts.length && team && !rd.length && !(prevRest != null && prevRest >= 1)) opts.push(...optsFor(w, true, true));
      // mit Teamsport: hatte die Woche davor einen Ruhetag, dann diese Woche nur, wenn höchstens Nebeneinheiten wegfallen
      if (team && !w.isRecoveryWeek && !rd.length && prevRest != null && prevRest >= 1) for (let k = opts.length - 1; k >= 0; k--) if (!opts[k].drops.every(x => sideS(w, x))) opts.splice(k, 1);
      if (!opts.length) {
        if (team && !w.isRecoveryWeek && !rd.length && prevRest != null && prevRest >= 1) {
          w.teamRest = true;
          if (!teamNote) { teamNote = true; const t = 'Mit Teamsport und deinem Ausdauertraining passt nicht jede Woche ein Ruhetag, ohne Schlüsseleinheiten zu verlieren. Deshalb gibt es mindestens alle 2 Wochen einen Ruhetag und in jeder Erholungswoche zwei.'; if (!String(w.important || '').includes(t)) w.important = [w.important, t].filter(Boolean).join(' '); }
        }
        break;
      }
      // möglichst wenig wegfallen lassen; bei Gleichstand der Tag zwischen/vor harten Tagen, dann der kürzeste
      opts.sort((a, b) => a.cost - b.cost || b.pref - a.pref || dayMin(a.d) - dayMin(b.d));
      const pd = rd.length ? restDow : (prefDow[goalSport(w) || '-'] ?? restDow);
      // der zweite Ruhetag (Erholungswoche mit Teamsport): der günstigste Tag (lange Einheiten bleiben)
      const best = rd.length ? opts[0] : opts.find(x => pd != null && dowOf(x.d.date) === pd && x.cost <= opts[0].cost + 120) || opts[0]; best.plan(); if (!rd.length) restDow = dowOf(best.d.date);
      w.restDays = (w.restDays || 0) + 1;
      fixes.push(`Woche ${w.weekNumber}: Ruhetag ${fmt(best.d.date)} (${best.label || 'frei'})`);
    }
    prevRest = (w.days || []).filter((d: any) => !live(d).length).length;
  }
  teenCap();
  fixes.push(...repairLongShare(weeks, p, o));
  return fixes;
}

/* Darf an diesem Tag etwas Hartes liegen? (für andere Korrekturen, z. B. fehlende Intensität) */
export function hardBlocked(weeks: any[], date: string, goals: Goal[] = []): boolean {
  const D = daysOf(weeks); const i = D.findIndex(x => x.d.date === date); if (i < 0) return false;
  const pv = at(D, i, -1), nx = at(D, i, 1); const w = D[i].w;
  if (w.isRecoveryWeek || w.phase === 'race') return true;
  if (pv && (bigDay(pv.d).big || eventDay(pv.d))) return true;
  if (nx && eventDay(nx.d)) return true;
  for (const r of racesOf(weeks, goals)) { const k = diffD(r.date, date); if ((k > 0 && k <= (r.type ? easyAfterDays(r.type) : 3)) || (r.priority !== 'C' && k < 0 && k >= -6)) return true; }
  return false;
}

/* Auftrag 18, Punkt 6: Warum ist an diesem Tag frei? (für den Regel-Coach und die Plan-Ansicht) */
export function restDayReason(weeks: any[], date: string, p: Profile | null = null, goals: Goal[] = [], today: string | null = null): string | null {
  const D = daysOf(weeks); const i = D.findIndex(x => x.d.date === date); if (i < 0 || live(D[i].d).length) return null;
  const pv = at(D, i, -1), nx = at(D, i, 1); const w = D[i].w;
  const title = (y: DayRef | null, f: (s: any) => boolean) => y ? (live(y.d).find(f) || {}).title : null;
  // Auftrag 39: „gestern/morgen“ von heute aus (vorher vom Ruhetag aus: Frage am Mo nach dem Ruhetag Di → „morgen steht …“ meinte Mi)
  const ref = today || date;
  const W = (d: string) => { const k = diffD(ref, d); return k === 0 ? 'heute' : k === -1 ? 'gestern' : k === 1 ? 'morgen' : k === 2 ? 'übermorgen' : `am ${fmt(d)}`; };
  const was = (d: string) => (d < ref ? 'war' : 'ist');
  const why: string[] = [];
  for (const r of racesOf(weeks, goals)) { const k = diffD(r.date, date); if (k > 0 && k <= (r.type ? easyAfterDays(r.type) : 3)) why.push(`du erholst dich von ${r.name} (${today ? W(r.date) : k === 1 ? 'gestern' : `vor ${k} Tagen`})`); else if (k === -1 || k === -2) why.push(`${W(r.date)} ist ${r.name}`); }
  if (pv && eventDay(pv.d)) why.push(`${W(pv.d.date)} ${was(pv.d.date)} ${title(pv, (s: any) => s.race || isGame(s)) || 'ein Spiel'}`);
  else if (pv && bigDay(pv.d).big) why.push(`${W(pv.d.date)} ${was(pv.d.date)} ein langer Tag (${Math.round(dayMin(pv.d) / 6) / 10} h${live(pv.d).some(isBrick) ? ' mit Koppellauf' : ''})`.replace('.', ','));
  else if (pv && hardDay(pv.d)) why.push(`${W(pv.d.date)} ${was(pv.d.date)} ${title(pv, hardS)}`);
  if (nx && eventDay(nx.d)) why.push(`${W(nx.d.date)} ist ${title(nx, (s: any) => s.race || isGame(s))}`);
  else if (nx && hardDay(nx.d)) why.push(`${W(nx.d.date)} steht ${title(nx, hardS)} an`);
  if (w && w.isRecoveryWeek) why.push('es ist Erholungswoche');
  const minor = p ? (ageOf(p, date) ?? 30) < 18 : false;
  const head = `Am ${fmt(date)} ist Ruhetag${why.length ? ': ' + why.slice(0, 3).join(', ') : ''}.`;
  return `${head} Mindestens ein freier Tag pro Woche gehört fest in den Plan: In der Pause passt sich der Körper an das Training an und wird stärker.${minor ? ' Für Jugendliche sind 1-2 freie Tage pro Woche empfohlen.' : ''} Lockeres Bewegen (Spaziergang, Mobility) ist okay.`;
}


/* Lange Einheiten: passend zum nächsten Ziel, höchstens +10 min (Rad +15 min) pro Woche – kürzt nur (auch nach anderen Kürzungen nutzbar) */
export function capLongSessions(weeks: any[], p: Profile, o: TOpts = {}): string[] {
  const fixes: string[] = [];
  const inR = (date: string) => !o.from || date >= o.from; void inR;
  const keep = (s: any) => !!(o.keep && o.keep(s));
  const movable = (s: any, date: string) => !!s && !fixedS(s) && !keep(s) && (!o.from || date >= o.from);
  const races = racesOf(weeks, o.goals || []);
  { let lastLR: number | null = o.prevLongRun ?? null, lastLB: number | null = o.prevLongBike ?? null;
    let afterAB = false;
    for (const w of weeks) {
      if (afterAB) { lastLR = null; lastLB = null; } afterAB = abRaceWeek(w);
      for (const d of w.days || []) for (const s of [...live(d)]) {
        if (!isLongS(s) || !s.spec || s.stage || !movable(s, d.date)) continue;
        let lim = Infinity;
        if (s.sport === 'run') { lim = capsFor(cycleType(w, d.date, races, o), d.date, { aGoal: o.goalType || null, age: ageOf(p, d.date) }).run; if (lastLR != null && !w.partial) lim = Math.min(lim, lastLR + 10); }
        if (s.sport === 'bike' && lastLB != null && !w.partial) lim = Math.min(lim, lastLB + 15);
        for (let k = 0; k < 4 && minOf(s) > lim + 1; k++) { const nx = scaled(s, (lim / minOf(s)) * (1 - 0.03 * k)); if (nx && nx.plannedMinutes < minOf(s)) { Object.assign(s, nx); fixes.push(`${d.date}: ${s.title} (lange Einheit höchstens ${Math.round(lim)} min)`); } }
        // lange Ausfahrt mit Blöcken lässt sich nicht immer skalieren: dann gleichmäßig mit der Ziel-Dauer
        if (minOf(s) > lim + 1 && s.sport === 'bike' && hardS(s) && s.spec.ctx) {
          const hq0 = s.spec.steps.find((x: any) => x.part === 'main' && (x.zone || 0) >= 3);
          if (hq0) { const total = Math.floor(lim / 5) * 5; const hq: any = { ...hq0, reps: hq0.reps || 1 };
            while (hq.reps > 1 && hq.reps * (hq.min || 10) + (hq.reps - 1) * (hq.restMin || 3) > total - 35) hq.reps--;
            if ((hq.min || 10) * hq.reps > total - 35) hq.min = Math.max(5, Math.floor((total - 35) / 5) * 5);
            const qMin = hq.reps * (hq.min || 10) + (hq.reps - 1) * (hq.restMin || 3); const easy = Math.max(10, total - 15 - qMin);
            const before = Math.max(10, Math.round(easy * 0.4 / 5) * 5), after = Math.max(5, easy - before);
            const b = W.build({ sport: 'bike', kind: 'longq', ctx: s.spec.ctx, noDistance: s.spec.noDistance, why: s.spec.why, steps: [{ part: 'warm', min: 15, zone: 1 }, { part: 'main', min: before, zone: 2 }, hq, { part: 'main', min: after, zone: 2, note: 'locker zu Ende fahren, essen und trinken' }] } as any);
            if (b.plannedMinutes <= lim + 1) { Object.assign(s, b, { long: true, hard: true }); fixes.push(`${d.date}: ${s.title} (lange Einheit höchstens ${Math.round(lim)} min)`); } }
        }
        if (minOf(s) > lim + 1 && s.sport === 'bike' && !hardS(s) && s.spec.ctx) { const b = W.build({ ...W.bikeLong(s.spec.ctx, Math.floor(lim / 5) * 5), why: s.spec.why }); if (b.plannedMinutes <= lim + 1) { Object.assign(s, b, { long: true }); fixes.push(`${d.date}: ${s.title} (lange Einheit höchstens ${Math.round(lim)} min)`); } }
        // Qualität im langen Lauf lässt sich nicht immer skalieren: dann mit der Ziel-Dauer neu bauen (gleicher Qualitätsteil, weniger locker)
        if (minOf(s) > lim + 1 && s.sport === 'run' && s.spec.kind === 'longq') {
          const st = s.spec.steps.find((x: any) => x.part === 'main' && (x.zone || 0) >= 3);
          if (st) { const q = { reps: st.reps || 1, min: st.min || 10, zone: st.zone, rest: st.restMin || 2, label: st.note || 'Tempo', why: s.spec.why || '' } as any;
            while (q.reps > 1 && q.reps * q.min + (q.reps - 1) * q.rest > lim - 25) q.reps--;
            const b = W.build({ ...K.longRunWithQuality(s.spec.ctx, r5(lim) > lim ? r5(lim) - 5 : r5(lim), q), why: s.spec.why });
            if (b.plannedMinutes <= lim + 1) { Object.assign(s, b); fixes.push(`${d.date}: ${s.title} (lange Einheit höchstens ${Math.round(lim)} min)`); } }
        }
      }
      const own = (w.days || []).flatMap((d: any) => live(d));
      const lr = Math.max(0, ...own.filter((s: any) => s.sport === 'run' && isLongS(s)).map(minOf)), lb = Math.max(0, ...own.filter((s: any) => s.sport === 'bike' && isLongS(s)).map(minOf));
      if (!w.isRecoveryWeek && w.phase !== 'taper' && w.phase !== 'race' && !w.entry && !plannedReduced(w)) { const lrR = Math.max(0, ...own.filter((s: any) => s.sport === 'run' && longRef(s)).map(origMinOf)), lbR = Math.max(0, ...own.filter((s: any) => s.sport === 'bike' && longRef(s)).map(origMinOf));
        lastLR = longRefNext(w, 'run', lrR, lastLR, false); lastLB = longRefNext(w, 'bike', lbR, lastLB, false); }
    }
  }
  return fixes;
}
/* Auftrag 18, Punkt 6: Generalprobe vor einem Triathlon (A/B, ab 16): einmal in der spezifischen Phase, etwa 3-5 Wochen vorher, am Tag der
   langen Ausfahrt Schwimmen + Rad + Koppellauf im Wettkampf-Ablauf (Wechsel und Verpflegung üben). Zählt als erlaubter Dreifach-Tag. */
/* ---------- Auftrag 30: Wettkampf-Bedingungen (bisher nutzte der Planer die Angaben zur Strecke gar nicht) ----------
   - Hitze: warmes Rennen (Temperatur ≥ 24 °C angegeben, ohne Angabe ein Rennen Juni–August) → in den letzten gut 2 Wochen bis zu 5 lockere
     Einheiten als Hitze-Gewöhnung (wärmer anziehen bzw. in der Wärme, viel trinken)
   - Freiwasser/Neopren: Triathlon im Freiwasser (oder ohne Angabe) → in den 6 Wochen davor, nur Mai–September, eine Schwimmeinheit pro Woche
     „wenn möglich im Freiwasser“ (mit Neopren, wenn erlaubt; nie allein)
   - Streckenprofil: hügelige Radstrecke (≥ 8 Hm/km) → lange Ausfahrten der letzten 8 Wochen hügelig; hügelige Laufstrecke (≥ 10 Hm/km) →
     ein lockerer Lauf pro Woche mit Hügeln
   - Uhrzeit: Startzeit angegeben → Generalprobe und lange Einheiten am Wochenende der letzten 8 Wochen zur Wettkampf-Uhrzeit
   Nur Hinweise an lockeren Einheiten (kein Einfluss auf Umfang, Härte oder Tage); Feste Termine, Erledigtes, Tests und Lernstufen bleiben. */
export function addRaceConditions(weeks: any[], o: TOpts = {}): string[] {
  const fixes: string[] = [];
  const keep = (s: any) => !!(o.keep && o.keep(s));
  const D = daysOf(weeks);
  const note = (s: any, flag: string, text: string) => { if (s[flag]) return false; s[flag] = true; s.description = [s.description, text].filter(Boolean).join('\n'); return true; };
  for (const g of (o.goals || []).filter((x: any) => x && x.date && !x.result && x.priority !== 'C' && x.type !== 'fitness' && GOALS[x.type])) {
    const c: any = g.course || {}; const month = +g.date!.slice(5, 7);
    const win = (x: DayRef, a: number, b: number) => { const k = diffD(x.d.date, g.date!); return k >= a && k <= b && (!o.from || x.d.date >= o.from); };
    const easy = (s: any) => !fixedS(s) && !keep(s) && !s.race && !isTestS(s) && !hardS(s) && !s.stage;
    const legs = legsOf(g); const km = (sp: string) => legs.filter(l => l.sport === sp).reduce((a, l) => a + (l.km || 0), 0);
    // Hitze
    const hot = c.tempC != null ? c.tempC >= 24 : month >= 6 && month <= 8;
    if (hot) { let n = 0; for (const x of D.filter(y => win(y, 3, 16))) for (const s of live(x.d).filter((y: any) => easy(y) && (y.sport === 'run' || y.sport === 'bike'))) if (n < 5 && note(s, 'heat', `Hitze-Gewöhnung für ${g.name}: locker in der Wärme oder etwas wärmer angezogen, viel trinken (mit Salz).`)) n++; if (n) fixes.push(`${g.name}: ${n} Einheiten zur Hitze-Gewöhnung`); }
    // Freiwasser / Neopren
    const tri = /^tri_/.test(g.type) || g.type === 'aquathlon';
    if (tri && c.swimVenue !== 'pool') { const seen = new Set<string>(); let n = 0;
      for (const x of D.filter(y => win(y, 4, 42))) { const m = +x.d.date.slice(5, 7); if (m < 5 || m > 9 || seen.has(x.w.startDate)) continue;
        const s = live(x.d).find((y: any) => y.sport === 'swim' && easy(y)); if (s && note(s, 'openWater', `Wenn möglich im Freiwasser${c.wetsuit !== false ? ' mit Neopren' : ''} – Sichten, Start und Orientierung üben, nie allein.`)) { seen.add(x.w.startDate); n++; } }
      if (n) fixes.push(`${g.name}: ${n} Schwimmeinheiten im Freiwasser`); }
    // Streckenprofil
    const bk = km('bike'), rk = km('run');
    if (bk > 0 && (c.bikeAscentM || 0) / bk >= 8) { let n = 0; for (const x of D.filter(y => win(y, 7, 56))) for (const s of live(x.d).filter((y: any) => y.sport === 'bike' && isLongS(y) && easy(y))) if (note(s, 'hilly', `Hügelig fahren: ${g.name} hat ${c.bikeAscentM} Höhenmeter – Anstiege ruhig, im Sitzen, gleichmäßige Kraft.`)) n++; if (n) fixes.push(`${g.name}: ${n} lange Ausfahrten hügelig`); }
    if (rk > 0 && (c.runAscentM || 0) / rk >= 10) { const seen = new Set<string>(); let n = 0; for (const x of D.filter(y => win(y, 7, 56))) { if (seen.has(x.w.startDate)) continue; const s = live(x.d).find((y: any) => y.sport === 'run' && easy(y) && !isLongS(y)); if (s && note(s, 'hillyRun', `Mit Hügeln laufen: ${g.name} hat ${c.runAscentM} Höhenmeter – bergauf kurze Schritte, bergab locker.`)) { seen.add(x.w.startDate); n++; } } if (n) fixes.push(`${g.name}: ${n} Läufe mit Hügeln`); }
    // Wettkampf-Uhrzeit
    const tm = /^(\d{1,2})[:.](\d{2})$/.exec(String(c.startTime || '').trim());
    if (tm) { const time = `${tm[1].padStart(2, '0')}:${tm[2]}`; let n = 0;
      for (const x of D.filter(y => win(y, 7, 56) && [0, 6].includes(dowOf(y.d.date)))) for (const s of live(x.d).filter((y: any) => !fixedS(y) && !keep(y) && !y.race && (raceSimDay(x.d) || isLongS(y)))) { if (s.raceTime) continue; s.raceTime = true; s.time = time; s.description = [s.description, `Zur Wettkampf-Uhrzeit (${time}): Frühstück, Ablauf und Verpflegung wie am Renntag testen.`].filter(Boolean).join('\n'); n++; }
      if (n) fixes.push(`${g.name}: ${n} Einheiten zur Wettkampf-Uhrzeit`); }
  }
  return fixes;
}
export function addRaceRehearsals(weeks: any[], p: Profile, o: TOpts & { sports?: string[] } = {}): string[] {
  const fixes: string[] = [];
  const keep = (s: any) => !!(o.keep && o.keep(s));
  for (const r of racesOf(weeks, o.goals || []).filter(x => x.priority !== 'C' && x.type && /^tri_/.test(x.type) && x.type !== 'tri_supersprint')) {
    if ((ageOf(p, r.date) ?? 30) < 16) continue;
    const D = daysOf(weeks);
    const cands = D.filter(x => { const k = Math.floor(diffD(x.d.date, r.date) / 7); return k >= 3 && k <= 5 && x.w.phase === 'specific' && !x.w.isRecoveryWeek && (!o.from || x.d.date >= o.from); })
      .filter(x => live(x.d).some((s: any) => s.sport === 'bike' && isLongS(s) && !fixedS(s) && !keep(s) && s.spec))
      .sort((a, b) => Math.abs(diffD(a.d.date, r.date) - 28) - Math.abs(diffD(b.d.date, r.date) - 28));
    if (D.some(y => raceSimDay(y.d) && Math.abs(diffD(y.d.date, r.date)) <= 60)) continue;
    if (!(o.sports || []).includes('run')) continue;
    const okNext = (c: DayRef) => { const nx = at(D, D.indexOf(c), 1); return !(nx && (eventDay(nx.d) || hardDay(nx.d))) && (!o.allowed || o.allowed({ sport: 'run', plannedMinutes: 20 }, c.d.date)); };
    /* Schwimmen nur, wenn am Tag davor und danach kein Schwimmen liegt (gleiche Sportart nicht an Folgetagen) */
    const swimFree = (c: DayRef) => live(c.d).some((s: any) => s.sport === 'swim') || [-1, 1].every(k => { const y = at(D, D.indexOf(c), k); return !y || !live(y.d).some((s: any) => s.sport === 'swim'); });
    const x = cands.find(c => okNext(c) && swimFree(c)) || cands.find(okNext);
    if (!x) continue;
    const bike = live(x.d).find((s: any) => s.sport === 'bike' && isLongS(s));
    const ctx = bike.spec.ctx;
    const why = `Generalprobe für ${r.name}: Schwimmen, Rad und Laufen hintereinander wie im Rennen. Wechsel üben (Neopren aus, Helm, Schuhe) und genau die Wettkampf-Verpflegung testen.`;
    const b = W.build({ ...bike.spec, why, notes: [...(bike.spec.notes || []), 'Die letzten 20 min im geplanten Wettkampftempo, sonst gleichmäßig.'] });
    const run = W.runEasy(ctx, 20); run.title = 'Koppellauf 20 min (Generalprobe)'; run.why = why; (run as any).notes = ['Die ersten 10 min im Wettkampftempo, dann locker auslaufen.'];
    const out: any[] = [];
    /* Schwimmen am Nachbartag weglassen, wenn dort noch eine andere Einheit liegt – die Generalprobe ersetzt es */
    if ((o.sports || []).includes('swim') && !swimFree(x)) for (const k of [1, -1]) {
      const y = at(D, D.indexOf(x), k); if (!y) continue;
      const sw = live(y.d).filter((s: any) => s.sport === 'swim');
      if (sw.length && live(y.d).length > sw.length && sw.every((s: any) => !fixedS(s) && !keep(s) && !isTestS(s) && !hardS(s))) {
        y.d.sessions = y.d.sessions.filter((s: any) => !sw.includes(s));
        fixes.push(`${y.d.date}: Schwimmen entfällt, weil die Generalprobe am ${x.d.date} Schwimmen enthält`);
      }
    }
    const swimOk = (o.sports || []).includes('swim') && swimFree(x) && (!o.allowed || o.allowed({ sport: 'swim', plannedMinutes: 25 }, x.d.date));
    if (swimOk && !live(x.d).some((s: any) => s.sport === 'swim')) {
      const sp = W.swimNormal(ctx, 'endurance', 25, 'specific', W.swimRepMax(p as any)); sp.title = 'Schwimmen 25 min (Generalprobe)'; sp.why = why;
      (sp as any).notes = ['Ein- und Ausschwimmen locker, dazwischen 10-15 min im Wettkampftempo (wie die erste Rennstrecke).'];
      const sw: any = { ...W.build(sp), id: `${bike.id}-gp-swim`, raceSim: true };
      // Auftrag 54: Titel mit der Dauer aus den Bausteinen (aus Metern gerundet z. B. 24 statt 25 min – sonst „Schwimmen 25 min (24 min)“)
      if (sw.plannedMinutes) sw.title = `Schwimmen ${sw.plannedMinutes} min (Generalprobe)`;
      out.push(sw);
    }
    const swimNow = live(x.d).find((s: any) => s.sport === 'swim');
    x.d.sessions = [...(swimNow ? [{ ...swimNow, raceSim: true }] : out), { ...bike, ...b, id: bike.id, long: true, raceSim: true }, { ...W.build(run), id: `${bike.id}-gp-run`, raceSim: true }];
    fixes.push(`${x.d.date}: Generalprobe für ${r.name} (Schwimmen, Rad, Koppellauf)`);
  }
  return fixes;
}
