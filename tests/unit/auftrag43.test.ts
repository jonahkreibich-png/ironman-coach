/* Auftrag 43: „Zuletzt“ und Extra-Einheiten überall (Punkt 2). Weitere Punkte (Steigerung, Trainingswissen) stehen in eigenen Blöcken. */
import { describe, test, expect } from 'vitest';
import * as C from '../../shared/core';
import { lastDoneItem, doneItems } from '../../shared/coach/review';
import { weeklyReview } from '../../shared/coach/engine';
import { textRepeats } from '../../shared/repeatcheck';

const MON = '2027-01-04';
const add = (d: string, n: number) => C.addDays(d, n);
const base = (days: any[]) => [{ weekNumber: 1, startDate: MON, days }];
function ctx(state: any, days: any[], today = add(MON, 2)) {
  return { today, now: Date.parse(today + 'T20:00:00Z'), state: { sessions: {}, customWorkouts: {}, activities: {}, trend: [], illnessPeriods: [], adjustments: {}, settings: {}, nutrition: {}, ...state }, baseWeeks: base(days), planMeta: {}, profile: { thresholds: {}, sports: ['run', 'bike'], skills: {} }, goals: [] } as any;
}
const ms = (date: string, hhmm: string) => Date.parse(`${date}T${hhmm}:00+01:00`);

describe('Zuletzt: jede Art nach Datum und Uhrzeit, „+1“', () => {
  const days = [{ date: MON, sessions: [{ id: 's1', sport: 'run', title: 'Lockerer Lauf', plannedMinutes: 40 }] }, { date: add(MON, 1), sessions: [{ id: 's2', sport: 'bike', title: 'Rad locker', plannedMinutes: 60 }] }];
  test('Plan-Einheit morgens, Extra-Einheit abends am selben Tag → Extra zuerst, „+1“', () => {
    const c = ctx({ sessions: { s2: { completed: true, activityId: 'a2' } }, activities: { a2: { id: 'a2', sport: 'bike', date: add(MON, 1), startMs: ms(add(MON, 1), '07:00'), min: 60, sessionId: 's2' } },
      customWorkouts: { [add(MON, 1)]: [{ id: 'c1', sport: 'run', title: 'Abendlauf', completed: true, time: '18:30', metrics: { min: 30 } }] } }, days);
    const l = lastDoneItem(c, c.today)!;
    expect(l.key).toBe('c1'); expect(l.more).toBe(1); expect(l.timeKnown).toBe(true);
  });
  test('Aufzeichnung ohne Eintrag (neuer als die Plan-Einheit) zählt als „Zuletzt“', () => {
    const c = ctx({ sessions: { s1: { completed: true } }, activities: { x: { id: 'x', sport: 'swim', date: add(MON, 1), startMs: ms(add(MON, 1), '06:30'), min: 45, name: 'Schwimmen' } } }, days);
    const l = lastDoneItem(c, c.today)!;
    expect(l.key).toBe('x'); expect(l.title).toBe('Schwimmen'); expect(l.more).toBe(0);
  });
  test('gleicher Tag, Reihenfolge nach Uhrzeit (nicht nach Eintragsreihenfolge)', () => {
    const c = ctx({ sessions: { s2: { completed: true, time: '19:00' } }, customWorkouts: { [add(MON, 1)]: [{ id: 'c1', sport: 'run', title: 'Frühlauf', completed: true, time: '06:00' }] } }, days);
    expect(doneItems(c, MON, c.today).map(d => d.key)).toEqual(['c1', 's2']);
    expect(lastDoneItem(c, c.today)!.key).toBe('s2');
  });
  test('nichts erledigt → nichts', () => { expect(lastDoneItem(ctx({}, days), add(MON, 2))).toBeNull(); });
});

describe('Extra-Einheiten zählen überall', () => {
  const days = [{ date: MON, sessions: [{ id: 's1', sport: 'run', title: 'Lauf', plannedMinutes: 40 }] }];
  const state = { sessions: { s1: { completed: true, metrics: { min: 40 } } }, customWorkouts: { [add(MON, 2)]: [{ id: 'c1', sport: 'bike', title: 'Extra Rad', completed: true, metrics: { min: 50 } }] },
    activities: { a9: { id: 'a9', sport: 'run', date: add(MON, 3), startMs: ms(add(MON, 3), '18:00'), min: 35, km: 7, avgHr: 150, paceSecKm: 300 } } };
  test('Woche: Zahl der Extra-Einheiten (eigene Einträge und Aufzeichnungen)', () => {
    const S = C.weekSummary({ ...ctx(state, days).state }, base(days), add(MON, 6));
    expect(S.nExtra).toBe(2); expect(S.extra).toBeGreaterThan(0);
  });
  test('Coach-Wochenrückblick nennt sie und hat keine Wiederholung', () => {
    const c = ctx(state, days, add(MON, 6));
    const m = weeklyReview(c, add(MON, 6), [], null);
    expect(m.text).toMatch(/1 von 1 Einheiten geschafft und 2 extra/);
    expect(textRepeats(m.text)).toEqual([]);
  });
  test('Bestwerte (Mitteilung „Neuer Bestwert“) auch aus Aufzeichnungen ohne Eintrag', () => {
    const e = C.perfEntries(ctx(state, days).state, base(days));
    expect(e.some((x: any) => x.id === 'a9' && x.eff > 0)).toBe(true);
  });
});

/* ---------- Punkt 3: Steigerung nach echten Ergebnissen ---------- */
import { runQualitySpec, swimQuality, chainLine } from '../../shared/workoutbuild';
import * as W from '../../shared/workouts';
import { pickQuality } from '../../shared/workoutlib';
import { strengthProgress } from '../../shared/strength';
import { structureOf } from '../../shared/coach/explain';

const runSess = (id: string, stage: number) => { const b = W.build(runQualitySpec('run.threshold', stage, {} as any, 'run_half', {})!); return { id, sport: 'run', ...b }; };
const swimSess = (id: string, stage: number) => { const base = W.swimNormal({} as any, 'endurance', 50, 'build', 400, 0); const b = W.build(swimQuality('swim.css', stage, base, { repMax: 400, learner: false, minutes: 50 })); return { id, sport: 'swim', ...b }; };

describe('Kette: Stand und nächste Stufe in der Warum-Zeile', () => {
  test('Schwelle Stufe 2: „Stufe 2 von 5 (3 × 10 min)“, als Nächstes 2 × 15 min', () => {
    const s = runSess('r', 1);
    const line = chainLine(s)!;
    expect(line).toMatch(/^Schwellen-Intervalle: Stufe 2 von 5 \(3 × 10 min\)\. Als Nächstes 2 × 15 min, wenn diese Einheit laut deinen Werten klappt/);
    const x = structureOf({ ...s, date: MON }, { thresholds: {}, sports: ['run'], skills: {} } as any, MON)!;
    expect(x.why).toContain('Stufe 2 von 5');
    expect(textRepeats(x.why || '')).toEqual([]);
  });
  test('oberste Stufe: kein „Als Nächstes“', () => { expect(chainLine(runSess('r', 4))).toMatch(/Oberste Stufe erreicht/); });
  test('Schwimmen (CSS): nächste Stufe aus denselben Bausteinen', () => { expect(chainLine(swimSess('w', 0))).toMatch(/CSS-Intervalle: Stufe 1 von 4 \(8 × 100 m\)\. Als Nächstes 10 × 100 m/); });
});

describe('Steigerung nach Ergebnis (eine Regel für Plan-Anpassung und Daten-Check)', () => {
  const T = add(MON, 20);
  const wk = (sessions: [string, any][]) => [{ weekNumber: 1, startDate: MON, days: sessions.map(([d, s]) => ({ date: d, sessions: [s] })) }];
  test('Schwimmen: zweimal nicht geschafft → eine Stufe leichter (vorher nur Laufen und Rad)', () => {
    const w = wk([[add(MON, 5), swimSess('a', 2)], [add(MON, 12), swimSess('b', 2)]]);
    const st = { sessions: { a: { completed: true, rpe: 9.5 }, b: { completed: true, rpe: 9.5 } }, activities: {}, customWorkouts: {}, trend: [], illnessPeriods: [], adjustments: {}, settings: {} };
    expect(C.libStatus(st, w, T)['swim.css']).toMatchObject({ stage: 2, target: 1 });
  });
  test('geschafft → nächste Stufe erlaubt; später ausgelassene höhere Stufe zählt nicht als Nachweis', () => {
    const w = wk([[add(MON, 5), runSess('a', 1)], [add(MON, 12), runSess('b', 2)]]);
    const st = { sessions: { a: { completed: true, rpe: 6 }, b: { skipped: true } }, activities: {}, customWorkouts: {}, trend: [], illnessPeriods: [], adjustments: {}, settings: {} };
    expect(C.libStatus(st, w, T)['run.threshold']).toMatchObject({ stage: 1, target: 2 });
  });
  test('Pause: 4 Wochen in der Sportart nichts → eine Stufe zurück; 6 Wochen → zwei; seltene Form bei normalem Training → keine Pause', () => {
    const w = wk([[MON, runSess('a', 3)]]);
    const base = { sessions: { a: { completed: true, rpe: 6 } }, activities: {}, customWorkouts: {}, trend: [], illnessPeriods: [], adjustments: {}, settings: {} };
    expect(C.libStatus(base, w, add(MON, 28))['run.threshold']).toMatchObject({ result: 'pause', target: 2 });
    expect(C.libStatus(base, w, add(MON, 43))['run.threshold']).toMatchObject({ result: 'pause', target: 1 });
    const trained = { ...base, customWorkouts: { [add(MON, 20)]: [{ id: 'c', sport: 'run', title: 'Lauf', completed: true, metrics: { min: 40 } }] } };
    expect(C.libStatus(trained, w, add(MON, 28))['run.threshold']).toMatchObject({ result: 'up', target: 4 });
  });
});

/* Auftrag 54 (P9, Langzeit-Simulation): zweimal nicht geschafft → leichtere Stufe; die nächste Woche hatte die Form gekürzt (30 min).
   Der Umbau baute die volle Länge (59 min) – dann verlangte die Mindest-Häufigkeit einen zweiten Lauf. Jetzt: nie länger als geplant. */
describe('Auftrag 54 (P9): Stufenwechsel in der Wochenanpassung macht keine Einheit länger', () => {
  const T = add(MON, 13);
  for (const [sport, mk, key] of [['run', runSess, 'run.threshold'], ['swim', swimSess, 'swim.css']] as const) test(`${sport}: gekürzte Einheit der nächsten Woche bleibt höchstens so lang`, () => {
    const a = mk('a', 2), b = mk('b', 2), n0 = mk('n', 2);
    const short = W.rebuildScaled(n0, 0.55)!; const n = { ...n0, ...short };
    const weeks = [0, 1, 2].map(i => ({ weekNumber: i + 1, startDate: add(MON, 7 * i), endDate: add(MON, 7 * i + 6), phase: 'build',
      days: Array.from({ length: 7 }, (_, d) => ({ date: add(MON, 7 * i + d), sessions: i === 0 && d === 5 ? [a] : i === 1 && d === 5 ? [b] : i === 2 && d === 2 ? [n] : [] })) }));
    const st: any = { profile: { sports: [sport] }, sessions: { a: { completed: true, rpe: 9.5 }, b: { completed: true, rpe: 9.5 } }, activities: {}, customWorkouts: {}, trend: [], illnessPeriods: [], adjustments: {}, settings: {} };
    expect(C.libStatus(st, weeks, T)[key]).toMatchObject({ target: 1 });
    const res = C.weeklyAdjustments(st, weeks, T, { now: 1 }).adjustments.filter((x: any) => x.sessionId === 'n' && x.set && x.set.plannedMinutes != null);
    if (sport === 'run') expect(res.length).toBe(1); // die leichtere Stufe kommt, nur kürzer
    for (const x of res) expect(`${x.id}: ${x.set.plannedMinutes}`).toBe(`${x.id}: ${Math.min(x.set.plannedMinutes, n.plannedMinutes + 2)}`);
  });
});

describe('Niveau: Startstufe und Steigerungstempo', () => {
  const o = (level: any) => ({ phase: 'build' as const, goal: 'run_half', level, terrain: null, gear: [] });
  test('Einsteiger steigen halb so schnell (höchstens Stufe 3), Fortgeschrittene beginnen auf der ersten, Erfahrene (18-59) auf der zweiten Stufe (Auftrag 44, Vorschlag I)', () => {
    const first = (lv: any) => pickQuality('run', 0, o(lv))!;
    expect(first('advanced').stage).toBe(0);
    expect(first('experienced').stage).toBe(1);
    expect(pickQuality('run', 0, { ...o('experienced'), noZ5: true })!.stage).toBe(0);
    const beg = Array.from({ length: 12 }, (_, n) => pickQuality('run', n, o('beginner'))!).filter(p => p.key === 'run.threshold').map(p => p.stage);
    expect(Math.max(...beg)).toBeLessThanOrEqual(2);
    for (let i = 1; i < beg.length; i++) expect(beg[i] - beg[i - 1]).toBeLessThanOrEqual(1);
  });
});

describe('Kraft: Steigerung aus den eingetragenen Sätzen', () => {
  const h = (date: string, ex: any[], rpe: number | null = 7) => ({ date, id: 'k' + date, exercises: ex, rpe });
  const plan = [{ name: 'Kniebeuge', sets: 3, reps: '8' }, { name: 'Liegestütz', sets: 3, reps: '10' }, { name: 'Unterarmstütz', sets: 3, reps: '45 s' }];
  test('alles geschafft: Gewicht +5 kg (Beine ab 40 kg), Körpergewicht +1 Wiederholung, Halten +5 s', () => {
    const r = strengthProgress([h(add(MON, -3), [{ name: 'Kniebeuge', sets: 3, reps: '8', kg: 60 }, { name: 'Liegestütz', sets: 3, reps: '10' }, { name: 'Unterarmstütz', sets: 3, reps: '45 s' }])], MON, 'x', plan);
    expect(r.map(x => x.next)).toEqual(['3 × 8 mit 65 kg', '3 × 11', '3 × 50 s']);
    expect(r.every(x => x.dir === 'up')).toBe(true);
  });
  test('nicht geschafft: gleich; zweimal nicht geschafft: 10 % leichter; sehr hart: gleich', () => {
    const miss = (d: string) => h(d, [{ name: 'Kniebeuge', sets: 3, reps: '6', kg: 60 }]);
    expect(strengthProgress([miss(add(MON, -3))], MON, 'x', plan.slice(0, 1))[0]).toMatchObject({ dir: 'stay', next: '3 × 6 mit 60 kg' });
    expect(strengthProgress([miss(add(MON, -3)), miss(add(MON, -7))], MON, 'x', plan.slice(0, 1))[0]).toMatchObject({ dir: 'down', next: '3 × 6 mit 55 kg' });
    expect(strengthProgress([h(add(MON, -3), [{ name: 'Kniebeuge', sets: 3, reps: '8', kg: 60 }], 9.5)], MON, 'x', plan.slice(0, 1))[0].dir).toBe('stay');
  });
  test('Jugendliche und Einsteiger: erst Wiederholungen, dann Gewicht', () => {
    const r = strengthProgress([h(add(MON, -3), [{ name: 'Kniebeuge', sets: 3, reps: '8', kg: 30 }])], MON, 'x', plan.slice(0, 1), { minor: true })[0];
    expect(r.next).toBe('3 × 9 mit 30 kg'); expect(r.why).toMatch(/erst eine Wiederholung mehr/);
  });
});

/* ---------- Punkt 4: fehlendes Trainingswissen ---------- */
import { monotonyStrain } from '../../shared/coach/analysis';
import { converse } from '../../shared/coach/dialog';
import { runTestUpdate } from '../../shared/fields';
import { shoeTotals, shoeHint, menopauseHint } from '../../shared/care';
import { pathHint, goalPath } from '../../shared/goals';
import { generatePlan } from '../../shared/plangen';
import { applyOnboarding } from '../../shared/onboarding';
import { manyUsers } from '../../fixtures/manyusers';
import { KNOWLEDGE, rulesForAi } from '../../shared/trainingknowledge';

describe('Monotonie und Strain (Foster)', () => {
  const day = (i: number) => add(MON, i);
  test('jeden Tag gleich viel nach Wochen mit Ruhetagen → Monotonie hoch, Strain deutlich über dem Schnitt', () => {
    const d: Record<string, number> = {};
    for (let i = 0; i < 28; i++) d[day(i)] = [1, 3, 5].includes(i % 7) ? 80 : 0;
    for (let i = 28; i < 35; i++) d[day(i)] = 60 + (i % 2) * 5;
    const r = monotonyStrain(d, day(34))!;
    expect(r.monotony).toBeGreaterThanOrEqual(2); expect(r.strain).toBeGreaterThan(r.prevStrain * 1.3);
  });
  test('mit Ruhetagen bleibt die Monotonie niedrig', () => {
    const d: Record<string, number> = {}; for (let i = 0; i < 35; i++) d[day(i)] = [1, 3, 5].includes(i % 7) ? 80 : 0;
    expect(monotonyStrain(d, day(34))!.monotony).toBeLessThan(2);
  });
});

describe('Coach: Formverlust, Koffein, Schweißrate, Magen, Eisen, Weg zum Ziel', () => {
  const days = [{ date: MON, sessions: [{ id: 's1', sport: 'run', title: 'Lauf', plannedMinutes: 40 }] }];
  const ask = (q: string, profile: any = {}) => { const c = ctx({}, days, add(MON, 2)); c.profile = { ...c.profile, birthYear: 1990, ...profile }; return converse(c, {}, q).reply; };
  test('„Warum bin ich unfitter geworden?“ erklärt mit Daten und Wiederaufbau', () => {
    const r = ask('Warum bin ich unfitter geworden?');
    expect(r.text).toMatch(/Wiederaufbau|zu wenig Daten/); expect(textRepeats(r.text)).toEqual([]);
  });
  test('Koffein: Erwachsene mit Menge, unter 18 keine Empfehlung', () => {
    expect(ask('Soll ich vor dem Rennen Koffein nehmen?').text).toMatch(/3 mg pro kg/);
    expect(ask('Soll ich vor dem Rennen Koffein nehmen?', { birthYear: 2011 }).text).toMatch(/unter 18 nicht/);
  });
  test('Schweißrate, Magen-Training, Eisen/Vitamin D', () => {
    expect(ask('Wie messe ich meine Schweißrate?').text).toMatch(/nackt wiegen/);
    expect(ask('Mein Magen verträgt keine Gels, was tun?').text).toMatch(/Magen-Training/);
    expect(ask('Ich bin seit Wochen müde, Eisen?').text).toMatch(/Ferritin/);
  });
  test('Weg zum Ironman', () => {
    expect(goalPath('tri_long').map(s => s.type)).toEqual(['tri_sprint', 'tri_olympic', 'tri_middle', 'tri_long']);
    expect(pathHint('tri_long', 0.5)).toMatch(/Sprint .* Olympisch .* 70\.3 .* Ironman/);
    expect(pathHint('tri_long', 5)).toBeNull();
    expect(ask('Wie ist der Weg zum Ironman langfristig?', { experienceYears: 1 }).text).toMatch(/Olympisch/);
  });
});

describe('Test-Varianten mit gleichen Bedingungen', () => {
  const mk = (sport: string, title: string, testKind: string, metrics: any) => ({ weeks: [{ weekNumber: 1, startDate: MON, days: [{ date: MON, sessions: [{ id: 't', sport, title, spec: { kind: 'test', testKind, steps: [] } }] }] }], state: { sessions: { t: { completed: true, metrics } }, activities: {} } });
  const prof = { thresholds: { lthrRun: 170, thresholdPaceRunSec: 300, lthrBike: 160, ftp: 220, cssSec: 110 }, powerMeter: true, skills: {}, appliedTests: [] };
  test('5 km: Pace wie im 5-km-Wettkampf umgerechnet, Puls / 1,03', () => {
    const x = mk('run', 'Lauftest 5 km', '5k', { testHr: 175, testPace: '4:40' });
    const u = runTestUpdate(x.state, x.weeks, prof, MON)!;
    expect(u.thresholds.lthrRun).toBe(170); expect(u.thresholds.thresholdPaceRunSec).toBeGreaterThan(280);
  });
  test('Rad 2 × 8: FTP 90 %, Rampe: FTP 75 % der besten Minute ohne Schwellenpuls', () => {
    const a = mk('bike', 'Radtest 2 × 8 min', '2x8', { testHr: 166, testPower: 250 });
    expect(runTestUpdate(a.state, a.weeks, prof, MON)!.thresholds).toMatchObject({ ftp: 225, lthrBike: 159 });
    const r = mk('bike', 'Rampentest Rad', 'ramp', { testPower: 300 });
    const ur = runTestUpdate(r.state, r.weeks, prof, MON)!;
    expect(ur.thresholds.ftp).toBe(225); expect(ur.thresholds.lthrBike).toBeUndefined();
  });
  test('Schwimmen T30: 1500 m in 30 min → CSS 2:00/100 m', () => {
    const s = mk('swim', 'Schwimmtest T30', 't30', { t30m: 1500 });
    expect(runTestUpdate(s.state, s.weeks, { ...prof, thresholds: { cssSec: 115 } }, MON)!.thresholds.cssSec).toBe(120);
  });
  test('gewählte Art kommt im Plan wieder', () => {
    expect(W.testFor('run', {} as any, { run: '5k' }).title).toBe('Lauftest 5 km');
    expect(W.testFor('bike', {} as any, { bike: 'ramp' }, { watts: false }).title).toBe('Radtest 20 min');
    expect(W.testFor('swim', {} as any, { swim: 't30' }).tip).toMatch(/gleiche Strecke/);
  });
});

describe('Schuh-Kilometer aus dem Feld „Schuh“, Wechseljahre', () => {
  test('km je Schuh, Hinweis ab 600 km bei kürzlich benutztem Schuh', () => {
    const days: any[] = []; const sessions: any = {};
    for (let i = 0; i < 70; i++) { const d = add(MON, -i * 2); days.push({ date: d, sessions: [{ id: 'r' + i, sport: 'run', title: 'Lauf' }] }); sessions['r' + i] = { completed: true, metrics: { km: 10, shoe: i % 2 ? 'Pegasus 40' : 'pegasus  40' } }; }
    const st = { sessions, activities: {}, customWorkouts: {} };
    const wk = [{ weekNumber: 1, startDate: days[days.length - 1].date, days: days.reverse() }];
    expect(shoeTotals(st, wk, MON)[0]).toMatchObject({ km: 700 });
    expect(shoeHint(st, wk, null, MON)).toMatch(/etwa 700 km/);
  });
  test('Wechseljahre: Hinweis nur montags und nur, wenn eingetragen; Plan mit mindestens so viel Kraft wie ohne', () => {
    expect(menopauseHint(true, MON)).toMatch(/Krafttraining 2×/); expect(menopauseHint(true, add(MON, 1))).toBeNull(); expect(menopauseHint(false, MON)).toBeNull();
    const u = manyUsers().find(x => x.id === 'n57-mama')!; const r = applyOnboarding(JSON.parse(JSON.stringify(u.answers)), '2026-10-19');
    const p0 = { ...r.profile, birthYear: 1980 };
    const count = (prof: any) => generatePlan({ profile: prof, goals: r.goals, today: '2026-10-19' } as any).plan.weeks.slice(0, 6).flatMap((w: any) => w.days.flatMap((d: any) => d.sessions)).filter((s: any) => s.sport === 'strength').length;
    expect(count({ ...p0, menopause: true })).toBeGreaterThanOrEqual(count(p0));
  });
});

describe('Trainingswissen: neue Regeln mit Quelle, Status und Nutzung', () => {
  const NEW = ['progress-results', 'monotony', 'form-loss', 'gut-training', 'sweat-rate', 'caffeine', 'iron-vitd', 'menopause', 'test-variants', 'shoe-km', 'goal-path'];
  test('jede neue Regel hat Quelle, Status, Ort und steht im Coach-Kontext', () => {
    for (const id of NEW) { const k = KNOWLEDGE.find(x => x.id === id)!; expect(k, id).toBeTruthy(); expect(k.source.length).toBeGreaterThan(5); expect(['neu', 'verbessert']).toContain(k.status); expect(k.where.length).toBeGreaterThan(5); expect(rulesForAi()).toContain(k.title); }
  });
});

/* Auftrag 43, große Prüfung (Simulation S36-v36-bike-event-test): nach dem Neu-Planen hatte die Erholungswoche nur 4 Einheiten; Verlängern
   stieß an Tagesgrenzen und die Grenze der langen Ausfahrt → 49 % der Aufbauwoche (Regel: mindestens die Hälfte). Jetzt kommt nach allen
   Kürzungen eine lockere Einheit an einem freien Tag dazu (nie neben derselben Sportart, 2 Ruhetage bleiben). */
import { enforceRecovery } from '../../shared/plangen';
describe('Erholungswoche nie unter der Hälfte (lockere Einheit an freiem Tag)', () => {
  const ctxP: any = {};
  const mk = (id: string, spec: any) => ({ ...W.build(spec), id });
  const day = (i: number, sessions: any[]) => ({ date: add('2028-03-27', i), sessions });
  const prev = { weekNumber: 72, startDate: '2028-03-27', phase: 'specific', days: [day(0, []), day(1, [mk('p1', W.bikeEasy(ctxP, 65))]), day(2, [mk('p2', W.runEasy(ctxP, 20))]), day(3, [mk('p3', W.bikeEasy(ctxP, 55))]), day(4, []), day(5, [mk('p4', W.bikeEasy(ctxP, 70))]), day(6, [mk('p5', W.runEasy(ctxP, 25)), mk('p6', W.runEasy(ctxP, 60))])] };
  const rec = () => ({ weekNumber: 73, startDate: '2028-04-03', phase: 'build', isRecoveryWeek: true, days: [0, 1, 2, 3, 4, 5, 6].map(i => ({ date: add('2028-04-03', i), sessions: i === 1 ? [mk('r1', W.runEasy(ctxP, 25))] : i === 3 ? [mk('r2', W.runEasy(ctxP, 25))] : i === 5 ? [mk('r3', W.bikeEasy(ctxP, 70))] : i === 6 ? [mk('r4', W.runEasy(ctxP, 30))] : [] })) });
  const own = (w: any) => w.days.flatMap((d: any) => d.sessions).filter((s: any) => s && s.sport !== 'rest').reduce((a: number, s: any) => a + s.plannedMinutes, 0);
  const cap = (d: string) => [1, 5].includes(new Date(d + 'T12:00:00Z').getUTCDay()) ? 0 : 60;
  test('unter der Hälfte → eine lockere Einheit an einem freien Tag, Woche danach mindestens 50 %', () => {
    const w = rec(); const before = own(w); const ref = own(prev);
    expect(before / ref).toBeLessThan(0.52);
    enforceRecovery([w], prev, new Set(), cap, true);
    const added = w.days.flatMap((d: any) => d.sessions).filter((s: any) => /-er$/.test(s.id));
    expect(added.length).toBe(1);
    expect(own(w) / ref).toBeGreaterThanOrEqual(0.5);
    const at = w.days.findIndex((d: any) => d.sessions.includes(added[0]));
    // nicht neben derselben Sportart, Tag erlaubt, mindestens 2 freie Tage übrig
    expect([w.days[at - 1], w.days[at + 1]].filter(Boolean).some((d: any) => d.sessions.some((s: any) => s.sport === added[0].sport))).toBe(false);
    expect(cap(w.days[at].date)).toBeGreaterThan(0);
    expect(w.days.filter((d: any) => !d.sessions.some((s: any) => s.sport !== 'rest')).length).toBeGreaterThanOrEqual(2);
  });
  test('zweiter Durchgang fügt nichts mehr dazu', () => {
    const w = rec(); enforceRecovery([w], prev, new Set(), cap, true);
    const n = w.days.flatMap((d: any) => d.sessions).length;
    enforceRecovery([w], prev, new Set(), cap, true);
    expect(w.days.flatMap((d: any) => d.sessions).length).toBe(n);
  });
});

/* Auftrag 53: kein Satzende nach „ca.“ – Ein- und Auslaufen mit gleicher Zone sind keine Wiederholung, ein echter doppelter Satz schon */
import { sentenceRepeats as sr53 } from '../../shared/repeatcheck';
describe('Wiederholungs-Prüfer: Abkürzungen (Auftrag 53)', () => {
  test('„ca. 1,3 km“ trennt keinen Satz', () => {
    expect(sr53('1. Einlaufen: 10 min (ca. 1,3 km) ganz locker (Z1: 7:42–8:17/km, Puls unter 119)\n3. Auslaufen: 5 min (ca. 600 m) ganz locker (Z1: 7:42–8:17/km, Puls unter 119)')).toEqual([]);
    expect(sr53('Heute locker laufen, etwa 40 Minuten. Heute locker laufen, etwa 40 Minuten.').length).toBe(1);
  });
});
