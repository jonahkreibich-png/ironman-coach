import {effectiveCustomBuckets} from './custom-state26';
/* Gemeinsame Coach-Logik für App und Server (keine Abhängigkeiten, keine DOM-Zugriffe). */
// Bewusst locker typisiert: Datensätze kommen aus Sync und Backups und sind nicht immer vollständig.
import { GENERIC_LTHR, sleepNeed, swimBase, dayCapOn } from './profile';
import { loadSeriesFromDaily, validDate } from './load';
import * as W from './workouts';
import * as K from './keysessions';
import { rulesOf, evaluate, dayLimit } from './constraints';
import { parseFor } from './ruleparse';
import { actualMetrics, effectiveActivity, changedOf, actualSport, plannedLoadDropped, effectiveSession, changeKeepsStage, changeZone } from './results';
import { evaluateIntervals } from './intervals';
import { hardBlocked, repairLongShare, freqByVolume, countSport, isBrick, cutAdj } from './trainingrules';
import { zoneSeconds } from './activity/analyze';
import { LIB } from './workoutlib';
import { familyStands, famOf, FAM_STEPS, FAM_NAME, stageForWork, stepForWork, lastLine, keyCheck, workOfSpec } from './familystand';
import { runQualitySpec, bikeQualitySpec, runEasyForm, bikeEasyForm, swimQuality } from './workoutbuild';
import { localDate } from './tz';
import { normalWeek, sig as repeatSig, isHardSession } from './intensity';
/* ---------- Datum ---------- */
/* Auftrag 30: gemerkt (reine Funktion, wird beim Neuzeichnen tausendfach mit denselben Werten gerufen – Ampel-Verlauf, Belastung) */
const ADD_DAYS = new Map<string, string>();
/* Woche der letzten 60 Tage bis heute (Wochenbeginn notfalls aus dem ersten Tag – Pläne aus Tests und alten Ständen haben ihn nicht) */
function recentWeek(w, date) { const st = w.startDate || ((w.days || [])[0] || {}).date; return !!st && (w.endDate || addDays(st, 6)) > addDays(date, -60) && st <= date; }
function addDays(s, n) {
  const k = s + '|' + n; const hit = ADD_DAYS.get(k); if (hit !== undefined) return hit;
  const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); const r = d.toISOString().slice(0, 10);
  if (ADD_DAYS.size > 50000) ADD_DAYS.clear();
  ADD_DAYS.set(k, r); return r;
}
function illnessAt(periods, date) { return (periods || []).find(p => p && p.start && date >= p.start && (!p.end || date <= p.end)) || null; }
const num = v => (typeof v === 'number' && isFinite(v)) ? v : null;
const fmt = (v, d?) => { const s = d != null ? Number(v).toFixed(d) : String(Math.round(v * 10) / 10); return s.replace('.', ','); };
const sign = (v, d) => (v > 0 ? '+' : v < 0 ? '−' : '±') + fmt(Math.abs(v), d);

/* ---------- Phase 3: Tagesampel ---------- */
const BASE_DAYS = 28;      // gleitende Grundlage
const MIN_DAYS = 7;        // darunter gelten feste Rückfall-Grenzwerte
const DEFAULT_SLEEP_NEED = [7.5, 9];

function stats(vals) {
  if (!vals.length) return null;
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  const sd = vals.length > 1 ? Math.sqrt(vals.reduce((a, b) => a + (b - mean) * (b - mean), 0) / (vals.length - 1)) : 0;
  return { mean, sd, n: vals.length };
}
/* Persönlicher Normalbereich aus den 28 Tagen vor `date`, Krankheitstage ausgeschlossen. */
function baselineOf(trend, illness, date, key, transform?) {
  const from = addDays(date, -BASE_DAYS);
  const vals = [];
  (trend || []).forEach(p => {
    if (!p || p.date >= date || p.date < from || illnessAt(illness, p.date)) return;
    const v = num(p[key]); if (v == null || (key === 'hrv' && v <= 0)) return;
    vals.push(transform ? transform(v) : v);
  });
  return stats(vals);
}

/* Morgenwerte für einen Tag: heute, sonst bis zu 2 Tage alt (dann "stale"). */
const RECOVERY_KEYS = ['feel', 'soreness', 'sleepHours', 'sleepQuality', 'restingHR', 'hrv', 'breathingRate', 'remSleep', 'deepSleep', 'sleepLatency', 'bodyTemp', 'spo2'];
function hasRecovery(p) { return !!p && RECOVERY_KEYS.some(k => p[k] != null); }
function pointFor(trend, date) {
  const byDate = {}; (trend || []).forEach(p => { if (p) byDate[p.date] = p; });
  if (hasRecovery(byDate[date])) return { p: byDate[date], stale: false };
  for (let i = 1; i <= 2; i++) { const q = byDate[addDays(date, -i)]; if (hasRecovery(q)) return { p: q, stale: true }; }
  return { p: null, stale: false };
}
function latestLoad(trend, date) {
  const arr = (trend || []).filter(p => p && p.date <= date && num(p.ctl) != null && num(p.atl) != null && p.ctl > 0);
  return arr.length ? arr[arr.length - 1] : null;
}

/* Auftrag 14: Bereitschaft als EIN Wert 0-100. Farbe, Wort und Text kommen nur aus diesem Wert:
   ab 70 grün (normal trainieren), 45-69 gelb (lockerer, Intensität raus), unter 45 rot (Ruhe oder ganz locker).
   Jeder Einzelwert zieht Punkte ab und hat seine eigene Ampelfarbe; ein gelber Einzelwert begrenzt auf 69, ein roter auf 44.
   Fehlen die Morgenwerte von heute oder ist nur ein Wert da, ist die Ampel „unsicher“ (Stufe 3) statt grün. */
const READY_GREEN = 70, READY_YELLOW = 45;
const CORE_KEYS = ['hrv', 'restingHR', 'sleepHours', 'sleepQuality', 'feel', 'soreness'];
function levelOfScore(score) { return score >= READY_GREEN ? 0 : score >= READY_YELLOW ? 1 : 2; }

/**
 * Bewertet einen Tag. Liefert Stufe (0 grün, 1 gelb, 2 rot, 3 unsicher), Score 0-100 (bei 3: null),
 * 1-3 Gründe in einfachen Worten und die Einzelwerte (crits, jeweils mit st: ok | warn | bad | none).
 * fallback: { rhrMax, hrvMin, tempMax, sleepNeed, load: { ctl, atl } } aus Einstellungen und Plan.
 * Persönliche Basis: 28 Tage (ab 7 Tagen Werte), vorläufig ab 3 Tagen mit weiteren Grenzen, sonst feste Grenzen aus den Einstellungen.
 */
function readinessFor(trend, illness, date, fallback) {
  fallback = fallback || {};
  const { p, stale } = pointFor(trend, date);
  const crits = [], reasons = [];
  let score = 100, cap = 100, personal = false;
  const add = (c) => { crits.push(c); if (c.st === 'warn') cap = Math.min(cap, READY_GREEN - 1); if (c.st === 'bad') cap = Math.min(cap, READY_YELLOW - 1); };
  const why = (st, text, w) => { if (st === 'warn' || st === 'bad') reasons.push({ l: st === 'bad' ? 2 : 1, why: text, w: w || 1 }); };
  const ill = illnessAt(illness, date);
  const ret = !ill && returnStageActive(illness, date);

  // Krankheit
  if (ill) { add({ k: 'Krankheit', v: 'krank', t: 'seit ' + dm(ill.start), st: 'bad' }); why('bad', 'du bist krank eingetragen', 5); score -= 80; }
  else if (ret) { add({ k: 'Krankheit', v: 'Wiedereinstieg', t: 'nach Krankheit nur locker', st: 'warn' }); why('warn', 'Wiedereinstieg nach Krankheit', 3); score -= 15; }

  const q = p && !stale ? p : null;   // nur Werte von heute zählen
  if (q) {
    // HFV: ln(HFV), 3-Tage-Schnitt gegen Ausreißer, z-Wert gegen den persönlichen Normalbereich
    if (num(q.hrv) != null && q.hrv > 0) {
      const base = baselineOf(trend, illness, q.date, 'hrv', Math.log);
      if (base && base.n >= MIN_DAYS && base.sd > 0) {
        personal = true;
        const recent = (trend || []).filter(x => x && x.date <= q.date && x.date > addDays(q.date, -3) && num(x.hrv) > 0 && !illnessAt(illness, x.date)).map(x => Math.log(x.hrv));
        const avg = recent.length ? recent.reduce((a, b) => a + b, 0) / recent.length : Math.log(q.hrv);
        const z = (avg - base.mean) / base.sd;
        const st = z < -1.5 ? 'bad' : z < -1 ? 'warn' : 'ok';
        add({ k: 'HFV', v: fmt(q.hrv, 0) + ' ms', t: `normal ${fmt(Math.exp(base.mean), 0)} · z ${sign(z, 1)}`, st });
        score -= Math.max(0, -z) * 15;
        why(st, st === 'bad' ? 'Erholungswert (HFV) deutlich unter deinem Normalbereich' : 'Erholungswert (HFV) etwas unter deinem Normalbereich', st === 'bad' ? 3 : 2);
      } else if (base && base.n >= 3 && num(fallback.hrvMin) == null) {
        // vorläufige Basis (3-6 Tage): nur deutliche Abweichungen zählen
        const norm = Math.exp(base.mean); const pct = (q.hrv / norm - 1) * 100;
        const st = pct <= -30 ? 'bad' : pct <= -20 ? 'warn' : 'ok';
        add({ k: 'HFV', v: fmt(q.hrv, 0) + ' ms', t: `vorläufig normal ${fmt(norm, 0)} (${base.n}/${MIN_DAYS} Tage)`, st });
        score -= Math.max(0, -pct) * 0.6;
        why(st, st === 'bad' ? 'HFV deutlich unter den letzten Tagen' : 'HFV unter den letzten Tagen', st === 'bad' ? 3 : 2);
      } else if (num(fallback.hrvMin) == null) {
        add({ k: 'HFV', v: fmt(q.hrv, 0) + ' ms', t: `Normalbereich wird gelernt (${base ? base.n : 0}/${MIN_DAYS} Tage)`, st: 'none' });
      } else {
        const st = q.hrv >= fallback.hrvMin ? 'ok' : (q.hrv >= fallback.hrvMin - 7 ? 'warn' : 'bad');
        add({ k: 'HFV', v: fmt(q.hrv, 0) + ' ms', t: `Ziel ≥${fallback.hrvMin}`, st });
        if (st !== 'ok') score -= st === 'bad' ? 25 : 12;
        why(st, st === 'bad' ? 'Erholungswert (HFV) deutlich niedrig' : 'Erholungswert (HFV) etwas niedrig', st === 'bad' ? 3 : 2);
      }
    }
    // Ruhepuls: heute minus Normalwert
    if (num(q.restingHR) != null && q.restingHR > 0) {
      const base = baselineOf(trend, illness, q.date, 'restingHR');
      if (base && base.n >= MIN_DAYS) {
        personal = true;
        const d = q.restingHR - base.mean;
        const st = d >= 5 ? 'bad' : d >= 3 ? 'warn' : 'ok';
        add({ k: 'Ruhepuls', v: fmt(q.restingHR, 0), t: `normal ${fmt(base.mean, 0)} · ${sign(d, 0)}`, st });
        score -= Math.max(0, d) * 4;
        why(st, `Ruhepuls ${fmt(d, 0)} Schläge über normal`, st === 'bad' ? 3 : 2);
      } else if (base && base.n >= 3 && num(fallback.rhrMax) == null) {
        const d = q.restingHR - base.mean;
        const st = d >= 8 ? 'bad' : d >= 5 ? 'warn' : 'ok';
        add({ k: 'Ruhepuls', v: fmt(q.restingHR, 0), t: `vorläufig normal ${fmt(base.mean, 0)} · ${sign(d, 0)} (${base.n}/${MIN_DAYS} Tage)`, st });
        score -= Math.max(0, d - 2) * 3;
        why(st, `Ruhepuls ${fmt(d, 0)} Schläge über den letzten Tagen`, st === 'bad' ? 3 : 2);
      } else if (num(fallback.rhrMax) == null) {
        add({ k: 'Ruhepuls', v: fmt(q.restingHR, 0), t: `Normalbereich wird gelernt (${base ? base.n : 0}/${MIN_DAYS} Tage)`, st: 'none' });
      } else {
        const st = q.restingHR <= fallback.rhrMax ? 'ok' : (q.restingHR <= fallback.rhrMax + 2 ? 'warn' : 'bad');
        add({ k: 'Ruhepuls', v: fmt(q.restingHR, 0), t: `Ziel ≤${fallback.rhrMax}`, st });
        if (st !== 'ok') score -= st === 'bad' ? 20 : 10;
        why(st, st === 'bad' ? 'Ruhepuls deutlich erhöht' : 'Ruhepuls leicht erhöht', st === 'bad' ? 3 : 2);
      }
    }
    // Temperatur-Abweichung
    if (num(q.bodyTemp) != null) {
      const v = q.bodyTemp;
      const st = v >= 0.5 ? 'bad' : v >= 0.3 ? 'warn' : 'ok';
      add({ k: 'Temp.', v: sign(v, 1) + ' °C', t: 'Grenze +0,3', st });
      score -= Math.max(0, v) * 40;
      why(st, st === 'bad' ? 'Temperatur erhöht – wirst du krank?' : 'Temperatur leicht erhöht', st === 'bad' ? 4 : 2);
    }
    // Schlaf: Bedarf aus dem Profil (Jugendliche brauchen mehr)
    const NEED = (fallback.sleepNeed && fallback.sleepNeed.length === 2) ? fallback.sleepNeed : DEFAULT_SLEEP_NEED;
    const needTxt = fmt(NEED[0]) + '-' + fmt(NEED[1]) + ' h';
    if (num(q.sleepHours) != null || num(q.sleepQuality) != null) {
      const h = num(q.sleepHours), sq = num(q.sleepQuality);
      const veryShort = h != null && h < Math.min(5, NEED[0] - 2.5);
      const short = h != null && h < Math.min(7, NEED[0] - 0.5), poor = sq != null && sq < 5;
      // Auftrag 18: kurzer Schlaf nimmt die Intensität raus (gelb), sagt aber nicht allein alles ab
      const st = veryShort || short || poor ? 'warn' : 'ok';
      add({ k: 'Schlaf', v: h != null ? fmt(h, 1) + ' h' : fmt(sq, 0) + '/10', t: (h != null && sq != null ? 'Qualität ' + fmt(sq, 0) + ' · ' : '') + 'Bedarf ' + needTxt, st });
      if (h != null && h < NEED[0]) score -= (NEED[0] - h) * 8;
      if (sq != null && sq < 7) score -= (7 - sq) * 3;
      if (short || veryShort) why(st, `nur ${fmt(h, 1)} h geschlafen (du brauchst ${needTxt})`, veryShort ? 3 : 2);
      else if (poor) why('warn', 'schlecht geschlafen', 1);
    }
    // Gefühl und Muskelkater (Morgen-Eingabe oder intervals.icu): Gefühl 1 sehr frisch … 5 sehr müde, Muskelkater 0 keiner … 3 stark
    const feel = num(q.feel), sore = num(q.soreness);
    if (feel != null || sore != null) {
      const fSt = feel == null ? 'ok' : feel >= 4 ? 'warn' : 'ok';
      const sSt = sore == null ? 'ok' : sore >= 2 ? 'warn' : 'ok';
      const st = fSt === 'warn' || sSt === 'warn' ? 'warn' : 'ok';
      const FEEL_TXT = ['', 'sehr frisch', 'frisch', 'normal', 'müde', 'sehr müde'], SORE_TXT = ['kein Muskelkater', 'leichter Muskelkater', 'Muskelkater', 'starker Muskelkater'];
      const parts = [feel != null ? FEEL_TXT[Math.round(feel)] || '' : '', sore != null ? SORE_TXT[Math.round(sore)] || '' : ''].filter(Boolean);
      add({ k: 'Gefühl', v: parts[0] || '–', t: parts.slice(1).join(' · ') || 'dein Gefühl am Morgen', st });
      if (feel != null && feel >= 4) score -= feel >= 5 ? 22 : 12;
      if (sore != null && sore >= 2) score -= sore >= 3 ? 20 : 10;
      if (st === 'warn') why('warn', [feel != null && feel >= 4 ? (feel >= 5 ? 'du fühlst dich sehr müde' : 'du fühlst dich müde') : '', sore != null && sore >= 2 ? (sore >= 3 ? 'starker Muskelkater' : 'Muskelkater') : ''].filter(Boolean).join(', '), 2);
    }
  }

  // Belastung: Form (TSB = Fitness − Müdigkeit) und ACWR (Müdigkeit / Fitness), erst ab etwas Trainingsverlauf (Fitness ≥ 15)
  const LF = fallback.load && num(fallback.load.ctl) != null && num(fallback.load.atl) != null ? fallback.load : latestLoad(trend, date);
  if (LF && !ill) {
    const ctl = LF.ctl, atl = LF.atl, tsb = ctl - atl;
    if (ctl >= 15) {
      const r = atl / ctl, rel = tsb / ctl;
      const st = (r > 2 || rel < -0.6) ? 'bad' : (r > 1.5 || rel < -0.35) ? 'warn' : 'ok';
      add({ k: 'Belastung', v: 'Form ' + sign(tsb, 0), t: `zuletzt ${fmt(r, 2)} × gewohnt · gut 0,8-1,3`, st });
      if (r > 1.3) score -= (r - 1.3) * 50;
      if (rel < -0.2) score -= (-rel - 0.2) * 40;
      why(st, st === 'bad' ? 'Belastung zuletzt viel zu hoch (etwa ' + Math.round((r - 1) * 100) + ' % mehr als gewohnt)' : 'Belastung zuletzt sehr hoch (etwa ' + Math.round((r - 1) * 100) + ' % mehr als gewohnt)', st === 'bad' ? 3 : 2);
    } else add({ k: 'Belastung', v: 'Form ' + sign(tsb, 0), t: 'noch zu wenig Trainingsverlauf', st: 'none' });
  }

  score = Math.max(0, Math.min(cap, Math.round(score)));
  // Sicherheit: Werte von heute, mindestens zwei (HFV, Ruhepuls, Schlaf, Gefühl). Rote oder gelbe Zeichen gelten auch einzeln.
  const have = q ? CORE_KEYS.filter(k => num(q[k]) != null && !(k === 'sleepQuality' && num(q.sleepHours) != null) && !(k === 'soreness' && num(q.feel) != null)).length : 0;
  let level = levelOfScore(score), uncertain = '';
  if (!ill && !ret && level === 0 && have < 2) { uncertain = q ? 'few' : 'none'; level = 3; }
  reasons.sort((a, b) => b.l - a.l || b.w - a.w);
  // Für „unsicher“: wie es nach den letzten (alten) Werten aussah
  let staleLevel = null;
  if (level === 3 && p && stale) { const old = readinessFor(trend, illness, p.date, fallback); staleLevel = old.level; }
  return { level, score: level === 3 ? null : score, reasons: reasons.slice(0, 3).map((r, i) => i ? r.why : r.why.charAt(0).toUpperCase() + r.why.slice(1)), /* Auftrag 55: Gründe stehen klein (außer Nomen), nur der erste beginnt groß – „…, nur 6,4 h geschlafen“ */ crits, personal, point: q || p, stale: !q && !!p, uncertain, staleLevel, have };
}

/* Wort, Satz und Farbe zur Bereitschaft: überall dieselben (Heute, Morgen-Nachricht, Coach). */
const READY_WORDS = ['Bereit', 'Locker', 'Ruhe', 'Unsicher'];
const READY_ACTION = ['normal trainieren', 'lockerer trainieren, Intensität raus', 'Ruhe oder nur ganz locker', ''];
function readinessLine(R) {
  if (!R) return '';
  if (R.level === 3) {
    const base = R.uncertain === 'few' ? `Ampel unsicher – nur ${R.crits.filter(c => ['HFV', 'Ruhepuls', 'Schlaf', 'Gefühl'].includes(c.k)).map(c => c.k === 'Gefühl' ? 'dein Gefühl' : c.k).join(', ') || 'ein Wert'} von heute.` : 'Ampel unsicher – keine Morgenwerte.';
    return base + ' ' + (R.uncertain === 'few' ? 'Mit Schlaf und Ruhepuls oder HFV wird sie sicher.' : 'Trag Schlaf und Ruhepuls ein oder verbinde Uhr oder Ring.');
  }
  const head = `${['Grün', 'Gelb', 'Rot'][R.level]} (${R.score}/100): ${READY_ACTION[R.level]}.`;
  if (R.level === 0) return head + ' Alles im grünen Bereich.';
  return head + ' ' + (R.reasons.join(', ') || 'Einige Werte sind auffällig') + '.';
}

/* Verlauf der letzten n Tage (nur Tage mit Morgenwerten). */
function readinessHistory(trend, illness, date, n, fallback) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = addDays(date, -i);
    const own = (trend || []).find(p => p && p.date === d);
    if (!hasRecovery(own)) { out.push({ date: d, level: null, score: null, ill: !!illnessAt(illness, d) }); continue; }
    const r = readinessFor(trend, illness, d, i === 0 ? fallback : { ...(fallback || {}), load: null });
    out.push({ date: d, level: r.level, score: r.score, ill: !!illnessAt(illness, d) });
  }
  return out;
}

function readinessInputs(state: any, weeks: any[], profile: any, date: string) {
  const fb: any = { ...(state.settings?.readiness || {}), sleepNeed: sleepNeed(profile, date) };
  try { const L = loadBaseline(state, weeks || [], date); fb.load = L.ctl != null && L.atl != null ? { ctl: L.ctl, atl: L.atl } : null; }
  catch { fb.load = null; }
  return fb;
}
function readinessSnapshot(state: any, weeks: any[], profile: any, date: string) {
  const trend = [...(state.trend || [])].filter(Boolean).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const fallback = readinessInputs(state, weeks, profile, date);
  const r = readinessFor(trend, state.illnessPeriods || [], date, fallback);
  // Deterministischer Änderungsbeleg, kein Sync-Zeitstempel und keine Sicherheits-Signatur.
  const input = JSON.stringify([date, trend.filter(p => p.date <= date && p.date >= addDays(date, -30)), state.illnessPeriods || [], fallback]);
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) hash = Math.imul(hash ^ input.charCodeAt(i), 16777619);
  const sources = [...new Set([...(state.trend || []).flatMap(p => Object.values(p?._src || {})), ...Object.values(state.activities || {}).flatMap((a: any) => a ? [a.source, ...(a.sources || [])] : [])].filter(Boolean))];
  return { ...r, date, sources, source: 'canonical-state', version: 'readiness-v1-' + (hash >>> 0).toString(16), dataDate: r.point?.date || null };
}

/* ================= Phase 4: Belastung ================= */
/* Schwellenpuls aus Profil oder Einstellungen, sonst eine allgemeine Formel (keine Werte einer Person) */
const LTHR_DEFAULT = GENERIC_LTHR;
function thrOf(state) { return (state && state.profile && state.profile.thresholds) || (state && state.settings) || {}; }
/* Auftrag 46: Schwimm-Ziele aus derselben Quelle wie Plan und Anleitung */
const swimThr = (state, today) => (state && state.profile && state.profile.thresholds ? swimBase(state.profile, today) : null);
const toNum = v => { if (v == null || v === '') return null; const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : null; };
const clone = o => JSON.parse(JSON.stringify(o));
const HARD_RE = /sweet|schwelle|intervall|vo2|zone\s*[45]|\bz[45]\b|tempo|\d\s*[×x]\s*\d/i;
// Spiel: aus der Bauanleitung (Teamname wie „Spielvereinigung“ zählt nicht), sonst aus dem Titel (alte Pläne)
function isGame(s) { if (!s || s.sport !== 'football') return false; if (s.spec && s.spec.kind) return s.spec.kind === 'game'; return /(spiel|match)\b/i.test(s.title || ''); } // auch „Fussballspiel“, nicht „Spielvereinigung“
const EASED_RE = /^(Zone 2|Locker) statt/;
function isIntervals(s) {
  // Der sichtbare Name darf kurze kontrollierte Tempowechsel nicht nachträglich
  // zu einer harten Einheit machen. Die strukturierten Schritte sind maßgeblich.
  if (s?.spec?.kind === 'fartlek' && !s.hard && (s.spec.steps || []).every(x => (x.zone || 0) <= 3)) return false;
  // Auftrag 19: lockere Formen der Einheiten-Bibliothek (Progressionslauf, Hügelsprints, kurze schnelle Schwimm-Stücke) sind keine Intervall-Einheit
  if (!s?.hard && (['progression', 'hills'].includes(s?.spec?.kind) || s?.spec?.lib?.key === 'swim.fast')) return false;
  return !!s && ['run', 'bike', 'swim'].includes(s.sport) && !EASED_RE.test(s.title || '') && HARD_RE.test((s.title || '') + ' ' + (s.zone || ''));
}
function isLong(s) {
  if (!s || EASED_RE.test(s.title || '')) return false;
  const m = s.plannedMinutes || 0;
  return (s.sport === 'run' && (m >= 75 || /lang/i.test(s.title || ''))) || (s.sport === 'bike' && (m >= 120 || /lang/i.test(s.title || '')));
}
function isKey(s) { return isIntervals(s) || isLong(s); }
function isHard(s) { return isKey(s) || isGame(s); }
function isTestOrRace(s) { return /test|wettkampf|rennen|race|triathlon/i.test((s && s.title) || ''); }
function defaultMinutes(s) { if (s.plannedMinutes) return s.plannedMinutes; if (s.sport === 'football') return isGame(s) ? 60 : 90; return 0; }

/* Belastung einer erledigten Einheit (TSS-ähnlich).
   intervals-Last > hrTSS mit Puls > RPE-Schätzung. Schwimmen und Kraft immer über RPE. */
function sessionLoad(s, st, thr?) {
  st = st || {};
  // Auftrag 29: anders gemacht → Belastung des Gemachten (Sportart, ohne die geplante Härte)
  // Auftrag 30: alle Arten über eine Stelle (Sportart, tatsächliche Zone, Härte des Gemachten)
  if (changedOf(st)) s = effectiveSession(s, st); const m = st.metrics || {};
  const corrected = ['min', 'hr', 'power', 'normalizedPower'].some(k => st.metricsManual?.[k] || st.metricsSrc?.[k] === 'manual');
  if (toNum(st.icuLoad) != null && !corrected) return Math.max(0, Math.round(toNum(st.icuLoad)));
  const min = toNum(m.min) != null ? toNum(m.min) : defaultMinutes(s);
  if (!min || min < 0) return 0;
  const h = min / 60, hr = toNum(m.hr);
  // Ohne NP ist Durchschnittsleistung nur eine Näherung für gleichmäßige Fahrten.
  const power = toNum(m.normalizedPower) ?? toNum(m.power);
  if (s.sport === 'bike' && power > 0 && toNum(thr && thr.ftp) > 0) return Math.round(h * Math.pow(power / thr.ftp, 2) * 100);
  // Auftrag 40 (Vorschlag 2): Teamsport aus der Zeit in den Zonen (Pulsverlauf oder Runden der Uhr) – Halbzeit und Bank drücken den
  // Ø Puls, die harten Abschnitte eines Spiels gingen darin unter. Je Zone die Mitte des Bereichs (Anteil vom Schwellenpuls).
  // Auftrag 54 (2): Laufen und Rad genauso – aus der Zeit in den Zonen (Zonen der Uhr, Runden, Minuten-Verlauf oder der von Hand eingetragene
  // Ablauf mit Puls je Abschnitt bzw. Wiederholung) statt aus dem Ø Puls. Bei wechselnder Intensität (Intervalle, Spiel) unterschätzt der
  // Ø Puls die Belastung, weil harte Minuten im Quadrat zählen. Zeit ohne Puls (z. B. Pausen) zählt wie Zone 1.
  if (s.sport === 'football' || s.sport === 'run' || s.sport === 'bike' || s.sport === 'walk') {
    const lthr = s.sport === 'bike' ? ((thr && thr.lthrBike) || LTHR_DEFAULT.bike) : ((thr && thr.lthrRun) || LTHR_DEFAULT.run);
    const own = ablaufLaps(m);
    // von Hand geändert (nicht nur derselbe Wert wie die Uhr bestätigt): dann gelten Runden und Zonen der Uhr nicht mehr
    const handHr = ['hr', 'min'].some(k => (st.metricsManual?.[k] || st.metricsSrc?.[k] === 'manual') && !(st.metricsAuto && st.metricsAuto[k] != null && toNum(st.metricsAuto[k]) === toNum((st.metrics || {})[k])));
    // Reihenfolge (fein vor grob): eigener Ablauf mit Puls → Minuten-Verlauf der Uhr → Zeit je Zone der Uhr → Runden der Uhr.
    // Jede Zeitspanne zählt mit ihrem eigenen Puls (harte Minuten im Quadrat); nur Zeit je Zone: je Zone die Mitte des Bereichs.
    const fromOwn = lapLoad(own, lthr, min);
    if (fromOwn != null) return fromOwn;
    if (!handHr) {
      const fromSeries = lapLoad(seriesLaps(st.series, min), lthr, min);
      if (fromSeries != null) return fromSeries;
      const zs = zoneSeconds({ hrZones: st.hrZones, laps: null, min }, lthr);
      const tot = zs ? zs.reduce((a, x) => a + x, 0) : 0;
      if (zs && tot >= 600) return zoneLoad(zs, min);
      const fromLaps = lapLoad(st.laps, lthr, min);
      if (fromLaps != null) return fromLaps;
    }
  }
  if (hr && hr > 60 && s.sport !== 'swim' && s.sport !== 'strength') {
    const lthr = s.sport === 'bike' ? ((thr && thr.lthrBike) || LTHR_DEFAULT.bike) : ((thr && thr.lthrRun) || LTHR_DEFAULT.run);
    return Math.round(h * Math.pow(hr / lthr, 2) * 100);
  }
  const rpe = toNum(st.rpe);
  // Ohne RPE: Fußball 6 (Spiel 7), sonst dieselbe Schätzung wie für die geplante Einheit
  const IF = rpe != null ? Math.max(0, Math.min(rpe / 9, 1.05)) : plannedIF(s);
  return Math.round(h * IF * IF * 100);
}
/** Auftrag 54 (2): Belastung aus Zeit je Zone (nur wenn die Uhr keinen Verlauf liefert): je Zone die Mitte des Bereichs (Anteil vom Schwellenpuls) */
const ZONE_IF = [0.7, 0.85, 0.91, 0.965, 1.05];
function zoneLoad(zs, min) {
  const tot = zs.reduce((a, x) => a + x, 0); const rest = Math.max(0, (min || 0) * 60 - tot);
  return Math.round(zs.reduce((a, sec, i) => a + sec / 3600 * ZONE_IF[i] * ZONE_IF[i] * 100, 0) + rest / 3600 * ZONE_IF[0] * ZONE_IF[0] * 100);
}
/** Auftrag 54 (2): Last aus Zeitspannen mit eigenem Puls (Abschnitte, Runden, Minuten): Σ Stunden × (Puls/Schwelle)² × 100, Zeit ohne Puls wie
 *  Zone 1; null, wenn weniger als 2 Spannen, unter 10 min oder unter 60 % der Dauer abgedeckt sind */
function lapLoad(laps, lthr, min) {
  const ls = (laps || []).filter(l => l && toNum(l.sec) > 0 && toNum(l.avgHr) > 40);
  const tot = ls.reduce((a, l) => a + toNum(l.sec), 0);
  if (ls.length < 2 || tot < 600 || (min && tot < min * 60 * 0.6) || !(lthr > 0)) return null;
  const rest = Math.max(0, (min || 0) * 60 - tot);
  return Math.round(ls.reduce((a, l) => a + toNum(l.sec) / 3600 * Math.pow(Math.min(toNum(l.avgHr) / lthr, 1.15), 2) * 100, 0) + rest / 3600 * ZONE_IF[0] * ZONE_IF[0] * 100);
}
/** Runden aus dem von Hand eingetragenen Ablauf (Abschnitte und Wiederholungen mit Dauer und Puls); Wiederholungen ersetzen den Hauptteil */
function ablaufLaps(m) {
  const out = []; const iv = Array.isArray(m && m.intervals) ? m.intervals.filter(r => r && toNum(r.sec) > 0 && toNum(r.hr) > 40) : [];
  (Array.isArray(m && m.sections) ? m.sections : []).forEach(r => { if (r && !r.off && !r.plan && !(iv.length && r.part === 'main') && toNum(r.min) > 0 && toNum(r.hr) > 40) out.push({ sec: toNum(r.min) * 60, avgHr: toNum(r.hr) }); });
  iv.forEach(r => { out.push({ sec: toNum(r.sec), avgHr: toNum(r.hr) }); if (toNum(r.restSec) > 0 && toNum(r.restHr) > 40) out.push({ sec: toNum(r.restSec), avgHr: toNum(r.restHr) }); });
  return out;
}
/** Minuten-Verlauf der Uhr als Runden */
/* Minuten-Verlauf der Uhr als Zeitspannen. Auftrag 54 (L2): die letzte Spanne ist meist angefangen (57:17 → 58 Minuten-Werte) und Pausen
   stecken mit drin – die Spannen werden auf die Dauer der Einheit gebracht (anteilig), sonst zählte bis zu einer Minute zu viel. */
function seriesLaps(sr, min) {
  if (!sr || !Array.isArray(sr.hr)) return null;
  const step = sr.step || 60; const tot = sr.hr.length * step; const k = min > 0 && tot > min * 60 ? (min * 60) / tot : 1;
  return sr.hr.map(h => ({ sec: step * k, avgHr: h }));
}
function plannedIF(s) {
  // Auftrag 30: Teamsport aus Dauer und Intensität (mit Puls oder RPE zählen diese, sonst Schätzung): Spiel > Training, Turnier/Doppelspiel noch höher
  if (s.sport === 'football') return /turnier|doppel|zwei spiele|2 spiele/i.test(s.title || '') ? 7.5 / 9 : isGame(s) ? 7 / 9 : 6 / 9;
  if (s.sport === 'strength') return 5 / 9;
  if (isIntervals(s)) return 0.85;
  const z = Math.max(0, ...[...String(s.zone || '').matchAll(/\d/g)].map(x => +x[0]));
  return ({ 1: 0.6, 2: 0.7, 3: 0.82, 4: 0.92, 5: 1 })[z] || 0.68;
}
/* Geschätzte Belastung einer geplanten Einheit (für die Umsetzungsquote). */
function plannedLoad(s) {
  if (!s || s.sport === 'rest' || s.cancelled) return 0;
  const min = defaultMinutes(s); if (!min) return 0;
  const IF = plannedIF(s);
  return Math.round(min / 60 * IF * IF * 100);
}

/* ---------- Auftrag 29: Dauer aus einer Quelle ----------
   Anpassungen (Ampel, Pause, Schmerz, Coach-Chat …) setzten Titel, Dauer und Beschreibung einzeln und ließen die Bausteine stehen:
   „Zone 2 statt: Ausfahrt 52 min mit 12 min Sweet Spot“, rechts 40 min, die Bausteine ergaben 52 min. Jetzt gilt nach jeder Änderung:
   Bausteine (spec) sind die Quelle; Dauer, Distanz, Zone, Titel und Beschreibung werden daraus gebaut. Fehlen passende Bausteine,
   entstehen sie hier (locker gleicher Sportart bzw. die alten Bausteine auf die neue Dauer gebracht). Gilt für bestehende Anpassungen
   aller Nutzer ohne Umbau der Daten, weil jede Ansicht, der Coach und der Server den Plan über applyAdjustments lesen. */
const TITLE_NUMS = /\s*\d+(?:[.,]\d+)?\s*×\s*(?:\(\s*)?\d+(?:[.,]\d+)?(?:\s*\+\s*\d+(?:[.,]\d+)?)?\s*(?:min|s|m|km)\b\)?|\s*\(\s*\d{1,3}(?:\.\d{3})*(?:[.,]\d+)?\s*(?:m|km)\s*\)|\s*\d+(?:[.,]\d+)?\s*(?:min|km|m|s)\b/g;
const STATT = /^((?:Zone \d(?:-\d)?|Locker(?: und kurz)?|Lockerer?|Kürzer) statt: )(.*)$/;
function titleWithoutNumbers(t) {
  return String(t || '').replace(TITLE_NUMS, '').replace(/\s+mit\s*(?=,|\(|$)/g, '').replace(/\s+mit\s+mit\s+/g, ' mit ').replace(/\s{2,}/g, ' ').replace(/\s+([,)])/g, '$1').replace(/^(\S+ statt: )+/, m => m.split(': ')[0] + ': ').trim();
}
function specMinutes(spec) { try { return spec && Array.isArray(spec.steps) && spec.steps.length ? W.totals(spec).min : null; } catch (e) { return null; } }
function fitSpecTo(spec, min) {
  let sp = JSON.parse(JSON.stringify(spec)); if (sp.stage && sp.sport !== 'swim') sp.stage = null;
  for (let k = 0; k < 8 && Math.abs(W.totals(sp).min - min) > 2; k++) { const now = Math.max(1, W.totals(sp).min); sp = W.scaleSpec(sp, Math.max(0.3, Math.min(2.5, min / now))); }
  return sp;
}
function stepDescription(text, built) {
  const t = String(text || '').trim();
  if (!t || t === built || /\bGesamt: (?:ca\. )?\d+ min|\bSumme: (?:ca\. )?[\d.]+ m/.test(t)) return built;
  return t + '\n' + built;
}
function harmonizeModified(s, set, prevSpec) {
  if (!s || s.sport === 'rest' || s.race || !set) return;
  if (!('plannedMinutes' in set || 'spec' in set || 'title' in set || 'zone' in set || 'plannedKm' in set)) return;
  let spec = 'spec' in set ? set.spec : s.spec;
  const min = num(s.plannedMinutes);
  const easy = set.hard === false || STATT.test(String(set.title || '')) || /^Zone [12](?:-2)?$/.test(String(set.zone || ''));
  const sportChanged = prevSpec && prevSpec.sport && prevSpec.sport !== s.sport;
  // Bausteine fehlen oder passen nicht zur neuen Dauer: aus den alten Bausteinen ableiten
  if ((!spec || !Array.isArray(spec.steps)) && prevSpec && Array.isArray(prevSpec.steps) && !sportChanged && min) {
    if (easy && (s.sport === 'run' || s.sport === 'bike')) {
      spec = s.sport === 'run' ? W.runEasy(prevSpec.ctx || {}, min) : W.bikeEasy(prevSpec.ctx || {}, min);
      if (/Zone 1/.test(String(set.zone || ''))) spec.steps = spec.steps.map(x => ({ ...x, zone: 1 }));
    } else if (s.sport !== 'strength') spec = fitSpecTo(prevSpec, min);
    else spec = prevSpec;
  } else if (spec && Array.isArray(spec.steps) && 'plannedMinutes' in set && !('spec' in set) && min && Math.abs((specMinutes(spec) || 0) - min) > 1) {
    spec = easy && !(s.spec && s.spec.kind === 'easy') && (s.sport === 'run' || s.sport === 'bike') ? (s.sport === 'run' ? W.runEasy(spec.ctx || {}, min) : W.bikeEasy(spec.ctx || {}, min)) : fitSpecTo(spec, min);
  }
  if (spec && Array.isArray(spec.steps) && spec.steps.length && spec.sport === s.sport) {
    const tot = specMinutes(spec);
    const statt = STATT.exec(String(s.title || ''));
    const needsBuild = tot == null || Math.abs(tot - (min || 0)) > 1 || spec !== s.spec || titleIssue(s, spec) || (['run', 'bike', 'swim', 'strength'].includes(s.sport) && !['team', 'game', 'race', 'test'].includes(spec.kind) && !/\bGesamt: (?:ca\. )?\d+ min|\bSumme: (?:ca\. )?[\d.]+ m|Übungen:/.test(String(s.description || '')));
    if (!needsBuild) return;
    let b; try { b = W.build(spec); } catch (e) { return; }
    s.spec = b.spec; s.plannedMinutes = b.plannedMinutes; s.plannedKm = b.plannedKm ?? null;
    if (b.zone) s.zone = b.zone;
    if (easy) s.hard = !!b.hard;
    s.title = statt ? statt[1] + titleWithoutNumbers(statt[2]) : ('title' in set && set.title && !titleIssue({ ...s, title: set.title }, b.spec) ? set.title : b.title);
    s.description = stepDescription('description' in set ? set.description : '', b.description);
    return;
  }
  // ohne Bausteine (Teamsport, Schwimmen ohne Aufbau …): Zahlen im Titel dürfen der Dauer nicht widersprechen
  if (min && titleIssue(s, null)) { const st = STATT.exec(String(s.title || '')); s.title = st ? st[1] + titleWithoutNumbers(st[2]) : String(s.title || '').replace(/(?<![×\d])\d+ min\b/, min + ' min'); }
}
/* Stimmen die Zahlen im Titel mit Dauer, Distanz und Bausteinen überein? (null = in Ordnung) */
function titleIssue(s, spec) {
  const t = String(s.title || ''); const min = num(s.plannedMinutes);
  const steps = (spec && spec.steps) || [];
  const mainMins = new Set(steps.flatMap(x => [x.min, x.walkMin, (x.reps || 1) * (x.min || 0)]).filter(Boolean).map(x => Math.round(x * 10) / 10));
  for (const m of t.matchAll(/(\d+)\s*×\s*(\d+(?:[.,]\d+)?)\s*min\b/g)) { if (spec && !steps.some(x => (x.reps || 1) === +m[1] && Math.abs((x.min || 0) - +m[2].replace(',', '.')) < 0.05)) return `Titel nennt ${m[0]}, die Bausteine nicht.`; }
  const flat = t.replace(/\d+\s*×\s*\(?[\d.,+\s]+(?:min|s|m)\)?/g, '');
  const mins = [...flat.matchAll(/(?<![\d.,])(\d+(?:[.,]\d+)?) min\b/g)].map(m => +m[1].replace(',', '.'));
  if (mins.length && min != null) {
    const first = mins[0];
    if (first !== min && !(mainMins.has(first) && !/^(Langer?|Lange|Lockerer?|Lockere|Ausfahrt|Lauf|Koppeltraining|Kraft)(?=\s)/.test(t.replace(STATT, '$2')))) return `Titel sagt ${first} min, geplant sind ${min} min.`;
    for (const x of mins.slice(1)) if (spec && !mainMins.has(x) && x !== min) return `Titel nennt ${x} min, die Bausteine nicht.`;
  }
  const meters = /\((\d{1,3}(?:\.\d{3})*|\d+) m\)/.exec(t);
  if (meters && s.plannedKm != null && Math.abs(+meters[1].replace(/\./g, '') - s.plannedKm * 1000) > 1) return `Titel sagt ${meters[1]} m, geplant sind ${Math.round(s.plannedKm * 1000)} m.`;
  return null;
}
/* ---------- Effektiver Plan: Coach-Plan + Anpassungen ---------- */
const ADJ_FIELDS = ['title', 'plannedMinutes', 'plannedKm', 'zone', 'description', 'spec'];
function activeAdjustments(adjustments) {
  return Object.values(adjustments || {}).filter(a => a && !a.undone && a.type !== 'note').sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || String(a.id).localeCompare(String(b.id)));
}
/* Auftrag 41: was der Nutzer an einer Einheit sieht (Titel, Datum, Dauer, Strecke, Zone, Inhalt, Sportart, fällt aus). Eine Anpassung,
   die daran nichts ändert, gilt nicht als Änderung: kein Abzeichen, keine Box, sie wird nicht mehr gespeichert und beim Start aufgeräumt. */
const VIS_KEYS = ['title', 'plannedMinutes', 'plannedKm', 'zone', 'description', 'sport', 'cancelled', 'removed', 'hard', 'long']; // hart/lang wirken auf Plan-Regeln und Zeichen
function visSnap(s, date) {
  return JSON.stringify([date, ...VIS_KEYS.map(k => s[k] == null || s[k] === false ? null : s[k]), s.spec && Array.isArray(s.spec.steps) ? s.spec.steps : null, s.trainingBlocks || null, s.exercises || null]);
}
/* „Zone 2 statt: Locker statt: Intervalle“ → „Zone 2 statt: Intervalle“ (jede Umwandlung geht vom Original aus, Titel ohne Kette) */
function flatStatt(t) {
  const m = STATT.exec(String(t || '')); if (!m) return t;
  let inner = m[2]; for (let k = 0; k < 6 && STATT.test(inner); k++) inner = STATT.exec(inner)[2];
  return m[1] + inner;
}
/* ---------- Auftrag 50: Soll am Tag der Einheit eingefroren ----------
   Ab dem Tag einer Einheit (Ortszeit, 0 Uhr) gilt ihr Soll so, wie es zu Tagesbeginn war: Titel, Anleitung, Ablauf und Zielwerte.
   Automatische Anpassungen (Stufen, Tempo, Zonen, Plan-Pflege, Wochenumfang …), die am Tag der Einheit oder später entstanden sind,
   gelten nur noch für künftige Einheiten. Eine Stelle für alle: App, Coach und Server lesen den Plan über applyAdjustments.
   Ausnahmen: eigene Änderungen (Umwandeln, Verschieben, Coach-Chat, angenommene Vorschläge) und der Tages-Schutz am Morgen
   (Ampel, Schmerz, Lauf-Intervall-Schutz, Wiedereinstieg: sichtbar mit Original und Rückgängig, nur am selben Tag).
   Automatisches Verschieben einer verpassten Einheit (gestern → heute) bleibt erlaubt, eine heutige Einheit verschiebt nur der Nutzer.
   Nichts wird gelöscht: Die späte Anpassung bleibt gespeichert und wirkt weiter auf andere (künftige) Einheiten ihrer Gruppe. */
const OWN_ADJ = /^(user|chat|ai|plan-edit|edit|neck)-/;
function isOwnAdjustment(a) { return !!a && (!!a.override || !!a.from_user || !!a.from_ai || !!a.accepted || OWN_ADJ.test(String(a.group || a.id || '')) || OWN_ADJ.test(String(a.id || ''))); }
/* Entstehungstag: das gespeicherte „heute“ beim Anlegen (date), sonst der Zeitstempel in Ortszeit. Neue, noch ungespeicherte Vorschläge
   ohne beides (_free) gelten als vor dem Tag entstanden (sie prüfen ihr Datum selbst). */
function adjustmentDay(a) {
  if (!a || a._free) return null;
  const d = typeof a.date === 'string' && /^\d{4}-\d\d-\d\d$/.test(a.date) ? a.date : null;
  const t = +a.createdAt; const c = t > 0 && isFinite(t) ? localDate(t) : null;
  if (!d || !c) return d || c;
  // später entstanden als der gespeicherte Tag (z. B. Wochen-Auswertung vom Sonntag erst am Dienstag nachgeholt): der echte Tag zählt.
  // Weit auseinander (simulierte Uhr, Import): der gespeicherte Tag.
  return c > d && c <= addDays(d, 7) ? c : d;
}
function lateAdjustment(a, date) {
  if (!a || !date || a.type === 'add' || a.type === 'note' || isOwnAdjustment(a)) return false;
  const c = adjustmentDay(a); if (!c || c < date) return false;
  if (a.type === 'move') return c === date;                                    // heutige Einheit verschiebt nur der Nutzer; verpasste (gestern) darf nachrücken
  // Tages-Schutz am Morgen: Ampel/Schmerz/Wiedereinstieg, „nie zwei harte Tage“ nach „härter als geplant“, Platz für eine nachrückende verpasste Einheit
  if (c === date && typeof a.group === 'string' && (a.group === 'daily-' + date || a.group === 'pause-' + date || /^(harder|move)-/.test(a.group))) return false;
  return true;
}
/* Auftrag 50: Box „angepasst“ bei heutigen und vergangenen Einheiten. Automatische Änderungen VOR dem Trainingstag gehören zum Soll
   des Tages (Jonah sah beim Schwimmen vom 5.12. „1.800 m“ – das alte Original einer Stufen-Anpassung vom 24.11. – und hielt es für
   eine nachträgliche Änderung). Für die Anzeige gilt deshalb als „Original“ der Stand zu Tagesbeginn (_dayOrig) mit den Änderungen
   vom Tag selbst (_dayAdj, z. B. Umwandeln, Ampel). Eigene Änderungen vor dem Tag bleiben sichtbar (dann wie bisher). _orig/_adj bleiben unverändert. */
function daySnap(s, date) { const o: any = {}; ADJ_FIELDS.forEach(k => { o[k] = s[k] == null ? null : s[k]; }); o.date = date; return o; }
function finishFrozen(out) {
  out.forEach(w => (w.days || []).forEach(d => (d.sessions || []).forEach(s => {
    const pre = s._pre; delete s._pre; const start = s._dayStart; delete s._dayStart;
    if (!pre || !pre.length || pre.some(x => x.own)) return;
    const ids = new Set(pre.map(x => x.id));
    s._dayOrig = start || daySnap(s, (s._orig && s._orig.date) || d.date);
    s._dayAdj = (s._adj || []).filter(id => !ids.has(id));
  })));
}
function applyAdjustments(weeks, adjustments, noop = null, late = null) {
  const out = clone(weeks || []);
  const dayByDate = {}; const where = {};
  out.forEach(w => (w.days || []).forEach(d => { dayByDate[d.date] = d; (d.sessions || []).forEach(s => { where[s.id] = d; }); }));
  for (const a of activeAdjustments(adjustments)) {
    // Auftrag 50: am Tag der Einheit oder später entstandene automatische Anpassung → gilt für diese Einheit nicht (nicht „ohne Änderung“)
    if (a.type !== 'add' && where[a.sessionId] && lateAdjustment(a, where[a.sessionId].date)) { if (late) late.push(a.id); continue; }
    // Neue Einheit (vom Nutzer hinzugefügt)
    if (a.type === 'add') {
      const to = dayByDate[a.to]; if (!to || !a.session || where[a.session.id]) { if (noop && to && a.session && where[a.session.id]) noop.push(a.id); continue; }
      to.sessions = to.sessions.filter(x => x.sport !== 'rest');
      to.sessions.push(Object.assign({}, a.session, { _adj: [a.id], added: true }, a.override ? { ruleOverride: true } : {})); where[a.session.id] = to; continue;
    }
    const d = where[a.sessionId]; if (!d) continue;
    const s = d.sessions.find(x => x.id === a.sessionId); if (!s) continue;
    if (!s._orig) { s._orig = {}; ADJ_FIELDS.forEach(k => { s._orig[k] = s[k] == null ? null : s[k]; }); s._orig.date = d.date; }
    // Auftrag 50: heutige/vergangene Einheit – Stand zu Tagesbeginn merken, bevor die erste Änderung vom Tag selbst kommt
    if (!s._dayStart && (adjustmentDay(a) || '') >= d.date) s._dayStart = daySnap(s, d.date);
    const before = visSnap(s, d.date);
    applyOne(a, s, d);
    // Auftrag 41: nur Anpassungen mit sichtbarem Unterschied zählen (Abzeichen, Box, Liste der Schritte)
    if (visSnap(s, where[s.id].date) !== before) { s._adj = (s._adj || []).concat(a.id); if ((adjustmentDay(a) || '') < d.date) (s._pre = s._pre || []).push({ id: a.id, own: isOwnAdjustment(a) }); }
    else if (noop) noop.push(a.id);
  }
  finishFrozen(out);
  return finishAdjusted(out, where, dayByDate);
  function applyOne(a, s, d) {
    // bewusste Ausnahme von einer harten Regel: gilt nur für diese eine Einheit (Auftrag 5 A4)
    if (a.override) s.ruleOverride = true;
    if (a.type === 'modify') { const prevSpec = s.spec || null; Object.assign(s, a.set || {}); harmonizeModified(s, a.set || {}, prevSpec); if (STATT.test(String(s.title || ''))) s.title = flatStatt(s.title); }
    // Auftrag 21: vom Coach gekürzte Woche (weniger Umfang nach Krankheit/verpassten Einheiten) gilt als reduzierte Woche: die Woche danach
    // darf wieder zum Plan zurück, ohne als zu großer Sprung zu zählen (wie bei geplanten reduzierten Wochen)
    if (a.type === 'modify' && /-vol-/.test(a.id || '') && /Umfang -|^Kürzer, /.test(a.reason || '')) { const w = out.find(x => (x.days || []).includes(d)); if (w) { w.reduced = true; w.reducedByCoach = true; } }
    // Auftrag 36: Wiedereinstieg nach einer Pause (eine Woche ohne Intensität, kürzer) – keine Pflicht-Qualität, Bezug bleibt der Plan
    if (a.type === 'modify' && /^pause-/.test(a.id || '')) { const w = out.find(x => (x.days || []).includes(d)); if (w) { w.reduced = true; w.reducedByCoach = true; w.returnWeek = true; } }
    else if (a.type === 'cancel') { s.cancelled = true; s.cancelReason = a.reason; if (a.removed) s.removed = true; }
    else if (a.type === 'move') {
      const to = dayByDate[a.to]; if (!to || to === d) return;
      d.sessions = d.sessions.filter(x => x !== s);
      (d.moved = d.moved || []).push({ id: s.id, title: s.title, sport: s.sport, to: a.to });
      s.movedFrom = s._orig.date; s.date = a.to; to.sessions = to.sessions.filter(x => x.sport !== 'rest'); to.sessions.push(s); where[s.id] = to;
    }
  }
}
function finishAdjusted(out, where, dayByDate) {
  // Auftrag 41: ohne sichtbare Änderung kein „Original“ (sonst Box „vorher = nachher“)
  Object.entries(where).forEach(([id, d]) => { const s = d.sessions.find(x => x.id === id); if (s && s._orig && !(s._adj && s._adj.length)) delete s._orig; });
  // Tagesverweise aus dem ENDGUELTIGEN Standort ableiten, nicht aus Zwischenstationen.
  out.forEach(w => (w.days || []).forEach(d => { delete d.moved; }));
  Object.entries(where).forEach(([id, d]) => {
    const s = d.sessions.find(x => x.id === id);
    if (!s || !s.movedFrom) return;
    if (s.movedFrom === d.date) { delete s.movedFrom; return; }
    const origin = dayByDate[s.movedFrom];
    if (origin && !s.cancelled && !s.removed) (origin.moved = origin.moved || []).push({ id, title: s.title, sport: s.sport, to: d.date });
  });
  return out;
}
/* Auftrag 41: Anpassungen, die beim Anwenden nichts Sichtbares ändern (leer oder doppelt) */
function noopAdjustmentIds(weeks, adjustments) { const noop = []; applyAdjustments(weeks, adjustments, noop); return noop; }
/* Auftrag 41: nur Anpassungen speichern, die etwas ändern. list = neue Anpassungen (in dieser Reihenfolge nach den bestehenden) */
function realAdjustments(weeks, existing, list) {
  if (!list || !list.length) return list || [];
  const t0 = Math.max(Date.now(), ...Object.values(existing || {}).map(a => (a && a.createdAt) || 0)) + 1;
  const all = Object.assign({}, existing || {});
  list.forEach((a, i) => { all[a.id] = Object.assign({}, a, { createdAt: a.createdAt || t0 + i, undone: false }, a.date || a.createdAt ? {} : { _free: true }); });
  const noop = []; const late = [];
  applyAdjustments(weeks, all, noop, late);
  // Auftrag 50: was heutige oder vergangene Einheiten treffen würde, wird gar nicht erst gespeichert
  const drop = new Set([...noop, ...late]);
  return list.filter(a => !drop.has(a.id));
}
/* Auftrag 50: Anpassungen, die wegen des eingefrorenen Solls (heute/vergangen) nicht wirken */
function lateAdjustmentIds(weeks, adjustments) { const late = []; applyAdjustments(weeks, adjustments, null, late); return late; }
/* Auftrag 41: Aufräumen beim Laden (über den normalen Sync, nie direkt auf dem Server). Liefert nur geänderte Datensätze.
   - leere bzw. doppelte Anpassungen (nichts Sichtbares geändert) → stillgelegt (undone + retired, wie nach dem Neu-Planen)
   - interne Platzhalter im Text („Trainingsangabe (Begründung nicht für die KI freigegeben)“) → Name der Einheit */
const CLEAN_SET_KEYS = new Set(['title', 'plannedMinutes', 'plannedKm', 'zone', 'description', 'spec', 'stage', 'hard', 'long', 'sport']);
const PLACEHOLDER_RE = /Trainingsangabe \(Begründung nicht für die KI freigegeben\)/g;
function adjustmentCleanup(weeks, adjustments) {
  const out = {};
  const names = {}; planDays(weeks || []).forEach(d => (d.sessions || []).forEach(s => { names[s.id] = s.title; }));
  for (const id of noopAdjustmentIds(weeks, adjustments)) {
    const a = adjustments[id]; if (!a || a.override || a.type === 'note') continue;
    if (a.type === 'modify' && Object.keys(a.set || {}).some(k => !CLEAN_SET_KEYS.has(k))) continue;
    out[id] = Object.assign({}, a, { undone: true, retired: true, cleaned: 'ohne Änderung' });
  }
  Object.values(adjustments || {}).forEach(a => {
    if (!a || !a.id || out[a.id]) return;
    const txt = ['what', 'reason'].filter(k => typeof a[k] === 'string' && a[k].includes('Begründung nicht für die KI freigegeben'));
    if (!txt.length) return;
    const name = names[a.sessionId] || 'Einheit'; const x = Object.assign({}, a);
    txt.forEach(k => { x[k] = a[k].replace(PLACEHOLDER_RE, name); });
    out[a.id] = x;
  });
  return out;
}
/* Auftrag 41: Netto-Unterschied Original → jetzt (nur Felder, die sich wirklich unterscheiden). moved = anderer Tag. */
function netChange(s, today = null) {
  if (s && s._dayOrig && today && (s.date || (s._orig && s._orig.date) || '9') <= today) { if (!(s._dayAdj && s._dayAdj.length)) return null; s = Object.assign({}, s, { _orig: s._dayOrig, _adj: s._dayAdj }); } // Auftrag 50
  if (!s || !s._orig || !(s._adj && s._adj.length)) return s && s.added ? { moved: false, adjusted: false, added: true, fields: [] } : null;
  const o = s._orig; const fields = [];
  const same = (a, b) => JSON.stringify(a == null || a === '' ? null : a) === JSON.stringify(b == null || b === '' ? null : b);
  for (const k of ['title', 'plannedMinutes', 'plannedKm', 'zone']) if (!same(o[k], s[k])) fields.push(k);
  if (!same(o.description, s.description)) fields.push('description');
  if (s.cancelled) fields.push('cancelled');
  const moved = !!(o.date && s.date && o.date !== s.date);
  if (!moved && !fields.length) return null;
  return { moved, adjusted: fields.length > 0, added: false, fields };
}
/* Vom Nutzer als „fest“ markiert: die Engine ändert diese Einheit nicht mehr (Auftrag 4 C5) */
function isLocked(weeks, id) { const s = planDays(weeks).flatMap(d => d.sessions).find(x => x.id === id); return !!(s && s.locked); }
function planDays(weeks) { const out = []; (weeks || []).forEach((w, wi) => (w.days || []).forEach(d => out.push(Object.assign({}, d, { weekIdx: wi })))); return out; }

/* ---------- Tagesbelastung und eigene CTL/ATL ---------- */
function canonicalActivityId(state, id) {
  const visited = new Set();
  while (id && state.activities?.[id]?.mergedInto && !visited.has(id)) { visited.add(id); id = state.activities[id].mergedInto; }
  return id;
}
function recordedActivities(state) {
  const drafts = new Set();
  const corrections = new Map();
  Object.entries(state.sessions || {}).forEach(([id, st]) => { const aid = canonicalActivityId(state, st.activityId); if (aid) corrections.set(aid, st); corrections.set('session:' + id, st); });
  Object.values(effectiveCustomBuckets(state) || {}).forEach(list => (list || []).forEach(w => { const aid = canonicalActivityId(state, w.activityId); if (aid) corrections.set(aid, w); }));
  Object.values(effectiveCustomBuckets(state) || {}).forEach(list => (list || []).forEach(w => { if (w.completed === false && w.activityId) drafts.add(canonicalActivityId(state, w.activityId)); }));
  return Object.values(state.activities || {}).filter(a => a && !a.mergedInto && !drafts.has(a.id)).map(a => {
    const linked = corrections.get(a.id) || corrections.get('session:' + a.sessionId);
    return effectiveActivity(a, linked || {});
  });
}
function dailyLoadEntries(state, weeks) {
  const out = [], seen = new Set();
  const add = (date, s, st, key) => {
    if (!validDate(date) || s.sport === 'rest' || st.completed === false) return;
    const aid = canonicalActivityId(state, st.activityId), dedup = aid ? 'act:' + aid : key;
    if (seen.has(dedup)) return; seen.add(dedup);
    const a = aid && state.activities?.[aid];
    const record = { ...st, metrics: actualMetrics(st, a), rpe: st.rpe ?? a?.rpe, hrZones: a?.hrZones || null, laps: a?.laps || null, series: a?.series || null };
    // Abgehakt bedeutet abgeschlossen, nicht dass die geplante Dauer gemessen wurde.
    if (toNum(record.metrics?.min) == null && toNum(record.icuLoad) == null) return;
    out.push({ date, sport: actualSport(s, st), key, load: sessionLoad(s, record, thrOf(state)) });
  };
  planDays(weeks).forEach(d => (d.sessions || []).forEach(s => { const st = state.sessions?.[s.id]; if (st?.completed) add(d.date, s, st, 'session:' + s.id); }));
  Object.entries(effectiveCustomBuckets(state) || {}).forEach(([d, list]) => (list || []).forEach(w => add(d, w, w, 'custom:' + w.id)));
  recordedActivities(state).forEach(a => {
    if (!a || a.mergedInto || seen.has('act:' + a.id)) return;
    if (a.sessionId && seen.has('session:' + a.sessionId)) return;
    add(a.date, { sport: a.sport, title: a.name, plannedMinutes: a.min }, { activityId: a.id, metrics: { min: a.min, hr: a.avgHr, power: a.avgPower }, rpe: a.rpe, icuLoad: a.icuLoad }, 'act:' + a.id);
  });
  return out;
}
function dailyLoads(state, weeks) {
  const loads = {};
  dailyLoadEntries(state, weeks).forEach(e => { if (e.load > 0) loads[e.date] = (loads[e.date] || 0) + e.load; });
  return loads;
}
function ownLoadSeries(state, weeks, upto) {
  return loadSeriesFromDaily(dailyLoads(state, weeks), state.trend || [], upto, state.settings || {});
}

/* Belastung für die Planung: Fitness (CTL) und Müdigkeit (ATL) aus intervals.icu, sonst aus den eigenen Einheiten.
   Nach einer Krankheit zählt zusätzlich die Fitness vor der Krankheit (der Einbruch durch die Pause ist keine echte Formänderung). */
function loadBaseline(state, weeks, today) {
  const tr = (state.trend || []).filter(p => p && p.date <= today && num(p.ctl) != null && p.ctl > 0).sort((a, b) => a.date.localeCompare(b.date));
  let ctl = null, atl = null, source = null;
  const own = ownLoadSeries(state, weeks || [], today);
  const o = own[own.length - 1];
  if (o) { ctl = o.ctl; atl = o.atl; source = o.source; }
  const ill = (state.illnessPeriods || []).filter(p => p && p.start && p.start <= today && (!p.end || p.end >= addDays(today, -21))).sort((a, b) => b.start.localeCompare(a.start))[0] || null;
  let preIllnessCtl = null;
  // Median der 14 Tage davor (ein einzelner Spitzenwert soll den Wiedereinstieg nicht hochtreiben)
  if (ill) { const before = tr.filter(p => p.date < ill.start && p.date >= addDays(ill.start, -14)).map(p => p.ctl).sort((a, b) => a - b); if (before.length) preIllnessCtl = before[Math.floor((before.length - 1) / 2)]; }
  const entries = dailyLoadEntries(state, weeks).filter(e => e.date <= today);
  const dates = [...new Set(entries.map(e => e.date))].sort();
  const recentAnchor = tr.some(p => p.date >= addDays(today, -3));
  // Mindestdaten für eine Umfangsableitung, keine Aussage über Gesundheit oder Belastbarkeit.
  const reliable = recentAnchor || (dates.length >= 14 && dates[0] <= addDays(today, -28));
  return { ctl, atl, source, reliable, preIllnessCtl, illness: ill ? { start: ill.start, end: ill.end || null } : null };
}

/* ---------- Hilfen für Anpassungen ---------- */
/* Auftrag 18: Trainingspause ohne Krankheit: Tage seit der letzten erledigten eigenen Einheit (null ohne Verlauf). Krankheitstage zählen
   nicht als Pause (dafür gilt der Stufenplan nach Krankheit). */
function doneDates(state, weeks) {
  const out = new Set();
  planDays(weeks || []).forEach(d => (d.sessions || []).forEach(s => { const st = (state.sessions || {})[s.id]; if (st && st.completed && s.sport !== 'football' && s.sport !== 'rest') out.add(d.date); }));
  Object.entries(effectiveCustomBuckets(state) || {}).forEach(([d, l]) => (l || []).forEach(c => { if (c && c.completed !== false && c.sport !== 'football') out.add(d); }));
  recordedActivities(state).forEach(a => { if (a && a.sport !== 'football') out.add(a.date); });
  return [...out].sort();
}
/* Rückkehr nach einer Pause: wurde heute oder gestern wieder trainiert und lag davor eine Pause ohne Krankheit, deren Länge in Tagen */
function returnAfterPause(state, weeks, date) {
  const ds = doneDates(state, weeks).filter(d => d <= date);
  const last = ds[ds.length - 1], prev = ds[ds.length - 2];
  if (!last || !prev || last < addDays(date, -1)) return null;
  let gap = 0; for (let d = addDays(prev, 1); d < last; d = addDays(d, 1)) if (!illnessAt(state.illnessPeriods, d)) gap++;
  return gap;
}
function trainingGap(state, weeks, date) {
  let last = null;
  const take = d => { if (d < date && (!last || d > last)) last = d; };
  planDays(weeks || []).forEach(d => (d.sessions || []).forEach(s => { const st = (state.sessions || {})[s.id]; if (st && st.completed && s.sport !== 'football' && s.sport !== 'rest') take(d.date); }));
  Object.entries(effectiveCustomBuckets(state) || {}).forEach(([d, l]) => (l || []).forEach(c => { if (c && c.completed !== false && c.sport !== 'football') take(d); }));
  recordedActivities(state).forEach(a => { if (a && a.sport !== 'football') take(a.date); });
  if (!last) return null;
  // nur wer vorher regelmäßig eingetragen hat (mindestens 4 Tage in den 3 Wochen davor): sonst fehlen nur Daten
  const before = doneDates(state, weeks).filter(d => d <= last && d > addDays(last, -21)).length;
  if (before < 4) return null;
  let gap = 0;
  for (let d = addDays(last, 1); d < date; d = addDays(d, 1)) if (!illnessAt(state.illnessPeriods, d)) gap++;
  return gap;
}
/* Wiedereinstieg nach einer Pause: Umfang je nach Länge (bis 1 Woche 90 %, 2-4 Wochen 70 %, länger 60 %) */
function pauseFactor(gap) { return gap == null || gap < 8 ? 1 : gap <= 14 ? 0.9 : gap <= 28 ? 0.7 : 0.6; }
function returnStageActive(illness, date) {
  const ended = (illness || []).filter(p => p && p.end && p.end < date).sort((a, b) => b.end.localeCompare(a.end))[0];
  if (!ended) return false;
  const day = Math.round((+new Date(date + 'T12:00:00Z') - +new Date(ended.end + 'T12:00:00Z')) / 86400000);
  return day <= 5; // Stufen 0-2 des Wiedereinstiegs
}
/* Schmerz über 2/10 in Notizen der letzten 7 Tage (z. B. "Leiste zieht, 3/10", "Knie 4/10"). Liefert den Körperteil oder null. */
const PAIN_RE = /(leist|knie|achill|schienbein|hüft|hueft|rücken|ruecken|fuß|fuss|wade|oberschenkel|schulter|sprunggelenk|schmerz)\w*[^0-9\n]{0,25}(\d+(?:[.,]\d)?)\s*(?:\/|von)\s*10/gi;
const PAIN_NAMES: Record<string, string> = { leist: 'Leiste', knie: 'Knie', achill: 'Achillessehne', schienbein: 'Schienbein', hüft: 'Hüfte', hueft: 'Hüfte', rücken: 'Rücken', ruecken: 'Rücken', fuß: 'Fuß', fuss: 'Fuß', wade: 'Wade', oberschenkel: 'Oberschenkel', schulter: 'Schulter', sprunggelenk: 'Sprunggelenk', schmerz: '' };
/* Auftrag 27: Texte mit Schmerzangaben der letzten 7 Tage. Nach „Wieder schmerzfrei“ (settings.painClearedOn) zählen nur noch Notizen
   von Tagen danach; Wochennotizen (ohne Datum) nur, wenn noch nie als schmerzfrei gemeldet wurde. Vorher bremste eine alte Wochennotiz
   wie „Leiste 3/10“ das Laufen dauerhaft. */
function painTexts(state, weeks, date, withWeekNotes) {
  const cleared = state && state.settings && state.settings.painClearedOn;
  const from = cleared && addDays(cleared, 1) > addDays(date, -6) ? addDays(cleared, 1) : addDays(date, -6);
  const texts = [];
  planDays(weeks).forEach(d => { if (d.date >= from && d.date <= date) d.sessions.forEach(s => { const st = (state.sessions || {})[s.id]; if (st && st.notes) texts.push(st.notes); if (st && st.deviation) texts.push(st.deviation); }); });
  Object.entries(effectiveCustomBuckets(state) || {}).forEach(([d, l]) => { if (d >= from && d <= date) (l || []).forEach(w => { if (w.notes ?? w.description) texts.push(w.notes ?? w.description); }); });
  (state.trend || []).forEach(p => { if (p && p.date >= from && p.date <= date && p.illness) texts.push(p.illness); });
  if (withWeekNotes && !cleared) Object.values(state.weekNotes || {}).forEach(t => { if (t) texts.push(String(t)); });
  return texts;
}
function painFlag(state, weeks, date) {
  const texts = painTexts(state, weeks, date, true);
  for (const t of texts) {
    let m; PAIN_RE.lastIndex = 0;
    while ((m = PAIN_RE.exec(t))) { if (parseFloat(m[2].replace(',', '.')) > 2) { const k = m[1].toLowerCase(); return PAIN_NAMES[k] || 'Schmerz'; } }
  }
  return null;
}
const painLabel = p => p && p !== 'Schmerz' ? `Schmerz (${p})` : 'Schmerz';
/* Auftrag 18: stärkster Schmerz der letzten 7 Tage (Körperteil und Wert 0-10); ab 4/10 ersetzt die App Laufen durch Rad oder Schwimmen */
function painInfo(state, weeks, date) {
  const texts = painTexts(state, weeks, date, false);
  let best = null;
  for (const t of texts) { let m; PAIN_RE.lastIndex = 0; while ((m = PAIN_RE.exec(t))) { const v = parseFloat(m[2].replace(',', '.')); if (v <= 10 && (!best || v > best.level)) best = { part: PAIN_NAMES[m[1].toLowerCase()] || 'Schmerz', level: v }; } }
  return best;
}
const groinFlag = (state, weeks, date) => !!painFlag(state, weeks, date);
/* Auftrag 33: Ist gerade eine Beschwerde an Leiste/Adduktoren aktiv? (für die Adduktoren-Erinnerung)
   Ja, wenn eine Berücksichtigung bzw. Regel „Leiste“ besteht (Profil-Regel, Notiz oder Verletzungs-Feld; nach „wieder schmerzfrei“ zählen
   nur Regeln, die danach angelegt wurden) oder eine Notiz der letzten 7 Tage Leiste/Adduktoren mit Schmerz erwähnt. Liefert die Quelle oder null. */
const GROIN_RE = /(leist|adduktor|adductor)/i, HURT_RE = /(\d+(?:[.,]\d)?\s*(?:\/|von)\s*10|schmerz|zieh|zwick|weh|ziept|verletz|zerr|stech|brenn)/i;
function groinComplaint(state, weeks, date): string | null {
  const cleared = state && state.settings && state.settings.painClearedOn;
  const clearedAt = cleared ? +new Date(cleared + 'T23:59:59Z') : 0;
  const rule = rulesOf(state && state.profile, parseFor(date)).find(r => r.kind === 'body' && r.body === 'groin' && (!clearedAt || (r.createdAt || 0) > clearedAt));
  if (rule) return 'regel';
  for (const t of painTexts(state, weeks, date, false)) { const s = String(t || ''); if (GROIN_RE.test(s) && HURT_RE.test(s) && !/\b0\s*(?:\/|von)\s*10/.test(s)) return 'notiz'; }
  return null;
}
const LADDER = [[3, 6], [3, 8], [3, 10], [2, 15], [2, 20]];
const STEP_RE = /(\d)\s*[×x]\s*(\d{1,2})(?!\d)/;
function ladderIndex(title) {
  const m = STEP_RE.exec(title || ''); if (!m) return -1;
  return LADDER.findIndex(([a, b]) => a === +m[1] && b === +m[2]);
}
/* Bewertung der letzten Sweet-Spot-Einheit aus Messdaten (Runden der Uhr):
   alle Intervalle geschafft, Puls im Zielbereich, Puls- oder Tempoabfall erstes → letztes Intervall unter 5 %, Erholung in den Pausen.
   Ohne Rundendaten zählt die RPE, falls eingetragen, sonst bleibt die Stufe gleich. */
function ladderVerdict(s, st, act, thrIn): { result: 'up' | 'stay' | 'fail'; why: string } {
  // Auftrag 22: Schwelle passend zur Sportart (vorher galt der Rad-Schwellenpuls auch für Lauf-Stufen); Zahl = alter Aufruf mit Rad-Schwelle
  const thr = typeof thrIn === 'number' ? { lthrBike: thrIn } : (thrIn || {});
  const lthrBike = (s && s.sport === 'run' ? thr.lthrRun || LTHR_DEFAULT.run : thr.lthrBike || LTHR_DEFAULT.bike);
  const m = STEP_RE.exec((s && s.title) || '');
  const plannedReps = m ? +m[1] : null;
  // Auftrag 22: Intervalle Soll gegen Ist (von Hand oder Uhr): nächste Stufe nur, wenn die Ist-Werte passen. Geplante Werte zählen nie.
  const ie = s && s.spec ? evaluateIntervals(s, st, act, { lthrRun: thr.lthrRun, lthrBike: thr.lthrBike, ftp: thr.ftp, runThrSec: thr.thresholdPaceRunSec, swim: thr.swim }, s.sport) : null;
  if (ie && ie.planned && ie.source !== 'none' && ie.done + ie.extra > 0) {
    const n = ie.planned, ok = ie.inTarget;
    if (ie.done < n && ie.done + ie.open >= n) return { result: 'stay', why: `${ie.open} von ${n} Intervallen nicht eingetragen` };
    if (ie.done < n) return { result: 'fail', why: `nur ${ie.done} von ${n} Intervallen` };
    if (ie.short) return { result: 'fail', why: `${ie.short} Intervall${ie.short > 1 ? 'e' : ''} abgebrochen oder deutlich kürzer` };
    if (ie.fadePct != null && ie.fadePct >= 8) return { result: 'fail', why: `im letzten Intervall ${Math.round(ie.fadePct)} % schwächer als im ersten` };
    if (ie.judged && ie.tooEasy > ie.judged / 2) return { result: 'stay', why: `${ie.tooEasy} von ${ie.judged} Intervallen unter dem Ziel` };
    if (ie.judged && ie.tooHard > ie.judged / 2) return { result: 'stay', why: `${ie.tooHard} von ${ie.judged} Intervallen über dem Ziel (erst gleichmäßig im Ziel, dann weiter)` };
    if (ie.fadePct != null && ie.fadePct >= 5) return { result: 'stay', why: `Abfall vom ersten zum letzten Intervall ${Math.round(ie.fadePct)} %` };
    if (ie.work.hr && s.sport === 'bike' && ie.work.hr > 0.97 * lthrBike && !(ie.judged && ok === ie.judged)) return { result: 'stay', why: `Puls in den Intervallen ${ie.work.hr} über dem Zielbereich` };
    if (ie.recovery != null && ie.recovery < 12) return { result: 'stay', why: `Puls fiel in den Pausen nur um ${ie.recovery} Schläge` };
    if (!ie.judged) {
      const rpe = toNum(st && st.rpe) ?? ie.work.rpe;
      if (rpe == null) return { result: 'stay', why: `${ie.done} Intervalle, aber ohne Pace, Watt, Puls oder RPE – Stufe wiederholen` };
      if (rpe >= 9) return { result: 'fail', why: `${ie.done} Intervalle, RPE ${rpe} (sehr hart)` };
      if (rpe > 7) return { result: 'stay', why: `${ie.done} Intervalle, RPE ${rpe}` };
    }
    return { result: 'up', why: `${ie.done} von ${n} Intervallen${ie.judged ? `, ${ok} von ${ie.judged} im Ziel` : ''}${ie.fadePct != null ? `, Abfall ${Math.max(0, Math.round(ie.fadePct))} %` : ''}${ie.recovery != null ? ', Erholung ' + ie.recovery + ' Schläge' : ''}` };
  }
  const iv = act && act.intervals;
  if (iv && iv.count >= 2) {
    const reps = iv.count;
    const hrOk = iv.avgHrWork == null || iv.avgHrWork <= 0.97 * lthrBike;
    const drift = Math.max(iv.hrDriftPct ?? 0, iv.dropPct ?? 0);
    const rec = iv.recoveryHrDrop;
    if (plannedReps && reps < plannedReps) return { result: 'fail', why: `nur ${reps} von ${plannedReps} Intervallen` };
    if (drift >= 8) return { result: 'fail', why: `Puls/Leistung im letzten Intervall ${Math.round(drift)} % schlechter als im ersten` };
    if (!hrOk) return { result: 'stay', why: `Puls in den Intervallen ${iv.avgHrWork} über dem Zielbereich` };
    if (drift >= 5) return { result: 'stay', why: `Abfall vom ersten zum letzten Intervall ${Math.round(drift)} %` };
    if (rec != null && rec < 12) return { result: 'stay', why: `Puls fiel in den Pausen nur um ${rec} Schläge` };
    return { result: 'up', why: `${reps} Intervalle, Puls im Zielbereich, Abfall unter 5 %${rec != null ? ', Erholung ' + rec + ' Schläge' : ''}` };
  }
  const rpe = toNum(st && st.rpe);
  if (rpe != null) {
    if (rpe <= 7) return { result: 'up', why: `keine Rundendaten, RPE ${rpe}` };
    if (rpe >= 9) return { result: 'fail', why: `keine Rundendaten, RPE ${rpe} (sehr hart)` };
    return { result: 'stay', why: `keine Rundendaten, RPE ${rpe}` };
  }
  return { result: 'stay', why: 'keine Messdaten und keine RPE' };
}
/* Auftrag 22: erlaubte Stufe der nächsten Einheit einer Form aus der letzten (und vorletzten) Bewertung – eine Regel für Plan-Anpassung und Daten-Check */
function libTarget(stage, result, prevResult) { return result === 'up' ? stage + 1 : result === 'fail' && prevResult === 'fail' ? Math.max(0, stage - 1) : stage; }
/* Letzte Einheiten einer Form (28 Tage) und ihre Bewertung wie in der Wochenanpassung */
function libStatus(state, weeks, date) {
  // Auftrag 43: eine Regel für Wochenanpassung und Daten-Check (vorher zwei Kopien, die Wochenanpassung ohne „anders trainiert“).
  // Grundlage ist die letzte ERLEDIGTE Einheit einer Form (eine später ausgelassene mit höherer Stufe zählt nicht als Nachweis).
  // Pause: mindestens 3 Wochen in dieser Sportart gar nichts trainiert (Plan, Extra oder Aufzeichnung) → eine Stufe zurück, ab 6 Wochen zwei.
  // Eine Form, die nur alle paar Wochen dran ist, zählt dabei nicht als Pause, solange die Sportart trainiert wird.
  const thr = { ...thrOf(state), swim: swimThr(state, date), lthrBike: (thrOf(state).lthrBike) || LTHR_DEFAULT.bike };
  const all = planDays(weeks).filter(d => d.date <= date && d.date > addDays(date, -180)).flatMap(d => d.sessions.filter(x => x && x.spec && x.spec.lib && LIB[x.spec.lib.key] && LIB[x.spec.lib.key].quality && ['run', 'bike', 'swim'].includes(x.sport) && !x.cancelled).map(x => ({ s: x, st: (state.sessions || {})[x.id] || {}, date: d.date }))).sort((a, b) => a.date.localeCompare(b.date));
  const verdictOf = (x) => x.st.completed && !changeKeepsStage(x.st) ? { result: 'stay', why: 'anders trainiert als geplant' } : x.st.completed ? ladderVerdict(x.s, x.st, (state.activities || {})[x.st.activityId], thr) : x.st.skipped || x.date < date ? { result: 'stay', why: 'nicht erledigt' } : null;
  const from28 = addDays(date, -28);
  const daysTo = (d) => Math.round((Date.parse(date + 'T12:00:00Z') - Date.parse(d + 'T12:00:00Z')) / 86400000);
  // letzte Trainingstage je Sportart – nur berechnet, wenn eine Form länger als 3 Wochen nicht erledigt wurde (spart Zeit bei langen Daten)
  let lastSport = null;
  const sportLast = (sp) => {
    if (!lastSport) {
      lastSport = {};
      for (const e of dailyLoadEntries(state, weeks.filter(w => recentWeek(w, date)))) if (e.date <= date && (!lastSport[e.sport] || e.date > lastSport[e.sport])) lastSport[e.sport] = e.date;
      for (const x of all) if (x.st.completed && (!lastSport[x.s.sport] || x.date > lastSport[x.s.sport])) lastSport[x.s.sport] = x.date;
    }
    return lastSport[sp] || null;
  };
  const out = {};
  for (const key of [...new Set(all.map(x => x.s.spec.lib.key))]) {
    const list = all.filter(x => x.s.spec.lib.key === key);
    const done = list.filter(x => x.st.completed);
    const lastDone = done[done.length - 1];
    const sp = list[0].s.sport; const sportGap = lastDone && daysTo(lastDone.date) >= 21 && sportLast(sp) ? daysTo(sportLast(sp)) : null;
    if (lastDone && sportGap != null && sportGap >= 21) {
      const down = sportGap >= 42 ? 2 : 1, st0 = lastDone.s.spec.lib.stage, wk = Math.floor(sportGap / 7);
      out[key] = { stage: st0, target: Math.max(0, st0 - down), result: 'pause', why: `${wk} Wochen Pause`, whyFull: `${wk} Wochen Pause in dieser Sportart: ${down === 2 ? 'zwei Stufen' : 'eine Stufe'} zurück`, date: lastDone.date };
      continue;
    }
    // letzte erledigte Einheit der Form (auch älter als 4 Wochen, sonst stiege eine seltene Form ohne Nachweis); ohne erledigte die letzte geplante der letzten 4 Wochen
    const recent = list.filter(x => x.date > from28);
    const base = lastDone || recent[recent.length - 1];
    if (!base) continue;
    const v = verdictOf(base); if (!v) continue;
    const before = done.length >= 2 ? done[done.length - 2] : null;
    const prevDone = before && daysTo(before.date) - daysTo(base.date) <= 28 ? before : null;
    const pv = prevDone ? verdictOf(prevDone) : null;
    const st0 = base.s.spec.lib.stage;
    // Auftrag 22: auch nach einer guten Einheit höchstens eine Stufe weiter
    const target = libTarget(st0, v.result, pv && pv.result);
    const whyFull = v.result === 'up' ? `${v.why}: eine Stufe weiter` : v.result === 'fail' && pv && pv.result === 'fail' ? `zweimal nicht geschafft (${v.why}): eine Stufe leichter` : `${v.why}: Stufe wiederholen`;
    out[key] = { stage: st0, target, result: v.result, why: v.why, whyFull, date: base.date };
  }
  return out;
}
/* Auftrag 57: Stand je Familie (shared/familystand) aus ALLEN erledigten Einheiten der letzten 6 Wochen – geplant oder extra, mit Runden,
   Abschnitten oder eigenen Einträgen. Eine Stelle für Plan (Neuberechnung), Wochenanpassung, Daten-Check, Einheit und Coach. */
function famThrOf(state) { const th = thrOf(state); return { runThrSec: th.thresholdPaceRunSec || null, lthrRun: th.lthrRun || LTHR_DEFAULT.run, lthrBike: th.lthrBike || LTHR_DEFAULT.bike, ftp: th.ftp || null, css: th.cssSec || null }; }
/** Schlüssel der Form einer Plan-Einheit; ältere Pläne: zügige Läufe der Grundlage ohne Bibliotheks-Eintrag gehören zu run.cruise */
function famKeyOf(s) { return s && s.spec ? (s.spec.lib && s.spec.lib.key) || (s.sport === 'run' && s.spec.kind === 'tempo' && !s.stage ? 'run.cruise' : null) : null; }
/** Auftrag 57 (Punkt 2): Hauptteil einer erledigten Schlüsseleinheit gemacht? (null = keine Schlüsseleinheit oder nicht erledigt) */
function keyCheckOf(state, s, date) {
  const st = (state.sessions || {})[s && s.id]; if (!s || !st || !st.completed || !changeKeepsStage(st)) return null;
  const aid = canonicalActivityId(state, st.activityId); const act = aid ? (state.activities || {})[aid] : null;
  return keyCheck({ date, sport: actualSport(s, st), spec: s.spec, st, act, title: s.title }, famThrOf(state), { key: famKeyOf(s) });
}
function familyStandsOf(state, weeks, date, o: { goal?: string | null; red?: boolean } = {}) {
  const thr = famThrOf(state);
  const from = addDays(date, -42);
  const linked = new Set(), sids = new Set(), done = [];
  for (const d of planDays(weeks)) {
    if (d.date > date || d.date < from) continue;
    for (const s of d.sessions || []) {
      const st = (state.sessions || {})[s.id];
      if (!s || s.cancelled || !st || !st.completed || !['run', 'bike', 'swim'].includes(actualSport(s, st))) continue;
      const aid = canonicalActivityId(state, st.activityId); const act = aid ? (state.activities || {})[aid] : null;
      if (aid) linked.add(aid); sids.add(s.id);
      done.push({ date: d.date, sport: actualSport(s, st), spec: changeKeepsStage(st) ? s.spec : null, st, act, title: s.title });
    }
  }
  for (const a of Object.values(state.activities || {}) as any[]) {
    if (!a || a.mergedInto || linked.has(a.id) || (a.sessionId && sids.has(a.sessionId)) || !a.date || a.date > date || a.date < from) continue;
    done.push({ date: a.date, sport: a.sport, act: a, title: a.name || '' });
  }
  const illness = (state.illnessPeriods || []).some(p => p && p.start && p.start <= date && (!p.end || p.end >= addDays(date, -14)));
  // Pause je Sportart: Tage seit der letzten Einheit (nur wenn es vorher Einheiten gab)
  const lastOf = {}; done.forEach(x => { if (!lastOf[x.sport] || x.date > lastOf[x.sport]) lastOf[x.sport] = x.date; });
  for (const e of dailyLoadEntries(state, weeks.filter(w => recentWeek(w, date)))) if (e.date <= date && ['run', 'bike', 'swim'].includes(e.sport) && (!lastOf[e.sport] || e.date > lastOf[e.sport])) lastOf[e.sport] = e.date;
  const gapDays = {}; for (const sp of ['run', 'bike', 'swim']) gapDays[sp] = lastOf[sp] ? Math.round((Date.parse(date + 'T12:00:00Z') - Date.parse(lastOf[sp] + 'T12:00:00Z')) / 86400000) : null;
  const runMin = done.filter(x => x.sport === 'run' && x.date > addDays(date, -28)).reduce((a, x) => a + (toNum(x.st && x.st.actualMinutes) ?? (x.act && x.act.min) ?? 0), 0) / 4;
  return familyStands({ done, thr, today: date, ill: illness, red: !!o.red, gapDays, goal: o.goal ?? null, weekRunMin: runMin || null });
}
/* Auftrag 57: eine Plan-Einheit einer Form auf eine Stufe bringen – eine Stelle für Wochenanpassung (libStatus, Stand) und Neuberechnung.
   Ein Stufenwechsel macht die Einheit höchstens o.longer min länger (Standard 2 min Rundung, Auftrag 54 P9): erst kürzere Ein- und
   Auslaufen (mindestens 10 bzw. 5 min), dann anteilig kürzer; geht das nicht: null (Einheit bleibt). mark: Stufe aus dem Stand (Grund, Vergleich). */
const RP_GOAL = { 'Halbmarathon-Tempo': 'run_half', 'Marathon-Tempo': 'run_marathon', '10-km-Tempo': 'run_10k', '5-km-Tempo': 'run_5k' };
function libSpecAt(x, key, stage) {
  // Auftrag 22: auch lockere Formen (z. B. Steigerungen) zurücksetzen können
  // Auftrag 43: Schwimmen aus denselben Bausteinen (Technik-Teil bleibt, nur der harte Teil wechselt die Stufe)
  const sp0 = x.sport === 'swim' ? swimQuality(key, stage, x.spec, { repMax: Math.max(25, ...(x.spec.steps || []).filter(q => q.mode === 'crawl').map(q => q.m || 0)), learner: !!x.stage, minutes: x.plannedMinutes, noLonger: true })
    : x.sport === 'run' ? runQualitySpec(key, stage, x.spec.ctx, RP_GOAL[x.spec.lib && x.spec.lib.label || ''] || null, {}) : bikeQualitySpec(key, stage, x.spec.ctx, null, { total: x.plannedMinutes });
  return sp0 || (x.sport === 'run' ? runEasyForm(key, stage, x.spec.ctx, x.plannedMinutes || 40) : x.sport === 'bike' ? bikeEasyForm(key, stage, x.spec.ctx, x.plannedMinutes || 60) : null);
}
/* Auftrag 57 (Fehlerart S1): ist schon die kleinste Form länger als die Stufe des Stands (z. B. Stufe 16 min, kleinste Form 3×8 min),
   wird der harte Hauptteil passend gekürzt – erst weniger Wiederholungen (mindestens 2), dann kürzere – statt die volle Form zu planen
   (das war ein Sprung über mehrere Stufen; Prüfer famStep). Nur Laufen und Rad (Schwimmen hat eigene Meter-Stufen). */
function fitWork(sp, fam, target) {
  if (!sp || !fam || !(target > 0) || !FAM_STEPS[fam]) return sp;
  // Grenze: 10 % Spielraum, aber nie bis zur nächsten Stufe – die Stufen liegen teils enger (Rad VO2max 15 → 16 min, Laufen 18 → 20 min);
  // vorher galt 4×4 min bei Stand 15 min als passend und war schon die nächste Stufe (Simulation A57, Prüfer famStep)
  const k0 = stepForWork(fam, target);
  const fits = (w: number) => w <= target * 1.1 && stepForWork(fam, w) <= k0;
  if (/^swim/.test(fam) ? workOfSpec(sp, fam) <= target * 1.1 : fits(workOfSpec(sp, fam))) return sp;
  if (/^swim/.test(fam)) {
    // Schwimmen: Stücklänge bleibt (25/50/100 m), weniger Wiederholungen der zählenden Serien (größte zuerst), mindestens 1
    for (let g = 0; g < 40 && workOfSpec(sp, fam) > target * 1.1; g++) {
      const before = workOfSpec(sp, fam);
      const q = (sp.steps || []).filter(x => x.part === 'main' && (x.reps || 1) > 1 && x.m > 0 && workOfSpec({ steps: [x] } as any, fam) > 0).sort((a, b) => b.reps * b.m - a.reps * a.m)[0];
      if (!q) break; q.reps--; if (workOfSpec(sp, fam) >= before) break;
    }
    return sp;
  }
  // zählende Teile (ab der Zone der Form), größter zuerst. Mehrere Teile (Progressionslauf: 10 min zügig + 11 min an der Schwelle) werden
  // zusammen auf die Stufe gebracht – vorher wurde nur der größte Teil auf die ganze Stufe gesetzt, aus 21 min wurden 22 statt 12
  // (Simulation A57, Prüfer famStep „Stufe 1 → 4“)
  const counting = () => (sp.steps || []).filter(q => q.part === 'main' && q.min > 0 && workOfSpec({ steps: [q] } as any, fam) > 0).sort((a, b) => (b.reps || 1) * b.min - (a.reps || 1) * a.min);
  const ok = () => fits(workOfSpec(sp, fam));
  const ms = counting(); const m = ms[0];
  if (!m) return sp;
  // nie mehr Wiederholungen oder längere Stücke als vorher (30/15 s: aus 0,5 min wurden sonst 3 min, aus 10 Wiederholungen 24)
  if ((m.reps || 1) > 2) m.reps = Math.min(m.reps, Math.max(2, Math.round(target / m.min)));
  for (const q of ms) { if (ok()) break; const over = workOfSpec(sp, fam) - target; q.min = Math.min(q.min, Math.max(Math.min(3, q.min), Math.round(q.min - over / (q.reps || 1)))); }
  // Feinschritt (Rundung, enge Stufen): erst eine Wiederholung weniger (mindestens 2), dann 1 min kürzer (mindestens 3), zuletzt bis 1 Wiederholung
  for (let g = 0; g < 80 && !ok(); g++) {
    const q = counting()[0]; if (!q) break; const before = workOfSpec(sp, fam);
    if ((q.reps || 1) > 2) q.reps--; else if (q.min > 3) q.min = Math.max(3, q.min - 1); else if ((q.reps || 1) > 1) q.reps--; else break;
    if (workOfSpec(sp, fam) >= before) break;
  }
  return sp;
}
function libRebuild(x, key, stage, o: { longer?: number; mark?: any; work?: number | null } = {}) {
  let sp = libSpecAt(x, key, stage);
  if (!sp) return null; sp.why = x.spec.why;
  if (o.work && famOf(key)) sp = fitWork(sp, famOf(key), o.work);
  if (o.mark) { sp.lib = { ...(sp.lib || { key, stage }), fam: o.mark.fam, step: o.mark.step, standWhy: o.mark.why, ...(o.mark.last ? { last: o.mark.last } : {}), ...(o.mark.compare ? { compare: true } : {}) }; }
  let b = W.build(sp);
  // auf den Stand gekürzt (fitWork): die Einheit bleibt etwa gleich lang, die frei gewordene Zeit wird lockeres Ein- und Auslaufen
  // (sonst sinkt der Wochenumfang und der lange Lauf wird anteilig zu groß, Prüfer longShare)
  if (o.work && x.sport !== 'swim' && x.plannedMinutes && b.plannedMinutes <= x.plannedMinutes - 5) {
    const s2 = JSON.parse(JSON.stringify(b.spec)); let gap = x.plannedMinutes - b.plannedMinutes;
    for (const [part, mx] of [['warm', 20], ['cool', 15]] as [string, number][]) { const st = s2.steps.find(q => q.part === part && !q.reps); if (st && gap > 0) { const d = Math.min(gap, mx); st.min = (st.min || 0) + d; gap -= d; } }
    b = W.build(s2);
  }
  const lim = (x.plannedMinutes || 0) + (o.longer ?? 2);
  if (x.plannedMinutes && b.plannedMinutes > lim && x.sport !== 'swim') {
    const s2 = JSON.parse(JSON.stringify(b.spec)); let over = b.plannedMinutes - lim;
    for (const [part, lo] of [['warm', 10], ['cool', 5]] as [string, number][]) { const st = s2.steps.find(q => q.part === part && !q.reps); if (st && over > 0 && (st.min || 0) > lo) { const d = Math.min(over, st.min - lo); st.min -= d; over -= d; } }
    b = W.build(s2);
  }
  // Auftrag 54 (P9): ein Stufenwechsel macht die geplante Einheit nicht länger (z. B. Schwellen-Intervalle 30 → 59 min; dann verlangte
  // die Mindest-Häufigkeit einen zweiten Lauf). Passt die Stufe nicht in die Zeit, wird sie gekürzt; geht das nicht, bleibt die Einheit.
  if (x.plannedMinutes && b.plannedMinutes > lim) {
    let rb = null;
    for (let f = lim / b.plannedMinutes; f > 0.3; f -= 0.05) { rb = W.rebuildScaled({ sport: x.sport, spec: b.spec, plannedMinutes: b.plannedMinutes }, f); if (!rb || rb.plannedMinutes <= lim) break; }
    if (!rb || rb.plannedMinutes > lim) return null;
    b = { ...b, ...rb };
  }
  return b;
}
/* Auftrag 57: Stufen der kommenden Schlüsseleinheiten aus dem Stand je Familie (shared/familystand).
   Erste Einheit einer Familie: die nächste Stufe des Stands. Jede weitere eine Stufe weiter (angenommen, die vorige gelingt – die
   Wochenanpassung korrigiert jede Woche nach dem echten Ergebnis), höchstens bis zur Obergrenze. Erholungswoche: eine Stufe leichter, ohne
   Fortschritt. Tapering, Wettkampfwoche, feste und schon erledigte Einheiten bleiben. Jede 5. Einheit einer Familie (etwa alle 4–6 Wochen)
   ist die Vergleichs-Einheit (immer gleich, z. B. 3×10 min Schwelle), wenn die Form passt. Bei gleicher Zeit wechselt die Form (3×10 → 2×15). */
const COMPARE = { 'run.thr': ['run.threshold', 1], 'run.tempo': ['run.cruise', 3], 'run.vo2': ['run.vo2', 0], 'bike.thr': ['bike.threshold', 1], 'bike.ss': ['bike.sweetspot', 1], 'bike.vo2': ['bike.vo2', 0], 'swim.css': ['swim.css', 1] };
function standPlan(weeks, stands, from, o: { until?: string } = {}) {
  const out = []; const pos = {}; const lastStage = {};
  for (const d of planDays(weeks)) {
    if (d.date < from || (o.until && d.date > o.until)) continue;
    const w = weeks[d.weekIdx] || {};
    if (w.phase === 'taper' || w.phase === 'race') continue;
    for (const s of d.sessions || []) {
      // ältere Pläne: zügige Läufe der Grundlage ohne Bibliotheks-Eintrag (feste Leiter bis Auftrag 56) gehören zu run.cruise
      const key = s && s.spec ? (s.spec.lib && s.spec.lib.key) || (s.sport === 'run' && s.spec.kind === 'tempo' && !s.stage ? 'run.cruise' : null) : null; const f = famOf(key);
      // „pinned“ (fester Wochentag im Raster) darf die Stufe wechseln, nur der Tag bleibt
      // Schwimmen: die Stufen-Regel nach Messwerten (libStatus, Auftrag 43) bleibt zuständig – die Schwimm-Bausteine lassen sich nicht auf eine
      // Meter-Stufe umbauen (sonst zwei Regeln, die sich widersprechen); der Stand liefert dort die Texte („Letztes Mal … Heute …“)
      if (!f || !stands[f] || /^swim/.test(f) || s.cancelled || s.locked || s.fixed || s.race || s.spec.kind === 'longq' || !LIB[key]) continue;
      const S = stands[f]; const p = pos[f] || (pos[f] = { step: S.next, n: 0 });
      const rec = !!w.isRecoveryWeek;
      const step = rec ? Math.max(0, p.step - 1) : p.step;
      const cmp = COMPARE[f]; const compare = !rec && p.n % 5 === 4 && cmp && cmp[0] === key;
      const at = (k, st) => libSpecAt(s, k, st);
      const stage = compare ? cmp[1] : stageForWork(key, FAM_STEPS[f][step], at, { avoid: lastStage[key] ?? null });
      if (stage == null) continue;
      const why = compare ? 'Vergleichs-Einheit (alle 4–6 Wochen gleich)' : rec ? 'Erholungswoche: eine Stufe leichter' : p.n === 0 ? S.nextWhy : 'eine Stufe weiter, wenn die vorige gelingt';
      out.push({ s, date: d.date, key, fam: f, stage, step, work: compare ? null : FAM_STEPS[f][step], compare: !!compare, why, last: p.n === 0 ? lastLine(S.action === 'stay' && S.bestEffort ? S.bestEffort : S.last) : null });
      lastStage[key] = stage;
      // nächste Einheit eine Stufe über dem, was diese wirklich hat (passt die Stufe nicht in die Zeit, wird sie kürzer – dann nicht zwei Stufen auf einmal, Prüfer famStep)
      if (!rec && !compare) { const pb = libRebuild(s, key, stage, { longer: 10, work: FAM_STEPS[f][step] }); const got = pb && pb.spec ? stepForWork(f, workOfSpec(pb.spec, f)) : step; p.step = Math.min(S.cap ?? FAM_STEPS[f].length - 1, Math.max(0, Math.min(step, got) + 1)); }
      p.n++;
    }
  }
  return out;
}
/* Auftrag 57: Stand in einen (neu berechneten) Plan übernehmen – Neuberechnung setzt nichts zurück. Ändert die Einheiten an Ort und Stelle. */
function applyStands(weeks, stands, from) {
  const changed = [];
  for (const t of standPlan(weeks, stands || {}, from)) {
      const x = t.s; const L0 = x.spec.lib || {}; if (L0.key === t.key && L0.stage === t.stage && !!L0.compare === t.compare && L0.step === t.step) continue;
    let b = libRebuild(x, t.key, t.stage, { longer: 10, mark: t, work: t.work }); if (!b) continue;
    // länger nur, wenn die Woche danach noch genug Einheiten dieser Sportart hat: mehr Minuten verlangen ab etwa 25 min je Einheit eine
    // weitere (Regel minFreq) – sonst 25 → 34 min Halbmarathon-Tempo und „1,5× Laufen, mindestens 2×“ (Simulation A57, v41)
    const w = b.plannedMinutes > (x.plannedMinutes || 0) + 2 ? (weeks || []).find(q => (q.days || []).some(d => d.date === t.date)) : null;
    if (w) {
      const sp = isBrick(x) ? 'run' : x.sport, old = x.plannedMinutes, need0 = freqByVolume(w, sp, 9);
      x.plannedMinutes = b.plannedMinutes; const need1 = freqByVolume(w, sp, 9); x.plannedMinutes = old;
      if (need1 > need0 && countSport(w, sp) + 0.01 < need1) { b = libRebuild(x, t.key, t.stage, { longer: 2, mark: t, work: t.work }); if (!b) continue; }
    }
    Object.assign(x, { title: b.title, plannedMinutes: b.plannedMinutes, plannedKm: b.plannedKm ?? null, description: b.description, spec: b.spec });
    changed.push({ id: x.id, date: t.date, key: t.key, stage: t.stage, step: t.step });
  }
  return changed;
}
/* Auftrag 57: Zeit an der Schwelle (Laufen) je Einheit höchstens etwa 10 % des Wochen-Laufumfangs (mind. 20, höchstens 30 min; Daniels) –
   auch für Einheiten ohne Stand (frischer Plan: Stufe aus der Bibliothek). Prüfer: Trainingsregel thrShare. Ändert an Ort und Stelle. */
const THR_SHARE = (runMin) => Math.max(20, Math.min(30, runMin * 0.1));
function capThrShare(weeks, from) {
  const changed = []; let prevSt = {}; let prevSig = new Set();
  for (const w of weeks || []) {
    const days = w.days || []; if (!days.length || days[days.length - 1].date < from) { prevSt = {}; continue; }
    // Form der Vorwoche meiden (sonst „gleiche Schlüsseleinheit wie in der Woche davor“, Prüfer repeat); Erholungswoche setzt zurück
    const curSt = {}; if (w.isRecoveryWeek) prevSt = {};
    const runs = days.flatMap(d => (d.sessions || []).filter(s => s && !s.cancelled && s.sport === 'run' && !s.race && !isTestOrRace(s)).map(s => ({ s, d })));
    const total = runs.reduce((a, x) => a + (x.s.plannedMinutes || 0), 0); const cap = THR_SHARE(total);
    for (const { s, d } of runs) {
      const key = s.spec && s.spec.lib && s.spec.lib.key; if (d.date < from || famOf(key) !== 'run.thr' || !LIB[key] || s.locked || s.fixed) continue;
      // zu lang für die Woche, oder durch das Kürzen der Vorwoche jetzt gleich wie die Einheit davor (Prüfer repeat, gleiche Kennung)
      const w0 = workOfSpec(s.spec, 'run.thr'); const over = w0 > cap * 1.1; const repeats = x => prevSig.has(repeatSig(x));
      if (!over && !repeats(s)) continue;
      const mark = s.spec.lib.fam ? { fam: s.spec.lib.fam, step: s.spec.lib.step, why: s.spec.lib.standWhy, last: s.spec.lib.last, compare: s.spec.lib.compare } : null;
      const curStage = s.spec.lib.stage;
      // Zeit im Zielbereich nie über die Stufe des Stands (fitWork) und, wenn zu lang, nicht über die Wochengrenze
      const standW = s.spec.lib.fam && !s.spec.lib.compare && FAM_STEPS[s.spec.lib.fam] ? FAM_STEPS[s.spec.lib.fam][s.spec.lib.step] : null;
      const wFit = over ? Math.min(cap, standW || cap) : standW;
      // nie eine höhere Stufe als geplant (die geplante passt schon zum Stand; „20 min am Stück“ wäre bei 21 min Grenze sonst ein Sprung, Prüfer famStep)
      let stage = over ? stageForWork(key, cap, (k, st) => st > curStage ? null : libSpecAt(s, k, st), { avoid: prevSt[key] ?? null }) : curStage; if (stage == null) continue;
      let b = stage === curStage ? null : libRebuild(s, key, stage, { mark, work: wFit });
      if (b ? repeats(b) : repeats(s)) { // eine andere passende Form: bis zur Toleranz der Regel thrShare (trainingrules), Zeit im Zielbereich höchstens Grenze bzw. Stand
        const hi = Math.min(cap * 1.15 + 2, over ? Infinity : w0 * 1.25);
        const want = stepForWork('run.thr', Math.min(wFit || cap, over ? cap : w0)); const stepGap = (w: number) => Math.abs(stepForWork('run.thr', w) - want);
        // jede Form erst auf die Grenze gebracht (fitWork), dann geprüft – vorher fiel 3×10 min (30) weg, obwohl 2×10 min gepasst hätte
        // auch eine höhere Stufe als Form (3×10 statt 3×8), die Zeit im Zielbereich bleibt durch fitWork an der Grenze bzw. am Stand
        const alt = LIB[key].stages.map((_, st) => st).filter(st => st !== stage && st !== curStage).map(st => { const b2 = libRebuild(s, key, st, { mark, work: wFit || cap }); return { st, b2, w: b2 && b2.spec ? workOfSpec(b2.spec, 'run.thr') : 0 }; })
          // nur die Form wechselt, die Stufe bleibt (eine Größe auf einmal): zuerst gleiche Stufe wie gewollt, dann die nächste Form. Vorher kam
          // 2×7 statt 2×10 min (nächste Form, aber zwei Stufen weniger), und die Einheit danach sprang zwei Stufen (Simulation A57, v20)
          .filter(x => x.w && x.w <= hi && x.w >= cap * 0.6 && !repeats(x.b2)).sort((x, y) => stepGap(x.w) - stepGap(y.w) || Math.abs(x.st - curStage) - Math.abs(y.st - curStage) || Math.abs(x.w - cap) - Math.abs(y.w - cap));
        if (alt.length) { b = alt[0].b2; stage = alt[0].st; }
      }
      if (!b || (over && workOfSpec(b.spec, 'run.thr') >= w0)) continue;
      // gleich lang wie vorher: die frei gewordene Zeit wird lockeres Einlaufen (sonst sinkt der Wochen-Laufumfang und der lange Lauf wird anteilig zu groß)
      const diff = (s.plannedMinutes || 0) - (b.plannedMinutes || 0);
      const warm0 = (b.spec.steps || []).find(q => q.part === 'warm' && !q.reps);
      if (diff >= 5 || (diff <= -5 && warm0 && (warm0.min || 0) + diff >= 10)) { const s2 = JSON.parse(JSON.stringify(b.spec)); const st = s2.steps.find(q => q.part === 'warm' && !q.reps); if (st) { st.min = (st.min || 0) + diff; const b2 = W.build(s2); Object.assign(b, { title: b2.title, plannedMinutes: b2.plannedMinutes, plannedKm: b2.plannedKm, description: b2.description, spec: b2.spec }); } }
      Object.assign(s, { title: b.title, plannedMinutes: b.plannedMinutes, plannedKm: b.plannedKm ?? null, description: b.description, spec: b.spec });
      changed.push({ id: s.id, date: d.date, key, stage });
    }
    for (const { s } of runs) { const k = s.spec && s.spec.lib && s.spec.lib.key; if (famOf(k) === 'run.thr') curSt[k] = s.spec.lib.stage; }
    prevSt = curSt;
    // wie der Prüfer: nur normale Wochen zählen, eine Erholungswoche setzt zurück
    if (normalWeek(w)) prevSig = new Set(days.flatMap(d => (d.sessions || []).filter(x => x && isHardSession(x)).map(repeatSig))); else if (w.isRecoveryWeek) prevSig = new Set();
  }
  return changed;
}
/* Auftrag 57 (Fehlerart S6): keine Einheit einer Form mehr als eine Stufe über der vorigen – wie der Prüfer famStep (ab „from“, Erholungs-,
   Tapering- und Wettkampfwochen setzen zurück, Vergleichs-Einheiten ausgenommen). Nötig, weil spätere Kürzungen (Schwelle höchstens 10 %
   der Laufwoche, Umfang) eine Einheit kleiner machen, die schon geplante danach aber auf der alten Stufe aufbaut (20 → 27 min). */
/** Gründe der Wochenanpassung nach den Plan-Regeln (Text-Prüfer: tests/unit/auftrag46-texte.test.ts) */
const WEEK_RULE_WHY = { thr: 'Schwelle höchstens etwa 10 % deiner Laufwoche', step: 'Höchstens eine Stufe mehr als beim letzten Mal', share: 'Langer Lauf höchstens etwa 40 % deiner Laufwoche, die übrigen Läufe dafür etwas länger' };
function smoothSteps(weeks, from) {
  const changed = []; const last = {};
  for (const w of weeks || []) {
    if (w.isRecoveryWeek || w.phase === 'taper' || w.phase === 'race') { for (const k of Object.keys(last)) delete last[k]; continue; }
    for (const d of w.days || []) for (const s of d.sessions || []) {
      if (!s || s.cancelled || s.sport === 'rest' || d.date < from) continue;
      const L = s.spec && s.spec.lib; const f = L && L.fam; if (!f || !FAM_STEPS[f]) continue;
      // gekürzt bzw. umgewandelt (von dir, Coach, Ampel): Entscheidung für diesen Tag, kein Bezug für die nächste Stufe (wie der Prüfer famStep)
      if (cutAdj(s)) continue;
      const st = stepForWork(f, workOfSpec(s.spec, f)); const prev = last[f];
      if (prev != null && st > prev + 1 && !L.compare && !s.locked && !s.fixed && LIB[L.key]) {
        const to = Math.max(0, prev + 1);
        const b = libRebuild(s, L.key, L.stage, { mark: { fam: f, step: to, why: L.standWhy, last: L.last }, work: FAM_STEPS[f][to] });
        const st2 = b && b.spec ? stepForWork(f, workOfSpec(b.spec, f)) : st;
        if (b && st2 <= prev + 1) { Object.assign(s, { title: b.title, plannedMinutes: b.plannedMinutes, plannedKm: b.plannedKm ?? null, description: b.description, spec: b.spec }); changed.push({ id: s.id, date: d.date, fam: f }); last[f] = st2; continue; }
      }
      last[f] = st;
    }
  }
  return changed;
}
function mainGoalType(state, date) { const gs = (state && (state.goals || (state.profile && state.profile.goals))) || []; const g = (gs || []).filter(x => x && !x.result && (!x.date || x.date >= date)).sort((a, b) => (a.priority || 'C').localeCompare(b.priority || 'C'))[0]; return g ? g.type : null; }
function isSweetSpot(s) { return !!s && s.sport === 'bike' && !s.pattern && !(s.spec && s.spec.lib) && !/^(Zone 2|Locker) statt/.test(s.title || '') && /sweet/i.test((s.title || '') + ' ' + (s.zone || '')); }
const round5 = x => Math.max(5, Math.round(x / 5) * 5);
const r1 = x => Math.round(x * 10) / 10;
const DOW_DE = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
function dowDe(s) { return DOW_DE[new Date(s + 'T12:00:00Z').getUTCDay()]; }
function dm(s) { const p = s.split('-'); return p[2] + '.' + p[1] + '.'; }
function sessDone(state, s) { const st = (state.sessions || {})[s.id]; return !!(st && st.completed); }
function sessSkipped(state, s) { const st = (state.sessions || {})[s.id]; return !!(st && st.skipped); }

/* ---------- Täglich (morgens) ---------- */
/* Darf die Einheit an diesem Tag liegen? Harte Regeln der Person und Tagesgrenzen (Auftrag 5 A4) */
function ruleOk(rules, s, date, others) {
  if (evaluate(rules, s, date).hard.length) return false;
  const lim = dayLimit(rules.filter(r => r.strength === 'hard'), date, false);
  const used = (others || []).filter(x => x && x.sport !== 'rest' && !x.cancelled && !x.fixed && x.id !== s.id).reduce((a, x) => a + (x.plannedMinutes || 0), 0);
  return used + (s.plannedMinutes || 0) <= lim.cap + 5;
}
function dailyAdjustments(state, baseWeeks, date, opts) {
  opts = opts || {};
  const res = [];
  const now = opts.now || Date.now();
  const existing = state.adjustments || {};
  const has = id => !!existing[id] || res.some(a => a.id === id);
  const illness = state.illnessPeriods || [];
  if (illnessAt(illness, date) || returnStageActive(illness, date)) return res; // Krankheit und Wiedereinstieg haben Vorrang
  const meta = opts.planMeta || {};
  const R = readinessSnapshot(state, applyAdjustments(baseWeeks || [], state.adjustments || {}), state.profile || {}, date);
  const why = R.reasons.length ? ' (' + R.reasons.join(', ') + ')' : '';
  let weeks = applyAdjustments(baseWeeks, Object.assign({}, existing));
  const dayOf = d => planDays(weeks).find(x => x.date === d) || null;
  const live = d => { const x = dayOf(d); return x ? x.sessions.filter(s => s.sport !== 'rest' && !s.cancelled) : []; };
  const push = a => { if (has(a.id)) return false; if (a.sessionId && isLocked(weeks, a.sessionId)) return false; a.createdAt = now + res.length; a.date = date; if (R.sources.includes('oura')) a.aiExcluded = true; res.push(a); const noop = []; const late = []; weeks = applyAdjustments(baseWeeks, Object.assign({}, existing, Object.fromEntries(res.map(x => [x.id, x]))), noop, late);
    // Auftrag 41: nichts Sichtbares geändert → nicht speichern (Auftrag 50: ebenso, was eine heutige/vergangene Einheit träfe)
    if (noop.includes(a.id) || late.includes(a.id)) { res.pop(); weeks = applyAdjustments(baseWeeks, Object.assign({}, existing, Object.fromEntries(res.map(x => [x.id, x])))); return false; }
    return true; };
  const pain = painFlag(state, weeks, date);
  const rules = rulesOf(state.profile, parseFor(date));

  // 1) Schutzregeln für heute: Lauf-Intervalle ohne Freigabe oder bei Leistenschmerz
  live(date).forEach(s => {
    if (s.sport === 'run' && isIntervals(s) && !sessDone(state, s) && (!meta.runIntervalsAllowed || pain)) {
      push({ id: 'guard-' + s.id, type: 'modify', sessionId: s.id, group: 'daily-' + date,
        set: { title: 'Zone 2 statt: ' + s.title, zone: 'Zone 2', description: 'Lauf-Intervalle sind ' + (pain ? 'wegen ' + painLabel(pain) + ' über 2/10 ' : '') + 'gerade nicht freigegeben. Locker in Zone 2 laufen.' },
        what: `${s.title} → lockerer Lauf in Zone 2`, reason: pain ? painLabel(pain) + ' über 2/10 in deinen Notizen' : 'Lauf-Intervalle hat der Coach noch nicht freigegeben' });
    }
  });

  // 1b) Auftrag 18: Schmerz ab 4/10 – Laufen heute und die nächsten 2 Tage durch lockeres Rad (sonst Schwimmen) gleicher Dauer ersetzen
  const pi = painInfo(state, weeks, date);
  if (pi && pi.level >= 4) {
    const prof = state.profile || {}; const sp = prof.sports || [];
    const why0 = `Schmerz ${String(pi.level).replace('.', ',')}/10${pi.part ? ' (' + pi.part + ')' : ''}: Laufen pausieren, locker Rad oder Schwimmen gleich lang. Wird es nicht besser oder hinkst du, bitte zu Arzt oder Physio`;
    let any = false;
    for (const dd of [date, addDays(date, 1), addDays(date, 2)]) live(dd).forEach(s0 => {
      if (s0.sport !== 'run' || sessDone(state, s0) || isTestOrRace(s0)) return;
      const min = s0.plannedMinutes || 30; let set = null;
      if (sp.includes('bike') && ruleOk(rules, Object.assign({}, s0, { sport: 'bike', hard: false, long: false }), dd, live(dd))) { const b = W.build(Object.assign(W.bikeEasy(Object.assign({}, s0.spec ? s0.spec.ctx : {}, { indoor: false }), min), { why: 'Statt Laufen: schont die schmerzende Stelle und hält die Ausdauer.' })); set = { sport: 'bike', title: b.title, plannedMinutes: b.plannedMinutes, plannedKm: null, zone: b.zone, description: b.description, spec: b.spec, hard: false, long: false }; }
      else if (sp.includes('swim') && ruleOk(rules, Object.assign({}, s0, { sport: 'swim', hard: false, long: false }), dd, live(dd))) set = { sport: 'swim', title: 'Lockeres Schwimmen ' + min + ' min', plannedMinutes: min, plannedKm: null, zone: 'Zone 2', description: 'Statt Laufen locker schwimmen, ohne Schmerz. Brust oder Kraul, wie es angenehm ist.', spec: null, hard: false, long: false };
      if (push({ id: 'pain-' + s0.id, type: set ? 'modify' : 'cancel', sessionId: s0.id, group: 'daily-' + date, set, what: s0.title + (set ? ' → ' + set.title : ' entfällt'), reason: why0 })) any = true;
    });
    if (any) push({ id: 'pain-note-' + date, type: 'note', group: 'daily-' + date, what: 'Laufen pausiert', reason: why0 });
  }

  // 1c) Auftrag 18: Wiedereinstieg nach einer Pause ohne Krankheit (Urlaub, Prüfungen, Verletzung): die nächsten 7 Tage ohne Intensität,
  //     nach mehr als 2 Wochen Pause auch kürzer (70 %, über 4 Wochen 60 %)
  const gap = returnAfterPause(state, baseWeeks, date);
  if (gap != null && gap >= 8) {
    const f = pauseFactor(gap); const g = 'pause-' + date;
    const why1 = `Wiedereinstieg nach ${gap} Tagen Pause: eine Woche ohne Intensität${f < 0.9 ? `, Umfang etwa ${Math.round(f * 100)} %` : ''}. Danach steigt es wieder Schritt für Schritt`;
    let n = 0;
    for (let k = 0; k < 7; k++) { const dd = addDays(date, k); live(dd).forEach(s0 => {
      if (sessDone(state, s0) || isTestOrRace(s0) || isGame(s0) || s0.fixed || s0.stage) return;
      const hard = isIntervals(s0);
      if (!hard && f >= 0.9) return;
      const mins = s0.plannedMinutes ? round5(s0.plannedMinutes * (f < 0.9 ? f : 1)) : null;
      if (push({ id: 'pause-' + s0.id, type: 'modify', sessionId: s0.id, group: g, set: Object.assign({}, hard ? { title: 'Zone 2 statt: ' + s0.title, zone: 'Zone 2', hard: false } : {}, mins ? { plannedMinutes: mins, plannedKm: s0.plannedKm ? r1(s0.plannedKm * f) : null } : {}),
        what: `${s0.title}${hard ? ' → locker in Zone 2' : ''}${mins && mins !== s0.plannedMinutes ? `, ${mins} min` : ''}`, reason: why1 })) n++;
    }); }
    if (n) push({ id: 'pause-note-' + date, type: 'note', group: g, what: 'Wiedereinstieg nach der Pause', reason: why1 });
  }

  // 2) Ampel von heute
  if (R.level === 2 || R.level === 1) {
    live(date).forEach(s => {
      if (sessDone(state, s) || isGame(s) || isTestOrRace(s)) return;
      if (R.level === 2 && isKey(s)) {
        push({ id: `daily-${date}-${s.id}`, type: 'modify', sessionId: s.id, group: 'daily-' + date,
          set: { title: 'Locker statt: ' + (s._orig ? s._orig.title : s.title), plannedMinutes: Math.min(25, s.plannedMinutes || 25), plannedKm: null, zone: 'Zone 1',
            description: 'Ampel rot. Heute Ruhetag oder höchstens 20-30 min ganz locker. Die eigentliche Einheit siehst du unter „Original“.' },
          what: `${s.title} → Ruhetag oder 20-30 min ganz locker`, reason: 'Ampel rot' + why });
      } else if (R.level === 1 && isIntervals(s) && !/^Zone 2 statt/.test(s.title)) {
        push({ id: `daily-${date}-${s.id}`, type: 'modify', sessionId: s.id, group: 'daily-' + date,
          set: { title: 'Zone 2 statt: ' + s.title, zone: 'Zone 2', plannedMinutes: s.plannedMinutes ? round5(s.plannedMinutes * 0.8) : null, plannedKm: s.plannedKm ? r1(s.plannedKm * 0.8) : null,
            description: 'Ampel gelb. Statt Intervallen eine lockere Zone-2-Einheit, 20 % kürzer.' },
          what: `${s.title} → Zone 2, 20 % kürzer`, reason: 'Ampel gelb' + why });
      }
    });
  }

  // 3) Verpasste Schlüsseleinheit innerhalb von 48 h verschieben
  // Auftrag 30: ein Tag, an dem eine lockere Einheit „härter als geplant“ (Zone 4–5) gemacht wurde, zählt als harter Tag
  const doneHarder = s => { const st = (state.sessions || {})[s.id]; return !!(st && st.completed && (changedOf(st) || {}).kind === 'harder' && (changeZone(st, s) || 0) >= 4); };
  const hardDay = (d, exceptId) => live(d).some(s => s.id !== exceptId && (isHard(s) || doneHarder(s)));
  const gameDay = d => live(d).some(isGame);
  // Auftrag 36: auch die Trainingsregeln der Woche (Wettkampfwoche, Tage nach einem Wettkampf, Erholungswoche, Tag nach einem langen Tag)
  // – vorher holte die App z. B. eine abgebrochene Schwellen-Einheit am Montag der Wettkampfwoche nach (Simulation, Daten-Check)
  const ruleBlocked = (to, s) => isHard(s) && hardBlocked(weeks, to, Object.values(state.goals || {}) as any);
  for (const back of [1, 2]) {
    const from = addDays(date, -back);
    if (illnessAt(illness, from)) continue;
    live(from).filter(s => isKey(s) && !isTestOrRace(s) && !sessDone(state, s) && !sessSkipped(state, s) && !s.movedFrom).forEach(s => {
      if (Object.values(existing).some(a => a && a.type === 'move' && a.sessionId === s.id)) return; // nur einmal verschieben, auch nicht nach Rückgängig
      for (let k = 1; k <= 2; k++) {
        const to = addDays(from, k);
        if (to < date || !dayOf(to) || illnessAt(illness, to)) continue;
        if (to === date && R.level > 0) continue;              // heute nicht, wenn die Ampel nicht grün ist
        if (hardDay(to, s.id)) continue;                         // Ziel muss frei oder locker sein
        if (hardDay(addDays(to, -1), s.id) || hardDay(addDays(to, 1), s.id)) continue; // nie zwei harte Tage hintereinander
        if (gameDay(addDays(to, 1))) continue;                   // nie direkt vor einem Spiel
        if (ruleBlocked(to, s)) continue;                        // nie in Wettkampf-/Erholungswoche oder nach einem Wettkampf
        if (!ruleOk(rules, s, to, live(to))) continue;           // nie gegen die Regeln der Person (Auftrag 5)
        const easySame = live(to).find(x => x.sport === s.sport && !isHard(x) && !sessDone(state, x));
        push({ id: 'move-' + s.id, type: 'move', sessionId: s.id, from, to, group: 'move-' + s.id,
          what: `${s.title}: von ${dowDe(from)} ${dm(from)} auf ${dowDe(to)} ${dm(to)} verschoben`, reason: 'Schlüsseleinheit verpasst, Platz innerhalb von 48 h gefunden' });
        if (easySame) push({ id: `cancel-${easySame.id}-for-${s.id}`, type: 'cancel', sessionId: easySame.id, group: 'move-' + s.id,
          what: `${easySame.title} entfällt`, reason: 'Platz für die verschobene Einheit' });
        break;
      }
    });
    // Auftrag 29: Schlüsseleinheit „anders gemacht“ (locker oder andere Sportart): sie ist erledigt, die Härte fehlt aber. Nachholen nur
    // nach denselben Regeln wie oben (freier/lockerer Tag, nie neben einer harten Einheit, nicht vor einem Spiel, Regeln der Person),
    // höchstens eine nachgeholte Einheit pro Woche und nur einmal je Einheit (nicht stapeln).
    live(from).filter(s => isKey(s) && !isTestOrRace(s) && sessDone(state, s) && plannedLoadDropped((state.sessions || {})[s.id]) && !s.added).forEach(s => {
      if (Object.values(existing).some(a => a && a.id === 'redo-' + s.id) || res.some(a => /^redo-/.test(a.id))) return;
      const wk = weekRange(from)[0];
      if (Object.values(existing).some(a => a && /^redo-/.test(a.id) && !a.undone && a.to && weekRange(a.to)[0] === wk)) return;
      for (let k = 1; k <= 2; k++) {
        const to = addDays(from, k);
        if (to < date || !dayOf(to) || illnessAt(illness, to)) continue;
        if (to === date && R.level > 0) continue;
        if (hardDay(to, s.id) || hardDay(addDays(to, -1), s.id) || hardDay(addDays(to, 1), s.id) || gameDay(addDays(to, 1)) || ruleBlocked(to, s)) continue;
        if (!ruleOk(rules, s, to, live(to))) continue;
        const copy = Object.assign({}, s, { id: s.id + '-nach', title: s.title, nachVon: from }); delete copy._adj; delete copy._orig; delete copy.movedFrom; delete copy.date;
        push({ id: 'redo-' + s.id, type: 'add', to, session: copy, group: 'redo-' + s.id,
          what: `${s.title}: am ${dowDe(to)} ${dm(to)} nachholen`, reason: `Am ${dowDe(from)} ${dm(from)} ${(changedOf((state.sessions || {})[s.id]) || {} as any).kind === 'aborted' ? 'abgebrochen' : 'anders trainiert (locker statt hart)'} – Platz ohne harte Einheit daneben gefunden` });
        break;
      }
    });
  }
  // 4) Auftrag 30: „härter als geplant“ (Zone 4–5) fließt in den nächsten Tag ein: eine harte Einheit dort wird locker (Zone 2, 20 % kürzer),
  //    damit nie zwei harte Tage hintereinander liegen. Tests, Wettkämpfe, Spiele, fest gewünschte und erledigte Einheiten bleiben.
  {
    const from = addDays(date, -1);
    live(from).filter(s => sessDone(state, s) && (changedOf((state.sessions || {})[s.id]) || {} as any).kind === 'harder' && (changeZone((state.sessions || {})[s.id], s) || 0) >= 4 && !isIntervals(s) && !isGame(s) && !isTestOrRace(s)).forEach(s => {
      live(date).filter(x => isHard(x) && !isTestOrRace(x) && !isGame(x) && !x.race && !x.pinned && !sessDone(state, x) && !EASED_RE.test(x.title || '')).forEach(x => {
        push({ id: `harder-${s.id}-${x.id}`, type: 'modify', sessionId: x.id, group: 'harder-' + s.id,
          set: { title: 'Zone 2 statt: ' + x.title, zone: 'Zone 2', hard: false, plannedMinutes: x.plannedMinutes ? round5(x.plannedMinutes * 0.8) : null, plannedKm: x.plannedKm ? r1(x.plannedKm * 0.8) : null,
            description: `Gestern (${dowDe(from)} ${dm(from)}) härter trainiert als geplant. Heute locker in Zone 2, damit sich der Körper erholt – die harte Einheit kommt in der nächsten Woche wieder.` },
          what: `${x.title} → Zone 2, 20 % kürzer`, reason: `Am ${dowDe(from)} ${dm(from)} härter als geplant (Zone ${changeZone((state.sessions || {})[s.id], s)})` });
      });
    });
  }
  return res;
}

/* Lernstufe geschafft? Erledigt und (Dauer mindestens 90 % des Plans oder RPE höchstens 7 oder Uhr zeigt die Strecke am Stück).
   Sehr hart (RPE 9-10) oder „abgebrochen“ in der Notiz: Stufe wiederholen. Ohne Daten: wiederholen. */
function stageVerdict(s, st, act): { ok: boolean; why: string } {
  st = st || {}; const m = actualMetrics(st, act);
  // Auftrag 29: anders gemacht (locker, andere Sportart, andere Intervalle) ist kein Nachweis für die Stufe
  if (!changeKeepsStage(st)) return { ok: false, why: changedOf(st) && changedOf(st).kind === 'aborted' ? 'abgebrochen' : 'anders trainiert als geplant' };
  const rpe = toNum(st.rpe), min = toNum(m.min);
  if (/abgebrochen|nicht geschafft|zu schwer/i.test(st.notes || '')) return { ok: false, why: 'laut Notiz zu schwer' };
  if (rpe != null && rpe >= 9) return { ok: false, why: 'RPE ' + rpe + ' (sehr hart)' };
  const longest = toNum(m.longestCrawl);
  if (s.stage.ladder !== 'runwalk' && longest) {
    const need = Math.max(...((s.spec && s.spec.steps) || []).filter(x => x.mode === 'crawl').map(x => x.m || 0), 0);
    if (need && longest >= need) return { ok: true, why: longest + ' m am Stück gemessen' };
  }
  if (s.stage.ladder !== 'runwalk') return { ok: false, why: longest ? `${longest} m Kraul geschafft; Ziel noch nicht erreicht` : 'keine Strecke Kraul am Stück eingetragen' };
  if (min != null && s.plannedMinutes && min >= s.plannedMinutes * 0.9) return { ok: true, why: Math.round(min) + ' von ' + s.plannedMinutes + ' min geschafft' };
  if (rpe != null && rpe <= 7) return { ok: true, why: 'RPE ' + rpe };
  if (min == null && rpe == null) return { ok: false, why: 'keine Messdaten und keine RPE' };
  return { ok: false, why: 'noch nicht ganz geschafft' };
}
function stageSession(s, n, ctxPatch?) {
  // aktuelle Ausrüstung und Beckenlänge aus dem Profil (nicht der alte Stand in der Einheit)
  const ctx = { ...((s.spec && s.spec.ctx) || {}), ...(ctxPatch || {}) };
  const why = s.spec && s.spec.why; const tip = s.spec && s.spec.tip;
  let spec;
  if (s.stage.ladder === 'runwalk') {
    if (n >= W.RUNWALK_LADDER.length) { spec = W.runEasy(ctx, 30); spec.why = 'Du kannst jetzt 30 min am Stück laufen: ab hier normale lockere Läufe.'; }
    else { spec = W.runWalk(ctx, n, why); }
  } else {
    const L = s.stage.ladder === 'swimBreast' ? W.SWIM_BREAST_LADDER : W.SWIM_LADDER;
    // Kraul-Weg endet nach den 200-m-Stücken (Auftrag 11): ab da normales Training mit Technik-Anteil
    if (n >= L.length || (s.stage.ladder === 'swim' && n >= 6)) {
      // Brust-Weg fertig → Kraul-Weg ab Stufe 2, Kraul-Weg fertig → normales Schwimmen
      if (s.stage.ladder === 'swimBreast') spec = W.swimLearn(ctx, { ladder: 'swim', n: 2, breast: true }, why);
      else spec = W.swimNormal(ctx, 'technique', s.plannedMinutes || 45, 'base', 200);
    } else spec = W.swimLearn(ctx, { ...s.stage, n }, why, s.spec && s.spec.fillMin);
    // Auftrag 17: Schwerpunkt der Einheit (Technik, Beinschlag, Pull Buoy …) bleibt, Hilfsmittel nach der aktuellen Ausrüstung
    spec = K.swimVariant(spec, K.swimFocusIndex(s.spec && s.spec.variant, ctx.gear, spec.stage), 1, 'base');
    if (s.spec && s.spec.fillMin) spec = K.fitSwim(spec, s.spec.fillMin);
  }
  if (tip && !spec.tip) spec.tip = tip;
  const b = W.build(spec);
  return { title: b.title, plannedMinutes: b.plannedMinutes, plannedKm: b.plannedKm ?? null, description: b.description, spec: b.spec, stage: b.stage || null, zone: b.zone };
}

/* Auftrag 17: Schwimm-Nachweise je erledigter Einheit, nur tatsächlich eingetragene oder gemessene Werte (nie das Soll der Einheit).
   target = längstes geplantes Kraul-Stück der Einheit (nur zum Vergleich), stage = Lernstufe, in der sie geplant war. */
function swimProofs(state, weeks, date, days = 42) {
  const out = []; const from = addDays(date, -days); const used = new Set();
  const plannedTarget = s => Math.max(0, ...((s && s.spec && s.spec.steps) || []).filter(x => x.mode === 'crawl').map(x => x.m || 0)) || null;
  const pos = v => { const n = toNum(v); return n != null && n > 0 ? n : null; };
  const add = (d, key, st, act, s) => {
    const identity = canonicalActivityId(state, act?.id || st.activityId) || 'session:' + key;
    if (used.has(identity)) return;
    used.add(identity);
    const m = actualMetrics(st, act);
    out.push({ date: d, key, crawl: pos(m.longestCrawl), pull: pos(m.longestPull), target: plannedTarget(s), stage: s && s.stage && s.stage.ladder !== 'runwalk' ? { ladder: s.stage.ladder, n: s.stage.n } : null, manual: !act || st.metricsSrc?.longestCrawl === 'manual' || !!st.metricsManual?.longestCrawl });
  };
  planDays(applyAdjustments(weeks, state.adjustments || {})).filter(d => d.date <= date && d.date > from).forEach(d => d.sessions.filter(s => s.sport === 'swim' && !s.cancelled).forEach(s => {
    const st = (state.sessions || {})[s.id]; if (!st || !st.completed) return;
    add(d.date, s.id, st, st.activityId ? (state.activities || {})[st.activityId] : null, s);
  }));
  Object.entries(effectiveCustomBuckets(state) || {}).forEach(([d, l]) => { if (d <= date && d > from) (l || []).forEach(c => { if (c && c.sport === 'swim' && c.completed !== false) add(d, c.id, c, c.activityId ? (state.activities || {})[c.activityId] : null, null); }); });
  recordedActivities(state).filter(a => a.sport === 'swim' && !a.sessionId && !used.has(a.id) && a.date <= date && a.date > from).forEach(a => {
    const m = actualMetrics({}, a);
    out.push({ date: a.date, key: a.id, crawl: pos(m.longestCrawl), pull: pos(m.longestPull), target: null, stage: null, manual: false });
  });
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
/* Auftrag 17: Meter pro Minute (mit Pausen) aus erledigten Schwimmeinheiten der letzten 6 Wochen mit eingetragener oder gemessener
   Strecke und Dauer. Mindestens 2 Einheiten, sonst null (dann rechnet die App mit dem Modell). */
function swimRate(state, weeks, date) {
  let m = 0, min = 0, n = 0; const from = addDays(date, -42);
  const look = (st, act) => { const x = actualMetrics(st, act); const meters = toNum(x.meters) ?? (toNum(x.km) != null ? toNum(x.km) * 1000 : null), mi = toNum(x.min);
    if (meters && mi && meters >= 200 && mi >= 15 && meters / mi < 80) { m += meters; min += mi; n++; } };
  planDays(weeks).filter(d => d.date <= date && d.date > from).forEach(d => d.sessions.filter(s => s.sport === 'swim').forEach(s => {
    const st = (state.sessions || {})[s.id]; if (st && st.completed) look(st, st.activityId ? (state.activities || {})[st.activityId] : null);
  }));
  Object.entries(effectiveCustomBuckets(state) || {}).forEach(([d, l]) => { if (d <= date && d > from) (l || []).forEach(c => { if (c && c.sport === 'swim' && c.completed !== false) look(c, c.activityId ? (state.activities || {})[c.activityId] : null); }); });
  return n >= 2 ? Math.round(m / min * 10) / 10 : null;
}
/* Auftrag 20: eigenes Schwimm-Tempo ohne Pausen (s/100 m, von der Uhr oder eingetragen) aus erledigten Schwimmeinheiten der letzten 6 Wochen,
   Median, mindestens 2 Einheiten. Damit rechnet die App Kraul und Brust, solange es keine Schwimm-Schwelle (CSS) gibt. */
function swimPace100(state, weeks, date) {
  const vals = []; const from = addDays(date, -42);
  const sec = v => (typeof v === 'number' ? v : paceSec(v));
  const used = new Set();
  const look = (st, act) => { if (act && act.id) used.add(act.id); const p = sec(actualMetrics(st, act).pace100); if (p && p >= 70 && p <= 240) vals.push(p); };
  planDays(weeks).filter(d => d.date <= date && d.date > from).forEach(d => d.sessions.filter(s => s.sport === 'swim').forEach(s => {
    const st = (state.sessions || {})[s.id]; if (st && st.completed) look(st, st.activityId ? (state.activities || {})[st.activityId] : null);
  }));
  Object.entries(effectiveCustomBuckets(state) || {}).forEach(([d, l]) => { if (d <= date && d > from) (l || []).forEach(c => { if (c && c.sport === 'swim' && c.completed !== false) look(c, c.activityId ? (state.activities || {})[c.activityId] : null); }); });
  recordedActivities(state).filter(a => a.sport === 'swim' && !a.sessionId && !used.has(a.id) && a.date <= date && a.date > from).forEach(a => look(null, a));
  if (vals.length < 2) return null;
  vals.sort((a, b) => a - b); return Math.round(vals[Math.floor((vals.length - 1) / 2)]);
}
/* Auftrag 21: Tempo je Lage (s/100 m, ohne Pausen) aus den tatsächlich geschwommenen Werten der letzten 6 Wochen, Median, je Lage
   mindestens 2 Einheiten. Kraul: Pace je Lage von der Uhr, sonst „Ø Pace Kraul“, wenn die Einheit überwiegend Kraul war (ab 70 %).
   Brust: „Ø Pace Brust“ oder überwiegend Brust (bis 20 % Kraul). Gemischte Einheiten mit bekanntem Brust-Tempo: Kraul herausgerechnet
   (Gesamt-Pace = Anteil Kraul × Kraul-Pace + Anteil Brust × Brust-Pace). Vorher galt die gemischte Gesamt-Pace als Kraul-Tempo. */
function swimStrokePaces(state, weeks, date) {
  const crawl = [], breast = [], mixed = [], pull = []; const from = addDays(date, -42); const used = new Set();
  const sec = v => (typeof v === 'number' ? v : paceSec(v));
  const ok = p => p && p >= 60 && p <= 260;
  // Auftrag 47: Tempo mit Pull Buoy aus den Wiederholungen (von Hand oder Uhr), je Wiederholung auf Zone 2 umgerechnet, je Einheit ein Wert;
  // ohne Paddles, Flossen und abgebrochene Stücke, nie aus dem Plan
  const lookPull = (s, st, act) => {
    if (changedOf(st)) s = null; let e = null; try { e = evaluateIntervals(s, st, act, { swim: swimThr(state, date) }, 'swim'); } catch (x) { e = null; }
    let sum = 0, w = 0;
    (e ? e.lines : []).forEach(l => { const r = l.row, a = l.attrs; if (!r || !a || r.plan || r.aborted || a.stroke !== 'crawl' || a.drill === 'tech' || a.drill === 'kick' || !a.gear.includes('buoy') || a.gear.some(g => g === 'paddles' || g === 'fins' || g === 'board')) return;
      const len = toNum(r.m) || (l.target && l.target.m) || null; const p = sec(r.pace100) || (toNum(r.sec) && len ? toNum(r.sec) / (len / 100) : null);
      if (!len || len < 50 || !ok(p)) return; sum += (p - ((W.SWIM_PLUS[a.zone || 2] ?? 8) - 8)) * len; w += len; });
    if (w >= 100) pull.push(sum / w);
  };
  const look = (st, act, s = null) => {
    if (act && act.id) used.add(act.id);
    lookPull(s, st || {}, act);
    const m = actualMetrics(st || {}, act); const sw = (act && act.swim) || {};
    const share = toNum(m.crawlShare); const p = sec(m.pace100), b = sec(m.paceBreast);
    if (ok(sw.crawlPace100)) crawl.push(sw.crawlPace100); else if (ok(p) && (share == null || share >= 70 || toNum(m.crawlM) > 0)) crawl.push(p); /* Auftrag 56 (5): mit Kraul-Metern ist pace100 die Kraul-Pace des Kraul-Blocks */ else if (ok(p) && share != null && share > 20) mixed.push({ p, s: share / 100 });
    if (ok(b)) breast.push(b); else if (ok(p) && share != null && share <= 20) breast.push(p);
  };
  planDays(weeks).filter(d => d.date <= date && d.date > from).forEach(d => d.sessions.filter(s => s.sport === 'swim').forEach(s => {
    const st = (state.sessions || {})[s.id]; if (st && st.completed) look(st, st.activityId ? (state.activities || {})[st.activityId] : null, s);
  }));
  Object.entries(effectiveCustomBuckets(state) || {}).forEach(([d, l]) => { if (d <= date && d > from) (l || []).forEach(c => { if (c && c.sport === 'swim' && c.completed !== false) look(c, c.activityId ? (state.activities || {})[c.activityId] : null); }); });
  recordedActivities(state).filter(a => a.sport === 'swim' && !a.sessionId && !used.has(a.id) && a.date <= date && a.date > from).forEach(a => look(null, a));
  const med = v => { if (v.length < 2) return null; const x = [...v].sort((a, b) => a - b); return Math.round(x[Math.floor((x.length - 1) / 2)]); };
  const b = med(breast);
  if (b) mixed.forEach(x => { if (x.s >= 0.4) { const c = (x.p - (1 - x.s) * b) / x.s; if (ok(c)) crawl.push(Math.round(c)); } });
  return { crawl: med(crawl), breast: b, pull: med(pull), n: { crawl: crawl.length, breast: breast.length, pull: pull.length } };
}
/* Bestätigt = in mindestens 2 verschiedenen Einheiten geschafft (der zweitbeste Wert). Ein einzelner Wert ist ein Bestwert, keine neue Stufe. */
function confirmedOf(values) { const v = (values || []).filter(x => x != null && x > 0).sort((a, b) => b - a); return v.length >= 2 ? v[1] : 0; }
const swimCtxOf = state => { const sk = (state.profile || {}).skills || {}; return { gear: Array.isArray(sk.swimGear) ? [...sk.swimGear] : [], pool: sk.poolM === 50 ? 50 : 25 }; };
const swimStageOfM = m => { const s = W.swimLadderStart({ swimCrawl: 'some', swimCrawlM: m }); return s ? s.n : 6; };
/* Eigene Angabe als Ausgangswert: Fragebogen, Profil oder Satz im Coach. Alte Profilwerte ohne Herkunft gelten nur, solange keine
   eigenen Ergebnisse vorliegen (sie können aus einer früheren Uhr-Übernahme stammen). */
function trustedCrawlBase(state, known) {
  const sk = (state.profile || {}).skills || {}; const ev = sk.swimEvidence && sk.swimEvidence.crawl;
  const prof = toNum(sk.swimCrawlM);
  if (ev) return ev.manual ? prof : toNum(ev.baseline);
  return known.length ? null : prof;
}
/* Kraul-Stufe aus den Nachweisen (Auftrag 17): die nächste Stufe erst, wenn ihre Strecke in 2 verschiedenen Einheiten geschafft wurde
   (eingetragen oder gemessen, nie nach Zeit oder Plan). Zweimal hintereinander kürzer als geplant: eine Stufe leichter; danach
   braucht es wieder 2 Einheiten für die höhere Stufe. Ohne eingetragene Strecke: Stufe wiederholen. */
function swimStageVerdict(state, weeks, date, cur) {
  const all = swimProofs(state, weeks, date, 42);
  const known = all.filter(p => p.crawl != null);
  const fail = p => !!p.stage && p.target != null && p.crawl < p.target;
  let cut = 0, down = null;
  for (let i = 1; i < known.length; i++) if (fail(known[i]) && fail(known[i - 1])) { cut = i + 1; down = Math.max(0, known[i].stage.n - 1); }
  const conf = confirmedOf(known.slice(cut).map(p => p.crawl));
  const best = Math.max(0, ...known.map(p => p.crawl));
  if (down != null) {
    const n = conf ? Math.max(down, swimStageOfM(conf)) : down;
    return { n, conf, best, why: n > down ? `${conf} m Kraul am Stück in 2 Einheiten geschafft` : 'zweimal kürzer geschafft als geplant: eine Stufe leichter, das ist kein Rückschritt' };
  }
  // Technik-Stufe ohne Kraul-Strecke (Wassergewöhnung): weiter nach 2 erledigten Einheiten ohne „zu schwer“
  if (cur === 0 && !known.length) {
    const ok = all.filter(p => p.stage && p.stage.n === 0).length >= 2 && !planDays(weeks).some(d => d.date <= date && d.date > addDays(date, -21) && d.sessions.some(s => s.stage && s.stage.n === 0 && /zu schwer|abgebrochen/i.test(((state.sessions || {})[s.id] || {}).notes || '')));
    return { n: ok ? 1 : 0, conf, best, why: ok ? '2 Einheiten Wassergewöhnung geschafft' : 'Stufe wiederholen' };
  }
  const base = trustedCrawlBase(state, known);
  const m = Math.max(conf, base || 0);
  if (!m) return { n: cur, conf, best, why: best ? `${best} m Kraul am Stück eingetragen; für eine neue Stufe braucht es 2 Einheiten mit dieser Strecke` : 'keine Strecke Kraul am Stück eingetragen: Stufe wiederholen' };
  const n = Math.max(Math.min(cur, 1), swimStageOfM(m));
  const why = n > cur ? `${conf || m} m Kraul am Stück in 2 Einheiten geschafft` : n < cur ? `geschafft hast du ${m} m Kraul am Stück: Stufe passend dazu` : best > m ? `${best} m einmal geschafft; die nächste Stufe kommt nach der zweiten Einheit mit dieser Strecke` : `${m} m Kraul am Stück geschafft: Stufe bleibt`;
  return { n, conf, best, why };
}

/* Längste Strecke Kraul am Stück (Uhr oder Feld) der letzten 8 Wochen */
function longestCrawl(state, weeks, date) {
  let best = toNum(((state.profile || {}).skills || {}).swimCrawlM) || 0;
  planDays(weeks).filter(d => d.date <= date && d.date > addDays(date, -56)).forEach(d => d.sessions.filter(s => s.sport === 'swim').forEach(s => {
    const st = (state.sessions || {})[s.id]; if (!st || !st.completed) return;
    const act = st.activityId ? (state.activities || {})[st.activityId] : null;
    best = Math.max(best, toNum(actualMetrics(st, act).longestCrawl) || 0);
  }));
  Object.entries(effectiveCustomBuckets(state) || {}).forEach(([d, l]) => { if (d <= date && d > addDays(date, -56)) (l || []).forEach(c => { if (c && c.sport === 'swim' && c.completed !== false) best = Math.max(best, toNum((c.metrics || {}).longestCrawl) || 0); }); });
  return best;
}
function lastCrawlCheck(state, weeks, date) {
  const done = planDays(weeks).filter(d => d.date <= date && d.date > addDays(date, -21)).flatMap(d => d.sessions.filter(s => /Kraul-Check/.test(s.title || '') && sessDone(state, s)).map(s => ({ s, date: d.date }))).sort((a, b) => a.date.localeCompare(b.date)).pop();
  if (!done) return null;
  const st = state.sessions[done.s.id] || {}; const act = st.activityId ? (state.activities || {})[st.activityId] : null;
  const m = toNum(actualMetrics(st, act).longestCrawl);
  return m ? { m, date: done.date } : null;
}

/* Auftrag 17: tatsächlich erledigtes eigenes Training (ohne Teamsport) in Minuten je Kalenderwoche. Erledigt ohne Dauer zählt mit der
   geplanten Dauer (Schätzung: die Einheit wurde gemacht). Aufzeichnungen ohne Zuordnung zählen dazu, nichts doppelt. */
function ownDoneMinutes(state, weeks, mon, sun) {
  let min = 0, n = 0; const used = new Set();
  planDays(applyAdjustments(weeks, state.adjustments || {})).filter(d => d.date >= mon && d.date <= sun).forEach(d => d.sessions.forEach(x => {
    const st = (state.sessions || {})[x.id]; if (!st || !st.completed || x.sport === 'football' || x.sport === 'rest' || x.race) return;
    const act = st.activityId ? (state.activities || {})[st.activityId] : null; if (act) used.add(act.id);
    min += toNum(actualMetrics(st, act).min) ?? x.plannedMinutes ?? 0; n++;
  }));
  Object.entries(effectiveCustomBuckets(state) || {}).forEach(([d, l]) => { if (d >= mon && d <= sun) (l || []).forEach(c => {
    if (!c || c.sport === 'football' || c.completed === false) return;
    const act = c.activityId ? (state.activities || {})[c.activityId] : null; if (act) used.add(act.id);
    const m = toNum(actualMetrics(c, act).min); if (m) { min += m; n++; }
  }); });
  recordedActivities(state).filter(a => a.date >= mon && a.date <= sun && !a.sessionId && !used.has(a.id) && a.sport !== 'football' && toNum(a.min)).forEach(a => { min += toNum(a.min); n++; });
  return { min: Math.round(min), n };
}
/* Auftrag 41: was wirklich trainiert wurde (letzte 4 Wochen bis date): Minuten je Woche (eigenes Training, ohne Teamsport), längste Einheit
   je Sportart (Plan-Einheiten mit Werten bzw. wie geplant, eigene Einheiten, Aufzeichnungen der Uhr) und ob überhaupt etwas eingetragen ist.
   unknown: in den letzten 14 Tagen fast nichts eingetragen (weder erledigt noch „nicht gemacht“) und keine Aufzeichnung → nicht als
   „ausgefallen“ werten, sondern als unbekannt (der Plan bleibt, die App fragt nach). */
function actualTraining(state, baseWeeks, date) {
  const mon = weekRange(date)[0];
  const weeksMin = []; for (let k = 0; k < 4; k++) { const m = addDays(mon, -7 * k), s = addDays(m, 6); weeksMin.push(ownDoneMinutes(state, baseWeeks, m, s > date ? date : s).min); }
  const from = addDays(date, -27);
  // längste echte Einheit je Sportart: dieselbe Stelle wie beim Neu-Planen (recentLongest)
  const longest = { run: recentLongest(state, baseWeeks, addDays(date, 1), 'run', 28) || 0, bike: recentLongest(state, baseWeeks, addDays(date, 1), 'bike', 28) || 0, swim: recentLongest(state, baseWeeks, addDays(date, 1), 'swim', 28) || 0 };
  let planned14 = 0, entered14 = 0;
  planDays(applyAdjustments(baseWeeks, state.adjustments || {})).filter(d => d.date >= addDays(date, -13) && d.date < date).forEach(d => d.sessions.forEach(x => {
    if (!x || x.sport === 'rest' || x.cancelled || x.sport === 'football') return;
    const st = (state.sessions || {})[x.id]; planned14++; if (st && (st.completed || st.skipped)) entered14++;
  }));
  const acts14 = recordedActivities(state).filter(a => a.date >= addDays(date, -13) && a.date <= date && a.sport !== 'football').length;
  const unknown = acts14 === 0 && planned14 >= 3 && entered14 === 0;
  return { weeksMin, maxWeek: Math.max(...weeksMin), avgWeek: Math.round(weeksMin.reduce((a, b) => a + b, 0) / 4), longest, unknown, planned14, entered14 };
}
/* Bezug für die Steigerung: das meiste eigene Training einer der letzten 3 abgeschlossenen Wochen. Wochen mit mindestens 2 Krankheitstagen
   zählen nicht, dafür geht es eine Woche weiter zurück (höchstens 5 Wochen). null ohne Daten. */
function recentOwnMinutes(state, weeks, date) {
  const mon = addDays(date, -((new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7));
  const vals = []; let looked = 0;
  for (let k = 1; k <= 5 && looked < 3; k++) {
    const m = addDays(mon, -7 * k), s = addDays(m, 6);
    let sick = 0; for (let d = m; d <= s; d = addDays(d, 1)) if (illnessAt(state.illnessPeriods, d)) sick++;
    if (sick >= 2) continue;
    looked++;
    const r = ownDoneMinutes(state, weeks, m, s); if (r.n >= 2) vals.push(r.min);
  }
  return vals.length ? Math.max(...vals) : null;
}

/* Auftrag 17: längste wirklich erledigte Einheit einer Sportart (Minuten) in den letzten 4 Wochen; null ohne Daten */
function recentLongest(state, weeks, date, sport, days = 28) {
  let best = 0; const from = addDays(date, -days);
  planDays(applyAdjustments(weeks, state.adjustments || {})).filter(d => d.date < date && d.date >= from).forEach(d => d.sessions.forEach(x => {
    const st = (state.sessions || {})[x.id]; if (!st || !st.completed || x.sport !== sport || x.race) return;
    const m = toNum(actualMetrics(st, st.activityId ? (state.activities || {})[st.activityId] : null).min); if (m) best = Math.max(best, m);
  }));
  Object.entries(effectiveCustomBuckets(state) || {}).forEach(([d, l]) => { if (d < date && d >= from) (l || []).forEach(c => { if (c && c.sport === sport && c.completed !== false) { const m = toNum(actualMetrics(c, null).min); if (m) best = Math.max(best, m); } }); });
  recordedActivities(state).filter(a => a.sport === sport && !a.sessionId && a.date < date && a.date >= from).forEach(a => { if (toNum(a.min)) best = Math.max(best, toNum(a.min)); });
  return best || null;
}

/* ---------- Wöchentlich (Sonntag 18 Uhr) für die nächste Woche ---------- */
function weekRange(date) { const dow = new Date(date + 'T12:00:00Z').getUTCDay(); const mon = addDays(date, -((dow + 6) % 7)); return [mon, addDays(mon, 6)]; }
/** Auftrag 57: Zähl-Satz der Woche – geplant = geschafft + ausgelassen + offen (eine Stelle für Wochenrückblick und Kurzantwort) */
/* Auftrag 57 (6): Wochen-Zähler aus einer Stelle. Zählweise wie Auftrag 53 (Mitteilung „x von y geschafft“: ohne Ausgelassenes), dazu offen und
   ausgelassen mit der Gesamtzahl – geplant = geschafft + offen + ausgelassen steht damit im Satz (Prüfer: auftrag57.test.ts, Simulation). */
function weekCountText(S, o: { verb?: string } = {}) {
  const n = S.nPlanned - S.nSkipped; const open = Math.max(0, n - S.nDone); const verb = o.verb || 'geschafft';
  const extra = S.nExtra ? ` und ${S.nExtra} extra` : '';
  if (!S.nPlanned) return S.nExtra ? `Keine Einheit geplant, ${S.nExtra} extra.` : 'Keine Einheit geplant.';
  if (!n) return `Alle ${S.nSkipped} geplanten Einheiten ausgelassen${S.nExtra ? `, ${S.nExtra} extra` : ''}.`;
  return `${S.nDone} von ${n} Einheiten ${verb}${extra}${open ? `, ${open} offen` : ''}${S.nSkipped ? `, ${S.nSkipped} ausgelassen (${S.nPlanned} geplant)` : ''}.`;
}
function weekSummary(state, baseWeeks, date) {
  const weeks = applyAdjustments(baseWeeks, state.adjustments);
  const [mon, sun] = weekRange(date);
  const days = planDays(weeks).filter(d => d.date >= mon && d.date <= sun);
  let planned = 0, done = 0, nPlanned = 0, nDone = 0, nSkipped = 0; const missedKey = [];
  days.forEach(d => d.sessions.forEach(s => {
    if (s.sport === 'rest' || s.cancelled) return;
    const pl = plannedLoad(s); planned += pl; nPlanned++;
    const st = (state.sessions || {})[s.id];
    if (st && st.completed) { done += sessionLoad(s, st, thrOf(state)); nDone++; }
    else if (st && st.skipped) nSkipped++;
    else if (isKey(s) && d.date <= date && !(st && st.skipped)) missedKey.push(s.title);
  }));
  let extra = 0;
  const entries = dailyLoadEntries(state, weeks).filter(e => e.date >= mon && e.date <= sun);
  done = entries.filter(e => e.key.startsWith('session:')).reduce((sum, e) => sum + e.load, 0);
  extra = entries.filter(e => !e.key.startsWith('session:')).reduce((sum, e) => sum + e.load, 0);
  // Auftrag 43: Zahl der Extra-Einheiten (eigene Einträge und Aufzeichnungen ohne Plan-Einheit) für Wochenrückblick und Mitteilung
  const nExtra = entries.filter(e => !e.key.startsWith('session:')).length;
  const illness = state.illnessPeriods || [];
  const end = sun > date ? date : sun;
  const nDays = Math.round((+new Date(end + 'T12:00:00Z') - +new Date(mon + 'T12:00:00Z')) / 86400000) + 1;
  const hist = readinessHistory(state.trend, illness, end, Math.max(1, nDays), (state.settings || {}).readiness);
  const lv = hist.filter(h => h.level != null && h.level !== 3);
  const sick = days.some(d => illnessAt(illness, d.date));
  const lt = ownLoadSeries(state, weeks, date).at(-1);
  const sleeps = (state.trend || []).filter(p => p && p.date >= mon && p.date <= sun && num(p.sleepHours) != null).map(p => p.sleepHours);
  return {
    // Auftrag 53: nCount = Zähler für Texte („3 von 4 geschafft“) ohne Ausgelassenes, gleich wie C.plannedSessions (nPlanned bleibt für die Planung)
    mon, sun, planned, done: done + extra, doneInPlan: done, extra, nPlanned, nDone, nExtra, nSkipped, nCount: nPlanned - nSkipped,
    ratio: planned ? (done + extra) / planned : null,
    green: lv.filter(h => h.level === 0).length, yellow: lv.filter(h => h.level === 1).length, red: lv.filter(h => h.level === 2).length, withValues: lv.length,
    history: hist, sick, missedKey, loadRatio: lt && lt.ctl > 0 ? lt.atl / lt.ctl : null,
    sleepAvg: sleeps.length ? sleeps.reduce((a, b) => a + b, 0) / sleeps.length : null
  };
}
function weeklyAdjustments(state, baseWeeks, date, opts) {
  opts = opts || {};
  const res = [];
  const now = opts.now || Date.now();
  const existing = state.adjustments || {};
  const meta = opts.planMeta || {};
  const weeks = applyAdjustments(baseWeeks, existing);
  const next = weeks.find(w => w.startDate === addDays(weekRange(date)[1], 1)) || weeks.find(w => (w.days || []).some(d => d.date === addDays(date, 1)));
  if (!next) return { adjustments: res, summary: null };
  const S = weekSummary(state, baseWeeks, date);
  const illness = state.illnessPeriods || [];
  const pain = painFlag(state, weeks, date);
  let group = 'week-' + next.weekNumber;
  // Auftrag 41: Woche schon mit älterer Fassung geplant → nur noch die Anpassung an das echte Training nachholen (eigene Gruppe „-cap“)
  const prevSum = existing[group + '-summary'];
  const capOnly = !!prevSum && !prevSum.v41;
  if (prevSum && !capOnly) return { adjustments: res, summary: S };
  if (capOnly) { group = group + '-cap'; if (existing[group + '-summary']) return { adjustments: res, summary: S }; }
  const push = a => { if (existing[a.id] || res.some(x => x.id === a.id)) return; if (a.sessionId && isLocked(weeks, a.sessionId)) return; a.createdAt = now + res.length; a.date = date; a.group = group; res.push(a); };

  // Umfang
  let pct = 0, why, cause = '';
  const ratioTxt = S.ratio == null ? 'keine Planbelastung' : Math.round(S.ratio * 100) + ' % umgesetzt';
  if (S.sick || S.red >= 2 || (S.ratio != null && S.ratio < 0.7)) {
    pct = (S.sick || (S.ratio != null && S.ratio < 0.5)) ? -20 : -10;
    why = S.sick ? 'Du warst diese Woche krank' : S.red >= 2 ? `${S.red} rote Tage diese Woche` : ratioTxt; cause = S.sick ? 'sick' : S.red >= 2 ? 'red' : 'ratio';
  } else if (S.ratio != null && S.ratio >= 0.9) {
    pct = 0; why = 'Plan umgesetzt: eine Umfangssteigerung braucht einen geprüften Vorschlag anhand des Trainingsverlaufs';
  } else {
    why = S.ratio != null && S.ratio >= 0.7 ? `${ratioTxt}: Umfang bleibt gleich` : 'Zu wenig Daten für eine Änderung';
  }
  // Auftrag 18: Großteil der Woche ausgelassen (ohne Krankheit): die nächste Woche wiederholt diese Woche statt zu steigern
  if (!S.sick && S.red < 2 && S.ratio != null && S.ratio < 0.5 && !next.isRecoveryWeek) {
    const [mT, sT] = weekRange(date);
    const ownOf = (list) => list.filter(x => !['football', 'rest'].includes(x.sport) && !x.cancelled && !x.race && !x.fixed).reduce((acc, x) => acc + (x.plannedMinutes || 0), 0);
    const thisOwn = ownOf(planDays(weeks).filter(d => d.date >= mT && d.date <= sT).flatMap(d => d.sessions));
    const nextOwn = ownOf(planDays([next]).flatMap(d => d.sessions));
    if (thisOwn > 0 && nextOwn > 0) { pct = Math.max(-20, Math.min(0, Math.round((thisOwn / nextOwn - 1) * 100))); why = `${ratioTxt}: der Großteil der Woche fehlt, deshalb wiederholt die nächste Woche diese Woche (kein Steigern)`; }
  }
  if (pct > 0 && pain) { pct = 0; why = painLabel(pain) + ' über 2/10: diese Woche keine Steigerung'; }
  if (pct > 0 && (returnStageActive(illness, addDays(date, 1)))) { pct = 0; why = 'Nach Krankheit gilt der Stufenplan'; }
  if (next.isRecoveryWeek) { pct = 0; why = 'Erholungswoche aus dem Plan bleibt bestehen'; }
  if (next.entry && pct < 0 && S.sick) { pct = 0; why = 'Nach der Krankheit ist die nächste Woche schon als Wiedereinstieg geplant (weniger Umfang, nichts Hartes)'; }
  if (meta.pattern && !S.sick && pct !== 0) { pct = 0; why = 'Fester Wochenplan: der Umfang bleibt. Die Ampel kürzt einzelne Tage, der Coach schlägt bei Bedarf eine leichtere Woche vor'; }
  // Auftrag 17: Steigerung gedeckelt durch das echte Training: die nächste Woche höchstens +10 % auf das, was diese Woche erledigt wurde
  // (gilt auch beim festen Wochenplan; nur wenn die Woche eingetragen wurde, sonst fehlen nur Daten)
  {
    const [m0, s0] = weekRange(date); const od = ownDoneMinutes(state, baseWeeks, m0, s0 > date ? date : s0);
    const own = planDays([next]).flatMap(d => d.sessions).filter(s => !['football', 'rest'].includes(s.sport) && !s.cancelled && !s.race && !s.fixed).reduce((a, s) => a + (s.plannedMinutes || 0), 0);
    const tracked = S.nPlanned > 0 && S.nDone >= S.nPlanned * 0.6;
    if (!S.sick && !next.isRecoveryWeek && tracked && od.min > 0 && own > od.min * 1.1 + 15) {
      const capPct = Math.round((od.min * 1.1 / own - 1) * 100);
      if (capPct < pct) { pct = capPct; cause = 'cap10'; why = `Diese Woche ${Math.round(od.min / 6) / 10} h eigenes Training erledigt: nächste Woche höchstens etwa 10 % mehr`.replace('.', ','); }
    }
  }
  // Auftrag 41: Der Plan richtet sich nach dem echten Training der letzten 4 Wochen – auch mit festem Wochenplan und wenigen erledigten
  // Einheiten (vorher griff die Deckelung oben nur ab 60 % erledigt). Wochenumfang höchstens etwa 10 % (+20 min) über der stärksten der
  // letzten 4 Wochen, lange Einheiten höchstens etwa 10 min (Rad 15 min) über der längsten echten. Fast nichts eingetragen → unbekannt:
  // nicht kürzen (das wäre geraten), die App fragt nach. Wer wieder mehr trainiert, bekommt automatisch wieder mehr (Bezug wächst mit).
  if (capOnly) { pct = 0; why = ''; }
  const real = actualTraining(state, baseWeeks, date);
  let capLow = -20, capWhy = '';
  const capOk = !S.sick && !next.isRecoveryWeek && !returnStageActive(illness, addDays(date, 1));
  if (capOk && real.unknown) {
    const unk = `in den letzten 2 Wochen ist fast nichts eingetragen (${real.entered14} von ${real.planned14}): der Umfang bleibt, bis du einträgst, was du gemacht hast`;
    if (pct < 0 && S.red < 2) { pct = 0; why = unk.charAt(0).toUpperCase() + unk.slice(1); }
    else if (pct === 0) why = why ? `${why} (${unk})` : unk.charAt(0).toUpperCase() + unk.slice(1);
  } else if (capOk) {
    const own = planDays([next]).flatMap(d => d.sessions).filter(s => !['football', 'rest'].includes(s.sport) && !s.cancelled && !s.race && !s.fixed).reduce((a, s) => a + (s.plannedMinutes || 0), 0);
    const allow = Math.max(60, real.maxWeek * 1.1 + 20);
    if (own > allow) {
      const capPct = Math.max(-50, Math.round((allow / own - 1) * 100));
      if (capPct < pct) {
        pct = capPct; capLow = -50; cause = 'real';
        const h = (m) => String(Math.round(m / 6) / 10).replace('.', ',');
        why = capWhy = `In den letzten 4 Wochen hast du höchstens ${h(real.maxWeek)} h pro Woche trainiert (Schnitt ${h(real.avgWeek)} h${planDays([next]).some(d => d.sessions.some(s => s.sport === 'football' && !s.cancelled)) ? ', ohne Teamsport' : ''}). Viel mehr auf einmal wäre zu viel; sobald du mehr trainierst, steigt der Plan wieder`;
      }
    }
  }
  pct = Math.max(capLow, Math.min(10, pct));

  const nextSessions = planDays([next]).flatMap(d => d.sessions.map(s => Object.assign({}, s, { date: d.date })));
  const wRules = rulesOf(state.profile, parseFor(date));
  // Intervall-Leiter Rad (Sweet Spot)
  const doneSS = planDays(weeks).filter(d => d.date <= date).flatMap(d => d.sessions.filter(s => isSweetSpot(s) && sessDone(state, s)).map(s => ({ s, st: state.sessions[s.id], date: d.date })))
    .sort((a, b) => a.date.localeCompare(b.date));
  const last = doneSS[doneSS.length - 1];
  let ladderWhy = null;
  if (last && !capOnly) {
    const cur = ladderIndex(last.s.title);
    if (cur >= 0) {
      const lthrBike = (thrOf(state).lthrBike) || LTHR_DEFAULT.bike;
      const verdict = ladderVerdict(last.s, last.st, (state.activities || {})[last.st.activityId], { ...thrOf(state), swim: swimThr(state, date), lthrBike });
      const prev = doneSS[doneSS.length - 2];
      const prevVerdict = prev ? ladderVerdict(prev.s, prev.st, (state.activities || {})[prev.st.activityId], { ...thrOf(state), lthrBike }) : null;
      let target = cur;
      if (verdict.result === 'fail' && prevVerdict && prevVerdict.result === 'fail') { target = Math.max(0, cur - 1); ladderWhy = 'zweimal nicht geschafft: eine Stufe zurück (' + verdict.why + ')'; }
      else if (verdict.result === 'up') { target = Math.min(LADDER.length - 1, cur + 1); ladderWhy = target > cur ? 'letzte Einheit lief laut Messdaten gut (' + verdict.why + '): eine Stufe weiter' : 'höchste Stufe erreicht'; }
      else ladderWhy = verdict.why + ': Stufe wiederholen';
      const [a, b] = LADDER[target];
      nextSessions.filter(s => isSweetSpot(s) && !s.cancelled).forEach(s => {
        const curTitle = s.title;
        const newTitle = STEP_RE.test(curTitle) ? curTitle.replace(STEP_RE, `${a}×${b}`) : `${curTitle} ${a}×${b}`;
        if (newTitle === curTitle) return;
        push({ id: `${group}-ladder-${s.id}`, type: 'modify', sessionId: s.id,
          set: { title: newTitle, description: `Sweet Spot ${a}×${b} min. ${s.description || ''}`.trim() },
          what: `${curTitle} → ${newTitle}`, reason: 'Intervall-Leiter Rad: ' + ladderWhy });
      });
    }
  }

  // Auftrag 19: Leitern der Einheiten-Bibliothek: die nächste Stufe einer Form nur, wenn die letzte erledigt war und laut Messdaten bzw.
  // Anstrengung (RPE) passte. Nicht erledigt oder nicht ganz geschafft: Stufe wiederholen; zweimal nicht geschafft: eine Stufe leichter.
  // Auftrag 43: dieselbe Bewertung wie der Daten-Check (libStatus), dazu Rückstufung nach Pausen; gilt auch für Schwimmen.
  // Auftrag 57: Stand je Familie aus allen erledigten Einheiten (auch Extra), eine Regel für Wochenanpassung und Neuberechnung
  const stands = capOnly ? {} : familyStandsOf(state, weeks, date, { goal: mainGoalType(state, date), red: S.red >= 2 });
  {
    const ls = capOnly ? {} : libStatus(state, weeks, date);
    for (const [key, L] of Object.entries(ls) as [string, any][]) {
      const target = L.target, why = L.whyFull;
      nextSessions.filter(x => x.spec && x.spec.lib && x.spec.lib.key === key && x.spec.lib.stage > target && !x.cancelled && !x.locked).forEach(x => {
        // Auftrag 57: Familien mit Stand (alle erledigten Einheiten, auch Extra) stuft die Stand-Regel unten – eine Regel je Familie
        if (famOf(key) && stands[famOf(key)] && !/^swim/.test(famOf(key))) return;
        const b = libRebuild(x, key, target);
        if (!b) return;
        if (b.title === x.title && b.spec && b.spec.lib && b.spec.lib.stage === x.spec.lib.stage) return;
        push({ id: `${group}-lib-${x.id}`, type: 'modify', sessionId: x.id, set: { title: b.title, plannedMinutes: b.plannedMinutes, plannedKm: b.plannedKm ?? null, description: b.description, spec: b.spec },
          what: `${x.title} → ${b.title}`, reason: `${LIB[key].name}: ${why}` });
      });
    }
  }
  // Auftrag 57: Schlüsseleinheiten der nächsten Woche nach dem Stand ihrer Familie – steigern, wiederholen oder zurück (beide Richtungen)
  if (!capOnly) {
    const ids = new Set(nextSessions.map(x => x.id));
    for (const t of standPlan(weeks, stands, next.startDate, { until: next.endDate || addDays(next.startDate, 6) })) {
      const x = nextSessions.find(y => y.id === t.s.id); if (!x || !ids.has(x.id) || x.locked || sessDone(state, x)) continue;
      const L0 = x.spec.lib || {}; if (L0.key === t.key && L0.stage === t.stage && !!L0.compare === t.compare) continue;
      const b = libRebuild(x, t.key, t.stage, { longer: 10, mark: t, work: t.work });
      if (!b || b.title === x.title) continue;
      push({ id: `${group}-fam-${x.id}`, type: 'modify', sessionId: x.id, set: { title: b.title, plannedMinutes: b.plannedMinutes, plannedKm: b.plannedKm ?? null, description: b.description, spec: b.spec },
        what: `${x.title} → ${b.title}`, reason: `${FAM_NAME[t.fam]}: ${t.why}` });
    }
  }

  // Auftrag 22: Umfang erst nach den Stufen-Änderungen und auf die schon geänderte Einheit (vorher überschrieb „Umfang ±x %“,
  // aus der alten Fassung berechnet, die zurückgesetzte Stufe wieder)
  const volStep = () => { if (pct !== 0) {
    // Auftrag 47: Grund in Worten statt „Umfang -32 %“ – die Woche insgesamt sinkt weniger (Tests, Lernstufen, Teamsport bleiben), das widersprach sich
    const volWhy = pct > 0 ? 'Etwas länger, weil es zuletzt gut lief' : 'Kürzer, ' + (cause === 'sick' ? 'weil du krank warst' : cause === 'red' ? `weil ${S.red} Tage rot waren` : cause === 'ratio' ? 'weil diese Woche viel ausgefallen ist' : 'passend zu deinem Training der letzten Wochen');
    nextSessions.forEach(s0 => {
      const s = Object.assign({}, s0, ...res.filter(a => a.sessionId === s0.id && a.type === 'modify').map(a => a.set || {}));
      if (!['swim', 'bike', 'run'].includes(s.sport) || s.cancelled || isTestOrRace(s) || !s.plannedMinutes) return;
      if (s.stage || s.race || s.fixed) return;
      if (capOnly && (sessDone(state, s) || s.date < (opts.today || date))) return;
      const f = 1 + pct / 100;
      if (pct > 0 && !ruleOk(wRules, { ...s, plannedMinutes: round5(s.plannedMinutes * f) }, s.date, nextSessions.filter(x => x.date === s.date && x.id !== s.id && !x.cancelled))) return;
      // Titel-Änderung ohne Bauplan (Sweet-Spot-Leiter alter Pläne) bleibt: dann nur die Minuten
      // Auftrag 57 (Fehlerart S6): Schlüsseleinheiten mit Stand behalten ihren Hauptteil (W.rebuildScaled) – vorher machte „Etwas länger“ aus 1×20 min Sweet Spot 1×29 min
      const rb = res.some(a => a.sessionId === s0.id && a.type === 'modify' && a.set && !a.set.spec) ? null : W.rebuildScaled(s, f);
      push({ id: `${group}-vol-${s.id}`, type: 'modify', sessionId: s.id,
        set: rb || { plannedMinutes: round5(s.plannedMinutes * f), plannedKm: s.plannedKm ? r1(s.plannedKm * f) : s.plannedKm == null ? null : s.plannedKm },
        what: `${s.title}: ${s.plannedMinutes} → ${round5(s.plannedMinutes * f)} min`, reason: volWhy });
    });
  } };

  volStep();

  // Auftrag 41: lange Einheiten höchstens etwa 10 min (Rad 15 min) über der längsten echten der letzten 4 Wochen (Laufen, Rad, Schwimmen).
  // Ohne Einheit dieser Sportart in 4 Wochen: Neustart mit kurzer Dauer. Nur, wenn eingetragen wurde (sonst unbekannt, s. o.).
  const longWhy = [];
  if (capOk && !real.unknown) {
    const MARGIN = { run: 10, bike: 15, swim: 10 }, RESTART = { run: 30, bike: 45, swim: 35 }, LONG = { run: 'längster Lauf', bike: 'längste Radeinheit', swim: 'längste Schwimmeinheit' }, NONE = { run: 'kein Lauf', bike: 'keine Radeinheit', swim: 'keine Schwimmeinheit' };
    nextSessions.forEach(s0 => {
      const s = Object.assign({}, s0, ...res.filter(a => a.sessionId === s0.id && a.type === 'modify').map(a => a.set || {}));
      if (!MARGIN[s.sport] || s.cancelled || isTestOrRace(s) || s.stage || s.fixed || !s.plannedMinutes) return;
      if (sessDone(state, s) || (capOnly && s.date < (opts.today || date))) return;
      const lg = real.longest[s.sport]; const cap = lg > 0 ? round5(lg + MARGIN[s.sport]) : RESTART[s.sport];
      if (s.plannedMinutes <= cap + 2) return;
      const rb = W.rebuildScaled(s, cap / s.plannedMinutes);
      const nm = rb ? rb.plannedMinutes : cap;
      if (nm >= s.plannedMinutes) return;
      const txt = lg > 0 ? `${LONG[s.sport]} zuletzt ${Math.round(lg)} min` : `in den letzten 4 Wochen ${NONE[s.sport]}`;
      push({ id: `${group}-long-${s.id}`, type: 'modify', sessionId: s.id, set: rb || { plannedMinutes: cap, plannedKm: s.plannedKm ? r1(s.plannedKm * cap / s.plannedMinutes) : s.plannedKm ?? null },
        what: `${s.title}: ${s.plannedMinutes} → ${nm} min`, reason: `An dein Training angepasst: ${txt}, deshalb höchstens etwa ${cap} min` });
      if (!longWhy.includes(txt)) longWhy.push(txt);
    });
  }

  // Lernstufen (Kraul lernen, Lauf-Geh-Wechsel): eine Stufe weiter nur, wenn die letzte laut Daten geklappt hat (Auftrag 4 C1)
  const stageWhy: string[] = [];
  for (const ladder of capOnly ? [] : ['swim', 'swimBreast', 'runwalk']) {
    const done = planDays(weeks).filter(d => d.date <= date && d.date > addDays(date, -21)).flatMap(d => d.sessions.filter(s => s.stage && s.stage.ladder === ladder && sessDone(state, s)).map(s => ({ s, date: d.date })))
      .sort((a, b) => a.date.localeCompare(b.date));
    const last = done[done.length - 1]; if (!last) continue;
    const v = stageVerdict(last.s, state.sessions[last.s.id], (state.activities || {})[(state.sessions[last.s.id] || {}).activityId]);
    let target = ladder === 'runwalk' && v.ok ? last.s.stage.n + 1 : last.s.stage.n;
    // Auftrag 17: Kraul-Stufe nur aus Nachweisen (2 verschiedene Einheiten), zweimal nicht geschafft → eine Stufe leichter
    if (ladder === 'swim') { const sv = swimStageVerdict(state, weeks, date, last.s.stage.n); target = sv.n; v.ok = sv.n > last.s.stage.n; v.why = sv.why; }
    // Brust-Weg: Technik-Stufen nach 2 erledigten Einheiten, zu Kraul (25-m-Stücke) erst, wenn 25 m Kraul in 2 Einheiten geschafft sind
    if (ladder === 'swimBreast') {
      const cur = last.s.stage.n, same = done.filter(x => x.s.stage.n === cur && !/zu schwer|abgebrochen/i.test(((state.sessions || {})[x.s.id] || {}).notes || ''));
      const conf = confirmedOf(swimProofs(state, weeks, date, 42).map(p => p.crawl));
      if (cur < W.SWIM_BREAST_LADDER.length - 1) { v.ok = same.length >= 2; target = v.ok ? cur + 1 : cur; v.why = v.ok ? '2 Einheiten dieser Stufe geschafft' : 'Stufe wiederholen'; }
      else { v.ok = conf >= 25; target = v.ok ? cur + 1 : cur; v.why = v.ok ? `${conf} m Kraul am Stück in 2 Einheiten geschafft` : 'für Kraul-Stücke braucht es 2 Einheiten mit mindestens 25 m Kraul am Stück'; }
    }
    nextSessions.filter(s => s.stage && s.stage.ladder === ladder && !s.cancelled && s.stage.n !== target).forEach(s => {
      let built = stageSession(s, target, ladder === 'runwalk' ? null : swimCtxOf(state)); if (!built) return;
      // Auftrag 36: in der Erholungswoche bleibt die kürzere Dauer (vorher setzte „Stufe wiederholen“ wieder die volle Einheit ein, z. B.
      // 16 → 28 min, und die Erholungswoche lag über 78 % der Aufbauwoche – Daten-Check „Erholungswoche“)
      if (next.isRecoveryWeek && ladder !== 'runwalk' && s.plannedMinutes && built.plannedMinutes > s.plannedMinutes + 2) { const fit = W.rebuildScaled({ ...s, ...built }, s.plannedMinutes / built.plannedMinutes); if (fit && fit.plannedMinutes < built.plannedMinutes) built = { ...built, title: fit.title, plannedMinutes: fit.plannedMinutes, plannedKm: fit.plannedKm ?? null, description: fit.description, spec: fit.spec }; }
      push({ id: `${group}-stage-${s.id}`, type: 'modify', sessionId: s.id, set: built, what: `${s.title} → ${built.title}`, reason: (v.ok ? 'Letzte Stufe hat geklappt (' : 'Stufe wiederholen (') + v.why + ')' });
    });
    // Auftrag 34: ein Satz („Kraul-Stufe bleibt (100 m Kraul am Stück nachgewiesen)“) statt „Stufe bleibt: … nachgewiesen: Stufe bleibt“
    const stageName = ladder === 'runwalk' ? 'Lauf-Geh-Stufe' : ladder === 'swimBreast' ? 'Schwimm-Stufe' : 'Kraul-Stufe';
    // Auftrag 49: auch „Stufe wiederholen“ allein fällt weg (vorher „Schwimm-Stufe bleibt (Stufe wiederholen)“)
    const vWhy = String(v.why || '').replace(/(?:^|:\s*)Stufe (bleibt|wiederholen|passend dazu)$/i, '').trim();
    stageWhy.push(`${stageName} ${v.ok ? 'steigt' : target < last.s.stage.n ? 'passt sich an' : 'bleibt'}${vWhy ? ` (${vWhy})` : ''}`);
  }

  // Schwimmtest: ab 400 m Kraul am Stück wird aus dem Kraul-Check der CSS-Test (400 m + 200 m)
  const crawlBest = longestCrawl(state, weeks, date);
  if (!capOnly && crawlBest >= 400) nextSessions.filter(s => s.sport === 'swim' && /Kraul-Check/.test(s.title || '') && !s.cancelled).forEach(s => {
    // Auftrag 49: mit der gewählten Test-Art (400/200 m oder T30), wie alle übrigen Tests
    const b = W.build(W.testFor('swim', (s.spec && s.spec.ctx) || {}, ((state.profile || {}) as any).testVariants));
    push({ id: `${group}-css-${s.id}`, type: 'modify', sessionId: s.id, set: { title: b.title, plannedMinutes: b.plannedMinutes, plannedKm: b.plannedKm ?? null, description: b.description, spec: b.spec, hard: true },
      what: `${s.title} → ${b.title}`, reason: `Du schaffst ${crawlBest} m Kraul am Stück: jetzt der Test für deine Schwimm-Schwelle (CSS)` });
  });

  // Auftrag 57: Regeln für die Laufwoche auch nach Stand und Umfang dieser Woche – dieselben Reparaturen wie im Plan, auf die schon
  // geänderte Woche: Schwelle höchstens etwa 10 % (capThrShare; vorher blieben 30 min Schwelle, wenn die Woche auf 208 min sank, Prüfer
  // thrShare) und langer Lauf höchstens 40 % (repairLongShare; vorher wurde nach „Kürzer“ wieder Zeit frei, der Anteil blieb, Prüfer longShare)
  if (!capOnly) {
    const cur = applyAdjustments(baseWeeks, { ...existing, ...Object.fromEntries(res.map(a => [a.id, a])) });
    const i = cur.findIndex(w => w.weekNumber === next.weekNumber);
    if (i >= 0) {
      // Vorwoche (für „wie in der Woche davor“), nächste Woche und die danach (Stufen ohne Sprung, smoothSteps)
      const two = JSON.parse(JSON.stringify(cur.slice(Math.max(0, i - 1), i + 2))); const nw = two.find(w => w.weekNumber === next.weekNumber);
      const thrIds = new Set(capThrShare(two, next.startDate).map(c => c.id));
      const prof = state.profile || {};
      const fixed = new Set(planDays(cur.slice(i, i + 2)).flatMap(d => d.sessions).filter(x => x.locked || sessDone(state, x)).map(x => x.id));
      repairLongShare([nw], prof, { from: next.startDate, dayCap: d => dayCapOn(prof, d), keep: x => fixed.has(x.id) || !!x.pinned } as any);
      const stepIds = new Set(smoothSteps(two, next.startDate).map(c => c.id));
      const now2 = planDays(two.filter(w => w.weekNumber >= next.weekNumber)).flatMap(d => d.sessions);
      for (const x of planDays(cur.slice(i, i + 2)).flatMap(d => d.sessions)) {
        const s = now2.find(y => y.id === x.id);
        if (!s || fixed.has(x.id) || (s.title === x.title && s.plannedMinutes === x.plannedMinutes)) continue;
        const set = { title: s.title, plannedMinutes: s.plannedMinutes, plannedKm: s.plannedKm ?? null, description: s.description, spec: s.spec };
        // in die schon vorhandenen Änderungen dieser Einheit (Stand, Umfang) einrechnen: bei gleichem Zeitpunkt zählt sonst die Reihenfolge der Kennung
        const mine = res.filter(a => a.sessionId === x.id && a.type === 'modify');
        if (mine.length) mine.forEach(a => { a.set = { ...(a.set || {}), ...set }; a.what = /-vol-|-long-/.test(a.id) ? String(a.what || '').replace(/→ \d+ min$/, `→ ${s.plannedMinutes} min`) : String(a.what || '').replace(/→ .*$/, '→ ' + s.title); });
        else push({ id: `${group}-${thrIds.has(x.id) ? 'thr' : stepIds.has(x.id) ? 'step' : 'share'}-${x.id}`, type: 'modify', sessionId: x.id, set, what: s.title === x.title ? `${x.title}: ${x.plannedMinutes} → ${s.plannedMinutes} min` : `${x.title} → ${s.title}`,
          reason: WEEK_RULE_WHY[thrIds.has(x.id) ? 'thr' : stepIds.has(x.id) ? 'step' : 'share'] });
      }
    }
  }

  // Schutzregeln für die nächste Woche
  nextSessions.forEach(s => {
    if (!capOnly && s.sport === 'run' && isIntervals(s) && (!meta.runIntervalsAllowed || pain)) {
      push({ id: 'guard-' + s.id, type: 'modify', sessionId: s.id,
        set: { title: 'Zone 2 statt: ' + s.title, zone: 'Zone 2', description: 'Lauf-Intervalle sind ' + (pain ? 'wegen ' + painLabel(pain) + ' über 2/10 ' : '') + 'gerade nicht freigegeben. Locker in Zone 2 laufen.' },
        what: `${s.title} → lockerer Lauf in Zone 2`, reason: pain ? painLabel(pain) + ' über 2/10 in deinen Notizen' : 'Lauf-Intervalle hat der Coach noch nicht freigegeben' });
    }
  });

  // Auftrag 47: Prozent und Stunden aus derselben Rechnung wie der Plan: alle Einheiten der Woche vorher und nachher (Tests, Lernstufen und
  // Teamsport werden nicht gekürzt, deshalb war „32 % weniger“ in Stunden oft viel weniger)
  const totOf = w => planDays([w || next]).flatMap(d => d.sessions).filter(s => s.sport !== 'rest' && !s.cancelled).reduce((a, s) => a + (s.plannedMinutes || 0), 0);
  const totB = totOf(next), totA = totOf(applyAdjustments(baseWeeks, { ...existing, ...Object.fromEntries(res.map(a => [a.id, a])) }).find(w => w.weekNumber === next.weekNumber));
  const realPct = totB ? Math.round((totA / totB - 1) * 100) : 0;
  const hh = (b, a) => { const f = m => String(m >= 600 ? Math.round(m / 30) / 2 : Math.round(m / 6) / 10).replace('.', ','); return `${f(a)} statt ${f(b)}`; };
  if (next.isRecoveryWeek && pct === 0) cause = 'recovery'; else if (pct === 0) cause = '';
  // Auftrag 34: klare Sätze statt „Woche 9: Umfang 0 %: Erholungswoche …“ und „Lernstufen: Stufe bleibt: … nachgewiesen: Stufe bleibt“
  const volTxt = next.isRecoveryWeek && pct === 0 ? `Woche ${next.weekNumber} ist eine Erholungswoche mit weniger Umfang, wie geplant`
    : pct === 0 ? `Woche ${next.weekNumber}: Umfang bleibt gleich` : `Woche ${next.weekNumber}: ${realPct ? `${Math.abs(realPct)} % ${realPct > 0 ? 'mehr' : 'weniger'} Umfang (ca. ${hh(totB, totA)} h)` : 'fast gleicher Umfang'}`;
  const whyTxt = next.isRecoveryWeek && pct === 0 ? '' : String(why || '').replace(/^Diese Woche ([\d,]+) h eigenes Training erledigt: nächste Woche höchstens etwa 10 % mehr$/, 'Du hast diese Woche $1 h trainiert, mehr als etwa 10 % darüber wäre zu viel auf einmal');
  const sentence = (t: string) => t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
  push({ id: group + '-summary', type: 'note',
    what: volTxt, reason: [whyTxt ? 'Grund: ' + whyTxt : '', longWhy.length ? 'Lange Einheiten nach deinem Training: ' + longWhy.join(', ') + ' – höchstens etwa 10 min mehr' : '', ladderWhy ? 'Rad: ' + ladderWhy : '', ...stageWhy.map(sentence)].filter(Boolean).join('. '),
    stats: { ratio: S.ratio, red: S.red, green: S.green, withValues: S.withValues, sick: S.sick, loadRatio: S.loadRatio, pct, cause, before: totB, after: totA }, parts: { long: longWhy.length ? 'Lange Einheiten nach deinem Training: ' + longWhy.join(', ') + ' – höchstens etwa 10 min mehr' : '', ladder: ladderWhy ? 'Rad: ' + ladderWhy : '', stage: stageWhy.map(sentence) }, v41: true, ...(capOnly && !res.some(x => x.type !== 'note') ? { retired: true } : {}) });
  // Auftrag 41: nur Anpassungen mit sichtbarem Unterschied (z. B. „42 → 40 min“, das die Bausteine wieder auf 42 min bringen)
  return { adjustments: realAdjustments(baseWeeks, existing, res), summary: S };
}

/* ================= Phase 5: Hilfen für Mitteilungen ================= */
/* Uhrzeit einer Einheit: von Hand eingetragen (Session-Zustand) > Feld im Plan > erste Uhrzeit im Text. */
function sessionTime(s, st) {
  const cand = [st && st.time, s && (s.time || s.startTime)];
  for (const c of cand) if (c && /^\d{1,2}:\d{2}$/.test(c)) return c.padStart(5, '0');
  // Uhrzeit wie "17:30" oder "6.15 Uhr", aber keine Pace wie "5:39/km" oder "2:05 min"
  // Auftrag 46: auch kein Pace-Bereich („7:21–7:55/km“ galt als 07:21 Uhr → fast täglich „bereitlegen“ um 21 Uhr und Uhrzeiten im Morgen-Text)
  const txt = (((s && s.title) || '') + ' ' + ((s && s.description) || '')).replace(/\d{1,3}[:.]\d{2}(?:\s*(?:[–—-]|bis)\s*\d{1,3}[:.]\d{2})?\s*(?:\/\s*(?:km|100)|min\b|km\b|m\b|s\b|h\b)/gi, ' ');
  const m = /\b([01]?\d|2[0-3])[:.]([0-5]\d)(?![\d.,:]|\s*(?:\/|min|km|m\b|s\b))/i.exec(txt);
  return m ? m[1].padStart(2, '0') + ':' + m[2] : null;
}
function isEarly(s, st) {
  const t = sessionTime(s, st);
  if (t) return t < '08:00';
  return /vor der schule|früh|morgens/i.test(((s && s.title) || '') + ' ' + ((s && s.description) || ''));
}
const DEFAULT_ZONES = [{ zone: 1, low: 0, high: 81 }, { zone: 2, low: 81, high: 89 }, { zone: 3, low: 90, high: 93 }, { zone: 4, low: 94, high: 102 }, { zone: 5, low: 102, high: 999 }];
function zoneBpm(s, settings, zonePercents) {
  if (!s || (s.sport !== 'run' && s.sport !== 'bike') || !s.zone) return null;
  const nums = [...String(s.zone).matchAll(/\d/g)].map(m => +m[0]);
  const zones = (zonePercents && zonePercents.length ? zonePercents : DEFAULT_ZONES);
  const lthr = s.sport === 'bike' ? ((settings && settings.lthrBike) || LTHR_DEFAULT.bike) : ((settings && settings.lthrRun) || LTHR_DEFAULT.run);
  const hit = nums.map(n => zones.find(z => z.zone === n)).filter(Boolean);
  if (!hit.length) return null;
  const lo = Math.min(...hit.map(z => Math.round(lthr * z.low / 100)));
  const hi = Math.max(...hit.map(z => z.high >= 999 ? Math.round(lthr * z.low / 100) + 30 : Math.round(lthr * z.high / 100)));
  return lo > 0 ? `${lo}-${hi} bpm` : `unter ${hi} bpm`;
}
/* Untergrenze des Kalorienziels wie in der App (Mifflin-St Jeor × Alltagsfaktor + Training). */
const MET = s => {
  const intense = /sweet|schwelle|intervall|zone 4|zone 5/i.test((s.zone || '') + ' ' + (s.title || ''));
  return ({ run: intense ? 11 : 9, bike: intense ? 9.5 : 7, swim: 6, strength: 4, football: 7.5 })[s.sport] || 0;
};
function nutritionKcalLow(state, weeks, date, profile) {
  // Ohne Angaben: allgemeine Erwachsenen-Werte (das Profil liefert die echten)
  const p = Object.assign({ age: 30, heightCm: 175, weightKg: 70, pal: 1.4 }, profile || {});
  const ws = Object.entries(state.nutrition || {}).filter(([d, v]) => v && v.weight != null && d <= date).sort((a, b) => a[0].localeCompare(b[0])).slice(-7).map(x => x[1].weight);
  const w = ws.length ? ws.reduce((a, b) => a + b, 0) / ws.length : p.weightKg;
  const daily = (10 * w + 6.25 * p.heightCm - 5 * p.age + 5) * p.pal;
  let act = 0;
  const day = planDays(weeks).find(d => d.date === date);
  if (day) day.sessions.forEach(s => {
    if (s.sport === 'rest' || s.cancelled) return;
    const st = (state.sessions || {})[s.id] || {};
    if (st.skipped || illnessAt(state.illnessPeriods, date)) return;
    const min = st.completed && st.metrics && toNum(st.metrics.min) != null ? toNum(st.metrics.min) : defaultMinutes(s);
    act += (MET(s) - 1) * w * min / 60;
  });
  ((effectiveCustomBuckets(state) || {})[date] || []).forEach(x => { const min = toNum((x.metrics || {}).min) != null ? toNum(x.metrics.min) : (x.plannedMinutes || defaultMinutes(x)); act += (MET(x) - 1) * w * min / 60; });
  return Math.round((daily + act) / 50) * 50;
}
/* Bestwerte: Schwimm-Pace /100 m, Züge pro Bahn, Lauf-Effizienz (m pro Herzschlag). */
function paceSec(v) { const m = /^(\d+)[:.,](\d{1,2})$/.exec(String(v == null ? '' : v).trim()); return m ? +m[1] * 60 + +m[2] : null; }
function perfEntries(state, weeks) {
  const out = [];
  const addE = (date, sport, m, id) => {
    if (!m) return;
    const min = toNum(m.min), km = toNum(m.km), hr = toNum(m.hr), meters = toNum(m.meters);
    if (sport === 'swim') {
      let p100 = paceSec(m.pace100); if (p100 == null && meters && min) p100 = min * 60 / (meters / 100);
      out.push({ id, date, sport, pace100: p100, spl: toNum(m.spl) });
    } else if (sport === 'run') {
      let pace = paceSec(m.pace); if (pace == null && km && min) pace = min * 60 / km;
      out.push({ id, date, sport, eff: pace && hr ? (60000 / pace) / hr : null });
    }
  };
  // Auftrag 43: Werte auch aus der verknüpften Aufzeichnung (actualMetrics) und aus Aufzeichnungen ohne Eintrag (Extra-Einheiten zählen überall mit)
  const used = new Set();
  const actOf = st => { const aid = canonicalActivityId(state, st && st.activityId); if (aid) used.add(aid); return aid ? (state.activities || {})[aid] || null : null; };
  planDays(weeks).forEach(d => d.sessions.forEach(s => { const st = (state.sessions || {})[s.id]; if (st && st.completed) addE(d.date, actualSport(s, st), actualMetrics(st, actOf(st)), s.id); }));
  Object.entries(effectiveCustomBuckets(state) || {}).forEach(([d, l]) => (l || []).forEach(w => { if (w && w.completed !== false) addE(d, w.sport, actualMetrics(w, actOf(w)), w.id); }));
  recordedActivities(state).forEach(a => { if (a && !used.has(a.id) && !(a.sessionId && (state.sessions || {})[a.sessionId] && state.sessions[a.sessionId].completed)) addE(a.date, a.sport, actualMetrics({}, a), a.id); });
  return out;
}
function bests(entries) {
  const b: any = {};
  const better = (k, v, lower) => v != null && isFinite(v) && v > 0 && (b[k] == null || (lower ? v < b[k].v : v > b[k].v));
  entries.forEach(e => {
    if (better('swimPace', e.pace100, true)) b.swimPace = { v: e.pace100, id: e.id, date: e.date };
    if (better('spl', e.spl, true)) b.spl = { v: e.spl, id: e.id, date: e.date };
    if (better('runEff', e.eff, false)) b.runEff = { v: e.eff, id: e.id, date: e.date };
  });
  return b;
}

/* Auftrag 21: kurze, stabile Kennung aus einem Text (FNV-1a), z. B. für Meldungs-Ids je Anlass */
function hashOf(text) { let h = 2166136261; const t = String(text); for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); return (h >>> 0).toString(36); }

/* Auftrag 53: EINE Stelle für „was steht an einem Tag an“. Vorher filterten Heute-Tab, Mitteilungen, Coach, Chat und Wetter nur
   s.cancelled – eine vom Nutzer ausgelassene Einheit erschien dort weiter als „Heute: …“. day = ein Tag aus planDays(applyAdjustments(…)),
   verschobene Einheiten stehen dort schon am neuen Tag. */
function liveSessions(day) { return day && day.sessions ? day.sessions.filter(s => s && s.sport !== 'rest' && !s.cancelled && !s.removed) : []; }
function isSkippedSession(state, s) { const st = ((state && state.sessions) || {})[s.id]; return !!(st && st.skipped && !st.completed); }
/** geplant und nicht ausgelassen (erledigte bleiben drin: Heute zeigt sie mit Haken) */
function plannedSessions(state, day) { return liveSessions(day).filter(s => !isSkippedSession(state, s)); }
/** noch offen: geplant, nicht ausgelassen, nicht erledigt */
function openSessions(state, day) { return plannedSessions(state, day).filter(s => !sessDone(state, s)); }
/** ausgelassen (für die kleine Zeile „Ausgelassen: … · Rückgängig“) */
function skippedSessions(state, day) { return liveSessions(day).filter(s => isSkippedSession(state, s)); }
function planDayOf(weeks, date) { return planDays(weeks).find(d => d.date === date) || null; }

export {
  liveSessions, isSkippedSession, plannedSessions, openSessions, skippedSessions, planDayOf,
  ruleOk, hashOf,
  sessionTime, isEarly, zoneBpm, nutritionKcalLow, perfEntries, bests,
  addDays, illnessAt, hasRecovery, readinessInputs, readinessSnapshot, readinessFor, readinessHistory, readinessLine, levelOfScore, READY_WORDS, READY_GREEN, READY_YELLOW, baselineOf, BASE_DAYS, MIN_DAYS,
  isGame, isIntervals, isLong, isKey, isHard, isTestOrRace, sessionLoad, plannedLoad, applyAdjustments, activeAdjustments, noopAdjustmentIds, realAdjustments, lateAdjustmentIds, isOwnAdjustment, lateAdjustment, netChange, flatStatt, adjustmentCleanup, planDays, titleIssue as sessionTitleIssue, titleWithoutNumbers,
  recordedActivities, dailyLoadEntries, dailyLoads, ownLoadSeries, loadBaseline, groinFlag, groinComplaint, painFlag, painInfo, thrOf, ladderIndex, LADDER, dailyAdjustments, weeklyAdjustments, weekSummary, weekRange, returnStageActive, trainingGap, pauseFactor, returnAfterPause,
  isLocked, stageVerdict, stageSession, ladderVerdict as ladderVerdictOf, libStatus, weekCountText, familyStandsOf, keyCheckOf, famKeyOf, standPlan, applyStands, capThrShare, smoothSteps, WEEK_RULE_WHY, libRebuild, canonicalActivityId, swimProofs, confirmedOf, swimStageVerdict, swimRate, swimPace100, swimStrokePaces, ownDoneMinutes, recentOwnMinutes, recentLongest, actualTraining
};
