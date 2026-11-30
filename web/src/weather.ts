/* Auftrag 44 (Vorschlag K): Wetter für Draußen-Einheiten über Open-Meteo (kostenlos, ohne Schlüssel).
   Nur der grobe Ort aus dem Profil (freiwillig, auf 0,1° gerundet) geht an Open-Meteo, sonst nichts. Ohne Ort: kein Abruf, keine Hinweise.
   Die Vorhersage liegt 3 Stunden im Browser (nur Bequemlichkeit; fehlt sie, wird neu abgerufen). Regeln: shared/weather.ts. */
import { parseForecast, forecastUrl, geocodeUrl, roundCoord, type DayWeather } from '../../shared/weather';

const KEY = 'stamio-weather';
const TTL = 3 * 3600 * 1000;
let MEM: { at: number; lat: number; lon: number; days: DayWeather[] } | null = null;
let LOADING: Promise<void> | null = null;
let FAILED_AT = 0;

function readCache(): typeof MEM { try { const j = JSON.parse(globalThis.localStorage.getItem(KEY) || 'null'); return j && Array.isArray(j.days) ? j : null; } catch (e) { return null; } }
function writeCache(v: NonNullable<typeof MEM>) { try { globalThis.localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* privat oder voll: egal */ } }

/* Vorhersage für einen Tag (aus dem Speicher). Fehlt sie oder ist sie alt, wird sie im Hintergrund geholt und danach onReady aufgerufen. */
export function weatherFor(region: { lat?: number | null; lon?: number | null } | null | undefined, date: string, onReady?: () => void): DayWeather | null {
  if (!region || region.lat == null || region.lon == null) return null;
  const lat = roundCoord(region.lat), lon = roundCoord(region.lon);
  if (!MEM) MEM = readCache();
  const fresh = MEM && MEM.lat === lat && MEM.lon === lon && Date.now() - MEM.at < TTL;
  if (!fresh && !LOADING && Date.now() - FAILED_AT > 10 * 60 * 1000 && typeof fetch === 'function') {
    LOADING = fetch(forecastUrl(lat, lon)).then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).then(j => {
      const days = parseForecast(j); if (!days.length) throw new Error('leer');
      MEM = { at: Date.now(), lat, lon, days }; writeCache(MEM);
      if (onReady) onReady();
    }).catch(() => { FAILED_AT = Date.now(); }).finally(() => { LOADING = null; });
  }
  const ok = MEM && MEM.lat === lat && MEM.lon === lon && Date.now() - MEM.at < 24 * 3600 * 1000 ? MEM : null;
  return ok ? ok.days.find(d => d.date === date) || null : null;
}
/* Ort → grobe Koordinaten (Open-Meteo-Geocoding). null, wenn nichts gefunden oder offline. */
export async function geocodePlace(name: string, country?: string | null): Promise<{ name: string; lat: number; lon: number; country: 'DE' | 'AT' | 'CH' | null } | null> {
  try {
    const r = await fetch(geocodeUrl(name, country)); if (!r.ok) return null;
    const j = await r.json(); const x = j && Array.isArray(j.results) ? j.results[0] : null;
    if (!x || typeof x.latitude !== 'number' || typeof x.longitude !== 'number') return null;
    const cc = String(x.country_code || '').toUpperCase();
    return { name: String(x.name || name).slice(0, 60), lat: roundCoord(x.latitude), lon: roundCoord(x.longitude), country: cc === 'DE' || cc === 'AT' || cc === 'CH' ? cc : null };
  } catch (e) { return null; }
}
/* nur für Tests: Speicher leeren */
export function resetWeather(): void { MEM = null; LOADING = null; FAILED_AT = 0; }
