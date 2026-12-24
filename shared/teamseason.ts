/* Auftrag 44: Teamsport-Saison und Pausen, jedes Jahr gültig, und mehrere Teamsportarten bzw. feste Gruppentermine.
   Vorher: teamSport.seasonFrom/seasonTo als ein fester Zeitraum mit Jahr (nach dem Ende nie wieder Teamsport, keine Winterpause).
   Jetzt: season = wiederkehrende Zeiträume (MM-TT), breaks = Pausen (MM-TT), endsAt = optionales Ende, onHolidays = auch an Feiertagen.
   Alte Daten werden beim Lesen übernommen (normTeam): der alte Zeitraum wird zur jährlichen Saison, ohne Jahr.
   Eine Stelle für „Ist Teamsport an diesem Tag?“ – Plan, Prüfer, Regeln, Coach und Fragebogen fragen hier. */
import type { TeamSport, DayRange, Profile, Region } from './profile';
import { teamFreeDay } from './holidays';

const MD = /^(\d{2})-(\d{2})$/;
const pad = (n: number) => String(n).padStart(2, '0');
const DIM = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export const validMd = (s: any): s is string => { const m = MD.exec(String(s || '')); return !!m && +m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1 && +m[2] <= DIM[+m[1] - 1]; };

/* „15.12.“, „15.12“, „15. 12.“, „1512“, „5.1.“ → „12-15“ bzw. „01-05“; sonst null */
export function parseDayMonth(s: any): string | null {
  const t = String(s ?? '').trim().replace(/\s+/g, '');
  if (!t) return null;
  // Auftrag 51: iPhone-Zahlentastatur hat nur das Komma („15,12“)
  let m = /^(\d{1,2})[./,-](\d{1,2})[.,]?$/.exec(t);
  if (!m && /^\d{3,4}$/.test(t)) m = t.length === 4 ? [t, t.slice(0, 2), t.slice(2)] as any : [t, t.slice(0, 1), t.slice(1)] as any;
  if (!m) return null;
  const md = `${pad(+m[2])}-${pad(+m[1])}`;
  return validMd(md) ? md : null;
}
/* „12-15“ → „15.12.“ */
export const fmtDayMonth = (md: string) => { const m = MD.exec(md || ''); return m ? `${+m[2]}.${+m[1]}.` : ''; };
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
/* Saison in Monaten: Monat von … bis → Zeitraum vom 1. bis zum Monatsende */
export function monthRange(fromMonth: number, toMonth: number): DayRange { return { from: `${pad(fromMonth)}-01`, to: `${pad(toMonth)}-${DIM[toMonth - 1] === 29 ? 28 : DIM[toMonth - 1]}` }; }
/* Monatsgrenzen eines Zeitraums (für die Auswahl „von Monat … bis Monat …“) */
export function rangeMonths(r: DayRange): [number, number] { return [+r.from.slice(0, 2), +r.to.slice(0, 2)]; }

/* liegt MM-TT im Zeitraum? Zeiträume über den Jahreswechsel (from > to) gehen bis 31.12. und ab 1.1. weiter */
export function inRange(md: string, r: DayRange): boolean {
  if (!validMd(r.from) || !validMd(r.to)) return false;
  return r.from <= r.to ? md >= r.from && md <= r.to : md >= r.from || md <= r.to;
}
const md = (date: string) => date.slice(5, 10);

/* alte Saison (Datum mit Jahr) → wiederkehrender Zeitraum; ein Jahr oder länger = ganzjährig */
function legacySeason(ts: TeamSport): DayRange[] {
  const f = ts.seasonFrom && /^\d{4}-\d{2}-\d{2}$/.test(ts.seasonFrom) ? ts.seasonFrom : null;
  const t = ts.seasonTo && /^\d{4}-\d{2}-\d{2}$/.test(ts.seasonTo) ? ts.seasonTo : null;
  if (!f && !t) return [];
  if (f && t && (Date.parse(t) - Date.parse(f)) / 864e5 >= 364) return [];
  return [{ from: f ? md(f) : '01-01', to: t ? md(t) : '12-31' }];
}
/* Teamsport mit neuer Saison-Form (alte Felder übernommen) */
export function normTeam(ts: TeamSport): TeamSport {
  const season = Array.isArray(ts.season) ? ts.season.filter(r => r && validMd(r.from) && validMd(r.to)) : legacySeason(ts);
  const breaks = Array.isArray(ts.breaks) ? ts.breaks.filter(r => r && validMd(r.from) && validMd(r.to)) : [];
  return { ...ts, season, breaks, endsAt: ts.endsAt && /^\d{4}-\d{2}-\d{2}$/.test(ts.endsAt) ? ts.endsAt : null, trainingDays: (ts.trainingDays || []).map(Number), gameDays: (ts.gameDays || []).map(Number) };
}
/* Beim Speichern: alte Felder weg, neue Form rein */
export function saveTeam(ts: TeamSport): TeamSport { const n = normTeam(ts); const { seasonFrom: _f, seasonTo: _t, ...rest } = n; return { ...rest, seasonFrom: null, seasonTo: null }; }

export type TeamOff = 'season' | 'break' | 'ended' | 'holiday' | null;
/* Warum ist an diesem Tag kein Teamsport? (null = Teamsport findet statt, sofern an diesem Wochentag einer ist) */
export function teamOffReason(ts0: TeamSport | null | undefined, date: string, region?: Region | null): TeamOff {
  if (!ts0) return 'season';
  const ts = normTeam(ts0);
  if (ts.endsAt && date > ts.endsAt) return 'ended';
  const d = md(date);
  if ((ts.season || []).length && !(ts.season || []).some(r => inRange(d, r))) return 'season';
  if ((ts.breaks || []).some(r => inRange(d, r))) return 'break';
  if (!ts.onHolidays && teamFreeDay(date, region)) return 'holiday';
  return null;
}
/* Teamsport aktiv an diesem Tag? (Saison, Pausen, Ende, Feiertage) */
export function teamActive(ts: TeamSport | null | undefined, date: string, region?: Region | null): boolean {
  return !!ts && teamOffReason(ts, date, region) == null;
}
/* Saison-Teil ohne Feiertage (für Wochenwerte wie „Teamsport-Minuten dieser Woche“) */
export function teamInSeason(ts: TeamSport | null | undefined, date: string): boolean {
  if (!ts) return false; const r = teamOffReason(ts, date, null);
  return r == null || r === 'holiday';
}

/* alle Teamsportarten bzw. Gruppentermine einer Person (der erste ist p.teamSport) */
export function teamsOf(p: Pick<Profile, 'teamSport'> & { moreTeams?: TeamSport[] | null }): TeamSport[] {
  return [p.teamSport, ...(Array.isArray(p.moreTeams) ? p.moreTeams : [])].filter((x): x is TeamSport => !!x && typeof x === 'object');
}
/* echte Teamsportarten (Fußball, Handball …): ohne Gruppentermine einer Ausdauer-Sportart */
export const isTeamGame = (ts: TeamSport) => !ts.sport || ts.sport === 'football';
/* Liste zurück ins Profil: erster = teamSport, Rest = moreTeams; ohne Teams kein Teamsport */
export function setTeams(p: any, list: TeamSport[]): void {
  const l = list.filter(Boolean).map(saveTeam);
  p.teamSport = l[0] || null; p.moreTeams = l.slice(1);
  const anyGame = l.some(isTeamGame);
  p.teamSportName = l.find(isTeamGame)?.name || (l[0] ? l[0].name : '');
  const sports: string[] = Array.isArray(p.sports) ? p.sports : [];
  if (anyGame && !sports.includes('football')) p.sports = [...sports, 'football'];
  if (!anyGame) p.sports = sports.filter(s => s !== 'football');
}
/* Termine an einem Tag: Trainings und Spiele aktiver Teams */
export function teamDay(p: any, date: string, o: { ignoreHolidays?: boolean } = {}): { trainings: TeamSport[]; games: TeamSport[] } {
  const dow = new Date(date + 'T12:00:00Z').getUTCDay();
  // ignoreHolidays: für den Wochenaufbau zählt ein Feiertag wie ein normaler Tag (nur der Termin selbst fällt weg)
  const on = teamsOf(p).map(normTeam).filter(ts => o.ignoreHolidays ? teamInSeason(ts, date) : teamActive(ts, date, p.region));
  // am Spieltag nur das Spiel (wie bisher)
  const games = on.filter(ts => ts.gameDays.includes(dow));
  return { trainings: on.filter(ts => ts.trainingDays.includes(dow) && !games.includes(ts)), games };
}
/* Teamsport einer Woche (Montag): Termine und Minuten aller Teams in der Saison (Feiertage zählen nicht als Pause der Woche).
   Gleiche Rechnung wie bis Auftrag 43 (Trainingstage + Spieltage), damit bestehende Pläne gleich bleiben. */
export function teamWeek(p: any, monday: string, o: { teamGamesOnly?: boolean } = {}): { count: number; minutes: number; names: string[] } {
  let count = 0, minutes = 0; const names: string[] = [];
  const mid = new Date(monday + 'T12:00:00Z'); mid.setUTCDate(mid.getUTCDate() + 3); const date = mid.toISOString().slice(0, 10);
  for (const ts0 of teamsOf(p)) {
    const ts = normTeam(ts0);
    if (o.teamGamesOnly && !isTeamGame(ts)) continue;
    if (!teamInSeason(ts, date)) continue;
    count += ts.trainingDays.length + ts.gameDays.length;
    minutes += ts.trainingDays.length * (ts.trainingMinutes || 90) + ts.gameDays.length * (ts.gameMinutes || 90);
    names.push(ts.name);
  }
  return { count, minutes, names };
}
/* Auftrag 57 (Punkt 4): Termine einer Woche, die wegen einer Pause (Winterpause, Sommerpause …) ausfallen: Wochentage und Minuten.
   Daraus ersetzt der Plan einen Teil der fehlenden Belastung (BREAK_SHARE) und gibt die Tage frei (kein „Tag vor dem Spiel“).
   Saisonende und Ende des Teamsports zählen nicht: dann ist der Plan ohnehin ohne Teamsport gebaut. */
export const BREAK_SHARE = 1 / 3;
export function teamBreakWeek(p: any, monday: string): { minutes: number; dows: number[]; label: string | null; to: string | null } {
  let minutes = 0; const dows: number[] = []; let label: string | null = null, to: string | null = null;
  for (const ts0 of teamsOf(p)) {
    const ts = normTeam(ts0);
    for (let i = 0; i < 7; i++) {
      const d = new Date(monday + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + i); const date = d.toISOString().slice(0, 10); const dow = d.getUTCDay();
      const game = ts.gameDays.includes(dow), tr = ts.trainingDays.includes(dow); if (!game && !tr) continue;
      if (teamOffReason(ts, date, null) !== 'break') continue;
      minutes += game ? (ts.gameMinutes || 90) : (ts.trainingMinutes || 90); if (!dows.includes(dow)) dows.push(dow);
      const br = (ts.breaks || []).find(r => inRange(md(date), r)); if (br) { label = br.label || 'Pause'; to = br.to; }
    }
  }
  return { minutes, dows, label, to };
}
/* kurzer Text zur Saison: „Saison Aug–Mai, Pause 15.12.–31.1., endet am …“ */
export function seasonText(ts0: TeamSport): string {
  const ts = normTeam(ts0); const parts: string[] = [];
  const mon = (s: string) => MONTHS[+s.slice(0, 2) - 1].slice(0, 3);
  const whole = (x: DayRange) => x.from.slice(3) === '01' && (+x.to.slice(3) === DIM[+x.to.slice(0, 2) - 1] || x.to === '02-28');
  const r = (x: DayRange) => whole(x) ? `${mon(x.from)}–${mon(x.to)}` : `${fmtDayMonth(x.from)}–${fmtDayMonth(x.to)}`;
  parts.push((ts.season || []).length ? 'Saison ' + (ts.season || []).map(r).join(', ') : 'ganzjährig');
  if ((ts.breaks || []).length) parts.push('Pause ' + (ts.breaks || []).map(b => `${fmtDayMonth(b.from)}–${fmtDayMonth(b.to)}${b.label ? ` (${b.label})` : ''}`).join(', '));
  if (ts.endsAt) parts.push('endet am ' + ts.endsAt.split('-').reverse().join('.'));
  if (ts.onHolidays) parts.push('auch an Feiertagen');
  return parts.join(', ');
}

/* Freundliche Frage vor einer möglichen Pause (einmal pro Jahr und Pause): Winterpause ab 15.11., Sommerpause ab 15.5.,
   nur wenn noch keine Pause bzw. Saisonlücke diese Zeit abdeckt */
export type BreakAsk = { kind: 'winter' | 'summer'; team: number; name: string; suggest: DayRange };
export function breakQuestion(p: any, today: string): BreakAsk | null {
  const m = +today.slice(5, 7), d = +today.slice(8, 10); const y = +today.slice(0, 4);
  const kind: 'winter' | 'summer' | null = (m === 11 && d >= 15) || (m === 12 && d <= 10) ? 'winter' : (m === 5 && d >= 15) || (m === 6 && d <= 15) ? 'summer' : null;
  if (!kind) return null;
  const suggest: DayRange = kind === 'winter' ? { from: '12-15', to: '01-31', label: 'Winterpause' } : { from: '07-01', to: '08-15', label: 'Sommerpause' };
  const probe = kind === 'winter' ? `${y}-12-28` : `${y}-07-20`;
  const teams = teamsOf(p);
  for (let i = 0; i < teams.length; i++) {
    const ts = normTeam(teams[i]);
    if (!(ts.trainingDays || []).length && !(ts.gameDays || []).length) continue;
    if (((ts.askedBreak || {}) as any)[kind] === y) continue;
    if (teamOffReason({ ...ts, onHolidays: true }, probe, null)) continue; // Saison oder Pause deckt die Zeit schon ab
    return { kind, team: i, name: ts.name || 'Teamsport', suggest };
  }
  return null;
}
