/* Auftrag 49: Test-Einheiten verständlich (eine Beschreibung je Test-Art für Anleitung, Ablauf, Kopf, Ergebnis-Karte und Mitteilung),
   Textreste im Zusammenbau, Nachrichten einmal am Tag gesammelt, eine Regel für „Etappenziel erreicht“ (mit den Zonen),
   realistische Effizienz-Ziele, Kraul-Check → gewählte CSS-Test-Art. */
import { describe, test, expect } from 'vitest';
import * as W from '../../shared/workouts';
import { testGuide, testKeyOf, isTestUnit, testEveText, testFieldKeys, testPartOf } from '../../shared/testguide';
import { plannedIntervals } from '../../shared/intervals';
import { repSoll } from '../../shared/ablauf';
import { applyTestUpdate, testUpdateFor, undoTestUpdate, testResult } from '../../shared/fields';
import { textIssues } from '../../shared/texttidy';
import { foldNews } from '../../shared/coach/onemsg';
import { zonesReach } from '../../shared/scores';
import { structureOf } from '../../shared/coach/explain';
import { checkField } from '../../shared/validate';

const ctx = { runThrSec: 330, lthrRun: 170, lthrBike: 160, css: 120, crawl100: 130, breast100: 150, pool: 25, bikeKmh: 28 } as any;
const unit = (id: string, spec: any, date = '2026-12-10') => { const b = W.build(spec); return { id, date, sport: spec.sport, title: b.title, plannedMinutes: b.plannedMinutes, description: b.description, spec: b.spec }; };
const ALL: [string, any][] = [
  ['swim.check', W.swimCheck(ctx, null)], ['swim.css', W.swimTest(ctx)], ['swim.t30', W.swimT30Test(ctx)], ['run.30', W.runTest(ctx)], ['run.5k', W.run5kTest(ctx)],
  ['bike.20', W.bikeTest(ctx)], ['bike.2x8', W.bike2x8Test(ctx)], ['bike.ramp', W.bikeRampTest(ctx)]
];

describe('Test-Anleitung: eine Beschreibung je Test-Art', () => {
  test.each(ALL)('%s: Teile A/B/C mit je einem Satz, eigene Felder, offene Teile ohne festen Soll', (key, spec) => {
    const s = unit('t', spec);
    expect(testKeyOf(s)).toBe(key); expect(isTestUnit(s)).toBe(true);
    const g = testGuide(s)!; expect(g.parts.length).toBeGreaterThan(0);
    g.parts.forEach((p, i) => {
      expect(p.letter).toBe(String.fromCharCode(65 + i));
      expect(p.todo).toMatch(/\.$/); expect(p.note).toMatch(/\.$/); expect(p.fields.length).toBeGreaterThan(0);
      for (const f of p.fields) expect(checkField(s.sport, f.key, f.kind === 'pace' ? (f.ph || '1:00') : f.ph || '1').ok, `${key} ${f.key}`).toBe(true);
      // Anleitung: der Teil steht als „Test A · …“ in der Zeile, ohne Klammer-Reste
      const line = W.stepText(s.spec, s.spec.steps[p.step]);
      expect(line).toBe(`Test ${p.letter} · ${p.size}: ${p.todo} ${p.note}`);
      expect(textIssues(line)).toEqual([]);
    });
    // Ablauf: Test-Teile markiert, offen ohne Soll-Wert
    const iv = plannedIntervals(s, { lthrRun: 170, lthrBike: 160 } as any).filter(t => t.test);
    expect(iv.length).toBeGreaterThan(0);
    for (const t of iv) { expect(t.pace).toBeNull(); expect(t.power ?? null).toBeNull(); expect(t.hr ?? null).toBeNull(); expect(repSoll(t as any, s.sport)).toMatch(/^Test [A-C] · /); }
    if (key === 'swim.check') expect(iv[0].open).toBe(true);
    const eve = testEveText(s)!; expect(eve.title.length).toBeLessThanOrEqual(45); expect(textIssues(eve.body)).toEqual([]);
  });
  test('Kraul-Check im 50-m-Becken (halbe Bahn Kraul, Rest Brust) und mit Pull Buoy wird erkannt', () => {
    const spec = W.swimCheck({ ...ctx, pool: 50 }, null); const s = unit('k', spec);
    expect(testGuide(s)!.parts.map(p => p.letter)).toEqual(['A', 'B', 'C']);
  });
  test('kein Test: keine Anleitung; Wettkampf ist kein Test', () => {
    expect(testGuide(unit('e', W.runEasy(ctx, 40)))).toBeNull();
    expect(testKeyOf({ ...unit('t', W.runTest(ctx)), race: true })).toBeNull();
  });
  test('Felder stehen im Ablauf, nicht noch einmal unter Gesamtwerte', () => {
    expect(testFieldKeys(unit('t', W.swimCheck(ctx, null)))).toEqual(['longestCrawl', 'crawl25', 'spl', 'breast200']);
    expect(testFieldKeys(unit('t', W.runTest(ctx)))).toEqual(['testPace', 'testHr']);
  });
  test('alte Bausteine mit Klammer-Notizen („(a) …“) zeigen die neue Anleitung', () => {
    const spec = W.swimCheck(ctx, null); spec.steps[1].note = '(a) Kraul so weit wie möglich am Stück, ruhig atmen. Strecke merken';
    const s = unit('alt', spec);
    const lines = structureOf(s, { thresholds: {} } as any, '2026-12-08')!.parts.flatMap(p => p.lines);
    expect(lines.join('\n')).not.toMatch(/\(\(|\(a\)/);
    expect(testPartOf(s, 1)!.letter).toBe('A');
  });
});

describe('Ergebnis-Karte: gemessen, Vergleich, was sich ändert, Übernehmen / Rückgängig', () => {
  const s1 = unit('cc1', W.swimCheck(ctx, null), '2026-11-10'); const s2 = unit('cc2', W.swimCheck(ctx, null), '2026-12-08');
  const weeks = [{ days: [{ date: s1.date, sessions: [s1] }, { date: s2.date, sessions: [s2] }] }];
  const state: any = { sessions: { cc1: { completed: true, metrics: { longestCrawl: '75', crawl25: '0:40', breast200: '4:30' } }, cc2: { completed: true, metrics: { longestCrawl: '150', crawl25: '0:36', breast200: '4:20', spl: '21' } } }, activities: {} };
  const profile0: any = { thresholds: { breast100Sec: 135 }, skills: { swimCrawlM: 75 } };
  test('angeboten → übernommen → rückgängig', () => {
    const r = testResult(state, weeks, profile0, s2, s2.date)!;
    expect(r.measured.map(m => m.label)).toEqual(['Wie weit am Stück?', 'Ø Zeit für eine 25-m-Bahn', 'Züge pro Bahn', 'Zeit für die ganzen 200 m']);
    expect(r.compare).toContain('Wie weit am Stück: 75 m → 150 m (75 m besser)');
    for (const l of [...r.compare, ...r.changes, r.note]) expect(textIssues(l), l).toEqual([]);
    expect(textIssues('Wie weit am Stück?: 75 m').join()).toMatch(/Satzzeichen doppelt/);
    expect(r.compare).toContain('Ø Zeit für eine 25-m-Bahn: 0:40 → 0:36 (4 s besser)');
    expect(r.lastDate).toBe('2026-11-10'); expect(r.status).toBe('offer');
    expect(r.changes).toContain('Kraul am Stück 75 → 150 m');
    const u = testUpdateFor(state, profile0, s2, s2.date)!;
    const p1 = applyTestUpdate(profile0, u);
    const r1 = testResult(state, weeks, p1, s2, s2.date)!; expect(r1.status).toBe('applied'); expect(r1.changes.length).toBeGreaterThan(0);
    const p2 = undoTestUpdate(p1, s2.id);
    expect(p2.skills.swimCrawlM).toBe(75); expect(p2.thresholds.breast100Sec).toBe(135);
    expect(testResult(state, weeks, p2, s2, s2.date)!.status).toBe('undone');
    expect(p2.appliedTests).toContain(s2.id);   // kommt nicht von selbst wieder
  });
  test('ungewöhnlicher Lauftest: nur mit „Übernehmen“', () => {
    const r0 = unit('lt', W.runTest(ctx), '2026-12-08');
    const st: any = { sessions: { lt: { completed: true, metrics: { testPace: '4:00', testHr: '190' } } }, activities: {} };
    const prof: any = { thresholds: { lthrRun: 160, thresholdPaceRunSec: 330 } };
    expect(testUpdateFor(st, prof, r0, r0.date)).toBeNull();
    const card = testResult(st, [{ days: [{ date: r0.date, sessions: [r0] }] }], prof, r0, r0.date)!;
    expect(card.status).toBe('offer'); expect(card.unusual).toBe(true);
    expect(applyTestUpdate(prof, testUpdateFor(st, prof, r0, r0.date, { force: true })!).thresholds.lthrRun).toBe(190);
  });
  test('fehlende Werte werden genannt', () => {
    const st: any = { sessions: { cc2: { completed: true, metrics: { longestCrawl: '150' } } }, activities: {} };
    expect(testResult(st, weeks, profile0, s2, s2.date)!.missing).toEqual(['Ø Zeit für eine 25-m-Bahn', 'Zeit für die ganzen 200 m']);
  });
});

describe('Textreste: Prüfer und Zusammenbau', () => {
  test('Prüfer erkennt doppelte/verschachtelte Klammern, Wiederholung der Überschrift, abgehackte Sätze', () => {
    expect(textIssues('50 m Kraul (Z2) ((a) Kraul so weit wie möglich)').join()).toMatch(/verschachtelt/);
    expect(textIssues('200 m Brust (einschwimmen)', { head: 'Einschwimmen' }).join()).toMatch(/wiederholt „einschwimmen“/);
    expect(textIssues('4×50 m Technik, danach Technik:').join()).toMatch(/abgehackt/);
    expect(textIssues('10 min locker (Puls unter 140').join()).toMatch(/nicht geschlossen/);
    expect(textIssues('Hauptteil:')).toEqual([]);
    // keine Fehlalarme: Dateiendungen, leere Tabellenzelle, gleiche Klammer in zwei Sätzen einer Zeile
    expect(textIssues('Einzelne Dateien von Uhr oder Radcomputer (.fit, .gpx, .tcx).')).toEqual([]);
    expect(textIssues('Brust\t2:50/100 m\t–')).toEqual([]);
    expect(textIssues('Kraul: am 14.10. 100 m geschafft (Bestwert); Pull Buoy: am 1.10. 200 m geschafft (Bestwert)')).toEqual([]);
    expect(textIssues('Summe: geplant 1400 m · gemacht 1400 m (wie geplant)').join()).toMatch(/wiederholt „geplant“/);
    expect(textIssues('Maximalpuls (aus deinem Alter (25))').join()).toMatch(/verschachtelt/);
    expect(textIssues('4×50 m Kraul-Technik: Einarmig kraulen – Fokus: Hüfte dreht mit')).toEqual([]);
  });
  test('Notizen ohne Wiederholung: Überschrift, Gefühl der Zone, alte Test-Kennung', () => {
    expect(W.cleanStepNote('einschwimmen')).toBe('');
    expect(W.cleanStepNote('ganz locker einlaufen')).toBe('');
    expect(W.cleanStepNote('danach Technik: Abschlag')).toBe('Abschlag');
    expect(W.cleanStepNote('(b) locker-zügig')).toBe('locker-zügig');
    expect(W.cleanStepNote('mit 3 Steigerungen')).toBe('mit 3 Steigerungen');
  });
  test('Berg- und Sprint-Wiederholungen ohne Klammer in der Klammer', () => {
    const hill = W.build({ sport: 'bike', kind: 'hills', ctx, steps: [{ part: 'main', reps: 4, min: 5, zone: 3, restMin: 3, terrain: 'hill' } as any] });
    for (const l of String(hill.description).split('\n')) expect(textIssues(l), l).toEqual([]);
    const spr = W.build({ sport: 'run', kind: 'intervals', ctx, steps: [{ part: 'main', reps: 8, min: 0.5, zone: 5, restMin: 0.5 } as any] });
    for (const l of String(spr.description).split('\n')) expect(textIssues(l), l).toEqual([]);
    expect(spr.description).toMatch(/sehr hart: schnell, fast maximal, Gefühl 9\/10/);
  });
  test('Schwimm-Wettkampf nur mit Dauer: kein „undefined m“', () => {
    const b = W.build({ sport: 'swim', kind: 'race', ctx, steps: [{ part: 'main', min: 42, note: 'Wettkampf (Hauptziel).' } as any] });
    expect(b.description).not.toMatch(/undefined/);
  });
  test('gespeichertes „Warum“ mit internem Wort wird durch den aktuellen Text ersetzt', () => {
    expect(W.ownWhy({ why: 'Kurze Reize im Wettkampftempo halten die Beine wach.', kind: 'easy' })).toBeNull();
    expect(W.ownWhy({ why: 'Daraus berechnet die App deine Zonen.', kind: 'test' })).toBe('Daraus berechnet die App deine Zonen.');
  });
});

describe('eine Nachricht pro Einheit, unabhängige Hinweise einmal am Tag', () => {
  const H = 3600000; const T0 = Date.parse('2026-12-04T08:00:00Z');
  const m = (id: string, at: number, extra: any = {}) => ({ id, at, date: '2026-12-04', kind: 'info', from: 'coach', title: 'T ' + id, text: 'Text ' + id + '.', unread: true, ...extra });
  test('ohne Einheit daneben: die erste Nachricht des Tages nimmt die weiteren auf (nach 1 h)', () => {
    const msgs: any = Object.fromEntries([m('msg-stage-run.thr-2026-12-04', T0), m('msg-trend-run-2026-12-04', T0 + 2 * H), m('msg-ana-eff-up-2026-12-04', T0 + 3 * H)].map(x => [x.id, x]));
    const out = foldNews(msgs, T0 + 5 * H); const by = Object.fromEntries(out.map(x => [x.id, x]));
    expect(by['msg-trend-run-2026-12-04'].folded).toBe('msg-stage-run.thr-2026-12-04');
    expect(by['msg-ana-eff-up-2026-12-04'].folded).toBe('msg-stage-run.thr-2026-12-04');
    const host = by['msg-stage-run.thr-2026-12-04']; expect(host.news).toHaveLength(2); expect(host.text).toMatch(/^Text msg-stage/); expect(host.text).toMatch(/• T msg-trend-run-2026-12-04: Text msg-trend/);
    // zweiter Lauf ändert nichts
    const next = { ...msgs }; out.forEach(x => { next[x.id] = x; }); expect(foldNews(next, T0 + 6 * H)).toEqual([]);
  });
  test('jünger als 1 h: wartet (eine Bewertung kann sie noch aufnehmen); Warnungen bleiben eigene Nachrichten', () => {
    const msgs: any = { a: m('msg-stage-run.thr-2026-12-04', T0), b: m('msg-trend-run-2026-12-04', T0 + 2 * H), w: m('msg-ana-hr-high-2026-12-04', T0 + 2 * H, { kind: 'warning' }) };
    const out = foldNews(msgs, T0 + 2.5 * H); expect(out).toEqual([]);
    expect(foldNews(msgs, T0 + 4 * H).map(x => x.id)).not.toContain('msg-ana-hr-high-2026-12-04');
  });
  test('neben einer Bewertung: wie bisher an der Bewertung', () => {
    const msgs: any = { r: m('msg-review-s1', T0, { kind: 'session', sport: 'run' }), b: m('msg-trend-run-2026-12-04', T0 + 10 * 60000) };
    const out = foldNews(msgs, T0 + 3 * H); expect(out.find(x => x.id === 'msg-trend-run-2026-12-04').folded).toBe('msg-review-s1');
  });
});

describe('eine Regel für „erreicht“: Etappenziel und Zonen', () => {
  test('Schwellen-Pace, CSS, FTP und Schwellen-Tempo erst erreicht, wenn die Zonen so weit sind', () => {
    expect(zonesReach('run', 'thr', 300, { profile: { thresholds: { thresholdPaceRunSec: 310 } } })).toBe(false);
    expect(zonesReach('run', 'thr', 300, { profile: { thresholds: { thresholdPaceRunSec: 300 } } })).toBe(true);
    expect(zonesReach('swim', 'css', 110, { profile: { thresholds: { cssSec: 115 } } })).toBe(false);
    expect(zonesReach('bike', 'thr', 3.5, { profile: { thresholds: { ftp: 245 } } }, { usePower: true, weight: 70 })).toBe(true);
    expect(zonesReach('bike', 'thr', 30, { profile: { thresholds: { thresholdSpeedBikeKmh: 29 } } }, {})).toBe(false);
    expect(zonesReach('run', 'long', 90, { profile: { thresholds: {} } })).toBe(true);
    expect(zonesReach('run', 'thr', 300, { profile: { thresholds: {} } })).toBe(true);
  });
});
