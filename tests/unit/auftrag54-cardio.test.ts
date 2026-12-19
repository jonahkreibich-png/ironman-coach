/* Auftrag 54 (3): Cardiofitness (VO2max) und Cardio-Erholung – eine Stelle für die Werte, Einstufung wie Apple (FRIEND-Tabelle),
   Prognose nur mit Werten bis 4 Wochen, Trend-Karten nur für Nutzer mit solchen Werten. */
import { describe, it, expect } from 'vitest';
import { vo2Bounds, vo2Class, cardioPoints, lastVo2, recoveryText, cardioOrigin } from '../../shared/cardio';
import { watchVo2max } from '../../shared/prognosis';
import { trendCards } from '../../shared/trends';
import { defaultProfile } from '../../shared/profile';
import { textIssues } from '../../shared/texttidy';
import { badText } from '../helpers/anzeige-regeln';

describe('Einstufung', () => {
  it('Grenzen aus der FRIEND-Tabelle (P20/P80 zwischen den Perzentilen)', () => {
    expect(vo2Bounds(25, 'm')).toMatchObject({ p20: 37.4, p50: 48, p80: 57.4 });
    expect(vo2Bounds(45, 'f')).toMatchObject({ p20: 21, p50: 26.7, p80: 34.4 });
    expect(vo2Bounds(85, 'm').band).toBe('ab 70 Jahren');
  });
  it('vier Stufen, nach Alter und Geschlecht', () => {
    expect(vo2Class(30, 25, 'm')!.level).toBe('low');
    expect(vo2Class(45, 25, 'm')!.level).toBe('below');
    expect(vo2Class(50, 25, 'm')!.level).toBe('above');
    expect(vo2Class(58, 25, 'm')!.level).toBe('high');
    expect(vo2Class(42, 49, 'm')!.text).toBe('Über dem Durchschnitt für Männer von 40–49 Jahren.');
    expect(vo2Class(30, 45, 'f')!.text).toBe('Über dem Durchschnitt für Frauen von 40–49 Jahren.');
  });
  it('unter 20 nur Vergleich mit 20- bis 29-Jährigen; ohne Alter oder Geschlecht m/w keine Einstufung', () => {
    const c = vo2Class(55.6, 18, 'm')!;
    expect(c.hint).toBe(true); expect(c.text).toMatch(/^Zum Vergleich: bei Männern von 20–29 Jahren wäre das „Über dem Durchschnitt“/);
    expect(vo2Class(50, null, 'm')).toBeNull(); expect(vo2Class(50, 30, 'd')).toBeNull(); expect(vo2Class(50, 30, null)).toBeNull(); expect(vo2Class(5, 30, 'm')).toBeNull();
  });
  it('Texte: Geschlecht passt, kein Text-Fehler, über alle Alter und Werte', () => {
    for (const sex of ['m', 'f']) for (let age = 14; age <= 90; age += 3) for (let v = 15; v <= 80; v += 5) {
      const t = vo2Class(v, age, sex)!.text;
      expect(t).not.toMatch(sex === 'm' ? /Frauen/ : /Männer/);
      expect(textIssues(t, { sex }), t).toEqual([]); expect(badText(t)).toEqual([]);
    }
    for (const v of [5, 12, 13, 19, 20, 45]) { const r = recoveryText(v); expect(textIssues(r.text)).toEqual([]); }
    expect(recoveryText(12).tone).toBe('warn'); expect(recoveryText(13).tone).toBe('info'); expect(recoveryText(25).tone).toBe('good');
  });
});

const weeks = [{ days: [{ date: '2026-12-11', sessions: [{ id: 's1', sport: 'run' }] }, { date: '2026-12-17', sessions: [{ id: 's2', sport: 'run' }] }] }];
const state = {
  trend: [{ date: '2026-10-13', vo2max: 57, cardioRecovery: 41 }, { date: '2026-12-11', vo2max: 56.4, _src: { vo2max: 'shortcut' } }],
  sessions: { s1: { completed: true, metrics: { vo2max: '56.1', cardioRecovery: '43' } }, s2: { completed: true, metrics: { vo2max: '55,6' } } },
  customWorkouts: { '2026-12-15': [{ id: 'c1', sport: 'run', completed: true, metrics: { vo2max: '55.8' } }], '2026-12-16': [{ id: 'c2', sport: 'run', completed: false, metrics: { vo2max: '70' } }] }
};

describe('eine Stelle für die Werte', () => {
  it('Tageswert vor Einheiten-Wert, fehlende Teile aus der Einheit; Entwürfe zählen nicht', () => {
    const p = cardioPoints(state, weeks, '2026-12-18');
    expect(p.map(x => x.date)).toEqual(['2026-10-13', '2026-12-11', '2026-12-15', '2026-12-17']);
    expect(p[1]).toMatchObject({ vo2max: 56.4, cardioRecovery: 43, from: 'day' });
    expect(p[3]).toMatchObject({ vo2max: 55.6, from: 'session' });
    expect(cardioOrigin(p[1])).toBe('Aus Apple Health (Kurzbefehl)'); expect(cardioOrigin(p[3])).toBe('Bei deinen Einheiten eingetragen');
  });
  it('Prognose: Wert bei einer Einheit zählt, älter als 4 Wochen nicht mehr (13.10. im Dezember)', () => {
    expect(watchVo2max(state, {}, '2026-12-18', weeks)).toMatchObject({ v: 55.6, date: '2026-12-17' });
    expect(watchVo2max({ trend: [{ date: '2026-10-13', vo2max: 57 }] }, {}, '2026-12-18')).toBeNull();
    expect(lastVo2({ trend: [{ date: '2026-10-13', vo2max: 57 }] }, [], '2026-12-18')).toMatchObject({ fresh: false, ageDays: 66 });
    expect(watchVo2max({ trend: [{ date: '2026-11-20', vo2max: 57 }] }, {}, '2026-12-18')).toMatchObject({ v: 57 });
  });
});

describe('Trend-Karten', () => {
  const run = (st: any, prof: any = {}) => trendCards({ today: '2026-12-18', period: '3m', activities: [], trend: st.trend || [], illness: [], profile: { ...defaultProfile(), ...prof } as any, state: st, weeks });
  it('ohne Werte keine Karte (auch keine gesperrte)', () => {
    const c = run({ trend: [], sessions: {}, customWorkouts: {} });
    expect(c.some(x => x.id === 'cardiofit' || x.id === 'cardiorec')).toBe(false);
  });
  it('mit Werten: Cardiofitness mit Einstufung und Bereich, Cardio-Erholung mit Normalbereich', () => {
    const c = run(state, { birthYear: 1990, sex: 'm' });
    const f = c.find(x => x.id === 'cardiofit')!, r = c.find(x => x.id === 'cardiorec')!;
    expect(f.value).toBe('55,6'); expect(f.text).toMatch(/für Männer von 30–39 Jahren/); expect(f.chart!.band).toMatchObject({ lo: 42.4 });
    expect(r.value).toBe('43'); expect(r.chart!.band).toMatchObject({ lo: 13 });
    for (const x of [f, r]) { expect(textIssues(x.text, { title: x.title, sex: 'm' })).toEqual([]); expect(badText(x.text + '\n' + (x.originMore || ''))).toEqual([]); }
  });
  it('alter Wert: Karte zeigt ihn mit Datum und sagt, dass er für die Prognose zu alt ist', () => {
    const c = run({ trend: [{ date: '2026-10-13', vo2max: 57 }], sessions: {}, customWorkouts: {} }, { birthYear: 2008, sex: 'm' });
    const f = c.find(x => x.id === 'cardiofit')!;
    expect(f.text).toMatch(/Letzter Wert vom 13\.10\. – für die Prognose zu alt\./); expect(f.tone).toBe('info');
  });
});
