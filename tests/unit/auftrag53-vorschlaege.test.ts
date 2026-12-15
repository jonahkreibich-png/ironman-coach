/* Auftrag 53, Punkt 6: Vorschläge AH, AJ, AL, AM, AN (VORSCHLAEGE.md, Auftrag 51 und 52). */
import { describe, test, expect } from 'vitest';
import * as C from '../../shared/core';
import { morningBriefing, daysWithoutValues, NO_VALUES_DAYS, type EngineCtx } from '../../shared/coach/engine';
import { defaultProfile } from '../../shared/profile';
import { textIssues, cardTitle } from '../../shared/texttidy';

const A = C.addDays;
function week(mon: string, n: number) {
  return { weekNumber: n, label: 'Woche ' + n, startDate: mon, endDate: A(mon, 6), days: [
    { date: mon, sessions: [{ id: `w${n}-mo`, sport: 'rest', title: 'Ruhetag' }] },
    { date: A(mon, 1), sessions: [{ id: `w${n}-di`, sport: 'run', title: 'Lockerer Lauf', zone: 'Zone 2', plannedMinutes: 40 }] },
    { date: A(mon, 2), sessions: [{ id: `w${n}-mi`, sport: 'bike', title: 'Rad locker', zone: 'Zone 2', plannedMinutes: 60 }] },
    { date: A(mon, 3), sessions: [{ id: `w${n}-do`, sport: 'run', title: 'Lockerer Lauf', zone: 'Zone 2', plannedMinutes: 40 }] },
    { date: A(mon, 4), sessions: [{ id: `w${n}-fr`, sport: 'swim', title: 'Schwimmen Technik', plannedMinutes: 30 }] },
    { date: A(mon, 5), sessions: [{ id: `w${n}-sa`, sport: 'run', title: 'Langer Lauf', zone: 'Zone 2', plannedMinutes: 80 }] },
    { date: A(mon, 6), sessions: [{ id: `w${n}-so`, sport: 'bike', title: 'Lange Ausfahrt', zone: 'Zone 2', plannedMinutes: 150 }] }
  ] };
}
const WEEKS = [0, 1, 2, 3, 4, 5].map(i => week(A('2026-10-05', i * 7), i + 1));
function ctx(today: string, trend: any[], coachMsgs: any = {}): EngineCtx {
  return { today, now: Date.parse(today + 'T06:00:00Z'), baseWeeks: WEEKS, planMeta: {}, profile: { ...defaultProfile(), name: 'Alex Test', birthYear: 1990 }, goals: [],
    state: { sessions: {}, customWorkouts: {}, trend, illnessPeriods: [], weekNotes: {}, adjustments: {}, nutrition: {}, settings: {}, coachMsgs } } as any;
}
const vals = (date: string) => ({ date, hrv: 70, restingHR: 50, sleepHours: 8, sleepQuality: 8 });

describe('AH: ohne Morgenwerte einmal erklären, dann nicht mehr jeden Tag „Ampel unsicher“', () => {
  test('Tage ohne Werte: seit dem letzten Wert, sonst seit Planbeginn', () => {
    expect(daysWithoutValues(ctx('2026-10-10', []), '2026-10-10', WEEKS)).toBe(6);       // Plan ab 5.10.
    expect(daysWithoutValues(ctx('2026-10-20', [vals('2026-10-18')]), '2026-10-20', WEEKS)).toBe(2);
    expect(daysWithoutValues(ctx('2026-10-20', [vals('2026-10-20')]), '2026-10-20', WEEKS)).toBe(0);
  });
  test('Verlauf über 3 Wochen: 6 Tage kurzer Satz, am 7. einmal die Erklärung, danach nur der Plan', () => {
    const msgs: any = {}; const seen: string[] = [];
    for (let i = 0; i < 21; i++) {
      const date = A('2026-10-05', i); const m = morningBriefing(ctx(date, [], msgs), date, []); msgs[m.id] = m;
      const kind = /Ampel unsicher/.test(m.text) ? 'kurz' : /So wird die Ampel genau/.test(m.text) ? 'erklärt' : 'still';
      seen.push(kind);
      expect(textIssues(m.text, { title: cardTitle(m.title), card: true }), `${date}: ${m.title} | ${m.text}`).toEqual([]);
      if (kind === 'still') { expect(m.title).toBe('Dein Tag'); expect(m.text).not.toMatch(/Ampel|Morgenwerte/); }
    }
    expect(seen.slice(0, NO_VALUES_DAYS - 1).every(k => k === 'kurz')).toBe(true);
    expect(seen[NO_VALUES_DAYS - 1]).toBe('erklärt');
    expect(seen.slice(NO_VALUES_DAYS).every(k => k === 'still')).toBe(true);
    expect(seen.filter(k => k === 'erklärt')).toHaveLength(1);
  });
  test('Erklärung bleibt am selben Tag beim neu Erzeugen, kommen wieder Werte, ist die Ampel zurück', () => {
    const msgs: any = {}; let hint: any = null;
    for (let i = 0; i < 9; i++) { const date = A('2026-10-05', i); const m = morningBriefing(ctx(date, [], msgs), date, []); msgs[m.id] = m; if (m.noValuesHint) hint = m; }
    expect(hint).toBeTruthy();
    expect(morningBriefing(ctx(hint.date, [], msgs), hint.date, []).text).toMatch(/So wird die Ampel genau/);
    const back = morningBriefing(ctx('2026-10-14', [vals('2026-10-14')], msgs), '2026-10-14', []);
    expect(back.title).toMatch(/^Ampel/); expect(back.text).toMatch(/Ampel grün|Ampel gelb|Ampel unsicher/);
  });
  test('längere Lücke: „Seit 3 Wochen“ statt „Seit einer Woche“', () => {
    const m = morningBriefing(ctx('2026-10-30', [vals('2026-10-08')]), '2026-10-30', []);
    expect(m.text).toMatch(/Seit 3 Wochen keine Morgenwerte/);
  });
});

import { world } from '../helpers/chat-world';
import { converse } from '../../shared/coach/dialog';
import { splitMsg, plainText } from '../../shared/texttidy';
describe('AJ: „Was steht heute an?“ – ganzer Ablauf beim Antippen', () => {
  test('Kernaussage „Heute: …“, darunter jede Einheit mit allen Teilen (nummeriert), ohne Befund', () => {
    let n = 0;
    for (const id of ['jugend-langdistanz', 'vater-rad-lauf', 'laeuferin-hm', 'einsteiger-sprint', 'erfahren-md-marathon']) {
      const w: any = world(id); const ctx = w.ctx();
      const r = converse(ctx, {} as any, 'Was steht heute an?').reply; const a = plainText(r.text);
      expect(r.intent).toBe('today');
      if (/^Heute ist Ruhetag/.test(a)) continue;
      n++;
      const sp = splitMsg(a);
      expect(sp.lead, id).toMatch(/^Heute: /); expect(sp.lead, id).not.toMatch(/\n/);
      expect(sp.more, id).toMatch(/^.+\n1\. /m);                       // Titel, dann Teil 1
      const day = C.planDays(C.applyAdjustments(ctx.baseWeeks, ctx.state.adjustments || {})).find((d: any) => d.date === ctx.today)!;
      const parts = C.plannedSessions(ctx.state, day).length;
      expect((sp.more.match(/^1\. /gm) || []).length, id).toBe(parts);  // jede Einheit mit Ablauf
      expect(textIssues(a).filter(x => /Klammer|abgehackt|intern/.test(x)), id).toEqual([]);
    }
    expect(n).toBeGreaterThan(0);
  });
});

/* AL: 4. Lauf vor Marathon und Halbmarathon, wenn der lange Lauf zu viel der Woche ist (Prüfer longShare). Nur als Vorschlag mit
   Vorschau, nur wenn er wirklich Funde behebt (mehr als „Übernehmen“ allein); nach dem Übernehmen kommt kein neuer Vorschlag. */
import { simulate, TODAY } from '../helpers/goal-people';
import { goalPlanOffer, replanPlan } from '../../shared/replan';
import { checkGoalCoverage } from '../../shared/goalcover';
describe('Vorschlag AL: 4. Lauf vor Marathon/Halbmarathon', () => {
  test('Testpläne mit zu großem langen Lauf bekommen den 4. Lauf angeboten, er hilft und kommt danach nicht wieder', () => {
    const rs = simulate().filter(r => /^run_(half|marathon)$/.test(r.goal) && r.issues.some(i => i.rule === 'longShare'));
    expect(rs.length).toBeGreaterThan(5);
    let offered = 0;
    for (const r of rs) {
      const plan = { weeks: r.plan };
      const o = goalPlanOffer(plan, r.p, r.goals, TODAY, {});
      const v = o && o.variants.find(x => x.key === 'run4');
      if (!v) continue;
      offered++;
      const id = `${r.who}/${r.goal}/${r.prio}`;
      const plain = o!.variants.find(x => x.key === 'plan');
      expect(v.issues, id).toBeLessThan(plain ? plain.issues : o!.before);
      expect(v.lines.join(' '), id).toMatch(/Läufe pro Woche/);
      expect(textIssues(v.extra || '').filter(x => !/Zahl/.test(x)), id).toEqual([]);
      const after = replanPlan(plan, v.profile, r.goals, TODAY, {})!;
      const n = checkGoalCoverage(after.plan.weeks, r.goals, { from: TODAY }).filter(i => i.rule === 'longShare').length;
      expect(n, id).toBeLessThan(r.issues.filter(i => i.rule === 'longShare').length);
      expect(goalPlanOffer(after.plan, v.profile, r.goals, TODAY, {}), id).toBeNull();
    }
    expect(offered).toBeGreaterThanOrEqual(2);
  }, 300000);

  test('kein 4. Lauf vor 5 km/10 km und nicht, wenn der Plan schon 4 Läufe will', () => {
    for (const r of simulate().filter(r => /^run_(5k|10k)$/.test(r.goal)).slice(0, 4)) {
      const o = goalPlanOffer({ weeks: r.plan }, r.p, r.goals, TODAY, {});
      expect(o ? o.variants.map(v => v.key) : [], r.who + r.goal).not.toContain('run4');
    }
    const r = simulate().find(r => r.goal === 'run_half' && r.who === 'jugend_fussball')!;
    const p4 = { ...r.p, freq: { ...(r.p.freq || {}), run: [4, 4] } };
    const o = goalPlanOffer({ weeks: r.plan }, p4, r.goals, TODAY, {});
    expect(o ? o.variants.map(v => v.key) : []).not.toContain('run4');
  }, 300000);
});

/* AM: Prüfer für den Jahresumfang (höchstens etwa +10 % Stunden pro Jahr). Eigene Stunden pro Woche im Plan gegen das Vorjahr. */
import { checkTrainingRules, yearVolumeOf } from '../../shared/trainingrules';
describe('Vorschlag AM: Jahresumfang', () => {
  test('alle Testpläne: höchstens etwa +10 % gegen die Stunden vorher (Prüfer ab +15 %, unter 5 h bis +1 h pro Woche)', () => {
    const rows: string[] = []; const bad: string[] = [];
    for (const r of simulate()) {
      const prev = Math.max(3, r.p.weeklyHours - 2); // wie in simulate(): currentWeeklyHours
      const yv = yearVolumeOf(r.plan, TODAY, prev);
      if (yv) rows.push(`${r.who}/${r.goal}/${r.prio}: ${yv.plan.toFixed(1)} h/W gegen ${prev} (${Math.round(yv.inc * 100)} %)`);
      const iss = checkTrainingRules(r.plan, r.p, { from: TODAY, today: TODAY, goals: r.goals, prevWeekHours: prev }).filter(i => i.rule === 'yearVolume');
      if (iss.length) bad.push(`${r.who}/${r.goal}/${r.prio}: ${iss[0].msg}`);
    }
    console.log('JAHRESUMFANG\n' + rows.join('\n'));
    expect(rows.length).toBeGreaterThan(60);
    expect(bad).toEqual([]);
  }, 300000);

  test('Gegenprobe: +30 % meldet, kurzer Plan und fehlendes Vorjahr nicht; Text ohne Befund', () => {
    const r = simulate().find(x => x.who === 'erfahren' && x.goal === 'tri_olympic' && x.prio === 'A')!;
    const yv = yearVolumeOf(r.plan, TODAY, 1)!;
    const prev = yv.plan / 1.3;
    const iss = checkTrainingRules(r.plan, r.p, { from: TODAY, today: TODAY, goals: r.goals, prevWeekHours: prev }).filter(i => i.rule === 'yearVolume');
    expect(iss.length).toBe(1);
    expect(iss[0].msg).toMatch(/\+30 %/);
    expect(textIssues(iss[0].msg).filter(x => /Klammer|abgehackt|intern/.test(x))).toEqual([]);
    expect(checkTrainingRules(r.plan, r.p, { from: TODAY, today: TODAY, goals: r.goals }).some(i => i.rule === 'yearVolume')).toBe(false);
    expect(yearVolumeOf(r.plan.filter((w: any) => w.startDate >= TODAY).slice(0, 5), TODAY, prev)).toBeNull();
    // wenig Umfang: 3 h → 4 h ist normal (+1 h), 3 h → 4,5 h nicht
    expect(checkTrainingRules(r.plan, r.p, { from: TODAY, today: TODAY, goals: r.goals, prevWeekHours: yv.plan - 0.9 }).some(i => i.rule === 'yearVolume')).toBe(false);
  }, 300000);
});

/* AN: Koppellauf vor dem Triathlon, auch wenn davor ein B-Rad-Ziel liegt (bzw. bei festem Wochenaufbau mit Generalprobe).
   Fehlerart P6: Kürzungen schaukeln sich auf – nach einem B-Rennen schrumpfte der Plan Woche für Woche (ab 60, Radmarathon vor
   Langdistanz: 4,9 h → 2,7 h). Prüfer für die ganze Art: kein Plan aller Testnutzer sinkt nach dem B-Rennen um mehr als 15 %. */
describe('Vorschlag AN: Koppellauf vor dem Triathlon / Fehlerart P6', () => {
  const own = (w: any) => w.days.reduce((a: number, d: any) => a + d.sessions.filter((s: any) => s.sport !== 'rest' && !s.race && s.sport !== 'football' && !s.cancelled).reduce((b: number, s: any) => b + (s.plannedMinutes || 0), 0), 0) / 60;
  const avg = (x: number[]) => x.reduce((p, q) => p + q, 0) / Math.max(1, x.length);
  test('jeder Triathlon-Plan hat in der wettkampfnahen Phase einen Koppellauf (auch nach einem B-Rad-Ziel)', () => {
    const bad = simulate().filter(r => r.issues.some(i => i.rule === 'brick')).map(r => `${r.who}/${r.goal}/${r.prio}`);
    expect(bad).toEqual([]);
    const r = simulate().find(x => x.who === 'ab60' && x.goal === 'bike_event' && x.prio === 'B')!;
    const spec = r.plan.filter((w: any) => w.cycleGoalType === 'tri_long' && w.phase === 'specific');
    expect(spec.some((w: any) => w.days.some((d: any) => d.sessions.some((s: any) => /^(Koppellauf|Wechsel-Lauf)/.test(s.title || ''))))).toBe(true);
  }, 300000);
  test('P6: nach einem B-Rennen sinkt kein Plan (letzte 3 normale Wochen vor dem Tapering ≥ 85 % der ersten 3)', () => {
    const bad: string[] = []; let n = 0;
    for (const r of simulate().filter(x => x.prio === 'B')) {
      const after = r.plan.filter((w: any) => w.startDate > r.goals[0].date! && !w.isRecoveryWeek && w.phase !== 'taper' && w.phase !== 'race');
      if (after.length < 6) continue; n++;
      const a1 = avg(after.slice(0, 3).map(own)), a2 = avg(after.slice(-3).map(own));
      if (a2 < a1 * 0.85) bad.push(`${r.who}/${r.goal}: ${a1.toFixed(1)} → ${a2.toFixed(1)} h`);
    }
    expect(n).toBeGreaterThan(30);
    expect(bad).toEqual([]);
  }, 300000);
});
