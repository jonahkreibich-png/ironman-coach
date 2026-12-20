/* Auftrag 54, Teil 1: Extra-Einheiten mit Abschnitten.
   - Fehlerart W6 „zwei Quellen für dieselbe Zahl“: Dauer und Strecke kommen aus dem von Hand eingetragenen Ablauf (eine Rechnung), auch wenn das
     Gesamtfeld vorher getippt wurde. Prüfer sumConflicts über alle Summen.
   - Fehlerart F6 „berechneter Wert wie Tipp-Eingabe gelesen“: „36.4“ (aus den Abschnitten) galt als „36:40 oder 36:24?“ und fiel weg → „?“.
   - Falscher-Alarm-Prüfer: viele gültige, realistische Einheiten (Uhr, Gesamtwerte, Pace, Abschnitte, Wiederholungen, Extra und geplant)
     lösen keine Rückfrage und kein „?“ aus.
   - Ein Korrektur-Vorschlag zerstört nie gültige Daten (kein „Meintest du 0,6 km?“ am Gesamtfeld, wenn es aus dem Ablauf kommt). */
import { describe, it, expect } from 'vitest';
import { applySections, totalsFromSections, ablaufSums, mainText } from '../../shared/sections';
import { tripleSet, SEC_T } from '../../shared/triple';
import { setSessionMetricManual } from '../../shared/activity/merge';
import { actualMetrics } from '../../shared/results';
import { entryDoubts, sumConflicts, secIst } from '../../shared/ablauf';
import { daySummary } from '../../shared/plan-summary26';
import { duration } from '../../shared/i18n';
import { badText } from '../helpers/anzeige-regeln';
import { textIssues } from '../../shared/texttidy';
import { truthOf, enter, rng, WAYS, type GenSport, type GenWay } from '../helpers/einheiten-gen';

const num = (v: any) => (v == null || v === '' ? null : Number(String(v).replace(',', '.')));
const extra = (metrics: any = {}, src: any = {}) => ({ id: 'custom-2026-12-15-x', sport: 'run', title: 'Tempolauf', completed: true, source: 'manual', date: '2026-12-15', metrics, metricsSrc: src, metricsManual: {} });
// Abschnitt so, wie das Fenster ihn speichert: Strecke und Pace getippt, Dauer gerechnet
const sec = (part: string, km: string, pace: string, hr: string) => { let r: any = tripleSet({ part, km, by: { km: 'u' } }, SEC_T.run, 'km', 25); r = tripleSet({ ...r, pace, by: { ...r.by, pace: 'u' } }, SEC_T.run, 'pace', 25); return { ...r, hr }; };
const day = (w: any) => daySummary({ date: '2026-12-15', sessions: [] }, { sessions: {}, activities: {}, customWorkouts: { '2026-12-15': [w] } });

describe('Auftrag 54 – Nutzer 1, Extra-Einheit 15.12. (Laufintervalle mit Abschnitten)', () => {
  const rows = [sec('warm', '1', '6:58', '141'), sec('main', '4', '5:38', '162'), sec('cool', '1', '6:52', '157')];
  it('Schritt für Schritt eingetippt (Gesamtstrecke 6 km zuerst): nie „6 km in 7 min“, Plan-Zeile nie „?“', () => {
    let st: any = extra(); st = setSessionMetricManual(st, 'km', '6');
    for (let i = 1; i <= rows.length; i++) {
      st = applySections(st, rows.slice(0, i), 'run', undefined, 'manual');
      const m = actualMetrics(st, null);
      expect(entryDoubts('run', st, null), `nach Abschnitt ${i}`).toEqual([]);
      // Dauer und Strecke = Summe der bisher eingetragenen Abschnitte (eine Quelle)
      const sum = rows.slice(0, i).reduce((a, r) => a + num(r.min)!, 0);
      expect(num(m.min)).toBeCloseTo(sum, 2);
      expect(num(m.km)).toBeCloseTo(rows.slice(0, i).reduce((a, r) => a + num(r.km)!, 0), 2);
      expect(day({ ...st, plannedMinutes: num(st.metrics.min) }).extras[0].actualMinutes).not.toBeNull();
    }
    expect(duration(num(actualMetrics(st, null).min))).toBe('36:22 min');
  });
  it('gespeicherter Stand aus der echten Sicherung (min „36.4“, Quelle Abschnitte): Dauer zählt (F6), kein „?“', () => {
    const st = extra({ sections: rows, km: '6', min: '36.4', hr: '157' }, { sections: 'manual', km: 'manual', min: 'sections', hr: 'sections' });
    expect(num(actualMetrics(st, null).min)).not.toBeNull();
    const row = day({ ...st, plannedMinutes: 36.4 }).extras[0];
    expect(row.actualMinutes).not.toBeNull();
    expect(row.plannedMinutes).toBe(row.actualMinutes); // Tageskopf = Zeile
  });
  it('älterer Widerspruch (Gesamtfeld 7 min getippt, Abschnitte 36:22): beim Lesen gilt die Summe, Prüfer meldet ihn, Reparatur behebt ihn', () => {
    const st = extra({ sections: rows, km: '6', min: '7' }, { sections: 'manual', km: 'manual', min: 'manual' });
    expect(num(actualMetrics(st, null).min)).toBeCloseTo(36.3667, 3);
    expect(entryDoubts('run', st, null)).toEqual([]);
    const c = sumConflicts(null, st, 'run');
    expect(c.diffs.map(d => d.key)).toEqual(['min']);
    expect(sumConflicts(null, c.fixed, 'run').diffs).toEqual([]);
  });
  it('Vorschlag zerstört nie gültige Daten: Ablauf mit unmöglichem Abschnitt → Hinweis am Abschnitt, kein Knopf am Gesamtfeld', () => {
    const bad = [sec('warm', '1', '6:58', '141'), { part: 'main', km: '40', min: '22', hr: '160' }];
    const st = applySections(extra(), bad as any, 'run', undefined, 'manual');
    const d = entryDoubts('run', st, null);
    expect(d.length).toBeGreaterThan(0);
    expect(d.every(x => !x.fix || !['km', 'min', 'meters'].includes(x.fix.key))).toBe(true);
    expect(d.some(x => /^Hauptteil:/.test(x.text))).toBe(true);
  });
  it('Uhr gemessen hat Vorrang vor der Aufteilung von Hand (04.12.: 35 min von HealthFit, Abschnitte 34:50)', () => {
    const st = { ...extra({ sections: [sec('warm', '1', '6:50', '135'), sec('main', '5', '5:36', '166')], min: '35', km: '6.01' }, { sections: 'manual', min: 'healthfit', km: 'healthfit' }), source: 'healthfit' };
    expect(num(actualMetrics(st, null).min)).toBe(35);
    expect(sumConflicts(null, st, 'run').diffs).toEqual([]);
    // km-Runden der Uhr sind keine Intervalle: kein „Hauptteil steht doppelt“
    expect(entryDoubts('run', { ...st, metrics: { ...st.metrics, splits: [{ km: 1, pace: '6:48' }, { km: 2, pace: '5:41' }] } }, null)).toEqual([]);
  });
});

describe('Auftrag 54 – 1b/1c: Minuten als mm:ss, gleiche Zahl überall', () => {
  it('duration und Abschnitts-Zeile ohne Komma-Minuten', () => {
    expect(duration(22.5)).toBe('22:30 min'); expect(duration(6.9)).toBe('6:54 min'); expect(duration(36.4)).toBe('36:24 min'); expect(duration(45)).toBe('45 min');
    expect(secIst({ part: 'main', min: '22.5333', km: '4' } as any, 'run')).toMatch(/^22:32 min/);
  });
  it('Hauptteil oben = Zeile des Abschnitts (vorher „23 min“ und „22,5 min“)', () => {
    const t = mainText({ sec: Math.round(22.5333 * 60), hr: 162, maxHr: 169, paceSec: null, speed: null, power: null, pace100: null, zoneSec: null, source: 'manual', warmMin: 7, coolMin: 7 }, null, 'run');
    expect(t).toContain('22:32 min');
    expect(secIst({ part: 'main', min: '22.5333' } as any, 'run')).toContain('22:32 min');
  });
  it('Text- und Anzeige-Prüfer finden Dezimal-Minuten', () => {
    expect(badText('Hauptteil 22,5 min').length).toBe(1);
    expect(badText('Hauptteil 22:30 min · 4 km').length).toBe(0);
    expect(textIssues('Im Schnitt 2,5 min statt 3 min.').some(x => /Minuten mit Komma/.test(x))).toBe(true);
    expect(badText('1,5 h und 3,5 km').length).toBe(0);
    // Auftrag 55: Einheit erst hinter der zweiten Zahl
    expect(badText('Anders als geplant: Hauptteil 40,2 statt 20 min').length).toBe(1);
    expect(textIssues('Hauptteil 40,2 statt 20 min').some(x => /Minuten mit Komma/.test(x))).toBe(true);
    expect(badText('Hauptteil 40:12 statt 20 min; 4,5 statt 5 km').length).toBe(0);
  });
});

describe('Auftrag 54 – Falscher-Alarm-Prüfer: gültige Einheiten ohne Rückfrage und ohne „?“', () => {
  const r = rng(54);
  const cases: { t: ReturnType<typeof truthOf>; way: (typeof WAYS)[number]; custom: boolean }[] = [];
  for (let i = 0; i < 600; i++) cases.push({ t: truthOf(r, (['run', 'bike', 'swim'] as GenSport[])[i % 3]), way: WAYS[i % WAYS.length], custom: i % 2 === 0 });
  it('600 Einheiten (3 Sportarten × 7 Schreibweisen inkl. Uhr-Datei × Extra/geplant): keine Warnung, kein „?“, keine zwei Quellen, keine Komma-Minuten', () => {
    const bad: string[] = [];
    cases.forEach(({ t, way, custom }, i) => {
      const { st, act } = enter(t, way, { custom, id: 'c' + i });
      const doubts = entryDoubts(t.sport, st, act);
      if (doubts.length) bad.push(`${i} ${t.sport} ${way}: ${doubts.map(d => d.text).join(' | ')}`);
      const m = actualMetrics(st, act);
      if (num(m.min) == null) bad.push(`${i} ${t.sport} ${way}: Dauer fehlt (?)`);
      const sc = sumConflicts(null, st, t.sport); if (sc.diffs.length) bad.push(`${i} ${t.sport} ${way}: zwei Quellen ${JSON.stringify(sc.diffs)}`);
      if (custom) { const row = day({ ...st, sport: t.sport }).extras[0]; if (row.actualMinutes == null) bad.push(`${i} ${t.sport} ${way}: „?“ in der Plan-Zeile`); }
      const shown = duration(num(m.min)); if (badText(shown).length) bad.push(`${i}: ${shown}`);
    });
    expect(bad).toEqual([]);
  });
  // W8: Uhr-Datei (TCX über das Einlesen der App) zählt wie die anderen Wege sekundengenau – früher auf ganze Minuten gerundet
  it('gleiche Einheit auf 4 Wegen (Uhr-Datei, Uhr, von Hand, Abschnitte) → gleiche Dauer (±2 s) und Strecke', () => {
    const r2 = rng(7); const diff: string[] = [];
    for (let i = 0; i < 150; i++) {
      const t = truthOf(r2, (['run', 'bike', 'swim'] as GenSport[])[i % 3]); const dk = t.sport === 'swim' ? 'meters' : 'km';
      const vals = ((t.sport === 'swim' ? ['watch', 'totals', 'sections'] : ['file', 'watch', 'totals', 'sections']) as GenWay[]).map(w => { const { st, act } = enter(t, w, { custom: true, id: 'w' + i }); const m = actualMetrics(st, act); return { w, min: num(m.min)!, d: num(m[dk]) ?? (num(m.km) != null && dk === 'meters' ? num(m.km)! * 1000 : null) }; });
      for (const v of vals) { if (Math.abs(v.min - t.min) > 2 / 60 + 0.006) diff.push(`${i} ${t.sport} ${v.w}: Dauer ${v.min} statt ${t.min}`); if (v.d == null || Math.abs(v.d - t.dist) > (t.sport === 'swim' ? 1 : 0.011)) diff.push(`${i} ${t.sport} ${v.w}: Strecke ${v.d} statt ${t.dist}`); }
    }
    expect(diff).toEqual([]);
  });
  it('W6-Prüfer über alle Summen: gespeicherte Dauer = Summe der Abschnitte bzw. Wiederholungen für jeden Fall', () => {
    for (const { t, way, custom } of cases.filter(c => c.way === 'sections' || c.way === 'intervals' || c.way === 'sectionsAfterTotal')) {
      const { st } = enter(t, way, { custom });
      const sums = ablaufSums(st, t.sport)!; expect(sums).not.toBeNull();
      expect(num(st.metrics.min)).toBeCloseTo(num(sums.min)!, 3);
      if (way !== 'intervals') expect(num(st.metrics[t.sport === 'swim' ? 'meters' : 'km'])).toBeCloseTo(num(totalsFromSections(st.metrics.sections, t.sport)[t.sport === 'swim' ? 'meters' : 'km'])!, 2);
    }
  });
});

// Auftrag 54 (6): Kopf „Geplant 1.600 m“ und Anleitung „Summe: 800 m“ – Schwimm-Einheit ohne Bausteine (alter Plan): die Anleitung kam aus einer
// Vorlage, weil „400 ein, 8×50 Technik, …“ (Komma, ohne „m“) nicht gelesen wurde. Jetzt: Text gelesen, Kopf = Summe derselben Ableitung.
import { specOf, plannedSwimKm } from '../../shared/coach/explain';
import { totals as specTotals } from '../../shared/workouts';
import { defaultProfile } from '../../shared/profile';
describe('Auftrag 54 – Schwimmen ohne Bausteine: Kopf = Summe der Anleitung', () => {
  const prof = defaultProfile() as any;
  const cases: [string, number][] = [['400 ein, 8×50 Technik, 4×100 locker, 200 aus.', 1400], ['Warm-up 200m Brust. Drills 8x50m. Main 6x75m Kraul locker, 20s Pause. Cool-down 200m.', 1250], ['1000 m locker', 1000]];
  for (const [desc, m] of cases) it(`„${desc}“ → ${m} m, Kopf gleich`, () => {
    const s = { sport: 'swim', title: 'Schwimmen Technik', plannedMinutes: 45, plannedKm: 1.6, description: desc };
    const sp = specOf(s, prof, '2026-10-14')!;
    expect(Math.round(specTotals(sp).km! * 1000)).toBe(m);
    expect(Math.round(plannedSwimKm(s, prof, '2026-10-14')! * 1000)).toBe(m);
  });
  it('mit Bausteinen bleibt plannedKm (eine Quelle: die Bausteine)', () => {
    expect(plannedSwimKm({ sport: 'swim', plannedKm: 1.2, spec: { sport: 'swim', steps: [{ part: 'main', reps: 1, m: 1200 }] } }, prof, '2026-10-14')).toBe(1.2);
  });
  it('„20s Pause“ nach dem Komma ist eine Pause, keine 20-m-Strecke', () => {
    const sp = specOf({ sport: 'swim', title: 'S', plannedMinutes: 40, description: 'Main 6x75m Kraul locker, 20s Pause' }, prof, '2026-10-14')!;
    expect(sp.steps.map((x: any) => `${x.reps}x${x.m}${x.restSec ? '/' + x.restSec : ''}`)).toEqual(['6x75/20']);
  });
});
