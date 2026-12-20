/* Auftrag 47: Wiederholungen nach Strecke benennen, ähnliche Sätze erkennen („4 × statt 3 ×“), Rad in km, Pull-Buoy-Tempo. */
import { describe, it, expect } from 'vitest';
import * as W from '../../shared/workouts';
import { evaluateIntervals, ivGroups, plannedIntervals, matchRows } from '../../shared/intervals';
import { buildAblauf, doneSummary, doneTitle } from '../../shared/ablauf';
import { foldNews, updateReview } from '../../shared/coach/onemsg';
import { arrangeFeed } from '../../shared/coach/feed';
import { splitMsg, textIssues, shortTitle } from '../../shared/texttidy';
import { dedupeMsgChanges } from '../../server/src/coach';
import * as C from '../../shared/core';
import { defaultProfile, swimBase } from '../../shared/profile';
import { paceCtx } from '../../shared/plangen';
import { swimStrokeUpdate, swimRateNotice } from '../../shared/swimskill';
import { weeklyReview } from '../../shared/coach/engine';
import { weekReport } from '../../shared/coach/weekly';
import { loadLines, change } from '../../shared/meaning';
import { unsupportedClaims } from '../../shared/coach/claims';
import { doneItems, autoReview, reviewOne } from '../../shared/coach/review';

const CTX: W.PaceCtx = { css: null, crawl100: 159, breast100: 169, pool: 25, gear: ['buoy', 'board'], runThrSec: 320, lthrRun: 170, lthrBike: 169, bikeKmh: 30, ftp: 250 } as any;
const THR: any = { runThrSec: 320, lthrRun: 170, lthrBike: 169, ftp: 250 };
const mk = (sport: 'run' | 'bike', reps: number, min: number, zone = 4): any => ({ id: 'x', sport, title: `${sport === 'run' ? 'Lauf' : 'Rad'}-Intervalle ${reps}×${min} min`, plannedMinutes: 38,
  ...W.build({ sport, kind: 'intervals', ctx: CTX, steps: [{ part: 'warm', min: 15, zone: 1 }, { part: 'main', reps, min, zone, restMin: 2 }, { part: 'cool', min: 10, zone: 1 }] } as any) });
const st = (intervals: any[], extra: any = {}) => ({ completed: true, metrics: { min: '37', intervals, ...extra }, metricsSrc: { intervals: 'manual', sections: 'manual' }, metricsManual: { intervals: true } });
/** Lauf vom 2.12.: 4 × 600 m von Hand bestätigt, 1. Wiederholung ohne Zone */
const r600 = [186, 184, 183, 187].map((sec, i) => ({ set: 1000, ti: null, full: true, sec, m: 600, pace: ['5:12', '5:08', '5:06', '5:12'][i], hr: 159 + i * 3, restSec: 165, ...(i ? { zone: 4 } : {}) }));

describe('Punkt 1: Strecke im Namen, ähnliche Sätze', () => {
  it('Lauf 2.12.: „4 × 600 m“, als 4 × statt 3 ×, nicht zusätzlich und ohne', () => {
    const p = mk('run', 3, 3); const s = st(r600, { sections: [{ part: 'warm', min: '10.2' }, { part: 'main', off: true }, { part: 'cool', min: '3.4' }] });
    const d = doneSummary(p, s, null, THR, 'run')!;
    expect(d.title).toBe('Lauf 4 × 600 m Schwelle'); expect(doneTitle(p, s, null, THR)).toBe(d.title);
    expect(d.short).toMatch(/^4 × statt 3 × 3 min Schwelle/); expect(d.short).toMatch(/600 m/);
    expect(d.short).not.toMatch(/zusätzlich|ohne/);
    const sets = buildAblauf(p, s, null, THR, 'run', { done: true }).items.filter(x => x.kind === 'set') as any[];
    expect(sets.map(x => x.label)).toEqual(['4 × 600 m Zone 4']);
    expect(sets[0].reps[0].ist).toMatch(/^600 m in 3:06 min · 5:12\/km/); expect(sets[0].reps.map((r: any) => r.verdict.word)).not.toContain('zusätzlich');
    const e = evaluateIntervals(p, s, null, THR, 'run')!; expect([e.done, e.extra, e.missing, e.judged]).toEqual([3, 1, 0, 4]);
  });
  it('nur Strecke ohne Zeit: über das Zieltempo zugeordnet', () => {
    const d = doneSummary(mk('run', 3, 3), st([600, 600, 600].map(m => ({ set: 1000, ti: null, full: true, m, by: { m: 'u' } }))), null, THR, 'run')!;
    expect(d.short).not.toMatch(/zusätzlich|ohne/); expect(d.title).toBe('Lauf 3 × 600 m Schwelle');
  });
  it('gleiche Zahl und fast gleiche Zeit (3:06 statt 3:00): keine Abweichung', () => {
    const d = doneSummary(mk('run', 3, 3), st(r600.slice(0, 3)), null, THR, 'run')!;
    expect(d.changes).toEqual([]); expect(d.title).toBe('Lauf 3 × 600 m Schwelle');
  });
  it('Grenze der Toleranz bei kurzen Wiederholungen: 5 s gleich, 6 s anders (Mutationstest A55)', () => {
    const rows = (sec: number) => [0, 1, 2].map(i => ({ ti: i, set: 1, full: true, sec }));
    expect(doneSummary(mk('run', 3, 1), st(rows(65)), null, THR, 'run')!.changes).toEqual([]);
    expect(doneSummary(mk('run', 3, 1), st(rows(66)), null, THR, 'run')!.changes.join(' ')).toMatch(/statt/);
  });
  it('nach Zeit gelaufen, Strecke nur gemessen: Name bleibt nach der Zeit', () => {
    const rows = [577, 583, 590].map((m, i) => ({ ti: i, set: 1, full: true, sec: 180, m }));
    const d = doneSummary(mk('run', 3, 3), st(rows), null, THR, 'run')!; expect(d.title).toBe('Lauf-Intervalle 3×3 min'); expect(d.changed).toBe(false);
    const g = ivGroups(rows as any, plannedIntervals(mk('run', 3, 3), THR), 'run'); expect(g[0].label).toBe('3 × 3 min Zone 4');
    // berechnete Strecke (aus Dauer und Pace) ist auch kein Streckenname
    const c = [600, 600, 600].map((m, i) => ({ ti: i, set: 1, full: true, sec: 187, pace: '5:12', m, by: { m: 'c', sec: 'u', pace: 'u' } }));
    expect(ivGroups(c as any, plannedIntervals(mk('run', 3, 3), THR), 'run')[0].label).toMatch(/3:07/);
  });
  it('Rad: 4 × 5 km statt 3 × 10 min; deutlich anderes bleibt „zusätzlich“', () => {
    const rows = [1, 2, 3, 4].map(i => ({ set: 1000, ti: null, full: true, sec: 600 + i * 4, m: 5000, zone: 3, by: { m: 'u', sec: 'u', speed: 'c' }, speed: 29.8 }));
    const d = doneSummary(mk('bike', 3, 10, 3), st(rows), null, THR, 'bike')!;
    expect(d.title).toMatch(/^Rad 4 × 5 km/); expect(d.short).toMatch(/^4 × statt 3 × 10 min/); expect(d.short).not.toMatch(/zusätzlich|ohne/);
    const x = doneSummary(mk('bike', 3, 10, 3), st([0, 1, 2].map(i => ({ ti: i, set: 1, full: true, sec: 600 })).concat([{ set: 1000, ti: null, full: true, sec: 60, zone: 5 } as any])), null, THR, 'bike')!;
    expect(x.short).toMatch(/zusätzlich 1 min/);
  });
  it('Schwimmen: drittes Kraul-Stück in einem eigenen Satz ist „3 × statt 2 ×“', () => {
    const p: any = { id: 's', sport: 'swim', title: 'Schwimmen', ...W.build({ sport: 'swim', kind: 'swimlearn', ctx: CTX, steps: [{ part: 'warm', m: 200, zone: 1, mode: 'breast' }, { part: 'main', reps: 2, m: 100, zone: 2, mode: 'crawl', restSec: 25 }, { part: 'main', reps: 2, m: 100, zone: 2, mode: 'breast', restSec: 25 }] } as any) };
    const c = (ti: number | null, set: number, stroke: string, x: any = {}) => ({ ti, set, full: true, m: 100, sec: 165, stroke, gear: [], ...x });
    const d = doneSummary(p, st([c(0, 1, 'crawl'), c(1, 1, 'crawl'), c(2, 2, 'breast'), c(3, 2, 'breast'), c(null, 1001, 'crawl', { sep: true, zone: 2 })]), null, THR, 'swim')!;
    expect(d.short).toMatch(/3 × statt 2 × 100 m Kraul/); expect(d.short).not.toMatch(/zusätzlich|ohne/);
  });
  it('Zuordnung ist stabil (zweiter Lauf ändert nichts)', () => {
    const T = plannedIntervals(mk('run', 3, 3), THR); const a = matchRows(r600 as any, T, 'run'); expect(matchRows(a, T, 'run')).toEqual(a);
    expect(new Set(a.map(r => r.set)).size).toBe(1);
  });
});

/* ---------- Punkt 2: eine Nachricht pro Einheit ---------- */
const T0 = Date.parse('2026-12-01T21:17:00Z'); const MIN = 60000;
const review = (x: any = {}) => ({ id: 'msg-review-s1', at: T0, date: '2026-12-01', kind: 'session', from: 'coach', sport: 'swim', title: 'Bewertung: Schwimmen 1.000 m · Kraul', unread: true, refs: { sessionId: 's1' },
  text: 'Di 01.12.: 42 min, 1000 m, Puls 124. Geplant 100 m Kraul am Stück, geschafft 100 m. Neuer Bestwert: 150 m am Stück mit Pull Buoy (vorher 100 m).\n\n🔧 Besser: Kraul-Anteil 60 %.\n➡️ Nächste Tage: Nächstes Schwimmen: Sa 05.12.', ...x });
const day112 = (): any[] => [review(),
  { id: 'msg-swimrate-a1', at: T0 + 20000, date: '2026-12-01', kind: 'adjust', from: 'coach', title: 'Schwimmen an dein Tempo angepasst', text: '6 Schwimmeinheiten passen jetzt zu deinem Tempo.', refs: { adjustmentIds: ['a'] } },
  { id: 'msg-swim-b1', at: T0 + 40000, date: '2026-12-01', kind: 'adjust', from: 'coach', title: 'Schwimm-Stufe', text: 'Stufe 6: 150-m-Stücke Kraul.', important: true },
  { id: 'msg-ana-swim-crawl-2026-11-30', at: T0 + 60000, date: '2026-12-01', kind: 'info', from: 'coach', title: 'Neuer Bestwert: Kraul am Stück', text: 'Heute 150 m Kraul am Stück – neuer Bestwert (vorher 100 m am 27.10.).' }];
const asDict = (l: any[]) => Object.fromEntries(l.map(m => [m.id, m]));
const run = (d: Record<string, any>, now: number) => { const ch = foldNews(d, now); ch.forEach(m => { d[m.id] = m; }); return ch.length; };

describe('Punkt 2: genau eine Nachricht pro Einheit', () => {
  it('Schwimmen 1.12.: 4 Nachrichten werden eine, Plan und Stufe je eine Zeile in den Details; zweiter Lauf ändert nichts', () => {
    for (const order of [[0, 1, 2, 3], [3, 2, 1, 0], [1, 0, 3, 2]]) {
      const all = day112(); const d = asDict(order.map(i => all[i]));
      expect(run(d, T0 + 2 * MIN)).toBeGreaterThan(0); expect(run(d, T0 + 3 * MIN)).toBe(0); expect(run(d, T0 + 90 * MIN)).toBe(0);
      const feed = arrangeFeed(Object.values(d), T0 + 5 * MIN, 0).feed; expect(feed.map(f => f.msg.id)).toEqual(['msg-review-s1']);
      const sp = splitMsg(d['msg-review-s1'].text); expect(sp.lead).toMatch(/^Di 01\.12\.: .*Neuer Bestwert: 150 m am Stück mit Pull Buoy/); expect(sp.lead).not.toContain('\n');
      expect(sp.more).toContain('• Plan: 6 Schwimmeinheiten passen jetzt zu deinem Tempo.'); expect(sp.more).toContain('• Schwimm-Stufe: Stufe 6: 150-m-Stücke Kraul.');
      expect(textIssues(d['msg-review-s1'].text, { title: d['msg-review-s1'].title })).toEqual([]);
    }
  });
  it('Korrektur 150 → 100 m: dieselbe Nachricht mit „aktualisiert“, alter Bestwert weg, kein „Neu bewertet“, nicht wieder ungelesen', () => {
    const d = asDict(day112()); run(d, T0 + 2 * MIN); const old = { ...d['msg-review-s1'], unread: false };
    const text = 'Di 01.12.: 42 min, 1000 m, Puls 124. Geplant 100 m Kraul am Stück, geschafft 100 m.';
    const u = updateReview(old, { inputSig: 'neu', title: old.title }, text, 'corrected', T0 + 30 * MIN);
    expect(u.id).toBe(old.id); expect(u.at).toBe(old.at); expect(u.updated).toBe(T0 + 30 * MIN); expect(u.unread).toBe(false);
    expect(u.text).not.toMatch(/Bestwert|Neu bewertet|Korrigiert|Stufe 6/); d[u.id] = u;
    expect(run(d, T0 + 31 * MIN)).toBe(0); expect(d[u.id].text).not.toMatch(/Stufe 6/);
    // neue Stufe nach der Korrektur hängt wieder an derselben Nachricht
    d['msg-swim-b2'] = { id: 'msg-swim-b2', at: T0 + 32 * MIN, date: '2026-12-01', kind: 'adjust', from: 'coach', title: 'Schwimmen korrigiert', text: 'Stufe 5 gilt weiter.' };
    run(d, T0 + 33 * MIN); expect(d['msg-swim-b2'].folded).toBe('msg-review-s1'); expect(d[u.id].text).toContain('Stufe 5 gilt weiter.');
  });
  it('Vorschläge, Warnungen, Ring-Werte, Chat und fremde Tage bleiben eigene Nachrichten', () => {
    const own = [{ id: 'msg-ana-prop-x', kind: 'proposal', proposal: { status: 'open', changes: [] } }, { id: 'msg-ana-fatigue-2026-11-30', kind: 'warning' }, { id: 'msg-ana-hrv-2026-11-30', kind: 'info', aiExcluded: true }, { id: 'msg-flag-x', kind: 'warning', important: true }, { id: 'msg-u', from: 'user', kind: 'user' }]
      .map(m => ({ at: T0 + MIN, date: '2026-12-01', from: 'coach', title: 'T', text: 'x', ...m }));
    const far = { id: 'msg-stage-run.x-2026-12-03', at: T0 + 2 * 86400000, date: '2026-12-03', kind: 'info', from: 'coach', title: 'Etappenziel', text: 'x' };
    const d = asDict([review(), ...own, far]); expect(run(d, T0 + 5 * MIN)).toBe(0);
  });
  it('Etappenziel steht als ein Satz in der Kernaussage (ohne Bestwert daneben)', () => {
    const d = asDict([review({ id: 'msg-review-r1', sport: 'run', title: 'Bewertung: Lauf 30 min', text: 'Di 01.12.: 30 min. Dauer genau wie geplant.\n\n➡️ Nächste Tage: Ruhe.' }),
      { id: 'msg-stage-run.run5k-2026-12-01', at: T0 + MIN, date: '2026-12-01', kind: 'info', from: 'coach', title: 'Etappenziel erreicht 🎉', important: true, text: '5 km unter 30 min.' }]);
    run(d, T0 + 2 * MIN); expect(splitMsg(d['msg-review-r1'].text).lead).toContain('Etappenziel erreicht 🎉'); expect(d['msg-review-r1'].text).toContain('• 5 km unter 30 min.');
  });
  it('Server: dedupeMsgChanges hängt neue Nachrichten an die vorhandene Bewertung', () => {
    const [r, ...rest] = day112(); const out = dedupeMsgChanges({ [r.id]: r }, rest.map((m, i) => ({ kind: 'coachMsg', key: m.id, data: m, updatedAt: T0 + i })), T0 + 2 * MIN);
    expect(out.filter(c => (c.data as any).folded).length).toBe(3); expect((out.find(c => c.key === r.id)!.data as any).text).toContain('Schwimm-Stufe');
  });
});

/* ---------- Punkt 4: Zahl, Bedeutung, Vergleich ---------- */
describe('Punkt 6 R: Pull-Buoy-Tempo aus eigenen Werten, eigenes Ziel', () => {
  const T = '2026-12-02';
  const SW = (id: string): any => ({ id, sport: 'swim', title: 'Schwimmen: Pull Buoy', plannedMinutes: 40, ...W.build({ sport: 'swim', kind: 'endurance', ctx: CTX, steps: [{ part: 'warm', m: 100, zone: 1, mode: 'easy' }, { part: 'main', reps: 4, m: 100, zone: 3, mode: 'pull', gear: ['buoy'], restSec: 20 }] } as any) });
  const rows = (pace: string, gear = ['buoy'], extra: any = {}) => [0, 1, 2, 3].map(() => ({ m: 100, pace100: pace, stroke: 'crawl', gear, full: true, ...extra }));
  const weeks: any = [{ weekNumber: 1, startDate: '2026-11-23', days: [{ date: '2026-11-24', sessions: [SW('p1')] }, { date: '2026-11-28', sessions: [SW('p2')] }] }];
  const state = (a: any, b: any): any => ({ sessions: { p1: st(a, { min: '40' }), p2: st(b, { min: '40' }) }, customWorkouts: {}, activities: {}, adjustments: {} });
  it('zwei Einheiten → Tempo, auf Zone 2 umgerechnet; eine allein, Paddles, „wie geplant“ oder ohne Pull Buoy zählen nicht', () => {
    const r = C.swimStrokePaces(state(rows('2:30'), rows('2:32')), weeks, T);
    expect(r.pull).toBeGreaterThanOrEqual(150); expect(r.pull).toBeLessThanOrEqual(156);
    expect(C.swimStrokePaces(state(rows('2:30'), []), weeks, T).pull).toBeNull();
    expect(C.swimStrokePaces(state(rows('2:30', ['buoy', 'paddles']), rows('2:30', ['buoy', 'paddles'])), weeks, T).pull).toBeNull();
    expect(C.swimStrokePaces(state(rows('2:30', []), rows('2:30', [])), weeks, T).pull).toBeNull();
    expect(C.swimStrokePaces(state(rows('2:30', ['buoy'], { plan: true }), rows('2:30', ['buoy'], { plan: true })), weeks, T).pull).toBeNull();
  });
  it('Ziel mit Pull Buoy aus dem eigenen Tempo, Kraul und Brust unverändert; höchstens 15 s daneben; ohne eigene Werte wie bisher', () => {
    const c = { ...CTX, pull100: 152 };
    expect(W.swimPace(c, 2, 'pull', ['buoy'])).toBe(152); expect(W.swimPace(c, 3, 'pull', ['buoy'])).toBe(148);
    expect(W.swimPace(c, 2, 'crawl')).toBe(W.swimPace(CTX, 2, 'crawl')); expect(W.swimPace(c, 2, 'breast')).toBe(W.swimPace(CTX, 2, 'breast'));
    expect(W.swimPace(CTX, 2, 'pull', ['buoy'])).toBe(W.swimPace(CTX, 2, 'crawl'));
    expect(W.swimPace({ ...CTX, pull100: 90 }, 2, 'pull', ['buoy'])).toBe(W.swimPace(CTX, 2, 'crawl') - 15);
    expect(W.swimPace({ css: 110, pull100: 112 }, 4, 'pull', ['buoy'])).toBe(104);
  });
  it('Profil: erst ab 4 s Unterschied neu; Plan und Bewertung nutzen dasselbe Ziel; Text nennt es einfach', () => {
    const p: any = defaultProfile(); p.skills = { ...(p.skills || {}), swimPaceCrawl: 159 };
    const s = state(rows('2:30'), rows('2:32')); const u = swimStrokeUpdate(p, s, weeks, T)!; expect(u.swimPacePull).toBeGreaterThan(0);
    const q = { ...p, skills: { ...p.skills, swimPacePull: u.swimPacePull } }; expect((swimStrokeUpdate(q, s, weeks, T) || {}).swimPacePull).toBeUndefined();
    const base = swimBase(q, T); expect(base.pull100).toBe(u.swimPacePull); expect(paceCtx(q, false, null, T).pull100).toBe(u.swimPacePull);
    const tgt = plannedIntervals(SW('p1'), { swim: base }).find(t => (t.gear || []).includes('buoy'))!; const want = W.swimPace(paceCtx(q, false, null, T), 3, 'pull', ['buoy']);
    expect(tgt.pace100).toEqual([want - 4, want + 4]);
    const txt = swimRateNotice({ swimMPerMin: 22 }, { swimMPerMin: 22, swimPacePull: 152 }, {}, T)!.text; expect(txt).toContain('pro 100 m: mit Pull Buoy etwa 2:32'); expect(txt).toContain('eigenes Ziel'); expect(txt).not.toContain('22'); expect(textIssues(txt)).toEqual([]);
  });
});
// Auftrag 51 (echte Daten): „Du schwimmst im Schnitt etwa 22,4 m pro Minute …“ am 28.11. und 1.12. gleich, obwohl sich nur Kraul geändert hatte
describe('Schwimm-Tempo-Hinweis: nur Geändertes, nie zweimal derselbe Text', () => {
  const D1 = '2026-11-28', D2 = '2026-12-01';
  it('nennt nur den geänderten Wert mit „vorher“', () => {
    const n = swimRateNotice({ swimMPerMin: 22.4, swimPaceCrawl: 170 }, { swimMPerMin: 22.4, swimPaceCrawl: 160 }, {}, D2)!;
    expect(n.text).toBe('Dein Schwimmtempo pro 100 m: Kraul etwa 2:40 (vorher 2:50). Die kommenden Schwimmeinheiten rechnen jetzt damit.');
    expect(n.id).toBe('msg-swimrate-' + D2); expect(textIssues(n.text)).toEqual([]);
  });
  it('nichts Sichtbares geändert → kein Hinweis', () => {
    expect(swimRateNotice({ swimMPerMin: 22.4 }, { swimMPerMin: 22.43 }, {}, D2)).toBeNull();
    expect(swimRateNotice({ swimPace100: 157 }, { swimPace100: 157.2 }, {}, D2)).toBeNull();
  });
  it('gleicher Text innerhalb von 7 Tagen → kein Hinweis, danach wieder; am selben Tag nur einer', () => {
    const before = { swimPace100: 160 }, after = { swimPace100: 157 };
    const first = swimRateNotice(before, after, {}, D1)!;
    const msgs = { [first.id]: first };
    expect(swimRateNotice(before, after, msgs, D2)).toBeNull();
    expect(swimRateNotice(before, after, msgs, '2026-12-05')).not.toBeNull();
    expect(swimRateNotice(before, { swimPace100: 150 }, msgs, D1)).toBeNull();
    expect(swimRateNotice(before, { swimPace100: 150 }, msgs, D2)!.text).toContain('ohne Pausen etwa 2:30 (vorher 2:40)');
  });
  it('erstes Tempo ohne vorher, keine Klammer-Wiederholung', () => {
    const t = swimRateNotice({}, { swimPace100: 157, swimMPerMin: 35.4 }, {}, D1)!.text;
    expect(t).toBe('Dein Schwimmtempo pro 100 m: ohne Pausen etwa 2:37; mit Pausen im Schnitt etwa 35,4 m pro Minute. Die kommenden Schwimmeinheiten rechnen jetzt damit.');
    expect(textIssues(t)).toEqual([]);
  });
});
describe('Bewertung: Kernaussage über die Einheit, getrennte Bestwerte (Release-Fund)', () => {
  it('Abhaken ohne Werte: nicht „Gut geschlafen“ als Kernaussage, Gut/Besser/Nächste Tage bleiben', () => {
    const D0 = '2026-12-02'; const prof: any = { ...defaultProfile(), birthYear: 1990, sports: ['swim'] };
    const c: any = { today: D0, now: Date.parse(D0 + 'T18:00:00Z'), planMeta: {}, profile: prof, goals: [],
      baseWeeks: [{ weekNumber: 1, startDate: '2026-11-30', days: [{ date: D0, sessions: [{ id: 'sw', sport: 'swim', title: 'Schwimmen: Technik', plannedMinutes: 30, zone: 'Zone 2' }] }] }],
      state: { sessions: { sw: { completed: true } }, customWorkouts: {}, activities: {}, adjustments: {}, coachMsgs: {}, trend: [{ date: D0, sleepHours: 7.6 }], illnessPeriods: [], settings: {}, nutrition: {}, weekNotes: {}, profile: prof } };
    const d = doneItems(c, D0, D0)[0]; expect(d).toBeTruthy();
    const t = autoReview(c, d, 'full'); const [lead, more] = t.split('\n\n');
    expect(lead).not.toMatch(/geschlafen|Ampel/); expect(more).toMatch(/Gut:[\s\S]*Besser:[\s\S]*Nächste Tage:/);
  });
  // Auftrag 51 (echte Daten): Titel „Bewertung: Langer Lauf 70 min“, Text „Mo 23.11.: 70 min, 10 km …“
  it('Werte aus dem Titel stehen nicht noch einmal in der Kernaussage, andere bleiben', () => {
    const D0 = '2026-11-23'; const prof: any = { ...defaultProfile(), birthYear: 1990, sports: ['run'] };
    const c: any = { today: D0, now: Date.parse(D0 + 'T18:00:00Z'), planMeta: {}, profile: prof, goals: [],
      baseWeeks: [{ weekNumber: 1, startDate: D0, days: [{ date: D0, sessions: [{ id: 'll', sport: 'run', title: 'Langer Lauf 70 min', plannedMinutes: 70, zone: 'Zone 2' }] }] }],
      state: { sessions: { ll: { completed: true, metrics: { min: '70', km: '10', hr: '149' }, metricsSrc: { min: 'manual', km: 'manual', hr: 'manual' } } }, customWorkouts: {}, activities: {}, adjustments: {}, coachMsgs: {}, trend: [], illnessPeriods: [], settings: {}, nutrition: {}, weekNotes: {}, profile: prof } };
    const d = doneItems(c, D0, D0)[0]; const lead = autoReview(c, d, 'full').split('\n\n')[0];
    expect(lead).toMatch(/^Mo 23\.11\.: 10 km/); expect(lead).not.toMatch(/\b70 min/); expect(lead).toMatch(/Puls 149/);
    expect(textIssues('Bewertung: ' + shortTitle(d.title) + '\n' + lead, { card: true }).filter(x => /steht \d+×/.test(x))).toEqual([]);
    // 65 min gelaufen: weicht vom Titel ab, bleibt
    c.state.sessions.ll.metrics.min = '65'; expect(autoReview(c, doneItems(c, D0, D0)[0], 'full').split('\n\n')[0]).toMatch(/^Mo 23\.11\.: 65 min, 10 km/); expect(autoReview(c, doneItems(c, D0, D0)[0], 'full')).toContain('Dauer passt (5 min kürzer als geplant).');
    // Auftrag 51 (Vergleichslauf 3.42.0): „13 min kürzer als geplant“ kommt wie vorher „Nur 32 von 45 min“ nach den anderen Punkten
    c.state.sessions.ll.metrics.min = '40'; c.state.sessions.ll.metrics.hr = '178';
    const b = reviewOne(c, doneItems(c, D0, D0)[0]).better;
    expect(b.length).toBeGreaterThan(1); expect(b[b.length - 1]).toMatch(/^30 min kürzer als geplant/);
  });
});
describe('Behauptungs-Prüfer: Tempo ist keine Strecke', () => {
  const f: any = { crawlBest: 50, crawlConfirmed: 50, crawlProfile: 50, pullBest: 0, pullConfirmed: 0, pullProfile: 0, swimM: 800, runKm: 0, bikeKm: 0, runMin: 0, bikeMin: 0 };
  it('„3:38 → 3:15/100 m“ bleibt, „100 m Kraul geschafft“ ohne Beleg wird weiter gefunden', () => {
    expect(unsupportedClaims('Neuer Bestwert – Schwimm-Tempo: 3:38 → 3:15/100 m.', f)).toEqual([]);
    expect(unsupportedClaims('Neuer Bestwert: 100 m Kraul am Stück geschafft, 3:15/100 m.', f)).toHaveLength(1);
  });
});
describe('Punkt 5: Texte an der Quelle sauber', () => {
  const OLD = 'Schwimmen: Kraul lernen, Stufe 5: 100-m-Stücke Kraul · Beinschlag (1.250 m)';
  it('Speichern (Server): neue Nachrichten und Anpassungen sind schon bereinigt, eigene Chat-Texte bleiben', () => {
    const out = dedupeMsgChanges({}, [
      { kind: 'coachMsg', key: 'a', data: { id: 'a', from: 'coach', kind: 'adjust', title: 'Plan angepasst', text: `${OLD} entfällt. Im Ziel bringt es denselben Reiz bei weniger Müdigkeit. Bei Frauen auch auf Zyklus-Veränderungen achten.` }, updatedAt: T0 },
      { kind: 'coachMsg', key: 'u', data: { id: 'u', from: 'user', kind: 'question', text: 'Was heißt „am Stück nachgewiesen“?' }, updatedAt: T0 },
      { kind: 'adjust', key: 'x', data: { id: 'x', type: 'modify', what: `${OLD} → ${OLD}`, reason: 'Aktualisierte Schwimmnachweise' }, updatedAt: T0 }
    ] as any, T0, 'm');
    const d = (k: string) => out.find(c => c.key === k)!.data;
    expect(textIssues(d('a').text, { sex: 'm' })).toEqual([]); expect(d('a').text).toContain('Schwimmen: 100-m-Stücke Kraul, 1.250 m entfällt.');
    expect(d('u').text).toBe('Was heißt „am Stück nachgewiesen“?');
    expect(d('x').what).toBe('Schwimmen: 100-m-Stücke Kraul, 1.250 m → Schwimmen: 100-m-Stücke Kraul, 1.250 m'); expect(d('x').reason).toBe('Stufe an deine Werte angepasst');
  });
});
describe('Punkt 4: Wochenrückblick', () => {
  const SUN = '2026-11-29', MON = '2026-11-23'; const add = C.addDays;
  const prof: any = { ...defaultProfile(), birthYear: 1990, sports: ['run', 'swim'] };
  /** 10 Wochen Verlauf, steigend; Kraul 100 m am 27.10., 150 m diese Woche */
  const mk = (o: { weeks?: number; nextMin?: number; sick?: boolean; grow?: number } = {}) => {
    const n = o.weeks ?? 10; const weeks: any[] = [], sessions: any = {};
    for (let w = 0; w <= n; w++) { const m = add(MON, (w - n + 1) * 7); const min = w === n ? (o.nextMin ?? 60) : Math.round(40 + w * (o.grow ?? 3));
      const days = [0, 2, 4].map(i => ({ date: add(m, i), sessions: [{ id: `r${w}-${i}`, sport: 'run', title: `Lockerer Lauf ${min} min`, plannedMinutes: min, zone: 'Zone 2' }] }));
      if (w < n) days.forEach(d => { sessions[d.sessions[0].id] = { completed: true, metrics: { min: String(min), km: String(Math.round(min / 6 * 10) / 10), hr: '140' }, metricsSrc: { min: 'manual', km: 'manual' } }; });
      weeks.push({ weekNumber: w + 1, startDate: m, days }); }
    const swim = (id: string, date: string, crawl: number) => ({ id, date, sport: 'swim', title: 'Schwimmen', completed: true, metrics: { min: '30', meters: '800', longestCrawl: String(crawl) }, metricsSrc: { longestCrawl: 'manual', meters: 'manual', min: 'manual' } });
    const customWorkouts = { '2026-10-13': [swim('c0', '2026-10-13', 75)], '2026-10-27': [swim('c1', '2026-10-27', 100)], '2026-11-24': [swim('c2', '2026-11-24', 150)] };
    return { today: SUN, now: Date.parse(SUN + 'T18:00:00Z'), baseWeeks: weeks, planMeta: {}, profile: prof, goals: [], state: { sessions, customWorkouts, activities: {}, adjustments: {}, coachMsgs: {}, trend: [], illnessPeriods: o.sick ? [{ start: '2026-11-24', end: '2026-11-27' }] : [], settings: {}, nutrition: {}, weekNotes: {}, profile: prof } } as any;
  };
  it('Fitness mit Vergleich und Prozent, Bestwert der Woche, kurze Kernaussage, sauberer Text', () => {
    const m = weeklyReview(mk({ weeks: 16 }), SUN, [], null); const sp = splitMsg(m.text);
    expect(sp.lead).toMatch(/^3 von 3 Einheiten geschafft und 1 extra\. Fitness (gestiegen|gesunken): [\d,]+ → [\d,]+ \([+−]\d+ %\)/); expect(sp.lead).toMatch(/Neuer Bestwert – Kraul am Stück: 100 → 150 m\./);
    expect(sp.lead.length).toBeLessThanOrEqual(300); expect(sp.more).toMatch(/Trainiert: [\d,]+ → [\d,]+ h \([+−]\d+ %\)/); expect(textIssues(m.text, { title: m.title })).toEqual([]);
    expect(m.text).toMatch(/Seit Oktober \+\d+ % Fitness/);
  });
  it('deutlich weniger nächste Woche: Prozent und Stunden aus dem Plan, mit Grund, auch in der Mitteilung gleich', () => {
    const c = mk({ nextMin: 240, grow: 0 }); const W = C.weeklyAdjustments(c.state, c.baseWeeks, SUN, { planMeta: {}, now: c.now }); const note = W.adjustments.find((a: any) => a.type === 'note') as any;
    expect(note.stats.before).toBe(720); expect(note.stats.after).toBeLessThan(720);
    const r = weekReport(c, SUN, W.adjustments, W.summary); const p = Math.round((1 - note.stats.after / 720) * 100);
    expect(r.next).toContain(`Nächste Woche ${p} % weniger (ca. `); expect(r.next).toMatch(/statt 12 h\), weil du zuletzt ca\. 2 h pro Woche trainiert hast\.$/); expect(r.push).toContain(r.next); expect(note.what).toContain(`${p} % weniger Umfang`);
  });
  it('Rückgang sachlich mit Grund (krank)', () => {
    const c = mk({ sick: true }); for (const i of [0, 2, 4]) delete c.state.sessions[`r9-${i}`]; c.state.customWorkouts = {};
    const t = weeklyReview(c, SUN, [], null).text; expect(t).toMatch(/Fitness gesunken: [\d,]+ → [\d,]+ \(−\d+ %\), weil du krank warst/); expect(t).not.toMatch(/leider|schlecht/i);
  });
  it('Bedeutung der Belastungswerte: Zahl und Wort', () => {
    const l = loadLines({ ctl: 32, before: 28, atl: 40, tsb: -8, acwr: 1.25, span: 'in 4 Wochen' }); expect(l.map(x => `${x.name} ${x.value} – ${x.text}`)).toEqual(['Fitness 32 – in 4 Wochen gestiegen (vorher 28, +14 %)', 'Müdigkeit 40 – dein Training der letzten 7 Tage', 'Form −8 – ausgeglichen', 'Letzte 7 Tage +25 % – passt zu dem, was du gewohnt bist']);
    expect(change(31.8, 32.4)).toBe('31,8 → 32,4 (+2 %)'); expect(change(32.41, 32.42)).toBe('32,4');
  });
});
