/* Auftrag 54 (4): neue Trend-Karten nur mit Daten (Prognose-Verlauf je Ziel, Plan geschafft, Schwellen und Testwerte, Atemfrequenz nachts),
   Wichtigstes zuerst (Gruppe „Ziel und Plan“), Bereiche als Fläche, Texte durch die Text-Prüfer. */
import { describe, it, expect } from 'vitest';
import { trendCards, GROUPS, type TrendInput } from '../../shared/trends';
import { defaultProfile } from '../../shared/profile';
import { thresholdHistory } from '../../shared/fields';
import { textIssues } from '../../shared/texttidy';
import { badText } from '../helpers/anzeige-regeln';
import { jargonIssues } from '../../shared/plainwords';

const TODAY = '2026-12-18';
const add = (d: string, n: number) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
function input(o: Partial<TrendInput> = {}): TrendInput {
  return { today: TODAY, period: '3m', activities: [], trend: [], illness: [], profile: { ...defaultProfile(), birthYear: 1990, sex: 'm' } as any, state: { sessions: {}, customWorkouts: {} }, weeks: [], ...o };
}
// 8 Wochen Plan: Mo Laufen, Mi Rad, Fr Schwimmen; Laufen immer erledigt, Rad jede zweite Woche, Schwimmen nie
function plan() {
  const weeks: any[] = []; const sessions: any = {};
  for (let w = 0; w < 8; w++) {
    const mon = add('2026-10-26', w * 7); const days: any[] = [];
    for (const [i, sport] of [[0, 'run'], [2, 'bike'], [4, 'swim']] as [number, string][]) {
      const id = `w${w}-${sport}`; days.push({ date: add(mon, i), sessions: [{ id, sport, title: sport }] });
      if (sport === 'run' || (sport === 'bike' && w % 2 === 0)) sessions[id] = { completed: true };
    }
    weeks.push({ days });
  }
  return { weeks, sessions };
}

describe('Gruppen und Reihenfolge', () => {
  it('„Ziel und Plan“ steht vorn', () => { expect(GROUPS[0]).toBe('goal'); });
});

describe('Plan geschafft', () => {
  it('Anteil je Woche und Sportart, ausgefallene zählen nicht, Bereich „gut“ als Fläche', () => {
    const { weeks, sessions } = plan();
    weeks[7].days[2].sessions[0].cancelled = true; // letzte Woche Schwimmen fällt aus (zählt nicht als geplant)
    const c = trendCards(input({ weeks, state: { sessions, customWorkouts: {} } })).find(x => x.id === 'adherence')!;
    expect(c.group).toBe('goal');
    // letzte 4 Wochen (ab Montag vor 27 Tagen): Laufen 4/4, Rad 2/4, Schwimmen 0/3 → 6 von 11
    expect(c.value).toBe(String(Math.round(6 / 11 * 100)));
    expect(c.rows!.find(r => r.label === 'Laufen')!.value).toBe('4 von 4 (100 %)');
    expect(c.rows!.find(r => r.label === 'Schwimmen')!.value).toBe('0 von 3 (0 %)');
    expect(c.chart!.band).toMatchObject({ lo: 80, hi: 100 }); expect(c.chart!.min).toBe(0); expect(c.chart!.max).toBe(100);
  });
  it('ohne Plan gesperrt, ohne Erledigtes freundlich', () => {
    expect(trendCards(input()).find(x => x.id === 'adherence')!.locked).toBeTruthy();
    const { weeks } = plan();
    const c = trendCards(input({ weeks, state: { sessions: {}, customWorkouts: {} } })).find(x => x.id === 'adherence')!;
    expect(c.value).toBe('0'); expect(c.tone).toBe('info'); expect(c.text).toMatch(/keine geplante Einheit abgehakt/);
  });
});

describe('Schwellen und Testwerte', () => {
  const profile = { ...defaultProfile(), birthYear: 1990, sex: 'm', thresholds: { thresholdPaceRunSec: 250, ftp: 240 },
    testLog: [{ id: 't1', date: '2026-10-20', sport: 'run', before: { thresholds: { thresholdPaceRunSec: 265 }, skills: {} }, changes: [] },
      { id: 't2', date: '2026-12-01', sport: 'run', before: { thresholds: { thresholdPaceRunSec: 258 }, skills: {} }, changes: [] },
      { id: 't3', date: '2026-11-10', sport: 'bike', before: { thresholds: { ftp: 230 }, skills: {} }, changes: [], undone: true }] } as any;
  it('Verlauf aus dem Test-Protokoll, zurückgenommene Tests zählen nicht', () => {
    const h = thresholdHistory(profile);
    expect(h.map(x => x.key)).toEqual(['thresholdPaceRunSec']);
    expect(h[0].pts).toEqual([{ date: '2026-10-20', v: 258 }, { date: '2026-12-01', v: 250 }]); expect(h[0].prev).toBe(265);
  });
  it('Karte mit Zeile je Wert, schneller markiert, Verlauf mit umgedrehter Achse', () => {
    const c = trendCards(input({ profile })).find(x => x.id === 'tests')!;
    expect(c.value).toBe('2'); expect(c.rows![0]).toMatchObject({ label: 'Schwellen-Pace', value: '4:10/km (vorher 4:18/km)', badge: 'neu' });
    expect(c.chart!.invert).toBe(true); expect(c.chart!.fmt).toBe('pace');
  });
  it('ohne Tests keine Karte', () => { expect(trendCards(input()).some(x => x.id === 'tests')).toBe(false); });
});

describe('Atemfrequenz nachts', () => {
  const trend = (bump: number) => Array.from({ length: 70 }, (_, i) => ({ date: add(TODAY, -69 + i), breathingRate: 14 + (i % 3) * 0.2 + (i >= 63 ? bump : 0) }));
  it('höher als die Basis → Hinweis auf Infekt; normal → ruhig; Basis als Fläche', () => {
    const hi = trendCards(input({ trend: trend(1.5) })).find(x => x.id === 'breath')!;
    expect(hi.tone).toBe('warn'); expect(hi.text).toMatch(/Infekt/); expect(hi.chart!.band!.label).toBe('deine Basis');
    expect(trendCards(input({ trend: trend(0) })).find(x => x.id === 'breath')!.tone).toBe('good');
  });
  it('ohne Messwerte keine Karte', () => { expect(trendCards(input()).some(x => x.id === 'breath')).toBe(false); });
});

describe('Prognose-Verlauf je Ziel', () => {
  const goals = [{ id: 'g1', type: 'run-half', name: 'Halbmarathon Berlin', date: '2027-04-05', targetTimeSec: 6000 }, { id: 'old', type: 'run-10k', name: 'Alt', date: '2026-10-01' }, { id: 'fit', type: 'fitness', name: 'Fit', date: '2027-06-01' }];
  const progAt = (g: any, d: string) => ({ low: 6300, high: 6700, best: 6600 - Math.round((Date.parse(d) - Date.parse('2026-09-19')) / 864e5) * 2 });
  it('nur künftige Ziele mit Zeit, Verlauf mit Wunschzeit-Linie, schneller = gut', () => {
    const cs = trendCards(input({ goals, progAt })).filter(x => x.id.startsWith('prog-'));
    expect(cs.map(c => c.id)).toEqual(['prog-g1']);
    const c = cs[0];
    expect(c.title).toBe('Prognose Halbmarathon Berlin'); expect(c.tone).toBe('good'); expect(c.text).toMatch(/schneller geworden/);
    expect(c.chart!.invert).toBe(true); expect(c.chart!.fmt).toBe('time'); expect(c.chart!.lines![0]).toMatchObject({ v: 6000, label: 'Wunschzeit' });
    expect(c.chart!.pts.length).toBeGreaterThanOrEqual(5); expect(c.chart!.pts.length).toBeLessThanOrEqual(14);
  });
  it('ohne Prognose-Rechnung keine Karte', () => { expect(trendCards(input({ goals })).some(x => x.id.startsWith('prog-'))).toBe(false); });
});

describe('Text-Prüfer über alle neuen Karten', () => {
  it('keine Text-Fehler, keine Fachwörter ohne Erklärung, Titel höchstens 40 Zeichen', () => {
    const { weeks, sessions } = plan();
    const profile = { ...defaultProfile(), birthYear: 1990, sex: 'm', thresholds: { thresholdPaceRunSec: 250 }, testLog: [{ id: 't1', date: '2026-11-20', sport: 'run', before: { thresholds: { thresholdPaceRunSec: 265 }, skills: {} }, changes: [] }] } as any;
    const trend = Array.from({ length: 70 }, (_, i) => ({ date: add(TODAY, -69 + i), breathingRate: 14, vo2max: i % 10 === 0 ? 50 : null, cardioRecovery: i % 10 === 0 ? 30 : null }));
    const cards = trendCards(input({ weeks, state: { sessions, customWorkouts: {}, trend }, trend, profile, goals: [{ id: 'g', type: 'run-10k', name: 'Stadtlauf', date: '2027-03-01' }], progAt: () => ({ low: 2500, high: 2700, best: 2600 }) }))
      .filter(c => ['adherence', 'tests', 'breath', 'cardiofit', 'cardiorec', 'loadratio', 'load'].includes(c.id) || c.id.startsWith('prog-'));
    expect(cards.length).toBeGreaterThanOrEqual(6);
    for (const c of cards.filter(x => !x.locked)) {
      expect(c.title.length, c.title).toBeLessThanOrEqual(40);
      expect(textIssues(c.text, { title: c.title, sex: 'm' }), c.id).toEqual([]);
      expect(badText([c.title, c.text, c.delta || '', c.origin || '', c.originMore || '', ...(c.rows || []).map(r => r.label + ' ' + r.value)].join('\n')), c.id).toEqual([]);
      expect(jargonIssues(c.text), c.id).toEqual([]);
    }
  });
});

// Auftrag 54 (6): Verständlichkeits-Prüfer erweitert – Kennzahlen ohne Bedeutung und Abkürzungen
describe('Auftrag 54 (6): Prüfer für unklare Kennzahlen', () => {
  it('erkennt „Belastung 0,74“, „Belastungs-Verhältnis“ und „14 Pkt.“, nicht aber die neuen Texte', () => {
    expect(jargonIssues('Belastung 0,74 – alles gut').length).toBe(1);
    expect(jargonIssues('In den letzten 7 Tagen 26 % weniger (Belastungs-Verhältnis 0,74, gut sind 0,8–1,3).').length).toBeGreaterThan(0);
    expect(jargonIssues('Kraul am Stück 14 Pkt.').length).toBe(1);
    expect(jargonIssues('Fitness 29 von 95').length).toBe(0);
    expect(jargonIssues('In den letzten 7 Tagen 26 % weniger als gewohnt (gut sind 20 % weniger bis 30 % mehr).').length).toBe(0);
  });
});
