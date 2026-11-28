/* Auftrag 43, Punkt 1 (Vorschlag G): Simulation der Mitteilungen – 30 sehr unterschiedliche Testnutzer × 8 Wochen mit dem echten
   5-Minuten-Lauf (server/src/notify.ts) auf einer Test-Datenbank. Zeitraum über die Zeitumstellung im März.
   Personen: mit Uhr (Aufzeichnungen zu festen Zeiten, früh oder abends), mit Uhr aber unregelmäßig, ohne Uhr, mit eingetragenen Uhrzeiten,
   mit und ohne Essens-Einträge, mit Krankheit, mit Wettkampf im Zeitraum, mit „Inhalte ausblenden“.
   Geprüft: höchstens 3 pro Tag (Gesundheits-Warnungen ausgenommen), nichts in der Ruhezeit, jede Mitteilung höchstens einmal, keine gleiche
   Botschaft an Folgetagen, Text ohne Wiederholung (shared/repeatcheck.ts), Zeit sinnvoll (Erinnerung vor der Einheit nur mit bekannter
   Uhrzeit, etwa 1 h vorher und vor dem Erledigen; „Wie war's?“ nur mit offener Einheit; Vorabend nur vor bekannt früher Einheit mit
   stimmiger Bettzeit), Inhalt stimmt („Genug gegessen?“ nur für Nutzer mit Essens-Einträgen, Sperrbildschirm ohne Werte). */
import fs from 'node:fs';
import path from 'node:path';
import * as C from '../../shared/core';
import { applyOnboarding } from '../../shared/onboarding';
import { manyUsers } from '../../fixtures/manyusers';
import { notifyTick, setPushOverride, prefsOf, logsFood, inQuiet, queueAfterImport } from '../../server/src/notify';
import { berlinParts } from '../../server/src/store';
import { withTz } from '../../server/src/tz';
import { pushRepeats, normText } from '../../shared/repeatcheck';
import { sleepNeed } from '../../shared/profile';
// @ts-ignore
import { D1Shim } from '../../server/test/d1-shim.mjs';

export const PUSH_T0 = '2027-03-01';   // Montag; 8 Wochen bis 25.04., Zeitumstellung am 28.03.
export const PUSH_DAYS = 56;
const MIG = path.resolve(__dirname, '../../server/migrations');
function env() {
  const db = new D1Shim(); fs.readdirSync(MIG).filter(f => f.endsWith('.sql')).sort().forEach(f => db.db.exec(fs.readFileSync(path.join(MIG, f), 'utf8')));
  db.db.exec(`INSERT INTO devices (id, user_id, name, token_hash, created_at, last_seen) VALUES ('d1', 1, 'iPhone', 'h', ${Date.now()}, ${Date.now() + 365 * 86400000}); INSERT INTO push_subs (id, user_id, device_id, endpoint, p256dh, auth, created_at) VALUES ('p1', 1, 'd1', 'https://push.example/x', 'k', 'a', 1);`);
  return { DB: db, TOKEN_KEY: 'k', ALLOWED_ORIGINS: '', VAPID_PRIVATE_JWK: 'x' } as any;
}
const rnd = (seed: number) => () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const hm = (m: number) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
const toM = (s: string) => { const m = /(\d{2}):(\d{2})/.exec(s); return m ? +m[1] * 60 + +m[2] : null; };

export interface PushSimUser { id: string; label: string; answers: any; persona: { watch: 'early' | 'evening' | 'irregular' | 'none'; manualTime: boolean; food: boolean; hide: boolean; race: boolean; ill: boolean } }
export function pushUsers(): PushSimUser[] {
  const all = manyUsers();
  const pick = all.filter((_, i) => i % 2 === 0).slice(0, 30);
  const W = ['early', 'evening', 'irregular', 'none'] as const;
  return pick.map((u, i) => ({ id: u.id, label: u.label, answers: u.answers, persona: { watch: W[i % 4], manualTime: i % 5 === 1, food: i % 3 === 0, hide: i % 7 === 0, race: i % 6 === 0, ill: !!u.ill } }));
}
export interface PushSimResult { id: string; days: number; ticks: number; sent: number; byType: Record<string, number>; failures: string[]; maxPerDay: number }

export async function simulatePush(u: PushSimUser): Promise<PushSimResult> {
  const fail: string[] = []; const byType: Record<string, number> = {};
  const r = applyOnboarding(u.answers, PUSH_T0);
  if (!r.gen) return { id: u.id, days: 0, ticks: 0, sent: 0, byType, failures: ['kein Plan'], maxPerDay: 0 };
  const profile: any = r.profile; const plan = r.gen.plan;
  const goals: any[] = [...r.goals];
  if (u.persona.race) goals.push({ id: 'race-b', type: 'run_10k', name: 'Frühlingslauf', date: C.addDays(PUSH_T0, 30), priority: 'B' });
  const R = rnd(u.id.split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 11));
  const state: any = { sessions: {}, customWorkouts: {}, trend: [], illnessPeriods: [], adjustments: {}, coachMsgs: {}, activities: {}, nutrition: {}, weekNotes: {},
    settings: { readiness: {}, notify: u.persona.hide ? { hideContent: true } : {} }, profile };
  const L: any = { plan, baseWeeks: plan.weeks, planMeta: plan.meta || {}, profile, goals, state, nutritionProfile: null };
  const prefs = prefsOf(state.settings);
  const E = env();
  let cur: any[] = [];
  setPushOverride(async (_s, body) => { cur.push(body); return { ok: true, status: 201 }; });
  const habit = (date: string, sport: string) => { const dw = new Date(date + 'T12:00:00Z').getUTCDay(); return u.persona.watch === 'early' ? 6 * 60 + 15 + (dw % 2) * 15 : u.persona.watch === 'evening' ? 17 * 60 + 30 + (sport === 'swim' ? 60 : 0) : 6 * 60 + Math.floor(R() * 14 * 60); };
  const prevBodies: Record<string, { day: string; body: string }> = {};
  let ticks = 0, sent = 0, maxPerDay = 0;
  try {
    for (let k = 0; k < PUSH_DAYS; k++) {
      const date = C.addDays(PUSH_T0, k);
      if (u.persona.ill && k === 20) state.illnessPeriods.push({ id: 'ill', start: date, end: null, note: 'Erkältung' });
      if (u.persona.ill && k === 24) state.illnessPeriods[0].end = date;
      if (R() < 0.85) state.trend.push({ date, hrv: 60 + Math.round(R() * 12), restingHR: 52 + Math.round(R() * 6), sleepHours: 6.5 + Math.round(R() * 20) / 10, ...(R() < 0.03 ? { bodyTemp: 0.6 } : {}) });
      const foodLate = u.persona.food && R() < 0.4;   // an manchen Tagen erst abends eingetragen (dann kann um 18 Uhr „Genug gegessen?“ kommen)
      if (u.persona.food && !foodLate && R() < 0.8) state.nutrition[date] = { kcal: 1200 + Math.round(R() * 1500) };
      const weeks = C.applyAdjustments(plan.weeks, state.adjustments);
      const day = C.planDays(weeks).find((d: any) => d.date === date);
      const list = (day ? day.sessions : []).filter((s: any) => s.sport !== 'rest' && !s.cancelled);
      // Ereignisse des Tages: Uhrzeit eintragen (morgens), erledigen/auslassen zu einer Uhrzeit
      const events: { at: number; fn: () => void }[] = [];
      for (const s of list) {
        const start = habit(date, s.sport); const x = R();
        if (u.persona.manualTime && R() < 0.6) state.sessions[s.id] = { ...(state.sessions[s.id] || {}), time: hm(Math.min(20 * 60, start)) };
        const sick = !!C.illnessAt(state.illnessPeriods, date);
        if (x < 0.72 && !sick) {
          const end = start + (s.plannedMinutes || 45) + Math.floor(R() * 90);
          events.push({ at: Math.min(23 * 60, end), fn: () => {
            state.sessions[s.id] = { ...(state.sessions[s.id] || {}), completed: true, metrics: { min: s.plannedMinutes || 45 }, rpe: 4 };
            if (u.persona.watch !== 'none') { const id = 'act-' + s.id; state.activities[id] = { id, sport: s.sport === 'strength' ? 'strength' : s.sport, date, startMs: Date.parse(date + 'T00:00:00Z') + (start - (date >= '2027-03-28' ? 120 : 60)) * 60000, min: s.plannedMinutes || 45, sessionId: s.id }; state.sessions[s.id].activityId = id; }
          } });
        } else if (x < 0.85 || sick) events.push({ at: 12 * 60 + Math.floor(R() * 8 * 60), fn: () => { state.sessions[s.id] = { ...(state.sessions[s.id] || {}), skipped: true }; } });
        // sonst bleibt sie offen
      }
      if (foodLate) events.push({ at: 20 * 60 + 30, fn: () => { state.nutrition[date] = { kcal: 2100 }; } });
      events.sort((a, b) => a.at - b.at);
      // Ticks: alle 15 min echter Zeit von 04:00 bis 23:45 Ortszeit (Berlin, auch über die Zeitumstellung)
      const dayStart = Date.parse(date + 'T00:00:00Z') - (date >= '2027-03-28' ? 2 : 1) * 3600000;
      const counted: any[] = []; const seenTags = new Set<string>();
      for (let t = dayStart + 4 * 3600000; t < dayStart + 24 * 3600000; t += 15 * 60000) {
        const b = await withTz('Europe/Berlin', async () => berlinParts(t));
        if (b.date !== date) continue;
        const min = b.hour * 60 + b.minute;
        while (events.length && events[0].at <= min) events.shift()!.fn();
        cur = [];
        // Zustand vor dem Lauf merken (für die Prüfung „vor dem Erledigen“ bzw. „offen“)
        const openBefore = list.filter((s: any) => !(state.sessions[s.id] || {}).completed && !(state.sessions[s.id] || {}).skipped).map((s: any) => s.id);
        // wie im Server: morgens nach den Werten Warnungen (Temperatur, rote Ampel) in die Warteschlange
        if (b.hour === 7 && b.minute === 0) await withTz('Europe/Berlin', async () => { await queueAfterImport(E, 1, L, date); });
        await withTz('Europe/Berlin', async () => { await notifyTick(E, 1, { berlin: b, state: L, now: t }); });
        ticks++;
        for (const m of cur) {
          sent++; const type = String(m.tag).replace(/-.*$/, ''); byType[type] = (byType[type] || 0) + 1;
          const where = `${u.id} ${date} ${hm(min)} ${m.tag}`;
          if (seenTags.has(m.tag)) fail.push(`${where}: doppelt`); seenTags.add(m.tag);
          if (inQuiet(prefs, min, b.dow)) fail.push(`${where}: in der Ruhezeit`);
          for (const f of pushRepeats(m)) fail.push(`${where}: ${f} („${m.title}“ / „${m.body}“)`);
          if (!/^warn-(temp|red)-/.test(m.tag)) counted.push(m);
          if (u.persona.hide && /^(morning|food|warn-)/.test(m.tag) && /HFV|kcal|°C|🔴|🟡|🟢|Ampel heute/.test(m.title + ' ' + m.body)) fail.push(`${where}: Gesundheitswert trotz „ausblenden“`);
          if (m.tag.startsWith('pre-')) {
            const sid = m.tag.slice(4); const s = list.find((x: any) => x.id === sid);
            if (!s) fail.push(`${where}: Einheit nicht heute`);
            else if (!openBefore.includes(sid)) fail.push(`${where}: Einheit schon erledigt/ausgelassen`);
            const tm = toM(m.title);
            if (tm != null && !(tm - min >= 30 && tm - min <= 75)) fail.push(`${where}: nicht etwa 1 h vor ${hm(tm)}`);
            if (u.persona.watch === 'none' && !u.persona.manualTime && !/vor der Schule/i.test((s && s.title + ' ' + (s.description || '')) || '') && !C.sessionTime(s, state.sessions[sid])) fail.push(`${where}: Zeit unbekannt, trotzdem Erinnerung`);
          }
          if (m.tag === 'evening' && !openBefore.length) fail.push(`${where}: „Wie war's?“ ohne offene Einheit`);
          if (m.tag === 'food' && !logsFood(state, date)) fail.push(`${where}: Essen-Hinweis, obwohl nie eingetragen`);
          if (m.tag.startsWith('eve-') && !u.persona.hide) {
            const st = toM(m.title); const w = /Aufstehen etwa (\d{2}:\d{2})/.exec(m.body); const bd = /gegen (\d{2}:\d{2}) ins Bett \(etwa ([\d,]+) h/.exec(m.body);
            if (st == null || st >= 9 * 60) fail.push(`${where}: Vorabend ohne frühe Uhrzeit`);
            if (w && bd) { const need = parseFloat(bd[2].replace(',', '.')); const diff = (toM(w[1])! - toM(bd[1])! + 1440) % 1440; if (Math.abs(diff - need * 60) > 15) fail.push(`${where}: Bettzeit passt nicht (${bd[1]} → ${w[1]}, ${need} h)`); const [lo, hi] = sleepNeed(profile, date); if (need < lo || need > hi) fail.push(`${where}: Schlafbedarf ${need} h passt nicht zum Alter`); }
          }
          // keine gleiche Botschaft an Folgetagen (gleiche Art)
          const h = prevBodies[type];
          if (h && h.day === C.addDays(date, -1) && normText(h.body) === normText(m.body) && !m.tag.startsWith('warn')) fail.push(`${where}: gleicher Text wie gestern: „${m.body}“`);
          prevBodies[type] = { day: date, body: m.body };
        }
      }
      maxPerDay = Math.max(maxPerDay, counted.length);
      if (counted.length > 3) fail.push(`${u.id} ${date}: ${counted.length} Mitteilungen (${counted.map(m => m.tag).join(', ')})`);
    }
  } finally { setPushOverride(null); }
  return { id: u.id, days: PUSH_DAYS, ticks, sent, byType, failures: fail, maxPerDay };
}
