/* Auftrag 42/44: Ernährungsziel, Saison und Pausen, Feiertage, mehrere Teams, Gesundheits-Check, Trainingszeit, Kraft nach Ort,
   Wetter-Regeln, Vorschläge I, J, L. Reine Logik (shared); die Abläufe im Browser stehen in tests/e2e/auftrag44.spec.ts. */
import { describe, test, expect } from 'vitest';
import * as C from '../../shared/core';
import { easter, holidaysOf, teamFreeDay, ownHoliday } from '../../shared/holidays';
import { parseDayMonth, fmtDayMonth, inRange, normTeam, teamActive, teamOffReason, teamDay, teamWeek, setTeams, breakQuestion, seasonText, monthRange } from '../../shared/teamseason';
import { healthFromAnswers, healthAdvice, healthText } from '../../shared/health';
import { weatherHints, isOutdoor, parseForecast } from '../../shared/weather';
import { nutritionTargets, goalAllowedFor } from '../../shared/nutrition';
import { adaptStrength, strengthArea, testVariantSwaps, build, testFor } from '../../shared/workouts';
import { applyOnboarding, profileFromAnswers, visibleBlocks, missingRequired, BLOCKS, blockAnswered } from '../../shared/onboarding';
import { defaultProfile, type TeamSport } from '../../shared/profile';
import { generatePlan, dayCapOn } from '../../shared/plangen';
import { checkPlan } from '../../shared/plancheck';
import { sessionStart } from '../../server/src/notify';

const team = (o: Partial<TeamSport> = {}): TeamSport => ({ name: 'Fußball', trainingDays: [2, 4], trainingMinutes: 90, gameDays: [6], gameMinutes: 90, ...o });

describe('Feiertage (ohne Kosten berechnet)', () => {
  test('Ostersonntag für mehrere Jahre', () => {
    expect(easter(2026)).toBe('2026-04-05'); expect(easter(2027)).toBe('2027-03-28'); expect(easter(2030)).toBe('2030-04-21');
  });
  test('Bundesländer: Fronleichnam in Bayern, nicht in Berlin; Reformationstag in Sachsen', () => {
    expect(holidaysOf(2027, 'DE', 'BY')['2027-05-27']).toBe('Fronleichnam');
    expect(holidaysOf(2027, 'DE', 'BE')['2027-05-27']).toBeUndefined();
    expect(holidaysOf(2027, 'DE', 'SN')['2027-10-31']).toBe('Reformationstag');
    expect(holidaysOf(2027, 'DE', 'SN')['2027-11-17']).toBe('Buß- und Bettag');
    expect(holidaysOf(2027, 'AT', null)['2027-12-08']).toBe('Mariä Empfängnis');
    expect(holidaysOf(2027, 'CH', null)['2027-08-01']).toBe('Bundesfeier');
  });
  test('Teamsport frei an 24.12., 25.12., 31.12. – auch ohne Land; normale Tage nicht', () => {
    for (const d of ['2027-12-24', '2027-12-25', '2027-12-26', '2027-12-31', '2028-01-01']) expect(teamFreeDay(d, null)).toBeTruthy();
    expect(teamFreeDay('2027-12-23', null)).toBeNull();
    expect(teamFreeDay('2027-05-27', null)).toBeNull(); // Fronleichnam nur mit Land
    expect(ownHoliday('2027-12-24', null)).toBeNull(); // Heiligabend ist kein Feiertag fürs eigene Training
  });
});

describe('Teamsport-Saison und Pausen (jedes Jahr)', () => {
  test('Tag/Monat lesen wie ein Mensch schreibt', () => {
    expect(parseDayMonth('15.12.')).toBe('12-15'); expect(parseDayMonth('15.12')).toBe('12-15'); expect(parseDayMonth('5.1.')).toBe('01-05');
    expect(parseDayMonth('1512')).toBe('12-15'); expect(parseDayMonth('31.2.')).toBeNull(); expect(parseDayMonth('abc')).toBeNull(); expect(parseDayMonth('')).toBeNull();
    expect(fmtDayMonth('01-31')).toBe('31.1.');
  });
  test('Zeitraum über den Jahreswechsel', () => {
    const r = { from: '12-15', to: '01-31' };
    expect(inRange('12-20', r)).toBe(true); expect(inRange('01-10', r)).toBe(true); expect(inRange('02-01', r)).toBe(false); expect(inRange('12-14', r)).toBe(false);
  });
  test('Winterpause gilt jedes Jahr, Saison Aug–Mai, endet am …', () => {
    const ts = team({ season: [monthRange(8, 5)], breaks: [{ from: '12-15', to: '01-31' }], endsAt: '2029-06-30' });
    expect(teamOffReason(ts, '2027-12-20')).toBe('break'); expect(teamOffReason(ts, '2028-12-20')).toBe('break');
    expect(teamOffReason(ts, '2027-07-07')).toBe('season'); expect(teamOffReason(ts, '2027-09-07')).toBeNull();
    expect(teamOffReason(ts, '2029-09-04')).toBe('ended');
    expect(seasonText(ts)).toMatch(/Saison Aug–Mai.*Pause 15\.12\.–31\.1\..*endet am 30\.06\.2029/);
  });
  test('alte Daten (seasonFrom/seasonTo mit Jahr) werden zur jährlichen Saison', () => {
    const old = team({ seasonFrom: '2026-08-15', seasonTo: '2027-05-31' });
    const n = normTeam(old);
    expect(n.season).toEqual([{ from: '08-15', to: '05-31' }]);
    expect(teamActive(old, '2028-09-05')).toBe(true); // vorher: nach dem 31.05.2027 nie wieder Teamsport
    expect(teamActive(old, '2028-07-04')).toBe(false);
    expect(normTeam(team({ seasonFrom: null, seasonTo: null })).season).toEqual([]);
  });
  test('Feiertage: kein Termin, außer „auch an Feiertagen“', () => {
    const p: any = { teamSport: team({ trainingDays: [6] }), region: { country: 'DE', state: 'BY' } };
    expect(teamDay(p, '2027-12-25').trainings.length + teamDay(p, '2027-12-25').games.length).toBe(0);
    p.teamSport = team({ gameDays: [6], onHolidays: true });
    expect(teamDay(p, '2027-12-25').games.length).toBe(1);
  });
  test('mehrere Teams: jedes mit eigener Saison', () => {
    const p: any = { sports: ['run'], teamSport: null, moreTeams: [] };
    setTeams(p, [team(), team({ name: 'Lauftreff', sport: 'run', trainingDays: [3], gameDays: [], gameMinutes: 0, season: [monthRange(4, 10)] })]);
    expect(p.teamSport.name).toBe('Fußball'); expect(p.moreTeams[0].name).toBe('Lauftreff'); expect(p.sports).toContain('football');
    expect(teamDay(p, '2027-06-09').trainings.map((x: any) => x.name)).toEqual(['Lauftreff']); // Mittwoch im Juni
    expect(teamDay(p, '2027-12-08').trainings).toEqual([]); // Lauftreff nur April–Oktober
    expect(teamWeek(p, '2027-06-07').count).toBe(4);
  });
  test('Frage vor der Winterpause: einmal pro Jahr, nicht wenn schon eine Pause eingetragen ist', () => {
    const p: any = { teamSport: team() };
    expect(breakQuestion(p, '2027-11-20')!.kind).toBe('winter');
    expect(breakQuestion(p, '2027-10-20')).toBeNull();
    expect(breakQuestion({ teamSport: team({ breaks: [{ from: '12-20', to: '01-10' }] }) }, '2027-11-20')).toBeNull();
    expect(breakQuestion({ teamSport: team({ askedBreak: { winter: 2027 } }) }, '2027-11-20')).toBeNull();
    expect(breakQuestion({ teamSport: team({ askedBreak: { winter: 2027 } }) }, '2028-11-20')!.kind).toBe('winter');
  });
});

describe('Plan mit Pausen, Feiertagen und mehreren Teams', () => {
  const answers = (extra: any = {}) => ({ birthYear: 1990, sports: ['run', 'bike'], weeklyHoursNow: 5, runContinuousMin: 60, bikeLongestMin: 120, injuries: 'keine',
    goals: [{ type: 'run_half', date: '2028-04-02', priority: 'A' }], dayLoad: { 1: 2, 2: 2, 3: 2, 4: 2, 5: 1, 6: 3, 0: 3 }, teamYes: true, ...extra });
  const TODAY = '2027-11-29';
  test('Winterpause: keine Teamsport-Termine, danach wieder; Plan-Prüfer meldet nichts', () => {
    const r = applyOnboarding(answers({ teams: [team({ breaks: [{ from: '12-15', to: '01-31' }] })] }), TODAY);
    const days = C.planDays(r.gen!.plan.weeks);
    const ft = (from: string, to: string) => days.filter((d: any) => d.date >= from && d.date <= to).flatMap((d: any) => d.sessions).filter((s: any) => s.sport === 'football').length;
    expect(ft('2027-12-15', '2028-01-31')).toBe(0);
    expect(ft('2027-12-01', '2027-12-14')).toBeGreaterThan(0);
    expect(ft('2028-02-01', '2028-02-29')).toBeGreaterThan(0);
    expect(checkPlan(r.gen!.plan.weeks, r.profile, r.goals, TODAY).filter(i => i.rule === 'teamSport')).toEqual([]);
  });
  test('Lauftreff als Gruppentermin = feste Laufeinheit', () => {
    const r = applyOnboarding(answers({ teams: [team({ name: 'Lauftreff', sport: 'run', trainingDays: [3], trainingMinutes: 60, gameDays: [], gameMinutes: 0 })] }), TODAY);
    const wed = C.planDays(r.gen!.plan.weeks).filter((d: any) => new Date(d.date + 'T12:00:00Z').getUTCDay() === 3 && d.date > TODAY).slice(0, 3);
    for (const d of wed) expect(d.sessions.some((s: any) => s.sport === 'run' && s.fixed && s.title === 'Lauftreff')).toBe(true);
    expect(r.profile.sports).not.toContain('football');
  });
  test('an Feiertagen frei bzw. mehr Zeit', () => {
    const off = applyOnboarding(answers({ teamYes: false, holidayMode: 'off', region: { country: 'DE', state: 'BY' } }), TODAY);
    const d25 = C.planDays(off.gen!.plan.weeks).find((d: any) => d.date === '2027-12-25')!;
    expect(d25.sessions.filter((s: any) => s.sport !== 'rest')).toEqual([]);
    const more = { ...defaultProfile(), dayLoad: { 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 0: 1 }, maxDayHours: 3, holidayMode: 'more', region: { country: 'DE' } } as any;
    expect(dayCapOn(more, '2027-12-27')).toBe(45); expect(dayCapOn(more, '2027-12-26')).toBe(180);
  });
});

describe('Gesundheits-Check (PAR-Q)', () => {
  test('alles Nein → kein vorsichtiger Plan; ein Ja → vorsichtig und Hinweis auf ärztliche Abklärung', () => {
    const no = healthFromAnswers({ hq_heart: false, hq_chest: false, hq_dizzy: false, hq_bp: false, hq_meds: false, hq_joints: false });
    expect(healthAdvice(no)).toBeNull();
    const yes = healthFromAnswers({ hq_heart: false, hq_bp: true, hq_chest: true });
    expect(healthText(yes)).toBe('Brustschmerz, Blutdruck'); expect(healthAdvice(yes)).toMatch(/ärztlich abklären.*bald/);
    const r = profileFromAnswers({ birthYear: 1970, hq_bp: true }, '2027-01-04');
    expect(r.profile.medicalCaution).toBe(true); expect(r.warnings.join(' ')).toMatch(/ärztlich/);
    expect(profileFromAnswers({ birthYear: 1970, hq_bp: false }, '2027-01-04').profile.medicalCaution).toBe(false);
  });
  test('Schwangerschaft wird bei „männlich“ nicht gefragt', () => {
    const q = (sex: string) => BLOCKS.find(b => b.id === 'person')!.questions.filter(x => !x.show || x.show({ sex })).map(x => x.id);
    expect(q('m')).not.toContain('hq_pregnant'); expect(q('f')).toContain('hq_pregnant');
  });
});

describe('Fragebogen: kurzer Anfang, optionale Teile, einzelne Teile ändern', () => {
  test('kurz: nur Ziel, Person/Gesundheit, Sportarten, Können, Wochenraster (Teamsport nur bei Ja)', () => {
    expect(visibleBlocks({ teamYes: false }).map(b => b.id)).toEqual(['goal', 'person', 'background', 'skills', 'time']);
    expect(visibleBlocks({ teamYes: true }).map(b => b.id)).toEqual(['goal', 'person', 'background', 'skills', 'team', 'time']);
    expect(visibleBlocks({ teamYes: false, sports: ['strength'] }, true).map(b => b.id)).toEqual(['goal', 'person', 'background', 'skills', 'time', 'alltag', 'strength', 'food', 'devices', 'test']);
  });
  test('Pflichtfragen nur im kurzen Teil; alte Antwort „gesundheitliche Einschränkungen“ gilt', () => {
    const miss = missingRequired({}).map(m => m.q.id);
    expect(miss).toEqual(expect.arrayContaining(['goals', 'birthYear', 'injuries', 'hq_heart', 'sports', 'teamYes', 'weeklyHoursNow', 'dayLoad']));
    expect(missingRequired({ medical: false }).some(m => m.q.id.startsWith('hq_'))).toBe(false);
  });
  test('beim Ändern einzelner Teile bleiben gemessene Werte im Profil (Können wird zusammengeführt)', () => {
    const base = { ...defaultProfile(), skills: { swimMPerMin: 32, swimEvidence: { crawl: { value: 400, baseline: 200 } } } } as any;
    const r = profileFromAnswers({ sports: ['swim'], swimCrawl: 'yes', swimCrawlM: 300 }, '2027-01-04', base);
    expect(r.profile.skills.swimMPerMin).toBe(32); expect(r.profile.skills.swimEvidence).toBeTruthy(); expect(r.profile.skills.swimCrawlM).toBe(300);
    // nicht gefragte Felder bleiben (vorher wurden Notizen, „likes“ und „planStyle“ zurückgesetzt)
    const b2 = { ...defaultProfile(), notes: ['Knie zwickt'], likesIntensity: 'volume', planStyle: 'strict' } as any;
    const r2 = profileFromAnswers({ birthYear: 1980 }, '2027-01-04', b2);
    expect(r2.profile.notes).toEqual(['Knie zwickt']); expect(r2.profile.likesIntensity).toBe('volume'); expect(r2.profile.planStyle).toBe('strict');
  });
  test('neue Antworten wirken: Trainingszeit, Ort, Feiertage, Kraft, Ernährungsziel', () => {
    const p = profileFromAnswers({ timeOfDay: 'evening', trainTimes: { 6: 'morning' }, region: { country: 'DE', state: 'BW', place: 'Freiburg', lat: 47.996, lon: 7.85 }, holidayMode: 'more', strengthPlace: 'home', strengthExp: 'new', nutritionGoal: 'maintain', diet: 'vegan' }, '2027-01-04').profile;
    expect(p.timeOfDay).toBe('evening'); expect(p.trainTimes).toEqual({ 6: 'morning' });
    expect(p.region).toEqual({ country: 'DE', state: 'BW', place: 'Freiburg', lat: 48, lon: 7.9 });
    expect(p.holidayMode).toBe('more'); expect(p.strengthSetup).toEqual({ place: 'home', exp: 'new' }); expect(p.nutritionGoal).toBe('maintain'); expect(p.vegetarian).toBe(true);
  });
  test('„Ergänzen“: beantwortete Teile gelten als fertig', () => {
    const p = { ...defaultProfile(), sports: ['run'], answers: {} } as any;
    expect(blockAnswered('alltag', p)).toBe(false); expect(blockAnswered('strength', p)).toBe(true);
    expect(blockAnswered('alltag', { ...p, region: { country: 'DE' } })).toBe(true);
    expect(blockAnswered('food', { ...p, nutritionGoal: 'gain' })).toBe(true);
  });
});

describe('Trainingszeit für Mitteilungen', () => {
  const L = (profile: any) => ({ profile, state: { sessions: {} } });
  const s = { id: 'x', sport: 'run', title: 'Lockerer Lauf', plannedMinutes: 40 };
  test('gelernt hat Vorrang, sonst je Wochentag, sonst allgemein', () => {
    const sat = '2027-01-09';
    expect(sessionStart(s, {}, L({ timeOfDay: 'evening' }), sat, { '6:run': 9 * 60 }, {})).toEqual({ min: 540, src: 'gelernt' });
    expect(sessionStart(s, {}, L({ timeOfDay: 'evening', trainTimes: { 6: 'morning' } }), sat, {}, {})).toEqual({ min: 420, src: 'angegeben' });
    expect(sessionStart(s, {}, L({ timeOfDay: 'evening', timeOfDayAt: '2027-01-01' }), sat, {}, {})).toEqual({ min: 1110, src: 'angegeben' });
    // Auftrag 46: alte Antwort ohne Datum („Mitteilungen eher …“) zählt nicht als Trainingszeit
    expect(sessionStart(s, {}, L({ timeOfDay: 'evening' }), sat, {}, {})).toBeNull();
    expect(sessionStart(s, {}, L({ timeOfDay: '' }), sat, {}, {})).toBeNull();
  });
});

describe('Auftrag 42: Ernährungsziel', () => {
  const base = { age: 35, heightCm: 180, weightKg: 75, pal: 1.4, sex: 'm' as const, ill: false };
  const easy = [{ sport: 'run', title: 'Lockerer Lauf', minutes: 40 }];
  const hard = [{ sport: 'run', title: 'Langer Lauf', minutes: 110 }];
  test('Leistung = wie bisher; halten etwas enger; Muskelaufbau mehr', () => {
    const p = nutritionTargets({ ...base, sessions: easy }); const m = nutritionTargets({ ...base, sessions: easy, goal: 'maintain' }); const g = nutritionTargets({ ...base, sessions: easy, goal: 'gain' });
    expect(p.kcal[0]).toBe(Math.round(p.tdee / 50) * 50); expect(m.kcal[1]).toBeLessThan(p.kcal[1]); expect(g.kcal[0]).toBeGreaterThan(p.kcal[0]); expect(g.protein[0]).toBeGreaterThan(p.protein[0]);
  });
  test('abnehmen: kleines Minus nur an leichten Tagen, nie an harten, nie unter 1,2 × Grundumsatz', () => {
    const l = nutritionTargets({ ...base, sessions: easy, goal: 'lose' }); const h = nutritionTargets({ ...base, sessions: hard, goal: 'lose' });
    expect(l.kcal[0]).toBeLessThan(l.tdee); expect(l.tdee - l.kcal[0]).toBeLessThanOrEqual(425); expect(l.kcal[0]).toBeGreaterThanOrEqual(Math.round(l.bmr * 1.2 / 50) * 50 - 25);
    expect(h.kcal[0]).toBeGreaterThanOrEqual(Math.round(h.tdee / 50) * 50); expect(h.goalNote).toMatch(/kein Defizit/);
    // höchstens etwa 0,5 kg pro Woche: 400 kcal × 7 Tage ≈ 0,36 kg Fett
    expect((l.tdee - l.kcal[0]) * 7 / 7700).toBeLessThanOrEqual(0.5);
  });
  test('Auftrag 52: abnehmen – in der Tapering- und Wettkampfwoche kein Defizit, auch nicht an leichten Tagen', () => {
    const t = nutritionTargets({ ...base, sessions: easy, goal: 'lose', taper: true });
    expect(t.kcal[0]).toBeGreaterThanOrEqual(Math.round(t.tdee / 50) * 50); expect(t.goalNote).toMatch(/kein Defizit/);
    expect(t.protein[0]).toBeGreaterThanOrEqual(Math.round(1.6 * base.weightKg / 5) * 5);
  });
  test('unter 18 und bei Untergewicht kein Abnehmen', () => {
    expect(goalAllowedFor('lose', 16).goal).toBe('perform');
    expect(goalAllowedFor('lose', 30, 180, 60).goal).toBe('maintain');
    expect(nutritionTargets({ ...base, age: 16, sessions: easy, goal: 'lose' }).goalNote).toMatch(/Unter 18/);
  });
});

describe('Kraft nach Ort und Erfahrung', () => {
  test('Studio, zu Hause, ohne Geräte; ohne Angabe unverändert', () => {
    const base = strengthArea('upper').exercises!.map(e => e.name);
    expect(strengthArea('upper', { setup: null }).exercises!.map(e => e.name)).toEqual(base);
    expect(strengthArea('lower', { setup: { place: 'gym' } }).exercises!.map(e => e.name)).toContain('Kniebeuge mit Langhantel');
    expect(strengthArea('lower', { setup: { place: 'home' } }).exercises!.map(e => e.name)).toContain('Goblet-Kniebeuge mit Kurzhantel');
    const none = strengthArea('upper', { setup: { place: 'none' } }).exercises!.map(e => e.name);
    expect(none.join(' ')).not.toMatch(/Band|Kurzhantel|Latzug/); expect(new Set(none).size).toBe(none.length);
  });
  test('neu: höchstens 2 Sätze, kein Nordic; erfahren im Studio: schwerer', () => {
    const n = adaptStrength(strengthArea('lower').exercises!, { exp: 'new' });
    expect(Math.max(...n.map(e => e.sets))).toBe(2); expect(n.some(e => /Nordic/.test(e.name))).toBe(false);
    const x = adaptStrength(strengthArea('lower').exercises!, { place: 'gym', exp: 'experienced' });
    expect(x.find(e => e.name === 'Kniebeuge mit Langhantel')!.reps).toBe('6-8');
  });
  test('Plan nutzt den Ort', () => {
    const r = applyOnboarding({ birthYear: 1985, sports: ['run', 'strength'], weeklyHoursNow: 4, runContinuousMin: 50, injuries: 'keine', teamYes: false, strengthPlace: 'gym', strengthExp: 'some',
      goals: [{ type: 'run_10k', date: '2027-06-06', priority: 'A' }], dayLoad: { 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 6: 3, 0: 3 } }, '2027-01-04');
    const st = C.planDays(r.gen!.plan.weeks).flatMap((d: any) => d.sessions).filter((s: any) => s.sport === 'strength');
    expect(st.length).toBeGreaterThan(0);
    expect(st.some((s: any) => (s.spec.exercises || []).some((e: any) => /Langhantel|Kabelzug|Latzug/.test(e.name)))).toBe(true);
  });
});

describe('Wetter-Hinweise (Regeln)', () => {
  const day = (o: any) => ({ date: '2027-07-01', code: 1, tMax: 20, tMin: 10, feelMax: 20, precip: 0, gust: 20, ...o });
  test('Hitze, Gewitter, Glätte, Sturm – nur für Draußen-Einheiten', () => {
    expect(weatherHints(day({ tMax: 31, feelMax: 33 }), ['run'])[0].kind).toBe('heat');
    expect(weatherHints(day({ code: 95 }), ['swim'])[0].text).toMatch(/nicht ins Wasser/);
    expect(weatherHints(day({ tMin: -3, precip: 2 }), ['bike'])[0].text).toMatch(/Rad lieber drinnen/);
    expect(weatherHints(day({ gust: 75 }), ['run'])[0].kind).toBe('storm');
    expect(weatherHints(day({}), ['run'])).toEqual([]);
    expect(weatherHints(day({ tMax: 35 }), [])).toEqual([]);
    expect(isOutdoor({ sport: 'bike', title: 'Lockere Ausfahrt 45 min (Rolle)' })).toBe(false);
    expect(isOutdoor({ sport: 'swim', title: 'Schwimmen: Grundlage' })).toBe(false);
    expect(isOutdoor({ sport: 'run', title: 'Lockerer Lauf' })).toBe(true);
  });
  test('Antwort von Open-Meteo lesen', () => {
    const d = parseForecast({ daily: { time: ['2027-07-01'], weather_code: [95], temperature_2m_max: [30], temperature_2m_min: [18], apparent_temperature_max: [32], precipitation_sum: [4], wind_gusts_10m_max: [40] } });
    expect(d[0]).toEqual({ date: '2027-07-01', code: 95, tMax: 30, tMin: 18, feelMax: 32, precip: 4, gust: 40 });
    expect(parseForecast(null)).toEqual([]);
  });
});

describe('Vorschlag L: neue Test-Art auch für geplante Tests', () => {
  test('offene, kommende Lauftests werden zum 5-km-Test; erledigte und vergangene bleiben', () => {
    const t1 = { id: 't1', sport: 'run', ...build(testFor('run', {} as any, null)) }, t2 = { id: 't2', sport: 'run', ...build(testFor('run', {} as any, null)) }, t0 = { id: 't0', sport: 'run', ...build(testFor('run', {} as any, null)) };
    const days = [{ date: '2027-01-01', sessions: [t0] }, { date: '2027-01-10', sessions: [t1] }, { date: '2027-02-10', sessions: [t2] }];
    const sw = testVariantSwaps(days, 'run', { run: '5k' }, '2027-01-05', { t2: { completed: true } });
    expect(sw.map(x => x.adj.sessionId)).toEqual(['t1']); expect(sw[0].to).toMatch(/5 km/); expect(sw[0].adj.type).toBe('modify');
    expect(testVariantSwaps(days, 'run', { run: '30min' }, '2027-01-05', {})).toEqual([]);
  });
});

describe('Vorschlag I und J: Stufe und harte Radeinheit', () => {
  test('J: Radmarathon, 66 J., Handball Di/Do, Spiel Sa, wenig Zeit → harte Radeinheit mindestens alle 4–5 normalen Wochen', () => {
    const r = applyOnboarding({ birthYear: 1961, sports: ['bike', 'run'], weeklyHoursNow: 4, bikeLongestMin: 150, runContinuousMin: 40, injuries: 'keine', experienceYears: 10,
      goals: [{ type: 'bike_event', date: '2027-09-12', priority: 'A' }], teamYes: true, teams: [team({ name: 'Handball' })], dayLoad: { 1: 1, 2: 1, 3: 2, 4: 1, 5: 1, 6: 1, 0: 3 } }, '2027-01-04');
    const weeks = r.gen!.plan.weeks.filter((w: any) => !w.isRecoveryWeek && !['taper', 'race'].includes(w.phase) && !w.partial);
    const hardBike = weeks.map((w: any) => w.days.some((d: any) => d.sessions.some((s: any) => s.sport === 'bike' && s.hard && !s.race)));
    expect(hardBike.filter(Boolean).length).toBeGreaterThanOrEqual(Math.floor(weeks.length / 5));
    let gap = 0, maxGap = 0; for (const h of hardBike) { gap = h ? 0 : gap + 1; maxGap = Math.max(maxGap, gap); }
    expect(maxGap).toBeLessThanOrEqual(4);
  });
});
