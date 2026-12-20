import {effectiveCustomWorkouts} from './store';
import { plainText } from '../../shared/texttidy';
import { plainWords } from '../../shared/plainwords';
/* Abgeleitete Daten für die Bildschirme, pro Zeichnen einmal berechnet. */
import * as C from '../../shared/core';
import { readinessInputs, readinessSnapshot } from '../../shared/readiness';
import { STATE, PLAN, BASE_WEEKS, DAYS, SESS, findDay, profile, goals, saveSoon, onStateReplaced, dataVersion } from './store';
import { todayStr, ymd } from './util';
import { sleepNeed, isMinor, ageOf, type Profile } from '../../shared/profile';
import { mainGoal, goalSports, type Goal } from '../../shared/goals';
import { sportScores, formScore, legacyActivities, namedFromPlan, estimatesAt, rescoreNotes, SCORE_MODEL, scoreHistory, type SportSport } from './data-types';
import { prognosis, correctionFromGoals, planFactsOf, goalPrognoses, goalMismatches, lastMove, trendHistory, type Move, type Prognosis, type PlanFacts, type GoalProg } from '../../shared/prognosis';
import { raceModeGoal, recentRace } from '../../shared/race';
import type { EngineCtx } from '../../shared/coach/engine';
import type { Activity } from '../../shared/activity/analyze';
import { duplicateMsgIds, compactDecided } from '../../shared/coach/feed';
import { foldNews } from '../../shared/coach/onemsg';
import { testDue } from '../../shared/fields';
import { verifyCoachText, valueFacts, claimFacts, type ClaimFacts } from '../../shared/coach/claims';
import { valueStories, testSlot } from '../../shared/coach/analysis';
import { withWeeks } from '../../shared/coach/review';

export interface Derived {
  today: string; profile: Profile; goals: Goal[]; goal: Goal | null; minor: boolean; age: number | null;
  fallback: any; readiness: any; history: any[]; ill: any; ret: any;
  activities: Activity[]; scores: any[]; form: any; prognosis: Prognosis | null;
  /** Auftrag 23: Prognose für jedes Ziel mit Datum oder Platzhalter-Termin, das nächste zuerst */
  prognoses: GoalProg[]; raceGoal: Goal | null; recentRace: Goal | null;
  /** Auftrag 24: Ziele, die nicht zu den gewählten Sportarten passen (Hinweis statt Prognose) */
  mismatches: { goal: Goal; missing: string[] }[];
  loadsBySport: Record<string, Record<string, number>>; engine: EngineCtx;
}
let cache: Derived | null = null;
let cacheVer = -1;
let lastInp: any = null;
/** Auftrag 56 (2): Score einer Sportart an mehreren Tagen (Detail-Blatt mit Zeitraum) – dieselbe Rechnung wie der Score heute */
export function scoreHistoryFor(sport: string, dates: string[]): { date: string; score: number }[] {
  D(); if (!lastInp) return [];
  try { return scoreHistory(sport as any, lastInp, dates); } catch (e) { return []; }
}
/* Prognose für ein Ziel am Renntag (beim Eintragen des Ergebnisses), ohne Korrektur aus diesem Rennen */
export function prognosisFor(goal: Goal, date: string): Prognosis | null {
  D(); if (!lastInp) return null;
  try {
    const inp = { ...lastInp, goal, today: date };
    return prognosis(goal, estimatesAt(inp, date), { profile: lastInp.profile, today: date, history: trendHistory(x => estimatesAt(inp, x), date), plan: planFacts(goal, date), correction: correctionFromGoals(goals().filter(g => g.id !== goal.id && (!g.date || g.date < date))) });
  } catch (e) { return null; }
}
/* Auftrag 51: Vorschau „frühere Fahrten neu bewerten“ (Watt-Messung): Rad-Score und FTP-Schätzung mit einem anderen Profil, sonst gleiche Daten */
export function bikePreview(prof: any): { score: number | null; ftp: number | null } {
  D(); if (!lastInp) return { score: null, ftp: null };
  try {
    const inp = { ...lastInp, profile: prof };
    const s = sportScores(inp, ['bike'])[0]; const e: any = estimatesAt(inp, inp.today);
    return { score: s ? s.score : null, ftp: e && e.ftp ? Math.round(e.ftp) : null };
  } catch (e) { return { score: null, ftp: null }; }
}
export function invalidate() { cache = null; }
// Auftrag 27: nach jedem Austausch des Zustands (Abgleich, anderer Tab, Wiederherstellung) neu rechnen
onStateReplaced(invalidate);
/* Auftrag 23: Prognose für ein (auch gerade bearbeitetes) Ziel mit allen Daten – dieselbe Rechnung wie im Fortschritt */
export function goalPrognosis(goal: Goal): Prognosis | null {
  const d = D(); if (!lastInp || !goal.date || goal.type === 'fitness') return null;
  try { return prognosis(goal, estimatesAt(lastInp, d.today), { profile: d.profile, today: d.today, ill: d.ill ? d.ill.start : null, history: trendHistory(x => estimatesAt(lastInp, x), d.today), plan: planFacts(goal, d.today), correction: correctionFromGoals(d.goals) }); } catch (e) { return null; }
}
/* Auftrag 56 (4): kleiner Verlauf der Prognose (am Wettkampftag erwartet) über die letzten 12 Wochen – dieselbe Rechnung wie heute,
   je Stichtag mit den Werten bis dahin. Je Datenstand gemerkt. */
const histCache = new Map<string, { date: string; best: number }[]>();
export function progHistory(goal: Goal): { date: string; best: number }[] {
  const d = D(); if (!lastInp || goal.type === 'fitness') return [];
  const key = [goal.id, goal.date, goal.type, d.today, dataVersion()].join('|');
  if (histCache.has(key)) return histCache.get(key)!;
  const out: { date: string; best: number }[] = [];
  try {
    const inp = lastInp; const E = new Map<string, any>(); const est = (x: string) => { if (!E.has(x)) E.set(x, estimatesAt(inp, x)); return E.get(x); };
    for (const k of [84, 56, 42, 28, 14, 7, 0]) {
      const x = C.addDays(d.today, -k); if (goal.date && x > goal.date) continue;
      const p = prognosis(goal, est(x), { profile: d.profile, today: x, history: trendHistory(est, x), plan: planFacts(goal, x), correction: correctionFromGoals(d.goals.filter(g => g.date && g.date <= x)) });
      const t = p.ok ? (p.race ? p.race.total : p.total) : null; if (t && Number.isFinite(t.best)) out.push({ date: x, best: t.best });
    }
  } catch (e) { /* ohne Verlauf */ }
  if (histCache.size > 30) histCache.clear();
  histCache.set(key, out); return out;
}
/* Auftrag 23: Was hat die Prognose eines Ziels zuletzt bewegt (Einheit, Test oder Wettkampf)? Erst beim Anzeigen gerechnet, je Datenstand gemerkt. */
const moveCache = new Map<string, Move | null>();
export function progMove(goal: Goal): Move | null {
  const d = D(); if (!lastInp) return null;
  const key = [goal.id, goal.date, d.today, d.activities.length, d.activities.length ? d.activities[d.activities.length - 1].date : '', JSON.stringify(goal.result || null), (d.goals || []).filter(g => g.result).length].join('|');
  if (moveCache.has(key)) return moveCache.get(key)!;
  let m: Move | null = null;
  try {
    const inp = lastInp; const gl = d.goals;
    const dates = [...d.activities.map((a: any) => a.date), ...gl.filter(g => g.result && g.date).map(g => g.date!)].filter(x => x && x >= C.addDays(d.today, -90));
    const ests = new Map<string, any>(); const estAt = (x: string) => { if (!ests.has(x)) ests.set(x, estimatesAt(inp, x)); return ests.get(x); };
    m = lastMove(goal, estAt, dates, { profile: d.profile, today: d.today, plan: planFacts(goal, d.today), corrAt: x => correctionFromGoals(gl.filter(g => g.date && g.date <= x)) });
  } catch (e) { m = null; }
  if (moveCache.size > 30) moveCache.clear();
  moveCache.set(key, m); return m;
}
/* Auftrag 28: Rückgabe ist immer der eben berechnete Wert. afterCompute kann speichern; das Speichern ersetzt den Zustand und leert den
   Zwischenspeicher (onStateReplaced). Vorher gab D() danach `cache` zurück – inzwischen null – und die App startete nicht mehr.
   Der nächste Aufruf rechnet dann mit dem neuen Zustand neu. */
export function D(): Derived {
  // Auftrag 31: gültig, solange sich die Daten nicht geändert haben (Tab-Wechsel rechnet nichts neu)
  if (cache && cache.today === todayStr() && cacheVer === dataVersion()) return cache;
  cacheVer = dataVersion();
  const d = compute(); cache = d; afterCompute(d);
  return d;
}

/* Etappenziele merken und erreichte im Coach melden (Auftrag 12). Die neue Score-Skala erklärt „Neu in dieser Version“. */
function afterCompute(d: Derived) {
  try {
    const S = (STATE.settings = STATE.settings || {});
    const stored = S.stageGoals || {};
    const next: Record<string, any> = Object.assign({}, ...d.scores.map((x: any) => x.stages || {}));
    const reached = d.scores.flatMap((x: any) => x.reached || []);
    let changed = false;
    if (JSON.stringify(next) !== JSON.stringify(stored)) { S.stageGoals = next; changed = true; }
    reached.forEach((r: any) => {
      const id = `msg-stage-${r.key}-${d.today}`; if (STATE.coachMsgs[id]) return;
      const nx = next[r.key]; const sc = d.scores.find((x: any) => r.key.startsWith(x.sport + '.'));
      const part = sc && sc.parts.find((p: any) => r.key.endsWith('.' + p.key)); const mark = part && part.marks.find((m: any) => m.kind === 'next');
      STATE.coachMsgs[id] = { id, at: Date.now(), date: d.today, kind: 'info', from: 'coach', title: 'Etappenziel erreicht 🎉', unread: true, important: true, text: r.text + (nx && mark ? ' ' + mark.text + '.' : '') };
      changed = true;
    });
    // Auftrag 20: neue Score-Rechnung einmal im Coach erklären (nur wer schon vorher Einheiten hatte, nur in den ersten 4 Wochen)
    if (S.scoreModel !== SCORE_MODEL && lastInp && d.activities.length) {
      const had = d.activities.some((a: any) => a.date < '2026-10-24');
      if (had && d.today <= '2026-11-21') rescoreNotes(lastInp, d.scores).forEach(n => {
        const id = `msg-rescore${SCORE_MODEL}-${n.sport}`; if (STATE.coachMsgs[id]) return;
        STATE.coachMsgs[id] = { id, at: Date.now(), date: d.today, kind: 'info', from: 'coach', title: 'Score neu berechnet', unread: true, text: n.text };
      });
      // erst merken, wenn Daten da sind (beim ersten Öffnen vor dem Abgleich ist der Stand noch leer)
      if (had || d.today > '2026-11-21') { S.scoreModel = SCORE_MODEL; changed = true; }
    }
    // Auftrag 50 (Vorschlag AC): „Test fällig“ – höchstens alle 14 Tage je Sportart; kommt mit den anderen Hinweisen des Tages in eine Nachricht (onemsg)
    testDue(STATE, DAYS, d.today, (profile() as any).sports || []).forEach(x => {
      const pre = `msg-testdue-${x.sport}-`; const id = pre + d.today; if (STATE.coachMsgs[id]) return;
      if (Object.values(STATE.coachMsgs || {}).some((m: any) => m && String(m.id || '').startsWith(pre) && Date.now() - (m.at || 0) < 14 * 86400000)) return;
      // nicht neben dem Test-Vorschlag der Analyse (Nutzer ohne Wettkampfziel) für dieselbe Sportart
      if (Object.values(STATE.coachMsgs || {}).some((m: any) => m && String(m.id || '').startsWith(`msg-ana-prop-test-due-${x.sport}-`) && m.proposal && m.proposal.status === 'open')) return;
      // Auftrag 51 (Vorschlag AF): mit Knopf „Test einplanen“ – derselbe Vorschlag wie in der Analyse (testSlot): ersetzt eine passende Einheit,
      // zeigt vorher, was sich ändert, und lässt sich unter Plan → Änderungen rückgängig machen. Ohne passenden Tag bleibt es ein Hinweis.
      const slot = testSlot(PLAN.weeks || [], STATE, profile(), d.today, x.sport, 'Letzter Test vor über 8 Wochen');
      STATE.coachMsgs[id] = slot
        ? { id, at: Date.now(), date: d.today, kind: 'proposal', from: 'coach', title: x.title, text: `${x.text} Vorschlag: „${slot.from}“ am ${+slot.date.slice(8, 10)}.${+slot.date.slice(5, 7)}. wird zum ${slot.title}.`, unread: true, proposal: { changes: [{ kind: 'adjust', key: slot.adj.id, data: slot.adj }], status: 'open' } }
        : { id, at: Date.now(), date: d.today, kind: 'info', from: 'coach', title: x.title, text: x.text, unread: true };
      changed = true;
    });
    // Auftrag 21: doppelte Coach-Meldungen (gleicher Anlass) aufräumen; die Löschung geht per Abgleich auch an den Server
    const dups = duplicateMsgIds(Object.values(STATE.coachMsgs || {}));
    if (dups.length) { dups.forEach(id => { delete STATE.coachMsgs[id]; }); changed = true; }
    // Auftrag 47: eine Nachricht pro Einheit (ein zweiter Lauf ändert nichts, sonst speicherte die App endlos – Auftrag 28)
    for (const m of foldNews(STATE.coachMsgs || {}, Date.now())) { STATE.coachMsgs[m.id] = m; changed = true; }
    for (const m of Object.values(STATE.coachMsgs || {}) as any[]) { if (!m || !m.id) continue; const c = compactDecided(m, Date.now()); if (c && JSON.stringify(c) !== JSON.stringify(m)) { STATE.coachMsgs[m.id] = c; changed = true; } }
    if (changed) saveSoon();
  } catch (e) { /* Anzeige geht vor */ }
}
/* Geplantes Training bis zum Rennen: längster Lauf, längste Fahrt, Koppeleinheiten (für die Prognose am Renntag) */
export function planFacts(goal: Goal | null, today: string): PlanFacts {
  return planFactsOf(SESS, (s: any) => !!(STATE.sessions[s.id] || {}).completed, effectiveCustomWorkouts() || {}, goal, today, C.isTestOrRace);
}

function compute(): Derived {
  const today = todayStr();
  const prof = profile();
  const gl = goals();
  const goal = mainGoal(gl, today);
  const fallback = readinessInputs(STATE, PLAN.weeks || [], prof, today);
  const readiness = readinessSnapshot(STATE, PLAN.weeks || [], prof, today);
  const history = C.readinessHistory(STATE.trend, STATE.illnessPeriods, today, 14, fallback);
  const ill = C.illnessAt(STATE.illnessPeriods, today);
  const ret = returnPhase(today);
  const acts: Activity[] = [...namedFromPlan(STATE, PLAN.weeks || [], C.recordedActivities(STATE)), ...legacyActivities(STATE, BASE_WEEKS.length ? PLAN.weeks : [], prof)];
  // Belastung je Sport (für die Gesamt-Form)
  const loadsBySport: Record<string, Record<string, number>> = {};
  C.dailyLoadEntries({ ...STATE, profile: prof }, PLAN.weeks).forEach(e => { const m = (loadsBySport[e.sport] = loadsBySport[e.sport] || {}); m[e.date] = (m[e.date] || 0) + e.load; });
  const cal = PLAN.meta && PLAN.meta.scoreCalibration;
  const inp = { today, activities: acts, trend: STATE.trend, illness: STATE.illnessPeriods, profile: prof, goal, calibration: cal || null, manualAdjust: STATE.scoreAdjust, loadsBySport, settings: STATE.settings, stages: (STATE.settings || {}).stageGoals || null };
  // Auftrag 24: nur gewählte Sportarten (vorher kamen die Sportarten des Ziels dazu, auch wenn man sie nicht trainiert); ohne Wahl die des Ziels
  const chosenScore = (['swim', 'bike', 'run', 'strength'] as SportSport[]).filter(s => (prof.sports || []).includes(s as any));
  const scoreSports = chosenScore.length ? chosenScore : (['swim', 'bike', 'run'] as SportSport[]).filter(s => goal && goalSports(goal).includes(s as any));
  lastInp = inp;
  const scores = sportScores(inp, scoreSports.length ? scoreSports : ['run']);
  const form = formScore(inp);
  let prog: Prognosis | null = null;
  let progs: GoalProg[] = [];
  try {
    // Auftrag 24: Trend aus mehreren Ständen (12, 8, 5 Wochen zurück), nur wo es damals eigene Daten gab; krank = Pause läuft
    const est = estimatesAt(inp, today), history = trendHistory(x => estimatesAt(inp, x), today), correction = correctionFromGoals(gl);
    progs = goalPrognoses(gl, PLAN.meta || {}, today, est, { profile: prof, history, correction, ill: ill ? ill.start : null, planFor: g => planFacts(g, today) });
    const own = goal && progs.find(x => x.goal.id === goal.id);
    prog = own ? own.p : goal ? prognosis(goal, est, { profile: prof, today, history, plan: planFacts(goal, today), correction, ill: ill ? ill.start : null }) : null;
  } catch (e) { prog = null; }
  const state = { ...STATE, profile: prof, settings: { ...STATE.settings, readiness: fallback } };
  return {
    today, profile: prof, goals: gl, goal, minor: isMinor(prof, today), age: ageOf(prof, today), fallback, readiness, history, ill, ret,
    activities: acts, scores, form, prognosis: prog, prognoses: progs, mismatches: goalMismatches(gl, PLAN.meta || {}, today, prof.sports), raceGoal: raceModeGoal(gl, today), recentRace: recentRace(gl, today), loadsBySport,
    engine: { readinessSnapshot: readiness, today, now: Date.now(), state, baseWeeks: BASE_WEEKS, planMeta: PLAN.meta || {}, profile: prof, goals: gl }
  };
}

/* Wiedereinstieg nach Krankheit (Tag 1 = erster Tag ohne Symptome) */
export const RETURN_STAGES = ['return.s0', 'return.s1', 'return.s2', 'return.s3'];
export function returnPhase(date: string): { period: any; day: number; stage: number } | null {
  const ended = (STATE.illnessPeriods || []).filter((p: any) => p.end && p.end < date).sort((a: any, b: any) => b.end.localeCompare(a.end))[0];
  if (!ended) return null;
  const day = Math.round((+new Date(date + 'T12:00:00') - +new Date(ended.end + 'T12:00:00')) / 86400000);
  if (day > 8) return null;
  return { period: ended, day, stage: day <= 1 ? 0 : day <= 3 ? 1 : day <= 5 ? 2 : 3 };
}
export { findDay, DAYS, SESS };

/* Auftrag 29: Coach-Nachrichten werden vor dem Anzeigen gegen die aktuellen Daten geprüft (Zahlen, Datum/Wochentag, Leistungen).
   Gilt für alle Quellen (Regel-Coach, Server, KI, Etappenziele) und nach jeder Korrektur, weil hier mit dem jetzigen Stand geprüft wird. */
/* Auftrag 31: Die Grundlagen der Prüfung (Plan mit Anpassungen, Werte, Verläufe, erreichte Leistungen je Datum) werden einmal je Datenstand
   berechnet statt für jede Nachricht neu – das machte das Öffnen des Coachs langsam (500 ms bis mehrere Sekunden). */
let checked: { d: Derived | null; ctx: any; values: any; stories: any; claims: Map<string, ClaimFacts>; out: Map<string, string> } = { d: null, ctx: null, values: null, stories: null, claims: new Map(), out: new Map() };
export function coachText(m: any): string {
  const text = String((m && m.text) || '');
  if (!text || !m || m.from === 'user') return text;
  try {
    const d = D();
    if (checked.d !== d) { const ctx = withWeeks(d.engine); checked = { d, ctx, values: valueFacts(ctx), stories: null, claims: new Map(), out: new Map() }; }
    const ref = (m.date && /^\d{4}-\d{2}-\d{2}$/.test(m.date) ? m.date : null) || (m.at ? ymd(new Date(m.at)) : d.today);
    const key = ref + '\u0000' + text;
    let v = checked.out.get(key);
    if (v == null) {
      const ctx = checked.ctx;
      if (!checked.stories) checked.stories = valueStories(ctx, ctx.today);
      let claims = checked.claims.get(ref); if (!claims) { claims = claimFacts(ctx, ref); checked.claims.set(ref, claims); }
      v = plainWords(plainText(verifyCoachText(text, ctx, ref, { values: checked.values, claims, stories: checked.stories }), (ctx.profile as any).sex)); checked.out.set(key, v);
    }
    return v;
  } catch (e) { return text; }
}
