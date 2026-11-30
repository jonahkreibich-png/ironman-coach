/* Auftrag 44: gesetzliche Feiertage ohne Kosten berechnet (kein Dienst, keine Liste aus dem Netz).
   Deutschland je Bundesland, Österreich, Schweiz (landesweit übliche Tage; einzelne Kantone haben mehr bzw. weniger).
   Ostern nach der Gaußschen Osterformel (Anonymer Gregorianischer Algorithmus), alle beweglichen Tage hängen daran.
   Heiligabend und Silvester sind keine gesetzlichen Feiertage, gelten aber für Teamsport als frei (kaum ein Verein trainiert). */

export type Country = 'DE' | 'AT' | 'CH';
export const DE_STATES: [string, string][] = [['BW', 'Baden-Württemberg'], ['BY', 'Bayern'], ['BE', 'Berlin'], ['BB', 'Brandenburg'], ['HB', 'Bremen'], ['HH', 'Hamburg'], ['HE', 'Hessen'], ['MV', 'Mecklenburg-Vorpommern'], ['NI', 'Niedersachsen'], ['NW', 'Nordrhein-Westfalen'], ['RP', 'Rheinland-Pfalz'], ['SL', 'Saarland'], ['SN', 'Sachsen'], ['ST', 'Sachsen-Anhalt'], ['SH', 'Schleswig-Holstein'], ['TH', 'Thüringen']];
export const COUNTRIES: [Country, string][] = [['DE', 'Deutschland'], ['AT', 'Österreich'], ['CH', 'Schweiz']];

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
function shift(date: string, days: number): string { const t = new Date(date + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + days); return t.toISOString().slice(0, 10); }

/* Ostersonntag */
export function easter(y: number): string {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(y, month, day);
}
/* Buß- und Bettag: Mittwoch vor dem 23. November */
function bussUndBettag(y: number): string { const t = new Date(Date.UTC(y, 10, 22, 12)); while (t.getUTCDay() !== 3) t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10); }

const cache = new Map<string, Record<string, string>>();
/* Feiertage eines Jahres: Datum → Name. Ohne Land: leer (dann gibt es keine Feiertags-Regeln). */
export function holidaysOf(year: number, country?: string | null, state?: string | null): Record<string, string> {
  if (!country || !['DE', 'AT', 'CH'].includes(country)) return {};
  const key = `${year}:${country}:${state || ''}`;
  const hit = cache.get(key); if (hit) return hit;
  const e = easter(year); const out: Record<string, string> = {};
  const add = (d: string, n: string) => { out[d] = n; };
  const st = String(state || '').toUpperCase(); const inS = (...l: string[]) => l.includes(st);
  if (country === 'DE') {
    add(iso(year, 1, 1), 'Neujahr'); add(shift(e, -2), 'Karfreitag'); add(shift(e, 1), 'Ostermontag'); add(iso(year, 5, 1), 'Tag der Arbeit');
    add(shift(e, 39), 'Christi Himmelfahrt'); add(shift(e, 50), 'Pfingstmontag'); add(iso(year, 10, 3), 'Tag der Deutschen Einheit');
    add(iso(year, 12, 25), '1. Weihnachtstag'); add(iso(year, 12, 26), '2. Weihnachtstag');
    if (inS('BW', 'BY', 'ST')) add(iso(year, 1, 6), 'Heilige Drei Könige');
    if (inS('BE') || (inS('MV') && year >= 2023)) add(iso(year, 3, 8), 'Frauentag');
    if (inS('BW', 'BY', 'HE', 'NW', 'RP', 'SL')) add(shift(e, 60), 'Fronleichnam');
    if (inS('SL', 'BY')) add(iso(year, 8, 15), 'Mariä Himmelfahrt');
    if (inS('TH') && year >= 2019) add(iso(year, 9, 20), 'Weltkindertag');
    if (inS('BB', 'MV', 'SN', 'ST', 'TH') || (inS('HB', 'HH', 'NI', 'SH') && year >= 2018)) add(iso(year, 10, 31), 'Reformationstag');
    if (inS('BW', 'BY', 'NW', 'RP', 'SL')) add(iso(year, 11, 1), 'Allerheiligen');
    if (inS('SN')) add(bussUndBettag(year), 'Buß- und Bettag');
  } else if (country === 'AT') {
    add(iso(year, 1, 1), 'Neujahr'); add(iso(year, 1, 6), 'Heilige Drei Könige'); add(shift(e, 1), 'Ostermontag'); add(iso(year, 5, 1), 'Staatsfeiertag');
    add(shift(e, 39), 'Christi Himmelfahrt'); add(shift(e, 50), 'Pfingstmontag'); add(shift(e, 60), 'Fronleichnam'); add(iso(year, 8, 15), 'Mariä Himmelfahrt');
    add(iso(year, 10, 26), 'Nationalfeiertag'); add(iso(year, 11, 1), 'Allerheiligen'); add(iso(year, 12, 8), 'Mariä Empfängnis');
    add(iso(year, 12, 25), 'Christtag'); add(iso(year, 12, 26), 'Stefanitag');
  } else {
    add(iso(year, 1, 1), 'Neujahr'); add(iso(year, 1, 2), 'Berchtoldstag'); add(shift(e, -2), 'Karfreitag'); add(shift(e, 1), 'Ostermontag');
    add(shift(e, 39), 'Auffahrt'); add(shift(e, 50), 'Pfingstmontag'); add(iso(year, 8, 1), 'Bundesfeier'); add(iso(year, 12, 25), 'Weihnachten'); add(iso(year, 12, 26), 'Stephanstag');
  }
  cache.set(key, out);
  return out;
}
export interface RegionLike { country?: string | null; state?: string | null }
/* Feiertag an diesem Tag? (Name oder null) */
export function holidayName(date: string, r?: RegionLike | null): string | null {
  if (!r || !r.country) return null;
  return holidaysOf(+date.slice(0, 4), r.country, r.state)[date] || null;
}
/* Ohne Land: nur die Tage, die in Deutschland, Österreich und der Schweiz überall frei sind */
const COMMON: Record<string, string> = { '01-01': 'Neujahr', '12-25': '1. Weihnachtstag', '12-26': '2. Weihnachtstag' };
/* Für Teamsport frei: Feiertag, Heiligabend oder Silvester */
export function teamFreeDay(date: string, r?: RegionLike | null): string | null {
  const md = date.slice(5);
  if (md === '12-24') return 'Heiligabend';
  if (md === '12-31') return 'Silvester';
  if (!r || !r.country) return COMMON[md] || null;
  return holidayName(date, r);
}
/* Feiertag für die eigene Trainingszeit („an Feiertagen frei / normal / mehr Zeit“): mit Land alle gesetzlichen, ohne die überall gültigen */
export function ownHoliday(date: string, r?: RegionLike | null): string | null {
  if (!r || !r.country) return COMMON[date.slice(5)] || null;
  return holidayName(date, r);
}
