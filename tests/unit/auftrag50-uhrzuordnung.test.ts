/* Auftrag 50, Punkt 2: Uhrdaten in den Ablauf (Plan als Vorlage, Uhr als Beleg) – mit nachgebauten Dateien (Apple Watch über HealthFit,
   Garmin) und allen Rückfallwegen: ohne Züge je Bahn, ohne Pausen, ohne Plan-Wiederholungen, Schalter aus, Fehler, eigene Einträge. */
import { describe, test, expect, afterEach } from 'vitest';
import { parseFit } from '../../shared/activity/fit';
import { analyze } from '../../shared/activity/analyze';
import { mapWatch, applyWatchMap, undoWatchMap, confirmWatchMap, autoWatchMap, ownAblauf, watchPieces, planItems } from '../../shared/watchmap';
import { actualRows, evaluateIntervals, setWatchMapOn } from '../../shared/intervals';
import { sectionsOf } from '../../shared/sections';
import { buildAblauf } from '../../shared/ablauf';
import { swimLapFit, intervalFit } from '../helpers/fit-encode';

afterEach(() => setWatchMapOn(true));

// Plan vom 5.12. (Nutzer 1, Kraul lernen Stufe 5, 1.750 m)
const PLAN_512: any = { id: 'g261027w6-sa-8', sport: 'swim', title: 'Schwimmen: 100-m-Stücke Kraul · Pull Buoy (1.750 m)', spec: { sport: 'swim', kind: 'swimlearn', ctx: { runThrSec: 339, lthrRun: 170, lthrBike: 169, bikeKmh: 31.1, ftp: null, css: 161, breast100: 169, indoor: false, bikeName: null, pool: 25, gear: ['buoy', 'board'], swimMPerMin: 22.4, crawl100: null, pull100: 155 },
  steps: [{ part: 'warm', m: 200, zone: 1, mode: 'breast' }, { part: 'main', reps: 4, m: 25, zone: 1, mode: 'drill', restSec: 20, drill: 'fingertip', gear: [] }, { part: 'main', reps: 4, m: 100, zone: 2, mode: 'crawl', restSec: 25 },
    { part: 'main', reps: 5, m: 150, zone: 2, mode: 'pull', restSec: 25, gear: ['buoy'] }, { part: 'main', reps: 2, m: 100, zone: 2, mode: 'breast', restSec: 25 }, { part: 'cool', m: 100, zone: 1, mode: 'breast' }] } };
// Runden der Uhr vom 5.12. (Strecke/Zeit/Pause wie gespeichert), Lage je Bahn nachgebaut: Brust 300 m (wie byStroke der Datei), Technik, sonst Kraul
const B = 2, K = 0, T = 4;
const LAPS_512 = [[25, 43, 21, B], [175, 284, 57, B], [25, 39, 53, T], [25, 31, 57, T], [25, 37, 55, T], [25, 36, 40, T], [100, 171, 103, K], [50, 76, 13, K], [25, 39, 22, K], [25, 41, 84, K], [50, 84, 20, K], [25, 40, 29, K], [25, 39, 95, K],
  [75, 146, 20, K], [25, 43, 90, K], [75, 126, 12, K], [75, 140, 111, K], [50, 79, 18, K], [50, 87, 19, K], [25, 41, 14, K], [25, 42, 72, K], [75, 129, 14, K], [50, 102, 19, K], [25, 39, 12, K], [50, 85, 15, B], [50, 92, 0, B]];
const pieces512 = LAPS_512.map(([m, sec, rest, stroke]) => ({ m, secPer25: Math.round(sec / (m / 25)), rest, stroke, strokes: stroke === B ? 9 : 13 }));
const act = (buf: Uint8Array, id = 'healthfit-swim-1') => ({ ...analyze(parseFit(buf), { source: 'healthfit' }), id });

describe('Schwimmen 5.12. (nachgebaut wie Apple Watch über HealthFit)', () => {
  const a = act(swimLapFit('2026-12-05T08:00:00Z', pieces512));
  test('Datei: Lage und Züge je Bahn kommen in die Runden', () => {
    const work = a.laps.filter((l: any) => l.kind !== 'rest');
    expect(work[0].stroke).toBe('breast'); expect(work[6].stroke).toBe('crawl');
    expect(work[1].lens).toHaveLength(7); expect(work[1].lens[0]).toEqual(['breast', 9, 41]);
  });
  test('Uhr-Stücke auf den ganzen Ablauf gelegt, kurze Pausen zusammengefasst, Brust vs. Kraul nach Lage', () => {
    const r = mapWatch(PLAN_512, a, {});
    expect(r.ok).toBe(true); if (!r.ok) return;
    const L = Object.fromEntries(r.map.lines.map(l => [l.label + ' ' + l.soll, l]));
    expect(L['Einschwimmen 200 m Brust'].ist).toBe('25 + 175 m');
    expect(L['Einschwimmen 200 m Brust'].note).toBe('mit kurzer Pause');
    expect(L['Technik 4 × 25 m Technikübung'].ist).toBe('25 m · 25 m · 25 m · 25 m');
    expect(L['Hauptteil 4 × 100 m Kraul'].ist).toBe('100 m · 50 + 25 + 25 m · 50 + 25 + 25 m · 75 + 25 m');
    expect(L['Hauptteil 5 × 150 m Kraul'].ist).toBe('75 + 75 m · 50 + 50 + 25 + 25 m · 75 + 50 + 25 m · – · –');
    expect(L['Hauptteil 2 × 100 m Brust'].ist).toBe('– · –');
    expect(L['Ausschwimmen 100 m Brust'].ist).toBe('50 + 50 m');
    expect(r.map.done).toBe(1250); expect(r.map.planned).toBe(1750); expect(r.map.within10).toBe(false);
    // Hauptteil: 7 Wiederholungen mit Soll, Teile und Summe
    expect(r.map.rows.map(x => [x.ti, x.m])).toEqual([[0, 100], [1, 100], [2, 100], [3, 100], [4, 150], [5, 150], [6, 150]]);
    expect(r.map.rows[1].parts).toEqual([50, 25, 25]);
    // Schritt 3: Lage und Übung getrennt – Technik ist Kraul + Übung „Technik“
    expect(r.map.sections.map(s => [s.part, s.meters, s.stroke, s.drill || null])).toEqual([['warm', '200', 'breast', null], ['tech', '100', 'crawl', 'tech'], ['cool', '100', 'breast', null]]);
  });
  test('Ablauf zeigt es: 7 von 11 gemacht, „mit kurzer Pause“, Einschwimmen/Technik/Ausschwimmen aus der Uhr', () => {
    const r = mapWatch(PLAN_512, a, {}); if (!r.ok) throw new Error(r.reason);
    const st = applyWatchMap({ completed: true, activityId: a.id }, r.map, a.id, 1);
    const e = evaluateIntervals(PLAN_512, st, a, {}, 'swim')!;
    expect(e.done).toBe(7); expect(e.missing).toBe(4); expect(e.extra).toBe(0);
    const ab = buildAblauf(PLAN_512, st, a, {}, 'swim', { done: true });
    const reps = ab.items.flatMap((i: any) => (i.kind === 'set' ? i.reps : []));
    expect(reps.filter((x: any) => /mit kurzer Pause/.test(x.ist))).toHaveLength(6);
    expect(sectionsOf(PLAN_512, st, a, {}, 'swim').source).toBe('watch');
  });
});

describe('Garmin: Pausen als Runde ohne Strecke (als „aktiv“ gemeldet)', () => {
  test('gleiche Zuordnung wie mit Pausen-Runden', () => {
    const a = act(swimLapFit('2026-12-05T08:00:00Z', pieces512, { garmin: true }), 'garmin-swim-1');
    const r = mapWatch(PLAN_512, a, {}); expect(r.ok).toBe(true); if (!r.ok) return;
    expect(r.map.rows.map(x => x.m)).toEqual([100, 100, 100, 100, 150, 150, 150]);
  });
});

describe('Rückfallwege (wie bisher übernommen)', () => {
  test('Datei ohne Züge bzw. Lage je Bahn: automatisch nicht, nur der Knopf (mit Vorschau)', () => {
    const a = act(swimLapFit('2026-12-05T08:00:00Z', pieces512, { noStrokes: true }));
    const r = mapWatch(PLAN_512, a, {}); expect(r.ok).toBe(false); if (!r.ok) expect(r.reason).toMatch(/Züge je Bahn/);
    expect(mapWatch(PLAN_512, { ...a, laps: a.laps.map((l: any) => { const { lens, stroke, ...x } = l; return x; }) }, {}, { manual: true }).ok).toBe(true);
    const st = autoWatchMap(PLAN_512, { completed: true }, a, {}, 1);
    expect(st).toEqual({ completed: true });
  });
  test('Datei ohne Pausen: wie bisher', () => {
    const a = act(swimLapFit('2026-12-05T08:00:00Z', pieces512.map(p => ({ ...p, rest: 0 }))));
    const r = mapWatch(PLAN_512, a, {}); expect(r.ok).toBe(false); if (!r.ok) expect(r.reason).toMatch(/Pausen|Runden/);
  });
  test('Plan ohne Wiederholungen (gleichmäßig): wie bisher', () => {
    const steady = { ...PLAN_512, spec: { ...PLAN_512.spec, steps: [{ part: 'main', m: 1500, zone: 2, mode: 'crawl' }] } };
    expect(mapWatch(steady, act(swimLapFit('2026-12-05T08:00:00Z', pieces512)), {}).ok).toBe(false);
  });
  test('Schalter aus: gespeicherte Zuordnung wird nicht gelesen, Runden wie vorher', () => {
    const a = act(swimLapFit('2026-12-05T08:00:00Z', pieces512));
    const r = mapWatch(PLAN_512, a, {}); if (!r.ok) throw new Error(r.reason);
    const st = applyWatchMap({ completed: true }, r.map, a.id, 1);
    const before = actualRows({ completed: true }, a, 'swim');
    setWatchMapOn(false);
    expect(actualRows(st, a, 'swim')).toEqual(before);
    expect(sectionsOf(PLAN_512, st, a, {}, 'swim').source).toBe('none');
    setWatchMapOn(true);
    expect(actualRows(st, a, 'swim').aligned).toBe(true);
  });
  test('Fehler in der Zuordnung: Einheit bleibt unverändert, Fehler wird gemeldet', () => {
    const errs: unknown[] = [];
    const broken = { ...act(swimLapFit('2026-12-05T08:00:00Z', pieces512)), get laps() { throw new Error('kaputt'); } };
    const st0 = { completed: true, metrics: { min: 50 } };
    expect(autoWatchMap(PLAN_512, st0, broken, {}, 1, e => errs.push(e))).toBe(st0);
    expect(errs).toHaveLength(1);
  });
  test('eigene Einträge werden nie automatisch überschrieben', () => {
    const a = act(swimLapFit('2026-12-05T08:00:00Z', pieces512));
    const own = { completed: true, metrics: { intervals: [{ ti: 0, m: 100, sec: 150 }] }, metricsSrc: { intervals: 'manual' } };
    expect(ownAblauf(own)).toBe(true);
    expect(autoWatchMap(PLAN_512, own, a, {}, 1)).toBe(own);
    const asPlanned = { completed: true, metrics: { sections: [{ part: 'warm', plan: true, meters: '200' }] }, metricsSrc: { sections: 'plan' } };
    expect(autoWatchMap(PLAN_512, asPlanned, a, {}, 1)).toBe(asPlanned);
  });
});

describe('Vorschau, Passt, Rückgängig', () => {
  test('pending bis „Passt“; Rückgängig stellt den vorigen Stand genau her (auch eigene Einträge)', () => {
    const a = act(swimLapFit('2026-12-05T08:00:00Z', pieces512));
    const r = mapWatch(PLAN_512, a, {}, { manual: true }); if (!r.ok) throw new Error(r.reason);
    const own = { completed: true, rpe: '5', metrics: { min: 53, intervals: [{ ti: 0, m: 100, sec: 150 }] }, metricsSrc: { min: 'healthfit', intervals: 'manual' }, metricsManual: { intervals: true } };
    const st = applyWatchMap(own, r.map, a.id, 5);
    expect(st.watchMap.pending).toBe(true); expect(st.metricsSrc.intervals).toBe('watchmap');
    expect(confirmWatchMap(st).watchMap.pending).toBe(false);
    const { watchMapOff, ...back } = undoWatchMap(st);
    expect(back).toEqual(own); expect(watchMapOff).toBe(a.id); // Einlesen ordnet dieselbe Aufzeichnung nicht wieder automatisch zu
    expect(autoWatchMap(PLAN_512, { ...back, metricsSrc: {}, metricsManual: {}, watchMapOff }, a, {}, 9).watchMap).toBeUndefined();
    const { watchMapOff: _w, ...back2 } = undoWatchMap(confirmWatchMap(st)); expect(back2).toEqual(own);
  });
  test('Gesamtstrecke innerhalb ±10 %: gilt als wie geplant gemacht', () => {
    const full = [[200, 300, 25, B], [25, 35, 20, T], [25, 35, 20, T], [25, 35, 20, T], [25, 35, 20, T], [100, 160, 25, K], [100, 160, 25, K], [100, 160, 25, K], [100, 160, 25, K],
      [150, 240, 25, K], [150, 240, 25, K], [150, 240, 25, K], [150, 240, 25, K], [100, 170, 25, B], [100, 170, 25, B], [100, 170, 0, B]];
    const a = act(swimLapFit('2026-12-05T08:00:00Z', full.map(([m, sec, rest, stroke]) => ({ m, secPer25: Math.round(sec / (m / 25)), rest, stroke }))));
    const r = mapWatch(PLAN_512, a, {}); if (!r.ok) throw new Error(r.reason);
    expect(r.map.done).toBe(1600); expect(r.map.within10).toBe(true);
    expect(applyWatchMap({ completed: true }, r.map, a.id, 1).asPlanned).toBe(true);
    // ein eigenes „anders gemacht“ bleibt
    expect(applyWatchMap({ completed: true, asPlanned: false }, r.map, a.id, 1).asPlanned).toBe(false);
  });
});

describe('Reihenfolge und was die Uhr nicht sieht', () => {
  const plan: any = { sport: 'swim', spec: { sport: 'swim', kind: 'endurance', ctx: { css: 150, breast100: 165, crawl100: 150, pool: 25, gear: ['board'] },
    steps: [{ part: 'warm', m: 200, zone: 1, mode: 'easy' }, { part: 'main', reps: 4, m: 50, zone: 1, mode: 'kick', gear: ['board'], restSec: 20 }, { part: 'main', reps: 4, m: 100, zone: 2, mode: 'crawl', restSec: 20 }, { part: 'main', reps: 3, m: 50, zone: 2, mode: 'breast', restSec: 20 }, { part: 'cool', m: 100, zone: 1, mode: 'easy' }] } };
  test('Sätze in anderer Reihenfolge geschwommen: nach Inhalt zugeordnet; Beine mit Brett ohne Stück = wie geplant', () => {
    const p = [[200, 320, 40, K], [50, 90, 25, B], [50, 90, 25, B], [50, 90, 40, B], [100, 160, 20, K], [100, 160, 20, K], [100, 160, 20, K], [100, 160, 40, K], [100, 170, 0, K]];
    const a = act(swimLapFit('2026-12-05T08:00:00Z', p.map(([m, sec, rest, stroke]) => ({ m, secPer25: Math.round(sec / (m / 25)), rest, stroke }))));
    const r = mapWatch(plan, a, {}); if (!r.ok) throw new Error(r.reason);
    const L = Object.fromEntries(r.map.lines.map(l => [l.soll, l]));
    expect(L['4 × 100 m Kraul'].ist).toBe('100 m · 100 m · 100 m · 100 m');
    expect(L['3 × 50 m Brust'].ist).toBe('50 m · 50 m · 50 m');
    expect(L['4 × 50 m Beine'].ist).toBe('wie geplant'); expect(L['4 × 50 m Beine'].note).toBe('sieht die Uhr nicht');
    // Beine mit Brett gehören zum Teil Technik (kein Intervall-Soll): Abschnitt „wie geplant“ mit der geplanten Strecke
    expect(r.map.sections.find(s => s.part === 'tech')).toEqual({ part: 'tech', plan: true, meters: '200' });
    expect(r.map.rows.map(x => x.stroke)).toEqual(['breast', 'breast', 'breast', 'crawl', 'crawl', 'crawl', 'crawl']);
  });
});

describe('Laufen: Runden der Uhr auf den Plan (gleiches Prinzip)', () => {
  const plan: any = { sport: 'run', spec: { sport: 'run', kind: 'intervals', ctx: { runThrSec: 300, lthrRun: 170 }, steps: [{ part: 'warm', min: 15, zone: 1 }, { part: 'main', reps: 5, min: 3, zone: 4, restMin: 2 }, { part: 'cool', min: 10, zone: 1 }] } };
  test('Einlaufen, 5 × 3 min (eine in zwei Runden geteilt), Auslaufen', () => {
    const reps = [180, 180, 180, 180, 180].map((sec, i) => ({ sec, speed: 4, hr: 165, restSec: i < 4 ? 120 : 0, restHr: 130 }));
    const a = { ...analyze(parseFit(intervalFit('2026-12-05T08:00:00Z', 'run', { warm: 900, reps, cool: 600, easySpeed: 2.8, easyHr: 135 })), { source: 'healthfit' }), id: 'run-1' };
    // eine Wiederholung aus Versehen in zwei Runden (Runden-Knopf), ohne Pause dazwischen
    const laps = [...a.laps]; const k = laps.findIndex((l: any) => l.kind === 'work' && l.sec >= 170);
    laps.splice(k, 1, { ...laps[k], sec: 100, m: 400 }, { ...laps[k], sec: 80, m: 320 });
    const r = mapWatch(plan, { ...a, laps }, { runThrSec: 300, lthrRun: 170 });
    expect(r.ok).toBe(true); if (!r.ok) return;
    expect(r.map.rows.map(x => x.sec)).toEqual([180, 180, 180, 180, 180]);
    expect(r.map.rows[0].parts).toEqual([100, 80]);
    expect(r.map.sections.map(s => s.part)).toEqual(['warm', 'cool']);
  });
});

describe('Vorschau: Tausenderpunkt', () => {
  test('1.050 m statt 1050 m (gemeinsame Stelle für Ablauf und Vorschau)', async () => {
    const { thousands } = await import('../../shared/ablauf');
    expect(thousands(1050)).toBe('1.050'); expect(thousands(700)).toBe('700'); expect(thousands(12345.4)).toBe('12.345');
  });
});

// Auftrag 51 (Vorschlag AD): ältere Aufzeichnung (gespeichert ohne Lage je Bahn) + dieselbe Datei noch einmal → nur Lage/Züge nachgetragen
describe('Lage je Bahn nachtragen (AD)', () => {
  const full = act(swimLapFit('2026-12-05T08:00:00Z', pieces512));
  const old = { ...full, laps: full.laps.map((l: any) => { const { lens, stroke, ...x } = l; return x; }) } as any;
  test('gleiche Runden: nur lens/stroke kommen dazu, alles andere bleibt', async () => {
    const { addLengths } = await import('../../shared/activity/merge');
    const r: any = addLengths(old, full)!;
    expect(r.laps.map((l: any) => l.lens)).toEqual(full.laps.map((l: any) => l.lens));
    expect(r.laps.map((l: any) => { const { lens, stroke, ...x } = l; return x; })).toEqual(old.laps);
    expect({ ...r, laps: null }).toEqual({ ...old, laps: null });
    expect(mapWatch(PLAN_512, r, {}).ok).toBe(true);
  });
  test('nichts zu ergänzen: schon vorhanden, andere Runden, kein Schwimmen, neue Datei ohne Lage', async () => {
    const { addLengths } = await import('../../shared/activity/merge');
    expect(addLengths(full, full)).toBeNull();
    expect(addLengths(old, { ...full, laps: full.laps.slice(1) })).toBeNull();
    expect(addLengths(old, { ...full, laps: full.laps.map((l: any, i: number) => i === 3 ? { ...l, sec: l.sec + 10 } : l) })).toBeNull();
    expect(addLengths({ ...old, sport: 'run' }, { ...full, sport: 'run' })).toBeNull();
    expect(addLengths(old, old)).toBeNull();
  });
  test('zwei Quellen zusammenführen: Lage je Bahn aus der Datei, Rest nach Vorrang', async () => {
    const { mergeActivities } = await import('../../shared/activity/merge');
    const fromFile = { ...full, id: 'file-swim-1', source: 'file', sources: ['file'] } as any;
    const m: any = mergeActivities(old, fromFile, {});
    expect(m.laps.some((l: any) => Array.isArray(l.lens) && l.lens.length)).toBe(true);
    expect(m.sources.sort()).toEqual(['file', 'healthfit']);
  });
});

// Auftrag 53 (Mutationstest): Grenzen der Zuordnung, die bisher kein Test festhielt
describe('Zuordnung: Pausen, Lage bei Gleichstand, Zusatzstück im Hauptteil (Auftrag 53)', () => {
  const lap = (m: number, sec: number, stroke: string | null, extra: any = {}) => ({ kind: 'work', m, sec, stroke, ...extra });
  const rest = (sec: number, extra: any = {}) => ({ kind: 'rest', m: 0, sec, ...extra });
  const swimAct = (laps: any[]) => ({ id: 'syn-swim', sport: 'swim', source: 'healthfit', laps });
  const plan: any = { sport: 'swim', spec: { sport: 'swim', kind: 'endurance', ctx: { css: 150, breast100: 165, crawl100: 150, pool: 25 },
    steps: [{ part: 'warm', m: 200, zone: 1, mode: 'easy' }, { part: 'main', reps: 4, m: 100, zone: 2, mode: 'crawl', restSec: 20 }, { part: 'cool', m: 100, zone: 1, mode: 'easy' }] } };
  const main4 = [lap(100, 100, 'crawl'), rest(20), lap(100, 100, 'crawl'), rest(20), lap(100, 100, 'crawl'), rest(20), lap(100, 100, 'crawl'), rest(40)];

  test('Pausen-Runden zählen zum Stück davor, Erholungspuls = niedrigster Wert', () => {
    const { pieces } = watchPieces(swimAct([lap(100, 100, 'crawl', { avgHr: 150 }), rest(20, { endHr: 120 }), rest(15, { avgHr: 110 }), lap(100, 100, 'crawl')]), 'swim');
    expect(pieces).toHaveLength(2);
    expect(pieces[0].rest).toBe(35); expect(pieces[0].restHr).toBe(110);
    expect(pieces[1].rest).toBe(0);
  });
  test('Laufen: Minuten-Schritt wird zu Sekunden (15 min = 900 s)', () => {
    const { items } = planItems({ sport: 'run', spec: { sport: 'run', steps: [{ part: 'warm', min: 15, zone: 1 }, { part: 'main', reps: 2, min: 3, zone: 4, restMin: 2 }] } }, { runThrSec: 300 }, 'run');
    expect(items[0]).toMatchObject({ part: 'warm', size: 900, unit: 'sec' });
  });
  test('Einschwimmen in zwei Stücken mit 30 s Pause: zusammengefasst; Lage bei Gleichstand = erstes Stück', () => {
    const r = mapWatch(plan, swimAct([lap(100, 110, 'breast'), rest(30), lap(100, 100, 'crawl'), rest(40), ...main4, lap(100, 110, 'crawl')]), {}, { manual: true });
    if (!r.ok) throw new Error(r.reason);
    expect(r.map.lines.find(l => l.label === 'Einschwimmen')!.ist).toBe('100 + 100 m');
    expect(r.map.sections.find(s => s.part === 'warm')).toMatchObject({ meters: '200', stroke: 'breast' });
  });
  test('Pause über 30 s innerhalb des Einschwimmens: nicht zusammengefasst', () => {
    const r = mapWatch(plan, swimAct([lap(100, 110, 'breast'), rest(31), lap(100, 100, 'crawl'), rest(40), ...main4, lap(100, 110, 'crawl')]), {}, { manual: true });
    if (!r.ok) throw new Error(r.reason);
    expect(r.map.lines.find(l => l.label === 'Einschwimmen')!.ist).not.toMatch(/\+/);
  });
  test('Zusätzliches Stück mitten im Hauptteil steht an seiner Stelle in den Zeilen', () => {
    const mid = [lap(100, 100, 'crawl'), rest(20), lap(100, 100, 'crawl'), rest(40), lap(25, 30, 'crawl'), rest(40), lap(100, 100, 'crawl'), rest(20), lap(100, 100, 'crawl'), rest(40)];
    const r = mapWatch(plan, swimAct([lap(200, 220, 'breast'), rest(40), ...mid, lap(100, 110, 'crawl')]), {}, { manual: true });
    if (!r.ok) throw new Error(r.reason);
    expect(r.map.rows.map(x => x.m)).toEqual([100, 100, 25, 100, 100]);
  });
  test('Laufen ohne Strecke: Abschnitt ohne km, Minuten auf eine Stelle gerundet', () => {
    const run: any = { sport: 'run', spec: { sport: 'run', kind: 'intervals', ctx: { runThrSec: 300, lthrRun: 170 }, steps: [{ part: 'warm', min: 10, zone: 1 }, { part: 'main', reps: 3, min: 3, zone: 4, restMin: 2 }, { part: 'cool', min: 5, zone: 1 }] } };
    const w = (sec: number, kind = 'work') => ({ kind, sec, avgHr: 160 });
    const a = { id: 'syn-run', sport: 'run', source: 'healthfit', laps: [w(596, 'warmup'), w(180), w(120, 'rest'), w(180), w(120, 'rest'), w(180), w(120, 'rest'), w(300, 'cooldown')] };
    const r = mapWatch(run, a, { runThrSec: 300, lthrRun: 170 });
    if (!r.ok) throw new Error(r.reason);
    const warm = r.map.sections.find(s => s.part === 'warm')!;
    expect(warm.min).toBe('9.9'); expect(warm.km).toBeUndefined();
  });
});
