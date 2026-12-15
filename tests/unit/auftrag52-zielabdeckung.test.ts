/* Auftrag 52, Teil 2: Ziel-Abdeckungs-Prüfer über viele Testnutzer (Niveau, Alter, Teamsport, fester Wochenaufbau) und alle Ziel-Arten,
   A- und B-Ziel (B vor einem späteren A-Ziel). Je Regel und Phase: Anteil bestanden. Läuft im vollen Pflichtlauf mit (normale Logik-Tests). */
import { describe, expect, test } from 'vitest';
import { generatePlan } from '../../shared/plangen';
import { COVER_RULES } from '../../shared/goalcover';
import { PEOPLE, TODAY, goal, simulate, type Res } from '../helpers/goal-people';
import { focusText } from '../../shared/plangen';
import { goalPlanOffer, replanPlan } from '../../shared/replan';
import type { Goal, GoalType } from '../../shared/goals';

describe('Ziel-Abdeckung (Simulation vieler Testnutzer)', () => {
  let results: Res[] = [];
  test('Plan je Person × Ziel × Priorität erzeugen und prüfen', () => {
    results = simulate();
    expect(results.length).toBeGreaterThan(60);
  });

  test('Ergebnis je Regel: Anteil der Pläne ohne Fund (Liste im Log)', () => {
    const rows: string[] = [];
    for (const rule of Object.keys(COVER_RULES)) {
      const bad = results.filter(r => r.issues.some(i => i.rule === rule));
      rows.push(`${rule}: ${Math.round((1 - bad.length / results.length) * 100)} % bestanden (${bad.length}/${results.length} mit Fund)${bad.length ? ' – z. B. ' + bad.slice(0, 3).map(b => `${b.who}/${b.goal}/${b.prio}: ${b.issues.find(i => i.rule === rule)!.msg}`).join(' | ') : ''}`);
    }
    // eslint-disable-next-line no-console
    console.log('ZIELABDECKUNG\n' + rows.join('\n'));
    const fails = results.flatMap(r => r.issues.map(i => `${r.who}/${r.goal}/${r.prio}: ${i.msg}`));
    if (fails.length) console.log('FUNDE\n' + fails.join('\n'));
    // Untergrenze je Regel (Stand Auftrag 53: brick 100, goalKey 99): darf nicht sinken. Die restlichen Funde stehen mit Grund im ERGEBNIS.
    const FLOOR: Record<string, number> = { goalKey: 99, goalPriority: 100, brick: 100, focusGoal: 100, taperLen: 100, longShare: 84, racePace: 100 };
    for (const rule of Object.keys(COVER_RULES)) {
      const ok = Math.round((1 - results.filter(r => r.issues.some(i => i.rule === rule)).length / results.length) * 100);
      expect(ok, rule).toBeGreaterThanOrEqual(FLOOR[rule] ?? 100);
    }
  });

  test('Wochen-Schwerpunkt: vor einem Laufziel nie „Koppeltraining“, vor Triathlon schon', () => {
    for (const t of ['run_5k', 'run_10k', 'run_half', 'run_marathon'] as GoalType[]) for (const ph of ['base', 'build', 'specific', 'taper', 'race'] as any[]) expect(focusText(ph, t)).not.toMatch(/Koppel/);
    expect(focusText('specific', 'run_half')).toContain('Halbmarathon-Tempo');
    expect(focusText('specific', 'tri_olympic')).toContain('Koppeltraining');
  });

  /* Fehlerart: Vorschlag kehrt nach „Übernehmen“ sofort zurück (im Browser-Test gefunden: 3. Lauf ohne echten Nutzen wurde weiter angeboten) */
  test('Ziel-Vorschlag: nach dem Übernehmen jeder Variante kein neuer Vorschlag, keine Variante ohne Verbesserung', () => {
    const p: any = { ...PEOPLE.jugend_fussball, birthYear: 2008, experienceYears: 11, weeklyHours: 15, weekPattern: { slots: [
      { dow: 2, sport: 'swim', role: 'swim' }, { dow: 3, sport: 'bike', role: 'key', min: [60, 90], restEvery: 2, pin: true },
      { dow: 4, sport: 'run', role: 'easy', min: [40, 50], pin: true, qualityFrom: '2027-03-01' }, { dow: 6, sport: 'swim', role: 'swim' },
      { dow: 6, sport: 'bike', role: 'long' }, { dow: 0, sport: 'run', role: 'long', tempoFrom: '2027-03-01', pin: true }],
      targets: [], hoursByPhase: { base: [6.5, 8], build: [8, 9], specific: [8, 9] }, recoveryRest: [3, 0], longRunStep: 10 } };
    const goals = [goal('run_half', 16, 'B'), goal('tri_long', 40, 'A', 'A-ziel')];
    const plan = generatePlan({ profile: p, goals, today: TODAY, currentWeeklyHours: 12 }).plan;
    const o = goalPlanOffer(plan, p, goals, TODAY, {});
    expect(o).not.toBeNull();
    for (const v of o!.variants) {
      expect(v.issues, v.key).toBeLessThan(o!.before);
      expect(v.lines.length, v.key).toBeGreaterThan(0);
      const r = replanPlan(plan, v.profile, goals, TODAY, {})!;
      expect(goalPlanOffer(r.plan, v.profile, goals, TODAY, {}), v.key).toBeNull();
    }
  });

});
