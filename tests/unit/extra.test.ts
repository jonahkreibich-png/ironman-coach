/* Auftrag 13, Punkt 2: Extra-Einheiten zählen voll – Belastung (CTL/ATL), Scores, Analyse, Bewertung und Plan-Anpassung. */
import { test, expect, describe } from 'vitest';
import { world } from '../helpers/chat-world';
import { runEngine } from '../../shared/coach/engine';
import { extraChecks } from '../../shared/coach/extra';
import { doneItems } from '../../shared/coach/review';
import { ingestActivity } from '../../shared/activity/merge';
import { legacyActivities } from '../../shared/scores';
import * as C from '../../shared/core';

/* Ein Tag, an dem morgen eine harte (nicht feste) Einheit geplant ist */
function setup(id = 'erfahren-md-marathon') {
  const W = world(id, '2026-10-21');
  const days = W.days();
  const d = days.find((x: any) => x.date >= '2026-10-26' && (days.find((y: any) => y.date === C.addDays(x.date, 1)) || { sessions: [] }).sessions.some((s: any) => C.isIntervals(s) && !s.locked && !s.fixed))!;
  W.today = d.date; W.now = Date.parse(d.date + 'T18:00:00Z');
  const hard = days.find((y: any) => y.date === C.addDays(d.date, 1))!.sessions.find((s: any) => C.isIntervals(s))!;
  return { W, date: d.date, hard };
}
const extraRun = (date: string, hr: number, min = 50) => ({ id: `custom-${date}-x`, date, sport: 'run', title: 'Lauf mit Freunden', description: '', plannedMinutes: min, metrics: { min: String(min), hr: String(hr), km: '10' } });

describe('Harte Extra-Einheit prüft die nächste harte Einheit', () => {
  test('Extra-Lauf mit hohem Puls → Vorschlag, die Intervalle morgen locker zu machen; Übernehmen ändert den Plan', () => {
    const { W, date, hard } = setup();
    const lthr = W.profile.thresholds.lthrRun;
    W.state.customWorkouts[date] = [extraRun(date, Math.round(lthr * 0.95))];
    const out = runEngine(W.ctx() as any, { type: 'activity' });
    const p = out.messages.find(m => m.id === `msg-extra-hard-custom-${date}-x`)!;
    expect(p).toBeTruthy();
    expect(p.kind).toBe('proposal');
    expect(p.text).toMatch(/war hart \(Puls Ø \d+, \d+ % deiner Schwelle\)/);
    expect(p.text).toContain('Morgen steht „' + hard.title);
    const ch = p.proposal!.changes[0];
    expect(ch).toMatchObject({ kind: 'adjust', data: { type: 'modify', sessionId: hard.id } });
    expect(ch.data.set.title).toMatch(/^Zone 2 statt/);
    // Übernehmen: morgen ist die Einheit locker und kürzer
    W.state.adjustments[ch.key] = { ...ch.data, createdAt: W.now };
    const tomorrow = W.day(C.addDays(date, 1)).sessions.find((s: any) => s.id === hard.id);
    expect(tomorrow.title).toMatch(/^Zone 2 statt/);
    expect(C.isIntervals(tomorrow)).toBe(false);
    if (hard.plannedMinutes) expect(tomorrow.plannedMinutes).toBeLessThan(hard.plannedMinutes);
    // nur einmal
    W.state.coachMsgs[p.id] = p;
    expect(extraChecks(W.ctx() as any).some(m => m.id === p.id)).toBe(false);
  });
  test('lockerer Extra-Lauf → kein Vorschlag', () => {
    const { W, date } = setup();
    W.state.customWorkouts[date] = [extraRun(date, Math.round(W.profile.thresholds.lthrRun * 0.78))];
    expect(extraChecks(W.ctx() as any).some(m => /msg-extra-hard/.test(m.id))).toBe(false);
  });
  test('hohe Anstrengung (RPE 8) zählt auch ohne Puls', () => {
    const { W, date } = setup();
    W.state.customWorkouts[date] = [{ ...extraRun(date, 0), metrics: { min: '40' }, rpe: '8' }];
    expect(extraChecks(W.ctx() as any).some(m => /msg-extra-hard/.test(m.id))).toBe(true);
  });
});

describe('Woche zu voll → Entlastung', () => {
  test('viele Extra-Einheiten → Vorschlag, die lockeren Einheiten bis Sonntag zu kürzen (nie Schlüsseleinheiten)', () => {
    const { W } = setup();
    const [mon] = C.weekRange(W.today);
    W.state.customWorkouts[mon] = [{ id: 'c1', date: mon, sport: 'bike', title: 'Ausfahrt', plannedMinutes: 180, metrics: { min: '180' }, rpe: '6' }];
    W.state.customWorkouts[C.addDays(mon, 1)] = [{ id: 'c2', date: C.addDays(mon, 1), sport: 'run', title: 'Lauf', plannedMinutes: 90, metrics: { min: '90' }, rpe: '6' }];
    const p = extraChecks(W.ctx() as any).find(m => m.id === `msg-extra-week-${mon}`)!;
    expect(p).toBeTruthy();
    expect(p.text).toMatch(/\d+ % der geplanten Belastung/);
    const ids = p.proposal!.changes.map((c: any) => c.data.sessionId);
    const all = W.days().flatMap((d: any) => d.sessions);
    for (const id of ids) { const s = all.find((x: any) => x.id === id); expect(C.isKey(s)).toBe(false); }
    for (const c of p.proposal!.changes) expect(c.data.set.plannedMinutes).toBeLessThan(all.find((x: any) => x.id === c.data.sessionId).plannedMinutes);
  });
  test('ohne Extras keine Entlastung', () => {
    const { W } = setup();
    expect(extraChecks(W.ctx() as any).some(m => /msg-extra-week/.test(m.id))).toBe(false);
  });
});

describe('Extra-Einheiten zählen überall mit', () => {
  test('Belastung (eigene CTL/ATL), Bewertung und Scores', () => {
    const { W, date } = setup();
    const before = C.dailyLoads(W.state, W.weeks())[date] || 0;
    W.state.customWorkouts[date] = [extraRun(date, 160)];
    expect(C.dailyLoads(W.state, W.weeks())[date]).toBeGreaterThan(before + 40);
    expect(doneItems(W.ctx() as any, date, date).some(d => d.custom && d.key === `custom-${date}-x`)).toBe(true);
    const out = runEngine(W.ctx() as any, { type: 'activity' });
    expect(out.messages.some(m => m.id === `msg-review-custom-${date}-x`)).toBe(true);
    // Scores lesen erledigte Einheiten ohne Aufzeichnung über legacyActivities (mit Aufzeichnung direkt aus activities)
    expect(legacyActivities(W.state, W.weeks(), W.profile).some((a: any) => a.date === date && a.sport === 'run' && a.avgHr === 160)).toBe(true);
  });
});

describe('Zuordnung von Aufzeichnungen (selbst hinzugefügte Einheiten)', () => {
  const act = (o: any) => ({ id: 'a1', source: 'healthfit', sources: ['healthfit'], sport: 'run', date: '2026-10-20', startMs: Date.parse('2026-10-20T16:00:00Z'), min: 45, km: 8, avgHr: 150, laps: [], ...o });
  const ctx = (customs: any[], sessions: any[] = []) => ({ planDays: [{ date: '2026-10-20', sessions }], sessions: {}, settings: {}, customs: Object.fromEntries(customs.map(c => [c.id, c])), activities: {} });
  test('selbst hinzugefügter Lauf am selben Tag wird gefüllt (Quelle, Werte), keine neue Extra-Einheit', () => {
    const r = ingestActivity(ctx([{ id: 'custom-1', date: '2026-10-20', sport: 'run', title: 'Mit Tim', plannedMinutes: 40, metrics: { min: '40' } }]) as any, act({}) as any);
    expect(r.matched).toBe('custom');
    expect(r.customs[0]).toMatchObject({ id: 'custom-1', title: 'Mit Tim', activityId: 'a1', source: 'healthfit' });
    expect(r.customs[0].metrics).toMatchObject({ min: '45', km: '8', hr: '150' });
  });
  test('zwei Einheiten am Tag: Uhrzeit und Dauer entscheiden', () => {
    const plan = [{ id: 's-morning', sport: 'run', title: 'Lauf 06:30 locker', plannedMinutes: 30 }];
    const r = ingestActivity(ctx([{ id: 'custom-eve', date: '2026-10-20', sport: 'run', title: 'Abendlauf', plannedMinutes: 45 }], plan) as any, act({}) as any); // 18 Uhr, 45 min
    expect(r.matched).toBe('custom'); expect(r.customs[0].id).toBe('custom-eve');
    const r2 = ingestActivity(ctx([{ id: 'custom-eve', date: '2026-10-20', sport: 'run', title: 'Abendlauf', plannedMinutes: 45 }], plan) as any, act({ startMs: Date.parse('2026-10-20T04:35:00Z'), min: 31 }) as any);
    expect(r2.matched).toBe('session'); expect(r2.activities[0].sessionId).toBe('s-morning');
  });
  test('andere Sportart oder anderer Tag → Extra-Einheit', () => {
    const r = ingestActivity(ctx([{ id: 'custom-1', date: '2026-10-20', sport: 'bike', title: 'Rad', plannedMinutes: 60 }]) as any, act({}) as any);
    expect(r.customs[0].id).toBe('act-a1'); expect(r.customs[0].auto).toBe(true);
  });
  test('Einheit, die intervals.icu schon mit einem anderen Lauf (2 h früher) verknüpft hat, bleibt bei diesem', () => {
    const r = ingestActivity(ctx([{ id: 'icu-9', date: '2026-10-20', sport: 'run', title: 'Lauf', icuId: '9', icuStart: Date.parse('2026-10-20T14:00:00Z'), plannedMinutes: 45 }]) as any, act({}) as any);
    expect(r.customs[0].id).toBe('act-a1');
  });
});

/* Auftrag 48, Punkt 3c: dieselbe Einheit einmal als erledigte Plan-Einheit, einmal als Extra-Einheit (gleicher Ablauf mit Abschnitten,
   Wiederholungen und weiteren Werten) – Belastung, Aktivitäten für Scores und Prognose, Intervall-Auswertung, Coach-Fakten, „Zuletzt“,
   Schwimm-Stufen und die Bewertung zählen gleich. */
import { ivEvalOf, intervalReview, lastDoneItem } from '../../shared/coach/review';
import { valueFacts } from '../../shared/coach/claims';
import { applySections } from '../../shared/sections';
describe('Auftrag 48: Extra-Einheit zählt wie eine Plan-Einheit', () => {
  const M = (sport: string) => {
    const iv = sport === 'swim'
      ? [1, 2, 3, 4].map(() => ({ m: 100, sec: 140, pace100: '2:20', spl: 18, swolf: 38, restSec: 20, stroke: 'crawl' }))
      : [0, 1, 2, 3].map(k => ({ sec: 180, m: 600, pace: '5:00', hr: 160 + k * 2, cad: 172, restSec: 90, restHr: 128, rpe: 7 }));
    const secs = sport === 'swim' ? [{ part: 'warm', meters: '200', min: '5' }, { part: 'cool', meters: '100', min: '3' }] : [{ part: 'warm', min: '10', km: '1.8', hr: '130', cad: '168' }, { part: 'cool', min: '8', km: '1.3', hr: '128' }];
    const base = { metrics: { intervals: iv, ...(sport === 'swim' ? { longestCrawl: '100' } : {}) }, metricsSrc: { intervals: 'manual' } };
    return applySections(base, secs as any, sport, iv, 'manual', [], null);
  };
  function both(sport: string) {
    const A = world('erfahren-md-marathon', '2026-10-21'); const B = world('erfahren-md-marathon', '2026-10-21');
    const D = '2026-10-20';
    const rec = M(sport);
    // A: eine gemachte Einheit dieser Sportart als Extra-Einheit; B: dieselbe als Plan-Einheit (Plan-Einheit gleicher Sportart an D)
    A.state.customWorkouts[D] = [{ id: 'custom-' + D + '-x', sport, title: 'Extra', completed: true, source: 'manual', ...rec }];
    const planned = { id: 'p48-' + sport, sport, title: sport === 'swim' ? 'Schwimmen' : 'Lauf', plannedMinutes: 40 };
    B.plan.weeks.forEach((w: any) => w.days.forEach((d: any) => { if (d.date === D) d.sessions = [planned]; }));
    A.plan.weeks.forEach((w: any) => w.days.forEach((d: any) => { if (d.date === D) d.sessions = []; }));
    B.state.sessions[planned.id] = { completed: true, ...rec };
    return { A, B, D };
  }
  for (const sport of ['run', 'swim']) test(sport + ': Belastung, Aktivitäten, Intervalle, Fakten, Zuletzt gleich', () => {
    const { A, B, D } = both(sport);
    const la = C.dailyLoads(A.ctx().state, A.weeks())[D], lb = C.dailyLoads(B.ctx().state, B.weeks())[D];
    expect(la).toBeGreaterThan(0); expect(la).toBeCloseTo(lb, 5);
    const pick = (W: any) => legacyActivities(W.ctx().state, W.weeks(), W.profile).filter((a: any) => a.date === D && a.sport === sport).map((a: any) => ({ min: a.min, km: a.km, hr: a.avgHr }));
    expect(pick(A)).toEqual(pick(B)); expect(pick(A).length).toBe(1);
    const da = doneItems(A.ctx() as any, D, D).find((x: any) => x.sport === sport)!, db = doneItems(B.ctx() as any, D, D).find((x: any) => x.sport === sport)!;
    const ea = ivEvalOf(A.ctx() as any, da)!, eb = ivEvalOf(B.ctx() as any, db)!;
    expect(ea.work).toEqual(eb.work);
    expect(lastDoneItem(A.ctx() as any, A.today)!.date).toBe(lastDoneItem(B.ctx() as any, B.today)!.date);
    if (sport === 'run') {
      // Schrittfrequenz der Intervalle: Coach-Fakt und Bewertung, auch ohne Soll (Extra)
      expect(valueFacts(A.ctx() as any).items.some(i => i.date === D && i.v.cadence === 172)).toBe(true);
      expect(intervalReview(A.ctx() as any, da).good.join(' ')).toContain('Schrittfrequenz in den Intervallen 172');
      expect(intervalReview(B.ctx() as any, db).good.join(' ')).toContain('Schrittfrequenz in den Intervallen 172');
      // Gesamtwerte aus dem Ablauf, auch die weiteren Werte (Schrittfrequenz)
      expect(Number(A.state.customWorkouts[D][0].metrics.cadence)).toBeGreaterThan(165);
    } else {
      expect(C.swimProofs(A.ctx().state, A.weeks(), A.today).map((x: any) => x.crawl)).toEqual(C.swimProofs(B.ctx().state, B.weeks(), B.today).map((x: any) => x.crawl));
    }
  });
});

/* Auftrag 48 (Vorschlag W): Hinweis „Zonen sind wohl veraltet“ höchstens einmal pro Woche und Sportart */
import * as WK from '../../shared/workouts';
import { plannedIntervals, ivThresholds } from '../../shared/intervals';
describe('Vorschlag W: Zonen-Hinweis höchstens einmal pro Woche und Sportart', () => {
  test('zweimal schneller bei passendem Puls: Hinweis nur beim ersten Mal, nach einer Woche wieder', () => {
    const A = world('erfahren-md-marathon', '2026-10-30');
    const built = WK.build(WK.runIntervals({ runThrSec: 300, lthrRun: 170 } as any, 4, 4, 2, 4));
    const sess = (id: string) => ({ id, sport: 'run', ...built });
    const days = ['2026-10-20', '2026-10-22', '2026-10-29'];
    A.plan.weeks.forEach((w: any) => w.days.forEach((d: any) => { const i = days.indexOf(d.date); if (i >= 0) d.sessions = [sess('w' + i)]; }));
    const T = plannedIntervals(sess('x'), ivThresholds(A.profile, A.today)).filter((t: any) => !t.steady);
    expect(T.length).toBe(4);
    const rows = T.map(t => { const p = t.pace ? Math.round(t.pace[0] * 0.88) : 240; const hr = t.hr ? Math.round((t.hr[0] + (t.hr[1] || t.hr[0])) / 2) : 160; return { sec: t.sec || 240, pace: `${Math.floor(p / 60)}:${String(p % 60).padStart(2, '0')}`, hr, restSec: 120 }; });
    days.forEach((_, i) => { A.state.sessions['w' + i] = { completed: true, metrics: { intervals: rows.map(r => ({ ...r })) }, metricsSrc: { intervals: 'manual' } }; });
    const hint = (date: string) => { const d = doneItems(A.ctx() as any, date, date).find((x: any) => x.sport === 'run')!; return intervalReview(A.ctx() as any, d).next.join(' '); };
    expect(hint('2026-10-20')).toMatch(/Zonen sind wohl veraltet/);
    expect(hint('2026-10-22')).not.toMatch(/Zonen/);
    expect(hint('2026-10-29')).toMatch(/Zonen sind wohl veraltet/);
  });
});
