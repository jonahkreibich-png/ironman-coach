/* Auftrag 51, Test-Prüfer (Mutationstests, Fehlerart M1): Grenzwerte, die die Mutationstests als ungeprüft gefunden haben.
   Je Regel genau der Wert auf der Grenze und knapp daneben – damit ein vertauschtes < / <=, + / - oder && / || auffällt. */
import { describe, it, expect } from 'vitest';
import { readTimeInput, checkField, crossCheck, parseNum } from '../../shared/validate';
import { tripleRead, tripleConflict, tripleSet, IV_T, SEC_T } from '../../shared/triple';
import { swimRaceAdd, wetsuitF } from '../../shared/prognosis';
import { repIst } from '../../shared/ablauf';

describe('Felder (validate.ts): Grenzen', () => {
  it('leer ist leer, nicht ungültig', () => {
    expect(parseNum('')).toBeNull(); expect(parseNum(null)).toBeNull(); expect(parseNum(' 7,5 ')).toBe(7.5);
    expect(Number.isNaN(parseNum('7a') as number)).toBe(true);
  });
  it('Zeit genau auf der Grenze gilt, eine Sekunde daneben nicht', () => {
    expect(readTimeInput('530', 'pace', [300, 330])).toEqual({ sec: 330 });
    expect(readTimeInput('530', 'pace', [330, 400])).toEqual({ sec: 330 });
    expect(readTimeInput('531', 'pace', [300, 330]).out).toBe(true);
    expect(readTimeInput('529', 'pace', [330, 400]).out).toBe(true);
  });
  it('Sekunden bis 59, 60 ist keine Uhrzeit', () => {
    expect(readTimeInput('5:59', 'pace').sec).toBe(359);
    expect(readTimeInput('5:60', 'pace').sec).toBeNull();
  });
  it('Dauer „a:bb“: unter 10 Stunden:Minuten, ab 10 Minuten:Sekunden', () => {
    expect(readTimeInput('9:30', 'min').sec).toBe(9 * 3600 + 30 * 60);
    expect(readTimeInput('10:30', 'min').sec).toBe(10 * 60 + 30);
  });
  it('Dauer: 1 Minute ist die kleinste erlaubte', () => {
    expect(checkField('run', 'min', '1').ok).toBe(true);
    expect(checkField('run', 'min', '0').ok).toBe(false);
  });
  it('Laufen: genau 25 km/h ist noch möglich, darüber Rückfrage mit Vorschlag', () => {
    expect(crossCheck('run', { km: '5', min: '12' })).toEqual([]);
    const d = crossCheck('run', { km: '50', min: '12' }); // 250 km/h → 5 km wären genau 25 km/h
    expect(d[0].key).toBe('speed'); expect(d[0].fix).toMatchObject({ key: 'km', value: '5' });
    const e = crossCheck('run', { km: '5', min: '1.2' }); // 0,5 km ist die kleinste vorgeschlagene Strecke
    expect(e[0].fix).toMatchObject({ key: 'km', value: '0.5' });
    const g = crossCheck('run', { km: '4', min: '1' }); // 0,4 km zu kurz → Dauer × 60 vorschlagen
    expect(g[0].fix).toMatchObject({ key: 'min', value: '60' });
  });
  it('Distanz fast null erst ab 60 min und unter 0,2 km', () => {
    expect(crossCheck('run', { km: '0.19', min: '60' }).map(x => x.key)).toContain('dist0');
    expect(crossCheck('run', { km: '0.2', min: '60' }).map(x => x.key)).not.toContain('dist0');
    expect(crossCheck('run', { km: '0.1', min: '59' }).map(x => x.key)).not.toContain('dist0');
  });
  it('langsamer als Gehen nur beim Laufen, ab 20 min und unter 2,5 km/h', () => {
    expect(crossCheck('run', { km: '0.9', min: '24' }).map(x => x.key)).toContain('slow');
    expect(crossCheck('run', { km: '1', min: '24' }).map(x => x.key)).not.toContain('slow'); // genau 2,5 km/h
    expect(crossCheck('run', { km: '0.5', min: '20' }).map(x => x.key)).toContain('slow');
    expect(crossCheck('run', { km: '0.5', min: '19' }).map(x => x.key)).not.toContain('slow');
    expect(crossCheck('bike', { km: '0.9', min: '24' }).map(x => x.key)).not.toContain('slow');
  });
  it('Schwimmen: 2 m/s ist die Grenze, Vorschlag ab 100 m', () => {
    expect(crossCheck('swim', { meters: '1200', min: '10' })).toEqual([]);
    expect(crossCheck('swim', { meters: '1201', min: '10' })[0].key).toBe('speed');
    expect(crossCheck('swim', { meters: '1200', min: '1' })[0].fix).toMatchObject({ key: 'meters', value: '120' });
    expect(crossCheck('swim', { meters: '100', min: '0.1' })[0].fix).toMatchObject({ key: 'meters', value: '10' });
    expect(crossCheck('swim', { meters: '1000' })).toEqual([]); // ohne Dauer keine Rückfrage
  });
});

describe('Zwei von drei (triple.ts): Grenzen', () => {
  it('null und leer zählen nicht, Kommazahlen schon', () => {
    expect(tripleRead({ km: '0', min: '', pace: '' }, SEC_T.run).d).toBeNull();
    expect(tripleRead({ km: '0,5', min: '', pace: '' }, SEC_T.run).d).toBe(500);
    expect(tripleRead({ km: '-1', min: '', pace: '' }, SEC_T.run).d).toBeNull();
    expect(tripleRead({ km: '', min: '30', pace: '' }, SEC_T.run).t).toBe(1800);
  });
  it('Widerspruch erst über 4 % und über 3 s', () => {
    const run = IV_T.run; // 1000 m in 5:00/km = 300 s
    expect(tripleConflict({ m: 1000, sec: 300, pace: '5:00' }, run)).toBeNull();
    expect(tripleConflict({ m: 1000, sec: 312, pace: '5:00' }, run)).toBeNull(); // genau 4 %
    expect(tripleConflict({ m: 1000, sec: 313, pace: '5:00' }, run)).toMatchObject({ sec: 313, expected: 300, longer: true });
    expect(tripleConflict({ m: 1000, sec: 280, pace: '5:00' }, run)).toMatchObject({ longer: false });
    expect(tripleConflict({ m: 100, sec: 33, pace: '5:00' }, run)).toBeNull(); // 3 s Unterschied
    expect(tripleConflict({ m: 100, sec: 34, pace: '5:00' }, run)).toMatchObject({ expected: 30 });
  });
  it('Schwimmen: Strecke wird auf die Bahnlänge gerundet, mindestens eine Bahn', () => {
    const sw = IV_T.swim;
    expect(tripleSet({ sec: 60, pace100: '2:00', by: { sec: 'u', pace100: 'u' } }, sw, 'pace100', 25).m).toBe(50);
    expect(tripleSet({ sec: 15, pace100: '2:00', by: { sec: 'u', pace100: 'u' } }, sw, 'pace100', 25).m).toBe(25); // 12,5 m → eine Bahn
    expect(tripleSet({ sec: 11, pace100: '2:00', by: { sec: 'u', pace100: 'u' } }, sw, 'pace100', 25).m).toBeUndefined(); // 9 m: unplausibel, nichts rechnen
  });
});

describe('Prognose: Zuschläge an den Grenzen', () => {
  it('Schwimm-Zuschlag je Strecke', () => {
    expect([0.75, 0.76, 1.5, 1.51, 2, 2.01].map(swimRaceAdd)).toEqual([3, 5, 5, 7, 7, 10]);
  });
  it('Neopren: schnelle Schwimmer unter 1:50/100 m profitieren weniger', () => {
    expect(wetsuitF(109)).toBe(0.96); expect(wetsuitF(110)).toBe(0.94); expect(wetsuitF(null)).toBe(0.94); expect(wetsuitF(0)).toBe(0.94);
  });
});

describe('Ablauf (ablauf.ts): Ist einer Wiederholung', () => {
  it('Strecke nur, wenn anders als geplant; Pace aus Strecke und Zeit', () => {
    expect(repIst({ m: 100, sec: 100 } as any, { m: 100 } as any, 'swim')).toBe('1:40 · 1:40/100 m');
    expect(repIst({ m: 50, sec: 50 } as any, { m: 100 } as any, 'swim')).toBe('50 m · 0:50 · 1:40/100 m');
    expect(repIst({ m: '100', sec: 90 } as any, null, 'swim')).toBe('100 m · 1:30 · 1:30/100 m');
    expect(repIst({ sec: 90 } as any, { m: 100 } as any, 'swim')).toBe('1:30 · 1:30/100 m');
  });
  it('Laufen nach Strecke: „600 m in 3:06 min“ nur mit dist', () => {
    expect(repIst({ m: 600, sec: 186 } as any, null, 'run', true)).toBe('600 m in 3:06 min · 5:10/km');
    expect(repIst({ sec: 186 } as any, null, 'run')).toBe('3:06 min');
  });
});
