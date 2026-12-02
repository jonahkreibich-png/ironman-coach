/* Auftrag 44 (Vorschlag K): Wetter-Hinweise für Draußen-Einheiten. Daten von Open-Meteo (kostenlos, ohne Schlüssel, ohne Konto);
   abgefragt wird nur der grobe Ort aus dem Profil (auf 0,1° gerundet). Ohne Ort gibt es keine Hinweise.
   Hier nur die Regeln (testbar), der Abruf steht in web/src/weather.ts.
   Schwellen: Hitze ab gefühlt 30 °C bzw. 28 °C Lufttemperatur (Hitzestress beim Ausdauersport, ACSM Heat-Position-Stand 2023),
   Gewitter = WMO-Code 95/96/99, Glätte = Frost mit Niederschlag oder Schnee/gefrierender Regen, Sturm ab Böen 60 km/h (Bft 8 ≈ 62 km/h). */

export interface DayWeather { date: string; code: number | null; tMax: number | null; tMin: number | null; feelMax: number | null; precip: number | null; gust: number | null }
export type WeatherKind = 'heat' | 'storm' | 'thunder' | 'ice';
export interface WeatherHint { kind: WeatherKind; text: string }

const SNOW = new Set([71, 73, 75, 77, 85, 86]);
const FREEZING = new Set([56, 57, 66, 67]);
const THUNDER = new Set([95, 96, 99]);

/* Draußen? Laufen, Rad (nicht Rolle/indoor), Teamsport, Freiwasser-Schwimmen. Kraft und Becken nicht. */
export function isOutdoor(s: { sport?: string; title?: string; indoor?: boolean; spec?: any; description?: string }): boolean {
  const txt = `${s.title || ''} ${s.description || ''}`.toLowerCase();
  if (s.indoor || (s.spec && s.spec.ctx && s.spec.ctx.indoor) || /rolle|indoor|laufband|smart.?trainer|spinning/.test(txt)) return false;
  if (s.sport === 'run' || s.sport === 'bike' || s.sport === 'football') return true;
  if (s.sport === 'swim') return /freiwasser|see|meer|open water/.test(txt);
  return false;
}
/* Hinweise für einen Tag und die Sportarten der Draußen-Einheiten an diesem Tag */
export function weatherHints(w: DayWeather | null | undefined, sports: string[]): WeatherHint[] {
  if (!w || !sports.length) return [];
  const out: WeatherHint[] = [];
  const code = w.code ?? -1;
  const bike = sports.includes('bike'), swim = sports.includes('swim');
  if (THUNDER.has(code)) out.push({ kind: 'thunder', text: `Gewitter möglich: draußen nur mit Plan B (drinnen oder verschieben).${swim ? ' Bei Gewitter nicht ins Wasser.' : ''} Bei Donner sofort Schutz suchen.` });
  const feel = w.feelMax != null ? w.feelMax : w.tMax;
  if ((feel != null && feel >= 30) || (w.tMax != null && w.tMax >= 28)) out.push({ kind: 'heat', text: `Hitze bis ${Math.round(Math.max(w.tMax ?? 0, feel ?? 0))} °C: früh morgens oder abends trainieren, mehr trinken (mit etwas Salz), Tempo nach Puls und Gefühl statt nach Pace.` });
  const frost = w.tMin != null && w.tMin <= 0;
  if (FREEZING.has(code) || SNOW.has(code) || (frost && (w.precip || 0) > 0.2)) out.push({ kind: 'ice', text: `Glätte möglich${w.tMin != null ? ` (bis ${Math.round(w.tMin)} °C)` : ''}: ${bike ? 'Rad lieber drinnen, ' : ''}beim Laufen griffige, gestreute Wege und ruhiger laufen.` });
  if (w.gust != null && w.gust >= 60) out.push({ kind: 'storm', text: `Sturmböen bis ${Math.round(w.gust)} km/h: ${bike ? 'Rad lieber drinnen, ' : ''}Wald und Bäume meiden.` });
  return out;
}
/* Auftrag 46 (Vorschlag O): Antwort des Coachs auf Wetter-Fragen („Soll ich heute bei 33 °C laufen?“). Die Temperatur aus der Frage gilt vor der
   Vorhersage; ohne beides nur die allgemeine Regel (null). Dieselben Schwellen wie auf Heute. */
export const WEATHER_Q = /\b(wetter|hitze|heiss|heiß|gewitter|glatt|glätte|glaette|glatteis|schnee|sturm|regen|regnet|frost)\w*|-?\d{1,2}\s*(°|grad)/i;
export function weatherAnswer(q: string, days: DayWeather[] | null | undefined, today: string, sports: string[]): string | null {
  const text = String(q || ''); if (!WEATHER_Q.test(text)) return null;
  const tomorrow = /\bmorgen\b/i.test(text) && !/heute/i.test(text); const i = new Date(today + 'T12:00:00Z'); if (tomorrow) i.setUTCDate(i.getUTCDate() + 1); const date = i.toISOString().slice(0, 10);
  const m = /(-?\d{1,2})\s*(?:°|grad)/i.exec(text); const deg = m ? +m[1] : null; const f = (days || []).find(d => d.date === date) || null;
  const asked = /lauf|jogg/i.test(text) ? ['run'] : /rad|fahr/i.test(text) ? ['bike'] : /schwimm|see/i.test(text) ? ['swim'] : sports.length ? sports : ['run'];
  const w: DayWeather | null = deg != null ? { date, code: f ? f.code : null, tMax: deg, tMin: deg <= 5 ? deg : f ? f.tMin : null, feelMax: null, precip: f ? f.precip : null, gust: f ? f.gust : null } : f;
  if (!w) return null; const day = tomorrow ? 'Morgen' : 'Heute'; const hs = weatherHints(w, asked);
  if (hs.length) return `${day}: ${hs.map(h => h.text).join(' ')}`;
  return `${day}${w.tMax != null ? ` bis ${Math.round(w.tMax)} °C` : ''}: Das Wetter spricht nicht gegen dein Training.`;
}
/* Open-Meteo-Antwort (daily) → Tage */
export function parseForecast(j: any): DayWeather[] {
  const d = j && j.daily; if (!d || !Array.isArray(d.time)) return [];
  const at = (k: string, i: number) => (Array.isArray(d[k]) && typeof d[k][i] === 'number' ? d[k][i] : null);
  return d.time.map((date: string, i: number) => ({ date, code: at('weather_code', i), tMax: at('temperature_2m_max', i), tMin: at('temperature_2m_min', i), feelMax: at('apparent_temperature_max', i), precip: at('precipitation_sum', i), gust: at('wind_gusts_10m_max', i) }));
}
export const roundCoord = (x: number) => Math.round(x * 10) / 10;
export function forecastUrl(lat: number, lon: number): string {
  return `https://api.open-meteo.com/v1/forecast?latitude=${roundCoord(lat)}&longitude=${roundCoord(lon)}&daily=weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,precipitation_sum,wind_gusts_10m_max&timezone=auto&forecast_days=3`;
}
export function geocodeUrl(name: string, country?: string | null): string {
  return `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=1&language=de&format=json${country ? `&countryCode=${encodeURIComponent(country)}` : ''}`;
}
