/* Auftrag 50, Punkt 1: Heutige und vergangene Einheiten nicht mehr ändern (für alle Sportarten).
   Ab dem Tag der Einheit (Ortszeit, 0 Uhr) ist ihr Soll eingefroren. Automatische Anpassungen (Plan-Pflege, Zonen, Tempo, Stufen,
   Wochenumfang) gelten nur für künftige Einheiten. Nur der Nutzer ändert eine heutige Einheit (Umwandeln, Verschieben). */
import { test, expect, describe, beforeEach, afterEach, vi } from 'vitest';
import * as W from '../../shared/workouts';
import * as C from '../../shared/core';
import { refreshFuture, refreshAdjustments } from '../../shared/refresh';
import { swimSkillUpdate } from '../../shared/swimskill';
import { planUpkeep, replanStart, plannedOn } from '../../shared/replan';
import { defaultProfile, withEstimates } from '../../shared/profile';
import { setAppTz, DEFAULT_TZ } from '../../shared/tz';

const today = '2026-12-10'; // Donnerstag
const at = (local: string, tz = 'Europe/Berlin') => { // lokale Uhrzeit → Zeitstempel (für Tests in Berlin und anderswo)
  const guess = Date.parse(local + 'Z');
  const off = (ms: number) => { const p = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(ms)); const g = (t: string) => +p.find(x => x.type === t)!.value; return Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute')) - ms; };
  return guess - off(guess - off(guess));
};
const ctx = { runThrSec: 339, lthrRun: 170, lthrBike: 169, bikeKmh: 28, breast100: 165, crawl100: 150, css: 150, gear: ['board', 'buoy'] } as any;
const swim = (id: string) => ({ id, sport: 'swim', ...W.build(W.swimNormal(ctx, 'endurance', 50, 'base', 200)) });
const run = (id: string) => ({ id, sport: 'run', ...W.build(W.runEasy(ctx, 45)) });
const bike = (id: string) => ({ id, sport: 'bike', ...W.build(W.bikeEasy(ctx, 60)) });
const week = () => [{ weekNumber: 1, startDate: '2026-12-07', endDate: '2026-12-13', days: [
  { date: '2026-12-08', sessions: [swim('s-past'), run('r-past')] },
  { date: '2026-12-09', sessions: [bike('b-past')] },
  { date: '2026-12-10', sessions: [swim('s-today'), run('r-today')] },
  { date: '2026-12-11', sessions: [bike('b-tomorrow'), swim('s-tomorrow')] },
  { date: '2026-12-12', sessions: [run('r-sat')] },
  { date: '2026-12-13', sessions: [bike('b-sun')] } ] }];
const sess = (weeks: any[], adj: any, id: string) => C.planDays(C.applyAdjustments(weeks, adj)).flatMap((d: any) => d.sessions.map((s: any) => ({ ...s, date: d.date }))).find((s: any) => s.id === id);
const soll = (s: any) => JSON.stringify([s.title, s.plannedMinutes, s.plannedKm, s.zone, s.description, s.spec && s.spec.steps, s.date]);
const mod = (id: string, sid: string, created: number, extra: any = {}) => ({ id, type: 'modify', sessionId: sid, set: { plannedMinutes: 30 }, createdAt: created, reason: 'Test', ...extra });

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(at('2026-12-10T09:00')); setAppTz(DEFAULT_TZ); });
afterEach(() => { vi.useRealTimers(); setAppTz(DEFAULT_TZ); });

describe('applyAdjustments: Soll ab dem Tag eingefroren', () => {
  test('automatische Änderung vom Tag der Einheit oder später wirkt nicht – vor dem Tag schon', () => {
    const w = week();
    const adj = { a1: mod('plancheck-x-s-today', 's-today', at('2026-12-10T02:00')), a2: mod('week-9-vol-r-past', 'r-past', at('2026-12-09T17:05')), a3: mod('swimstage-1-s-tomorrow', 's-tomorrow', at('2026-12-10T08:00')), a4: mod('swimstage-0-b-past', 'b-past', at('2026-12-08T22:00')) };
    expect(sess(w, adj, 's-today').plannedMinutes).toBe(sess(w, {}, 's-today').plannedMinutes);
    expect(sess(w, adj, 'r-past').plannedMinutes).toBe(sess(w, {}, 'r-past').plannedMinutes);
    expect(sess(w, adj, 's-tomorrow').plannedMinutes).toBe(30); // künftige Einheit: wie bisher
    expect(sess(w, adj, 'b-past').plannedMinutes).toBe(30);     // Änderung kam am Vortag: gehört zum Soll des Tages
    expect(C.lateAdjustmentIds(w, adj).sort()).toEqual(['plancheck-x-s-today', 'week-9-vol-r-past']);
    // nicht „ohne Änderung“: der Start-Aufräumer legt sie nicht still (Rückfall bleibt möglich, nichts wird still geändert)
    expect(C.noopAdjustmentIds(w, adj)).toEqual([]);
    expect(Object.keys(C.adjustmentCleanup(w, adj))).toEqual([]);
  });
  test('eigene Änderungen gelten auch heute: Umwandeln, Verschieben, Coach-Chat, angenommener Vorschlag', () => {
    const w = week(); const t = at('2026-12-10T08:30');
    for (const a of [mod('user-1-s-today', 's-today', t, { from_user: true }), mod('chat-1-x', 's-today', t), mod('ai-move-1', 's-today', t, { from_ai: true }), mod('extra-k-s-today', 's-today', t, { accepted: true })])
      expect(sess(w, { [a.id]: a }, 's-today').plannedMinutes).toBe(30);
    const mv = { id: 'user-2-mv', type: 'move', sessionId: 's-today', to: '2026-12-12', createdAt: t, from_user: true };
    expect(sess(w, { [mv.id]: mv }, 's-today').date).toBe('2026-12-12');
  });
  test('Tages-Schutz am Morgen (Ampel, Schmerz, Wiedereinstieg) gilt heute, nie für vergangene Tage', () => {
    const w = week();
    const amp = mod('daily-2026-12-10-r-today', 'r-today', at('2026-12-10T06:00'), { group: 'daily-2026-12-10' });
    expect(sess(w, { [amp.id]: amp }, 'r-today').plannedMinutes).toBe(30);
    const old = mod('daily-2026-12-10-r-past', 'r-past', at('2026-12-10T06:00'), { group: 'daily-2026-12-10' });
    expect(sess(w, { [old.id]: old }, 'r-past').plannedMinutes).toBe(sess(w, {}, 'r-past').plannedMinutes);
    // „nie zwei harte Tage“ nach „härter als geplant“ und Platz für eine nachrückende Einheit: auch Morgen-Schutz, nur am selben Tag
    const hard = mod('harder-b-past-r-today', 'r-today', at('2026-12-10T06:00'), { group: 'harder-b-past' });
    expect(sess(w, { [hard.id]: hard }, 'r-today').plannedMinutes).toBe(30);
    const room = { id: 'cancel-r-today-for-b-past', type: 'cancel', sessionId: 'r-today', group: 'move-b-past', createdAt: at('2026-12-10T06:00') };
    expect(sess(w, { [room.id]: room }, 'r-today').cancelled).toBe(true);
    // Wochen-Auswertung vom Sonntag (date) erst am Tag der Einheit nachgeholt (createdAt): der echte Tag zählt (echter Fall Nutzer 2, 24.11.)
    const caught = mod('week-9-cap-vol-s-today', 's-today', at('2026-12-10T06:10'), { group: 'week-9-cap', date: '2026-12-06' });
    expect(sess(w, { [caught.id]: caught }, 's-today').plannedMinutes).toBe(sess(w, {}, 's-today').plannedMinutes);
    expect(sess(w, { [caught.id]: { ...caught, sessionId: 's-tomorrow' } }, 's-tomorrow').plannedMinutes).toBe(30);
    const hardOld = mod('harder-x-r-past', 'r-past', at('2026-12-10T06:00'), { group: 'harder-x' });
    expect(sess(w, { [hardOld.id]: hardOld }, 'r-past').plannedMinutes).toBe(sess(w, {}, 'r-past').plannedMinutes);
  });
  test('Verschieben: verpasste Einheit von gestern darf nachrücken, eine heutige verschiebt nur der Nutzer', () => {
    const w = week(); const t = at('2026-12-10T06:00');
    const back = { id: 'daily-2026-12-10-mv', group: 'daily-2026-12-10', type: 'move', sessionId: 'b-past', to: '2026-12-11', createdAt: t };
    expect(sess(w, { [back.id]: back }, 'b-past').date).toBe('2026-12-11');
    const auto = { id: 'plancheck-2026-12-10-s-today-move', type: 'move', sessionId: 's-today', to: '2026-12-11', createdAt: t };
    expect(sess(w, { [auto.id]: auto }, 's-today').date).toBe(today);
  });
  test('auf heute vorgezogene Einheit ist ab heute eingefroren; Rückgängig und „Original wiederherstellen“ gehen weiter', () => {
    const w = week();
    const mv = { id: 'user-3-mv', type: 'move', sessionId: 's-tomorrow', to: today, createdAt: at('2026-12-10T07:00'), from_user: true };
    const later = mod('swimstage-2-s-tomorrow', 's-tomorrow', at('2026-12-10T08:00'));
    expect(sess(w, { [mv.id]: mv, [later.id]: later }, 's-tomorrow')).toMatchObject({ date: today, plannedMinutes: sess(w, {}, 's-tomorrow').plannedMinutes });
    const conv = mod('user-4-conv', 's-today', at('2026-12-10T08:00'), { from_user: true, set: { plannedMinutes: 30, converted: true } });
    expect(sess(w, { [conv.id]: conv }, 's-today').plannedMinutes).toBe(30);
    expect(sess(w, { [conv.id]: { ...conv, undone: true } }, 's-today').plannedMinutes).toBe(sess(w, {}, 's-today').plannedMinutes);
  });
  test('neue automatische Anpassungen für heute/vorbei werden gar nicht erst gespeichert (realAdjustments)', () => {
    const w = week(); const t = Date.now();
    const list = [mod('plancheck-a', 's-today', t), mod('plancheck-b', 'r-past', t), mod('plancheck-c', 'r-sat', t)];
    expect(C.realAdjustments(w, {}, list).map(a => a.id)).toEqual(['plancheck-c']);
  });
});

describe('Ortszeit: Mitternacht, offene App, Zeitumstellung, andere Zeitzone', () => {
  test('23:59 am Vortag gilt noch, 0:01 am Tag nicht mehr', () => {
    const w = week();
    expect(sess(w, { a: mod('x1', 's-today', at('2026-12-09T23:59')) }, 's-today').plannedMinutes).toBe(30);
    expect(sess(w, { a: mod('x1', 's-today', at('2026-12-10T00:01')) }, 's-today').plannedMinutes).not.toBe(30);
  });
  test('App über Mitternacht offen: um 0:01 ist die Einheit von heute eingefroren (ohne Neustart)', () => {
    const w = [{ weekNumber: 1, startDate: '2026-12-07', endDate: '2026-12-13', days: [{ date: '2026-12-11', sessions: [run('r11')] }] }];
    const a = { a: mod('swimstage-3-r11', 'r11', at('2026-12-11T00:01')) };
    vi.setSystemTime(at('2026-12-10T23:58')); const base = sess(w, {}, 'r11').plannedMinutes;
    vi.setSystemTime(at('2026-12-11T00:02')); expect(sess(w, a, 'r11').plannedMinutes).toBe(base);
  });
  test('Zeitumstellung (Ende März, Ende Oktober): Tag nach Ortszeit, nicht nach UTC', () => {
    const w = [{ weekNumber: 1, startDate: '2027-03-22', endDate: '2027-03-28', days: [{ date: '2027-03-28', sessions: [bike('bdst')] }] }, { weekNumber: 2, startDate: '2026-10-19', endDate: '2026-10-25', days: [{ date: '2026-10-25', sessions: [bike('bdst2')] }] }];
    vi.setSystemTime(at('2027-03-29T09:00'));
    expect(sess(w, { a: mod('x', 'bdst', at('2027-03-28T00:30')) }, 'bdst').plannedMinutes).not.toBe(30); // UTC wäre noch der 27.
    expect(sess(w, { a: mod('x', 'bdst', at('2027-03-27T23:30')) }, 'bdst').plannedMinutes).toBe(30);
    expect(sess(w, { a: mod('x', 'bdst2', at('2026-10-25T00:30')) }, 'bdst2').plannedMinutes).not.toBe(30);
  });
  test('andere Zeitzone (Reise): der Tag gilt in der Zeitzone der App', () => {
    setAppTz('America/New_York');
    const w = week();
    expect(sess(w, { a: mod('x', 's-today', at('2026-12-10T05:00', 'Europe/Berlin')) }, 's-today').plannedMinutes).toBe(30); // in New York noch der 9.
    expect(sess(w, { a: mod('x', 's-today', at('2026-12-10T08:00', 'America/New_York')) }, 's-today').plannedMinutes).not.toBe(30);
  });
});

describe('Hintergrund-Änderungen ändern nie heutige oder vergangene Einheiten (alle Sportarten)', () => {
  const profile: any = withEstimates({ ...defaultProfile(), birthYear: 1990, sports: ['swim', 'bike', 'run', 'strength'], skills: { swimCrawl: 'yes', swimCrawlM: 400, swimPullM: 400, swimBreast: true, swimMPerMin: 22 }, thresholds: { lthrRun: 170, lthrBike: 169, thresholdPaceRunSec: 339, thresholdSpeedBikeKmh: 28, cssSec: 150, estimated: [] } } as any, today);
  const faster: any = { ...profile, thresholds: { ...profile.thresholds, thresholdPaceRunSec: 300, thresholdSpeedBikeKmh: 32, lthrRun: 180, lthrBike: 175, cssSec: 125 }, skills: { ...profile.skills, swimMPerMin: 30, swimPace100: 120 } };
  const frozenIds = ['s-past', 'r-past', 'b-past', 's-today', 'r-today'];
  test('Zonen- und Tempo-Anpassung (refreshFuture): nur ab morgen', () => {
    const w = week(); const st = { adjustments: {}, sessions: {} };
    const r = refreshFuture(w, faster, today, st);
    expect(r.changed).toBeGreaterThan(0);
    for (const id of frozenIds) expect(soll(sess(r.weeks, {}, id))).toBe(soll(sess(w, {}, id)));
    expect(['b-tomorrow', 's-tomorrow', 'r-sat', 'b-sun'].some(id => soll(sess(r.weeks, {}, id)) !== soll(sess(w, {}, id)))).toBe(true);
  });
  test('refreshFuture: auf heute vorgezogene (Coach-)Einheit bleibt, obwohl sie im Basisplan in der Zukunft liegt', () => {
    const w = week();
    const mv = { id: 'ai-move-9', type: 'move', sessionId: 'b-sun', to: today, createdAt: at('2026-12-09T20:00'), from_ai: true };
    const r = refreshFuture(w, faster, today, { adjustments: { [mv.id]: mv }, sessions: {} });
    expect(soll(sess(r.weeks, { [mv.id]: mv }, 'b-sun'))).toBe(soll(sess(w, { [mv.id]: mv }, 'b-sun')));
  });
  test('Anpassungen neu rechnen (refreshAdjustments): nicht für heute oder vorbei, auch nicht nach Verschieben', () => {
    const w = week();
    const set = (s: any) => ({ title: s.title, plannedMinutes: s.plannedMinutes, plannedKm: s.plannedKm, description: s.description, spec: s.spec, zone: s.zone });
    const sat = sess(w, {}, 'r-sat');
    const adj: any = { a: { id: 'swimstage-7-r-sat', type: 'modify', sessionId: 'r-sat', set: set(sat), createdAt: at('2026-12-01T10:00') },
      mv: { id: 'plancheck-2026-12-09-r-sat-move', type: 'move', sessionId: 'r-sat', to: today, createdAt: at('2026-12-09T09:00') } };
    expect(sess(w, adj, 'r-sat').date).toBe(today);
    expect(refreshAdjustments(w, adj, faster, today).map(a => a.id)).toEqual([]);
    delete adj.mv;
    expect(refreshAdjustments(w, adj, faster, today).map(a => a.id)).toEqual(['swimstage-7-r-sat']);
  });
  test('Schwimm-Stufe (swimSkillUpdate): heutige und vergangene Schwimmeinheiten bleiben', () => {
    const learn = (id: string) => ({ id, sport: 'swim', ...W.build(W.swimLearn(ctx, { ladder: 'swim', n: 2, breast: true, pull: 50 }, 'x', 50)) });
    const w = [{ weekNumber: 1, startDate: '2026-12-07', endDate: '2026-12-13', days: [{ date: '2026-12-09', sessions: [learn('l1')] }, { date: today, sessions: [learn('l2')] }, { date: '2026-12-12', sessions: [learn('l3')] }] }];
    const p: any = { ...profile, skills: { swimCrawl: 'some', swimCrawlM: 25, swimPullM: 50, swimBreast: true } };
    const u = swimSkillUpdate(p, w, {}, today, { crawl: 100, pull: 100, authoritative: true, crawls: [100, 100], pulls: [100, 100] } as any, Date.now());
    expect(u && u.adjustments.map(a => a.sessionId)).toEqual(['l3']);
  });
  test('Plan-Pflege (planUpkeep): nie heute oder vorbei, auch bei Regelverstößen heute', () => {
    const w = week();
    w[0].days[2].sessions.push(bike('b-today-extra') as any); // drei Einheiten heute
    const up = planUpkeep(w, { adjustments: {}, sessions: {}, customWorkouts: {}, trend: [], illnessPeriods: [] }, profile, [], today, Date.now(), {});
    const hit = up.adjustments.filter((a: any) => ['s-past', 'r-past', 'b-past', 's-today', 'r-today', 'b-today-extra'].includes(a.sessionId));
    expect(hit).toEqual([]);
    const st = { ...Object.fromEntries(up.adjustments.map((a: any) => [a.id, a])) };
    for (const id of frozenIds) expect(soll(sess(w, st, id))).toBe(soll(sess(w, {}, id)));
  });
  test('Wochenumfang (Sonntagabend): die Einheit vom Sonntag selbst bleibt', () => {
    vi.setSystemTime(at('2026-12-13T17:05'));
    const w = week();
    const cut = mod('week-2-vol-b-sun', 'b-sun', Date.now(), { reason: 'Umfang -24 %' });
    expect(C.realAdjustments(w, {}, [cut])).toEqual([]);
    expect(soll(sess(w, { [cut.id]: cut }, 'b-sun'))).toBe(soll(sess(w, {}, 'b-sun')));
  });
  test('Neu planen: steht heute eine Einheit, gilt der neue Plan ab morgen', () => {
    expect(replanStart(today, 9, plannedOn(week(), {}, today))).toBe('2026-12-11');
    expect(replanStart('2026-12-14', 9, plannedOn(week(), {}, '2026-12-14'))).toBe('2026-12-14');
  });
});

describe('Anzeige: „angepasst“ bei heutigen und vergangenen Einheiten', () => {
  test('Stufen-Anpassung vor dem Trainingstag: kein „Original“ mit alter Strecke (Jonah 5.12.: 1.800 → 1.750 m)', () => {
    const w = week();
    const a = mod('swimstage-5-s-past', 's-past', at('2026-11-24T21:38'), { set: { plannedMinutes: 40 } });
    const s = sess(w, { [a.id]: a }, 's-past');
    expect(s.plannedMinutes).not.toBe(sess(w, {}, 's-past').plannedMinutes); // Soll des Tages enthält die Anpassung vom 24.11.
    expect(C.netChange(s, today)).toBe(null);       // keine Box „vorher/nachher“ mit dem alten Original
    const fut = sess(w, { b: { ...a, id: 'swimstage-5-s-tom', sessionId: 's-tomorrow' } }, 's-tomorrow');
    expect(C.netChange(fut, today)).toMatchObject({ adjusted: true }); // künftige Einheit: Änderung sichtbar wie bisher
  });
  test('Umwandeln am Tag selbst: Box zeigt Stand zu Tagesbeginn → jetzt', () => {
    const w = week();
    const pre = mod('swimstage-6-s-today', 's-today', at('2026-12-01T10:00'), { set: { plannedMinutes: 40 } });
    const conv = mod('user-7-conv', 's-today', at('2026-12-10T08:00'), { from_user: true, set: { plannedMinutes: 25 } });
    const s = sess(w, { [pre.id]: pre, [conv.id]: conv }, 's-today');
    expect(C.netChange(s, today)).toMatchObject({ adjusted: true });
    expect(s._dayOrig.plannedMinutes).toBe(sess(w, { [pre.id]: pre }, 's-today').plannedMinutes);
  });
});
