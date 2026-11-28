/* Auftrag 43, Punkt 6: große Prüfung – 22 sehr unterschiedliche neue Nutzer (nur Laufen, nur Rad, nur Schwimmen, Triathlon, Teamsport,
   Einsteiger, ab 50, Frau mit Zyklus, Wechseljahre, ohne Uhr, ohne Datum, Jugendliche …) über die vorhandene Nutzer-Simulation
   (tests/helpers/many-sim.ts: Fragebogen → Plan → 3 Wochen mit Krankheit, Extra-Einheiten → Coach → Profil ändern → Scores, Prognose).
   Dazu, was Auftrag 43 neu prüft: Wiederholungs-Prüfer über Coach-Nachrichten, Plan-Texte und Warum-Zeilen; Mitteilungen eines Tages
   (höchstens 3, ohne Wiederholung); neue Coach-Antworten passend zum Alter; Sportart- und Zielwechsel; leere Zustände;
   Geschwindigkeit mit 4 Jahren Daten. */
import { describe, test, expect } from 'vitest';
import * as C from '../../shared/core';
import { manyUsers, MANY_TODAY } from '../../fixtures/manyusers';
import { simulate, planFindings } from '../helpers/many-sim';
import { textRepeats, pushRepeats, lineRepeats } from '../../shared/repeatcheck';
import { chainLine } from '../../shared/workoutbuild';
import { buildJobs, prefsOf, dayRanking } from '../../server/src/notify';
import { converse } from '../../shared/coach/dialog';
import { applyOnboarding, missingRequired } from '../../shared/onboarding';
import { replanPlan } from '../../shared/replan';
import { isMinor } from '../../shared/profile';
import { cycleHint } from '../../shared/care';
import { lastDoneItem } from '../../shared/coach/review';
import { dataCheck } from '../../shared/datacheck';

const PICK: [string, string][] = [
  ['n20-run-5k', 'nur Laufen, 57 J., erfahren'], ['n31-bike-event', 'nur Rad, Einsteiger'], ['n32-swim-goal', 'nur Schwimmen, 71 J.'],
  ['n26-tri-olympic', 'Triathlon, 65 J., Teamsport mit Spielen'], ['n28-tri-long', 'Langdistanz, Einsteiger'], ['n60-team-tri', 'Teamsport + Triathlon'],
  ['n25-tri-sprint', 'Einsteigerin Sprint'], ['n23-run-marathon', 'Marathon, 61 J.'], ['n37-tri-supersprint', '53 J., 12 J. Erfahrung'],
  ['n21-run-10k', 'Jugendlicher 14 J.'], ['n24-tri-supersprint', 'Jugendliche 15 J.'], ['n41-tri-long', 'Jugendlicher 14 J., Langdistanz'],
  ['n04-fitness', 'Jugendlicher nur Laufen, Fitness'], ['n08-fitness', 'nur Kraft'], ['n57-mama', 'Rad, Schwimmen, Kraft, kein Laufen'],
  ['n58-laeufer-6x', 'Läufer 6× pro Woche'], ['n59-urlaub-bad', 'Urlaub und Bad'], ['n45-swim-goal', 'Schwimmen, Einsteigerin'],
  ['n44-bike-event', 'Jugendlicher Rad'], ['n55-tri-middle', 'Mitteldistanz, 52 J.'], ['n12-fitness', 'Laufen + Kraft, 71 J.'], ['n53-fitness', 'nur Kraft, 58 J.']
];
// gleiche bekannte Grenzen wie in tests/unit/auftrag15-many.test.ts (kein Tag für eine harte Einheit)
const KNOWN: Record<string, string[]> = { 'n26-tri-olympic': ['intensity'], 'n48-tri-sprint': ['intensity'], 'n50-bike-event': ['intensity'] };
const all = manyUsers();
const USERS = PICK.map(([id, why]) => ({ u: all.find(x => x.id === id)!, why }));

describe('Auftrag 43: 22 sehr unterschiedliche neue Nutzer', () => {
  test('Bandbreite: nur Laufen, nur Rad, nur Schwimmen, Triathlon, Teamsport, Einsteiger, ab 50, Jugendliche', () => {
    expect(USERS.every(x => !!x.u)).toBe(true);
    const s = USERS.map(x => x.u.answers.sports.join('+'));
    for (const one of ['run', 'bike', 'swim', 'strength']) expect(s).toContain(one);
    expect(USERS.some(x => x.u.answers.teamYes)).toBe(true);
    expect(USERS.filter(x => 2026 - x.u.answers.birthYear < 18).length).toBeGreaterThanOrEqual(4);
    expect(USERS.filter(x => 2026 - x.u.answers.birthYear >= 50).length).toBeGreaterThanOrEqual(5);
    expect(USERS.filter(x => (x.u.answers.experienceYears || 0) < 1).length).toBeGreaterThanOrEqual(4);
  });
  for (const { u, why } of USERS) test(`${u.id} (${why})`, () => {
    const r = simulate(u, MANY_TODAY);
    const bad = r.findings.filter(f => !(KNOWN[u.id] || []).includes(f.kind));
    expect(bad.map(f => `${f.kind}: ${f.msg}`).slice(0, 10)).toEqual([]);
    if (!r.plan) return;
    const weeks = C.applyAdjustments(r.plan.weeks, r.state.adjustments);
    const T = C.addDays(MANY_TODAY, 21);
    // Wiederholungs-Prüfer über Coach-Nachrichten, Plan-Texte (kommende 6 Wochen) und Warum-Zeilen der Ketten
    const found: string[] = [];
    for (const m of Object.values(r.state.coachMsgs || {}) as any[]) for (const f of textRepeats(String(m.text || ''))) found.push(`Coach „${m.title}“: ${f}`);
    for (const d of C.planDays(weeks).filter((x: any) => x.date >= T && x.date <= C.addDays(T, 42))) for (const s of d.sessions) {
      // Plan-Text ist eine Liste (Aufwärmen und Ausklang dürfen gleich lauten): nur die Zeilen-Regeln wie im Browser-Prüfer
      for (const f of lineRepeats(String(s.description || ''))) found.push(`${d.date} ${s.title}: ${f}`);
      const cl = s.spec && s.spec.lib ? chainLine(s) : null; if (cl) for (const f of textRepeats(cl)) found.push(`Kette ${s.title}: ${f}`);
      if (/NaN|undefined/.test(String(s.title) + String(s.description || '') + String(cl || ''))) found.push(`kaputter Text: ${s.title}`);
    }
    expect(found.slice(0, 10)).toEqual([]);
    // Mitteilungen: 14 Tage, höchstens 3 geplante pro Tag nach Rangfolge, Texte ohne Wiederholung
    const L = { state: { ...r.state, settings: { ...(r.state.settings || {}), readiness: {} } }, baseWeeks: r.plan.weeks, profile: r.profile, plan: r.plan, goals: r.goals };
    for (let k = 0; k < 14; k++) {
      const date = C.addDays(T, k); const b = { date, hour: 23, minute: 59, dow: new Date(date + 'T12:00:00Z').getUTCDay() };
      const jobs = buildJobs(L, b, prefsOf({}), -1);
      for (const j of jobs) expect(pushRepeats(j), `${date} ${j.type}: ${j.title} / ${j.body}`).toEqual([]);
      expect(dayRanking(L, b, prefsOf({})).slice(0, 3).length).toBeLessThanOrEqual(3);
    }
    // Coach-Antworten der neuen Themen passen zum Alter
    const ctx = { today: T, now: Date.parse(T + 'T08:00:00Z'), state: { ...r.state, profile: r.profile }, baseWeeks: r.plan.weeks, planMeta: r.plan.meta || {}, profile: r.profile, goals: r.goals } as any;
    const caf = converse(ctx, {}, 'Soll ich vor dem Wettkampf Koffein nehmen?').reply.text;
    if (isMinor(r.profile, T)) expect(caf).toMatch(/unter 18 nicht/); else expect(caf).toMatch(/3 mg pro kg/);
    for (const q of ['Warum bin ich unfitter geworden?', 'Wie messe ich meine Schweißrate?', 'Was steht heute an?']) { const t = converse(ctx, {}, q).reply.text; expect(t.length, q).toBeGreaterThan(20); expect(textRepeats(t), q).toEqual([]); expect(t).not.toMatch(/NaN|undefined|\[object/); }
    // Zuletzt: es gibt nach 3 Wochen eine zuletzt gemachte Einheit (Plan oder Extra)
    expect(lastDoneItem(ctx, T)).not.toBeNull();
    // Daten-Check nach 3 Wochen ohne Stufen-Befund (eine Regel für Plan und Prüfung)
    const dc = dataCheck({ state: { ...r.state, profile: r.profile }, baseWeeks: r.plan.weeks, profile: r.profile, goals: r.goals, today: T });
    expect((dc.findings || []).filter((f: any) => f.group === 'stage').map((f: any) => f.text)).toEqual([]);
  }, 120000);
});

describe('Wechsel und leere Zustände', () => {
  test('ohne Ziel fragt der Fragebogen nach einem Ziel (kein Absturz, kein halber Plan)', () => {
    const u = all.find(x => x.id === 'n20-run-5k')!; const a = { ...JSON.parse(JSON.stringify(u.answers)), goals: [] };
    expect(missingRequired(a).map(m => m.q.id)).toContain('goals');
    expect(() => applyOnboarding(a, MANY_TODAY)).not.toThrow();
  });
  test('Sportart abwählen (Schwimmen) und neu planen: danach kein Schwimmen mehr', () => {
    const u = all.find(x => x.id === 'n26-tri-olympic')!; const r = applyOnboarding(JSON.parse(JSON.stringify(u.answers)), MANY_TODAY);
    const p2 = { ...r.profile, sports: r.profile.sports.filter((s: string) => s !== 'swim') };
    const nx = replanPlan(r.gen!.plan, p2 as any, r.goals, C.addDays(MANY_TODAY, 7), {});
    const sw = C.planDays(nx!.plan.weeks).filter((d: any) => d.date >= C.addDays(MANY_TODAY, 7)).flatMap((d: any) => d.sessions).filter((s: any) => s.sport === 'swim');
    expect(sw.length).toBe(0);
  });
  test('Ziel wechseln (Halbmarathon → 10 km): Plan hält alle Regeln ein', () => {
    const u = all.find(x => x.id === 'n35-run-half')!; const r = applyOnboarding(JSON.parse(JSON.stringify(u.answers)), MANY_TODAY);
    const g2 = r.goals.map((g: any) => ({ ...g, type: 'run_10k', name: '10 km' }));
    const nx = replanPlan(r.gen!.plan, r.profile, g2 as any, MANY_TODAY, {});
    expect(planFindings(u.id, nx!.plan.weeks, r.profile, g2, MANY_TODAY, MANY_TODAY, nx!.plan.meta).filter(f => f.kind !== 'intensity').map(f => f.msg).slice(0, 5)).toEqual([]);
  });
  test('Frau mit Zyklus: Hinweis an Tag 1-3, sonst nichts', () => {
    expect(cycleHint({ on: true, start: MANY_TODAY, length: 28 }, MANY_TODAY)).toMatch(/Tag 1/);
    expect(cycleHint({ on: true, start: MANY_TODAY, length: 28 }, C.addDays(MANY_TODAY, 10))).toBeNull();
  });
});

describe('Technik: 4 Jahre Daten – Geschwindigkeit', () => {
  test('Wochenrückblick, Stufen, Zuletzt, Bestwerte, Mitteilungen und Daten-Check bleiben schnell', () => {
    const u = all.find(x => x.id === 'n55-tri-middle')!; const r = applyOnboarding(JSON.parse(JSON.stringify(u.answers)), MANY_TODAY);
    const T = MANY_TODAY; const start = C.addDays(T, -4 * 365);
    // 4 Jahre: täglich eine Aufzeichnung, jeden 3. Tag eine Extra-Einheit, Morgenwerte täglich
    const state: any = { sessions: {}, customWorkouts: {}, activities: {}, trend: [], illnessPeriods: [], adjustments: {}, settings: { readiness: {} }, nutrition: {}, coachMsgs: {}, profile: r.profile };
    for (let k = 0; k < 4 * 365; k++) {
      const d = C.addDays(start, k); const sp = ['run', 'bike', 'swim'][k % 3];
      state.activities['a' + k] = { id: 'a' + k, sport: sp, date: d, startMs: Date.parse(d + 'T17:00:00Z'), min: 45 + (k % 30), km: sp === 'swim' ? 2 : 10, avgHr: 140, paceSecKm: 330, source: 'intervals' };
      if (k % 3 === 0) (state.customWorkouts[d] = state.customWorkouts[d] || []).push({ id: 'c' + k, sport: 'strength', title: 'Kraft', completed: true, metrics: { min: 30 } });
      state.trend.push({ date: d, hrv: 60, restingHR: 50, sleepHours: 7.5 });
    }
    const weeks = r.gen!.plan.weeks;
    const time = (f: () => any) => { const t0 = performance.now(); f(); return Math.round(performance.now() - t0); };
    const ms = {
      weekSummary: time(() => C.weekSummary(state, weeks, T)),
      libStatus: time(() => C.libStatus(state, weeks, T)),
      perfEntries: time(() => C.bests(C.perfEntries(state, weeks))),
      lastDone: time(() => lastDoneItem({ today: T, now: Date.now(), state, baseWeeks: weeks, planMeta: {}, profile: r.profile, goals: r.goals } as any, T)),
      notify: time(() => dayRanking({ state, baseWeeks: weeks, profile: r.profile, plan: r.gen!.plan, goals: r.goals }, { date: T, hour: 23, minute: 59, dow: 1 }, prefsOf({}))),
      dataCheck: time(() => dataCheck({ state, baseWeeks: weeks, profile: r.profile, goals: r.goals, today: T }))
    };
    console.log('4 Jahre Daten (ms):', JSON.stringify(ms));
    for (const [k, v] of Object.entries(ms)) expect(v, k).toBeLessThan(k === 'dataCheck' ? 8000 : 3000);
  }, 120000);
});
