/* Auftrag 54 (5): Langzeit-Simulation mit Wahrheits-Abgleich – baut auf der Simulation aus Auftrag 36 auf (tests/helpers/sim36.ts:
   36 erfundene Nutzer, alle Zielarten und Sportarten, 16–64 Jahre, mit/ohne Uhr und Teamsport, fleißig bis faul, 12–24 Monate; auslassen,
   verschieben, umwandeln, krank, verletzt, Tests, Wettkämpfe, neues Ziel, Coach-Fragen). Neu:
   - Lauf, Rad und Schwimmen werden wie ein Mensch eingetragen (Uhr-Datei, Gesamtwerte, Tempo statt Dauer, Abschnitte nacheinander,
     Wiederholungen, erst Gesamtstrecke und dann Abschnitte) – mit bekannter Wahrheit (tests/helpers/einheiten-gen.ts)
   - Extra-Einheiten (eigene Einheiten neben dem Plan)
   - Abgleich mit der Wahrheit jeden Tag: Summen (W6), kein „?“ (F6), kein Fehlalarm (W7), Belastung = unabhängige Gegenprobe (L2),
     Ausgelassenes nie als geplant (U1), Mitteilungen (Text-Prüfer, kein gleicher Text in 7 Tagen, nichts Ausgelassenes), Coach-Zahlen
   - Schnappschüsse für die iPhone-Tage (WebKit, tests/e2e/auftrag54-sim.spec.ts)
   Fehlalarme zählen als Fehler. Ergebnis je Nutzer: Befunde je Fehlerart mit Beispielen (test-results/sim54/). */
import fs from 'node:fs';
import zlib from 'node:zlib';
import * as C from '../../shared/core';
import { simulate36, type SimUser, type SimHooks, type SimResult } from './sim36';
import { truthOf, enter, type GenWay, type GenSport, type GenPart, type Truth } from './einheiten-gen';
import { SEC_PARTS, plannedPart } from '../../shared/sections';
import { plannedIntervals } from '../../shared/intervals';
import { refLoad, refParts, refTotals } from './ref-load';
import { actualMetrics } from '../../shared/results';
import { entryDoubts, sumConflicts } from '../../shared/ablauf';
import { daySummary } from '../../shared/plan-summary26';
import { duration } from '../../shared/i18n';
import { badText } from './anzeige-regeln';
import { textIssues } from '../../shared/texttidy';
import { ivThresholds } from '../../shared/intervals';
import { GENERIC_LTHR } from '../../shared/profile';
import { effectiveCustomBuckets } from '../../shared/custom-state26';
import { dayRanking, noRepeat, prefsOf } from '../../server/src/notify';

export interface Sim54Result {
  id: string; label: string; weeks: number; days: number; entered: number; extras: number; ways: Record<string, number>;
  checks: Record<string, number>; findings: Record<string, { n: number; examples: string[] }>; sim36Failures: string[]; actions: Record<string, number>; coachFixed: number; snaps: number;
  /** vollständiges Ergebnis der Simulation aus Auftrag 36 (Fehler, Daten-Check nachts/danach) */ sim: SimResult;
}
const num = (v: any) => (v == null || v === '' ? null : Number(String(v).replace(',', '.')));
/** 'alt' = wie in Auftrag 36 (nur Dauer, Strecke und Anstrengung, Intervalle wie geplant) – bleibt mit abgedeckt */
const WAYS_WATCH: (GenWay | 'alt')[] = ['alt', 'file', 'file', 'watch', 'watch', 'watch', 'watch', 'totals', 'sections', 'intervals', 'sectionsAfterTotal'];
const WAYS_HAND: (GenWay | 'alt')[] = ['alt', 'totals', 'totals', 'totals', 'totalsPace', 'totalsPace', 'sections', 'sections', 'sections', 'intervals', 'sectionsAfterTotal'];

export async function simulate54(user: SimUser, o: { snapEvery?: number; snapDir?: string } = {}): Promise<Sim54Result> {
  const res: Sim54Result = { id: user.id, label: user.label, weeks: user.weeks, days: 0, entered: 0, extras: 0, ways: {}, checks: {}, findings: {}, sim36Failures: [], actions: {}, coachFixed: 0, snaps: 0, sim: null as any };
  const finding = (art: string, date: string, text: string) => { const f = res.findings[art] = res.findings[art] || { n: 0, examples: [] }; f.n++; if (f.examples.length < 5) f.examples.push(`${date}: ${text}`.slice(0, 300)); };
  const check = (k: string) => { res.checks[k] = (res.checks[k] || 0) + 1; };
  const truths = new Map<string, { t: Truth; way: GenWay; date: string; custom: boolean; planned: boolean }>();
  const pending: string[] = []; // heute eingetragen (Einheit oder Extra), wird am Tagesende geprüft
  const hist: Record<string, any> = {};
  const pick = <T>(r: () => number, l: T[]) => l[Math.floor(r() * l.length)];
  const hooks: SimHooks = {
    enter(s, date, random, profile) {
      // wie das Fenster der geplanten Einheit: Abschnitte mit den Plan-Vorgaben (alle geplanten Teile eingetragen),
      // Wiederholungen im freien Modus (eigener Ablauf, ohne Plan-Sätze – sonst kämen nicht eingetragene geplante Wiederholungen dazu)
      const way0 = pick(random, user.watch ? WAYS_WATCH : WAYS_HAND);
      if (way0 === 'alt') { res.ways.alt = (res.ways.alt || 0) + 1; return null; }
      const way = way0; const sp = s.sport as GenSport;
      const parts = ((SEC_PARTS as any)[sp] || []).map((x: any) => x[0] as GenPart).filter((p: GenPart) => p === 'main' || (s.spec && plannedPart(s, p) != null));
      const th0 = (profile && profile.thresholds) || {};
      const level = { runPaceSec: th0.thresholdPaceRunSec || undefined, bikeKmh: th0.thresholdSpeedBikeKmh || undefined, css100: th0.cssSec || undefined, hard: !!s.hard };
      const t = truthOf(random, sp, parts.length ? parts : undefined, level);
      const free = way === 'intervals';
      const pl = free ? { ...s, spec: null } : s;
      const e = enter(t, way, { id: s.id, date, planned: pl, targets: plannedIntervals(pl, ivThresholds(profile)) });
      if (free) e.st = { ...e.st, asPlanned: false, changed: { kind: 'otherIntervals' } }; // „Andere Intervalle als geplant“
      truths.set(s.id, { t, way, date, custom: false, planned: true }); pending.push(s.id); res.entered++; res.ways[way] = (res.ways[way] || 0) + 1;
      return e;
    },
    afterDay(date, k, w) {
      res.days++;
      const { state, plan, profile } = w;
      const weeks = C.applyAdjustments(plan.weeks, state.adjustments || {});
      // Extra-Einheiten (etwa jede 3. Woche, fleißige öfter; nicht krank)
      if (!w.ill && w.random() < 0.05 * user.diligence) {
        const sport = pick(w.random, ((profile.sports || []).filter((x: string) => ['run', 'bike', 'swim'].includes(x)).length ? (profile.sports || []).filter((x: string) => ['run', 'bike', 'swim'].includes(x)) : ['run']) as GenSport[]);
        const th1 = profile.thresholds || {}; const t = truthOf(w.random, sport, undefined, { runPaceSec: th1.thresholdPaceRunSec || undefined, bikeKmh: th1.thresholdSpeedBikeKmh || undefined, css100: th1.cssSec || undefined }); const way = pick(w.random, (user.watch ? WAYS_WATCH : WAYS_HAND).filter(x => x !== 'alt') as GenWay[]);
        const id = `x54-${date}-${k}`;
        const { st, act } = enter(t, way, { custom: true, id, date });
        if (act) { state.activities[act.id] = { ...act, date, startMs: Date.parse(date + 'T16:00:00Z'), source: 'file', sources: ['file'], name: 'Extra', laps: act.laps || [], splits: act.splits || [] }; }
        state.customWorkouts[date] = [...(state.customWorkouts[date] || []), { ...st, rpe: String(3 + Math.round(w.random() * 4)), title: 'Extra ' + ({ run: 'Lauf', bike: 'Rad', swim: 'Schwimmen' } as any)[sport], ...(act ? { activityId: act.id } : {}) }];
        truths.set(id, { t, way, date, custom: true, planned: false }); pending.push(id); res.extras++; res.ways[way] = (res.ways[way] || 0) + 1; w.act('Extra-Einheit');
      }
      const thr = ivThresholds(profile); const th = profile.thresholds || {};
      const day = C.planDays(weeks).find((d: any) => d.date === date) || { date, sessions: [] };
      const sum = daySummary(day, { ...state, customWorkouts: effectiveCustomBuckets(state) });
      const loadState = { ...state, profile };
      const loads = pending.length ? C.dailyLoadEntries(loadState, weeks) : [];
      for (const id of pending.splice(0)) {
        const tr = truths.get(id)!; const { t, way, custom } = tr; const pl = tr.planned;
        const st = custom ? (state.customWorkouts[date] || []).find((x: any) => x.id === id) : state.sessions[id];
        if (!st || !st.completed) continue; // später anders gemacht oder gelöscht
        const a = st.activityId ? state.activities[st.activityId] : null;
        const planned = custom ? null : day.sessions.find((x: any) => x.id === id) || null;
        const m = actualMetrics(st, a); const exp = refTotals(t, way, pl); const dk = t.sport === 'swim' ? 'meters' : 'km';
        const tag = `${custom ? 'Extra' : (planned && planned.title) || id} (${t.sport}, ${way})`;
        // W6/F6: Summen = Wahrheit, keine zwei Quellen
        check('Summen');
        const mn = num(m.min); const d = num(m[dk]) ?? (dk === 'meters' && num(m.km) != null ? num(m.km)! * 1000 : null);
        if (mn == null) finding('F6 Dauer fehlt („?“)', date, tag);
        else if (Math.abs(mn - exp.min) > 2 / 60 + 0.006) finding('W6 Summe falsch', date, `${tag}: Dauer ${duration(mn)} statt ${duration(exp.min)}`);
        if (d == null || Math.abs(d - exp.dist) > (t.sport === 'swim' ? 1 : 0.011)) finding('W6 Summe falsch', date, `${tag}: Strecke ${d} statt ${exp.dist}`);
        const sc = sumConflicts(planned, st, t.sport, thr); if (sc.diffs.length) finding('W6 zwei Quellen', date, `${tag}: ${JSON.stringify(sc.diffs)}`);
        // W7: gültige Eingabe → keine Rückfrage, kein Vorschlag
        check('Fehlalarm');
        const doubts = entryDoubts(t.sport, st, a, planned, thr);
        if (doubts.length) finding('W7 Fehlalarm', date, `${tag}: ${doubts.map(x => x.text).join(' | ')}`);
        // Plan-Zeile: gleiche Dauer wie die Einheit
        check('Plan-Zeile');
        const row = sum.rows.find((r: any) => r.id === id);
        if (!row) finding('U3 Einheit fehlt in der Tagesliste', date, tag);
        else if (row.actualMinutes == null) finding('F6 Dauer fehlt („?“)', date, `${tag}: Plan-Zeile`);
        else if (mn != null && Math.abs(row.actualMinutes - mn) > 0.02) finding('W2 Widerspruch Plan-Zeile', date, `${tag}: Zeile ${row.actualMinutes} / Einheit ${mn}`);
        // A8: Dauer-Text
        const shown = duration(mn); if (badText(shown).length) finding('A8 Minuten mit Komma', date, `${tag}: ${shown}`);
        // L2: Belastung = unabhängige Gegenprobe
        check('Belastung');
        const key = custom ? 'custom:' + id : 'session:' + id;
        const e = loads.find((x: any) => x.key === key);
        const lthr = t.sport === 'bike' ? (th.lthrBike || GENERIC_LTHR.bike) : (th.lthrRun || GENERIC_LTHR.run);
        const want = refLoad(t.sport, exp.min, refParts(t, way, pl), t.hr, lthr, num(st.rpe));
        if (!e) finding('L2 Belastung fehlt', date, tag);
        else if (Math.abs(e.load - want) > 1) finding('L2 Belastung weicht ab', date, `${tag}: App ${e.load} / Gegenprobe ${want}`);
      }
      // U1: Ausgelassenes nie als geplant
      check('Ausgelassen');
      const skipped = (day.sessions || []).filter((s: any) => (state.sessions[s.id] || {}).skipped);
      for (const s of skipped) if (C.plannedSessions(state, day).some((x: any) => x.id === s.id) || C.openSessions(state, day).some((x: any) => x.id === s.id)) finding('U1 Ausgelassenes gilt als geplant', date, s.title);
      // Mitteilungen des Tages (wie der Server: höchstens 3, kein gleicher Text in 7 Tagen)
      check('Mitteilungen');
      try {
        const dow = new Date(date + 'T12:00:00Z').getUTCDay();
        const L = { state: { ...state, settings: state.settings || {} }, baseWeeks: plan.weeks, profile, plan, goals: w.goals };
        const jobs = noRepeat(dayRanking(L, { date, hour: 23, minute: 59, dow }, prefsOf(state.settings || {}), hist), hist, date).slice(0, 3);
        const tomorrowSkipped = new Set<string>();
        for (const j of jobs) {
          const txt = `${j.title || ''}\n${j.body || ''}`;
          const bt = badText(txt); if (bt.length) finding('A1 Mitteilung kaputt', date, `${bt[0]} – ${txt.replace(/\n/g, ' / ')}`);
          const ti = textIssues(String(j.body || ''), { title: String(j.title || ''), sex: profile.sex }); if (ti.length) finding('T Mitteilung Text', date, `${ti[0]} – ${String(j.body).slice(0, 120)}`);
          // „Zuletzt am Mi: …“ ist eine frühere, erledigte Einheit gleichen Namens (persönlicher Rückblick), nicht die ausgelassene von heute
          const planPart = String(j.body || '').replace(/Zuletzt am [A-Za-zäöü]+:[^.]*\./g, '');
          // A57 (laeuferin-hm): eine andere Einheit desselben Tags mit gleichem Namen (z. B. vom Vortag hierher verschoben) darf genannt werden
          const sameName = new Set(C.plannedSessions(state, day).filter((x: any) => !(state.sessions[x.id] || {}).skipped).map((x: any) => x.title));
          for (const s of skipped) if (s.title && !sameName.has(s.title) && planPart.includes(s.title) && /heute|gleich|steht an/i.test(planPart)) finding('U1 Mitteilung nennt Ausgelassenes', date, `${s.title}: ${j.body}`);
          void tomorrowSkipped;
          const h0 = hist[j.type]; const past = ((h0 && (h0.past || [{ day: h0.day, body: h0.body }])) || []).filter((x: any) => x.day >= C.addDays(date, -7));
          if (past.some((x: any) => x.day < date && x.body === j.body)) finding('T Mitteilung wiederholt', date, String(j.body).slice(0, 120));
          hist[j.type] = { day: date, body: j.body, past: [...past, { day: date, body: j.body }] };
        }
      } catch (err) { finding('Absturz Mitteilungen', date, (err as Error).message); }
      // A15/A12/A1: Titel der Einheiten der nächsten 14 Tage (einmal pro Woche; nach Stufenwechsel, Kürzung, Pflege)
      if (k % 7 === 0) {
        check('Plan-Titel');
        const eff = C.applyAdjustments(plan.weeks, state.adjustments || {});
        for (const wk of eff) for (const d of wk.days || []) if (d.date >= date && d.date < C.addDays(date, 14)) for (const s of d.sessions || []) {
          const bt = badText(`${s.title || ''}`); if (bt.length) finding('A15 Plan-Titel', date, `${d.date}: ${bt[0]}`);
        }
      }
      // Schnappschuss für die iPhone-Tage
      if (o.snapEvery && o.snapDir && (k % o.snapEvery === o.snapEvery - 1 || k === user.weeks * 7 - 1)) {
        fs.mkdirSync(o.snapDir, { recursive: true });
        const st = { ...state, profile: { ...profile, updatedAt: 1 }, goals: Object.fromEntries((w.goals || []).map((g: any) => [g.id, g])) };
        fs.writeFileSync(`${o.snapDir}/${user.id}-${date}.json.gz`, zlib.gzipSync(JSON.stringify({ user: user.id, label: user.label, date, plan, state: st })));
        res.snaps++;
      }
    }
  };
  const r = await simulate36(user, 3601, hooks);
  res.sim = r; res.sim36Failures = r.failures; res.actions = r.actions; res.coachFixed = r.coachFixed;
  // Coach-Zahlen: der Zahlen-Prüfer (verifyCoachText) korrigiert vor der Anzeige; die Simulation 36 prüft die angezeigten Antworten – hier nur gezählt (coachFixed)
  return res;
}
