/* Auftrag 52: Testnutzer und Ziel-Simulation für die Ziel-Abdeckung (auftrag52-zielabdeckung) und den Regel-Prüfer (auftrag52-regeln).
   Personen: Niveau, Alter, Teamsport, fester Wochenaufbau; alle Ziel-Arten als A-Ziel und als B-Ziel vor einem späteren A-Ziel. */
import { defaultProfile } from '../../shared/profile';
import { generatePlan } from '../../shared/plangen';
import { checkGoalCoverage, type CoverIssue } from '../../shared/goalcover';
import type { Goal, GoalType } from '../../shared/goals';

export const TODAY = '2026-12-14';
export const base = { ...defaultProfile(), sex: 'm', weightKg: 72, thresholds: { ...defaultProfile().thresholds, thresholdPaceRunSec: 300, lthrRun: 172, ftp: 230, cssSec: 105 } } as any;
export const PEOPLE: Record<string, any> = {
  erfahren: { ...base, birthYear: 1990, experienceYears: 6, weeklyHours: 10, sports: ['swim', 'bike', 'run', 'strength'], skills: { swimCrawl: 'yes', swimCrawlM: 1500 } },
  einsteiger: { ...base, birthYear: 1995, experienceYears: 0.5, weeklyHours: 5, sports: ['swim', 'bike', 'run'], skills: { swimCrawl: 'some', swimCrawlM: 100 } },
  jugend_fussball: { ...base, birthYear: 2009, experienceYears: 4, weeklyHours: 9, sports: ['swim', 'bike', 'run', 'strength', 'football'], teamSportName: 'Fußball',
    teamSport: { name: 'Fußball', trainingDays: [1], trainingMinutes: 90, gameDays: [5], gameMinutes: 90, seasonFrom: null, seasonTo: '2027-10-31' } },
  ab60: { ...base, birthYear: 1962, experienceYears: 10, weeklyHours: 8, sports: ['swim', 'bike', 'run'], skills: { swimCrawl: 'yes', swimCrawlM: 400 } }
};
export const RACE: Partial<Record<GoalType, number>> = { run_5k: 10, run_10k: 12, run_half: 16, run_marathon: 20, tri_sprint: 12, tri_olympic: 16, tri_middle: 22, tri_long: 30, swim_goal: 10, bike_event: 16, duathlon: 14 };
export const plus = (d: string, w: number) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + w * 7 - 1 - ((x.getUTCDay() + 6) % 7) + 6); return x.toISOString().slice(0, 10); };
export const goal = (type: GoalType, weeks: number, priority: 'A' | 'B', id: string = type): Goal => ({ id, type, name: type, date: plus(TODAY, weeks), priority, ...(type.startsWith('run_') ? { targetTimeSec: null } : {}) } as any);

export type Res = { who: string; goal: string; prio: string; issues: CoverIssue[]; weeks: number; phaseWeeks: Record<string, number>; p: any; goals: Goal[]; plan: any[] };
export const results: Res[] = [];
function run(who: string, p: any, goals: Goal[], label: string, prio: string) {
  const r = generatePlan({ profile: p, goals, today: TODAY, currentWeeklyHours: Math.max(3, p.weeklyHours - 2) });
  const weeks = r.plan.weeks;
  const phaseWeeks: Record<string, number> = {}; weeks.forEach((w: any) => { phaseWeeks[w.phase] = (phaseWeeks[w.phase] || 0) + 1; });
  results.push({ who, goal: label, prio, issues: checkGoalCoverage(weeks, goals, { from: TODAY }), weeks: weeks.length, phaseWeeks, p, goals, plan: weeks });
}

/* alle Pläne erzeugen (etwa 7 s); Ergebnis wird gemerkt */
export function simulate(): Res[] {
  if (results.length) return results;
    for (const [who, p] of Object.entries(PEOPLE)) {
      for (const [t, wk] of Object.entries(RACE) as [GoalType, number][]) {
        if (who === 'einsteiger' && (t === 'tri_long' || t === 'run_marathon' || t === 'tri_middle')) continue;
        const sp = new Set(p.sports); if (t === 'swim_goal' && !sp.has('swim')) continue;
        run(who, p, [goal(t, wk, 'A')], t, 'A');
        // B-Ziel vor einem späteren A-Ziel (wie Halbmarathon vor dem Ironman)
        if (t !== 'tri_long') run(who, p, [goal(t, wk, 'B'), goal('tri_long', wk + 26, 'A', 'A-ziel')], t, 'B');
      }
    }
    // fester Wochenaufbau wie Nutzer 1 (Fußball Mo/Fr, Rad-Qualität Mi, Lauf Do und So)
    const pat = { ...PEOPLE.jugend_fussball, birthYear: 2008, experienceYears: 11, weeklyHours: 15, weekPattern: { slots: [
      { dow: 2, sport: 'swim', role: 'swim' }, { dow: 2, sport: 'strength', role: 'full', min: [30, 30] }, { dow: 3, sport: 'bike', role: 'key', min: [60, 90], restEvery: 2, qualityTo: 6, pin: true },
      { dow: 4, sport: 'run', role: 'easy', min: [40, 50], pin: true }, { dow: 5, sport: 'bike', role: 'easy', min: [30, 40], am: true }, { dow: 6, sport: 'swim', role: 'swim' },
      { dow: 6, sport: 'bike', role: 'long' }, { dow: 6, sport: 'run', role: 'brick', min: [10, 15], every: 3, pin: true }, { dow: 0, sport: 'run', role: 'long', tempoEvery: 2, pin: true }],
      targets: [], hoursByPhase: { base: [6.5, 8], build: [8, 9], specific: [8, 9] }, recoveryRest: [3, 0], longRunStep: 10, testEveryWeeks: 8 } };
    for (const t of ['run_half', 'run_10k', 'tri_olympic'] as GoalType[]) run('wochenaufbau', pat, [goal(t, 16, 'B'), goal('tri_long', 60, 'A', 'A-ziel')], t, 'B');
      return results;
}
