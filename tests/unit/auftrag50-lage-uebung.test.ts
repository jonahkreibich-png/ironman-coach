/* Auftrag 50, Schritt 3: Lage (Kraul, Brust, Rücken, Delfin, Lagen) und Übung (normal, Technik, Beine, Arme) getrennt.
   Alte Einträge („Technikübung“, „Beine“ in der Lage) werden beim Lesen umgedeutet, gespeichert bleibt, was da ist.
   Bewertung, Kraul am Stück, Pull-Tempo und Beinarbeit nutzen beides. Die selbst geschwommenen Lagen stehen in der Auswahl oben. */
import { describe, expect, test } from 'vitest';
import * as W from '../../shared/workouts';
import { plannedIntervals, evaluateIntervals, swimIvFacts, stampRows, ivDiffNotes, ivAttrs, ivGroups, artLabel, lageOf, legacyDrill, drillEff, swimKey,
  strokeToMode, modeToStroke, modeToDrill, lagenOrder, lageUsage, IV_LAGEN, IV_DRILLS, IM_HINT, type IvRow } from '../../shared/intervals';
import { PART_FIELDS, fieldsFor } from '../../shared/partfields';
import { textIssues } from '../../shared/texttidy';

const ctx: W.PaceCtx = { runThrSec: 300, lthrRun: 170, lthrBike: 165, ftp: 250, css: 110, breast100: 160, pool: 25, gear: ['buoy', 'board'] };
// Technik-Teil (4 × 25 m Beine, 4 × 25 m Technik), dann 4 × 50 m Kraul zügig und 4 × 100 m Kraul. Beine und Technik im Plan sind der
// Abschnitt „Technik“ (keine Wiederholungen mit Soll) – die Übung einer Wiederholung kommt vom Nutzer oder von der Uhr.
const sess = () => ({ id: 's3', sport: 'swim', ...W.build(W.swimSession(ctx, 'technique', [
  { part: 'main', reps: 4, m: 25, zone: 1, mode: 'kick', restSec: 20 }, { part: 'main', reps: 4, m: 25, zone: 1, mode: 'drill', restSec: 20 },
  { part: 'main', reps: 4, m: 50, zone: 3, mode: 'crawl', restSec: 20 }, { part: 'main', reps: 4, m: 100, zone: 2, mode: 'crawl', restSec: 20 }], 200, 100)) });
const manual = (rows: IvRow[]) => ({ completed: true, metrics: { intervals: rows }, metricsSrc: { intervals: 'manual' } });

describe('Auftrag 50: Lage und Übung getrennt', () => {
  test('Auswahl: fünf Lagen, vier Übungen; „Lagen“ wird erklärt', () => {
    expect(IV_LAGEN.map(x => x[1])).toEqual(['Kraul', 'Brust', 'Rücken', 'Delfin', 'Lagen']);
    expect(IV_DRILLS.map(x => x[1])).toEqual(['normal', 'Technik', 'Beine', 'Arme']);
    expect(IM_HINT).toMatch(/Delfin, Rücken, Brust und Kraul/);
    expect(textIssues(IM_HINT)).toEqual([]);
    // Abschnitte haben beide Felder, Wiederholungen bekommen sie über die eigene Auswahl
    expect(PART_FIELDS.swim.map(f => f.id)).toEqual(expect.arrayContaining(['stroke', 'drill']));
    expect(fieldsFor('swim', 'iv').map(f => f.id)).not.toContain('drill');
  });

  test('Plan: Wiederholungen sind Kraul ohne Übung; Beine/Technik im Plan heißen Kraul + Übung', () => {
    const t = plannedIntervals(sess());
    expect(t.length).toBe(8);
    expect(t.every(x => x.stroke === 'crawl' && !x.drill)).toBe(true);
    expect(modeToStroke('kick')).toBe('crawl'); expect(modeToDrill('kick')).toBe('kick'); expect(modeToDrill('drill')).toBe('tech'); expect(modeToDrill('pull')).toBeNull();
    const rows = stampRows(t.map(() => ({})), t, 'swim');
    expect(ivGroups(rows, t, 'swim').map(g => g.label.replace(/ · .*/, ''))).toEqual(['4 × 50 m Kraul', '4 × 100 m Kraul']);
  });

  test('alte Einträge: „Beine“ → Kraul + Beine, „Technikübung“ → Kraul + Technik; Namen wie bisher', () => {
    expect(lageOf('kick')).toBe('crawl'); expect(lageOf('drill')).toBe('crawl'); expect(lageOf('breast')).toBe('breast'); expect(lageOf('xyz')).toBeNull();
    expect(legacyDrill('kick')).toBe('kick'); expect(legacyDrill('drill')).toBe('tech'); expect(legacyDrill('crawl')).toBeNull();
    const t = plannedIntervals(sess());
    expect(ivAttrs({ stroke: 'kick', m: 50 }, t[0], 'swim')).toMatchObject({ stroke: 'crawl', drill: 'kick', drillSet: true, title: '50 m Beine' });
    expect(ivAttrs({ stroke: 'drill', m: 50 }, t[0], 'swim')).toMatchObject({ stroke: 'crawl', drill: 'tech', title: '50 m Technikübung' });
    expect(ivAttrs({ stroke: 'crawl', m: 50 }, t[0], 'swim')).toMatchObject({ stroke: 'crawl', drill: 'normal', drillSet: false });
    // ohne eigene Angabe gilt der Plan; Pull Buoy heißt Übung „Arme“
    expect(ivAttrs({ m: 50 }, t[0], 'swim')).toMatchObject({ stroke: 'crawl', drill: 'normal' });
    expect(ivAttrs({ m: 50, gear: ['buoy'] }, t[0], 'swim')).toMatchObject({ drill: 'arms', drillSet: false, title: '50 m Kraul mit Pull Buoy' });
    // Abweichung wie bisher: „Beine statt Kraul“
    const old: IvRow[] = stampRows(t.map((x, i) => (i < 4 ? { sec: 70, stroke: 'kick' as const } : { sec: 115 })), t, 'swim');
    expect(evaluateIntervals(sess(), manual(old), null, {})!.lines[0].diff).toEqual(['Beine statt Kraul']);
  });

  test('neue Einträge: Brust-Beine ist Beinarbeit, Kraul-Technik zählt nie als Kraul, Kraul Arme zählt als Pull', () => {
    const t = plannedIntervals(sess());
    const rows: IvRow[] = stampRows(t.map((x, i) => (i < 2 ? { sec: 70, stroke: 'breast' as const, drill: 'kick' as const }
      : i < 4 ? { sec: 60, stroke: 'crawl' as const, drill: 'tech' as const } : { sec: 115, stroke: 'crawl' as const, drill: 'normal' as const })), t, 'swim');
    const fx = swimIvFacts(rows, t)!;
    expect(fx.kickM).toBe(100); expect(fx.byStroke.kick).toBe(100); expect(fx.byStroke.drill).toBe(100); expect(fx.byStroke.crawl).toBe(400);
    expect(fx.crawlMaxM).toBe(100); // nur die 100er, nie Technik oder Beine
    expect(artLabel('breast', 'kick')).toBe('Brust-Beine'); expect(artLabel('back', 'tech')).toBe('Rücken-Technik');
    expect(artLabel('crawl', 'arms')).toBe('Kraul Arme'); expect(artLabel('crawl', 'arms', ['buoy'])).toBe('Kraul');
    expect(swimKey('crawl', 'arms', [])).toBe('pull'); expect(swimKey('breast', 'kick', [])).toBe('kick'); expect(swimKey('drill', null, [])).toBe('drill');
    // Kraul Arme ohne Pull Buoy: kein Kraul am Stück ohne Hilfsmittel
    const arms = swimIvFacts([{ m: 400, sec: 480, stroke: 'crawl', drill: 'arms' }], [])!;
    expect(arms.crawlMaxM).toBeNull(); expect(arms.byStroke.pull).toBe(400);
  });

  test('alte und neue Schreibweise ergeben dieselbe Auswertung', () => {
    const t = plannedIntervals(sess());
    const old: IvRow[] = stampRows(t.map((x, i) => (i < 2 ? { sec: 70, stroke: 'kick' as const, gear: ['board'] } : i < 4 ? { sec: 60, stroke: 'drill' as const } : { sec: 115 })), t, 'swim');
    const neu: IvRow[] = stampRows(t.map((x, i) => (i < 2 ? { sec: 70, stroke: 'crawl' as const, drill: 'kick' as const, gear: ['board'] } : i < 4 ? { sec: 60, stroke: 'crawl' as const, drill: 'tech' as const } : { sec: 115 })), t, 'swim');
    expect(swimIvFacts(neu, t)).toEqual(swimIvFacts(old, t));
    const eo = evaluateIntervals(sess(), manual(old), null, {})!, en = evaluateIntervals(sess(), manual(neu), null, {})!;
    expect(en.lines.map(l => [l.verdict, l.diff])).toEqual(eo.lines.map(l => [l.verdict, l.diff]));
    expect(ivDiffNotes(en)).toEqual(ivDiffNotes(eo));
  });

  test('Abweichung in Worten: Lage und Übung zusammen („Brust-Beine statt Kraul“), Coach-Satz ohne Fehler, nichts doppelt', () => {
    const t = plannedIntervals(sess());
    const bb: IvRow[] = stampRows(t.map((x, i) => (i < 4 ? { sec: 70, stroke: 'breast' as const, drill: 'kick' as const } : { sec: 115 })), t, 'swim');
    const e2 = evaluateIntervals(sess(), manual(bb), null, {})!;
    expect(e2.lines[0].diff).toEqual(['Brust-Beine statt Kraul']);
    const notes = ivDiffNotes(e2);
    expect(notes[0]).toMatch(/Brust-Beine statt Kraul.*zählt als Beinarbeit/);
    notes.forEach(n => expect(textIssues(n)).toEqual([]));
    // nur die Hilfsmittel verschieden: keine zusätzliche Übungs-Abweichung
    const pb: IvRow[] = stampRows(t.map((x, i) => (i >= 4 ? { sec: 115, gear: ['buoy'] } : { sec: 60 })), t, 'swim');
    expect(evaluateIntervals(sess(), manual(pb), null, {})!.lines[4].diff).toEqual(['mit Pull Buoy statt ohne Hilfsmittel']);
    // ausdrücklich „normal“ mit Pull Buoy: keine Abweichung „Kraul statt Kraul“
    const pn: IvRow[] = stampRows(t.map((x, i) => (i >= 4 ? { sec: 115, gear: ['buoy'], drill: 'normal' as const } : { sec: 60 })), t, 'swim');
    expect(evaluateIntervals(sess(), manual(pn), null, {})!.lines[4].diff).toEqual(['mit Pull Buoy statt ohne Hilfsmittel']);
  });

  test('Tempo-Rechnung nutzt die Übung (Beine/Technik/Arme)', () => {
    expect(strokeToMode('crawl', [], 'kick')).toBe('kick'); expect(strokeToMode('crawl', [], 'tech')).toBe('drill');
    expect(strokeToMode('crawl', [], 'arms')).toBe('pull'); expect(strokeToMode('kick', [])).toBe('kick'); expect(strokeToMode('crawl', ['buoy'])).toBe('pull');
    expect(drillEff(null, ['board'])).toBe('kick'); expect(drillEff(null, ['buoy'])).toBe('arms'); expect(drillEff('normal', ['buoy'])).toBe('normal'); expect(drillEff('tech', ['buoy'])).toBe('tech');
  });

  test('Auswahl-Reihenfolge: wer nur Brust schwimmt, sieht Brust zuerst; ohne Einträge wie immer; Plan-Werte zählen nicht', () => {
    expect(lagenOrder(null).map(x => x[0])).toEqual(['crawl', 'breast', 'back', 'fly', 'im']);
    const recs = [{ metrics: { intervals: [{ m: 100, stroke: 'breast' }, { m: 50, stroke: 'breast' }, { m: 25, stroke: 'kick' }, { m: 400, stroke: 'crawl', plan: true }],
      sections: [{ part: 'warm', meters: '200', stroke: 'back' }] } }, null, {}];
    const u = lageUsage(recs);
    expect(u).toEqual({ breast: 150, crawl: 25, back: 200 });
    expect(lagenOrder(u).map(x => x[0])).toEqual(['back', 'breast', 'crawl', 'fly', 'im']);
  });
});
