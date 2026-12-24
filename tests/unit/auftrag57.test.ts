/* Auftrag 57: Intervalle nach Leistung (Stand je Familie), Hauptteil gemacht?, eine Schwelle, Pausen ersetzen, Zähler, Texte.
   Jeder Test prüft eine ganze Fehlerart (docs/fehlerarten.md, A57-…), nicht nur den einen Fall. */
import { describe, test, expect } from 'vitest';
import { effortOf, familyStands, keyCheck, FAM_STEPS, famCap, stepForWork, workOfSpec, FAMILY_OF, type Piece, type Fam } from '../../shared/familystand';
import { LIB } from '../../shared/workoutlib';
import { textIssues } from '../../shared/texttidy';
import { doneSentence } from '../../shared/ablauf';
import * as C from '../../shared/core';
import { teamBreakWeek, BREAK_SHARE } from '../../shared/teamseason';
import { runTimeSec, runSourceCheck } from '../../shared/prognosis';
import * as W from '../../shared/workouts';
import { evaluateIntervals } from '../../shared/intervals';
import { readWeekCount } from '../helpers/weekcount';
import * as TS from '../../shared/trendsheet';
import * as PR from '../../shared/prognosis';
import { defaultProfile, cssFor } from '../../shared/profile';
import { world } from '../helpers/chat-world';
import { planUpkeep, UPKEEP_OWN } from '../../shared/replan';
import { checkTrainingRules } from '../../shared/trainingrules';
import fs from 'node:fs';

const P = (min: number, zone: number, paceSec: number | null = 320, hr: number | null = 165): Piece => ({ sec: min * 60, m: paceSec ? Math.round(min * 60 / paceSec * 1000) : null, zone, paceSec, hr, power: null, pace100: null });
const thr = { runThrSec: 330, lthrRun: 172, lthrBike: 165, ftp: 220, css: 120 };
const rowsOf = (pieces: { min: number; pace: string; hr: number }[]) => ({ completed: true, metrics: { intervals: pieces.map(p => ({ sec: p.min * 60, pace: p.pace, hr: p.hr })) }, metricsManual: { intervals: true } });

describe('A57-1 Stand je Familie: Bewertung einer Einheit', () => {
  test('alle Stücke im Ziel, gleichmäßig, RPE ≤ 7 → steigern; knapp → wiederholen; abgebrochen → zurück', () => {
    expect(effortOf('run.thr', '2026-12-01', [P(10, 4), P(10, 4), P(10, 4)], { plannedWork: 30, rpe: 7 })!.verdict).toBe('up');
    expect(effortOf('run.thr', '2026-12-01', [P(10, 4), P(10, 4), P(6, 4)], { plannedWork: 30 })!.verdict).toBe('stay');
    expect(effortOf('run.thr', '2026-12-01', [P(10, 4), P(8, 4)], { plannedWork: 30 })!.verdict).toBe('fail');
    expect(effortOf('run.thr', '2026-12-01', [P(10, 4, 320), P(10, 4, 350)], { plannedWork: 20 })!.verdict).toBe('fail'); // 9 % Abfall
    expect(effortOf('run.thr', '2026-12-01', [P(10, 4), P(10, 4)], { plannedWork: 20, rpe: 9 })!.verdict).toBe('fail');
  });
  test('Extra-Einheit am Stück zählt (22:30 min an der Schwelle ist Stand, kein Plan nötig)', () => {
    const e = effortOf('run.thr', '2026-12-04', [P(22.5, 4)])!;
    expect(e.work).toBe(22.5); expect(e.reps).toBe(1); expect(e.step).toBe(stepForWork('run.thr', 22.5));
  });
  test('lockere Stücke zählen für keine Familie', () => {
    for (const f of ['run.tempo', 'run.thr', 'run.vo2', 'run.race'] as Fam[]) expect(effortOf(f, '2026-12-01', [P(40, 2, 400, 148)])).toBeNull();
  });
});

describe('A57-1 Stand: Simulation vieler Verläufe (keine Sprünge, kein Rückschritt ohne Grund, Wiederholung begrenzt)', () => {
  // Zufällige, aber feste Verläufe: je Woche eine Einheit der Familie mit der geplanten Stufe; Ausgang geschafft / knapp / nicht geschafft
  const rnd = (s: number) => () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  for (const f of ['run.thr', 'run.tempo', 'bike.ss', 'bike.thr', 'swim.css'] as Fam[]) test(f, () => {
    let seen = 0, maxNext = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const r = rnd(seed); const done: any[] = []; let prevNext: number | null = null, prevBest = 0; let sameRun = 0;
      for (let w = 0; w < 10; w++) {
        const date = C.addDays('2026-10-05', w * 7);
        const st0 = familyStands({ done, thr, today: date, goal: 'tri_olympic', weekRunMin: 300 })[f];
        // A57 (Simulation, S8): manche Wochen leichter (Erholungswoche, wegen der Wochengrenze gekürzt) – mit Anstrengung 6–8
        const light = r() < 0.25; const plan = st0 ? (light ? Math.max(0, st0.next - 1 - Math.floor(r() * 3)) : st0.next) : 0; const work = FAM_STEPS[f][plan];
        const rpe = r() < 0.5 ? String(6 + Math.floor(r() * 3)) : undefined;
        const x = r(); const got = x < 0.6 ? work : x < 0.85 ? work * 0.85 : work * 0.6;
        const sp = f.split('.')[0];
        const piece = sp === 'swim' ? { m: Math.round(got), sec: Math.round(got * 1.15), pace100: '1:55', hr: 160 } : sp === 'bike' ? { sec: Math.round(got * 60), power: f === 'bike.ss' ? 200 : 225, hr: 150 } : { sec: Math.round(got * 60), pace: f === 'run.tempo' ? '5:40' : '5:28', hr: 166 };
        const spec = sp === 'swim' ? { sport: 'swim', kind: 'css', steps: [{ part: 'main', reps: 1, m: work, zone: 4 }] } : { sport: sp, kind: 'intervals', steps: [{ part: 'main', reps: 1, min: work, zone: f === 'run.tempo' || f === 'bike.ss' ? 3 : 4 }] };
        done.push({ date, sport: sp, spec: { ...spec, lib: { key: { 'run.thr': 'run.threshold', 'run.tempo': 'run.cruise', 'bike.ss': 'bike.sweetspot', 'bike.thr': 'bike.threshold', 'swim.css': 'swim.css' }[f], stage: 0 } }, st: { completed: true, ...(rpe ? { rpe } : {}), metrics: { intervals: [piece] }, metricsManual: { intervals: true } }, title: 'x' });
        const st = familyStands({ done, thr, today: date, goal: 'tri_olympic', weekRunMin: 300 })[f];
        if (!st) continue;
        seen++; maxNext = Math.max(maxNext, st.next);
        // höchstens eine Stufe über dem bisher Gezeigten
        expect(st.next, `${f} seed ${seed} w${w}`).toBeLessThanOrEqual(Math.max(prevBest, st.best) + 1);
        // zurück nur mit Grund (nicht geschafft, Pause, krank, Ampel)
        if (prevNext != null && st.next < prevNext) expect(st.action === 'down' || (st.action === 'top' && st.next === st.cap) || (st.action === 'stay' && st.next >= st.best && /^knapp/.test(st.nextWhy)), `${f} seed ${seed} w${w}: ${prevNext} → ${st.next} ${st.nextWhy}`).toBe(true);
        sameRun = prevNext === st.next && st.action === 'stay' ? sameRun + 1 : 0;
        prevNext = st.next; prevBest = Math.max(prevBest, st.best);
      }
      expect(sameRun, `${f} seed ${seed}: dieselbe Stufe zu oft ohne Grund`).toBeLessThanOrEqual(6);
    }
    expect(seen, 'Stand entsteht').toBeGreaterThan(200); expect(maxNext, 'Stufen steigen').toBeGreaterThanOrEqual(3);
  });
  test('Neuplanung setzt nicht zurück: der Stand kommt nur aus gemachten Einheiten, nicht aus dem Plan', () => {
    const done = [{ date: '2026-12-04', sport: 'run', st: rowsOf([{ min: 22.5, pace: '5:28', hr: 168 }]), title: 'Lauf' }];
    const a = familyStands({ done, thr, today: '2026-12-10' })['run.thr']!;
    const b = familyStands({ done: done.map(d => ({ ...d, spec: null })), thr, today: '2026-12-10' })['run.thr']!;
    expect(a.next).toBe(b.next); expect(a.best).toBeGreaterThan(0);
  });
  test('Grenzen: Schwelle Laufen höchstens ~10 % des Wochenumfangs, aber nie unter dem schon Gezeigten', () => {
    expect(FAM_STEPS['run.thr'][famCap('run.thr', null, { weekRunMin: 150 })]).toBeLessThanOrEqual(20);
    expect(famCap('run.thr', null, { weekRunMin: 150, proven: 3 })).toBeGreaterThanOrEqual(3);
    expect(FAM_STEPS['run.thr'][famCap('run.thr', null, { weekRunMin: 600 })]).toBeLessThanOrEqual(30);
  });
  // Simulation A57 (v12, Prüfer famStep „Progressionslauf 66 min springt zwei Stufen, Stufe 1 → 4“): beim Kürzen auf den Stand zählten
  // nur der größte Teil, bei mehreren zügigen Teilen wurde die Zeit im Zielbereich sogar länger (10 + 11 → 10 + 12 statt 12)
  test('Fehlerart S6 (Simulation v20): gleiche Schwellen-Form zwei Wochen nacheinander – der Formwechsel hält die Stufe (keine zwei Stufen weniger)', async () => {
    const { generatePlan } = await import('../../shared/plangen');
    const { checkTrainingRules } = await import('../../shared/trainingrules');
    const p: any = { ...defaultProfile(), birthYear: 1990, sex: 'm', experienceYears: 3, weeklyHours: 5, sports: ['run'] };
    const g = { id: 'g', type: 'run_half' as const, name: 'HM', date: '2027-09-12', priority: 'A' as const };
    const all = generatePlan({ profile: p, goals: [g], today: '2027-03-01', currentWeeklyHours: 5 }).plan.weeks.flatMap((w: any) => w.days.flatMap((d: any) => d.sessions));
    const t = all.find((s: any) => s.spec && s.spec.lib && s.spec.lib.key === 'run.threshold');
    const easy = all.find((s: any) => s.sport === 'run' && s.spec && s.spec.kind === 'easy');
    expect(t && easy).toBeTruthy();
    const wk = (n: number, start: string, key: any) => ({ weekNumber: n, startDate: start, phase: 'build', days: Array.from({ length: 7 }, (_, i) => ({ date: C.addDays(start, i),
      sessions: i === 6 ? [JSON.parse(JSON.stringify({ ...key, id: `k${n}` }))] : [1, 3, 5].includes(i) ? [{ ...JSON.parse(JSON.stringify(easy)), id: `e${n}${i}`, plannedMinutes: 35 }] : [] })) });
    let checked = 0;
    for (let st = 0; st < LIB['run.threshold'].stages.length; st++) for (const work of [16, 20, 24]) for (const standStep of [null, 2, 4]) {
      // Stand-Stufe über der geplanten Zeit wie bei v20 (Stand 27 min, geplant 2×10)
      const b: any = C.libRebuild(t, 'run.threshold', st, { work, ...(standStep != null ? { mark: { fam: 'run.thr', step: standStep, why: 'Stand', last: null, compare: false } } : {}) }); if (!b || !b.spec) continue;
      const k = { ...t, ...b, spec: b.spec };
      const ws = [wk(1, '2027-03-01', k), wk(2, '2027-03-08', k), wk(3, '2027-03-15', k)];
      const step = (i: number) => stepForWork('run.thr', workOfSpec(ws[i].days[6].sessions[0].spec, 'run.thr'));
      const before = step(0);
      C.capThrShare(ws, '2027-03-08');
      // die zweite Woche bekommt eine andere Form (sonst gleiche Einheit wie davor), aber höchstens eine Stufe weniger als gewollt
      expect(before - step(1), `Stufe ${st}, ${work} min, Stand ${standStep}: ${ws[0].days[6].sessions[0].title} → ${ws[1].days[6].sessions[0].title}`).toBeLessThanOrEqual(1);
      expect(checkTrainingRules(ws, p, { from: '2027-03-01', goals: [g] } as any).filter((i: any) => i.rule === 'famStep').map((i: any) => i.msg), `Stufe ${st}, ${work} min`).toEqual([]);
      checked++;
    }
    expect(checked).toBeGreaterThan(18);
    // der Fall selbst (Simulation v20, drei Wochen Läufe): 2×10 min in beiden Wochen, die Stufe des Stands liegt über der geplanten Zeit
    const ws: any[] = JSON.parse(fs.readFileSync('tests/unit/__golden__/auftrag57-v20-schwelle.json', 'utf8'));
    const ch = C.capThrShare(ws, ws[1].startDate); expect(ch.length).toBe(1); const s1 = ws.flatMap((w: any) => w.days.flatMap((d: any) => d.sessions)).find((x: any) => x.id === ch[0].id);
    expect(stepForWork('run.thr', workOfSpec(s1.spec, 'run.thr')), s1.title).toBeGreaterThanOrEqual(stepForWork('run.thr', 20) - 1);
    expect(checkTrainingRules(ws, p, { from: ws[0].startDate, goals: [g] } as any).filter((i: any) => i.rule === 'famStep')).toEqual([]);
  });
  test('Fehlerart P12 (Simulation v02): Bezug langer Lauf – eine Woche ohne lange Einheit hebt den Bezug auf ihre längste Einheit, senkt ihn nie', async () => {
    const { checkTrainingRules } = await import('../../shared/trainingrules');
    const days = (start: string, list: [number, any][]) => Array.from({ length: 7 }, (_, i) => { const date = C.addDays(start, i); const f = list.filter(x => x[0] === i).map(x => x[1]); return { date, sessions: f }; });
    const run = (id: string, min: number, long: boolean) => ({ id, sport: 'run', title: long ? `Lockerer Lauf ${min} min` : `Lockerer Lauf ${min} min`, plannedMinutes: min, spec: { sport: 'run', kind: long ? 'long' : 'easy', steps: [{ part: 'main', min, zone: 2 }] } });
    const ride = (id: string, min: number, long: boolean) => ({ id, sport: 'bike', title: `Ausfahrt ${min} min`, plannedMinutes: min, spec: { sport: 'bike', kind: long ? 'long' : 'easy', steps: [{ part: 'main', min, zone: 2 }] } });
    const p: any = { ...defaultProfile(), birthYear: 1990, sex: 'f', experienceYears: 3, weeklyHours: 6, sports: ['run', 'bike'] };
    const plan = (mid: [number, number], test = false) => [
      { weekNumber: 1, startDate: '2027-03-01', phase: 'build', days: days('2027-03-01', [[0, run('a', 15, true)], [2, ride('ra', 30, true)]]) },
      { weekNumber: 2, startDate: '2027-03-08', phase: 'build', days: days('2027-03-08', [[4, test ? { ...run('b', mid[0], false), title: '5-km-Test', test: true } : run('b', mid[0], false)], [2, ride('rb', mid[1], false)]]) },
      { weekNumber: 3, startDate: '2027-03-15', phase: 'build', days: days('2027-03-15', [[6, run('c', 35, true)], [2, ride('rc', 60, true)]]) }];
    const steps = (ws: any[]) => checkTrainingRules(ws, p, { from: '2027-03-01', goals: [] } as any).filter((i: any) => i.rule === 'longStep').map((i: any) => i.msg);
    // dazwischen 25 min Laufen bzw. 50 min Rad: 35 und 60 sind höchstens +10 bzw. +15
    expect(steps(plan([25, 50]))).toEqual([]);
    // dazwischen nur kürzer: der Bezug bleibt bei 15 bzw. 30 min, 35 und 60 sind zu große Sprünge
    expect(steps(plan([10, 20])).length).toBe(2);
    // die Woche dazwischen ist für Laufen ein Test: kein neuer Bezug (wie bisher)
    expect(steps(plan([25, 50], true)).some((m: string) => /langer Lauf 35 min nach 15/.test(m))).toBe(true);
  });
  test('Fehlerart P8 (Simulation v12): eine Kürzung bzw. Umwandlung „kürzer“ ist kein Bezug für die nächste Stufe (Prüfer und Glättung)', async () => {
    const { checkTrainingRules } = await import('../../shared/trainingrules');
    let checked = 0;
    for (const f of ['run.race', 'run.tempo', 'run.thr', 'bike.ss', 'bike.thr'] as const) {
      const key = Object.keys(FAMILY_OF).find(k => FAMILY_OF[k] === f && LIB[k])!;
      const S = FAM_STEPS[f], hi = S.length - 2, lo = 0;
      const sp = f.startsWith('bike') ? 'bike' : 'run', z = f === 'run.race' ? 3 : 4;
      const sess = (id: string, work: number, cut: boolean) => ({ id, sport: sp, title: `Schlüsseleinheit ${work} min`, plannedMinutes: work + 25, hard: true, ...(cut ? { converted: 'shorter' } : {}),
        spec: { sport: sp, kind: 'intervals', lib: { key, stage: 1, fam: f, step: 0 }, steps: [{ part: 'warm', min: 15, zone: 1 }, { part: 'main', reps: 1, min: work, zone: z }, { part: 'cool', min: 10, zone: 1 }] } });
      const wk = (n: number, start: string, s: any) => ({ weekNumber: n, startDate: start, phase: 'build', days: Array.from({ length: 7 }, (_, i) => ({ date: C.addDays(start, i), sessions: i === 1 ? [s] : [] })) });
      const mk = (cut: boolean) => [wk(1, '2027-03-01', sess('a', S[hi], false)), wk(2, '2027-03-08', sess('b', S[lo], cut)), wk(3, '2027-03-15', sess('c', S[hi], false))];
      const fam = (ws: any[]) => checkTrainingRules(ws, {} as any, { from: '2027-03-01', goals: [] } as any).filter((i: any) => i.rule === 'famStep');
      expect(stepForWork(f, S[hi]) - stepForWork(f, S[lo]), f).toBeGreaterThan(1);
      expect(fam(mk(true)), `${f}: umgewandelt`).toEqual([]);
      expect(fam(mk(false)).length, `${f}: geplant kürzer ist ein Bezug`).toBe(1);
      const ws = mk(true); C.smoothSteps(ws, '2027-03-01');
      expect(workOfSpec(ws[2].days[1].sessions[0].spec as any, f), `${f}: Glättung lässt die Einheit nach der Umwandlung`).toBe(S[hi]);
      checked++;
    }
    expect(checked).toBe(5);
  });
  test('Fehlerart P9 (Simulation v41/v05): ein hoher Stand macht Einheiten nie so lang, dass die Woche eine weitere Einheit der Sportart bräuchte', async () => {
    // vorher: Halbmarathon-Tempo 25 → 34 min, die Laufwoche verlangte dann 2 Läufe bei 1,5 (Regel minFreq)
    const { generatePlan } = await import('../../shared/plangen');
    const { checkTrainingRules } = await import('../../shared/trainingrules');
    const standsAt = (lv: number) => { const stands: any = {};
    for (const f of Object.keys(FAM_STEPS).filter(f => !/^swim/.test(f))) { const n = Math.min(FAM_STEPS[f].length - 1, lv); stands[f] = { fam: f, best: n - 1, next: n, cap: n, nextWhy: 'Letztes Mal geschafft', action: 'up', nextWork: FAM_STEPS[f][n] };
      stands[f].last = stands[f].bestEffort = { fam: f, date: '2027-02-25', work: FAM_STEPS[f][n - 1], reps: 2, longest: FAM_STEPS[f][n - 1] / 2, paceSec: null, hr: null, power: null, verdict: 'up', why: 'geschafft', planned: true, title: 'Schlüsseleinheit', step: n - 1, tried: n - 1 }; }
    return stands; };
    let checked = 0;
    for (const type of ['run_half', 'tri_middle', 'tri_olympic', 'run_10k'] as const) for (const wh of [3.5, 4, 5.5]) for (const lv of [2, 3]) for (const [today, race] of [['2027-05-10', '2027-08-01'], ['2028-05-29', '2028-07-30']]) {
      const p: any = { ...defaultProfile(), birthYear: 2010, sex: 'm', experienceYears: 1, weeklyHours: wh, sports: /^tri/.test(type) ? ['swim', 'bike', 'run', 'strength'] : ['run', 'strength'] };
      const g = { id: 'g', type, name: type, date: race, priority: 'A' as const };
      const gen = (st: any) => generatePlan({ profile: p, goals: [g], today, currentWeeklyHours: wh, stands: st } as any).plan.weeks;
      const iss = (ws: any[]) => checkTrainingRules(ws, p, { from: today, today, goals: [g], goalType: type } as any).filter((i: any) => i.rule === 'minFreq').map((i: any) => i.msg);
      const off = iss(gen(null));
      expect(iss(gen(standsAt(lv))).filter((x: string) => !off.includes(x)), `${type} ${wh} h Stufe ${lv} ab ${today}`).toEqual([]);
      checked++;
    }
    expect(checked).toBe(48);
  });
  test('Fehlerart S6: auf den Stand gebracht hat jede Form höchstens die Zeit der Stufe (alle Formen mit Familie, alle Stufen, 40–90 min)', () => {
    const bad: string[] = []; let n = 0;
    for (const [key, f] of Object.entries(FAMILY_OF)) {
      if (/^swim/.test(f)) continue;
      const sport = key.split('.')[0];
      for (const min of [40, 66, 90]) for (let k = 0; k < FAM_STEPS[f].length; k++) {
        const x: any = { id: 't', sport, title: key, plannedMinutes: min, spec: { sport, ctx: {}, lib: { key, stage: 0 }, steps: [] } };
        for (let stage = 0; stage < (LIB[key] ? LIB[key].stages.length : 1); stage++) {
          const b: any = C.libRebuild(x, key, stage, { longer: 10, work: FAM_STEPS[f][k] }); if (!b || !b.spec) continue; n++;
          const st = stepForWork(f, workOfSpec(b.spec, f));
          if (st > k) bad.push(`${key} Stufe ${stage}, ${min} min: Stand ${k + 1}, geplant Stufe ${st + 1} (${workOfSpec(b.spec, f)} min)`);
        }
      }
    }
    expect(n).toBeGreaterThan(100);
    expect(bad).toEqual([]);
  });
  test('lange Pause und Krankheit: zurück, mit Grund', () => {
    const done = [{ date: '2026-11-01', sport: 'run', st: rowsOf([{ min: 10, pace: '5:28', hr: 168 }, { min: 10, pace: '5:28', hr: 168 }]), title: 'Lauf' }];
    expect(familyStands({ done, thr, today: '2026-11-08', gapDays: { run: 30 } })['run.thr']!.action).toBe('down');
    expect(familyStands({ done, thr, today: '2026-11-08', ill: true })['run.thr']!.action).toBe('down');
  });
});

describe('A57-2 Hauptteil gemacht? (geplant vs. gemacht)', () => {
  const spec: any = { sport: 'run', kind: 'tempo', lib: { key: 'run.cruise', stage: 0 }, steps: [{ part: 'warm', min: 15, zone: 1 }, { part: 'main', reps: 2, min: 8, zone: 3, restMin: 2 }, { part: 'cool', min: 10, zone: 1 }] };
  test('40 min gleichmäßig locker statt 2×8 min zügig → erledigt, aber locker; die Familie steigt nicht', () => {
    const act = { min: 40, km: 6, laps: [1, 2, 3, 4, 5, 6].map(() => ({ sec: 400, m: 1000, avgHr: 148, speed: 1000 / 400 })) };
    const k = keyCheck({ date: '2026-12-17', sport: 'run', spec, st: { completed: true, metrics: { min: '40' } }, act }, thr)!;
    expect(k.easy).toBe(true); expect(k.next).toBeNull();
    const st = familyStands({ done: [{ date: '2026-12-17', sport: 'run', spec, st: { completed: true }, act }], thr, today: '2026-12-18' });
    expect(st['run.tempo']).toBeUndefined();
  });
  test('Hauptteil gemacht (3 × 1 km zügig statt 2 × 8 min) → kein „locker“, nächste Einheit mit Grund', () => {
    const k = keyCheck({ date: '2026-12-21', sport: 'run', spec, st: rowsOf([{ min: 5.5, pace: '5:22', hr: 157 }, { min: 5.5, pace: '5:30', hr: 159 }, { min: 5.5, pace: '5:29', hr: 162 }]) }, thr)!;
    expect(k.easy).toBe(false); expect(k.next).toMatch(/^Nächstes Mal/);
    expect(textIssues(k.next!)).toEqual([]);
  });
  test('Fehlerart E12 (Vergleichslauf 3.47.0): Text-Prüfer findet „ohne Intervalle“ neben Intervallen im Zielbereich; Gegenprobe', () => {
    // echte Form der Rolle-Einheit vom 28.10. (Watt der Rolle: im Ziel, Puls: locker) – vor der Korrektur standen beide Sätze da
    const bad = 'Rad-Intervalle 2×10 min Sweet Spot: 40 min. 👍 Gut: • Alle 2 Intervalle im Zielbereich, gute Erholung in den Pausen. 🔧 Besser: Diesmal ohne Intervalle gefahren: zählt als lockere Einheit.';
    expect(textIssues(bad).join()).toMatch(/widersprüchlich: „ohne Intervalle“/);
    expect(textIssues('• Intervall im Zielbereich (eingetragen). 🔧 Heute ohne Intervalle gelaufen: zählt als lockere Einheit.').join()).toMatch(/widersprüchlich/);
    // Gegenprobe: ohne gezählte Intervalle bzw. „0 von 2“ ist es kein Widerspruch
    expect(textIssues('Diesmal ohne Intervalle gefahren: zählt als lockere Einheit. Die Intervalle kommen bei der nächsten harten Einheit.')).toEqual([]);
    expect(textIssues('0 von 2 Intervallen im Zielbereich. Diesmal ohne Intervalle gefahren: zählt als lockere Einheit.').join()).not.toMatch(/widersprüchlich/);
    // die eine Stelle, die den Satz einsetzt, fragt die Intervall-Bewertung (eine Stelle: shared/coach/review.ts)
    const src = fs.readFileSync('shared/coach/review.ts', 'utf8');
    const calls = src.split('\n').filter(l => /easyLine\(/.test(l) && !/export function/.test(l));
    expect(calls.length).toBeGreaterThan(0);
    for (const l of calls) expect(src.slice(Math.max(0, src.indexOf(l) - 400), src.indexOf(l))).toMatch(/ivr\.e && ivr\.e\.inTarget > 0/);
  });
  test('ohne Messwerte kein Urteil', () => {
    expect(keyCheck({ date: '2026-12-21', sport: 'run', spec, st: { completed: true } }, thr)!.easy).toBe(false);
  });
  test('von Hand 3 × 1 km statt 2 × 8 min eingetragen ist eine andere Form, kein Abbruch', () => {
    const s = { id: 'x', sport: 'run', title: 'Lauf-Intervalle 2×8 min zügig (Tempo)', spec };
    const st = { completed: true, metrics: { intervals: [{ ti: 0, m: 1000, sec: 330, pace: '5:22', hr: 157 }, { ti: 1, m: 1000, sec: 329, pace: '5:30', hr: 159 }, { ti: null, m: 1000, sec: 329, pace: '5:29', hr: 162 }] }, metricsManual: { intervals: true } };
    const e = evaluateIntervals(s, st, null, { runThrSec: 330, lthrRun: 172 })!;
    expect(e.short).toBe(0);
  });
});

describe('A57-3 eine Schwelle', () => {
  test('Prognose nennt den Wert, der gilt, mit seiner Herkunft – keine zweite Zahl', () => {
    const prof: any = { thresholds: { thresholdPaceRunSec: 339, source: 'Trend aus deinen Einheiten (03.12.)', origin: { thresholdPaceRunSec: { src: 'Trend aus deinen Einheiten', at: '2026-12-03' } } } };
    const sc = runSourceCheck(prof, { runThrSpeed: 1000 / 321.5, nRun: 20, runBasis: { hardN: 7, hardLast: { date: '2026-12-21', kind: 'laps' } } as any }, '2026-12-22')!;
    const paces = sc.text.match(/\d:\d\d\/km/g) || [];
    expect(new Set(paces).size).toBe(1); expect(paces[0]).toBe('5:39/km');
    expect(sc.text).not.toMatch(/geschätzt aus deinem Intervall/);
  });
  test('Fehlerart E8 für alle Stellen: Prognose (Basis, Quelle, Annahmen), Score-Teil und Coach-Kontext nennen nur die eine Schwelle', () => {
    const { prognosis } = PR; const mm = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
    for (const profThr of [270, 300, 339, 380]) for (const f of [0.92, 0.96, 1.05, 1.1]) for (const type of ['run_10k', 'run_half', 'tri_olympic'] as const) {
      const estThr = Math.round(profThr * f);
      const prof: any = { ...defaultProfile(), birthYear: 1990, sex: 'm', sports: ['swim', 'bike', 'run'], thresholds: { ...defaultProfile().thresholds, lthrRun: 172, thresholdPaceRunSec: profThr, thresholdSpeedBikeKmh: 29, cssSec: 120, source: 'Trend aus deinen Einheiten (03.12.)' } };
      const est: any = { runThrSpeed: 1000 / estThr, runEff: null, bikeThrKmh: 29, ftp: null, swimCss: 120, nRun: 12, nBike: 4, nSwim: 4, swimCanCrawl: true, runBasis: { hardN: 3, hardLast: { date: '2026-12-21', kind: 'laps' } } };
      const p = prognosis({ id: 'g', type, name: type, date: '2027-05-01', priority: 'A' } as any, est, { profile: prof, today: '2026-12-22' });
      const txt = JSON.stringify([p.basis, p.sources && p.sources.text, p.assumptions]);
      const thr = [...txt.matchAll(/Schwelle[^.\d]{0,20}(\d:\d\d)\/km/g)].map(m => m[1]);
      expect(thr.length, `${type} ${profThr}/${estThr}`).toBeGreaterThan(0);
      expect(new Set(thr), `${type} ${profThr}/${estThr}: ${txt}`).toEqual(new Set([mm(profThr)]));
    }
    // Score-Teil „Schwellen-Pace“ und Coach-Kontext lesen denselben Profil-Wert (eine Stelle: profile.thresholds.thresholdPaceRunSec)
    const src = (f: string) => fs.readFileSync(f, 'utf8');
    expect(src('shared/scores.ts')).toMatch(/mk\('thr', 'Schwellen-Pace'[^\n]*t\.thresholdPaceRunSec > 0 \? mmss\(t\.thresholdPaceRunSec\)/);
    expect(src('shared/coach/freeai.ts')).toMatch(/Schwellen-Pace \$\{mmss\(t\.thresholdPaceRunSec\)\}/);
  });
  test('Fehlerart E11 (Vergleichslauf 3.47.0, Nutzer 5 Schwimmen 48 → 38 min): die Prognose nimmt je Sportart genau den Wert, den der Plan nimmt', () => {
    const { prognosis } = PR; const mm = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
    const base = (th: any, sk: any = {}): any => ({ ...defaultProfile(), birthYear: 1990, sex: 'm', sports: ['swim', 'bike', 'run'], skills: { swimCrawl: 'yes', swimCrawlM: 25, ...sk }, thresholds: { ...defaultProfile().thresholds, lthrRun: 172, lthrBike: 160, ...th } });
    const est: any = { runThrSpeed: 1000 / 330, runEff: null, bikeThrKmh: 26, ftp: null, swimCss: 179, nRun: 8, nBike: 6, nSwim: 6, swimCanCrawl: true, swimContM: 50, runBasis: { hardN: 2, hardLast: { date: '2026-12-21', kind: 'laps' } } };
    const goal: any = { id: 'g', type: 'tri_olympic', name: 'OD', date: '2027-06-01', priority: 'A' };
    let n = 0;
    for (const estimated of [[], ['thresholdPaceRunSec', 'thresholdSpeedBikeKmh', 'cssSec']]) for (const crawlM of [25, 100, 400, 1500]) for (const css of [120, 150, 190]) {
      const prof = base({ thresholdPaceRunSec: 300, thresholdSpeedBikeKmh: 30, cssSec: css, estimated }, { swimCrawlM: crawlM });
      const b = JSON.stringify(prognosis(goal, est, { profile: prof, today: '2026-12-24' }).basis);
      // Lauf und Rad: der Profil-Wert wie im Plan und in den Zonen (E8), auch wenn er geschätzt ist – er wird Woche für Woche nachgeführt
      expect(b).toContain('5:00/km'); expect(b).toContain('30,0 km/h');
      // Schwimmen: dieselbe Stelle wie der Plan (cssFor); nimmt der Plan keine CSS, das eigene Tempo aus den Einheiten
      const planCss = cssFor(prof);
      expect(b, `${estimated.length ? 'geschätzt' : 'eigen'} ${crawlM} m, CSS ${css}`).toContain(`Kraul ${mm(planCss ?? 179)}/100 m`);
      n++;
    }
    expect(n).toBe(24);
    // der Fall aus dem Vergleichslauf: geschätzte CSS 2:30, erst 25 m Kraul am Stück → nicht 2:30
    expect(cssFor(base({ cssSec: 150, estimated: ['cssSec'] }))).toBeNull();
  });
  test('Gegenprobe Daniels/Riegel: längere Rennen langsamer als die Schwelle, kürzere schneller (alle Distanzen, viele Schwellen)', () => {
    for (const thrSec of [240, 270, 300, 330, 360, 420]) {
      const sp = 1000 / thrSec; const pace = (km: number) => runTimeSec(km, sp, 120, 3).sec / km;
      const r5 = pace(5) / thrSec, r10 = pace(10) / thrSec, hm = pace(21.0975) / thrSec, m = pace(42.195) / thrSec;
      expect(r5, `5 km bei ${thrSec}`).toBeLessThan(1);            // 5 km schneller als die Schwelle
      expect(r10, `10 km bei ${thrSec}`).toBeGreaterThan(0.97); expect(r10).toBeLessThan(1.03);
      expect(hm, `HM bei ${thrSec}`).toBeGreaterThanOrEqual(1.02); expect(hm).toBeLessThanOrEqual(1.07); // HM etwa 3–5 % langsamer
      expect(m, `Marathon bei ${thrSec}`).toBeGreaterThan(hm);
    }
  });
});

describe('A57-4 Pausen des Teams', () => {
  const p: any = { teamSport: { name: 'Fußball', trainingDays: [1], trainingMinutes: 90, gameDays: [5], gameMinutes: 90, season: [{ from: '01-01', to: '10-31' }], breaks: [{ from: '12-19', to: '01-31', label: 'Winterpause' }] } };
  test('Woche in der Pause: Minuten und frei gewordene Tage; nach der Pause nichts', () => {
    const w = teamBreakWeek(p, '2027-01-11');
    expect(w.minutes).toBe(180); expect(w.dows.sort()).toEqual([1, 5]); expect(w.label).toBe('Winterpause');
    expect(teamBreakWeek(p, '2027-02-08').minutes).toBe(0);
    expect(Math.round(w.minutes * BREAK_SHARE)).toBe(60);
  });
  test('Fehlerart P11 für alle Pausen-Wochen: Wochenumfang fällt nie ohne Ersatz (verschiedene Teams, Ziele, Winter- und Sommerpause)', async () => {
    const { generatePlan } = await import('../../shared/plangen');
    const { checkTrainingRules } = await import('../../shared/trainingrules');
    const own = (w: any) => (w.days || []).flatMap((d: any) => d.sessions || []).filter((s: any) => s && !s.cancelled && s.sport !== 'rest' && s.sport !== 'football' && !s.fixed).reduce((a: number, s: any) => a + (s.plannedMinutes || 0), 0);
    let checked = 0, noRoom = 0;
    for (const team of [{ trainingDays: [1], gameDays: [5] }, { trainingDays: [2, 4], gameDays: [6] }]) for (const brk of [{ from: '12-19', to: '01-31', label: 'Winterpause' }, { from: '06-15', to: '07-20', label: 'Sommerpause' }]) for (const goal of ['run_half', 'tri_olympic'] as const) {
      const base: any = { ...defaultProfile(), birthYear: 1995, sex: 'm', experienceYears: 4, weeklyHours: 9, sports: ['swim', 'bike', 'run', 'football'],
        teamSport: { name: 'Fußball', ...team, trainingMinutes: 90, gameMinutes: 90, season: [{ from: '01-01', to: '12-31' }], breaks: [brk] } };
      const g = { id: 'g', type: goal, name: goal, date: '2027-09-12', priority: 'A' as const };
      const on = generatePlan({ profile: { ...base, pauseFill: 'on' }, goals: [g], today: '2026-12-14', currentWeeklyHours: 8 }).plan.weeks;
      const off = generatePlan({ profile: { ...base, pauseFill: 'off' }, goals: [g], today: '2026-12-14', currentWeeklyHours: 8 }).plan.weeks;
      // der Ersatz bricht keine Regel der langen Einheiten (Simulation A57: ein verlängerter lockerer Lauf wurde „Langer Lauf 55 min“ nach 30 min)
      const longIss = (ws: any[]) => checkTrainingRules(ws, base, { from: '2026-12-14', goals: [g] } as any).filter((i: any) => ['longStep', 'longShare', 'longCap'].includes(i.rule)).length;
      expect(longIss(on), `${brk.label} ${goal} ${JSON.stringify(team)}: Regeln der langen Einheiten`).toBeLessThanOrEqual(longIss(off));
      for (const w of on) {
        const b = teamBreakWeek(base, w.startDate); const w0 = off.find((x: any) => x.startDate === w.startDate);
        if (!b.minutes || !w0 || w.isRecoveryWeek || w.partial || /taper|race/.test(String(w.phase)) || (w.races || []).length) continue;
        checked++;
        // ehrlich „kein Platz“ (w.breakNoRoom, Vorschau „soweit deine Zeit reicht“) nur, wenn die Wochenzeit wirklich aufgebraucht ist
        if (w.breakNoRoom && own(w) - own(w0) < Math.round(b.minutes * BREAK_SHARE * 0.5)) { noRoom++; expect(own(w), `${brk.label} ${goal} ${JSON.stringify(team)} ${w.startDate}: kein Platz, aber Zeit frei`).toBeGreaterThanOrEqual(base.weeklyHours * 60 * 0.85); continue; }
        expect(own(w) - own(w0), `${brk.label} ${goal} ${JSON.stringify(team)} ${w.startDate}`).toBeGreaterThanOrEqual(Math.round(b.minutes * BREAK_SHARE * 0.5)); // mindestens die Hälfte des Ersatzes: Zeit pro Tag und Obergrenzen der langen Einheiten dürfen etwas kürzen
      }
    }
    expect(checked).toBeGreaterThan(10);
    expect(noRoom, 'fast alle Pausen-Wochen bekommen Ersatz').toBeLessThanOrEqual(Math.floor(checked / 5));
  });
  test('Fehlerart P11 auch mit festem Wochenaufbau: Ersatz am Abend neben „Rad am Morgen“, nie auf dem letzten Ruhetag, Sportart nach den eigenen Regeln', async () => {
    // Aufbau wie bei Nutzer 1 (gefunden mit dessen echten Daten): Spiel freitags, morgens Rad; Mittwoch jede 2. Woche frei; „Laufen nie Mo–Mi und Fr“.
    // Vorher: Woche ohne Ersatz (Freitag galt als belegt), Ersatz auf dem letzten Ruhetag (danach gestrichen), Ersatz-Lauf am Freitag (Regel strich ihn)
    const { generatePlan } = await import('../../shared/plangen');
    const { checkTrainingRules } = await import('../../shared/trainingrules');
    const own = (w: any) => (w.days || []).flatMap((d: any) => d.sessions || []).filter((s: any) => s && !s.cancelled && s.sport !== 'rest' && s.sport !== 'football' && !s.fixed).reduce((a: number, s: any) => a + (s.plannedMinutes || 0), 0);
    const slots = [{ dow: 2, sport: 'swim', role: 'swim' }, { dow: 2, sport: 'strength', role: 'full', min: [30, 30] }, { dow: 3, sport: 'bike', role: 'key', min: [60, 90], restEvery: 2, qualityTo: 6, pin: true },
      { dow: 4, sport: 'run', role: 'easy', min: [40, 50], pin: true }, { dow: 5, sport: 'bike', role: 'easy', min: [30, 40], am: true }, { dow: 6, sport: 'swim', role: 'swim' }, { dow: 6, sport: 'bike', role: 'long' },
      { dow: 6, sport: 'run', role: 'brick', min: [10, 15], every: 3, pin: true }, { dow: 0, sport: 'run', role: 'long', tempoEvery: 2, pin: true }];
    let checked = 0, noRoom = 0, onFriday = 0;
    for (const runRule of [true, false]) for (const goal of ['run_half', 'tri_olympic'] as const) {
      const base: any = { ...defaultProfile(), birthYear: 2008, sex: 'm', experienceYears: 8, weeklyHours: 12, sports: ['swim', 'bike', 'run', 'strength', 'football'],
        teamSport: { name: 'Fußball', trainingDays: [1], gameDays: [5], trainingMinutes: 90, gameMinutes: 90, season: [{ from: '01-01', to: '10-31' }], breaks: [{ from: '12-19', to: '01-31', label: 'Winterpause' }] },
        weekPattern: { slots, targets: [], hoursByPhase: { base: [6.5, 8], build: [8, 9], specific: [8, 9] }, recoveryRest: [3, 0], longRunStep: 10 },
        rules: runRule ? [{ kind: 'neverDays', sport: 'run', days: [1, 2, 3, 5], strength: 'hard' }] : [] };
      const g = { id: 'g', type: goal, name: goal, date: '2027-06-13', priority: 'A' as const };
      const on = generatePlan({ profile: { ...base, pauseFill: 'on' }, goals: [g], today: '2026-12-14', currentWeeklyHours: 8 }).plan.weeks;
      const off = generatePlan({ profile: { ...base, pauseFill: 'off' }, goals: [g], today: '2026-12-14', currentWeeklyHours: 8 }).plan.weeks;
      // sechster Fund (Simulation v02): die Nachzählung verlängerte einen Lauf, der nur an seiner Art (Form „lang“) als langer Lauf erkennbar war, 20 → 35 min
      const longIss = (ws: any[]) => checkTrainingRules(ws, base, { from: '2026-12-14', goals: [g] } as any).filter((i: any) => ['longStep', 'longShare', 'longCap'].includes(i.rule)).map((i: any) => i.msg);
      const offIss = longIss(off);
      expect(longIss(on).filter((x: string) => !offIss.includes(x)), `${goal} Regel ${runRule}: neue Befunde der langen Einheiten durch den Ersatz`).toEqual([]);
      for (const w of on) {
        const b = teamBreakWeek(base, w.startDate); const w0 = off.find((x: any) => x.startDate === w.startDate);
        if (!b.minutes || !w0 || w.isRecoveryWeek || w.partial || w.entry || /taper|race/.test(String(w.phase)) || (w.races || []).length) continue;
        checked++;
        const fills = w.days.flatMap((d: any) => d.sessions.filter((s: any) => s.breakFill && !s.cancelled).map((s: any) => ({ d, s })));
        for (const { d, s } of fills) {
          if (new Date(d.date + 'T12:00:00Z').getUTCDay() === 5) onFriday++;
          if (runRule) expect(s.sport === 'run' && /^(1|2|3|5)$/.test(String(new Date(d.date + 'T12:00:00Z').getUTCDay())), `${goal} ${d.date}: Ersatz-Lauf trotz Regel`).toBe(false);
        }
        if (w.breakNoRoom >= Math.round(b.minutes * BREAK_SHARE * 0.5)) noRoom++;
        else expect(own(w) - own(w0), `${goal} Regel ${runRule} ${w.startDate}`).toBeGreaterThanOrEqual(Math.round(b.minutes * BREAK_SHARE * 0.5));
      }
    }
    expect(checked).toBeGreaterThan(6);
    expect(onFriday, 'Freitag (Spiel fällt aus, morgens Rad) bekommt Ersatz am Abend').toBeGreaterThan(0);
    expect(noRoom, 'fast alle Pausen-Wochen bekommen Ersatz').toBeLessThanOrEqual(Math.floor(checked / 5));
  });
  test('Fehlerart P11 (Simulation v02): der Ersatz verlängert keinen Lauf, der nur an seiner Form als langer Lauf erkennbar ist', async () => {
    // Handball Di/Sa, 6 h, Olympisch: „Lockerer Lauf“ mit Form „lang“ wurde in der Winterpause 20 → 35 min (Regel: langer Lauf höchstens +10 min)
    const { generatePlan } = await import('../../shared/plangen');
    const { checkTrainingRules } = await import('../../shared/trainingrules');
    let checked = 0;
    for (const today of ['2027-06-22', '2027-03-30']) for (const wh of [3, 4, 5, 6]) for (const type of ['tri_olympic', 'run_half', 'run_10k'] as const) {
      const sports = type === 'tri_olympic' ? ['swim', 'bike', 'run', 'strength', 'football'] : ['run', 'strength', 'football'];
      const base: any = { ...defaultProfile(), birthYear: 1993, sex: 'f', experienceYears: 2, weeklyHours: wh, sports,
        teamSport: { name: 'Handball', trainingDays: [2], trainingMinutes: 90, gameDays: [6], gameMinutes: 80, season: [], breaks: [{ from: '12-19', to: '01-31', label: 'Winterpause' }] } };
      const g = { id: 'g', type, name: type, date: '2028-06-18', priority: 'A' as const };
      const run = (pf: string) => generatePlan({ profile: { ...base, pauseFill: pf }, goals: [g], today, currentWeeklyHours: wh - 1 }).plan.weeks;
      const iss = (ws: any[]) => checkTrainingRules(ws, base, { from: today, goals: [g] } as any).filter((i: any) => ['longStep', 'longShare', 'longCap'].includes(i.rule)).map((i: any) => i.msg);
      const off = iss(run('off'));
      expect(iss(run('on')).filter((x: string) => !off.includes(x)), `${type} ${today} ${wh} h`).toEqual([]);
      checked++;
    }
    expect(checked).toBe(24);
  });
  test('Frage „Winterpause: Plan anpassen?“ mit Vorschau; Übernehmen plant neu, So lassen merkt es; einmal gefragt, nicht wieder', async () => {
    const { skipAsks, applySkipAsk } = await import('../../shared/skiprepeat');
    const today = '2026-12-22'; // Saison ab 1.1.: die erste Pausenwoche ist angeschnitten (nur Fr), die Frage nennt die volle Woche
    const q = skipAsks({ sessions: {}, adjustments: {} }, [], p, today).find(x => x.kind === 'pause')!;
    expect(q.title).toBe('Winterpause: Plan anpassen?');
    expect(q.text).toMatch(/etwa 180 min/);
    const fill = q.options.find(o => o.key === 'fill')!;
    expect(fill.preview.join(' ')).toMatch(/\+60 min pro Woche bis 31\.1\./);
    for (const s of [q.title, q.text, ...fill.preview]) expect(textIssues(s), s).toEqual([]);
    const on = applySkipAsk({ sessions: {}, adjustments: {} }, [], p, today, q.sig, 'fill');
    expect(on.profile.pauseFill).toBe('on'); expect(on.replan).toBe(true);
    const off = applySkipAsk({ sessions: {}, adjustments: {} }, [], p, today, q.sig, 'keep');
    expect(off.profile.pauseFill).toBe('off'); expect(off.replan).toBe(false);
    expect(skipAsks({ sessions: {}, adjustments: {} }, [], off.profile, today).some(x => x.kind === 'pause')).toBe(false);
  });
});

describe('A57-6 Zähler und Texte', () => {
  test('Wochenrückblick: geplant = geschafft + ausgelassen + offen (alle Kombinationen)', () => {
    for (let n = 0; n <= 8; n++) for (let d = 0; d <= n; d++) for (let s = 0; s <= n - d; s++) for (const x of [0, 4]) {
      const t = C.weekCountText({ nPlanned: n, nDone: d, nSkipped: s, nExtra: x });
      const r = readWeekCount(t);
      expect(r, t).toEqual({ planned: n, done: d, open: n - d - s, skipped: s, extra: x });
      expect(textIssues(t)).toEqual([]);
    }
  });
  test('„16 min statt 16 min“: Prüfer erkennt gleiche Zahlen, Satz entsteht nicht mehr', () => {
    expect(textIssues('3 × 1 km statt 2 × 8 min – mehr zügig-Zeit (16 min statt 16 min), gut.').join()).toMatch(/gleiche Zahl/);
    expect(textIssues('mehr Zeit (17 min statt 16 min)')).toEqual([]);
    const s = doneSentence({ changed: true, title: 'Laufen', setChanges: ['3 × 1 km statt 2 × 8 min'], changes: ['3 × 1 km statt 2 × 8 min'], more: 'more', workDone: 990, workPlan: 960, word: 'zügig' } as any);
    expect(s).not.toMatch(/(\d+ min) statt \1/);
    // gleiche Fehlerart in der Form „(vor 3 Wochen …)“: Score-Grund nach „eine Schwelle“ (Referenz-Nutzer v13/v14)
    expect(textIssues('+1 Laufen: Schwellen-Pace 6:35/km (vor 3 Wochen 6:35/km)').join()).toMatch(/gleiche Zahl/);
    expect(textIssues('+1 Laufen: Schwellen-Pace 6:21/km (vor 3 Wochen 6:25/km)')).toEqual([]);
  });
  test('Schwimmen: sitzt die Stufe, gibt es ein Versuchs-Stück Richtung nächste Stufe (sonst bleibt die Stufe für immer)', () => {
    const ctx: any = { gear: ['buoy', 'board'] };
    const without = W.swimLearn(ctx, { ladder: 'swim', n: 4, breast: true });
    const withP = W.swimLearn(ctx, { ladder: 'swim', n: 4, breast: true, probe: 150 });
    const len = (sp: any) => Math.max(...sp.steps.filter((x: any) => x.part === 'main' && x.mode === 'crawl').map((x: any) => x.m || 0));
    expect(len(without)).toBe(100); expect(len(withP)).toBe(150);
    const note = withP.steps.find((x: any) => x.m === 150).note;
    expect(textIssues(note)).toEqual([]);
  });
});

describe('A57-7 Trend-Blatt: Kennzahlen nur mit Aussage (Fehlerart A26)', () => {
  const S = (n: number, curT: string, avgT: string, minT: string, maxT: string) => ({ n, cur: 1, avg: 1, min: 1, max: 1, change: null, curT, avgT, minT, maxT, changeT: null }) as any;
  test('unter FEW_VALUES nur „Aktuell“, gleiche Werte nie doppelt', () => {
    expect(TS.FEW_VALUES).toBe(3);
    expect(TS.statCells(S(0, '', '', '', ''))).toEqual([]);
    expect(TS.statCells(S(2, '50', '48', '46', '50')).map(x => x[0])).toEqual(['Aktuell']);
    expect(TS.statCells(S(4, '50', '50', '50', '50')).map(x => x[0])).toEqual(['Aktuell']);
    expect(TS.statCells(S(4, '50', '48', '46', '50')).map(x => x[0])).toEqual(['Aktuell', 'Ø', 'Min']);
    for (let i = 0; i < 200; i++) { // alle Kombinationen kleiner Werte: keine Zahl zweimal
      const v = () => String(40 + Math.floor(Math.random() * 3)); const cells = TS.statCells(S(3 + (i % 4), v(), v(), v(), v()));
      expect(new Set(cells.map(x => x[1])).size).toBe(cells.length);
    }
  });
  test('„gleich wie davor“ widerspricht „langsamer“; „von 100“ nur im Kopf', () => {
    expect(TS.changeConflicts('gleich wie davor', 'Etwas langsamer als vor 4 Wochen')).toBe(true);
    expect(TS.changeConflicts('gleich wie davor', 'Stabil')).toBe(false);
    expect(TS.changeConflicts('+3 in 4 Wochen', 'gestiegen')).toBe(false);
    expect(TS.headOnlyUnit('von 100')).toBe(true); expect(TS.headOnlyUnit('min')).toBe(false);
    const st = TS.sheetStats([{ date: '2026-12-01', v: 50 }, { date: '2026-12-08', v: 52 }, { date: '2026-12-15', v: 51 }], 'v', '2026-12-20', '3m' as any, {});
    expect(st.n).toBe(3); expect(TS.statCells(st).map(x => x[1]).join(' ')).not.toMatch(/von 100/);
  });
});

// Fehlerart T29 (Auftrag 57): Tests und Simulationen hängen nicht von der echten Uhr ab. Ohne „now“ nehmen Tages- und Wochenanpassung die
// Uhr des Rechners – liegt der simulierte Tag bis 7 Tage davor, gilt die Änderung als nachträglich und fällt weg (SIM30-u1 scheiterte nur
// am 23.12.2026: nach „härter als geplant“ blieb der nächste Tag hart). Prüft alle Aufrufe in tests/ (Skripte unter scripts/ arbeiten mit
// echten Daten und echter Uhr – dort ist Date.now() richtig).
describe('A57 Prüfer T29: Anpassungen in Tests immer mit simulierter Zeit', () => {
  test('jeder Aufruf von dailyAdjustments/weeklyAdjustments in tests/ gibt „now“ mit', async () => {
    const fs = await import('node:fs'); const path = await import('node:path');
    const files: string[] = [];
    const walk = (d: string) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { if (!/node_modules|test-results/.test(p)) walk(p); } else if (/\.(ts|mjs)$/.test(e.name)) files.push(p); } };
    walk('tests');
    const bad: string[] = [];
    for (const f of files) fs.readFileSync(f, 'utf8').split('\n').forEach((l, i) => { if (/\b(daily|weekly)Adjustments\(/.test(l) && !/function (daily|weekly)Adjustments/.test(l) && !/\bnow\s*:/.test(l)) bad.push(`${f}:${i + 1}`); });
    expect(bad).toEqual([]);
    expect(files.length).toBeGreaterThan(50);
  });
});

/* Fehlerart T34 (Pflichtlauf A57, Zufalls-Ablauf 21): ein Testschritt wartete endlos auf ein Feld, das beim Abmelden verschwand (blur ohne Zeitgrenze) */
describe('Fehlerart T34: Zufalls-Tester wartet nie ohne Zeitgrenze', () => {
  const pruefe = (src: string): string[] => {
    const body = src.slice(src.indexOf('async function doStep'), src.indexOf('\n}\n', src.indexOf('async function doStep')));
    const out: string[] = [];
    for (const m of body.matchAll(/el!\.(\w+)\(/g)) {
      const rest = body.slice(m.index!, body.indexOf('.catch(', m.index!));
      if (!/timeout:/.test(rest)) out.push(m[1]);
    }
    return out;
  };
  test('jede Aktion am Element in doStep hat eine Zeitgrenze', () => {
    const src = fs.readFileSync('tests/e2e/auftrag51-zufall.spec.ts', 'utf8');
    expect(src).toContain('async function doStep');
    expect(pruefe(src)).toEqual([]);
  });
  test('Gegenprobe: blur ohne Zeitgrenze wird gefunden', () => {
    const src = fs.readFileSync('tests/e2e/auftrag51-zufall.spec.ts', 'utf8').replace('blur({ timeout: 2000 })', 'blur()');
    expect(pruefe(src)).toEqual(['blur']);
  });
});

/* Fehlerart P13 (Release-Stopp 3.47.0): eine neue Plan-Regel hält der Generator mit einer eigenen Stelle ein, die nächtliche Plan-Pflege
   kannte sie nicht. Bestehende Pläne (Nutzer 1: Plan vom 19.12., Do 28.1. 2×15 min Schwelle bei 153 min Laufen) blieben falsch. */
describe('Fehlerart P13: neue Plan-Regeln gelten auch für bestehende Pläne', () => {
  const T0 = '2026-10-21';
  // älterer Plan: eine Schwellen-Einheit als 2×15 min (so sah sie vor der Regel aus)
  const oldPlan = (id: string) => {
    const w = world(id, T0); let hit: any = null;
    for (const wk of w.plan.weeks) { if (hit || wk.isRecoveryWeek || wk.startDate <= C.addDays(T0, 7)) continue;
      for (const d of wk.days) for (let k = 0; k < d.sessions.length; k++) { const s = d.sessions[k]; if (hit || !s.spec || !s.spec.lib || s.spec.lib.key !== 'run.threshold') continue;
        const b = C.libRebuild(s, 'run.threshold', 2, {}); if (!b) continue;
        d.sessions[k] = { ...s, title: b.title, plannedMinutes: b.plannedMinutes, plannedKm: b.plannedKm ?? null, description: b.description, spec: b.spec }; hit = { id: s.id, date: d.date, min: b.plannedMinutes }; } }
    const goals = Object.values(w.goals) as any[];
    return { w, hit, goals, o: { from: C.addDays(T0, 1), today: T0, goals, goalType: goals[0] && goals[0].type } as any };
  };
  for (const id of ['olympisch-erfahren', 'langdistanz-profi']) test(`${id}: Schwelle über 10 % der Laufwoche wird von der Pflege behoben`, () => {
    const { w, hit, goals, o } = oldPlan(id);
    expect(hit).not.toBeNull();
    const before = checkTrainingRules(C.applyAdjustments(w.plan.weeks, {}), w.profile, o);
    expect(before.filter(x => x.rule === 'thrShare').length).toBe(1);
    const up = planUpkeep(w.plan.weeks, w.state, w.profile, goals, T0, 1000, w.plan.meta);
    const adj: any = {}; up.adjustments.forEach(a => { adj[a.id] = a; });
    const after = checkTrainingRules(C.applyAdjustments(w.plan.weeks, adj), w.profile, o);
    expect(after.filter(x => x.rule === 'thrShare')).toEqual([]);
    // keine neue Regel verletzt, die Einheit bleibt gleich lang (die frei gewordene Zeit wird Einlaufen)
    expect(after.length).toBeLessThan(before.length);
    const s = C.planDays(C.applyAdjustments(w.plan.weeks, adj)).flatMap((d: any) => d.sessions).find((x: any) => x.id === hit.id);
    expect(s.plannedMinutes).toBe(hit.min);
    // von dir geändert: die Pflege lässt die Einheit so
    const mine = { [`user-x-${hit.id}`]: { id: `user-x-${hit.id}`, group: 'user-x', type: 'modify', sessionId: hit.id, set: { description: 'eigene Notiz' }, from_user: true, createdAt: 1, date: '2026-10-20' } };
    const up2 = planUpkeep(w.plan.weeks, { ...w.state, adjustments: mine }, w.profile, goals, T0, 1000, w.plan.meta);
    expect(up2.adjustments.filter(a => a.sessionId === hit.id)).toEqual([]);
  });
  // Prüfer für die ganze Art: jede Reparatur-Stelle des Generators gibt es auch in der Plan-Pflege, sonst steht hier der Grund
  const NOT_IN_UPKEEP: Record<string, string> = {
    capOf: 'Hilfsfunktion (Tagesgrenze), keine Reparatur',
    enforceLongRun: 'Pflege: Schritt 3 kürzt lange Einheiten genau auf die Grenze aus der Prüfung (longStep/longCap)',
    enforceVolume: 'Wochenumfang: Wochenanpassung (adjustNextWeek) nach dem echten Training, nicht nach Plan-Regeln',
    repairIntensity: 'Intensität: Wochenanpassung und Abwechslung, keine Regel in checkTrainingRules',
    varyRepeats: 'Abwechslung: Wochenanpassung (Prüfer repeat), keine Regel in checkTrainingRules',
    repairSpacing: 'Abstände (planrules): eigener Prüfer hardViolations, Reparatur über repairWeek',
    repairSports: 'Sportarten je nach Profil: nur beim Neuplanen',
  };
  test('Prüfer: Generator-Reparaturen und Plan-Pflege', () => {
    const calls = (src: string) => new Set((src.match(/\b(cap|repair|smooth|enforce|vary)[A-Z]\w*(?=\()/g) || []));
    const gen = calls(fs.readFileSync('shared/plangen.ts', 'utf8'));
    const rep = fs.readFileSync('shared/replan.ts', 'utf8'); const up = calls(rep.slice(rep.indexOf('export function planUpkeep'), rep.indexOf('export function upkeepMessage')));
    const missing = [...gen].filter(f => !up.has(f) && !NOT_IN_UPKEEP[f]);
    expect(missing).toEqual([]);
    // Gegenprobe: ohne capThrShare in der Pflege meldet der Prüfer genau diese Stelle
    const up0 = new Set([...up].filter(f => f !== 'capThrShare'));
    expect([...gen].filter(f => !up0.has(f) && !NOT_IN_UPKEEP[f])).toEqual(['capThrShare']);
    // jede Regel mit eigener Stelle ist in der Pflege eingetragen
    for (const r of ['thrShare', 'longShare', 'famStep']) expect(UPKEEP_OWN.has(r as any)).toBe(true);
  });
});
