/* Auftrag 53, Punkt 5 (Mutationstest): Referenz-Ergebnis für Plan, Scores und Prognose. 10 feste Test-Nutzer (ein Daten-Fall je Nutzer:
   Rolle ohne Watt, Smart-Trainer, wenige Daten, Ausreißer, Pause, Test, Laufband, GPS-Fehler, ohne Puls, Wattmesser) – ihr Plan, alle
   Scores mit Teilen, Etappenzielen und „Warum?“-Zeilen, die Gesamt-Form und die Prognose stehen in __golden__/auftrag53-referenz.json.
   Ändert sich eine Rechnung absichtlich: `npx vitest run tests/unit/auftrag53-referenz.test.ts -u`, dann den Unterschied in der Datei
   lesen (eine Zeile je Woche bzw. Wert) und mit Grund committen. Unabsichtliche Änderungen fallen so sofort auf. */
import { describe, test, expect } from 'vitest';
import * as C from '../../shared/core';
import { ctlToWeekMin, TSS_PER_HOUR, generatePlan } from '../../shared/plangen';
import { sportScores, formScore, estimatesAt, legacyActivities } from '../../shared/scores';
import { prognosis, trendHistory } from '../../shared/prognosis';
import { mainGoal } from '../../shared/goals';
import { chosenSports } from '../../shared/sports';
import { manyUsers20, MANY20_TODAY } from '../../fixtures/users20';
import { simulate17 } from '../helpers/many17';
import { deviceActivities } from '../helpers/many19';
import { simulate as goalPlans, TODAY as GP_TODAY } from '../helpers/goal-people';

const r4 = (x: any): any => typeof x === 'number' ? Math.round(x * 1e4) / 1e4 : Array.isArray(x) ? x.map(r4) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).filter(([, v]) => typeof v !== 'function').map(([k, v]) => [k, r4(v)])) : x;
const USERS = manyUsers20().filter((_, i) => i % 10 === Math.floor(i / 10) * 2 % 10 || i % 10 === (Math.floor(i / 10) * 2 + 1) % 10);

/** eine Zeile je Woche: Phase, Erholung, je Tag Sportart, Minuten und Art (r45:easy+s30) */
const weekLines = (weeks: any[], n: number) => weeks.slice(0, n).map((w: any) => `${w.startDate} ${w.phase || ''}${w.isRecoveryWeek ? ' R' : ''}: ` + w.days.map((d: any) => (d.sessions || []).filter((x: any) => x.sport !== 'rest').map((x: any) => `${x.sport[0]}${x.plannedMinutes || 0}${x.spec && x.spec.kind ? ':' + x.spec.kind : ''}${x.indoor ? 'i' : ''}`).join('+') || '-').join(' '));

function summary(u: any) {
  const s = simulate17(u, MANY20_TODAY, {});
  if (!s.plan) return { id: u.id, plan: null };
  const T = s.today; const profile = s.profile;
  // dazu ein Wettkampf (zählt anders) und die Einheiten aus dem Plan (eingetragen, ohne Uhr)
  const race: any = { id: u.id + '-race', sport: 'run', date: C.addDays(T, -10), startMs: 0, source: 'manual', sources: ['manual'], laps: [], indoor: false, name: 'Halbmarathon', race: true, min: 100, km: 21.1, speedKmh: 12.7 };
  const legacy = legacyActivities({ ...s.state, profile }, s.plan.weeks, profile);
  const acts = [...deviceActivities(u, profile, C.addDays(MANY20_TODAY, -56), C.addDays(T, -1), s.state), race];
  const goal = mainGoal(s.goals, T);
  const sp = (['swim', 'bike', 'run', 'strength'] as const).filter(x => chosenSports(profile).includes(x));
  const inp: any = { today: T, activities: acts, trend: s.state.trend || [], illness: s.state.illnessPeriods || [], profile, goal };
  const scores = sportScores(inp, sp.length ? [...sp] : ['run']).map(x => ({ sport: x.sport, score: x.score, measured: x.measured, confidence: x.confidence, level: x.level, range: x.range,
    trend: x.trend.map(t => t.score), why: x.why, gains: x.gains, reached: x.reached,
    parts: x.parts.map((p: any) => ({ key: p.key, label: p.label, raw: p.raw, score: p.score, weight: p.weight, value: p.value, marks: (p.marks || []).map((m: any) => [m.kind, m.raw, m.text, m.done]) })) }));
  const form = formScore(inp);
  const est = estimatesAt(inp, T);
  const prog = goal ? prognosis(goal, est, { today: T, history: trendHistory(d => estimatesAt(inp, d), T), profile } as any) : null;
  const plan = weekLines(s.plan.weeks, 30);
  const leg = legacy.map((a: any) => [a.date, a.sport, a.name, a.min, a.km, a.avgHr, a.zone, a.efficiency, a.tss].filter(x => x != null).join(' '));
  return r4({ id: u.id, case: u.case, plan, scores, form, prog, legacy: leg });
}

describe('Referenz: Plan, Scores, Prognose (10 Test-Nutzer)', () => {
  test('Umrechnung Fitness → Wochenminuten', () => {
    expect(TSS_PER_HOUR).toBe(50);
    expect(ctlToWeekMin(50)).toBe(420); expect(ctlToWeekMin(30)).toBe(252);
  });
  test('10 Nutzer, alle 10 Daten-Fälle', () => { expect(USERS.length).toBe(10); expect(new Set(USERS.map(u => u.case)).size).toBe(10); });
  test.each(USERS.map(u => [u.id, u] as const))('%s: wie die Referenz', async (id, u) => {
    const s = summary(u);
    await expect(JSON.stringify(s, null, 1)).toMatchFileSnapshot(`./__golden__/auftrag53-referenz-${id}.json`);
  }, 120000);
});

describe('Referenz: 82 Ziel-Pläne (alle Zielarten, A und B, fester Wochenaufbau)', () => {
  test('wie die Referenz', async () => {
    const all = goalPlans().map(r => `## ${r.who}/${r.goal}/${r.prio}\n` + weekLines(r.plan, 40).join('\n')).join('\n');
    await expect(all).toMatchFileSnapshot('./__golden__/auftrag53-referenz-zielplaene.txt');
  }, 300000);
});

describe('Referenz: Erklärung des Plans (fester Wochenaufbau und ein Plan je Zielart)', () => {
  test('wie die Referenz', async () => {
    const seen = new Set<string>();
    const pick = goalPlans().filter(r => r.who === 'wochenaufbau' || (r.prio === 'A' && !seen.has(r.goal) && seen.add(r.goal)));
    const out = pick.map(r => { const g = generatePlan({ profile: r.p, goals: r.goals, today: GP_TODAY, currentWeeklyHours: Math.max(3, r.p.weeklyHours - 2) });
      return `## ${r.who}/${r.goal}/${r.prio}\n` + [...g.summary, ...((g.plan.meta && g.plan.meta.explain) || [])].join('\n'); }).join('\n');
    expect(out).toMatch(/Rad \(/);   // fester Wochenaufbau wird erklärt
    await expect(out).toMatchFileSnapshot('./__golden__/auftrag53-referenz-erklaerung.txt');
  }, 300000);
});
