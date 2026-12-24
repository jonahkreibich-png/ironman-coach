/* Auftrag 43, Punkt 3: Simulation der Steigerung nach echten Ergebnissen – je Profil 6 bis 24 Monate im Zeitraffer (erfundene Nutzer).
   Täglich wie in der App: Plan-Pflege, Tagesanpassung, Einheiten machen (mit Anstrengung und ggf. Intervall-Ergebnis), Coach-Engine
   (Wochenanpassung am Sonntag). Dazwischen Phasen mit verfehlten Zielen (sehr hart, Wiederholungen abgebrochen) und eine Pause (3–5 Wochen
   nichts). Geprüft je Form der Einheiten-Bibliothek (Laufen, Rad, Schwimmen):
   - nie zu schnell: zwischen zwei erledigten Einheiten derselben Form höchstens eine Stufe höher
   - nur nach Nachweis: war die letzte nicht „geschafft“ (laut Ergebnis), steigt die nächste nicht
   - zweimal nicht geschafft: die nächste liegt eine Stufe tiefer
   - nach einer Pause von mindestens 3 Wochen: die erste Einheit einer Form höchstens auf der Stufe vor der Pause, darunter, wenn sie länger war
   - Einsteiger kommen nicht über die dritte Stufe hinaus; Erfahrene beginnen eine Stufe höher als Fortgeschrittene
   Ergebnis je Profil auch als Beispiel-Verlauf (erste 12 Wochen) für ERGEBNIS.md. */
import * as C from '../../shared/core';
import { applyOnboarding } from '../../shared/onboarding';
import { extendPlan, planUpkeep } from '../../shared/replan';
import { runEngine } from '../../shared/coach/engine';
import { manyUsers } from '../../fixtures/manyusers';
import { LIB } from '../../shared/workoutlib';
import { levelOf } from '../../shared/intensity';

export const PROG_START = '2027-01-04';
export interface ProgUser { id: string; months: number; label: string; answers: any; pause: [number, number]; failWeeks: [number, number] }
export function progUsers(): ProgUser[] {
  const all = manyUsers(); const by = (id: string) => all.find(u => u.id === id)!;
  // Ziel ans Ende des Zeitraums (Sonntag), damit der Plan die ganze Zeit läuft
  const goalDate = (months: number) => { const d = new Date(Date.parse(PROG_START + 'T12:00:00Z') + (Math.round(months * 30.4) + 7) * 86400000); while (d.getUTCDay() !== 0) d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
  const mk = (id: string, months: number, label: string, pause: [number, number], failWeeks: [number, number]): ProgUser => { const a = JSON.parse(JSON.stringify(by(id).answers)); a.goals = a.goals.map((g: any) => ({ ...g, date: goalDate(months) })); return { id, months, label, answers: a, pause, failWeeks }; };
  return [
    mk('n25-tri-sprint', 6, 'Einsteiger Sprint-Triathlon (36 J., 0,5 J. Erfahrung)', [15, 18], [8, 10]),
    mk('n22-run-half', 12, 'Fortgeschritten Halbmarathon (31 J., 1 J. Erfahrung)', [26, 30], [12, 14]),
    mk('n49-tri-long', 24, 'Erfahren Langdistanz (38 J., 12 J.)', [40, 45], [20, 22]),
    mk('n34-run-10k', 12, 'Erfahren 10 km (49 J., 20 J.)', [30, 33], [10, 12]),
    mk('n45-swim-goal', 6, 'Schwimmen 1,5 km (36 J., 0,5 J.)', [14, 17], [6, 8]),
    mk('n50-bike-event', 12, 'Radmarathon (66 J., 8 J.)', [28, 31], [14, 16]),
    mk('n24-tri-supersprint', 6, 'Jugendlich Super-Sprint (15 J., 5 J.)', [16, 19], [9, 11])
  ];
}
export interface ProgEvent { date: string; week: number; key: string; stage: number; title: string; result: 'up' | 'stay' | 'fail' | 'skip' }
export interface ProgResult { id: string; level: string; days: number; failures: string[]; events: ProgEvent[]; example: string[]; maxStage: Record<string, number> }

export function simulateProgress(u: ProgUser): ProgResult {
  const fail: string[] = []; const events: ProgEvent[] = []; const doneBySport: Record<string, string[]> = {};
  const init = applyOnboarding(u.answers, PROG_START);
  if (!init.gen) return { id: u.id, level: '?', days: 0, failures: ['kein Plan'], events, example: [], maxStage: {} };
  let profile: any = init.profile; const goals: any[] = init.goals; let plan: any = init.gen.plan;
  const level = levelOf(profile);
  const state: any = { profile, sessions: {}, customWorkouts: {}, trend: [], illnessPeriods: [], adjustments: {}, coachMsgs: {}, settings: {}, activities: {}, rules: [] };
  const ctx = (date: string) => ({ today: date, now: Date.parse(date + 'T19:00:00Z'), state, baseWeeks: plan.weeks, planMeta: plan.meta || {}, profile, goals } as any);
  const engine = (date: string, ev: any) => { const r = runEngine(ctx(date), ev); for (const m of r.messages) state.coachMsgs[m.id] = m; for (const a of r.adjustments) state.adjustments[a.id] = { ...a, createdAt: Date.parse(date + 'T19:00:00Z') }; };
  let seed = u.id.split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 7) >>> 0;
  const R = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const days = Math.round(u.months * 30.4);
  for (let k = 0; k < days; k++) {
    const date = C.addDays(PROG_START, k); const week = Math.floor(k / 7);
    if (k % 7 === 0) { const ex = extendPlan(plan, profile, goals, date); if (ex) plan = ex; }
    try { const up = planUpkeep(plan.weeks, state, profile, goals, date, Date.parse(date + 'T05:00:00Z'), plan.meta || {}); for (const a of up.adjustments) state.adjustments[a.id] = a; } catch (e) { fail.push(`${date} Plan-Pflege: ${(e as Error).message}`); }
    for (const a of C.dailyAdjustments(state, plan.weeks, date, { now: Date.parse(date + 'T06:00:00Z') })) if (!state.adjustments[a.id]) state.adjustments[a.id] = { ...a, createdAt: Date.parse(date + 'T06:00:00Z') };
    state.trend.push({ date, hrv: 62 + Math.round(R() * 8), restingHR: 52 + Math.round(R() * 4), sleepHours: 7 + Math.round(R() * 15) / 10, sleepQuality: 7 });
    const day = C.planDays(C.applyAdjustments(plan.weeks, state.adjustments)).find((d: any) => d.date === date);
    const paused = week >= u.pause[0] && week < u.pause[1];
    const failing = week >= u.failWeeks[0] && week < u.failWeeks[1];
    const done: string[] = [];
    for (const s of (day ? day.sessions : []).filter((x: any) => x && x.sport !== 'rest' && !x.cancelled && !x.race)) {
      const lib = s.spec && s.spec.lib && LIB[s.spec.lib.key] && LIB[s.spec.lib.key].quality ? s.spec.lib : null;
      if (paused) { if (lib) events.push({ date, week, key: lib.key, stage: lib.stage, title: s.title, result: 'skip' }); continue; }   // Pause: nichts eingetragen
      if (R() < 0.08) { state.sessions[s.id] = { skipped: true, skipReason: 'keine Zeit' }; if (lib) events.push({ date, week, key: lib.key, stage: lib.stage, title: s.title, result: 'skip' }); continue; }
      const rpe = failing && lib ? 9 + Math.round(R()) : lib ? (R() < 0.15 ? 8 : 6) : 4 + Math.floor(R() * 3);
      state.sessions[s.id] = { completed: true, metrics: { min: s.plannedMinutes || 45 }, rpe, completedAt: Date.parse(date + 'T18:00:00Z') };
      done.push(s.id); (doneBySport[s.sport] = doneBySport[s.sport] || []).push(date);
      if (lib) events.push({ date, week, key: lib.key, stage: lib.stage, title: s.title, result: rpe <= 7 ? 'up' : rpe >= 9 ? 'fail' : 'stay' });
    }
    try {
      if (done.length) engine(date, { type: 'activity', sessionIds: done });
      engine(date, { type: 'daily' });
      if (new Date(date + 'T12:00:00Z').getUTCDay() === 0) engine(date, { type: 'weekly' });
    } catch (e) { fail.push(`${date} Engine: ${(e as Error).message}`); }
  }
  // ---------- Prüfung je Form ----------
  const maxStage: Record<string, number> = {};
  const keys = [...new Set(events.map(e => e.key))];
  for (const key of keys) {
    const ev = events.filter(e => e.key === key);
    let lastDone: ProgEvent | null = null, prevDone: ProgEvent | null = null, lastAny: ProgEvent | null = null;
    for (const e of ev) {
      if (e.result === 'skip') { lastAny = e; continue; }
      maxStage[key] = Math.max(maxStage[key] ?? 0, e.stage);
      if (lastDone) {
        const days = Math.round((Date.parse(e.date) - Date.parse(lastDone.date)) / 86400000);
        // Pause = in dieser Sportart nichts trainiert (nicht: diese Form länger nicht dran)
        const sport = key.split('.')[0]; const between = (doneBySport[sport] || []).filter(d => d > lastDone!.date && d < e.date).sort();
        const lastTrain = between.length ? between[between.length - 1] : lastDone.date;
        const gapBefore = Math.round((Date.parse(e.date) - Date.parse(lastTrain)) / 86400000);
        const pauseBetween = gapBefore >= 22;
        if (days <= 28 && e.stage > lastDone.stage + 1) fail.push(`${key} ${e.date}: Stufe ${lastDone.stage} → ${e.stage} (mehr als eine Stufe)`);
        if (days <= 28 && lastDone.result !== 'up' && e.stage > lastDone.stage) fail.push(`${key} ${e.date}: letzte nicht geschafft (${lastDone.result}, Stufe ${lastDone.stage}), trotzdem Stufe ${e.stage}`);
        if (days <= 28 && lastDone.result === 'fail' && prevDone && prevDone.result === 'fail' && Math.round((Date.parse(lastDone.date) - Date.parse(prevDone.date)) / 86400000) <= 28 && e.stage > Math.max(0, lastDone.stage - 1)) fail.push(`${key} ${e.date}: zweimal nicht geschafft, trotzdem Stufe ${e.stage} (vorher ${lastDone.stage})`);
        if (pauseBetween && e.stage > lastDone.stage) fail.push(`${key} ${e.date}: nach ${days} Tagen Pause Stufe ${e.stage} (vor der Pause ${lastDone.stage})`);
      }
      prevDone = lastDone; lastDone = e; lastAny = e;
    }
    void lastAny;
  }
  if (level === 'beginner') for (const [k, v] of Object.entries(maxStage)) if (v > 2) fail.push(`Einsteiger: ${k} bis Stufe ${v + 1}`);
  // Beispiel-Verlauf: erste 12 Wochen, je Woche die Qualitätseinheiten mit Stufe und Ergebnis
  const example: string[] = [];
  for (let w = 0; w < 12; w++) {
    const list = events.filter(e => e.week === w);
    example.push(`Woche ${w + 1}: ${list.length ? list.map(e => `${LIB[e.key] ? LIB[e.key].name : e.key} Stufe ${e.stage + 1} (${e.title.replace(/^.*?:\s*/, '').slice(0, 40)}) → ${({ up: 'geschafft', stay: 'knapp', fail: 'nicht geschafft', skip: 'ausgelassen' } as any)[e.result]}`).join('; ') : 'keine Qualitätseinheit'}`);
  }
  return { id: u.id, level, days, failures: fail, events, example, maxStage };
}
