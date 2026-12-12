/* Auftrag 51, Schritt 4: Watt-Messung je Radart (genau / ungenau / keine) – eine Einstellung statt powerMeter + trainerType.
   Prüft: alte Angaben (Migration ohne Datenänderung), Umstellen ab heute bzw. auch rückwirkend, Gerät aus der FIT-Datei,
   Wirkung auf Plan (Watt-Zonen), Bewertung, Scores, FTP und den Fragebogen. */
import { describe, test, expect } from 'vitest';
import { defaultProfile, type Profile } from '../../shared/profile';
import { legacyWattMode, wattSetting, setWattMode, wattsTrusted, wattsShown, hasWattMeter, isSmartTrainer } from '../../shared/bikespeed';
import { powerDeviceOf } from '../../shared/activity/fit';
import { paceCtx } from '../../shared/plangen';
import { ivThresholds } from '../../shared/intervals';
import { profileFromAnswers, BLOCKS } from '../../shared/onboarding';
import { powerOkOf, powerShownOf } from '../../shared/coach/review';

const TODAY = '2026-12-12';
const prof = (o: Partial<Profile> = {}): Profile => ({ ...defaultProfile(), sports: ['run', 'bike', 'swim'], bikes: ['road', 'trainer'], thresholds: { ...defaultProfile().thresholds, ftp: 250, lthrBike: 160 }, ...o } as Profile);
const ride = (o: any = {}) => ({ indoor: false, bikeType: 'road', name: 'Rennrad locker', date: '2026-12-01', powerDevice: null, ...o });

describe('alte Angaben (ohne Einstellung): unverändert wie bisher', () => {
  test.each([
    [{ powerMeter: true, trainerType: null }, 'road', 'exact'],
    [{ powerMeter: false, trainerType: null }, 'road', 'rough'],
    [{ powerMeter: false, trainerType: 'smart' }, 'indoor', 'exact'],
    [{ powerMeter: true, trainerType: 'basic' }, 'indoor', 'rough'],
    [{ powerMeter: true, trainerType: null }, 'indoor', 'exact'],
    [{ powerMeter: false, trainerType: null }, 'indoor', 'rough'],
    [{ powerMeter: true, trainerType: 'basic' }, 'gravel', 'exact'],
  ] as const)('%j %s → %s', (o, kind, mode) => {
    expect(legacyWattMode(o as any, kind)).toBe(mode);
    expect(wattSetting(prof(o as any), kind)).toEqual({ mode, chosen: false });
  });
  test('Nutzer ohne Wattmesser (wie Nutzer 1) bleibt ungenau, bis er umstellt', () => {
    const p = prof({ powerMeter: false, trainerType: null });
    expect(wattSetting(p, 'road', '2025-01-01').mode).toBe('rough');
    expect(wattsTrusted(ride(), p)).toBe(false);
    expect(hasWattMeter(p)).toBe(false);
  });
});

describe('Gerät in der FIT-Datei', () => {
  const msg = (type: number | null, src?: number) => ({ global: 23, f: { 1: type, ...(src != null ? { 25: src } : {}) } });
  test.each([
    [[msg(11)], 'meter'], [[msg(11, 1)], 'meter'], [[msg(17, 1)], 'trainer'], [[msg(2, 2)], 'meter'], [[msg(7, 3)], 'trainer'],
    [[msg(11, 5)], null], [[msg(17, 4)], null], [[msg(null, 1)], null], [[msg(120, 1)], null], [[{ global: 20, f: { 1: 11 } }], null],
    [[msg(11, 1), msg(17, 1)], 'trainer'], [[], null],
  ] as const)('%j → %s', (msgs, out) => expect(powerDeviceOf(msgs as any)).toBe(out));
  test('alte Angaben „ungenau“ + Wattmesser in der Datei: gemessen', () => {
    const p = prof({ powerMeter: false });
    expect(wattsTrusted(ride({ powerDevice: 'meter' }), p)).toBe(true);
    expect(wattsTrusted(ride({ powerDevice: null }), p)).toBe(false);
  });
  test('selbst gewählt „ungenau“: auch mit Gerät in der Datei ungenau', () => {
    const p = prof({ powerMeter: true }); setWattMode(p, 'road', 'rough', '2026-11-01');
    expect(wattsTrusted(ride({ powerDevice: 'meter' }), p)).toBe(false);
  });
  test('„keine“: nie gemessen und nicht gezeigt', () => {
    const p = prof({ powerMeter: true }); setWattMode(p, 'road', 'none', '2026-11-01');
    expect(wattsTrusted(ride({ powerDevice: 'meter' }), p)).toBe(false);
    expect(wattsShown(ride(), p)).toBe(false);
    expect(wattsShown(ride({ date: '2026-10-01' }), p)).toBe(true);
  });
});

describe('Umstellen', () => {
  test('gilt ab heute, frühere Fahrten bleiben wie vorher', () => {
    const p = prof({ powerMeter: false, trainerType: 'basic' });
    setWattMode(p, 'road', 'exact', TODAY);
    expect(wattSetting(p, 'road', '2026-12-11')).toEqual({ mode: 'rough', chosen: false });
    expect(wattSetting(p, 'road', TODAY)).toEqual({ mode: 'exact', chosen: true });
    expect(wattSetting(p, 'road')).toEqual({ mode: 'exact', chosen: true });
    // andere Radarten: alter Stand festgehalten
    expect(wattSetting(p, 'indoor', TODAY)).toEqual({ mode: 'rough', chosen: false });
    expect(wattSetting(p, 'gravel', TODAY).mode).toBe('rough');
    expect(wattsTrusted(ride({ date: '2026-12-11' }), p)).toBe(false);
    expect(wattsTrusted(ride({ date: TODAY }), p)).toBe(true);
  });
  test('rückwirkend (nach Bestätigung): auch frühere Fahrten', () => {
    const p = prof({ powerMeter: false });
    setWattMode(p, 'road', 'exact', TODAY, true);
    expect(wattSetting(p, 'road', '2020-01-01')).toEqual({ mode: 'exact', chosen: true });
    expect(p.power!.road).toEqual([{ mode: 'exact', from: '' }]);
  });
  test('alte Felder werden für ältere App-Stände mitgeschrieben', () => {
    const p = prof({ powerMeter: false, trainerType: null });
    setWattMode(p, 'road', 'exact', TODAY); expect(p.powerMeter).toBe(true);
    setWattMode(p, 'indoor', 'exact', TODAY); expect(p.trainerType).toBe('smart'); expect(isSmartTrainer(p)).toBe(true);
    setWattMode(p, 'indoor', 'none', TODAY); expect(p.trainerType).toBe('basic');
    setWattMode(p, 'road', 'rough', TODAY); expect(p.powerMeter).toBe(false);
  });
  test('gleicher Wert noch einmal: kein neuer Eintrag; zweimal am selben Tag: der letzte gilt', () => {
    const p = prof({ powerMeter: false });
    setWattMode(p, 'road', 'exact', TODAY); const n = p.power!.road!.length;
    setWattMode(p, 'road', 'exact', TODAY); expect(p.power!.road!.length).toBe(n);
    setWattMode(p, 'road', 'none', TODAY); expect(p.power!.road!.length).toBe(n);
    expect(wattSetting(p, 'road', TODAY).mode).toBe('none');
    expect(wattSetting(p, 'road', '2026-12-11').mode).toBe('rough');
    setWattMode(p, 'road', 'exact', '2026-12-20');
    expect(p.power!.road!.map(e => e.from)).toEqual(['', TODAY, '2026-12-20']);
  });
});

describe('Wirkung', () => {
  test('Plan: Watt-Zonen nur für die Radart, die genau misst; übrige Vorgaben bleiben vollständig', () => {
    const p = prof({ powerMeter: false, trainerType: 'smart' });
    const indoor = paceCtx(p, true, 'Rolle', TODAY) as any, road = paceCtx(p, false, 'Rennrad', TODAY) as any;
    expect(indoor.ftp).toBe(250); expect(road.ftp).toBeNull();
    // Schwimm-Grundlage, Ort und Rad gehören weiter dazu (Kommentar darf die Zeile nicht abschneiden)
    expect(road.indoor).toBe(false); expect(road.bikeName).toBe('Rennrad'); expect(indoor.indoor).toBe(true);
    expect(road).toHaveProperty('breast100'); expect(road).toHaveProperty('crawl100');
    setWattMode(p, 'road', 'exact', TODAY);
    expect((paceCtx(p, false, 'Rennrad', TODAY) as any).ftp).toBe(250);
    expect((paceCtx(p, false, 'Gravel', TODAY) as any).ftp).toBeNull();
  });
  test('Intervalle: FTP nur, wenn irgendein Rad genau misst', () => {
    expect(ivThresholds(prof({ powerMeter: false, trainerType: 'basic' }), TODAY).ftp).toBeNull();
    expect(ivThresholds(prof({ powerMeter: true }), TODAY).ftp).toBe(250);
  });
  test('Bewertung: ungenaue Watt nur als Hinweis, „keine“ gar nicht', () => {
    const p = prof({ powerMeter: false });
    const d = { sport: 'bike', st: {}, act: { indoor: false, bikeType: 'road', name: 'Rennrad', date: '2026-12-01', powerDevice: null }, title: 'Rennrad', date: '2026-12-01' } as any;
    expect(powerOkOf(p, d)).toBe(false); expect(powerShownOf(p, d)).toBe(true);
    expect(powerOkOf(p, { ...d, act: { ...d.act, powerDevice: 'meter' } })).toBe(true);
    setWattMode(p, 'road', 'none', '2026-11-01');
    expect(powerShownOf(p, d)).toBe(false);
    expect(powerOkOf({ ...p }, { ...d, sport: 'run' })).toBe(true);
  });
});

describe('Fragebogen', () => {
  const q = (id: string) => BLOCKS.flatMap(b => b.questions).find(x => x.id === id)!;
  const base = { sports: ['bike'], goals: [] } as any;
  test('Fragen: draußen nur mit Rad draußen, Rolle nur mit Rolle; alte Ja/Nein-Fragen sind ersetzt', () => {
    expect(q('wattOut').show!({ ...base, bikes: ['road'] })).toBe(true);
    expect(q('wattOut').show!({ ...base, bikes: ['trainer'] })).toBe(false);
    expect(q('wattIn').show!({ ...base, bikes: ['road'] })).toBe(false);
    expect(q('wattIn').show!({ ...base, bikes: ['road', 'spin'] })).toBe(true);
    expect(BLOCKS.flatMap(b => b.questions).some(x => x.id === 'powerMeter' || x.id === 'trainerType')).toBe(false);
  });
  test('neu angelegt: gilt schon immer', () => {
    const p = profileFromAnswers({ ...base, bikes: ['road', 'trainer'], wattOut: 'exact', wattIn: 'rough' }, TODAY).profile;
    expect(wattSetting(p, 'road', '2020-01-01')).toEqual({ mode: 'exact', chosen: true });
    expect(wattSetting(p, 'indoor', '2020-01-01')).toEqual({ mode: 'rough', chosen: true });
    expect(p.powerMeter).toBe(true); expect(p.trainerType).toBe('basic');
  });
  test('später geändert: ab heute; unverändert gespeichert: nichts Neues', () => {
    const p0 = profileFromAnswers({ ...base, bikes: ['road'], wattOut: 'rough' }, '2026-10-01').profile;
    const same = profileFromAnswers({ ...base, bikes: ['road'], wattOut: 'rough' }, TODAY, JSON.parse(JSON.stringify(p0))).profile;
    expect(same.power).toEqual(p0.power);
    const p1 = profileFromAnswers({ ...base, bikes: ['road'], wattOut: 'exact' }, TODAY, JSON.parse(JSON.stringify(p0))).profile;
    expect(wattSetting(p1, 'road', '2026-11-01').mode).toBe('rough');
    expect(wattSetting(p1, 'road', TODAY).mode).toBe('exact');
  });
});
