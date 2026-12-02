/* Abruf von intervals.icu: Wellness → trend, Aktivitäten → erledigte Einheiten bzw. Extra-Einheiten.
   Regel: Manuell eingegebene Werte werden nie überschrieben, nur leere Felder werden gefüllt.
   Werte, die früher automatisch kamen, merkt sich der Datensatz in _icu. Nur die dürfen aktualisiert werden. */
import { decryptJson } from './http';
import { type Env, berlinDate, addDaysStr, getRecord, getRecords, putRecords, getMeta, setMeta } from './store';
import { fieldsFromIcu } from '../../shared/fields';
import { pickMatch } from '../../shared/activity/merge';
import { segmentsFromIcu, rowsFromSegments } from '../../shared/intervals';
import { cleanImported } from '../../shared/validate';

const SPORT_MAP = {
  run: ['Run', 'TrailRun', 'VirtualRun', 'Treadmill'],
  bike: ['Ride', 'VirtualRide', 'GravelRide', 'MountainBikeRide', 'EBikeRide', 'EMountainBikeRide', 'Velomobile', 'Handcycle', 'TrackRide'],
  swim: ['Swim', 'OpenWaterSwim'],
  strength: ['WeightTraining', 'Workout', 'Crossfit', 'Pilates', 'Yoga', 'StairStepper', 'Elliptical'],
  football: ['Soccer', 'Football']
};
export function sportOf(type) {
  for (const [k, list] of Object.entries(SPORT_MAP)) if (list.includes(type)) return k;
  return null;
}
const r1 = x => Math.round(x * 10) / 10;
const r2 = x => Math.round(x * 100) / 100;
const isNum = v => typeof v === 'number' && isFinite(v);
const empty = v => v == null || v === '';
function secToPace(sec) { sec = Math.round(sec); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); }

/* Verrät nie den Schlüssel selbst, nur Länge und Format, damit Tippfehler beim Einfügen auffallen. */
export function accessHint(creds: Creds, status: number) {
  const key = String(creds.key || ''), id = String(creds.id || '').trim();
  const idOk = /^i\d+$/.test(id);
  const keyInfo = `Schlüssel hat ${key.length} Zeichen${key.length < 15 ? ' (zu kurz, wahrscheinlich nicht richtig eingefügt)' : ''}${/\s/.test(key) ? ', enthält Leerzeichen' : ''}`;
  const idInfo = idOk ? 'Athleten-ID-Format ok' : `Athleten-ID-Format falsch (soll wie i123456 aussehen, hat ${id.length} Zeichen)`;
  const what = status === 401 ? 'lehnt den API-Schlüssel ab' : 'kennt die Athleten-ID nicht oder erlaubt keinen Zugriff';
  return `intervals.icu ${what} (Fehler ${status}). ${keyInfo}, ${idInfo}.`;
}

async function icuGet(env: Env, creds: Creds, path: string) {
  const base = env.INTERVALS_BASE || 'https://intervals.icu';
  const res = await fetch(base + path, {
    headers: { Authorization: 'Basic ' + btoa('API_KEY:' + String(creds.key).trim()), Accept: 'application/json' }
  });
  if (res.status === 401 || res.status === 403 || res.status === 404) throw Object.assign(new Error(accessHint(creds, res.status)), { denied: res.status !== 404 });
  if (res.status === 429) throw new Error('intervals.icu bremst gerade (zu viele Abrufe). In ein paar Minuten klappt es wieder.');
  if (res.status >= 500) throw new Error('intervals.icu ist gerade nicht erreichbar. Der nächste Abruf versucht es wieder.');
  if (!res.ok) throw new Error('intervals.icu antwortet mit Fehler ' + res.status);
  return res.json();
}

/* Zugangsdaten: pro Nutzer als verschlüsselte Verbindung, für Nutzer 1 auch die alten Secrets. */
export interface Creds { key: string; id: string }
export async function intervalsCreds(env: Env, uid: number): Promise<Creds | null> {
  const row = await env.DB.prepare("SELECT token_enc FROM connections WHERE user_id = ? AND provider = 'intervals' AND status <> 'disconnected'").bind(uid).first();
  if (row && row.token_enc) { const tk = await decryptJson(env, row.token_enc); if (tk && tk.apiKey && tk.athleteId) return { key: tk.apiKey, id: tk.athleteId }; }
  if (uid === 1 && env.INTERVALS_API_KEY && env.INTERVALS_ATHLETE_ID) return { key: env.INTERVALS_API_KEY, id: env.INTERVALS_ATHLETE_ID };
  return null;
}

/* ---------- Wellness → trend ---------- */
const STANDARD_WELLNESS = new Set(['id', 'ctl', 'atl', 'rampRate', 'ctlLoad', 'atlLoad', 'sportInfo', 'updated', 'weight', 'restingHR', 'hrv', 'hrvSDNN', 'menstrualPhase', 'menstrualPhasePredicted', 'kcalConsumed', 'sleepSecs', 'sleepScore', 'sleepQuality', 'avgSleepingHR', 'soreness', 'fatigue', 'stress', 'mood', 'motivation', 'injury', 'spO2', 'systolic', 'diastolic', 'hydration', 'hydrationVolume', 'readiness', 'baevskySI', 'bloodGlucose', 'lactate', 'bodyFat', 'abdomen', 'vo2max', 'comments', 'steps', 'floorsClimbed', 'respiration', 'carbohydrates', 'protein', 'fatTotal', 'locked', 'tempWeight', 'tempRestingHR']);
const ICU_SLEEP_QUALITY = { 1: 9, 2: 7, 3: 5, 4: 3 }; // intervals: 1 = super … 4 = schlecht → App: /10

export function mapWellness(w) {
  const o: any = {};
  if (isNum(w.ctl)) o.ctl = r1(w.ctl);
  if (isNum(w.atl)) o.atl = r1(w.atl);
  if (isNum(w.ctl) && isNum(w.atl)) o.tsb = r1(w.ctl - w.atl);
  if (isNum(w.restingHR) && w.restingHR > 0) o.restingHR = w.restingHR;
  if (isNum(w.hrv) && w.hrv > 0) o.hrv = Math.round(w.hrv);
  if (isNum(w.spO2) && w.spO2 > 0) o.spo2 = r1(w.spO2);
  if (isNum(w.respiration) && w.respiration > 0) o.breathingRate = r1(w.respiration);
  if (isNum(w.sleepSecs) && w.sleepSecs > 0) o.sleepHours = r1(w.sleepSecs / 3600);
  if (isNum(w.sleepScore) && w.sleepScore > 0) o.sleepQuality = Math.round(w.sleepScore / 10);
  else if (ICU_SLEEP_QUALITY[w.sleepQuality]) o.sleepQuality = ICU_SLEEP_QUALITY[w.sleepQuality];
  if (isNum(w.vo2max) && w.vo2max > 0) o.vo2max = r1(w.vo2max);
  // Auftrag 14: Muskelkater und Müdigkeit (intervals: 1 niedrig … 4 extrem) für die Ampel
  if (isNum(w.soreness) && w.soreness >= 1 && w.soreness <= 4) o.soreness = w.soreness - 1;
  if (isNum(w.fatigue) && w.fatigue >= 1 && w.fatigue <= 4) o.feel = w.fatigue + 1;
  // Zusatzfelder (z. B. von Oura), Namen sind je nach Konto verschieden
  const custom: any[] = [];
  for (const [k, v] of Object.entries(w)) {
    if (STANDARD_WELLNESS.has(k) || !isNum(v)) continue;
    custom.push(k);
    const lk = k.toLowerCase();
    if (/temp/.test(lk) && Math.abs(v) < 5 && o.bodyTemp == null) o.bodyTemp = r2(v);
    else if (/rem/.test(lk) && o.remSleep == null) o.remSleep = Math.round(v > 600 ? v / 60 : v);
    else if (/deep/.test(lk) && o.deepSleep == null) o.deepSleep = Math.round(v > 600 ? v / 60 : v);
    else if (/latency/.test(lk) && o.sleepLatency == null) o.sleepLatency = Math.round(v > 300 ? v / 60 : v);
  }
  return { fields: o, custom };
}

/* Füllt nur leere Felder oder Felder, die unverändert aus einem früheren Abruf stammen. */
export function mergeAuto(existing, incoming) {
  const out = Object.assign({}, existing || {});
  const icu = Object.assign({}, out._icu || {});
  let changed = false;
  for (const [k, v] of Object.entries(incoming)) {
    const cur = out[k];
    const fromIcu = Object.prototype.hasOwnProperty.call(icu, k) && icu[k] === cur;
    if (empty(cur) || fromIcu) {
      if (cur !== v) { out[k] = v; changed = true; }
      if (icu[k] !== v) { icu[k] = v; changed = true; }
    }
  }
  if (changed) out._icu = icu;
  return { record: out, changed };
}

/* ---------- Aktivitäten → Sessions ---------- */
export function activityMetrics(a, sport) {
  const m: any = {};
  const min = isNum(a.moving_time) && a.moving_time > 0 ? a.moving_time / 60 : (isNum(a.elapsed_time) ? a.elapsed_time / 60 : null);
  const dist = isNum(a.distance) && a.distance > 0 ? a.distance : (isNum(a.icu_distance) && a.icu_distance > 0 ? a.icu_distance : null);
  if (min) m.min = Math.round(min);
  if (isNum(a.average_heartrate) && a.average_heartrate > 0) m.hr = Math.round(a.average_heartrate);
  if (sport === 'swim') {
    if (dist) m.meters = Math.round(dist);
    if (dist && min) m.pace100 = secToPace(min * 60 / (dist / 100));
  } else if (dist && (sport === 'run' || sport === 'bike')) {
    m.km = r2(dist / 1000);
    if (sport === 'run' && min) m.pace = secToPace(min * 60 / (dist / 1000));
    if (sport === 'bike') m.speed = r1(isNum(a.average_speed) && a.average_speed > 0 ? a.average_speed * 3.6 : (dist / 1000) / (min / 60));
  }
  // weitere Felder (Auftrag 7): max. Puls, Kadenz, Watt, Entkopplung, Effizienz, drinnen/draußen
  // Auftrag 22: unmögliche Werte nicht übernehmen (gleiche Grenzen wie in der App)
  return cleanImported(sport, { ...fieldsFromIcu(a, sport), ...m }).metrics;
}
function planSessionsByDate(plan) {
  const map: any = {};
  ((plan && plan.weeks) || []).forEach(w => (w.days || []).forEach(d => (d.sessions || []).forEach(s => {
    (map[d.date] = map[d.date] || []).push(Object.assign({}, s, { date: d.date }));
  })));
  return map;
}
function fillEmpty(target, src, srcMap?) {
  let changed = false;
  for (const [k, v] of Object.entries(src)) if (empty(target[k]) && !empty(v)) { target[k] = v; changed = true; if (srcMap) srcMap[k] = 'intervals'; }
  return changed;
}

/* Auftrag 21: intervals.icu-Aktivität als Aufzeichnung (für die Historie), nur Werte, die die API liefert */
export function activityFromIcu(a: any): any | null {
  const sport = sportOf(a && a.type); if (!sport || !a.start_date_local) return null;
  const m = activityMetrics(a, sport); const num = (v: any) => (v == null || v === '' ? null : +v);
  const startMs = Date.parse(a.start_date || '') || Date.parse(a.start_date_local + 'Z');
  const min = num(m.min), km = sport === 'swim' ? (num(m.meters) ? num(m.meters)! / 1000 : null) : num(m.km);
  return { id: 'icu-' + a.id, source: 'intervals', sources: ['intervals'], sport, date: a.start_date_local.slice(0, 10), startMs, name: a.name || undefined,
    indoor: !!a.trainer || /Virtual|Treadmill/.test(a.type || ''), min, elapsedMin: null, km, avgHr: num(m.hr), maxHr: num(m.maxHr), avgPower: num(m.power), np: num(m.np),
    speedKmh: sport !== 'swim' && km && min ? Math.round(km / (min / 60) * 10) / 10 : null, paceSecKm: sport === 'run' && km && min ? Math.round(min * 60 / km) : null,
    ascentM: num(m.ascent), kcal: null, tempC: num(m.temp), hrZones: null, decouplingPct: num(m.decoupling), efficiency: num(m.efficiency), avgCadence: num(m.cadence),
    laps: [], intervals: null, swim: sport === 'swim' ? { poolLengthM: num(m.poolLen), lengths: 0, activeLengths: 0, strokesPerLength: null, metersPerStroke: null, pace100: km && min ? Math.round(min * 60 / (km * 10)) : null, byStroke: {}, longestContinuousM: null, strokeRate: null } : null,
    rpe: num(a.icu_rpe) || null, icuLoad: num(a.icu_training_load) };
}
export const HISTORY_DAYS = 365;
/* einmalig nach dem Verbinden: frühere Workouts (vor dem normalen 6-Wochen-Abruf) nachladen */
export async function importIcuHistory(env: Env, uid: number, creds: Creds): Promise<{ added: number; skipped: number } | null> {
  const done = await getMeta(env, uid, 'icu_history');
  if (done && done.at) return null;
  const today = berlinDate();
  const athlete = encodeURIComponent(String(creds.id).trim());
  const acts = await icuGet(env, creds, `/api/v1/athlete/${athlete}/activities?oldest=${addDaysStr(today, -HISTORY_DAYS)}&newest=${addDaysStr(today, -43)}`);
  const { ingestHistory } = await import('./ingest');
  const r = await ingestHistory(env, uid, (acts || []).map(activityFromIcu).filter(Boolean));
  await setMeta(env, uid, 'icu_history', { at: Date.now(), ...r });
  return r;
}

/* Auftrag 22: Intervalle einer Aktivität (icu_intervals: Belastung/Erholung), als Intervall-Zeilen. Fehler stören den Abruf nicht. */
export async function icuIntervalRows(env: Env, creds: Creds, id: string, sport: string): Promise<any[] | null> {
  if (sport !== 'run' && sport !== 'bike' && sport !== 'swim') return null;
  try {
    const r = await icuGet(env, creds, `/api/v1/activity/${encodeURIComponent(id)}/intervals`);
    const segs = segmentsFromIcu(Array.isArray(r) ? r : r && r.icu_intervals, sport);
    const rows = segs.length ? rowsFromSegments(segs, sport) : [];
    return rows.length ? rows : null;
  } catch { return null; }
}

/* ---------- Hauptlauf ---------- */
export async function runImport(env: Env, uid: number, opts?: any): Promise<any> {
  opts = opts || {};
  const status: any = { at: Date.now(), ok: false, wellnessDays: 0, matched: 0, extras: 0, custom: [] }; let denied = false;
  try {
    const creds = await intervalsCreds(env, uid);
    if (!creds) throw new Error('Noch kein intervals.icu-Schlüssel hinterlegt.');
    const last = await getMeta(env, uid, 'intervals_last');
    const today = berlinDate();
    const oldest = addDaysStr(today, last && last.ok ? -(opts.days || 7) : -42);
    const athlete = encodeURIComponent(String(creds.id).trim());
    const changes: any[] = [];
    const t = Date.now();

    // Wellness
    const wellness = await icuGet(env, creds, `/api/v1/athlete/${athlete}/wellness?oldest=${oldest}&newest=${today}`);
    const existingTrend = await getRecords(env, uid, 'trend', (wellness || []).map(w => w.id));
    const customSeen = new Set();
    for (const w of wellness || []) {
      if (!w || !/^\d{4}-\d{2}-\d{2}$/.test(w.id)) continue;
      const { fields, custom } = mapWellness(w);
      custom.forEach(c => customSeen.add(c));
      if (!Object.keys(fields).length) continue;
      const base = existingTrend[w.id] || { date: w.id };
      const { record, changed } = mergeAuto(base, fields);
      record.date = w.id;
      if (changed) { changes.push({ kind: 'trend', key: w.id, data: record, updatedAt: t }); status.wellnessDays++; }
    }
    status.custom = [...customSeen];

    // Aktivitäten
    const linked = (await getMeta(env, uid, 'icu_links')) || {};
    // Solange noch nie eine Aktivität übernommen wurde, 6 Wochen zurück schauen
    const actOldest = Object.keys(linked).length ? oldest : addDaysStr(today, -42);
    const acts = await icuGet(env, creds, `/api/v1/athlete/${athlete}/activities?oldest=${actOldest}&newest=${today}`);
    const planRec = await getRecord(env, uid, 'plan', 'main');
    const byDate = planSessionsByDate(planRec && planRec.data);
    const sessIds = Object.values(byDate).flat().map(s => s.id);
    const sessRecs = await getRecords(env, uid, 'session', sessIds);
    const usedThisRun = new Set(Object.values(linked).filter(l => l.kind === 'session').map(l => l.key));
    const usedCustom = new Set(Object.values(linked).filter(l => l.kind === 'custom').map(l => l.key));
    let customsByKey = null, manual = null;
    const sorted = (acts || []).filter(a => a && a.id && a.start_date_local).sort((a, b) => a.start_date_local.localeCompare(b.start_date_local));
    // Übersicht ohne Werte: wie viele Aktivitäten, aus welcher Quelle, welche Sportarten
    const A = status.activities = { total: (acts || []).length, already: 0, ignored: {}, sources: {}, stubs: 0 };
    for (const a of acts || []) {
      const src = String((a && a.source) || 'unbekannt');
      A.sources[src] = (A.sources[src] || 0) + 1;
      if (a && !a.type && !a.moving_time) A.stubs++;
    }
    // Auftrag 13: dieselbe Zuordnung wie bei Uhr/HealthFit (gleicher Tag und Sport, Uhrzeit und Dauer möglichst nah).
    // Eine Einheit, die schon mit einer Aufzeichnung verknüpft ist, nimmt nur dieselbe Einheit (Start ±30 min) auf – sonst Dubletten.
    const actRecs = await getRecords(env, uid, 'activity');
    let ivBudget = 8; // Auftrag 22: höchstens 8 Intervall-Abrufe je Lauf (Abrufgrenzen schonen)
    const startOfLinked = (st: any) => { const ar = st && st.activityId ? actRecs[st.activityId] : null; return ar && isNum(ar.startMs) ? ar.startMs : null; };
    for (const a of sorted) {
      const id = String(a.id);
      if (linked[id]) { A.already++; continue; }
      const sport = sportOf(a.type);
      if (!sport) { const t = String(a.type || 'ohne Sportart'); A.ignored[t] = (A.ignored[t] || 0) + 1; continue; }
      const date = a.start_date_local.slice(0, 10);
      const metrics = activityMetrics(a, sport);
      if (ivBudget > 0 && (sport === 'run' || sport === 'bike' || sport === 'swim')) { ivBudget--; const rows = await icuIntervalRows(env, creds, id, sport); if (rows) metrics.intervals = rows; }
      const extra: any = { icuId: id };
      const startMs = Date.parse(a.start_date || '') || Date.parse(a.start_date_local + 'Z') || null;
      if (startMs) extra.icuStart = startMs;
      if (isNum(a.icu_training_load)) extra.icuLoad = Math.round(a.icu_training_load);
      const sameOrFree = (st: any) => { const s0 = startOfLinked(st); return s0 == null ? !(st && st.activityId) : !!startMs && Math.abs(s0 - startMs) <= 30 * 60000; };
      customsByKey = customsByKey || await getRecords(env, uid, 'custom');
      const candList = [
        ...(byDate[date] || []).filter(s => s.sport === sport && !usedThisRun.has(s.id) && !((sessRecs[s.id] || {}).skipped) && !s.cancelled && sameOrFree(sessRecs[s.id])).map(s => ({ kind: 'session' as const, item: s, st: sessRecs[s.id] || {} })),
        ...Object.values(customsByKey).filter((c: any) => c && c.date === date && c.sport === sport && !c.icuId && !usedCustom.has(c.id) && sameOrFree(c)).map((c: any) => ({ kind: 'custom' as const, item: c, st: c }))
      ];
      const best = startMs ? pickMatch(candList, { startMs, min: metrics.min || null }) : candList[0] || null;
      const cand = best && best.kind === 'session' ? best.item : null;
      manual = best && best.kind === 'custom' ? best.item : null;
      if (cand) {
        const st = Object.assign({ completed: false, notes: '' }, sessRecs[cand.id] || {});
        st.metrics = Object.assign({}, st.metrics || {}); st.metricsSrc = Object.assign({}, st.metricsSrc || {});
        fillEmpty(st.metrics, metrics, st.metricsSrc);
        st.completed = true;
        if (empty(st.rpe) && isNum(a.icu_rpe) && a.icu_rpe > 0) st.rpe = String(a.icu_rpe);
        Object.assign(st, extra);
        sessRecs[cand.id] = st; usedThisRun.add(cand.id);
        changes.push({ kind: 'session', key: cand.id, data: st, updatedAt: t });
        linked[id] = { kind: 'session', key: cand.id, date };
        status.matched++;
      } else if (manual) {
        // Selbst eingetragene Extra-Einheit desselben Tages und Sports: nur ergänzen, nicht doppelt anlegen
        const c = Object.assign({}, manual);
        c.metrics = Object.assign({}, c.metrics || {}); c.metricsSrc = Object.assign({}, c.metricsSrc || {});
        fillEmpty(c.metrics, metrics, c.metricsSrc);
        if (empty(c.plannedMinutes) && metrics.min) c.plannedMinutes = metrics.min;
        Object.assign(c, extra);
        usedCustom.add(c.id);
        changes.push({ kind: 'custom', key: c.id, data: c, updatedAt: t });
        linked[id] = { kind: 'custom', key: c.id, date };
        status.matched++;
      } else {
        const key = 'icu-' + id;
        const w = Object.assign({
          id: key, date, sport, title: a.name || 'Aktivität', description: '',
          plannedMinutes: metrics.min || null, plannedKm: metrics.km != null ? metrics.km : (metrics.meters ? r2(metrics.meters / 1000) : null),
          metrics, metricsSrc: Object.fromEntries(Object.keys(metrics).map(k => [k, 'intervals'])), auto: true
        }, extra);
        changes.push({ kind: 'custom', key, data: w, updatedAt: t });
        linked[id] = { kind: 'custom', key, date };
        status.extras++;
      }
    }

    if (changes.length) await putRecords(env, uid, changes);
    // Verknüpfungen nur so lange merken, wie sie abgerufen werden könnten
    const keepFrom = addDaysStr(today, -60);
    Object.keys(linked).forEach(k => { if (linked[k].date < keepFrom) delete linked[k]; });
    await setMeta(env, uid, 'icu_links', linked);
    status.ok = true;
    // Auftrag 21: einmalig die Historie (12 Monate) nachladen; ein Fehler dabei stört den normalen Abruf nicht
    try { const h = await importIcuHistory(env, uid, creds); if (h) status.history = h; } catch (e) { status.historyError = String((e as Error).message || e).slice(0, 120); }
  } catch (e) {
    status.error = e.message; denied = !!(e && (e as any).denied);
  }
  await setMeta(env, uid, 'intervals_last', status);
  // Auftrag 46: letzter Abruf auch in der Verbindung; nur ein abgelehnter Schlüssel heißt „neu verbinden“
  await env.DB.prepare("UPDATE connections SET last_sync_at = ?, last_ok_at = CASE WHEN ? THEN ? ELSE last_ok_at END, last_error = ?, status = ? WHERE user_id = ? AND provider = 'intervals' AND status <> 'disconnected'")
    .bind(Date.now(), status.ok ? 1 : 0, Date.now(), status.ok ? null : String(status.error || '').slice(0, 300), status.ok ? 'connected' : denied ? 'reauth' : 'error', uid).run();
  return status;
}
