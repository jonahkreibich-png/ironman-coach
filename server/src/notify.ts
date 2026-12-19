/* Phase 5: Push-Mitteilungen. Zeiten in der Zeitzone des Nutzers, Ruhezeit 22:30-6:00.
   Auftrag 43: höchstens 3 pro Tag (Warnungen zu Gesundheit ausgenommen), wichtigste zuerst; keine gleiche Botschaft an Folgetagen;
   zeitgebundene Erinnerungen nur mit bekannter Trainingszeit (eingetragen, vor der Schule oder aus den Aufzeichnungen gelernt).
   Läuft alle 5 Minuten. Geplante Mitteilungen werden fällig, wenn ihre Uhrzeit seit dem letzten Lauf erreicht wurde. */
import * as C from '../../shared/core';
import { localParts } from '../../shared/tz';
import { sleepNeed } from '../../shared/profile';
import { isTestS } from '../../shared/trainingrules';
import { raceModeGoal, daysUntil, briefing } from '../../shared/race';
import { normText } from '../../shared/repeatcheck';
import { slotContradicted, statedSlot } from '../../shared/traintime';
import { shortTitle as tidyTitle } from '../../shared/texttidy';
import { joinDe } from '../../shared/coach/texts';
import { testEveText } from '../../shared/testguide';
import { type Env, berlinParts, addDaysStr, getMeta, setMeta } from './store';
import { loadState } from './coach';
import { weekReport, monthReport } from '../../shared/coach/weekly';
import { sendPush } from './webpush';
import { mmss as mmssI } from '../../shared/i18n'; // Auftrag 54: eine Stelle für Minuten:Sekunden (vorher „1:60“)


export const DEFAULT_PREFS = {
  types: { morning: true, preSession: true, eveEarly: true, evening: true, warnings: true, adductors: true, food: true, weekly: true, achievements: true, testEve: true, race: true },
  times: { morningSchool: '06:45', morningWeekend: '09:00', eveEarly: '21:00', evening: '20:30', adductors: '19:00', food: '18:00', weekly: '18:00', testEve: '19:00', race: '18:00' },
  // Auftrag 43: höchstens 3 pro Tag (vorher 4); hideContent: Gesundheitswerte nicht auf dem Sperrbildschirm
  quietStart: '22:30', quietEnd: '06:00', preSessionMinutes: 60, holidays: false, maxPerDay: 3, hideContent: false,
  // Auftrag 31: zweite Ruhezeit an Schultagen (Mo–Fr, nicht in den Ferien), wahlweise
  schoolQuiet: false, schoolStart: '07:45', schoolEnd: '13:15'
};
export function prefsOf(settings) {
  const p = (settings && settings.notify) || {};
  return {
    ...DEFAULT_PREFS, ...p,
    types: { ...DEFAULT_PREFS.types, ...(p.types || {}) },
    times: { ...DEFAULT_PREFS.times, ...(p.times || {}) }
  };
}
const toMin = hhmm => { const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm || ''); return m ? +m[1] * 60 + +m[2] : null; };
const inWindow = (from, to, min) => { const a = toMin(from), b = toMin(to); if (a == null || b == null || a === b) return false; return a > b ? (min >= a || min < b) : (min >= a && min < b); };
/* Ruhezeit: nachts (quietStart–quietEnd) und, wenn gewählt, in der Schule (Mo–Fr außer Ferien). dow: 0 = Sonntag */
export function inQuiet(prefs, min, dow?: number) {
  if (inWindow(prefs.quietStart, prefs.quietEnd, min)) return true;
  if (prefs.schoolQuiet && dow != null && dow >= 1 && dow <= 5 && !prefs.holidays && inWindow(prefs.schoolStart, prefs.schoolEnd, min)) return true;
  return false;
}
/* Auftrag 43: Gesundheits-Warnungen (Temperatur, rote Ampel) zählen nicht zum Tageslimit; „Plan angepasst“ schon */
export const isExemptKey = (key: string) => /^warn-(temp|red)-/.test(String(key || ''));
/* Auftrag 43: Ab wann zurückschauen? Nach kurzer echter Zeit (≤ 40 min) zählt die Uhrzeit des letzten Laufs, auch wenn die Ortszeit
   springt: Zeitumstellung im Frühjahr (2 → 3 Uhr) und Reisen nach Osten lassen dann nichts aus (übersprungene, noch gültige Mitteilungen
   kommen nach), Herbst und Reisen nach Westen schicken nichts doppelt (das Protokoll kennt jede Mitteilung des Tages schon).
   Nach längerer Pause nur 35 min zurück, damit keine alten Mitteilungen nachkommen. */
export function prevMinFor(tick: any, b: any, nowMs: number): number {
  const min = b.hour * 60 + b.minute;
  const fresh = tick && tick.at && nowMs - tick.at >= 0 && nowMs - tick.at <= 40 * 60000;
  if (tick && tick.date === b.date && fresh) return Math.min(tick.min, min);
  if (tick && tick.date && tick.date < b.date && fresh) return -1;   // Mitternacht (oder Reise über Mitternacht nach Osten)
  return Math.max(tick && tick.date === b.date ? tick.min : -1, min - 35);
}
const LEVEL = ['🟢', '🟡', '🔴'];
const LEVEL_TXT = ['Intervalle möglich', 'heute nur locker', 'heute Ruhe'];

/* ---------- Datenbank ---------- */
async function subscriptions(env: Env, uid: number) {
  const rows = await env.DB.prepare('SELECT id, device_id, endpoint, p256dh, auth FROM push_subs WHERE user_id = ?').bind(uid).all();
  return rows.results || [];
}
async function sentToday(env: Env, uid: number, day: string) {
  const rows = await env.DB.prepare('SELECT key, type, skipped FROM push_log WHERE user_id = ? AND day = ?').bind(uid, day).all();
  return rows.results || [];
}
async function logSent(env: Env, uid: number, day: string, key: string, type: string, delivered: number, mid?: string) {
  await env.DB.prepare('INSERT OR IGNORE INTO push_log (user_id, key, day, type, sent_at, delivered, mid) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(uid, key, day, type, Date.now(), delivered, mid || null).run();
}
/* Auftrag 33: Eine geplante Mitteilung wird VOR dem Versand im Protokoll eingetragen. Nur wer den Eintrag anlegen konnte, verschickt sie –
   so geht jede Mitteilung genau einmal raus, auch wenn zwei Läufe gleichzeitig arbeiten (vorher: erst senden, dann eintragen). */
async function claim(env: Env, uid: number, day: string, key: string, type: string, mid: string, skipped: string | null = null): Promise<boolean> {
  const r: any = await env.DB.prepare('INSERT OR IGNORE INTO push_log (user_id, key, day, type, sent_at, delivered, mid, skipped) VALUES (?, ?, ?, ?, ?, NULL, ?, ?)').bind(uid, key, day, type, Date.now(), mid, skipped).run();
  return !!(r && r.meta && r.meta.changes === 1);
}
export async function queueWarning(env: Env, uid: number, key: string, msg: any) {
  // Auftrag 46: schon verschickt → nicht noch einmal einreihen (kam sonst nach der Ruhezeit am nächsten Morgen ein zweites Mal)
  if (await env.DB.prepare('SELECT 1 AS x FROM push_log WHERE user_id = ? AND key = ?').bind(uid, key).first()) return;
  await env.DB.prepare('INSERT OR IGNORE INTO push_queue (user_id, key, type, payload, created_at) VALUES (?, ?, ?, ?, ?)').bind(uid, key, 'warnings', JSON.stringify(msg), Date.now()).run();
}

/* ---------- Verschicken an alle Geräte ---------- */
/* Austauschbar für Tests (kein echter Versand) */
type PushFn = (sub: any, msg: any) => Promise<{ ok?: boolean; gone?: boolean; status?: number; reason?: string }>;
let pushOverride: PushFn | null = null;
export function setPushOverride(fn: PushFn | null) { pushOverride = fn; }
export interface PushResult { deviceId: string; ok: boolean; status: number | null; reason: string; gone: boolean }
export interface DeliverMeta { mid?: string; day?: string; type?: string; urgency?: 'very-low' | 'low' | 'normal' | 'high'; ttl?: number }
const DAY_MS = 86400000;
/** so lange nicht gesehen und durch eine neuere Kennung mit demselben Gerätenamen ersetzt → bekommt nichts mehr */
export const REPLACED_DAYS = 7;
const tail = (endpoint: string) => String(endpoint || '').slice(-24);
const rid = () => { const b = crypto.getRandomValues(new Uint8Array(18)); let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
export const newMid = (prefix: string) => prefix + '-' + Date.now().toString(36) + '-' + rid().slice(0, 6);
async function markGone(env: Env, uid: number, deviceId: string, status: number | null, reason: string | null, endpoint: string) {
  await env.DB.prepare('INSERT OR REPLACE INTO push_gone (user_id, device_id, at, status, reason, end_tail) VALUES (?, ?, ?, ?, ?, ?)').bind(uid, deviceId, Date.now(), status, reason, tail(endpoint)).run();
}
/* Auftrag 33: Alte Kennung desselben Geräts aussortieren. Beispiel Nutzer 1: Das iPhone bekam am 31.10. eine neue Kennung; die Anmeldung der
   alten Kennung (zuletzt gesehen 31.10.) bekam weiter jede Mitteilung, Apple nahm sie an (201) – angezeigt wurde dort nichts.
   Ersetzt heißt: seit REPLACED_DAYS Tagen nicht gesehen UND es gibt eine Kennung mit demselben Gerätenamen, die erst danach angelegt wurde.
   Echte Zweitgeräte (anderer Name, oder weiter benutzt) bleiben. Die alte Kennung erfährt beim nächsten Öffnen „ersetzt“ und meldet sich neu an. */
export async function dropReplaced(env: Env, uid: number): Promise<number> {
  const devs = ((await env.DB.prepare('SELECT id, name, created_at, last_seen FROM devices WHERE user_id = ?').bind(uid).all()).results || []) as any[];
  const subs = ((await env.DB.prepare('SELECT id, device_id, endpoint FROM push_subs WHERE user_id = ?').bind(uid).all()).results || []) as any[];
  let n = 0;
  for (const s of subs) {
    const dev = devs.find(d => d.id === s.device_id); if (!dev) continue;
    const seen = dev.last_seen || dev.created_at || 0;
    if (Date.now() - seen < REPLACED_DAYS * DAY_MS) continue;
    if (!devs.some(o => o.id !== dev.id && o.name === dev.name && (o.created_at || 0) > seen)) continue;
    await env.DB.prepare('DELETE FROM push_subs WHERE id = ?').bind(s.id).run();
    await markGone(env, uid, dev.id, null, 'ersetzt', s.endpoint);
    n++;
  }
  return n;
}
/* Auftrag 31: an alle Geräte; je Gerät wird die Antwort des Push-Dienstes gespeichert (Status, Grund, letzte Zustellung, Fehler in Folge).
   Abgelaufene Anmeldungen (404/410, falscher Schlüssel) werden entfernt und gemerkt – das Gerät zeigt dann „nicht aktiv – erneut erlauben“
   und meldet sich beim nächsten Öffnen selbst neu an.
   Auftrag 33: je Mitteilung (mid) und Gerät ein Eintrag in push_deliveries (gesendet, angenommen) mit eigenem Empfangs-Schlüssel (rt);
   der Service Worker meldet damit nach dem Anzeigen „angekommen“ (POST /api/push/receipt). */
export async function deliverAll(env: Env, uid: number, msg: any, meta: DeliverMeta = {}): Promise<{ delivered: number; results: PushResult[]; mid: string }> {
  await dropReplaced(env, uid);
  const subs = await subscriptions(env, uid);
  const mid = meta.mid || msg.mid || newMid('m');
  const day = meta.day || new Date().toISOString().slice(0, 10), type = meta.type || 'other';
  const opts = { urgency: meta.urgency || (msg.urgent ? 'high' : 'normal'), ttl: meta.ttl };
  let ok = 0; const results: PushResult[] = [];
  for (const s of subs) {
    const token = rid();
    // vor dem Versand eintragen: die Bestätigung des Geräts kann schneller zurück sein als die Antwort von Apple
    await env.DB.prepare('INSERT OR REPLACE INTO push_deliveries (user_id, mid, device_id, day, type, sent_at, status, accepted, reason, token, received_at) VALUES (?, ?, ?, ?, ?, ?, NULL, 0, NULL, ?, NULL)').bind(uid, mid, s.device_id, day, type, Date.now(), token).run();
    const body = { ...msg, mid, rt: token };
    let r: any;
    try { r = pushOverride ? await pushOverride(s, body) : await sendPush(env, s, body, opts); }
    catch (e) { r = { ok: false, status: null, reason: 'Netzwerk: ' + String((e && e.message) || e).slice(0, 80) }; }
    const status = r.status == null ? (r.ok ? 201 : null) : r.status;
    const reason = String(r.reason || '').slice(0, 120);
    results.push({ deviceId: s.device_id, ok: !!r.ok, status, reason, gone: !!r.gone });
    await env.DB.prepare('UPDATE push_deliveries SET status = ?, accepted = ?, reason = ? WHERE user_id = ? AND mid = ? AND device_id = ?').bind(status, r.ok ? 1 : 0, reason || null, uid, mid, s.device_id).run();
    const now = Date.now();
    if (r.ok) { ok++; await env.DB.prepare('UPDATE push_subs SET last_status = ?, last_at = ?, last_ok_at = ?, fails = 0, last_error = NULL WHERE id = ?').bind(status, now, now, s.id).run(); }
    else if (r.gone) {
      await env.DB.prepare('DELETE FROM push_subs WHERE id = ?').bind(s.id).run();
      await markGone(env, uid, s.device_id, status, reason || null, s.endpoint);
    } else {
      await env.DB.prepare('UPDATE push_subs SET last_status = ?, last_at = ?, fails = COALESCE(fails, 0) + 1, last_error = ? WHERE id = ?').bind(status, now, reason || ('HTTP ' + status), s.id).run();
      console.error('Push fehlgeschlagen:', status, reason);
    }
  }
  return { delivered: ok, results, mid };
}
export async function deliver(env: Env, uid: number, msg: any, meta?: DeliverMeta): Promise<number> { return (await deliverAll(env, uid, msg, meta)).delivered; }

/* Auftrag 33: Zeitgebundene Mitteilungen (Morgen, Erinnerungen, Abend, Warnungen) mit Urgency high, damit iOS sie nicht zurückhält
   (Stromsparen), und mit einer TTL bis zu dem Zeitpunkt, ab dem sie nicht mehr passt – eine Morgen-Ampel um 15 Uhr nützt niemandem.
   job.until: Ortszeit in Minuten, bis zu der die Mitteilung gilt. */
const HIGH = new Set(['morning', 'preSession', 'eveEarly', 'evening', 'adductors', 'food', 'warnings', 'test']);
export function deliveryOpts(job: any, min: number, isWarning: boolean): { urgency: 'high' | 'normal'; ttl: number } {
  const type = isWarning ? 'warnings' : job.type;
  let ttl = type === 'weekly' ? 12 * 3600 : type === 'achievements' ? 24 * 3600 : type === 'warnings' ? 6 * 3600 : 3 * 3600;
  if (job.until != null) ttl = (job.until - min) * 60;
  return { urgency: HIGH.has(type) ? 'high' : 'normal', ttl: Math.max(600, Math.min(86400, Math.round(ttl))) };
}

/* ---------- Auftrag 46: persönliche Textbausteine aus echten Daten (letzte Einheit, Woche, Ziel) ---------- */
const shortTitle = (s: any): string => tidyTitle(s && s.title);
export function personalFacts(L: any, weeks: any[], date: string): string[] {
  const out: string[] = []; const days = C.planDays(weeks); const st = (s: any) => (L.state.sessions || {})[s.id] || {};
  const past = days.filter((d: any) => d.date < date && d.date >= addDaysStr(date, -6)).flatMap((d: any) => d.sessions.filter((s: any) => s.sport !== 'rest' && st(s).completed).map((s: any) => ({ s, d: d.date })));
  const last = past[past.length - 1]; const DOW = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  if (last) out.push(`Zuletzt am ${DOW[dowOf(last.d)]}: ${shortTitle(last.s)}.`);
  const [mon, sun] = C.weekRange(date); const wk = days.filter((d: any) => d.date >= mon && d.date <= sun).flatMap((d: any) => C.plannedSessions(L.state, d)); // Auftrag 53: Ausgelassenes zählt nicht mit
  const done = wk.filter((s: any) => st(s).completed).length; if (done) out.push(`Diese Woche schon ${done} von ${wk.length} geschafft.`);
  const g = raceModeGoal(L.goals || [], date) || (L.goals || []).filter((x: any) => x && x.date && x.date > date).sort((a: any, b: any) => a.date.localeCompare(b.date))[0];
  if (g && g.date) { const n = daysUntil(date, g.date); if (n > 1 && n <= 365) out.push(`Noch ${n} Tage bis ${g.name || 'zum Ziel'}.`); }
  return out;
}

/* ---------- Inhalte ---------- */
function todaySessions(L, date) {
  const weeks = C.applyAdjustments(L.baseWeeks, L.state.adjustments);
  const day = C.planDays(weeks).find(d => d.date === date);
  // Auftrag 53: ausgelassene Einheiten kommen in keiner Mitteilung mehr vor (eine Stelle: C.plannedSessions)
  return { weeks, list: C.plannedSessions(L.state, day) };
}
function openCount(L, date) {
  const { list } = todaySessions(L, date);
  return list.filter(s => { const st = L.state.sessions[s.id] || {}; return !st.completed && !st.skipped; }).length;
}
function sessLine(s, L) {
  const st = L.state.sessions[s.id] || {};
  const t = s.slot === 'am' && !(st && st.time) && slotContradicted(L.state, addDaysStr(berlinParts().date, 0), 'morning') ? null : C.sessionTime(s, st);
  // Auftrag 46: Dauer nur, wenn sie nicht schon im Titel steht. Auftrag 54: steht eine Dauer im Titel, keine zweite dazu („Schwimmen 25 min (24 min)“)
  return `${t ? t + ' ' : ''}${shortTitle(s)}${s.plannedMinutes && !/\b\d+ min\b/.test(shortTitle(s)) ? ' (' + s.plannedMinutes + ' min)' : ''}`;
}
const hhmm = (m: number) => { const x = ((Math.round(m) % 1440) + 1440) % 1440; return String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0'); };
const dowOf = (date: string) => new Date(date + 'T12:00:00Z').getUTCDay();

/* Auftrag 43: Trainingszeit aus den Startzeiten der Aufzeichnungen je Wochentag lernen (letzte 8 Wochen). Typisch heißt: an diesem
   Wochentag mindestens 3 Aufzeichnungen, die mittlere Hälfte liegt in höchstens 2 h (sonst trainiert die Person mal so, mal so → unbekannt).
   Je Sportart, wenn es dafür genug gibt, sonst über alle Sportarten. Liefert Minuten ab Mitternacht (Ortszeit). */
export function learnedStarts(state: any, date: string): Record<string, number> {
  const from = addDaysStr(date, -56);
  const by: Record<string, number[]> = {};
  for (const a of Object.values((state && state.activities) || {}) as any[]) {
    if (!a || !a.startMs || !a.date || a.mergedInto || a.date < from || a.date >= date) continue;
    const p = localParts(a.startMs); const m = p.hour * 60 + p.minute; const dw = dowOf(a.date);
    (by[dw + ':*'] = by[dw + ':*'] || []).push(m);
    if (a.sport) (by[dw + ':' + a.sport] = by[dw + ':' + a.sport] || []).push(m);
  }
  const out: Record<string, number> = {};
  for (const [k, l] of Object.entries(by)) {
    if (l.length < 3) continue;
    const s = [...l].sort((x, y) => x - y); const q1 = s[Math.floor((s.length - 1) * 0.25)], q3 = s[Math.ceil((s.length - 1) * 0.75)];
    if (q3 - q1 > 120) continue;
    out[k] = Math.round(s[Math.floor(s.length / 2)] / 15) * 15;
  }
  return out;
}
/* Wann beginnt die Einheit? Eingetragen (Einheit, Plan, Text) > vor der Schule (Morgen-Zeitfenster aus dem Profil + Schulbeginn) >
   gelernt aus den Aufzeichnungen dieses Wochentags. Ohne bekannte Zeit: null – dann keine zeitgebundene Erinnerung. */
export function sessionStart(s: any, st: any, L: any, date: string, learned: Record<string, number>, prefs: any): { min: number; src: 'eingetragen' | 'schule' | 'gelernt' | 'angegeben' } | null {
  // Auftrag 46: die feste Uhrzeit eines Morgen-Platzes (06:30) und „vor der Schule“ gelten nicht, wenn laut Aufzeichnungen nie morgens trainiert wird
  const noMorning = slotContradicted(L.state, date, 'morning');
  const own = st && st.time; const t = noMorning && !own && s && s.slot === 'am' ? null : C.sessionTime(s, st); if (t) return { min: toMin(t)!, src: 'eingetragen' };
  const txt = ((s && s.title) || '') + ' ' + ((s && s.description) || '');
  const mo = L.profile && L.profile.morning;
  if (!noMorning && (/vor der schule/i.test(txt) || (mo && (mo.days || []).includes(dowOf(date)) && /morgens|früh/i.test(txt))) && toMin(prefs.schoolStart) != null) {
    return { min: Math.round((toMin(prefs.schoolStart)! - 20 - (s.plannedMinutes || 40)) / 5) * 5, src: 'schule' };
  }
  const dw = dowOf(date); const m = learned[dw + ':' + s.sport] ?? learned[dw + ':*'];
  if (m != null) return { min: m, src: 'gelernt' };
  // Auftrag 44: sonst die angegebene übliche Trainingszeit (Fragebogen „Wann trainierst du meistens?“, je Wochentag oder allgemein)
  // Auftrag 46: nur ausdrücklich beantwortet (timeOfDayAt) und nicht, wenn die Aufzeichnungen widersprechen
  const tt = statedSlot(L.profile, dw); const at = tt && !slotContradicted(L.state, date, tt, dw) ? TRAIN_TIME_MIN[tt] : null;
  return at != null ? { min: at, src: 'angegeben' } : null;
}
/* Auftrag 44: grobe Uhrzeit zur angegebenen Trainingszeit (morgens 7:00, mittags 12:15, abends 18:30) */
/** Auftrag 49: Auslöser für das Protokoll („Start 07:00, gelernt aus den Aufzeichnungen“) */
export function startWhy(start: { min: number; src: string }): string {
  const src: Record<string, string> = { eingetragen: 'eingetragen', schule: 'vor der Schule', gelernt: 'gelernt aus den Aufzeichnungen dieses Wochentags', angegeben: 'übliche Trainingszeit laut Fragebogen' };
  return `Start ${hhmm(start.min)}, ${src[start.src] || start.src}`;
}
export const TRAIN_TIME_MIN: Record<string, number> = { morning: 7 * 60, noon: 12 * 60 + 15, evening: 18 * 60 + 30 };

/* Art der Einheit für passende Texte */
type Kind = 'test' | 'race' | 'long' | 'hard' | 'swim' | 'easy' | 'strength' | 'team';
export function kindOf(s: any): Kind {
  if (s.race) return 'race';
  if (isTestS(s)) return 'test';
  if (s.sport === 'football' || s.fixed) return 'team';
  if (s.sport === 'strength') return 'strength';
  if (s.long || (s.spec && s.spec.kind === 'long') || (s.plannedMinutes || 0) >= 90) return 'long';
  if (s.hard || C.isHard(s)) return 'hard';
  if (s.sport === 'swim') return 'swim';
  return 'easy';
}
const GEAR_NAME: Record<string, string> = { buoy: 'Pull Buoy', board: 'Kickbrett', fins: 'Flossen', paddles: 'Paddles', snorkel: 'Schnorchel' };
/* Schwimm-Hilfsmittel, die diese Einheit braucht (laut Text bzw. Bausteinen), soweit die Person sie laut Profil hat */
export function swimGearFor(s: any, profile: any): string[] {
  const txt = JSON.stringify([s.title, s.description, s.spec && s.spec.steps]).toLowerCase();
  const own: string[] = (profile && profile.skills && profile.skills.swimGear) || [];
  const want: Record<string, RegExp> = { buoy: /pull ?buoy|pullbuoy/, board: /kickbrett|\bbrett\b/, fins: /flossen/, paddles: /paddles/, snorkel: /schnorchel/ };
  return Object.keys(want).filter(k => want[k].test(txt) && own.includes(k)).map(k => GEAR_NAME[k]);
}
const isIndoorBike = (s: any) => s.sport === 'bike' && (/rolle|indoor|zwift|smart-trainer|spinning/i.test((s.title || '') + ' ' + (s.description || '')) || !!(s.spec && s.spec.ctx && s.spec.ctx.indoor));
/* kurzer Ablauf eines Tests aus den Bausteinen (z. B. „15 min einlaufen · 30 min so schnell, wie du es gleichmäßig halten kannst · 10 min auslaufen“) */
export function testSteps(s: any): string {
  // Auftrag 49: dieselben Teile wie „So läuft der Test“ (shared/testguide.ts)
  const g = testEveText(s); if (g) return g.body.replace(/^So geht's: /, '').split('. ')[0];
  const steps = (s.spec && s.spec.steps) || [];
  const part = (x: any) => {
    const amt = x.min ? `${x.min} min` : x.m ? `${x.reps && x.reps > 1 ? x.reps + ' × ' : ''}${x.m} m` : x.sec ? `${x.sec} s` : '';
    const what = x.kind === 'warm' ? 'aufwärmen' : x.kind === 'cool' ? 'locker ausklingen' : (String(x.note || '').split(/[.,]/)[0] || 'Testteil').trim();
    return `${amt} ${what}`.trim();
  };
  const out = steps.slice(0, 4).map(part).filter(Boolean).join(' · ');
  return out || String(s.description || s.title || '').split(/(?<=\.)\s/)[0].slice(0, 140).replace(/\.$/, '');
}
/* Vorabend: was bereitlegen (passend zur Einheit) */
export function prepFor(s: any, profile: any): string {
  const gear = swimGearFor(s, profile);
  if (s.sport === 'swim') return `Schwimmtasche packen: Badesachen, Brille, Handtuch${gear.length ? ', ' + gear.join(', ') : ''}`;
  if (s.sport === 'bike') return isIndoorBike(s) ? 'Rolle aufbauen, Flasche, Handtuch und Ventilator bereitstellen' : 'Rad checken (Reifen, Licht), Flasche füllen, Helm bereitlegen';
  if (s.sport === 'run') return 'Laufsachen, Schuhe und Uhr bereitlegen (im Dunkeln mit Licht oder Reflektoren)';
  if (s.sport === 'strength') return 'Sportsachen und Matte bereitlegen';
  return 'Sportsachen bereitlegen';
}
/* Hinweis kurz vor der Einheit (statt zufälligem Snack nach Datum): passend zu Art und Länge */
export function preHint(s: any, profile: any): string {
  const k = kindOf(s);
  if (k === 'test') return 'Test: ausgeruht starten und gleich aufwärmen wie beim letzten Mal, damit die Werte vergleichbar sind';
  if (k === 'race') return 'Wettkampf: gewohntes Essen, nichts Neues ausprobieren';
  if (k === 'long') return `Lange Einheit: jetzt noch Kohlenhydrate (z. B. Brot mit Honig oder Banane), ${(s.plannedMinutes || 0) >= 75 ? 'Trinkflasche und Verpflegung für unterwegs mitnehmen' : 'Trinkflasche mitnehmen'}`;
  if (k === 'hard') return 'Harte Einheit: leicht verdaulicher Snack jetzt (Toast oder Banane), gut aufwärmen';
  if (s.sport === 'swim') { const g = swimGearFor(s, profile); return `Schwimmsachen dabei? Brille, Handtuch${g.length ? ', ' + g.join(', ') : ''}`; }
  if (s.sport === 'strength') return 'Kraft: Matte und Wasser bereitstellen';
  return 'Locker: ein kleiner Snack reicht, falls du hungrig bist';
}
/* Bettzeit aus Aufstehzeit (Beginn minus Vorlauf, Schwimmen mit Weg 45 min) und Schlafbedarf nach Alter (Mitte der Empfehlung) */
export function bedtimeFor(startMin: number, sport: string, profile: any, date: string): { wake: number; bed: number; need: number } {
  const wake = startMin - (sport === 'swim' ? 45 : 30);
  const [lo, hi] = sleepNeed(profile || { birthYear: null }, date);
  const need = (lo + hi) / 2;
  const bed = Math.floor((wake - need * 60) / 15) * 15;
  return { wake, bed: (bed + 1440) % 1440, need };
}
/* Trägt die Person regelmäßig Essen ein? (an mindestens 5 der letzten 14 Tage) */
export function logsFood(state: any, date: string): boolean {
  const from = addDaysStr(date, -14); let n = 0;
  for (const [d, v] of Object.entries((state && state.nutrition) || {}) as any[]) if (d >= from && d < date && v && ((v.kcal || 0) > 0 || (v.meals && v.meals.length))) n++;
  return n >= 5;
}
const fmtH = (h: number) => String(h).replace('.', ',');

/* Auftrag 47: Woher kommen die Morgenwerte? auto = Ring oder Uhr (wird abgewartet), manual = von Hand (dann darf ein Hinweis kommen),
   none = trägt keine ein (kein Hinweis). Aus den letzten 14 Tagen mit Werten. */
const REC_KEYS = ['sleepHours', 'sleepQuality', 'restingHR', 'hrv', 'breathingRate', 'remSleep', 'deepSleep', 'sleepLatency', 'bodyTemp', 'spo2'];
export function morningSource(trend: any[], date: string): 'auto' | 'manual' | 'none' {
  const list = (trend || []).filter(p => p && p.date < date && p.date >= addDaysStr(date, -14) && C.hasRecovery(p));
  const auto = list.filter(p => REC_KEYS.some(k => p[k] != null && ((p._src && p._src[k] && p._src[k] !== 'manual') || (p._icu && p._icu[k] != null)))).length;
  return auto >= 3 ? 'auto' : list.length - auto >= 3 ? 'manual' : 'none';
}
/* Bis wann auf Ring- und Uhr-Werte warten: 10 Uhr (wie die Tagesprüfung), aber vor der Ruhezeit in der Schule */
export function morningDeadline(prefs: any, at: number, dow: number): number {
  let end = Math.max(at, 10 * 60);
  for (let m = at; m <= end; m += 5) if (inQuiet(prefs, m, dow)) { if (m > at) end = Math.max(at, m - 5); break; }
  return end;
}

/** Auftrag 49: Uhrzeit der Vorschau auf eine sehr lange Einheit am nächsten Tag (ohne bekannte Startzeit) */
export const EVE_LOOK = '19:00';
/* Auftrag 43: Reihenfolge, wenn mehr als das Tageslimit ansteht (kleiner = wichtiger) */
export const PRIORITY: Record<string, number> = { race: 1, testEve: 2, eveEarly: 3, eveLook: 7, preSession: 4, morning: 5, evening: 6, weekly: 6, adductors: 7, food: 8 };

export function buildJobs(L, b, prefs, prevMin, hist?: Record<string, { day: string; body: string }>) {
  const jobs: any[] = [];
  const date = b.date, min = b.hour * 60 + b.minute;
  const due = (t: number | string | null | undefined) => { const v = typeof t === 'string' ? toMin(t) : t; return v != null && v > prevMin && v <= min; };
  const T = prefs.types, X = prefs.times;
  // Auftrag 33: bis wann eine Mitteilung noch passt (Ortszeit in Minuten) – abends bis zur Ruhezeit, morgens bis 12 Uhr
  const qs = toMin(prefs.quietStart); const bed = qs != null && qs > min ? qs : min + 120;
  const ill = C.illnessAt(L.state.illnessPeriods, date);
  const { weeks, list } = todaySessions(L, date);
  const R = C.readinessFor(L.state.trend, L.state.illnessPeriods, date, L.state.settings.readiness);
  const todayPoint = L.state.trend.find(p => p.date === date);
  const tomorrow = addDaysStr(date, 1);
  const learned = learnedStarts(L.state, date), learnedT = learnedStarts(L.state, tomorrow);
  const tDay = C.planDays(weeks).find(d => d.date === tomorrow);
  const tList = C.plannedSessions(L.state, tDay);
  const illTomorrow = !!C.illnessAt(L.state.illnessPeriods, tomorrow);
  const stOf = (s: any) => L.state.sessions[s.id] || {};

  // Morgens
  const weekend = b.dow === 0 || b.dow === 6 || prefs.holidays;
  // Auftrag 47: eine Mitteilung am Morgen – Ampel und Plan zusammen. Kommen die Werte von Ring oder Uhr erst später, wartet sie darauf
  // (höchstens bis 10 Uhr) statt „Morgenwerte fehlen“ zu melden. Nie vor der eingestellten Zeit.
  const mAt = toMin(weekend ? X.morningWeekend : X.morningSchool); const mSrc = morningSource(L.state.trend, date); const mHas = C.hasRecovery(todayPoint);
  const mEnd = mAt != null && mSrc === 'auto' ? morningDeadline(prefs, mAt, b.dow) : null;
  if (T.morning && mAt != null && (ill || mEnd == null ? due(mAt) : mHas ? due(mAt) || (min >= mAt && min <= mEnd) : due(mEnd))) {
    const mWhy = `Morgenzeit ${hhmm(mAt)}${mSrc === 'auto' ? (mHas ? ', Uhr-Werte da' : ', ohne Uhr-Werte bis ' + hhmm(mEnd!)) : ''}`;
    const sess = list.length ? joinDe(list.map(s => sessLine(s, L))) : 'Kein Training geplant.'; // Auftrag 51: „A und B“ wie im Coach, nicht „A, B“
    // Auftrag 46: nur, wenn es etwas Neues gibt (Einheit heute, Ampel anders als gestern, krank) – und jeden Tag anders formuliert, mit echten Daten
    const yR = C.readinessFor(L.state.trend, L.state.illnessPeriods, addDaysStr(date, -1), L.state.settings.readiness);
    const has = mHas; const plan = list.length ? `Heute: ${sess}.` : ''; const changed = has && C.hasRecovery(L.state.trend.find(p => p.date === addDaysStr(date, -1))) && yR.level !== R.level;
    const facts = personalFacts(L, weeks, date); const k = Math.floor(Date.parse(date + 'T00:00:00Z') / 86400000);
    const f = (i: number) => (facts.length ? ' ' + facts[(k + i) % facts.length] : '');
    const vary = (l: string[]) => { const r = l.map((_, i) => l[(k + i) % l.length]); return { body: r[0], alt: [...r.slice(1), ...(facts.length ? l.map((x, i) => x.replace(f(i), '') + f(i + 1)) : [])] }; };
    if (ill) jobs.push({ type: 'morning', why: mWhy, key: 'morning', title: 'Gute Besserung', ...vary(['Heute kein Training. Schlafen, trinken, genug essen.', 'Heute weiter Pause. Viel trinken und schlafen hilft am meisten.', 'Ruhetag zum Gesundwerden. Das Training wartet.']), health: true, safe: { title: 'Guten Morgen', body: 'Heute kein Training geplant. Mehr in der App.', alt: ['Heute weiter ohne Training. Mehr in der App.', 'Kein Training heute, Details in der App.'] }, url: './?go=heute', until: 12 * 60 });
    else if (!has && list.length) {
      // Hinweis nur, wer von Hand einträgt, und höchstens 2 Tage in Folge (fehlten sie gestern und vorgestern auch, kommt nur noch der Plan)
      const miss = (n: number) => !C.hasRecovery(L.state.trend.find(p => p.date === addDaysStr(date, -n)));
      const ask = mSrc === 'manual' && !(miss(1) && miss(2));
      jobs.push({ type: 'morning', why: mWhy, key: 'morning', title: 'Guten Morgen', plan, ...vary(ask ? [`Heute: ${sess}. Die Morgenwerte fehlen noch.${f(0)}`, `${sess} steht an. Kurz die Morgenwerte eintragen?${f(1)}`, `Auf dem Plan: ${sess}.${f(2)} Morgenwerte noch offen.`] : [`Heute: ${sess}.${f(0)}`, `${sess} steht an.${f(1)}`, `Auf dem Plan: ${sess}.${f(2)}`]), url: ask ? './?go=heute&open=checkin' : './?go=heute', until: 12 * 60 });
    }
    else if (has && (list.length || changed)) {
      const ch = changed ? ` (gestern ${LEVEL[yR.level] || '⚪'})` : '';
      jobs.push({ type: 'morning', why: mWhy, key: 'morning', plan, title: `${LEVEL[R.level] || '⚪'} ${(LEVEL_TXT[R.level] || 'Guten Morgen').replace(/^./, c => c.toUpperCase())}${ch}`, ...vary(list.length ? [`Heute: ${sess}.${f(0)}`, `Auf dem Plan: ${sess}.${f(1)}`, `${sess} steht an.${f(2)}`] : [`Heute frei.${f(0)}`, `Ruhetag, gute Erholung.${f(1)}`]), health: true,
        safe: { title: 'Guten Morgen', ...vary(list.length ? [`Heute: ${sess}. Deine Ampel steht in der App.`, `Auf dem Plan: ${sess}. Ampel und Werte in der App.`, `${sess} steht an. Mehr in der App.`] : ['Heute frei. Deine Ampel steht in der App.', 'Kein Training heute – Ampel und Werte in der App.']) }, url: './?go=heute', until: 12 * 60 });
    }
  }
  // Auftrag 49 (Vorschlag Z): am 1. der Monatsrückblick in der Morgen-Mitteilung (keine zusätzliche Mitteilung, dieselbe Rechnung wie im Coach)
  if (T.morning && mAt != null && date.slice(8, 10) === '01' && !ill) {
    const mLine = monthLine(L, date);
    const mj = jobs.find(j => j.type === 'morning');
    if (mLine && mj) {
      const add = (x: string) => `${String(x).trim().replace(/[.\s]*$/, '.')} ${mLine}`;
      mj.body = add(mj.body); mj.alt = (mj.alt || []).map(add); if (mj.safe) mj.safe = { ...mj.safe, body: add(mj.safe.body), alt: (mj.safe.alt || []).map(add) };
      mj.why = (mj.why ? mj.why + ', ' : '') + 'Monatsrückblick am 1.';
    } else if (mLine && due(mAt)) jobs.push({ type: 'morning', key: 'morning', why: 'Monatsrückblick am 1.', title: 'Guten Morgen', body: mLine, alt: [], url: './?go=coach', until: 12 * 60 });
  }
  // Vor der Einheit: nur mit bekannter Zeit und nicht für frühe Einheiten (die bekommen den Vorabend); Hinweis passend zur Einheit
  if (T.preSession && !ill) list.forEach(s => {
    const st = stOf(s);
    if (st.completed || st.skipped || s.fixed || s.sport === 'football') return;
    const start = sessionStart(s, st, L, date, learned, prefs); if (!start || start.min < 9 * 60) return;
    const at = start.min - (prefs.preSessionMinutes || 60);
    if (!due(at)) return;
    const bpm = C.zoneBpm(s, L.profile.thresholds, L.plan && L.plan.zonePercents);
    jobs.push({ type: 'preSession', why: `${startWhy(start)} − ${prefs.preSessionMinutes || 60} min`, key: 'pre-' + s.id, title: `${start.src === 'gelernt' || start.src === 'angegeben' ? 'Bald' : hhmm(start.min)}: ${shortTitle(s)}`, body: [bpm ? 'Puls ' + bpm : (s.zone || null), preHint(s, L.profile)].filter(Boolean).join('. ') + '.', url: './?go=heute', until: start.min });
  });
  // Vorabend: nur, wenn eine Einheit morgen bekannt früh ist (vor 9 Uhr), mit Inhalt passend zur Einheit und Bettzeit nach Schlafbedarf
  let eveSessId: string | null = null;
  if (T.eveEarly && !illTomorrow) {
    const early = tList.map(s => ({ s, start: sessionStart(s, stOf(s), L, tomorrow, learnedT, prefs) }))
      .filter(x => x.start && x.start.min < 9 * 60 && !x.s.fixed && x.s.sport !== 'football' && !stOf(x.s).skipped)
      .sort((a, c) => a.start!.min - c.start!.min);
    if (early.length) eveSessId = early[0].s.id;   // auch vor der Uhrzeit bekannt: der Test-Vortag entfällt dann (Ablauf steht hier)
    if (early.length) {
      const { s, start } = early[0];
      const bt = bedtimeFor(start!.min, s.sport, L.profile, tomorrow);
      // zur eingestellten Zeit, spätestens 45 min vor der Bettzeit (nicht vor 18 Uhr)
      const at = Math.max(18 * 60, Math.min(toMin(X.eveEarly) ?? 21 * 60, bt.bed - 45));
      if (due(at)) {
        const test = isTestS(s) ? ` Test: ${testSteps(s)}.` : '';
        const bedTxt = bt.bed >= at ? `gegen ${hhmm(bt.bed)} ins Bett` : 'möglichst bald ins Bett';
        jobs.push({ type: 'eveEarly', why: `Frühe Einheit morgen: ${startWhy(start!)}`, key: 'eve-' + s.id, title: `Morgen ${hhmm(start!.min)}: ${shortTitle(s)}`,
          body: `${prepFor(s, L.profile)}.${test} Aufstehen etwa ${hhmm(bt.wake)}, deshalb ${bedTxt} (etwa ${fmtH(bt.need)} h Schlaf).`, url: './?go=plan', until: bed });
      }
    }
  }
  // Auftrag 46: ohne bekannte Zeit keine Uhrzeit und kein „bereitlegen“ – nur für lange Einheiten eine kurze Vorschau, sonntags nicht (steht im Wochenrückblick)
  // Auftrag 49: nur noch für sehr lange Einheiten (ab 2 h), um 19 Uhr und als eigene Art (eveLook) – vorher lief sie als „Vorabend früher Einheit“
  // um 21 Uhr und wirkte wie eine Erinnerung an eine frühe Einheit
  if (T.eveEarly && !illTomorrow && !ill && !eveSessId && b.dow !== 0 && due(EVE_LOOK)) {
    const s = tList.find(x => kindOf(x) === 'long' && (x.plannedMinutes || 0) >= 120 && !x.fixed && !stOf(x).skipped && !stOf(x).completed);
    if (s) { const fx = personalFacts(L, weeks, date); jobs.push({ type: 'eveLook', why: `Lange Einheit morgen (${s.plannedMinutes} min), Uhrzeit unbekannt`, key: 'look-' + s.id, title: `Morgen: ${shortTitle(s)}`, body: fx[0] || 'Heute gut essen und schlafen.', alt: [...fx.slice(1), 'Heute gut essen und schlafen.', 'Nimm dir morgen genug Zeit dafür.'], url: './?go=plan', until: bed }); }
  }
  // Auftrag 43: am Vortag eines Tests mit Ablauf (ist der Test früh, steht der Ablauf schon in der Vorabend-Erinnerung)
  if (T.testEve !== false && !illTomorrow && !ill) {
    const test = tList.find(s => isTestS(s) && s.id !== eveSessId && !stOf(s).skipped && !stOf(s).completed);
    // Auftrag 49: „Morgen Test: so geht's“ mit denselben Teilen wie in der Einheit
    const tx = test ? testEveText(test) : null;
    if (test && due(X.testEve || '19:00')) jobs.push({ type: 'testEve', why: 'Test morgen', key: 'test-' + test.id, title: tx ? tx.title : `Morgen Test: ${test.title}`,
      body: tx ? tx.body : `Ablauf: ${testSteps(test)}. Heute locker oder frei und gut schlafen.`, alt: [`Morgen Test. ${tx ? tx.body : testSteps(test)}`], url: './?go=plan', until: bed });
  }
  // Auftrag 43: Wettkampfwoche (6 Tage vorher) und Vortag, mit Verweis auf Countdown und Checkliste (Mehr → Wettkampf)
  if (T.race !== false) {
    const g = raceModeGoal(L.goals || [], date);
    const d = g ? daysUntil(date, g.date!) : null;
    if (g && (d === 6 || d === 1) && due(X.race || '18:00')) {
      const br = briefing(g, date);
      const first = br.text.split(/(?<=\.)\s/).slice(0, 2).join(' ');
      // Auftrag 54: Titel höchstens 45 Zeichen – bei langem Namen steht der Name im Text (umschreiben statt abschneiden)
      const name = g.name || 'dein Wettkampf'; const head = d === 6 ? 'Wettkampfwoche' : br.title; const full = `${head}: ${name}`; const fits = full.length <= 45;
      jobs.push({ type: 'race', key: 'race-' + (g.id || g.date) + '-' + d, title: fits ? full : head,
        body: `${fits ? '' : d === 6 ? `${name} in 6 Tagen. ` : `${name} ist morgen. `}${first} Countdown und Checkliste: Mehr → Wettkampf.`, url: './?go=wettkampf', until: bed });
    }
  }
  // „Wie war's?“ nach der typischen Trainingszeit (Ende der Einheit + 45 min), nur wenn noch offen; ohne bekannte Zeit zur eingestellten Abendzeit
  if (T.evening && !ill) {
    const open = list.filter(s => { const st = stOf(s); return !st.skipped && !st.completed; });
    if (open.length) {
      const ends = open.map(s => { const s0 = sessionStart(s, stOf(s), L, date, learned, prefs); return s0 ? s0.min + (s.plannedMinutes || 45) + 45 : null; });
      const at = ends.every(e => e != null) ? Math.min(Math.max(...(ends as number[])), (qs ?? 22 * 60 + 30) - 15) : toMin(X.evening);
      const names = open.map(s => shortTitle(s)).join(', ');
      if (due(at)) jobs.push({ type: 'evening', key: 'evening', title: 'Wie war\'s?', body: `${names}: kurz abhaken und Gefühl eintragen.`, alt: [`Noch offen: ${names}. Gemacht, anders oder ausgefallen?`, `Wie lief ${names}? Ein Tipp genügt.`, `${names}: gemacht oder ausgefallen?`], url: './?go=heute&open=export', until: bed });
    }
  }
  // Routinen
  // Abend-Check nur für Teamsportler (Leiste und Adduktoren bei Fußball und Laufen), sonst nie.
  // Auftrag 33: und nur, solange eine passende Beschwerde aktiv ist (Leiste/Adduktoren als Berücksichtigung oder Schmerzangabe der letzten
  // 7 Tage, nach „wieder schmerzfrei“ nicht mehr). Vorher kam sie jedem Fußballer Mo/Mi/Fr, auch ganz ohne Beschwerden.
  const team = !!(L.profile && (L.profile.teamSport || (L.profile.sports || []).includes('football')));
  if (T.adductors && team && [1, 3, 5].includes(b.dow) && due(X.adductors) && !ill && C.groinComplaint({ ...(L.state || {}), profile: L.profile }, weeks, date)) jobs.push({ type: 'adductors', key: 'adductors', title: 'Adduktoren-Übungen', body: 'Kurz die Adduktoren-Übungen machen, 10 Minuten reichen.', alt: ['Heute an die Adduktoren denken: 10 Minuten Übungen.'], url: './?go=heute', until: bed });
  // „Genug gegessen?“ nur für Nutzer, die regelmäßig Essen eintragen (sonst sagt „nichts eingetragen“ nichts)
  if (T.food && due(X.food) && list.length && !ill && logsFood(L.state, date)) {
    const low = C.nutritionKcalLow(L.state, weeks, date, L.nutritionProfile);
    const eaten = ((L.state.nutrition || {})[date] || {}).kcal || 0;
    const so = eaten ? eaten + ' kcal' : 'nichts';
    if (eaten < low * 0.5) jobs.push({ type: 'food', key: 'food', title: 'Genug gegessen?', health: true, safe: { title: 'Erinnerung', body: 'Trainingstag: denk an ein gutes Abendessen. Details in der App.', alt: ['Heute ist Trainingstag: Abendessen mit Kohlenhydraten und Eiweiß einplanen.'] }, body: `Bisher ${so} eingetragen, Ziel ab ${low} kcal. Heute ist Trainingstag, iss gut zu Abend.`, alt: [`Trainingstag: Abendessen mit Kohlenhydraten und Eiweiß einplanen (bisher ${so} eingetragen).`], url: './?go=essen', until: bed });
  }
  // Sonntag: Wochenrückblick und Vorschau
  if (T.weekly && b.dow === 0 && due(X.weekly)) jobs.push(weeklyJob(L, b));
  for (const j of jobs) j.prio = PRIORITY[j.type] ?? 9;
  // Auftrag 43: Sperrbildschirm vor der Wiederholungs-Prüfung (geprüft wird, was wirklich angezeigt wird)
  return noRepeat(jobs.map(j => lockScreenSafe(j, prefs)), hist || {}, date);
}
/* Auftrag 43: keine gleiche Botschaft an Folgetagen. Gleicher Text wie gestern → zweite Fassung (alt), sonst entfällt die Mitteilung. */
export function noRepeat(jobs: any[], hist: Record<string, { day: string; body: string }>, date: string): any[] {
  const yest = addDaysStr(date, -1);
  const out: any[] = []; const from = addDaysStr(date, -7); void yest;
  for (const j of jobs) {
    // Auftrag 46: derselbe Text frühestens nach 7 Tagen wieder (vorher nur nicht am Folgetag)
    const h: any = hist[j.type]; const used = new Set(((h && (h.past || [h])) || []).filter((x: any) => x && x.day >= from && x.day < date).map((x: any) => normText(x.body)));
    if (!used.has(normText(j.body))) { out.push(j); continue; }
    const alt = (j.alt || []).find((a: string) => !used.has(normText(a)));
    if (alt) out.push({ ...j, body: alt });
  }
  return out;
}
/* Auftrag 43: „Inhalte auf dem Sperrbildschirm ausblenden“: Gesundheitswerte (Ampel, Temperatur, Essen, Warnungen) nur in der App */
export function lockScreenSafe(job: any, prefs: any, isWarning = false): any {
  if (!prefs.hideContent || job.hidden || !(job.health || isWarning || job.type === 'warnings')) return job;
  // Plan-Inhalte bleiben sichtbar (z. B. „Heute: Lockerer Lauf“), nur Werte wie Ampel, Temperatur oder kcal nicht
  if (job.safe) return { ...job, title: job.safe.title, body: job.safe.body, alt: job.safe.alt || [], hidden: true };
  return { ...job, title: 'Hinweis vom Coach', body: 'Tippen, um ihn in der App zu sehen.', alt: [], hidden: true };
}
/** Auftrag 49: was im Protokoll steht – immer die Fassung ohne Gesundheitswerte (wie „Inhalte ausblenden“), dazu der Auslöser */
export function logView(job: any, isWarning = false): { title: string; body: string; reason: string } {
  // Plan-Änderungen enthalten keine Gesundheitswerte (ganz), Ampel- und Temperatur-Warnungen nur als Hinweis
  const v = isWarning && /^warn-adj-/.test(job.key || '') ? job : lockScreenSafe(job, { hideContent: true }, isWarning);
  const reason = job.why || (isWarning ? (/^warn-adj-/.test(job.key || '') ? 'Plan angepasst' : /^ach-|^best-/.test(job.key || '') ? 'Erfolg' : 'Warnung') : job.type === 'achievements' ? 'Erfolg' : job.type === 'weekly' ? 'Sonntag, Wochenrückblick' : job.type === 'food' ? 'Trainingstag, wenig eingetragen' : job.type === 'evening' ? 'Abendzeit' : String(job.type || ''));
  return { title: String(v.title || '').slice(0, 120), body: String(v.body || '').slice(0, 400), reason: String(reason).slice(0, 160) };
}
/* Auftrag 43: welche geplanten Mitteilungen heute Platz haben: den ganzen Tag einmal durchplanen, wichtigste zuerst */
export function dayRanking(L, b, prefs, hist?: any): any[] {
  return buildJobs(L, { ...b, hour: 23, minute: 59 }, prefs, -1, hist).sort((x, y) => x.prio - y.prio);
}

/* Wochenrückblick und Vorschau (Sonntag) */
export function weeklyJob(L, b) {
  const created = Object.values(L.state.adjustments || {}).filter((a: any) => a && a.date === b.date) as any[];
  // Auftrag 47: dieselbe Rechnung wie die Coach-Nachricht (Zahl, Bedeutung, Vergleich)
  const R = weekReport({ today: b.date, now: Date.now(), state: L.state, baseWeeks: L.baseWeeks, planMeta: L.planMeta || {}, profile: L.profile, goals: L.goals || [] }, b.date, created, null);
  return { type: 'weekly', key: 'weekly', title: 'Deine Woche', body: R.push, url: './?go=coach', prio: PRIORITY.weekly };
}

/** Auftrag 49 (Vorschlag Z): ein Satz Monatsrückblick (der erste Satz der Coach-Nachricht „Dein November“); leer ohne Einheiten */
export function monthLine(L: any, date: string): string {
  try {
    const R = monthReport({ today: date, now: Date.now(), state: L.state, baseWeeks: L.baseWeeks, planMeta: L.planMeta || {}, profile: L.profile, goals: L.goals || [] } as any, addDaysStr(date, -1));
    if (!R.lead || /: 0 Einheiten/.test(R.lead)) return '';
    return R.lead.split(/(?<=\.)\s/)[0];
  } catch (e) { return ''; }
}
/* Bestwerte nach dem Abruf prüfen */
export async function checkAchievements(env: Env, uid: number, L: any, date: string): Promise<any[]> {
  const weeks = C.applyAdjustments(L.baseWeeks, L.state.adjustments);
  const now = C.bests(C.perfEntries(L.state, weeks));
  const prev = await getMeta(env, uid, 'bests');
  await setMeta(env, uid, 'bests', now);
  if (!prev) return []; // erster Lauf: nur merken
  const out: any[] = [];
  const recent = d => d >= addDaysStr(date, -2);
  const fmtPace = s => mmssI(s);
  if (now.swimPace && recent(now.swimPace.date) && (!prev.swimPace || now.swimPace.v < prev.swimPace.v - 0.5)) out.push({ key: 'best-swim-' + now.swimPace.id, title: 'Neuer Bestwert 🎉', body: `Schwimm-Pace ${fmtPace(now.swimPace.v)} pro 100 m. Stark!`, url: './?go=fortschritt' });
  if (now.spl && recent(now.spl.date) && (!prev.spl || now.spl.v < prev.spl.v)) out.push({ key: 'best-spl-' + now.spl.id, title: 'Neuer Bestwert 🎉', body: `Nur ${now.spl.v} Züge pro Bahn. Dein Zug wird länger!`, url: './?go=fortschritt' });
  if (now.runEff && recent(now.runEff.date) && (!prev.runEff || now.runEff.v > prev.runEff.v * 1.01)) out.push({ key: 'best-eff-' + now.runEff.id, title: 'Neuer Bestwert 🎉', body: `Lauf-Effizienz ${String(Math.round(now.runEff.v * 100) / 100).replace('.', ',')} m pro Herzschlag. Dein Herz arbeitet sparsamer.`, url: './?go=fortschritt' });
  return out;
}

/* ---------- Hauptlauf alle 5 Minuten ---------- */
export async function notifyTick(env: Env, uid: number, ctx?: any): Promise<any> {
  ctx = ctx || {};
  if (!env.VAPID_PRIVATE_JWK) return { skipped: 'kein VAPID-Schlüssel' };
  const b = ctx.berlin || berlinParts();
  const min = b.hour * 60 + b.minute;
  const tick = (await getMeta(env, uid, 'notify_tick')) || {};
  const nowMs = ctx.now || Date.now();
  const prevMin = prevMinFor(tick, b, nowMs);
  await setMeta(env, uid, 'notify_tick', { date: b.date, min, at: nowMs });
  const subs = await env.DB.prepare('SELECT COUNT(*) AS n FROM push_subs WHERE user_id = ?').bind(uid).first();
  if (!subs || !subs.n) return { skipped: 'keine Geräte angemeldet' };

  // Auftrag 31: Test-Mitteilungen (Betreiber: scripts/push-test.mjs bzw. Betreiber-Seite) sofort, ohne Ruhezeit und Tageslimit
  const tests = await env.DB.prepare("SELECT key, payload FROM push_queue WHERE user_id = ? AND type = 'test' ORDER BY created_at").bind(uid).all();
  const testSent: any[] = [];
  for (const row of (tests.results || []) as any[]) {
    await env.DB.prepare('DELETE FROM push_queue WHERE user_id = ? AND key = ?').bind(uid, row.key).run();
    let job: any = {}; try { job = JSON.parse(row.payload); } catch (_) { job = {}; }
    const r = await deliverAll(env, uid, { title: job.title || 'Test', body: job.body || 'Test-Mitteilung', url: job.url || './?go=heute', tag: row.key }, { mid: row.key, day: b.date, type: 'test', urgency: 'high', ttl: 600 });
    await logSent(env, uid, b.date, row.key, 'test', r.delivered, row.key);
    testSent.push({ key: row.key, ...r });
  }

  const L = ctx.state || await loadState(env, uid);
  if (!L.plan) return { skipped: 'kein Plan' };
  const settingsRec = L.state.settings || {};
  const prefs = prefsOf(settingsRec);
  const quiet = inQuiet(prefs, min, b.dow);
  const sent = await sentToday(env, uid, b.date);
  const sentKeys = new Set(sent.map(r => r.key));
  // Tests, nicht verschickte und Gesundheits-Warnungen zählen nicht zum Tageslimit
  let count = sent.filter(r => r.type !== 'test' && !r.skipped && !isExemptKey(r.key)).length;
  const max = Math.min(3, prefs.maxPerDay || 3);
  const out: any[] = [];
  const hist = (await getMeta(env, uid, 'notify_last')) || {};
  // Auftrag 43: Plätze des Tages für geplante Mitteilungen – wichtigste zuerst (z. B. Vorabend vor einer frühen Einheit vor „Genug gegessen?“)
  // offen = noch nicht verschickt, nicht schon verfallen (Ruhezeit, Limit) und noch gültig
  const ranking = dayRanking(L, b, prefs, hist).filter(j => !sentKeys.has(j.key) && !sentKeys.has(j.key + '~limit') && !sentKeys.has(j.key + '~quiet') && (j.until == null || j.until > min)).map(j => j.key);

  const trySend = async (job, isWarning, scheduled = false) => {
    if (sentKeys.has(job.key)) return false;
    const typeOn = isWarning ? prefs.types.warnings : prefs.types[job.type] !== false;
    if (!typeOn) return false;
    // Auftrag 43: abgelaufene Mitteilung (z. B. nach einer Reise nach Osten nachgeholt) nicht mehr schicken
    if (job.until != null && job.until <= min) return false;
    const type = isWarning ? 'warnings' : job.type, mid = b.date + '|' + job.key;
    const exempt = !!isWarning && isExemptKey(job.key);
    // geplante: nur, wenn sie zu den wichtigsten noch offenen des Tages gehört
    const rankOk = !scheduled || !ranking.includes(job.key) || ranking.slice(0, Math.max(0, max - count)).includes(job.key);
    if (!exempt && (count >= max || !rankOk)) {
      // Auftrag 33: fällige geplante Mitteilung über dem Tageslimit im Protokoll als „geplant, nicht gesendet“ (Warteschlange wartet weiter)
      if (scheduled) await claim(env, uid, b.date, job.key + '~limit', type, mid, 'limit');
      return false;
    }
    // Auftrag 33: erst eintragen, dann senden – nur ein Lauf verschickt sie (genau einmal)
    if (!await claim(env, uid, b.date, job.key, type, mid)) { sentKeys.add(job.key); return false; }
    sentKeys.add(job.key); if (!exempt) count++;
    const ri = ranking.indexOf(job.key); if (ri >= 0) ranking.splice(ri, 1);
    const shown = lockScreenSafe(job, prefs, !!isWarning);
    const payload = { title: shown.title, body: shown.body, url: job.url || './', tag: job.key, badge: openCount(L, b.date), urgent: !!isWarning };
    // Auftrag 43: Text merken (keine gleiche Botschaft am nächsten Tag)
    if (!isWarning) { const h0: any = hist[job.type]; const past = ((h0 && (h0.past || [{ day: h0.day, body: h0.body }])) || []).filter((x: any) => x.day >= addDaysStr(b.date, -7)); hist[job.type] = { day: b.date, body: shown.body, past: [...past, { day: b.date, body: shown.body }] }; await setMeta(env, uid, 'notify_last', hist); }
    const n = await deliver(env, uid, payload, { mid, day: b.date, type, ...deliveryOpts(job, min, !!isWarning) });
    // Auftrag 49: Titel, Text (ohne Gesundheitswerte) und Auslöser fürs Protokoll im Admin-Bereich
    const lg = logView(job, !!isWarning);
    await env.DB.prepare('UPDATE push_log SET delivered = ?, title = ?, body = ?, reason = ? WHERE user_id = ? AND day = ? AND key = ?').bind(n, lg.title, lg.body, lg.reason, uid, b.date, job.key).run();
    out.push(job.key);
    return true;
  };

  const due = buildJobs(L, b, prefs, prevMin, hist);
  // Auftrag 47: die Morgen-Mitteilung geht in einer gleichzeitigen Warnung (rote Ampel, angepasster Plan) auf; davor warten Warnungen bis zur
  // eingestellten Morgenzeit (nicht vor dem Aufstehen)
  const mJob = prefs.types.morning && !sentKeys.has('morning') ? due.find(j => j.type === 'morning') : null;
  const wake = prefs.types.morning ? toMin(b.dow === 0 || b.dow === 6 || prefs.holidays ? prefs.times.morningWeekend : prefs.times.morningSchool) : null;
  // 1) Warteschlange (Warnungen, Erfolge) – außerhalb der Ruhezeit
  if (!quiet && !(wake != null && min < wake && min >= 3 * 60)) {
    const q = await env.DB.prepare('SELECT key, type, payload, created_at FROM push_queue WHERE user_id = ? ORDER BY created_at').bind(uid).all();
    /* Auftrag 46: Gesundheits-Warnung von gestern nicht am nächsten Morgen nachholen; stehen mehrere Warnungen gleichzeitig an (rote Ampel und
       deshalb angepasster Plan), kommt eine statt zwei. */
    let list = (q.results || []) as any[]; const del = (key: string) => env.DB.prepare('DELETE FROM push_queue WHERE user_id = ? AND key = ?').bind(uid, key).run();
    for (const r of list) { const m = /^warn-(?:temp|red)-(\d{4}-\d{2}-\d{2})$/.exec(r.key); if (m && m[1] !== b.date) { await del(r.key); r.gone = true; } }
    list = list.filter(r => !r.gone);
    const warn = list.filter(r => r.type === 'warnings' && !sentKeys.has(r.key) && Date.now() - r.created_at <= 24 * 3600 * 1000);
    if ((warn.length > 1 || (warn.length && mJob)) && prefs.types.warnings) {
      warn.sort((x, y) => (isExemptKey(x.key) ? 0 : 1) - (isExemptKey(y.key) ? 0 : 1)); const ps = warn.map(r => JSON.parse(r.payload));
      const adj = warn.some(r => /^warn-adj-/.test(r.key));
      const body = [String(ps[0].body), ...ps.slice(1).map(p => `${p.title}: ${p.body}`), mJob && mJob.plan && !adj ? mJob.plan : ''].filter(Boolean).map(x => x.trim().replace(/[.\s]*$/, '.')).join(' ').slice(0, 300);
      const ok = await trySend({ ...ps[0], body, key: warn[0].key, type: 'warnings' }, true);
      if (ok && mJob) { await claim(env, uid, b.date, 'morning', 'morning', b.date + '|' + warn[0].key, 'zusammen'); sentKeys.add('morning'); }
      if (ok) for (const r of warn) { if (r !== warn[0]) { await claim(env, uid, b.date, r.key, 'warnings', b.date + '|' + warn[0].key, 'zusammen'); sentKeys.add(r.key); } await del(r.key); r.gone = true; }
      list = list.filter(r => !r.gone);
    }
    for (const row of list) {
      if (Date.now() - row.created_at > 24 * 3600 * 1000) { await env.DB.prepare('DELETE FROM push_queue WHERE user_id = ? AND key = ?').bind(uid, row.key).run(); continue; }
      const job = Object.assign(JSON.parse(row.payload), { key: row.key, type: row.type });
      const isWarn = row.type === 'warnings';
      // Auftrag 47: kein zweiter Ton am Morgen – ein Erfolg wartet dann bis mittags
      if (!isWarn && min < 12 * 60 && (mJob || sentKeys.has('morning'))) continue;
      if (await trySend(job, isWarn) || sentKeys.has(row.key) || (!isWarn && prefs.types[row.type] === false)) await env.DB.prepare('DELETE FROM push_queue WHERE user_id = ? AND key = ?').bind(uid, row.key).run();
    }
  }
  // 2) Geplante Mitteilungen (in der Ruhezeit verfallen sie – Auftrag 33: dann als „geplant, Ruhezeit“ im Protokoll)
  for (const job of due) {
    // schon über dem Tageslimit oder in der Ruhezeit verfallen: nicht später nachholen (die Morgen-Mitteilung steht bis 10 Uhr mehrmals an)
    if (job.type === 'morning' && (sentKeys.has('morning~limit') || sentKeys.has('morning~quiet'))) continue;
    if (!quiet) await trySend(job, false, true);
    else if (!sentKeys.has(job.key) && prefs.types[job.type] !== false) await claim(env, uid, b.date, job.key + '~quiet', job.type, b.date + '|' + job.key, 'quiet');
  }
  return { sent: out, count, quiet, ...(testSent.length ? { tests: testSent } : {}) };
}

/* Warnungen nach dem Abruf bzw. nach Plan-Anpassungen in die Warteschlange legen */
export async function queueAfterImport(env: Env, uid: number, L: any, date: string) {
  const R = C.readinessFor(L.state.trend, L.state.illnessPeriods, date, L.state.settings.readiness);
  const p = L.state.trend.find(x => x.date === date);
  if (C.illnessAt(L.state.illnessPeriods, date) || !C.hasRecovery(p)) return;
  if (p && p.bodyTemp != null && p.bodyTemp >= 0.5) await queueWarning(env, uid, 'warn-temp-' + date, { title: 'Temperatur erhöht', body: `Temperatur +${String(p.bodyTemp).replace('.', ',')} °C. Wirst du krank? Heute kein hartes Training.`, url: './?go=heute' });
  else if (R.level === 2) await queueWarning(env, uid, 'warn-red-' + date, { title: '🔴 Ampel rot', body: (R.reasons.join(', ') || 'Deine Werte sind deutlich schlechter als normal') + '. Heute Ruhe oder ganz locker.', url: './?go=heute' });
}
export async function queueAdjustments(env: Env, uid: number, list: any[], date: string) {
  const changes = (list || []).filter(a => a.type !== 'note');
  if (!changes.length) return;
  await queueWarning(env, uid, 'warn-adj-' + date + '-' + changes[0].id, { title: 'Plan angepasst', body: changes.map(a => a.what).join('; ') + (changes[0].reason ? ' – ' + changes[0].reason : ''), url: './?go=plan' });
}
export async function queueAchievements(env: Env, uid: number, list: any[]) {
  for (const a of list) await env.DB.prepare('INSERT OR IGNORE INTO push_queue (user_id, key, type, payload, created_at) VALUES (?, ?, ?, ?, ?)').bind(uid, a.key, 'achievements', JSON.stringify(a), Date.now()).run();
}
