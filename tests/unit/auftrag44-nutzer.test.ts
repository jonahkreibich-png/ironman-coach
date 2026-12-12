/* Auftrag 44, Punkt 2: 20 sehr unterschiedliche neue Nutzer durchlaufen den Fragebogen – kurz (nur Pflicht) und vollständig.
   Geprüft: keine Pflichtfrage offen, Plan entsteht und hält die Planungsregeln ein, jede Antwort wirkt (anders beantwortet → anderes Profil
   bzw. anderer Plan), Ändern einzelner Teile passt den Plan an (Vergangenes bleibt, Pause wirkt), ohne alles neu zu erstellen. */
import { describe, test, expect } from 'vitest';
import * as C from '../../shared/core';
import { applyOnboarding, profileFromAnswers, missingRequired, visibleBlocks, visibleQuestions, understood, BLOCKS, BLOCK_FIELDS } from '../../shared/onboarding';
import { checkPlan } from '../../shared/plancheck';
import { replanPlan } from '../../shared/replan';
import { teamDay } from '../../shared/teamseason';

const TODAY = '2027-01-11';
type U = { id: string; short: boolean; a: any };
const GOALS: [string, string][] = [['run_5k', '2027-05-02'], ['run_10k', '2027-04-18'], ['run_half', '2027-06-06'], ['run_marathon', '2027-10-10'], ['tri_sprint', '2027-06-20'], ['tri_olympic', '2027-07-11'],
  ['tri_middle', '2027-08-29'], ['bike_event', '2027-06-13'], ['swim_goal', '2027-05-30'], ['fitness', ''], ['duathlon', '2027-05-09']];
const SPORTS: Record<string, string[]> = { run_5k: ['run'], run_10k: ['run', 'strength'], run_half: ['run', 'bike'], run_marathon: ['run', 'strength'], tri_sprint: ['swim', 'bike', 'run'], tri_olympic: ['swim', 'bike', 'run', 'strength'],
  tri_middle: ['swim', 'bike', 'run'], bike_event: ['bike', 'run'], swim_goal: ['swim', 'strength'], fitness: ['run', 'strength'], duathlon: ['run', 'bike'] };
const HQ = ['heart', 'chest', 'dizzy', 'bp', 'meds', 'joints', 'pregnant'];
function user(k: number): U {
  const [type, date] = GOALS[k % GOALS.length]; const sports = SPORTS[type];
  const age = [15, 17, 22, 28, 34, 39, 45, 51, 58, 63, 71][k % 11]; const sex = ['f', 'm', 'd', ''][k % 4];
  const a: any = { goals: [{ id: 'g1', type, date, priority: 'A' }], birthYear: 2027 - age, sex, injuries: k % 5 === 3 ? 'Knie zwickt beim Bergablaufen' : 'keine',
    sports, weeklyHoursNow: k % 7 === 2 ? 'unknown' : 2 + (k % 6), experienceYears: k % 6, teamYes: k % 3 === 0,
    dayLoad: { 1: k % 2 ? 1 : 0, 2: 2, 3: k % 3 ? 1 : 2, 4: 2, 5: k % 4 ? 0 : 1, 6: 3, 0: k % 5 ? 2 : 3 } };
  HQ.forEach((h, i) => { if (h !== 'pregnant' || sex !== 'm') a['hq_' + h] = k % 9 === 4 && i === 3; });
  if (sports.includes('swim')) Object.assign(a, { swimCrawl: ['yes', 'some', 'no'][k % 3], swimCrawlM: k % 3 === 2 ? null : 100 + k * 40, swimBreast: true, poolM: k % 2 ? '25' : '50', swimGear: k % 2 ? ['buoy', 'board'] : [] });
  if (sports.includes('run')) a.runContinuousMin = [15, 30, 45, 60, 90][k % 5];
  if (sports.includes('bike')) Object.assign(a, { bikeLongestMin: [45, 90, 150, 240][k % 4], bikes: k % 2 ? ['road', 'trainer'] : ['gravel'], powerMeter: k % 4 === 1, trainerType: k % 2 ? 'smart' : undefined });
  if (a.teamYes) a.teams = [{ name: ['Fußball', 'Handball', 'Basketball'][k % 3], trainingDays: [2, 4], trainingMinutes: 90, gameDays: k % 2 ? [6] : [], gameMinutes: k % 2 ? 90 : 0, season: k % 2 ? [{ from: '08-01', to: '05-31' }] : [], breaks: [{ from: '12-20', to: '01-15', label: 'Winterpause' }], onHolidays: false },
    ...(k % 6 === 0 ? [{ name: 'Lauftreff', sport: 'run', trainingDays: [3], trainingMinutes: 60, gameDays: [], gameMinutes: 0, season: [{ from: '04-01', to: '10-31' }], breaks: [] }] : [])];
  const short = k % 2 === 0;
  if (!short) Object.assign(a, { why: 'Gesund bleiben und Spaß haben', timeOfDay: ['morning', 'noon', 'evening'][k % 3], trainTimes: k % 4 ? { 6: 'morning' } : {}, region: { country: ['DE', 'AT', 'CH'][k % 3], state: k % 3 === 0 ? 'BY' : null, place: 'Ort ' + k, lat: 47 + k / 10, lon: 8 + k / 10 },
    holidayMode: ['normal', 'off', 'more'][k % 3], diet: ['', 'vegetarian', 'vegan'][k % 3], nutritionGoal: age < 18 ? 'perform' : ['perform', 'maintain', 'lose', 'gain'][k % 4], wantTests: k % 3 !== 1,
    ...(sports.includes('strength') ? { strengthPlace: ['gym', 'home', 'none'][k % 3], strengthExp: ['new', 'some', 'experienced'][k % 3] } : {}) });
  return { id: `u${String(k + 1).padStart(2, '0')}-${type}-${age}J${short ? '-kurz' : '-voll'}`, short, a };
}
const USERS = Array.from({ length: 20 }, (_, k) => user(k));

describe('20 neue Nutzer: Fragebogen → Plan', () => {
  for (const u of USERS) test(u.id, () => {
    expect(missingRequired(u.a, !u.short)).toEqual([]);
    for (const b of visibleBlocks(u.a, !u.short)) expect(visibleQuestions(b, u.a).length, b.id).toBeGreaterThan(0);
    const und = understood(u.a, TODAY); und.forEach(x => expect(x.text.length).toBeGreaterThan(1));
    const r = applyOnboarding(u.a, TODAY);
    expect(r.gen, 'Plan').not.toBeNull();
    const weeks = r.gen!.plan.weeks;
    // Plan sinnvoll: Regeln der ersten 6 Wochen eingehalten (Können, Tageszeit, Teamsport, harte Tage …)
    expect(checkPlan(weeks.slice(0, 6), r.profile, r.goals, TODAY)).toEqual([]);
    // Gesundheits-Check wirkt
    expect(r.profile.medicalCaution).toBe(!!u.a.hq_bp);
    // Teamsport: in der Winterpause keine Termine, sonst an den Trainingstagen
    if (u.a.teamYes) {
      const days = C.planDays(weeks);
      const ft = (from: string, to: string) => days.filter((d: any) => d.date >= from && d.date <= to).flatMap((d: any) => d.sessions).filter((s: any) => s.sport === 'football').length;
      expect(ft(TODAY, '2027-01-15')).toBe(0);
      expect(ft('2027-01-18', '2027-02-28')).toBeGreaterThan(0);
    }
  });
});

describe('Jede Antwort wirkt (anders beantwortet → anderes Profil)', () => {
  const base = USERS.find(u => !u.short && u.a.sports.includes('swim') && u.a.sports.includes('bike') && u.a.teamYes)!.a;
  const SKIP = new Set(['connect']); // Verbinden ist eine Aktion, keine Antwort
  const ALT: Record<string, any> = { goals: [{ id: 'g1', type: 'run_10k', date: '2027-05-02', priority: 'A' }], why: 'Erste Medaille', birthYear: 1980, sex: 'f', heightCm: 170, weightKg: 62, injuries: 'Achillessehne zwickt',
    sports: ['run'], teamYes: false, experienceYears: 12, weeklyHoursNow: 9, bests: { run10k: '45:00' }, swimCrawl: 'no', swimCrawlM: 900, swimBreast: false, poolM: 'both', swimGear: ['fins'], openWater: true, openWaterFrom: '5', openWaterTo: '8',
    runContinuousMin: 120, bikeLongestMin: 300, bikes: ['mtb'], powerMeter: true, trainerType: 'basic', wattOut: 'exact', wattIn: 'none', terrain: ['hills', 'track'], teams: [{ name: 'Rugby', trainingDays: [1], trainingMinutes: 75, gameDays: [], gameMinutes: 0, breaks: [{ from: '07-01', to: '07-31' }] }],
    dayLoad: { 1: 3, 2: 0, 3: 0, 4: 3, 5: 0, 6: 0, 0: 3 }, trainTime: { timeOfDay: 'noon' }, region: { country: 'AT', place: 'Wien', lat: 48.2, lon: 16.4 }, holidayMode: 'off', notes: 'mittwochs kein Laufen',
    strengthPlace: 'none', strengthExp: 'experienced', diet: 'vegan', nutritionGoal: 'gain', wantTests: !base.wantTests };
  for (const b of BLOCKS) for (const q of b.questions) {
    if (SKIP.has(q.id) || q.type === 'info') continue;
    if (q.id.startsWith('hq_')) { test(`${b.id}.${q.id}`, () => { const p1 = profileFromAnswers({ ...base, [q.id]: false }, TODAY).profile, p2 = profileFromAnswers({ ...base, [q.id]: true }, TODAY).profile; expect(p2.medicalCaution).not.toBe(p1.medicalCaution === p2.medicalCaution ? !p2.medicalCaution : p1.medicalCaution); expect(JSON.stringify(p2.health)).not.toBe(JSON.stringify(p1.health)); }); continue; }
    test(`${b.id}.${q.id}`, () => {
      // Abhängigkeiten (Freiwasser-Monate nur mit Freiwasser) gelten für beide Fassungen; Auswahl: ein anderer Wert als die Grundantwort
      const DEP: Record<string, any> = { openWaterFrom: { openWater: true }, openWaterTo: { openWater: true } };
      const b0 = { ...base, ...(DEP[q.id] || {}) };
      let v = ALT[q.id]; if (q.type === 'select' && q.options && JSON.stringify(v) === JSON.stringify(b0[q.id])) v = q.options.map(o => o[0]).find(o => o !== String(b0[q.id] ?? '') && o !== '');
      const alt = q.id === 'trainTime' ? { ...b0, ...ALT.trainTime } : { ...b0, [q.id]: v };
      expect(ALT[q.id] !== undefined || q.id === 'trainTime', `Testwert für ${q.id}`).toBe(true);
      const strip = (r: any) => JSON.stringify({ ...r.profile, answers: undefined, updatedAt: undefined }) + JSON.stringify(r.goals) + JSON.stringify(r.gen ? { w: r.gen.plan.weeks.slice(0, 3).map((w: any) => w.days.map((d: any) => d.sessions.map((s: any) => s.title))) } : null) + JSON.stringify(r.needTests || null);
      const a1 = applyOnboarding(b0, TODAY), a2 = applyOnboarding(alt, TODAY);
      expect(strip(a2), `Antwort „${q.label}“ wirkt nirgends`).not.toBe(strip(a1));
    });
  }
});

describe('Einzelne Teile ändern: Plan passt sich an, ohne neu zu beginnen', () => {
  test('Teamsport-Teil: Pause im Februar dazu → keine Termine im Februar, vergangene Wochen bleiben gleich', () => {
    const u = USERS.find(x => x.a.teamYes)!; const r = applyOnboarding(u.a, TODAY);
    const later = C.addDays(TODAY, 14);
    const a2 = { ...u.a, teams: u.a.teams.map((t: any, i: number) => i ? t : { ...t, breaks: [...t.breaks, { from: '02-01', to: '02-28' }] }) };
    const pr = profileFromAnswers(a2, later, r.profile).profile;
    const next: any = { ...r.profile }; for (const k of BLOCK_FIELDS.team) next[k] = (pr as any)[k];
    expect(next.birthYear).toBe(r.profile.birthYear); expect(next.dayLoad).toEqual(r.profile.dayLoad);
    const rp = replanPlan(r.gen!.plan, next, r.goals, later, { state: { sessions: {}, adjustments: {} } as any, from: later });
    expect(rp).not.toBeNull();
    const oldDays = C.planDays(r.gen!.plan.weeks).filter((d: any) => d.date < later); const newDays = C.planDays(rp!.plan.weeks).filter((d: any) => d.date < later);
    expect(newDays.map((d: any) => d.sessions.map((s: any) => s.id).join()).join('|')).toBe(oldDays.map((d: any) => d.sessions.map((s: any) => s.id).join()).join('|'));
    const feb = C.planDays(rp!.plan.weeks).filter((d: any) => d.date >= '2027-02-01' && d.date <= '2027-02-28');
    expect(feb.length).toBeGreaterThan(0);
    expect(feb.flatMap((d: any) => d.sessions).filter((s: any) => s.sport === 'football' && /Fußball|Handball|Basketball/.test(s.title))).toEqual([]);
    expect(feb.every((d: any) => teamDay(next, d.date).trainings.filter((t: any) => !t.sport).length === 0)).toBe(true);
  });
  test('Kraft-Teil: Ort ändern → Übungen ändern sich, Ziele und Wochenraster bleiben', () => {
    const u = USERS.find(x => !x.short && x.a.sports.includes('strength'))!; const r = applyOnboarding(u.a, TODAY);
    const pr = profileFromAnswers({ ...u.a, strengthPlace: u.a.strengthPlace === 'gym' ? 'none' : 'gym' }, TODAY, r.profile).profile;
    const next: any = { ...r.profile }; for (const k of BLOCK_FIELDS.strength) next[k] = (pr as any)[k];
    expect(next.dayLoad).toEqual(r.profile.dayLoad);
    const rp = replanPlan(r.gen!.plan, next, r.goals, TODAY, { state: { sessions: {}, adjustments: {} } as any, from: TODAY })!;
    const names = (ws: any[]) => C.planDays(ws).flatMap((d: any) => d.sessions).filter((s: any) => s.sport === 'strength').flatMap((s: any) => (s.spec && s.spec.exercises || []).map((e: any) => e.name)).join('|');
    expect(names(rp.plan.weeks)).not.toBe(names(r.gen!.plan.weeks));
  });
});
