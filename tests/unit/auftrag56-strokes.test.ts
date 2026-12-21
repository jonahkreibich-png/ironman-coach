/* Auftrag 56 (5): Schwimmen je Lage. Uhr-Bahnen → Werte je Lage, alte Einheiten ohne Datenverlust, Grenzen je Lage,
   Pace je Lage für Trends/Coach/Schwellen. */
import { describe, test, expect } from 'vitest';
import { STROKES, STROKE_PARTS, STROKE_KEYS, strokeKey, strokeOfKey, strokeLimit, strokesPresent, crawlIsTotal, strokeStatsOf, strokeMetrics, strokePaces, strokeFacts } from '../../shared/strokes';
import { checkField, sessionInputSpec } from '../../shared/validate';
import { SPORT_FIELDS } from '../../shared/fields';
import { swimStats } from '../../shared/activity/analyze';
import { metricsFromActivity } from '../../shared/activity/merge';
import { strokeSeries } from '../../shared/trends';
import { textIssues } from '../../shared/texttidy';

const L = (stroke: string, sec: number, strokes: number | null, start = 0) => ({ active: true, start, sec, strokes, stroke });

describe('Schlüssel und Grenzen je Lage', () => {
  test('bestehende Felder bleiben die Kraul-Felder, Brust-Pace bleibt paceBreast', () => {
    expect(strokeKey('crawl', 'P100')).toBe('pace100');
    expect(strokeKey('crawl', 'Spl')).toBe('spl');
    expect(strokeKey('crawl', 'Dps')).toBe('dps');
    expect(strokeKey('crawl', 'Rate')).toBe('rate');
    expect(strokeKey('crawl', 'Swolf')).toBe('swolf');
    expect(strokeKey('breast', 'P100')).toBe('paceBreast');
    expect(strokeKey('back', 'Spl')).toBe('backSpl');
    expect(new Set(STROKE_KEYS).size).toBe(STROKES.length * STROKE_PARTS.length);
    for (const k of STROKE_KEYS) expect(strokeOfKey(k)).toBeTruthy();
  });
  test('jedes Lagen-Feld ist ein Eingabefeld beim Schwimmen mit Grenze, Einheit und Beschriftung', () => {
    const swim = (SPORT_FIELDS as any).swim.map((f: any) => f.key);
    for (const k of STROKE_KEYS) {
      expect(swim, k).toContain(k);
      const o = strokeOfKey(k)!;
      if (o.part === 'P100') continue; // Pace läuft über das Zeitformat
      const sp = sessionInputSpec('swim', k); expect(sp, k).toBeTruthy();
      expect(sp!.label).not.toBe('Wert');
      // bestehende Felder behalten ihre bisherigen Grenzen (gespeicherte Werte bleiben gültig), neue haben die Grenzen je Lage
      if (k === `${o.stroke}${o.part}`) expect([sp!.min, sp!.max], k).toEqual(strokeLimit(k));
    }
  });
  test('Grenzen je Lage: plausible Werte gehen, unmögliche werden mit Meldung abgelehnt', () => {
    expect(checkField('swim', 'paceBreast', '3:05').ok).toBe(true);
    expect(checkField('swim', 'backP100', '2:20').value).toBe('2:20');
    expect(checkField('swim', 'flyP100', '0:30').ok).toBe(false);
    expect(checkField('swim', 'flyP100', '0:30').msg).toMatch(/Delfin/);
    expect(checkField('swim', 'breastRate', '35').ok).toBe(true);
    expect(checkField('swim', 'breastRate', '400').ok).toBe(false);
    expect(checkField('swim', 'backSpl', '18').ok).toBe(true);
    expect(checkField('swim', 'backSpl', '0').ok).toBe(false);
    expect(checkField('swim', 'imM', '400').value).toBe('400');
    expect(checkField('swim', 'imM', '1.500 m').value).toBe('1500');
    expect(checkField('swim', 'breastHr', '300').ok).toBe(false);
    expect(checkField('swim', 'backDps', '1,6').value).toBe('1.6');
  });
});

describe('Alte Einheiten: nichts geht verloren', () => {
  test('Einheit ohne Lagen-Angabe zeigt nur Kraul als „gesamt“', () => {
    const m = { pace100: '2:10', spl: '19', dps: '1.3' };
    expect(strokesPresent(m)).toEqual(['crawl']);
    expect(crawlIsTotal(m)).toBe(true);
    expect(strokesPresent({})).toEqual(['crawl']);
  });
  test('Kraul-Anteil unter 100 % zeigt auch Brust; Brust-Pace allein zeigt Brust', () => {
    expect(strokesPresent({ pace100: '2:10', crawlShare: '60' })).toEqual(['crawl', 'breast']);
    expect(strokesPresent({ paceBreast: '2:40' })).toEqual(['breast']);
    expect(crawlIsTotal({ paceBreast: '2:40', pace100: '2:10' })).toBe(false);
  });
  test('Gesamt-Pace einer alten gemischten Einheit zählt nicht als Kraul-Pace', () => {
    expect(strokePaces({ pace100: '2:30', crawlShare: '50', paceBreast: '2:50' })).toEqual({ breast: 170 });
    expect(strokePaces({ pace100: '2:30', crawlShare: '50', crawlM: '500', paceBreast: '2:50' })).toEqual({ crawl: 150, breast: 170 });
    expect(strokePaces({ pace100: '2:10' })).toEqual({ crawl: 130 });
  });
});

describe('Uhr füllt die Blöcke', () => {
  const lens = [
    ...Array.from({ length: 8 }, (_, i) => L('freestyle', 30, 15, i * 32)),
    ...Array.from({ length: 4 }, (_, i) => L('breaststroke', 40, 10, 300 + i * 42)),
    ...Array.from({ length: 4 }, (_, i) => L('backstroke', 36, 16, 500 + i * 38)),
    L('butterfly', 25, 12, 700) // nur 1 Bahn: zu wenig für eigene Werte
  ];
  test('Werte je Lage aus den Bahnen (mindestens 4 Bahnen)', () => {
    const s = strokeStatsOf(lens, 25);
    expect(Object.keys(s).sort()).toEqual(['back', 'breast', 'crawl']);
    expect(s.crawl).toMatchObject({ meters: 200, pace100: 120, spl: 15, dps: 1.67, rate: 30, swolf: 45 });
    expect(s.breast).toMatchObject({ meters: 100, pace100: 160, spl: 10, dps: 2.5, rate: 15, swolf: 50 });
    expect(s.back!.pace100).toBe(144);
    expect(strokeStatsOf(lens, null)).toEqual({});
  });
  test('Felder: Kraul-Meter und -Puls nur bei mehreren Lagen, Werte im Eingabeformat', () => {
    const m = strokeMetrics(strokeStatsOf(lens, 25));
    expect(m).toMatchObject({ crawlM: '200', pace100: '2:00', spl: '15', paceBreast: '2:40', breastM: '100', backP100: '2:24', backM: '100' });
    for (const [k, v] of Object.entries(m)) expect(checkField('swim', k, v).ok, `${k}=${v}`).toBe(true);
    const only = strokeMetrics(strokeStatsOf(lens.slice(0, 8), 25));
    expect(only.crawlM).toBeUndefined(); expect(only.crawlHr).toBeUndefined(); expect(only.pace100).toBe('2:00');
  });
  test('Puls je Lage aus der Runde, in der die Bahnen liegen', () => {
    const raw: any = { poolLengthM: 25, totals: {}, records: [], lengths: lens, laps: [{ start: 0, sec: 290, avgHr: 140 }, { start: 290, sec: 200, avgHr: 130 }, { start: 490, sec: 300, avgHr: 150 }] };
    const s = swimStats(raw);
    expect(s.strokes!.crawl!.hr).toBe(140); expect(s.strokes!.breast!.hr).toBe(130); expect(s.strokes!.back!.hr).toBe(150);
  });
  test('Uhr-Import schreibt die Lagen in die Einheit', () => {
    const raw: any = { poolLengthM: 25, totals: {}, records: [], lengths: lens, laps: [] };
    const sw = swimStats(raw);
    const m = metricsFromActivity({ id: 'x', sport: 'swim', date: '2026-12-01', km: 0.425, swim: sw } as any);
    expect(m.backP100).toBe('2:24'); expect(m.paceBreast).toBe('2:40'); expect(m.crawlM).toBe('200'); expect(m.pace100).toBe('2:00');
  });
});

describe('Coach und Trends nutzen die Lagen', () => {
  test('Coach bekommt Werte je Lage nur bei mehreren Lagen', () => {
    const f = strokeFacts({ crawlM: '400', pace100: '2:00', spl: '16', paceBreast: '2:40', breastM: '200', breastSpl: '9' });
    expect(f).toEqual({ Kraul: { pace100: '2:00', meters: 400, zuegeProBahn: 16 }, Brust: { pace100: '2:40', meters: 200, zuegeProBahn: 9 } });
    expect(strokeFacts({ pace100: '2:00', spl: '16' })).toBeNull();
  });
  test('Trend: eine Linie je Lage, jede Einheit einmal, Eingetragenes vor Uhr', () => {
    const wk = [{ days: [1, 2, 3].map(i => ({ date: `2026-12-0${i}`, sessions: [{ id: 's' + i, sport: 'swim', title: 'Schwimmen' }] })) }];
    const sessions: any = { s1: { completed: true, metrics: { crawlM: '400', pace100: '2:00', paceBreast: '2:40' } }, s2: { completed: true, metrics: { crawlM: '400', pace100: '1:58', paceBreast: '2:38' } }, s3: { completed: true, activityId: 'a3', metrics: { paceBreast: '2:36' } } };
    const acts: any[] = [{ id: 'a3', sport: 'swim', date: '2026-12-03', swim: { strokes: { crawl: { pace100: 117 }, breast: { pace100: 150 } } } }];
    const s = strokeSeries({ today: '2026-12-05', period: '4w', activities: acts, trend: [], illness: [], profile: {} as any, state: { sessions }, weeks: wk }, '2026-11-01');
    expect(s!.series.map(x => x.name)).toEqual(['Kraul', 'Brust']);
    expect(s!.pts).toEqual([{ date: '2026-12-01', crawl: 120, breast: 160 }, { date: '2026-12-02', crawl: 118, breast: 158 }, { date: '2026-12-03', crawl: 117, breast: 156 }]);
    expect(strokeSeries({ today: '2026-12-05', period: '4w', activities: [], trend: [], illness: [], profile: {} as any, state: { sessions: { s1: sessions.s1 } }, weeks: wk }, '2026-11-01')).toBeNull();
  });
  test('Beschriftungen der Lagen-Blöcke bestehen den Text-Prüfer', () => {
    for (const [, n] of STROKES) for (const p of STROKE_PARTS) expect(textIssues(`${n}: ${p.label}`), `${n} ${p.label}`).toEqual([]);
  });
});

/* Auftrag 56 (Fehlerart F3): Nach „+ Brust“ sprang der Fokus erst 50 ms später ins neue Feld – tippte man da schon in einem anderen Feld,
   brach die Eingabe ab („215“ wurde „2:00“). Prüfer für die ganze Art: verzögertes focus() nur über focusField (web/src/views/fieldsui.ts),
   das nie aus einem Feld herausholt, in dem man schon tippt. */
describe('Auftrag 56 – kein verzögerter Fokus außer focusField (F3)', () => {
  test('im App-Code kein setTimeout/requestAnimationFrame mit focus() außerhalb von focusField', async () => {
    const fs = await import('node:fs'); const path = await import('node:path');
    const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(path.join(dir, e.name)) : /\.ts$/.test(e.name) ? [path.join(dir, e.name)] : []);
    const hits: string[] = [];
    for (const f of files('web/src')) fs.readFileSync(f, 'utf8').split('\n').forEach((l, i) => {
      if (/(setTimeout|requestAnimationFrame)\(/.test(l) && /\.focus\(/.test(l) && !/function focusField|if \(!go\(\)\) setTimeout/.test(l)) hits.push(`${f}:${i + 1}`);
    });
    expect(hits).toEqual([]);
    // Gegenprobe: die alte Zeile wäre gefunden worden
    const old = 'setTimeout(() => { const b = document.querySelector(sel) as HTMLInputElement | null; if (b) { b.scrollIntoView({ block: \'center\' }); b.focus(); } }, 50); });';
    expect(/(setTimeout|requestAnimationFrame)\(/.test(old) && /\.focus\(/.test(old)).toBe(true);
  });
});
